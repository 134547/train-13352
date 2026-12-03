import React, { useEffect, useMemo, useState } from 'react';
import { Armchair, Download, MapPin, Phone, Printer, Search, Ticket, Train, Users, X } from 'lucide-react';
import { apiFetch, formatINR, getAuthFileUrl } from '../lib/api';
import { exportToExcel, exportToPdf } from '../lib/exportEngine';
import { EmptyState } from '../components/UiPrimitives';
import type { Journey } from '../types';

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

interface RakeSlot {
  code: string;
  label: string;
  cls: string;
  isEngine?: boolean;
  coachData?: CoachCard;
}

const STANDARD_13352_RAKE: Array<{ code: string; label: string; cls: string }> = [
  { code: 'SLR-1', label: 'SLR', cls: 'Guard' },
  { code: 'GEN-1', label: 'GEN', cls: 'General' },
  { code: 'GEN-2', label: 'GEN', cls: 'General' },
  { code: 'A1', label: 'A1', cls: '2A' },
  { code: 'B1', label: 'B1', cls: '3A' },
  { code: 'B2', label: 'B2', cls: '3A' },
  { code: 'B3', label: 'B3', cls: '3A' },
  { code: 'B4', label: 'B4', cls: '3A' },
  { code: 'B5', label: 'B5', cls: '3A' },
  { code: 'B6', label: 'B6', cls: '3A' },
  { code: 'PC', label: 'PC', cls: 'Pantry' },
  { code: 'S1', label: 'S1', cls: 'SL' },
  { code: 'S2', label: 'S2', cls: 'SL' },
  { code: 'S3', label: 'S3', cls: 'SL' },
  { code: 'S4', label: 'S4', cls: 'SL' },
  { code: 'S5', label: 'S5', cls: 'SL' },
  { code: 'S6', label: 'S6', cls: 'SL' },
  { code: 'S7', label: 'S7', cls: 'SL' },
  { code: 'S8', label: 'S8', cls: 'SL' },
  { code: 'S9', label: 'S9', cls: 'SL' },
  { code: 'GEN-3', label: 'GEN', cls: 'General' },
  { code: 'EOG', label: 'EOG', cls: 'Power' },
];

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
  const ring = isSelected ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-[1.02]' : '';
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

function getCoachDabbaGradient(coachType: string, isSelected: boolean): string {
  const activeRing = isSelected ? 'ring-2 ring-offset-2 ring-blue-600 dark:ring-blue-400 -translate-y-0.5' : 'hover:-translate-y-0.5';
  if (coachType === '2A') {
    return `bg-gradient-to-b from-purple-600 to-indigo-700 text-white border-purple-400 shadow-md ${activeRing}`;
  }
  if (coachType === '3A') {
    return `bg-gradient-to-b from-cyan-600 to-blue-700 text-white border-cyan-400 shadow-md ${activeRing}`;
  }
  return `bg-gradient-to-b from-emerald-600 to-teal-700 text-white border-emerald-400 shadow-md ${activeRing}`;
}

