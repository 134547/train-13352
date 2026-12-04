import React, { useEffect, useState } from 'react';
import { Archive, Calendar, Edit3, FileSpreadsheet, Plus, RotateCcw, Route, Users, X } from 'lucide-react';
import { apiFetch, formatINR } from '../lib/api';
import { exportToExcel, exportToPdf } from '../lib/exportEngine';
import { ConfirmDialog, EmptyState } from '../components/UiPrimitives';
import type { AuthUser, Journey, StudentSummary } from '../types';

interface JourneysModuleProps {
  user: AuthUser;
  archivedMode?: boolean;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

const JOURNEY_STATUSES = ['Planning', 'Registration Open', 'Ticket Booking', 'Confirmed', 'Journey Started', 'In Progress', 'Completed'];

export const JourneysModule: React.FC<JourneysModuleProps> = ({ user, archivedMode = false, onNotify }) => {
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [allStudents, setAllStudents] = useState<StudentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Journey | null>(null);
  const [assignModalJourney, setAssignModalJourney] = useState<Journey | null>(null);
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]);
  const [archiveTarget, setArchiveTarget] = useState<Journey | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<Journey | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [depStation, setDepStation] = useState('Shoranur Jn (SRR)');
  const [destStation, setDestStation] = useState('Ranchi / Daltonganj');
  const [trainNumber, setTrainNumber] = useState('13352');
  const [trainName, setTrainName] = useState('Alappuzha - Dhanbad Express');
  const [status, setStatus] = useState('Planning');
  const [notes, setNotes] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [jr, st] = await Promise.all([
        apiFetch<{ journeys: Journey[] }>(`/api/journeys?archived=${archivedMode ? 'only' : 'active'}`),
        apiFetch<{ students: StudentSummary[] }>('/api/students'),
      ]);
      setJourneys(jr.journeys || []);
      setAllStudents(st.students || []);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load journeys.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [archivedMode]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setStartDate(new Date().toISOString().slice(0, 10));
    setEndDate(new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10));
    setDepStation('Shoranur Jn (SRR)');
    setDestStation('Ranchi / Daltonganj');
    setTrainNumber('13352');
    setTrainName('Alappuzha - Dhanbad Express');
    setStatus('Planning');
    setNotes('');
    setFormOpen(true);
  };

  const openEdit = (j: Journey) => {
    setEditing(j);
    setName(j.name);
    setDescription(j.description || '');
    setStartDate(j.start_date);
    setEndDate(j.end_date);
    setDepStation(j.departure_station);
    setDestStation(j.destination_station);
    setTrainNumber(j.train_number || '');
    setTrainName(j.train_name || '');
    setStatus(j.status);
    setNotes(j.notes || '');
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const body = JSON.stringify({
        name, description, start_date: startDate, end_date: endDate,
        departure_station: depStation, destination_station: destStation,
        train_number: trainNumber, train_name: trainName, status, notes,
      });
      if (editing) {
        await apiFetch(`/api/journeys/${editing.id}`, { method: 'PUT', body });
        onNotify('success', 'Journey updated.');
      } else {
        await apiFetch('/api/journeys', { method: 'POST', body });
        onNotify('success', 'Journey created.');
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save journey.');
    }
  };

  const openAssignStudents = async (j: Journey) => {
    setAssignModalJourney(j);
    try {
      const res = await apiFetch<{ students: StudentSummary[] }>(`/api/journeys/${j.id}/students`);
      setSelectedStudentIds(res.students.map((s) => s.id));
    } catch {
      setSelectedStudentIds([]);
    }
  };

  const handleAssignSubmit = async () => {
    if (!assignModalJourney) return;
    try {
      await apiFetch(`/api/journeys/${assignModalJourney.id}/students`, {
        method: 'POST',
        body: JSON.stringify({ student_ids: selectedStudentIds }),
      });
      onNotify('success', 'Students assigned to journey.');
      setAssignModalJourney(null);
      await loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Assignment failed.');
    }
  };

  const handleExportBeforeArchive = async (j: Journey) => {
    try {
      const master = await apiFetch<{
        students: Array<Record<string, unknown>>;
        passengers: Array<Record<string, unknown>>;
        transactions: Array<Record<string, unknown>>;
      }>(`/api/reports/journey/${j.id}/master`);

      await exportToExcel({
        fileName: `Journey_Archive_Export_${j.journey_code}`,
        reportName: `${j.name} Complete Export`,
        reportType: 'Journey Export',
        sheets: [
          {
            name: 'Students',
            columns: [
              { key: 'student_uid', label: 'Student ID' },
              { key: 'full_name', label: 'Name' },
              { key: 'class_name', label: 'Class' },
              { key: 'district_name', label: 'District' },
              { key: 'total_received', label: 'Received' },
              { key: 'total_expenses', label: 'Expenses' },
              { key: 'balance', label: 'Balance' },
            ],
            rows: master.students,
          },
          {
            name: 'Passengers_Tickets',
            columns: [
              { key: 'pnr', label: 'PNR' },
              { key: 'student_name', label: 'Student' },
              { key: 'coach', label: 'Coach' },
              { key: 'seat_number', label: 'Seat' },
              { key: 'berth_type', label: 'Berth' },
              { key: 'booking_status', label: 'Status' },
            ],
            rows: master.passengers,
          },
          {
            name: 'Transactions',
            columns: [
              { key: 'tx_date', label: 'Date' },
              { key: 'tx_code', label: 'Ref' },
              { key: 'tx_type', label: 'Type' },
              { key: 'title', label: 'Description' },
              { key: 'payment_method', label: 'Mode' },
              { key: 'amount', label: 'Amount' },
            ],
            rows: master.transactions,
          },
        ],
      });
      onNotify('success', 'Complete journey workbook exported.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const handleArchive = async () => {
    if (!archiveTarget) return;
    try {
      await apiFetch(`/api/journeys/${archiveTarget.id}/archive`, { method: 'POST' });
      onNotify('success', `${archiveTarget.name} archived. All financial and ticket history is preserved.`);
      setArchiveTarget(null);
      await loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Archive failed.');
    }
  };

  const handleRestore = async () => {
    if (!restoreTarget) return;
    try {
      await apiFetch(`/api/journeys/${restoreTarget.id}/restore`, { method: 'POST' });
      onNotify('success', `${restoreTarget.name} restored to active dashboard.`);
      setRestoreTarget(null);
      await loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Restore failed.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            {archivedMode ? 'Archived Journeys' : 'Journey Management'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {archivedMode
              ? 'Historical journeys archived automatically after the 5-day grace period. All accounting and ticket logs are preserved.'
              : 'Create and monitor DHIU Jharkhand group journeys, passenger allocations, and automatic 5-day grace archiving.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => exportToPdf({
              title: archivedMode ? 'Archived Journeys Report' : 'Active Journeys Report',
              columns: [
                { key: 'journey_code', label: 'Code' },
                { key: 'name', label: 'Journey Name' },
                { key: 'start_date', label: 'Start' },
                { key: 'end_date', label: 'End' },
                { key: 'total_students', label: 'Students' },
                { key: 'confirmed_seats', label: 'Seats' },
                { key: 'total_collected', label: 'Collected', isCurrency: true },
                { key: 'total_expenses', label: 'Expenses', isCurrency: true },
                { key: 'status', label: 'Status' },
              ],
              rows: journeys as unknown as Record<string, unknown>[],
              fileName: archivedMode ? 'Archived_Journeys' : 'Active_Journeys',
            })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>

          {!archivedMode && user.is_main_admin && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white px-4 py-2 text-xs font-semibold hover:bg-blue-800"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Journey</span>
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="h-48 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      ) : journeys.length === 0 ? (
        <EmptyState
          icon={archivedMode ? <Archive className="w-5 h-5" /> : <Route className="w-5 h-5" />}
          title={archivedMode ? 'No archived journeys' : 'No active journeys'}
          description={archivedMode ? 'Completed journeys move here automatically 5 days after their end date.' : 'Create your first group journey to manage students, tickets, and Khatabook finances.'}
          actionLabel={!archivedMode && user.is_main_admin ? 'Create Journey' : undefined}
          onAction={!archivedMode && user.is_main_admin ? openCreate : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {journeys.map((j) => {
            const unbooked = Math.max(0, j.total_students - j.ticketed_students);
            const balance = (j.total_collected || 0) - (j.total_expenses || 0) - (j.total_refunds || 0);
            const pct = j.total_students > 0 ? Math.round((j.ticketed_students / j.total_students) * 100) : 0;

            return (
              <div key={j.id} className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3.5 shadow-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[11px] font-mono text-slate-500">
                      {j.journey_code} · {j.duration_days} Days · <span className="text-blue-600 dark:text-blue-400 font-semibold">{j.status}</span>
                    </div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white mt-0.5 truncate">{j.name}</h2>
                    <div className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>{j.start_date} to {j.end_date}</span>
                      <span>·</span>
                      <span>Train {j.train_number || '—'}</span>
                    </div>
                  </div>
                </div>

                <div className="text-xs text-slate-600 dark:text-slate-300">
                  Route: <span className="font-semibold">{j.departure_station}</span> → <span className="font-semibold">{j.destination_station}</span>
                  {j.grace_end_date && j.status !== 'Archived' && (
                    <span className="text-slate-400"> · Auto-archive after {j.grace_end_date}</span>
                  )}
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-xs bg-slate-50 dark:bg-slate-950 rounded-xl p-3 border border-slate-200/70 dark:border-slate-800">
                  <div><span className="text-slate-500 block">Students</span><span className="font-mono font-bold">{j.total_students}</span></div>
                  <div><span className="text-slate-500 block">Ticketed</span><span className="font-mono font-bold text-emerald-600">{j.ticketed_students}</span></div>
                  <div><span className="text-slate-500 block">No Ticket</span><span className="font-mono font-bold text-amber-600">{unbooked}</span></div>
                  <div><span className="text-slate-500 block">Coaches</span><span className="font-mono font-bold">{j.total_coaches}</span></div>
                  <div><span className="text-slate-500 block">Collected</span><span className="font-mono font-bold text-emerald-600">{formatINR(j.total_collected)}</span></div>
                  <div><span className="text-slate-500 block">Balance</span><span className="font-mono font-bold">{formatINR(balance)}</span></div>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                    <span>Ticket Coverage</span>
                    <span className="font-mono">{pct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full bg-blue-600 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => handleExportBeforeArchive(j)}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Export Complete Workbook
                  </button>

                  {user.is_main_admin && (
                    <div className="flex items-center gap-2">
                      {!archivedMode ? (
                        <>
                          <button
                            type="button"
                            onClick={() => openAssignStudents(j)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Users className="w-3.5 h-3.5" />
                            <span>Assign Students</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(j)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setArchiveTarget(j)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 text-amber-700 dark:text-amber-300 text-xs font-medium hover:bg-amber-50 dark:hover:bg-amber-950/30"
                          >
                            <Archive className="w-3.5 h-3.5" />
                            <span>Archive</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setRestoreTarget(j)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Restore Journey</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create/Edit Bottom Sheet / Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs sm:p-4 overflow-y-auto animate-fade-fast">
          <div className="w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-2xl max-h-[92vh] overflow-y-auto animate-sheet-up">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mb-3" />
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold">{editing ? 'Edit Journey' : 'Create New Journey'}</h2>
              <button type="button" onClick={() => setFormOpen(false)} className="p-2 -mr-2 rounded-xl text-slate-400"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Journey Name *</label>
                <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. December Vacation Journey 2026" className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Start Date *</label>
                <input type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">End Date *</label>
                <input type="date" required value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Departure Station *</label>
                <input required value={depStation} onChange={(e) => setDepStation(e.target.value)} className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Destination Station *</label>
                <input required value={destStation} onChange={(e) => setDestStation(e.target.value)} className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Primary Train Number</label>
                <input value={trainNumber} onChange={(e) => setTrainNumber(e.target.value)} className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
              </div>
              <div>
                <label className="block font-medium mb-1">Journey Status</label>
                <select value={status} onChange={(e) => setStatus(e.target.value)} className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  {JOURNEY_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">Description</label>
                <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div className="sm:col-span-2 grid grid-cols-2 sm:flex sm:justify-end gap-2 pt-2">
                <button type="button" onClick={() => setFormOpen(false)} className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold">Cancel</button>
                <button type="submit" className="min-h-[44px] sm:min-h-0 px-5 py-2 rounded-xl bg-blue-600 text-white font-semibold">Save Journey</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assign Students Bottom Sheet / Modal */}
      {assignModalJourney && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs sm:p-4 animate-fade-fast">
          <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-2xl space-y-4 animate-sheet-up">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1" />
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold truncate pr-2">Assign Students — {assignModalJourney.name}</h3>
              <button type="button" onClick={() => setAssignModalJourney(null)} className="p-2 -mr-2 rounded-xl text-slate-400"><X className="w-5 h-5" /></button>
            </div>
            <div className="flex justify-between text-xs text-slate-500">
              <span>{selectedStudentIds.length} selected</span>
              <button type="button" onClick={() => setSelectedStudentIds(allStudents.map((s) => s.id))} className="text-blue-600 hover:underline">Select All</button>
            </div>
            <div className="max-h-72 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
              {allStudents.map((st) => {
                const checked = selectedStudentIds.includes(st.id);
                return (
                  <label key={st.id} className="flex items-center justify-between px-3 py-2 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedStudentIds((p) => [...p, st.id]);
                          else setSelectedStudentIds((p) => p.filter((x) => x !== st.id));
                        }}
                      />
                      <span className="font-medium">{st.full_name}</span>
                    </span>
                    <span className="font-mono text-slate-500">{st.class_name || ''} · {st.district_name || ''}</span>
                  </label>
                );
              })}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAssignModalJourney(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs">Cancel</button>
              <button type="button" onClick={handleAssignSubmit} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold">Save Roster</button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title="Archive Journey"
        description={`Archive "${archiveTarget?.name}"? All financial transactions, tickets, and reports remain preserved in Archived Journeys.`}
        confirmLabel="Archive Journey"
        danger={false}
        onConfirm={handleArchive}
        onCancel={() => setArchiveTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(restoreTarget)}
        title="Restore Journey"
        description={`Restore "${restoreTarget?.name}" back to the active journeys list?`}
        confirmLabel="Restore"
        danger={false}
        onConfirm={handleRestore}
        onCancel={() => setRestoreTarget(null)}
      />
    </div>
  );
};
