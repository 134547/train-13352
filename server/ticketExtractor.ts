import { GoogleGenAI, Type } from '@google/genai';
import { PDFParse } from 'pdf-parse';
import { db } from './db.ts';

export interface ExtractedPassenger {
  passenger_name: string;
  coach: string;
  seat_number: number | null;
  berth_type: string;
  booking_status: 'Confirmed' | 'RAC' | 'Waiting List' | 'Cancelled' | 'Not Booked';
  fare: number;
  matched_student_id: number | null;
  matched_student_name: string | null;
  matched_student_uid: string | null;
  match_confidence: 'exact' | 'uncertain' | 'unmatched';
  candidate_students: Array<{ id: number; student_uid: string; full_name: string; class_name: string | null }>;
}

export interface ExtractedTicketPayload {
  pnr: string;
  train_number: string;
  train_name: string;
  journey_date: string;
  boarding_station: string;
  destination_station: string;
  booking_date: string;
  total_fare: number;
  extraction_method: 'gemini' | 'pdf_text_parser' | 'manual_fallback';
  raw_text_preview?: string;
  passengers: ExtractedPassenger[];
}

function normalizeName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

function matchPassengerToStudent(passengerName: string) {
  const students = db.prepare(`
    SELECT s.id, s.student_uid, s.admission_no, s.full_name, ac.name AS class_name
    FROM students s
    LEFT JOIN academic_classes ac ON ac.id = s.class_id
    WHERE s.status = 'Active'
  `).all() as Array<{ id: number; student_uid: string; admission_no: string | null; full_name: string; class_name: string | null }>;

  const normP = normalizeName(passengerName);
  if (!normP) {
    return {
      matched_student_id: null,
      matched_student_name: null,
      matched_student_uid: null,
      match_confidence: 'unmatched' as const,
      candidate_students: [],
    };
  }

  const exact = students.find((st) => normalizeName(st.full_name) === normP || st.student_uid.toLowerCase() === normP);
  if (exact) {
    return {
      matched_student_id: exact.id,
      matched_student_name: exact.full_name,
      matched_student_uid: exact.student_uid,
      match_confidence: 'exact' as const,
      candidate_students: [{ id: exact.id, student_uid: exact.student_uid, full_name: exact.full_name, class_name: exact.class_name }],
    };
  }

  // Token overlap scoring for uncertain matches
  const pTokens = normP.split(' ').filter((t) => t.length > 1);
  const scored = students
    .map((st) => {
      const sNorm = normalizeName(st.full_name);
      const sTokens = sNorm.split(' ');
      let overlap = 0;
      for (const pt of pTokens) {
        if (sTokens.some((stTok) => stTok === pt || (pt.length >= 3 && stTok.startsWith(pt)))) {
          overlap += 1;
        }
      }
      const score = pTokens.length > 0 ? overlap / Math.max(pTokens.length, sTokens.length) : 0;
      return { student: st, score };
    })
    .filter((x) => x.score >= 0.4)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  if (scored.length > 0) {
    return {
      matched_student_id: scored[0].score >= 0.85 ? scored[0].student.id : null,
      matched_student_name: scored[0].score >= 0.85 ? scored[0].student.full_name : null,
      matched_student_uid: scored[0].score >= 0.85 ? scored[0].student.student_uid : null,
      match_confidence: 'uncertain' as const,
      candidate_students: scored.map((x) => ({
        id: x.student.id,
        student_uid: x.student.student_uid,
        full_name: x.student.full_name,
        class_name: x.student.class_name,
      })),
    };
  }

  return {
    matched_student_id: null,
    matched_student_name: null,
    matched_student_uid: null,
    match_confidence: 'unmatched' as const,
    candidate_students: [],
  };
}