export const CoachesModule: React.FC<CoachesModuleProps> = ({ onNotify }) => {
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [selectedJourneyId, setSelectedJourneyId] = useState<string>('');
  const [coaches, setCoaches] = useState<CoachCard[]>([]);
  const [activeCoach, setActiveCoach] = useState<CoachCard | null>(null);
  const [coachDetail, setCoachDetail] = useState<{
    coach_name: string;
    coach_type: string;
    total_berths: number;
    passengers: CoachPassenger[];
  } | null>(null);
  const [selectedPassenger, setSelectedPassenger] = useState<CoachPassenger | null>(null);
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

  useEffect(() => {
    const url = selectedJourneyId ? `/api/coaches?journeyId=${selectedJourneyId}` : '/api/coaches';
    apiFetch<{ coaches: CoachCard[] }>(url)
      .then((res) => {
        const list = res.coaches || [];
        setCoaches(list);
        if (list.length) {
          setActiveCoach(list[0]);
        } else {
          setActiveCoach(null);
          setCoachDetail(null);
        }
      })
      .catch((err) => onNotify('error', err instanceof Error ? err.message : 'Failed to load coaches'));
  }, [selectedJourneyId]);

  useEffect(() => {
    if (!activeCoach) return;
    setSelectedPassenger(null);
    apiFetch<typeof coachDetail>(`/api/coaches/${activeCoach.journey_id}/${encodeURIComponent(activeCoach.coach_name)}`)
      .then(setCoachDetail)
      .catch(() => {});
  }, [activeCoach]);

  // Build Full Train Formation (Engine + Standard Rake + any additional DB coaches)
  const fullTrainRake = useMemo<RakeSlot[]>(() => {
    const coachByCode = new Map<string, CoachCard>();
    for (const c of coaches) {
      coachByCode.set(c.coach_name.toUpperCase(), c);
    }

    const slots: RakeSlot[] = STANDARD_13352_RAKE.map((slot) => {
      const match = coachByCode.get(slot.label.toUpperCase());
      if (match) coachByCode.delete(slot.label.toUpperCase());
      return {
        code: slot.code,
        label: slot.label,
        cls: match?.coach_type || slot.cls,
        coachData: match,
      };
    });

    // Append any extra booked coaches not in standard rake (e.g., S10, M1, B7) before rear GEN/EOG
    const extras = Array.from(coachByCode.values()).map((c) => ({
      code: c.coach_name,
      label: c.coach_name,
      cls: c.coach_type,
      coachData: c,
    }));

    if (extras.length > 0) {
      const insertAt = Math.max(0, slots.length - 2);
      slots.splice(insertAt, 0, ...extras);
    }

    return slots;
  }, [coaches]);

  const selectedJourneyObj = journeys.find((j) => String(j.id) === selectedJourneyId);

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

  // Build visual bays for Sleeper / 3A (8 seats per bay) or 2A (6 seats per bay)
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
    const bay = bays[bayIndex];
    if (!bay) return null;
    return bay;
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

  const totalBookedInTrain = coaches.reduce((acc, c) => acc + Number(c.passenger_count || 0), 0);

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Full Train Formation, Coach &amp; Seat Directory</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Color-highlighted train coaches with booked tickets — click any coach dabba or colored seat to inspect student, bay, and berth details.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedJourneyId}
            onChange={(e) => setSelectedJourneyId(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
          >
            <option value="">All Journeys</option>
            {journeys.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
          </select>

          {coachDetail && (
            <>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Coach</span>
              </button>
              <button
                type="button"
                onClick={() => exportToPdf({
                  title: `Coach ${coachDetail.coach_name} (${coachDetail.coach_type}) Passenger Chart`,
                  columns: exportCols,
                  rows: filteredPassengers.map((p) => ({ ...p, student_name: p.student_name || p.passenger_name })) as unknown as Record<string, unknown>[],
                  fileName: `Coach_${coachDetail.coach_name}_Chart`,
                  reportType: 'Coach Passenger Report',
                })}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white px-3 py-2 text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={() => exportToExcel({
                  fileName: `Coach_${coachDetail.coach_name}_Passengers`,
                  reportName: `Coach ${coachDetail.coach_name} Passengers`,
                  sheets: [{ name: coachDetail.coach_name, columns: exportCols, rows: filteredPassengers as unknown as Record<string, unknown>[] }],
                })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
              >
                <span>Excel</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* FULL TRAIN FORMATION / RAKE DIAGRAM */}
      <div className="no-print rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-[#0B1938] text-white flex items-center justify-center shrink-0">
              <Train className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Train {selectedJourneyObj?.train_number || '13352'} {selectedJourneyObj?.train_name || 'Dhanbad Express'} — Complete Train Formation
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Colored coaches have our student tickets ({totalBookedInTrain} students across {coaches.length} booked coaches). Click any colored coach to view seats.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
              <span className="w-3 h-3 rounded bg-emerald-600 inline-block" /> SL Sleeper (Booked)
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-700 dark:text-cyan-400">
              <span className="w-3 h-3 rounded bg-cyan-600 inline-block" /> 3A AC (Booked)
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-purple-700 dark:text-purple-400">
              <span className="w-3 h-3 rounded bg-purple-600 inline-block" /> 2A AC (Booked)
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-500">
              <span className="w-3 h-3 rounded bg-slate-200 dark:bg-slate-700 inline-block" /> No Tickets
            </span>
          </div>
        </div>

        {/* Scrollable Horizontal Train Track & Coaches */}
        <div className="overflow-x-auto pb-2 pt-1">
          <div className="inline-flex flex-col min-w-max">
            <div className="flex items-end gap-1 px-2">
              {/* Locomotive Engine */}
              <div className="relative flex flex-col items-center justify-between w-24 h-20 rounded-tl-3xl rounded-tr-lg rounded-b-md bg-gradient-to-b from-rose-600 via-red-700 to-slate-900 text-white border border-red-500 p-2 shadow-md shrink-0">
                <div className="text-[10px] font-mono font-bold tracking-wider uppercase">WAP-7 LOCO</div>
                <div className="flex gap-1.5 my-0.5">
                  <span className="w-3 h-2.5 rounded-sm bg-amber-300/90" />
                  <span className="w-4 h-2.5 rounded-sm bg-sky-200/90" />
                </div>
                <div className="text-xs font-mono font-bold">{selectedJourneyObj?.train_number || '13352'}</div>
                <div className="flex justify-between w-full px-1 -mb-3">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-800 border border-slate-500" />
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-800 border border-slate-500" />
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-800 border border-slate-500" />
                </div>
              </div>

              {/* Connected Coaches */}
              {fullTrainRake.map((slot) => {
                const c = slot.coachData;
                const hasTickets = Boolean(c && c.passenger_count > 0);
                const isSelected = Boolean(c && activeCoach?.coach_name === c.coach_name && activeCoach?.journey_id === c.journey_id);

                return (
                  <React.Fragment key={slot.code}>
                    {/* Coupler Bar */}
                    <div className="w-2 h-1.5 bg-slate-500 dark:bg-slate-600 mb-3 shrink-0 rounded-full" />

                    <button
                      type="button"
                      disabled={!hasTickets}
                      onClick={() => c && setActiveCoach(c)}
                      title={
                        hasTickets
                          ? `Coach ${slot.label} (${slot.cls}) — ${c!.passenger_count} student tickets (${c!.confirmed_count} confirmed)`
                          : `Coach ${slot.label} (${slot.cls}) — No student tickets`
                      }
                      className={`relative flex flex-col items-center justify-between w-20 h-20 rounded-md border p-1.5 transition-all shrink-0 ${
                        hasTickets
                          ? `${getCoachDabbaGradient(slot.cls, isSelected)} cursor-pointer`
                          : 'bg-slate-100 dark:bg-slate-800/80 border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 cursor-default opacity-75'
                      }`}
                    >
                      <div className="w-full flex items-center justify-between text-[9px] font-mono">
                        <span className="font-bold opacity-90">{slot.cls}</span>
                        {hasTickets && (
                          <span className="px-1 py-0.2 rounded bg-black/25 text-white font-bold">
                            {c!.passenger_count}
                          </span>
                        )}
                      </div>

                      {/* Coach Windows Strip */}
                      <div className="grid grid-cols-4 gap-0.5 w-full px-0.5">
                        {Array.from({ length: 4 }).map((_, i) => (
                          <span
                            key={i}
                            className={`h-2.5 rounded-[2px] ${
                              hasTickets ? 'bg-amber-100/90' : 'bg-slate-300 dark:bg-slate-700'
                            }`}
                          />
                        ))}
                      </div>

                      <div className="text-xs font-extrabold tracking-tight">
                        {slot.label}
                      </div>

                      {/* Bogie Wheels */}
                      <div className="flex justify-between w-full px-1.5 -mb-3">
                        <span className="w-2.5 h-2.5 rounded-full bg-slate-800 border border-slate-500" />
                        <span className="w-2.5 h-2.5 rounded-full bg-slate-800 border border-slate-500" />
                      </div>
                    </button>
                  </React.Fragment>
                );
              })}
            </div>

            {/* Steel Railway Track Line */}
            <div className="mt-2 h-1.5 w-full rounded-full bg-gradient-to-r from-slate-500 via-slate-400 to-slate-500 dark:from-slate-700 dark:via-slate-600 dark:to-slate-700" />
          </div>
        </div>
      </div>

      {coaches.length === 0 ? (
        <EmptyState
          icon={<Armchair className="w-5 h-5" />}
          title="No booked coach tickets yet"
          description="The full train formation is shown above. Once railway tickets are uploaded or added, every coach carrying DHIU students will light up in color with interactive seats."
        />
      ) : (
        <>
          {/* Quick Coach Selector Strip */}
          <div className="no-print grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2.5">
            {coaches.map((c) => {
              const isSelected = activeCoach?.coach_name === c.coach_name && activeCoach?.journey_id === c.journey_id;
              return (
                <button
                  key={`${c.journey_id}-${c.coach_name}`}
                  type="button"
                  onClick={() => setActiveCoach(c)}
                  className={`rounded-xl border p-3 text-left transition-colors ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 ring-1 ring-blue-600'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-400'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{c.coach_name}</span>
                    <span className="text-[11px] font-mono text-slate-500">{c.coach_type}</span>
                  </div>
                  <div className="text-xs font-semibold text-blue-600 dark:text-blue-400 mt-1">
                    {c.passenger_count} Students
                  </div>
                  <div className="text-[11px] text-slate-500">{c.confirmed_count} confirmed</div>
                </button>
              );
            })}
          </div>

          {coachDetail && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              {/* Colorful Interactive Berth Layout */}
              <div className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      Coach {coachDetail.coach_name} ({coachDetail.coach_type}) — {coachDetail.total_berths} Berths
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

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 max-h-[600px] overflow-y-auto pr-1">
                  {bays.map((bay) => {
                    const mainSeats = bay.seats.filter((s) => !['SL', 'SU'].includes(s.berth));
                    const sideSeats = bay.seats.filter((s) => ['SL', 'SU'].includes(s.berth));
                    const bayOccupied = bay.seats.filter((s) => s.occupant).length;

                    return (
                      <div key={bay.bayNumber} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2.5 space-y-2">
                        <div className="flex items-center justify-between text-[10px] font-mono font-semibold text-slate-500">
                          <span>Bay {bay.bayNumber}</span>
                          {bayOccupied > 0 && (
                            <span className="text-blue-600 dark:text-blue-400">{bayOccupied} booked</span>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {mainSeats.map((s) => {
                            const occ = s.occupant;
                            const isSel = Boolean(occ && selectedPassenger?.id === occ.id);
                            return (
                              <button
                                key={s.seatNo}
                                type="button"
                                disabled={!occ}
                                onClick={() => occ && setSelectedPassenger(occ)}
                                className={`rounded-lg border p-1.5 text-left transition-all min-h-[50px] ${getColorfulSeatStyle(occ, s.berth, isSel)}`}
                              >
                                <div className="flex items-center justify-between text-[10px] font-mono font-bold">
                                  <span>{s.seatNo}</span>
                                  <span>{occ?.berth_type || s.berth}</span>
                                </div>
                                <div className="text-[10px] truncate font-semibold mt-0.5">
                                  {occ ? (occ.student_name || occ.passenger_name) : 'Empty'}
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
                              const isSel = Boolean(occ && selectedPassenger?.id === occ.id);
                              return (
                                <button
                                  key={s.seatNo}
                                  type="button"
                                  disabled={!occ}
                                  onClick={() => occ && setSelectedPassenger(occ)}
                                  className={`rounded-lg border p-1.5 text-left transition-all min-h-[48px] ${getColorfulSeatStyle(occ, s.berth, isSel)}`}
                                >
                                  <div className="flex items-center justify-between text-[10px] font-mono font-bold">
                                    <span>{s.seatNo}</span>
                                    <span>{occ?.berth_type || s.berth}</span>
                                  </div>
                                  <div className="text-[10px] truncate font-semibold mt-0.5">
                                    {occ ? (occ.student_name || occ.passenger_name) : 'Empty'}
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
              <div className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-blue-600" />
                    <span>Coach {coachDetail.coach_name} Students ({filteredPassengers.length})</span>
                  </h2>
                  <label className="no-print flex items-center gap-1.5 text-[11px] cursor-pointer">
                    <input type="checkbox" checked={groupByDistrict} onChange={(e) => setGroupByDistrict(e.target.checked)} />
                    <span>Group by District</span>
                  </label>
                </div>

                <div className="no-print relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search seat, name, PNR, district..."
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs"
                  />
                </div>

                <div className="max-h-[540px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredPassengers.map((p) => {
                    const bCode = p.berth_type || (p.seat_number ? getBerthTypeForSeat(p.seat_number, coachDetail.coach_type) : '');
                    const isSel = selectedPassenger?.id === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedPassenger(p)}
                        className={`w-full text-left py-2.5 px-2.5 rounded-lg transition-colors flex items-center justify-between gap-3 ${
                          isSel ? 'bg-blue-50 dark:bg-blue-950/50' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className={`w-10 h-10 rounded-lg font-mono text-xs font-bold flex flex-col items-center justify-center shrink-0 ${
                            p.booking_status !== 'Confirmed'
                              ? 'bg-amber-400 text-slate-950'
                              : bCode === 'LB' ? 'bg-blue-600 text-white'
                              : bCode === 'MB' ? 'bg-emerald-600 text-white'
                              : bCode === 'UB' ? 'bg-violet-600 text-white'
                              : bCode === 'SL' ? 'bg-cyan-600 text-white'
                              : bCode === 'SU' ? 'bg-rose-600 text-white'
                              : 'bg-slate-900 text-white'
                          }`}>
                            <span>{p.seat_number || 'WL'}</span>
                            <span className="text-[9px] font-normal opacity-90">{bCode}</span>
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {p.student_name || p.passenger_name}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {p.class_name || '—'} · {p.district_name || '—'}{p.village_name ? `, ${p.village_name}` : ''}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300">{p.pnr}</div>
                          <div className={`text-[10px] font-semibold ${p.booking_status === 'Confirmed' ? 'text-emerald-600' : 'text-amber-600'}`}>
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

      {/* Selected Seat, Student & Same-Bay Compartment Inspector Modal */}
      {selectedPassenger && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                {selectedPassenger.photo_path ? (
                  <img src={getAuthFileUrl(selectedPassenger.photo_path) || ''} alt="" className="w-12 h-12 rounded-full object-cover border" />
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
                    {selectedPassenger.student_uid || 'Unlinked'} · {selectedPassenger.course_code || ''} {selectedPassenger.class_name || ''}
                    {selectedPassenger.father_name ? ` · S/O ${selectedPassenger.father_name}` : ''}
                  </div>
                </div>
              </div>
              <button type="button" onClick={() => setSelectedPassenger(null)} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4 text-slate-400" />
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
                  {selectedPassenger.train_number} ({selectedPassenger.boarding_station || 'SRR'} → {selectedPassenger.destination_station || 'RNC'})
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">PNR &amp; Journey Date</span>
                <span className="font-mono font-medium">{selectedPassenger.pnr} · {selectedPassenger.journey_date}</span>
              </div>
              <div>
                <span className="text-slate-500 flex items-center gap-1"><MapPin className="w-3 h-3" /> Home Address</span>
                <span className="font-medium">
                  {[selectedPassenger.village_name, selectedPassenger.block_name, selectedPassenger.district_name].filter(Boolean).join(', ') || '—'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 flex items-center gap-1"><Phone className="w-3 h-3" /> Contact</span>
                <span className="font-mono">{selectedPassenger.phone || selectedPassenger.whatsapp || '—'}</span>
              </div>
            </div>

            {/* Same Bay Companions: Kiska Kiska Kahan Kahan Hai */}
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
                        onClick={() => occ && setSelectedPassenger(occ)}
                        className={`rounded-lg border p-2 text-left flex items-center justify-between gap-2 ${
                          isSelf
                            ? 'border-blue-600 bg-blue-600 text-white'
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
                            {occ ? (occ.student_name || occ.passenger_name) : 'Empty Berth'}
                          </div>
                        </div>
                        {occ && (
                          <span className={`text-[10px] shrink-0 ${isSelf ? 'text-blue-100' : 'text-slate-500'}`}>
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
                  <span className="font-mono font-bold text-emerald-600">{formatINR(selectedPassenger.financial.total_received)}</span>
                </div>
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5">
                  <span className="text-slate-500 block">Personal + Group Exp</span>
                  <span className="font-mono font-bold text-rose-600">
                    {formatINR(selectedPassenger.financial.personal_expenses + selectedPassenger.financial.group_expenses)}
                  </span>
                </div>
                <div className="col-span-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 p-2.5 flex items-center justify-between">
                  <span className="font-semibold text-emerald-800 dark:text-emerald-200">Remaining Khatabook Balance</span>
                  <span className="font-mono font-bold text-emerald-800 dark:text-emerald-200">{formatINR(selectedPassenger.financial.balance)}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
