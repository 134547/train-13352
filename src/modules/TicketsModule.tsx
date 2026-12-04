import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileUp,
  Plus,
  Search,
  Ticket as TicketIcon,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, formatINR, getAuthFileUrl } from '../lib/api';
import { exportToCsv, exportToPdf } from '../lib/exportEngine';
import { ConfirmDialog, EmptyState } from '../components/UiPrimitives';
import type { AuthUser, Journey, StudentSummary, TicketPassenger } from '../types';

interface TicketsModuleProps {
  user: AuthUser;
  initialPnr?: string;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

interface DraftPassenger {
  passenger_name: string;
  student_id: string;
  coach: string;
  seat_number: string;
  berth_type: string;
  booking_status: 'Confirmed' | 'RAC' | 'Waiting List' | 'Cancelled' | 'Not Booked';
  fare: string;
  match_confidence?: string;
  candidate_students?: Array<{ id: number; student_uid: string; full_name: string; class_name: string | null }>;
}

export const TicketsModule: React.FC<TicketsModuleProps> = ({ user, initialPnr, onNotify }) => {
  const [passengers, setPassengers] = useState<TicketPassenger[]>([]);
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [students, setStudents] = useState<StudentSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const [journeyFilter, setJourneyFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState(initialPnr || '');

  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [docPath, setDocPath] = useState<string | null>(null);
  const [docType, setDocType] = useState('');
  const [extractionMethod, setExtractionMethod] = useState('');

  // Draft ticket form
  const [selectedJourneyId, setSelectedJourneyId] = useState('');
  const [pnr, setPnr] = useState('');
  const [trainNumber, setTrainNumber] = useState('13352');
  const [trainName, setTrainName] = useState('Alappuzha - Dhanbad Express');
  const [journeyDate, setJourneyDate] = useState(new Date().toISOString().slice(0, 10));
  const [boardingStation, setBoardingStation] = useState('SRR');
  const [destinationStation, setDestinationStation] = useState('RNC');
  const [totalFare, setTotalFare] = useState('0');
  const [draftPassengers, setDraftPassengers] = useState<DraftPassenger[]>([
    { passenger_name: '', student_id: '', coach: 'S1', seat_number: '', berth_type: 'LB', booking_status: 'Confirmed', fare: '0' },
  ]);

  const [deleteTarget, setDeleteTarget] = useState<TicketPassenger | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [tk, jr, st] = await Promise.all([
        apiFetch<{ passengers: TicketPassenger[] }>('/api/tickets'),
        apiFetch<{ journeys: Journey[] }>('/api/journeys?archived=all'),
        apiFetch<{ students: StudentSummary[] }>('/api/students'),
      ]);
      setPassengers(tk.passengers || []);
      setJourneys(jr.journeys || []);
      setStudents(st.students || []);
      if (jr.journeys?.length && !selectedJourneyId) {
        setSelectedJourneyId(String(jr.journeys[0].id));
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load tickets.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const filtered = useMemo(() => {
    return passengers.filter((p) => {
      if (journeyFilter && String(p.journey_id) !== journeyFilter) return false;
      if (statusFilter && p.booking_status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hit = [p.pnr, p.student_name, p.passenger_name, p.coach, p.seat_number, p.train_number, p.student_uid]
          .some((v) => String(v || '').toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [passengers, journeyFilter, statusFilter, search]);

  const handleExtractUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExtracting(true);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await apiFetch<{
        document_path: string;
        document_type: string;
        extracted: {
          pnr: string;
          train_number: string;
          train_name: string;
          journey_date: string;
          boarding_station: string;
          destination_station: string;
          total_fare: number;
          extraction_method: string;
          passengers: Array<{
            passenger_name: string;
            coach: string;
            seat_number: number | null;
            berth_type: string;
            booking_status: DraftPassenger['booking_status'];
            fare: number;
            matched_student_id: number | null;
            match_confidence: string;
            candidate_students: Array<{ id: number; student_uid: string; full_name: string; class_name: string | null }>;
          }>;
        };
      }>('/api/tickets/extract', { method: 'POST', body: fd });

      setDocPath(res.document_path);
      setDocType(res.document_type);
      setExtractionMethod(res.extracted.extraction_method);
      setPnr(res.extracted.pnr || '');
      setTrainNumber(res.extracted.train_number || '13352');
      setTrainName(res.extracted.train_name || '');
      setJourneyDate(res.extracted.journey_date || new Date().toISOString().slice(0, 10));
      setBoardingStation(res.extracted.boarding_station || '');
      setDestinationStation(res.extracted.destination_station || '');
      setTotalFare(String(res.extracted.total_fare || 0));

      if (res.extracted.passengers.length > 0) {
        setDraftPassengers(
          res.extracted.passengers.map((p) => ({
            passenger_name: p.passenger_name,
            student_id: p.matched_student_id ? String(p.matched_student_id) : '',
            coach: p.coach || '',
            seat_number: p.seat_number ? String(p.seat_number) : '',
            berth_type: p.berth_type || 'LB',
            booking_status: p.booking_status || 'Confirmed',
            fare: String(p.fare || 0),
            match_confidence: p.match_confidence,
            candidate_students: p.candidate_students,
          }))
        );
      }
      onNotify('info', `Ticket extracted (${res.extracted.extraction_method}). Verify passenger matches before saving.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Ticket extraction failed.');
    } finally {
      setExtracting(false);
      e.target.value = '';
    }
  };

  const handleSaveTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedJourneyId) {
      onNotify('error', 'Select a journey first.');
      return;
    }
    try {
      await apiFetch('/api/tickets', {
        method: 'POST',
        body: JSON.stringify({
          journey_id: Number(selectedJourneyId),
          pnr,
          train_number: trainNumber,
          train_name: trainName,
          journey_date: journeyDate,
          boarding_station: boardingStation,
          destination_station: destinationStation,
          total_fare: Number(totalFare) || 0,
          document_path: docPath,
          document_type: docType,
          passengers: draftPassengers.map((p) => ({
            passenger_name: p.passenger_name || students.find((s) => String(s.id) === p.student_id)?.full_name || 'Passenger',
            student_id: p.student_id ? Number(p.student_id) : null,
            coach: p.coach,
            seat_number: p.seat_number ? Number(p.seat_number) : null,
            berth_type: p.berth_type,
            booking_status: p.booking_status,
            fare: Number(p.fare) || 0,
          })),
        }),
      });
      onNotify('success', 'Verified railway ticket saved successfully.');
      setUploadModalOpen(false);
      setDocPath(null);
      await loadAll();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save ticket.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/tickets/passengers/${deleteTarget.id}`, { method: 'DELETE' });
      onNotify('success', 'Ticket passenger entry removed.');
      setDeleteTarget(null);
      await loadAll();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const openModal = () => {
    setDocPath(null);
    setExtractionMethod('');
    setPnr('');
    setDraftPassengers([
      { passenger_name: '', student_id: '', coach: 'S1', seat_number: '', berth_type: 'LB', booking_status: 'Confirmed', fare: '0' },
    ]);
    setUploadModalOpen(true);
  };

  const exportCols = [
    { key: 'pnr', label: 'PNR' },
    { key: 'train_number', label: 'Train' },
    { key: 'journey_date', label: 'Date' },
    { key: 'student_name', label: 'Student' },
    { key: 'coach', label: 'Coach' },
    { key: 'seat_number', label: 'Seat' },
    { key: 'berth_type', label: 'Berth' },
    { key: 'booking_status', label: 'Status' },
    { key: 'fare', label: 'Fare', isCurrency: true },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Railway Tickets &amp; PNR Register</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Upload IRCTC ticket PDFs or images for automatic extraction and student verification, or enter tickets manually.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportToPdf({ title: 'Railway Ticket & PNR Register', columns: exportCols, rows: filtered as unknown as Record<string, unknown>[], fileName: 'Ticket_PNR_Register' })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => exportToCsv({ fileName: 'Ticket_Register', reportName: 'Ticket Register', columns: exportCols, rows: filtered as unknown as Record<string, unknown>[] })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
          >
            <span>CSV</span>
          </button>

          {user.is_main_admin && (
            <button
              type="button"
              onClick={openModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white px-4 py-2 text-xs font-semibold hover:bg-blue-800"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Upload PDF / Add Ticket</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 shadow-xs">
        <div className="col-span-2 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3 sm:top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search PNR, student, coach, seat..."
            className="w-full min-h-[42px] sm:min-h-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <select value={journeyFilter} onChange={(e) => setJourneyFilter(e.target.value)} className="min-h-[42px] sm:min-h-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs">
          <option value="">All Journeys</option>
          {journeys.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="min-h-[42px] sm:min-h-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs">
          <option value="">All Statuses</option>
          <option value="Confirmed">Confirmed</option>
          <option value="RAC">RAC</option>
          <option value="Waiting List">Waiting List</option>
          <option value="Cancelled">Cancelled</option>
          <option value="Not Booked">Not Booked</option>
        </select>
      </div>

      {/* Mobile Ticket Pass Cards + Desktop Table */}
      {loading ? (
        <div className="h-48 rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<TicketIcon className="w-5 h-5" />}
          title="No railway tickets recorded"
          description="Upload an IRCTC ticket PDF/screenshot for automatic extraction, or enter passenger PNR details manually."
          actionLabel={user.is_main_admin ? 'Upload Ticket PDF' : undefined}
          onAction={user.is_main_admin ? openModal : undefined}
        />
      ) : (
        <>
          {/* Mobile Boarding-Pass Style Ticket Cards */}
          <div className="md:hidden space-y-2.5">
            {filtered.map((p) => (
              <div
                key={p.id}
                className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-xs space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {p.student_name || p.passenger_name}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {p.student_uid ? `${p.student_uid} · ${p.class_name || ''} · ${p.district_name || ''}` : 'Unmatched Passenger'}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono font-extrabold text-sm text-blue-700 dark:text-blue-400">
                      {p.coach || 'WL'} / {p.seat_number || '—'} {p.berth_type || ''}
                    </div>
                    <div
                      className={`text-[11px] font-semibold ${
                        p.booking_status === 'Confirmed'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : p.booking_status === 'RAC'
                          ? 'text-amber-600'
                          : 'text-rose-600'
                      }`}
                    >
                      {p.booking_status}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 dark:bg-slate-950 px-3 py-2 text-[11px] font-mono">
                  <div className="min-w-0">
                    <span className="text-[10px] text-slate-400 block font-sans">PNR</span>
                    <span className="font-bold text-slate-900 dark:text-white truncate block">{p.pnr}</span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] text-slate-400 block font-sans">Route</span>
                    <span className="font-semibold truncate block">{p.boarding_station} → {p.destination_station}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 block font-sans">Fare</span>
                    <span className="font-bold text-slate-900 dark:text-white">{formatINR(p.fare)}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                  <span className="font-mono truncate">
                    Train {p.train_number} · {p.journey_date}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {p.document_path && (
                      <a
                        href={getAuthFileUrl(p.document_path) || '#'}
                        target="_blank"
                        rel="noreferrer"
                        className="min-w-[36px] min-h-[36px] rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center"
                        title="View Original Ticket Document"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                    {user.is_main_admin && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(p)}
                        className="min-w-[36px] min-h-[36px] rounded-xl bg-red-50 dark:bg-red-950/60 text-red-600 flex items-center justify-center"
                        title="Delete Passenger Entry"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-3 text-left font-semibold">PNR &amp; Train</th>
                  <th className="py-2.5 px-3 text-left font-semibold">Passenger / Student</th>
                  <th className="py-2.5 px-3 text-left font-semibold">Route &amp; Date</th>
                  <th className="py-2.5 px-3 text-left font-semibold">Coach / Seat</th>
                  <th className="py-2.5 px-3 text-left font-semibold">Status</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Fare</th>
                  <th className="py-2.5 px-3 text-right font-semibold">Doc / Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3">
                      <div className="font-mono font-bold text-slate-900 dark:text-white">{p.pnr}</div>
                      <div className="text-[11px] text-slate-500">{p.train_number} {p.train_name ? `· ${p.train_name}` : ''}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{p.student_name || p.passenger_name}</div>
                      <div className="text-[11px] text-slate-500">
                        {p.student_uid ? `${p.student_uid} · ${p.class_name || ''} · ${p.district_name || ''}` : 'Unmatched Passenger'}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-mono">{p.boarding_station} → {p.destination_station}</div>
                      <div className="text-[11px] text-slate-500 font-mono">{p.journey_date}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold">
                      {p.coach || '—'} / {p.seat_number || '—'} {p.berth_type ? `(${p.berth_type})` : ''}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`font-semibold ${
                        p.booking_status === 'Confirmed' ? 'text-emerald-600'
                        : p.booking_status === 'RAC' ? 'text-amber-600'
                        : 'text-rose-600'
                      }`}>
                        {p.booking_status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatINR(p.fare)}</td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {p.document_path && (
                          <a
                            href={getAuthFileUrl(p.document_path) || '#'}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-600"
                            title="View Original Ticket Document"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        {user.is_main_admin && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(p)}
                            className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950 text-red-600"
                            title="Delete Passenger Entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        </>
      )}

      {/* Upload & Verify Ticket Bottom Sheet / Modal */}
      {uploadModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs sm:p-4 overflow-y-auto animate-fade-fast">
          <div className="w-full sm:max-w-4xl rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-2xl max-h-[92vh] overflow-y-auto space-y-4 animate-sheet-up">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1" />
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Upload Railway Ticket PDF / Image</h2>
              <button type="button" onClick={() => setUploadModalOpen(false)} className="p-2 -mr-2 rounded-xl text-slate-400"><X className="w-5 h-5" /></button>
            </div>

            {/* PDF / Image Auto-Extractor Dropzone */}
            <div className="rounded-xl border-2 border-dashed border-blue-300 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/20 p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">Automatic Ticket PDF / Screenshot Extraction</div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Upload an IRCTC e-ticket PDF or photo. Extracted fields and student matches are shown below for verification.
                </p>
                {extractionMethod && (
                  <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mt-1">
                    Extracted via {extractionMethod} · Document attached
                  </p>
                )}
              </div>
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer hover:bg-blue-700 shrink-0">
                <FileUp className="w-4 h-4" />
                <span>{extracting ? 'Extracting...' : 'Choose PDF / Image'}</span>
                <input type="file" accept=".pdf,image/*" onChange={handleExtractUpload} className="hidden" disabled={extracting} />
              </label>
            </div>

            <form onSubmit={handleSaveTicket} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-medium mb-1">Journey *</label>
                  <select required value={selectedJourneyId} onChange={(e) => setSelectedJourneyId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                    <option value="">Select Journey</option>
                    {journeys.map((j) => <option key={j.id} value={j.id}>{j.name} ({j.journey_code})</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">PNR Number *</label>
                  <input required value={pnr} onChange={(e) => setPnr(e.target.value)} placeholder="10-digit PNR" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Journey Date *</label>
                  <input type="date" required value={journeyDate} onChange={(e) => setJourneyDate(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Train Number *</label>
                  <input required value={trainNumber} onChange={(e) => setTrainNumber(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Train Name</label>
                  <input value={trainName} onChange={(e) => setTrainName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Boarding Station</label>
                  <input required value={boardingStation} onChange={(e) => setBoardingStation(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                </div>
                <div>
                  <label className="block font-medium mb-1">Destination Station</label>
                  <input required value={destinationStation} onChange={(e) => setDestinationStation(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
                </div>
              </div>

              {/* Passengers Verification Table */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-slate-800 dark:text-slate-200">Passengers &amp; Student Matching Verification</h3>
                  <button
                    type="button"
                    onClick={() => setDraftPassengers((prev) => [...prev, { passenger_name: '', student_id: '', coach: 'S1', seat_number: '', berth_type: 'LB', booking_status: 'Confirmed', fare: '0' }])}
                    className="text-blue-600 font-semibold hover:underline"
                  >
                    + Add Passenger Row
                  </button>
                </div>

                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {draftPassengers.map((dp, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 items-center">
                      <div className="sm:col-span-3">
                        <input
                          placeholder="Ticket Passenger Name"
                          value={dp.passenger_name}
                          onChange={(e) => setDraftPassengers((arr) => arr.map((item, i) => i === idx ? { ...item, passenger_name: e.target.value } : item))}
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <select
                          value={dp.student_id}
                          onChange={(e) => setDraftPassengers((arr) => arr.map((item, i) => i === idx ? { ...item, student_id: e.target.value } : item))}
                          className={`w-full rounded border px-2 py-1.5 bg-white dark:bg-slate-900 ${
                            dp.student_id ? 'border-emerald-400' : 'border-amber-400'
                          }`}
                        >
                          <option value="">-- Match Student --</option>
                          {students.map((st) => (
                            <option key={st.id} value={st.id}>{st.full_name} ({st.class_name || st.student_uid})</option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-1">
                        <input
                          placeholder="Coach"
                          value={dp.coach}
                          onChange={(e) => setDraftPassengers((arr) => arr.map((item, i) => i === idx ? { ...item, coach: e.target.value.toUpperCase() } : item))}
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 font-mono"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <input
                          type="number"
                          placeholder="Seat"
                          value={dp.seat_number}
                          onChange={(e) => setDraftPassengers((arr) => arr.map((item, i) => i === idx ? { ...item, seat_number: e.target.value } : item))}
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 font-mono"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <select
                          value={dp.berth_type}
                          onChange={(e) => setDraftPassengers((arr) => arr.map((item, i) => i === idx ? { ...item, berth_type: e.target.value } : item))}
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1.5"
                        >
                          {['LB', 'MB', 'UB', 'SL', 'SU', 'WS', 'MS', 'AS', 'Other'].map((b) => <option key={b} value={b}>{b}</option>)}
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <select
                          value={dp.booking_status}
                          onChange={(e) => setDraftPassengers((arr) => arr.map((item, i) => i === idx ? { ...item, booking_status: e.target.value as DraftPassenger['booking_status'] } : item))}
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5"
                        >
                          {['Confirmed', 'RAC', 'Waiting List', 'Cancelled', 'Not Booked'].map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                      </div>
                      <div className="sm:col-span-1 flex items-center gap-1">
                        <input
                          type="number"
                          placeholder="₹"
                          value={dp.fare}
                          onChange={(e) => setDraftPassengers((arr) => arr.map((item, i) => i === idx ? { ...item, fare: e.target.value } : item))}
                          className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1.5 font-mono"
                        />
                        {draftPassengers.length > 1 && (
                          <button type="button" onClick={() => setDraftPassengers((arr) => arr.filter((_, i) => i !== idx))} className="text-red-500 p-1">
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button type="button" onClick={() => setUploadModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
                <button type="submit" className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirm &amp; Save Ticket</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Ticket Passenger"
        description={`Remove ticket entry for ${deleteTarget?.student_name || deleteTarget?.passenger_name} (PNR ${deleteTarget?.pnr})?`}
        confirmLabel="Remove"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