function inferBerthType(seatNum: number | null, rawBerth?: string): string {
  const b = (rawBerth || '').toUpperCase().trim();
  if (['LB', 'MB', 'UB', 'SL', 'SU', 'WS', 'MS', 'AS'].includes(b)) return b;
  if (b.includes('SIDE LOWER')) return 'SL';
  if (b.includes('SIDE UPPER')) return 'SU';
  if (b.includes('LOWER')) return 'LB';
  if (b.includes('MIDDLE')) return 'MB';
  if (b.includes('UPPER')) return 'UB';
  if (!seatNum || seatNum < 1) return 'LB';
  const mod = ((seatNum - 1) % 8) + 1;
  if (mod === 1 || mod === 4) return 'LB';
  if (mod === 2 || mod === 5) return 'MB';
  if (mod === 3 || mod === 6) return 'UB';
  if (mod === 7) return 'SL';
  return 'SU';
}

function parseIrctcTextHeuristic(rawText: string): Omit<ExtractedTicketPayload, 'extraction_method'> {
  const pnrMatch = rawText.match(/PNR\s*(?:No\.?|Number)?[:\s-]*(\d{10})/i) || rawText.match(/\b(\d{10})\b/);
  const trainMatch = rawText.match(/(\d{5})\s*[\/-]\s*([A-Za-z0-9\s]+(?:EXP|EXPRESS|MAIL|RAJDHANI|INTERCITY|SF))/i);
  const dateMatch = rawText.match(/(\d{2}[-\/][A-Za-z]{3}[-\/]\d{4}|\d{4}-\d{2}-\d{2}|\d{2}[-\/]\d{2}[-\/]\d{4})/);
  const fareMatch = rawText.match(/(?:Total\s*Fare|Ticket\s*Fare|Total\s*Amount)\s*[:\s₹Rs.]*([\d,]+(?:\.\d{1,2})?)/i);

  // Extract passenger lines e.g., "1. ROHIT KUMAR 21 M CNF / S1 / 24 / LB"
  const passengers: ExtractedPassenger[] = [];
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  for (const line of lines) {
    const paxMatch = line.match(/^\d+\.?\s+([A-Z][A-Za-z\s]{2,35}?)\s+\d{1,2}\s+[MF]\s+.*?(CNF|CONFIRMED|RAC|WL|RLWL|PQWL|CAN).*?([A-Z]{1,2}\d{1,2})\s*[\/,\s]+(\d{1,3})/i);
    if (paxMatch) {
      const rawName = paxMatch[1].trim();
      const rawStatus = paxMatch[2].toUpperCase();
      const coach = paxMatch[3].toUpperCase();
      const seat = parseInt(paxMatch[4], 10) || null;
      const status: ExtractedPassenger['booking_status'] =
        rawStatus.includes('CNF') || rawStatus.includes('CONFIRMED') ? 'Confirmed'
        : rawStatus.includes('RAC') ? 'RAC'
        : rawStatus.includes('CAN') ? 'Cancelled'
        : 'Waiting List';

      const match = matchPassengerToStudent(rawName);
      passengers.push({
        passenger_name: rawName,
        coach,
        seat_number: seat,
        berth_type: inferBerthType(seat, line),
        booking_status: status,
        fare: 0,
        ...match,
      });
    }
  }

  let isoDate = new Date().toISOString().slice(0, 10);
  if (dateMatch) {
    const parsed = new Date(dateMatch[1]);
    if (!Number.isNaN(parsed.getTime())) isoDate = parsed.toISOString().slice(0, 10);
  }

  return {
    pnr: pnrMatch?.[1] || '',
    train_number: trainMatch?.[1] || '13352',
    train_name: trainMatch?.[2]?.trim() || 'Alappuzha - Dhanbad Express',
    journey_date: isoDate,
    boarding_station: 'SRR',
    destination_station: 'RNC',
    booking_date: new Date().toISOString().slice(0, 10),
    total_fare: fareMatch ? parseFloat(fareMatch[1].replace(/,/g, '')) || 0 : 0,
    raw_text_preview: rawText.slice(0, 1500),
    passengers,
  };
}

