import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Armchair,
  Download,
  MapPin,
  Phone,
  Printer,
  Search,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, formatINR, getAuthFileUrl } from '../lib/api';
import { exportToExcel, exportToPdf } from '../lib/exportEngine';
import { EmptyState } from '../components/UiPrimitives';
import {
  Train3DViewer,
  type Train3DCoachSlot,
  type Train3DPassenger,
} from '../components/Train3DViewer';
import type { Journey, TicketPassenger } from '../types';

interface CoachesModuleProps {
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

interface CoachCard {
  journey_id: number;
  journey_name: string;
  coach_name: string;
  coach_type: string;
  total_berths: number;
  passenger_count: number;
  confirmed_count: number;
}

interface CoachPassenger {
  id: number;
  student_id: number | null;
  student_uid: string | null;
  student_name: string | null;
  father_name: string | null;
  passenger_name: string;
  photo_path: string | null;
  phone: string | null;
  whatsapp: string | null;
  course_code: string | null;
  class_name: string | null;
  state_name: string | null;
  district_name: string | null;
  block_name: string | null;
  village_name: string | null;
  pnr: string;
  train_number: string;
  train_name: string | null;
  journey_date: string;
  boarding_station: string | null;
  destination_station: string | null;
  coach: string;
  seat_number: number | null;
  berth_type: string | null;
  booking_status: string;
  fare: number;
  financial: {
    total_received: number;
    personal_expenses: number;
    group_expenses: number;
    balance: number;
  } | null;
}

const STANDARD_13352_3D_RAKE: Array<{
  code: string;
  label: string;
  cls: Train3DCoachSlot['cls'];
  title: string;
  totalBerths: number;
}> = [
  { code: 'ENGINE', label: 'ENGINE', cls: 'LOCO', title: 'WAP-7 Electric Locomotive', totalBerths: 0 },
  { code: 'SLR1', label: 'SLR1', cls: 'SLR', title: 'Luggage / Guard Van', totalBerths: 0 },
  { code: 'GS1', label: 'GS1', cls: 'GS', title: 'General Unreserved', totalBerths: 72 },
  { code: 'GS2', label: 'GS2', cls: 'GS', title: 'General Unreserved', totalBerths: 72 },
  { code: 'H1', label: 'H1', cls: '1A', title: 'First AC (1A)', totalBerths: 24 },
  { code: 'A1', label: 'A1', cls: '2A', title: 'AC 2 Tier (2A)', totalBerths: 48 },
  { code: 'A2', label: 'A2', cls: '2A', title: 'AC 2 Tier (2A)', totalBerths: 48 },
  { code: 'B1', label: 'B1', cls: '3A', title: 'AC 3 Tier (3A)', totalBerths: 64 },
  { code: 'B2', label: 'B2', cls: '3A', title: 'AC 3 Tier (3A)', totalBerths: 64 },
  { code: 'B3', label: 'B3', cls: '3A', title: 'AC 3 Tier (3A)', totalBerths: 64 },
  { code: 'B4', label: 'B4', cls: '3A', title: 'AC 3 Tier (3A)', totalBerths: 64 },
  { code: 'B5', label: 'B5', cls: '3A', title: 'AC 3 Tier (3A)', totalBerths: 64 },
  { code: 'B6', label: 'B6', cls: '3A', title: 'AC 3 Tier (3A)', totalBerths: 64 },
  { code: 'PC', label: 'PC', cls: 'PC', title: 'Pantry Car (Khana)', totalBerths: 0 },
  { code: 'S1', label: 'S1', cls: 'SL', title: 'Sleeper Class (SL)', totalBerths: 72 },
  { code: 'S2', label: 'S2', cls: 'SL', title: 'Sleeper Class (SL)', totalBerths: 72 },
  { code: 'S3', label: 'S3', cls: 'SL', title: 'Sleeper Class (SL)', totalBerths: 72 },
  { code: 'S4', label: 'S4', cls: 'SL', title: 'Sleeper Class (SL)', totalBerths: 72 },
  { code: 'S5', label: 'S5', cls: 'SL', title: 'Sleeper Class (SL)', totalBerths: 72 },
  { code: 'S6', label: 'S6', cls: 'SL', title: 'Sleeper Class (SL)', totalBerths: 72 },
  { code: 'S7', label: 'S7', cls: 'SL', title: 'Sleeper Class (SL)', totalBerths: 72 },
  { code: 'S8', label: 'S8', cls: 'SL', title: 'Sleeper Class (SL)', totalBerths: 72 },
  { code: 'GS3', label: 'GS3', cls: 'GS', title: 'General Unreserved', totalBerths: 72 },
  { code: 'GS4', label: 'GS4', cls: 'GS', title: 'General Unreserved', totalBerths: 72 },
  { code: 'SLR2', label: 'SLR2', cls: 'SLR', title: 'Rear Guard / Power Van', totalBerths: 0 },
];

function inferCoachClass(coachCode: string, coachType?: string | null): Train3DCoachSlot['cls'] {
  const c = coachCode.toUpperCase();
  const t = (coachType || '').toUpperCase();
  if (t === '1A' || c.startsWith('H')) return '1A';
  if (t === '2A' || c.startsWith('A')) return '2A';
  if (t === '3A' || t === '3E' || c.startsWith('B') || c.startsWith('M')) return '3A';
  if (c === 'PC') return 'PC';
  if (c.startsWith('SLR') || c === 'EOG') return 'SLR';
  if (c.startsWith('GS') || c.startsWith('GEN')) return 'GS';
  return 'SL';
}

const BERTH_FULL_NAME: Record<string, string> = {
  LB: 'Lower Berth',
  MB: 'Middle Berth',
  UB: 'Upper Berth',
  SL: 'Side Lower',
  SU: 'Side Upper',
};

function getBerthTypeForSeat(seatNum: number, coachType: string): string {
  if (coachType === '2A') {
    const mod = ((seatNum - 1) % 6) + 1;
    if (mod === 1 || mod === 3) return 'LB';
    if (mod === 2 || mod === 4) return 'UB';
    if (mod === 5) return 'SL';
    return 'SU';
  }
  const mod = ((seatNum - 1) % 8) + 1;
  if (mod === 1 || mod === 4) return 'LB';
  if (mod === 2 || mod === 5) return 'MB';
  if (mod === 3 || mod === 6) return 'UB';
  if (mod === 7) return 'SL';
  return 'SU';
}

function getColorfulSeatStyle(occupant: CoachPassenger | null, berth: string, isSelected: boolean): string {
  if (!occupant) {
    return 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-400 cursor-default';
  }
  const ring = isSelected ? 'ring-2 ring-offset-2 ring-emerald-500 scale-[1.02]' : '';
  if (occupant.booking_status !== 'Confirmed') {
    return `bg-amber-400 dark:bg-amber-600 text-slate-950 dark:text-white border-amber-500 hover:bg-amber-500 cursor-pointer shadow-sm ${ring}`;
  }
  const b = (occupant.berth_type || berth).toUpperCase();
  if (b === 'LB') return `bg-blue-600 text-white border-blue-700 hover:bg-blue-700 cursor-pointer shadow-sm ${ring}`;
  if (b === 'MB') return `bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700 cursor-pointer shadow-sm ${ring}`;
  if (b === 'UB') return `bg-violet-600 text-white border-violet-700 hover:bg-violet-700 cursor-pointer shadow-sm ${ring}`;
  if (b === 'SL') return `bg-cyan-600 text-white border-cyan-700 hover:bg-cyan-700 cursor-pointer shadow-sm ${ring}`;
  if (b === 'SU') return `bg-rose-600 text-white border-rose-700 hover:bg-rose-700 cursor-pointer shadow-sm ${ring}`;
  return `bg-indigo-600 text-white border-indigo-700 hover:bg-indigo-700 cursor-pointer shadow-sm ${ring}`;
}

export const CoachesModule: React.FC<CoachesModuleProps> = ({ onNotify }) => {
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [selectedJourneyId, setSelectedJourneyId] = useState<string>('');
  const [coaches, setCoaches] = useState<CoachCard[]>([]);
  const [allTickets, setAllTickets] = useState<TicketPassenger[]>([]);
  const [activeCoachCode, setActiveCoachCode] = useState<string>('S1');
  const [coachDetail, setCoachDetail] = useState<{
    coach_name: string;
    coach_type: string;
    total_berths: number;
    passengers: CoachPassenger[];
  } | null>(null);
  const [selectedPassenger, setSelectedPassenger] = useState<CoachPassenger | null>(null);
  const [selected3DPassengerId, setSelected3DPassengerId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [groupByDistrict, setGroupByDistrict] = useState(false);

  useEffect(() => {
    apiFetch<{ journeys: Journey[] }>('/api/journeys?archived=all')
      .then((res) => {
        setJourneys(res.journeys || []);
        if (res.journeys?.length) setSelectedJourneyId(String(res.journeys[0].id));
      })
      .catch(() => {});
  }, []);

  // Load both coaches summary AND all passengers in the journey (for full 3D train & instant name finder)
  useEffect(() => {
    const coachUrl = selectedJourneyId ? `/api/coaches?journeyId=${selectedJourneyId}` : '/api/coaches';
    const ticketUrl = selectedJourneyId ? `/api/tickets?journeyId=${selectedJourneyId}` : '/api/tickets';

    Promise.all([
      apiFetch<{ coaches: CoachCard[] }>(coachUrl),
      apiFetch<{ passengers: TicketPassenger[] }>(ticketUrl),
    ])
      .then(([cRes, tRes]) => {
        const list = cRes.coaches || [];
        const tList = (tRes.passengers || []).filter((p) => p.booking_status !== 'Cancelled');
        setCoaches(list);
        setAllTickets(tList);
        if (list.length > 0) {
          setActiveCoachCode(list[0].coach_name.toUpperCase());
        } else {
          setActiveCoachCode('S1');
          setCoachDetail(null);
        }
      })
      .catch((err) => onNotify('error', err instanceof Error ? err.message : 'Failed to load coaches'));
  }, [selectedJourneyId, onNotify]);

  // Match activeCoach card if DB has passengers for activeCoachCode
  const activeCoachCard = useMemo(
    () => coaches.find((c) => c.coach_name.toUpperCase() === activeCoachCode.toUpperCase()) || null,
    [coaches, activeCoachCode]
  );

  // Load full enriched coach detail when active coach has booked students
  useEffect(() => {
    if (!activeCoachCard) {
      setCoachDetail(null);
      return;
    }
    apiFetch<typeof coachDetail>(
      `/api/coaches/${activeCoachCard.journey_id}/${encodeURIComponent(activeCoachCard.coach_name)}`
    )
      .then((detail) => {
        setCoachDetail(detail);
        if (selected3DPassengerId && detail) {
          const match = detail.passengers.find((p) => p.id === selected3DPassengerId);
          if (match) setSelectedPassenger(match);
        }
      })
      .catch(() => {});
  }, [activeCoachCard, selected3DPassengerId]);

  // Build Complete 3D Rake Formation (Engine + All Standard Coaches + Any Extra Booked Coach in DB)
  const train3DSlots = useMemo<Train3DCoachSlot[]>(() => {
    const paxByCoach = new Map<string, Train3DPassenger[]>();
    for (const t of allTickets) {
      const code = (t.coach || '').trim().toUpperCase();
      if (!code) continue;
      const arr = paxByCoach.get(code) || [];
      arr.push({
        id: t.id,
        student_id: t.student_id,
        student_uid: t.student_uid,
        student_name: t.student_name,
        passenger_name: t.passenger_name,
        coach: code,
        seat_number: t.seat_number,
        berth_type: t.berth_type,
        booking_status: t.booking_status,
        pnr: t.pnr,
        class_name: t.class_name,
        district_name: t.district_name,
        village_name: t.village_name,
        journey_id: t.journey_id,
      });
      paxByCoach.set(code, arr);
    }

    const coachMetaByCode = new Map<string, CoachCard>();
    for (const c of coaches) {
      coachMetaByCode.set(c.coach_name.toUpperCase(), c);
    }

    const usedCodes = new Set<string>();
    const slots: Train3DCoachSlot[] = STANDARD_13352_3D_RAKE.map((slot) => {
      usedCodes.add(slot.code);
      const dbMeta = coachMetaByCode.get(slot.code);
      const pax = paxByCoach.get(slot.code) || [];
      return {
        code: slot.code,
        label: slot.label,
        cls: dbMeta ? inferCoachClass(slot.code, dbMeta.coach_type) : slot.cls,
        title: slot.title,
        totalBerths: dbMeta?.total_berths || slot.totalBerths,
        passengers: pax,
      };
    });

    // Add any extra booked coach not in standard rake (e.g., S9, S10, B7, M1) right before GS3/SLR2
    const extras: Train3DCoachSlot[] = [];
    for (const [code, pax] of paxByCoach.entries()) {
      if (!usedCodes.has(code)) {
        const dbMeta = coachMetaByCode.get(code);
        const cls = inferCoachClass(code, dbMeta?.coach_type);
        extras.push({
          code,
          label: code,
          cls,
          title: cls === '3A' ? 'AC 3 Tier (3A)' : cls === '2A' ? 'AC 2 Tier (2A)' : 'Sleeper Class (SL)',
          totalBerths: dbMeta?.total_berths || (cls === '2A' ? 48 : cls === '3A' ? 64 : 72),
          passengers: pax,
        });
      }
    }

    if (extras.length > 0) {
      slots.splice(Math.max(0, slots.length - 3), 0, ...extras);
    }

    return slots;
  }, [coaches, allTickets]);

  const selectedJourneyObj = journeys.find((j) => String(j.id) === selectedJourneyId);

  const handle3DSelectCoach = useCallback((coachCode: string) => {
    setActiveCoachCode(coachCode.toUpperCase());
  }, []);

  const handle3DSelectPassenger = useCallback(
    (p: Train3DPassenger) => {
      setSelected3DPassengerId(p.id);
      if (p.coach) setActiveCoachCode(p.coach.toUpperCase());
      // If we already have the enriched CoachPassenger in coachDetail, open modal immediately
      if (coachDetail && coachDetail.coach_name.toUpperCase() === (p.coach || '').toUpperCase()) {
        const full = coachDetail.passengers.find((cp) => cp.id === p.id);
        if (full) {
          setSelectedPassenger(full);
          return;
        }
      }
      // Otherwise fetch enriched coach detail right away so full modal opens cleanly
      if (p.coach && p.journey_id) {
        apiFetch<typeof coachDetail>(`/api/coaches/${p.journey_id}/${encodeURIComponent(p.coach.toUpperCase())}`)
          .then((detail) => {
            if (!detail) return;
            setCoachDetail(detail);
            const full = detail.passengers.find((cp) => cp.id === p.id);
            if (full) setSelectedPassenger(full);
          })
          .catch(() => {});
      }
    },
    [coachDetail]
  );

  const filteredPassengers = useMemo(() => {
    if (!coachDetail) return [];
    let list = coachDetail.passengers;
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((p) =>
        [p.seat_number, p.student_name, p.passenger_name, p.pnr, p.district_name, p.village_name].some((v) =>
          String(v || '').toLowerCase().includes(q)
        )
      );
    }
    if (groupByDistrict) {
      list = [...list].sort((a, b) => (a.district_name || '').localeCompare(b.district_name || ''));
    }
    return list;
  }, [coachDetail, search, groupByDistrict]);

  // Build visual 2D bays for Sleeper / 3A (8 seats per bay) or 2A (6 seats per bay)
  const bays = useMemo(() => {
    if (!coachDetail) return [];
    const perBay = coachDetail.coach_type === '2A' ? 6 : 8;
    const total = coachDetail.total_berths || 72;
    const bayCount = Math.ceil(total / perBay);
    const seatMap = new Map<number, CoachPassenger>();
    for (const p of coachDetail.passengers) {
      if (p.seat_number) seatMap.set(p.seat_number, p);
    }
    return Array.from({ length: bayCount }, (_, bIdx) => {
      const start = bIdx * perBay + 1;
      const seats = Array.from({ length: perBay }, (_, sIdx) => {
        const seatNo = start + sIdx;
        if (seatNo > total) return null;
        return {
          seatNo,
          berth: getBerthTypeForSeat(seatNo, coachDetail.coach_type),
          occupant: seatMap.get(seatNo) || null,
        };
      }).filter(Boolean) as Array<{ seatNo: number; berth: string; occupant: CoachPassenger | null }>;
      return { bayNumber: bIdx + 1, seats };
    });
  }, [coachDetail]);

  // Same-bay companions when a seat is clicked
  const selectedBayCompanions = useMemo(() => {
    if (!selectedPassenger?.seat_number || !coachDetail) return null;
    const perBay = coachDetail.coach_type === '2A' ? 6 : 8;
    const bayIndex = Math.floor((selectedPassenger.seat_number - 1) / perBay);
    return bays[bayIndex] || null;
  }, [selectedPassenger, coachDetail, bays]);

  const exportCols = [
    { key: 'seat_number', label: 'Seat' },
    { key: 'berth_type', label: 'Berth' },
    { key: 'student_name', label: 'Student Name' },
    { key: 'student_uid', label: 'Student ID' },
    { key: 'class_name', label: 'Class' },
    { key: 'district_name', label: 'District' },
    { key: 'village_name', label: 'Village' },
    { key: 'pnr', label: 'PNR' },
    { key: 'booking_status', label: 'Status' },
  ];

  return (
    <div className="space-y-4">
      {/* Header + Journey Selector & Export Controls */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Coach &amp; 3D Seat Directory
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pura 3D train dekhein, coach me andar jayein, aur har seat par baithe students ko inspect karein.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedJourneyId}
            onChange={(e) => setSelectedJourneyId(e.target.value)}
            className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-900 dark:text-white"
          >
            <option value="">All Journeys</option>
            {journeys.map((j) => (
              <option key={j.id} value={j.id}>
                {j.name}
              </option>
            ))}
          </select>

          {coachDetail && (
            <>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium active:scale-[0.98]"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportToPdf({
                    title: `Coach ${coachDetail.coach_name} (${coachDetail.coach_type}) Passenger Chart`,
                    columns: exportCols,
                    rows: filteredPassengers.map((p) => ({
                      ...p,
                      student_name: p.student_name || p.passenger_name,
                    })) as unknown as Record<string, unknown>[],
                    fileName: `Coach_${coachDetail.coach_name}_Chart`,
                    reportType: 'Coach Passenger Report',
                  })
                }
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-blue-600 text-white px-3.5 py-2 text-xs font-semibold active:scale-[0.98]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportToExcel({
                    fileName: `Coach_${coachDetail.coach_name}_Passengers`,
                    reportName: `Coach ${coachDetail.coach_name} Passengers`,
                    sheets: [
                      {
                        name: coachDetail.coach_name,
                        columns: exportCols,
                        rows: filteredPassengers as unknown as Record<string, unknown>[],
                      },
                    ],
                  })
                }
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium active:scale-[0.98]"
              >
                <span>Excel</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* INTERACTIVE 3D TRAIN EXTERIOR & WALK-INSIDE COACH VIEWER */}
      <div className="no-print">
        <Train3DViewer
          trainNumber={selectedJourneyObj?.train_number || '13352'}
          trainName={selectedJourneyObj?.train_name || 'Alappuzha – Dhanbad Express'}
          stationName={selectedJourneyObj?.departure_station || 'SHORANUR JN · SRR'}
          slots={train3DSlots}
          activeCoachCode={activeCoachCode}
          selectedPassengerId={selected3DPassengerId}
          onSelectCoach={handle3DSelectCoach}
          onSelectPassenger={handle3DSelectPassenger}
        />
      </div>

      {/* Booked Coaches Quick Selector Strip */}
      {coaches.length === 0 ? (
        <EmptyState
          icon={<Armchair className="w-5 h-5" />}
          title="No booked coach tickets yet"
          description="You can still explore the 3D train and walk inside any coach above. Once tickets are uploaded, booked coaches light up in color and students appear seated on their exact 3D berths."
        />
      ) : (
        <>
          <div className="no-print flex overflow-x-auto no-scrollbar gap-2.5 pb-1 -mx-1 px-1 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
            {coaches.map((c) => {
              const isSelected = activeCoachCode.toUpperCase() === c.coach_name.toUpperCase();
              return (
                <button
                  key={`${c.journey_id}-${c.coach_name}`}
                  type="button"
                  onClick={() => setActiveCoachCode(c.coach_name.toUpperCase())}
                  className={`min-w-[116px] sm:min-w-0 shrink-0 rounded-2xl border p-3 text-left transition-all active:scale-[0.97] ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 ring-1 ring-blue-600 shadow-xs'
                      : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-400'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{c.coach_name}</span>
                    <span className="text-[11px] font-mono text-slate-500">{c.coach_type}</span>
                  </div>
                  <div className="text-xs font-semibold text-blue-600 dark:text-blue-400 mt-1 tabular-nums">
                    {c.passenger_count} Students
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums">{c.confirmed_count} confirmed</div>
                </button>
              );
            })}
          </div>

          {coachDetail && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              {/* 2D Colorful Interactive Berth Chart */}
              <div className="xl:col-span-7 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      Coach {coachDetail.coach_name} ({coachDetail.coach_type}) — 2D Berth Chart ({coachDetail.total_berths} Berths)
                    </h2>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap gap-2.5 mt-1.5">
                      <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-blue-600 inline-block" /> LB Lower</span>
                      <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" /> MB Middle</span>
                      <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-violet-600 inline-block" /> UB Upper</span>
                      <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-cyan-600 inline-block" /> SL Side Lower</span>
                      <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-rose-600 inline-block" /> SU Side Upper</span>
                      <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-amber-400 inline-block" /> RAC / WL</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 max-h-[560px] overflow-y-auto pr-1">
                  {bays.map((bay) => {
                    const mainSeats = bay.seats.filter((s) => !['SL', 'SU'].includes(s.berth));
                    const sideSeats = bay.seats.filter((s) => ['SL', 'SU'].includes(s.berth));
                    const bayOccupied = bay.seats.filter((s) => s.occupant).length;

                    return (
                      <div
                        key={bay.bayNumber}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2.5 space-y-2"
                      >
                        <div className="flex items-center justify-between text-[10px] font-mono font-semibold text-slate-500">
                          <span>Bay {bay.bayNumber}</span>
                          {bayOccupied > 0 && (
                            <span className="text-blue-600 dark:text-blue-400">{bayOccupied} booked</span>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {mainSeats.map((s) => {
                            const occ = s.occupant;
                            const isSel = Boolean(occ && selected3DPassengerId === occ.id);
                            return (
                              <button
                                key={s.seatNo}
                                type="button"
                                disabled={!occ}
                                onClick={() => {
                                  if (!occ) return;
                                  setSelected3DPassengerId(occ.id);
                                  setSelectedPassenger(occ);
                                }}
                                className={`rounded-lg border p-1.5 text-left transition-all min-h-[50px] ${getColorfulSeatStyle(occ, s.berth, isSel)}`}
                              >
                                <div className="flex items-center justify-between text-[10px] font-mono font-bold">
                                  <span>{s.seatNo}</span>
                                  <span>{occ?.berth_type || s.berth}</span>
                                </div>
                                <div className="text-[10px] truncate font-semibold mt-0.5">
                                  {occ ? occ.student_name || occ.passenger_name : 'Empty'}
                                </div>
                                {occ && (
                                  <div className="text-[9px] opacity-85 truncate">
                                    {occ.class_name || occ.district_name || occ.booking_status}
                                  </div>
                                )}
                              </button>
                            );
                          })}
                        </div>
                        {sideSeats.length > 0 && (
                          <div className="grid grid-cols-2 gap-1.5 pt-1.5 border-t border-dashed border-slate-300 dark:border-slate-700">
                            {sideSeats.map((s) => {
                              const occ = s.occupant;
                              const isSel = Boolean(occ && selected3DPassengerId === occ.id);
                              return (
                                <button
                                  key={s.seatNo}
                                  type="button"
                                  disabled={!occ}
                                  onClick={() => {
                                    if (!occ) return;
                                    setSelected3DPassengerId(occ.id);
                                    setSelectedPassenger(occ);
                                  }}
                                  className={`rounded-lg border p-1.5 text-left transition-all min-h-[48px] ${getColorfulSeatStyle(occ, s.berth, isSel)}`}
                                >
                                  <div className="flex items-center justify-between text-[10px] font-mono font-bold">
                                    <span>{s.seatNo}</span>
                                    <span>{occ?.berth_type || s.berth}</span>
                                  </div>
                                  <div className="text-[10px] truncate font-semibold mt-0.5">
                                    {occ ? occ.student_name || occ.passenger_name : 'Empty'}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Passenger Directory in Selected Coach */}
              <div className="xl:col-span-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-blue-600" />
                    <span>
                      Coach {coachDetail.coach_name} Students ({filteredPassengers.length})
                    </span>
                  </h2>
                  <label className="no-print flex items-center gap-1.5 text-[11px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={groupByDistrict}
                      onChange={(e) => setGroupByDistrict(e.target.checked)}
                    />
                    <span>Group by District</span>
                  </label>
                </div>

                <div className="no-print relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search seat, name, PNR, district..."
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs"
                  />
                </div>

                <div className="max-h-[500px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredPassengers.map((p) => {
                    const bCode =
                      p.berth_type ||
                      (p.seat_number ? getBerthTypeForSeat(p.seat_number, coachDetail.coach_type) : '');
                    const isSel = selected3DPassengerId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setSelected3DPassengerId(p.id);
                          setSelectedPassenger(p);
                        }}
                        className={`w-full text-left py-2.5 px-2.5 rounded-lg transition-colors flex items-center justify-between gap-3 ${
                          isSel ? 'bg-blue-50 dark:bg-blue-950/50' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-lg font-mono text-xs font-bold flex flex-col items-center justify-center shrink-0 ${
                              p.booking_status !== 'Confirmed'
                                ? 'bg-amber-400 text-slate-950'
                                : bCode === 'LB'
                                ? 'bg-blue-600 text-white'
                                : bCode === 'MB'
                                ? 'bg-emerald-600 text-white'
                                : bCode === 'UB'
                                ? 'bg-violet-600 text-white'
                                : bCode === 'SL'
                                ? 'bg-cyan-600 text-white'
                                : bCode === 'SU'
                                ? 'bg-rose-600 text-white'
                                : 'bg-slate-900 text-white'
                            }`}
                          >
                            <span>{p.seat_number || 'WL'}</span>
                            <span className="text-[9px] font-normal opacity-90">{bCode}</span>
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {p.student_name || p.passenger_name}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {p.class_name || '—'} · {p.district_name || '—'}
                              {p.village_name ? `, ${p.village_name}` : ''}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300">{p.pnr}</div>
                          <div
                            className={`text-[10px] font-semibold ${
                              p.booking_status === 'Confirmed' ? 'text-emerald-600' : 'text-amber-600'
                            }`}
                          >
                            {p.booking_status}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Selected Seat, Student & Same-Bay Compartment Inspector Bottom Sheet / Modal */}
      {selectedPassenger && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 sm:p-4 animate-fade-fast"
          onClick={() => setSelectedPassenger(null)}
        >
          <div
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden flex justify-center -mt-1 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                {selectedPassenger.photo_path ? (
                  <img
                    src={getAuthFileUrl(selectedPassenger.photo_path) || ''}
                    alt=""
                    className="w-12 h-12 rounded-full object-cover border"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-blue-600 text-white font-bold flex items-center justify-center">
                    {(selectedPassenger.student_name || selectedPassenger.passenger_name).slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {selectedPassenger.student_name || selectedPassenger.passenger_name}
                  </h3>
                  <div className="text-xs text-slate-500">
                    {selectedPassenger.student_uid || 'Unlinked'} · {selectedPassenger.course_code || ''}{' '}
                    {selectedPassenger.class_name || ''}
                    {selectedPassenger.father_name ? ` · S/O ${selectedPassenger.father_name}` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPassenger(null)}
                aria-label="Close seat inspector"
                className="w-9 h-9 flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 shrink-0"
              >
                <X className="w-4 h-4 text-slate-500 dark:text-slate-300" />
              </button>
            </div>

            {/* Exact Seat & Berth Position */}
            <div className="rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Ticket className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <div>
                  <div className="font-bold text-blue-900 dark:text-blue-100">
                    Coach {selectedPassenger.coach} · Seat #{selectedPassenger.seat_number || 'WL'} (
                    {BERTH_FULL_NAME[selectedPassenger.berth_type || ''] || selectedPassenger.berth_type || 'Berth'})
                  </div>
                  <div className="text-[11px] text-blue-700 dark:text-blue-300">
                    {selectedBayCompanions ? `Compartment Bay #${selectedBayCompanions.bayNumber} · ` : ''}
                    Status: <strong>{selectedPassenger.booking_status}</strong>
                  </div>
                </div>
              </div>
              <div className="font-mono font-bold text-blue-900 dark:text-blue-100">
                {selectedPassenger.fare ? formatINR(selectedPassenger.fare) : ''}
              </div>
            </div>

            {/* Student & Journey Metadata */}
            <div className="grid grid-cols-2 gap-2.5 text-xs bg-slate-50 dark:bg-slate-950 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <div>
                <span className="text-slate-500 block">Train &amp; Route</span>
                <span className="font-mono font-medium">
                  {selectedPassenger.train_number} ({selectedPassenger.boarding_station || 'SRR'} →{' '}
                  {selectedPassenger.destination_station || 'RNC'})
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">PNR &amp; Journey Date</span>
                <span className="font-mono font-medium">
                  {selectedPassenger.pnr} · {selectedPassenger.journey_date}
                </span>
              </div>
              <div>
                <span className="text-slate-500 flex items-center gap-1">
                  <MapPin className="w-3 h-3" /> Home Address
                </span>
                <span className="font-medium">
                  {[selectedPassenger.village_name, selectedPassenger.block_name, selectedPassenger.district_name]
                    .filter(Boolean)
                    .join(', ') || '—'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 flex items-center gap-1">
                  <Phone className="w-3 h-3" /> Contact
                </span>
                <span className="font-mono">{selectedPassenger.phone || selectedPassenger.whatsapp || '—'}</span>
              </div>
            </div>

            {/* Same Bay Companions: Kaun Kahan Hai */}
            {selectedBayCompanions && (
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Compartment Bay #{selectedBayCompanions.bayNumber} — Seat Positions (Kaun Kahan Hai)
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  {selectedBayCompanions.seats.map((bs) => {
                    const occ = bs.occupant;
                    const isSelf = occ?.id === selectedPassenger.id;
                    return (
                      <button
                        key={bs.seatNo}
                        type="button"
                        disabled={!occ}
                        onClick={() => {
                          if (!occ) return;
                          setSelected3DPassengerId(occ.id);
                          setSelectedPassenger(occ);
                        }}
                        className={`rounded-lg border p-2 text-left flex items-center justify-between gap-2 ${
                          isSelf
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : occ
                            ? 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-blue-500'
                            : 'border-dashed border-slate-200 dark:border-slate-800 text-slate-400'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-mono text-[10px] font-bold">
                            Seat {bs.seatNo} · {occ?.berth_type || bs.berth}
                          </div>
                          <div className="truncate font-medium text-[11px]">
                            {occ ? occ.student_name || occ.passenger_name : 'Empty Berth'}
                          </div>
                        </div>
                        {occ && (
                          <span className={`text-[10px] shrink-0 ${isSelf ? 'text-emerald-100' : 'text-slate-500'}`}>
                            {occ.class_name || ''}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Financial Khatabook Summary */}
            {selectedPassenger.financial && (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
                  <span className="text-slate-500 block">Deposited</span>
                  <span className="font-mono font-bold text-emerald-600">
                    {formatINR(selectedPassenger.financial.total_received)}
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
                  <span className="text-slate-500 block">Personal + Group Exp</span>
                  <span className="font-mono font-bold text-rose-600">
                    {formatINR(selectedPassenger.financial.personal_expenses + selectedPassenger.financial.group_expenses)}
                  </span>
                </div>
                <div className="col-span-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 p-2.5 flex items-center justify-between">
                  <span className="font-semibold text-emerald-800 dark:text-emerald-200">
                    Remaining Khatabook Balance
                  </span>
                  <span className="font-mono font-bold text-emerald-800 dark:text-emerald-200">
                    {formatINR(selectedPassenger.financial.balance)}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