export async function extractTicketFromFile(buffer: Buffer, mimeType: string): Promise<ExtractedTicketPayload> {
  let rawText = '';
  if (mimeType === 'application/pdf') {
    try {
      const parser = new PDFParse({ data: buffer });
      const res = await parser.getText();
      rawText = res.text || '';
      await parser.destroy?.();
    } catch (err) {
      console.error('PDFParse error:', err);
    }
  }

  // Prefer Gemini multimodal extraction if GEMINI_API_KEY is available
  if (process.env.GEMINI_API_KEY) {
    try {
      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const filePart = {
        inlineData: {
          mimeType,
          data: buffer.toString('base64'),
        },
      };

      const prompt = `Extract Indian Railways ticket details from this uploaded document.
Return accurate values found in the document. For each passenger, extract passenger_name, coach (e.g. S1, B2), seat_number (integer or null if WL), berth_type (LB, MB, UB, SL, SU, WS, MS, AS, or Other), booking_status (Confirmed, RAC, Waiting List, Cancelled, Not Booked), and fare.
Format dates as YYYY-MM-DD.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts: [filePart, { text: prompt }] },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              pnr: { type: Type.STRING },
              train_number: { type: Type.STRING },
              train_name: { type: Type.STRING },
              journey_date: { type: Type.STRING },
              boarding_station: { type: Type.STRING },
              destination_station: { type: Type.STRING },
              booking_date: { type: Type.STRING },
              total_fare: { type: Type.NUMBER },
              passengers: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    passenger_name: { type: Type.STRING },
                    coach: { type: Type.STRING },
                    seat_number: { type: Type.INTEGER },
                    berth_type: { type: Type.STRING },
                    booking_status: { type: Type.STRING },
                    fare: { type: Type.NUMBER },
                  },
                },
              },
            },
          },
        },
      });

      if (response.text) {
        const parsed = JSON.parse(response.text);
        const paxList: ExtractedPassenger[] = Array.isArray(parsed.passengers)
          ? parsed.passengers.map((p: Record<string, unknown>) => {
              const name = String(p.passenger_name || '').trim();
              const seat = typeof p.seat_number === 'number' && p.seat_number > 0 ? p.seat_number : null;
              const rawStatus = String(p.booking_status || 'Confirmed');
              const validStatus: ExtractedPassenger['booking_status'] =
                ['Confirmed', 'RAC', 'Waiting List', 'Cancelled', 'Not Booked'].includes(rawStatus)
                  ? (rawStatus as ExtractedPassenger['booking_status'])
                  : rawStatus.toUpperCase().includes('RAC') ? 'RAC'
                  : rawStatus.toUpperCase().includes('WL') || rawStatus.toUpperCase().includes('WAIT') ? 'Waiting List'
                  : rawStatus.toUpperCase().includes('CAN') ? 'Cancelled'
                  : 'Confirmed';

              const match = matchPassengerToStudent(name);
              return {
                passenger_name: name,
                coach: String(p.coach || '').toUpperCase().trim(),
                seat_number: seat,
                berth_type: inferBerthType(seat, String(p.berth_type || '')),
                booking_status: validStatus,
                fare: Number(p.fare) || 0,
                ...match,
              };
            })
          : [];

        return {
          pnr: String(parsed.pnr || ''),
          train_number: String(parsed.train_number || ''),
          train_name: String(parsed.train_name || ''),
          journey_date: String(parsed.journey_date || new Date().toISOString().slice(0, 10)),
          boarding_station: String(parsed.boarding_station || ''),
          destination_station: String(parsed.destination_station || ''),
          booking_date: String(parsed.booking_date || new Date().toISOString().slice(0, 10)),
          total_fare: Number(parsed.total_fare) || 0,
          extraction_method: 'gemini',
          raw_text_preview: rawText.slice(0, 1000),
          passengers: paxList,
        };
      }
    } catch (err) {
      console.error('Gemini ticket extraction fallback to PDF text parser:', err);
    }
  }

  if (rawText.trim()) {
    return {
      ...parseIrctcTextHeuristic(rawText),
      extraction_method: 'pdf_text_parser',
    };
  }

  return {
    pnr: '',
    train_number: '13352',
    train_name: 'Alappuzha - Dhanbad Express',
    journey_date: new Date().toISOString().slice(0, 10),
    boarding_station: '',
    destination_station: '',
    booking_date: new Date().toISOString().slice(0, 10),
    total_fare: 0,
    extraction_method: 'manual_fallback',
    passengers: [],
  };
}
