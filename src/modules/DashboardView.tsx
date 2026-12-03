import React, { useEffect, useState } from 'react';
import {
  Archive,
  Armchair,
  ArrowRight,
  BarChart3,
  Bell,
  BookOpen,
  Database,
  Plus,
  Route,
  Ticket,
  Train,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch, formatINR, getAuthFileUrl } from '../lib/api';
import type { AuthUser, Journey, NavModule, StudentSummary, Transaction } from '../types';

interface DashboardViewProps {
  user: AuthUser;
  onNavigate: (mod: NavModule, ctx?: { studentId?: number; journeyId?: number; reportTab?: string }) => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

const CHART_COLORS = ['#1d4ed8', '#0d9488', '#d97706', '#dc2626', '#6366f1', '#0891b2'];

export const DashboardView: React.FC<DashboardViewProps> = ({ user, onNavigate, onNotify }) => {
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<{
    metrics: Record<string, number>;
    charts: {
      courseStats: Array<{ name: string; students: number }>;
      classStats: Array<{ class_name: string; course_code: string; students: number; confirmed_tickets: number }>;
      districtStats: Array<{ district_id: number; district: string; students: number }>;
      ticketStats: Array<{ name: string; value: number }>;
      coachStats: Array<{ coach: string; passengers: number; confirmed: number }>;
      monthlyTrend: Array<{ month: string; income: number; expense: number }>;
    };
  } | null>(null);
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [students, setStudents] = useState<StudentSummary[]>([]);
  const [recentTx, setRecentTx] = useState<Transaction[]>([]);
  const [coaches, setCoaches] = useState<Array<{ journey_id: number; coach_name: string; passenger_count: number }>>([]);
  const [selectedCoach, setSelectedCoach] = useState<string>('');
  const [coachSeats, setCoachSeats] = useState<Array<{ seat_number: number | null; student_name: string | null; passenger_name: string; berth_type: string | null }>>([]);
  const [groupExpenses, setGroupExpenses] = useState<Array<{ id: number; expense_name: string; total_amount: number; members: Array<{ paid_amount: number; share_amount: number }> }>>([]);
  const [notifications, setNotifications] = useState<Array<{ id: number; title: string; message: string; created_at: string }>>([]);
  const [courseTab, setCourseTab] = useState<'ALL' | 'CHS' | 'SMS' | 'PG'>('ALL');
  const [train13352, setTrain13352] = useState<{
    liveAvailable: boolean;
    reason?: string;
    liveStatus?: {
      current_station_name?: string;
      current_station_code?: string;
      previous_station_name?: string;
      next_station_name?: string;
      delay_minutes?: number;
      status_text?: string;
      last_updated_at?: string;
    } | null;
  } | null>(null);
  const [seeding, setSeeding] = useState(false);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const [ov, jr, st, tx, ch, ge, nt, tr] = await Promise.all([
        apiFetch<typeof overview>('/api/reports/overview'),
        apiFetch<{ journeys: Journey[] }>('/api/journeys'),
        apiFetch<{ students: StudentSummary[] }>('/api/students'),
        apiFetch<{ transactions: Transaction[] }>('/api/transactions'),
        apiFetch<{ coaches: Array<{ journey_id: number; coach_name: string; passenger_count: number }> }>('/api/coaches'),
        apiFetch<{ groupExpenses: Array<{ id: number; expense_name: string; total_amount: number; members: Array<{ paid_amount: number; share_amount: number }> }> }>('/api/group-expenses'),
        apiFetch<{ notifications: Array<{ id: number; title: string; message: string; created_at: string }> }>('/api/notifications'),
        apiFetch<typeof train13352>('/api/trains/13352/live'),
      ]);
      setOverview(ov);
      setJourneys(jr.journeys || []);
      setStudents(st.students || []);
      setRecentTx((tx.transactions || []).slice(0, 6));
      const coachList = ch.coaches || [];
      setCoaches(coachList);
      if (coachList.length > 0 && !selectedCoach) {
        setSelectedCoach(coachList[0].coach_name);
      }
      setGroupExpenses(ge.groupExpenses || []);
      setNotifications((nt.notifications || []).slice(0, 4));
      setTrain13352(tr);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  useEffect(() => {
    if (!selectedCoach || coaches.length === 0) {
      setCoachSeats([]);
      return;
    }
    const found = coaches.find((c) => c.coach_name === selectedCoach) || coaches[0];
    if (!found) return;
    apiFetch<{ passengers: Array<{ seat_number: number | null; student_name: string | null; passenger_name: string; berth_type: string | null }> }>(
      `/api/coaches/${found.journey_id}/${encodeURIComponent(found.coach_name)}`
    )
      .then((res) => setCoachSeats(res.passengers || []))
      .catch(() => setCoachSeats([]));
  }, [selectedCoach, coaches]);

  const handleLoadSample = async () => {
    setSeeding(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/settings/seed-sample', { method: 'POST' });
      onNotify('success', res.message);
      await loadDashboard();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not load sample data.');
    } finally {
      setSeeding(false);
    }
  };

  if (loading || !overview) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 rounded-xl bg-slate-200 dark:bg-slate-800" />
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
        <div className="h-72 rounded-xl bg-slate-200 dark:bg-slate-800" />
      </div>
    );
  }

  const m = overview.metrics;
  const activeJourney = journeys[0];
  const isEmptySystem = m.totalStudents === 0 && m.totalJourneys === 0;

  const kpiCards = [
    { label: 'Total Students', value: String(m.totalStudents), sub: `${m.activeStudents} active`, icon: Users, accent: 'text-blue-600 dark:text-blue-400', target: 'students' as NavModule },
    { label: 'Active Journeys', value: String(m.activeJourneys), sub: `${m.archivedJourneys} archived`, icon: Route, accent: 'text-emerald-600 dark:text-emerald-400', target: 'journeys' as NavModule },
    { label: 'Total Tickets', value: String(m.totalTickets), sub: `${m.confirmedTickets} confirmed · ${m.studentsWithoutTickets} unbooked`, icon: Ticket, accent: 'text-indigo-600 dark:text-indigo-400', target: 'tickets' as NavModule },
    { label: 'Total Collection', value: formatINR(m.totalMoneyCollected), sub: `Cash ${formatINR(m.totalCashReceived)} · Online ${formatINR(m.totalOnlinePayments)}`, icon: Wallet, accent: 'text-amber-600 dark:text-amber-400', target: 'khatabook' as NavModule },
    { label: 'Total Expenses', value: formatINR(m.totalJourneyExpenses), sub: `Personal ${formatINR(m.totalPersonalExpenses)} · Group ${formatINR(m.totalGroupExpenses)}`, icon: BookOpen, accent: 'text-rose-600 dark:text-rose-400', target: 'khatabook' as NavModule },
    { label: 'Balance', value: formatINR(m.totalRemainingBalance), sub: `${formatINR(m.totalPendingPayments)} pending due`, icon: BarChart3, accent: 'text-slate-900 dark:text-white', target: 'reports' as NavModule },
  ];

  const filteredStudents = students
    .filter((s) => courseTab === 'ALL' || s.course_code === courseTab)
    .slice(0, 5);

  const totalGroupAmount = groupExpenses.reduce((acc, g) => acc + Number(g.total_amount || 0), 0);
  const totalGroupPaid = groupExpenses.reduce(
    (acc, g) => acc + (g.members || []).reduce((ms, mem) => ms + Number(mem.paid_amount || 0), 0),
    0
  );
  const groupPct = totalGroupAmount > 0 ? Math.min(100, Math.round((totalGroupPaid / totalGroupAmount) * 100)) : 0;

  return (
    <div className="space-y-5">
      {/* Hero Banner */}
      <div className="relative rounded-xl overflow-hidden bg-[#0B1938] text-white border border-slate-800">
        <img
          src="/src/assets/images/dhanbad_express_train_1796294788269.jpg"
          alt="13352 Dhanbad Express"
          className="absolute inset-0 w-full h-full object-cover opacity-25"
        />
        <div className="relative z-10 px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-[#0B1938]/95 via-[#0B1938]/80 to-transparent">
          <div>
            <h1 className="text-lg md:text-xl font-bold tracking-tight">DHIU Journey Manager</h1>
            <p className="text-xs text-slate-300 mt-0.5">
              Jharkhand Students Railway, Coach Directory &amp; Khatabook Portal · Together Towards A Better Journey
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('live-train')}
              className="rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 px-3 py-1.5 text-left transition-colors"
            >
              <div className="text-xs font-semibold">13352 Dhanbad Express</div>
              <div className="text-[11px] text-emerald-300">
                {train13352?.liveAvailable ? 'Live Tracking Active' : 'Official NTES Schedule'}
              </div>
            </button>
            {isEmptySystem && user.is_main_admin && (
              <button
                type="button"
                onClick={handleLoadSample}
                disabled={seeding}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white px-3.5 py-2 text-xs font-semibold transition-colors"
              >
                <Database className="w-4 h-4" />
                <span>{seeding ? 'Populating...' : 'Load Sample Dataset'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigate(card.target)}
              className="text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 hover:border-blue-400 dark:hover:border-blue-600 transition-colors"
            >
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                <span className="truncate font-medium">{card.label}</span>
                <Icon className={`w-4 h-4 shrink-0 ${card.accent}`} />
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
                {card.value}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                {card.sub}
              </div>
            </button>
          );
        })}
      </div>

      {/* Primary Feature Row: Active Journey + Train 13352 Status + Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Active Journey Card */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
          <div className="p-4 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Route className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>{activeJourney ? activeJourney.name : 'Active Journey'}</span>
            </h2>
            {activeJourney && (
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                {activeJourney.status}
              </span>
            )}
          </div>
          <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
            {activeJourney ? (
              <>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Dates</span>
                    <span className="font-mono font-medium">{activeJourney.start_date}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Students</span>
                    <span className="font-mono font-semibold">{activeJourney.total_students}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 block">Coaches</span>
                    <span className="font-mono font-semibold">{activeJourney.total_coaches}</span>
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-slate-500 dark:text-slate-400">Ticket Allocation</span>
                    <span className="font-mono font-semibold">
                      {activeJourney.total_students > 0
                        ? Math.round((activeJourney.ticketed_students / activeJourney.total_students) * 100)
                        : 0}% ({activeJourney.ticketed_students}/{activeJourney.total_students})
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full"
                      style={{
                        width: `${activeJourney.total_students > 0 ? Math.min(100, Math.round((activeJourney.ticketed_students / activeJourney.total_students) * 100)) : 0}%`,
                      }}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-slate-500">
                    {activeJourney.departure_station} → {activeJourney.destination_station}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('journeys', { journeyId: activeJourney.id })}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <span>{user.is_main_admin ? 'Manage Journey' : 'View Details'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </>
            ) : (
              <div className="py-4 text-center space-y-2">
                <p className="text-xs text-slate-500">No active journeys scheduled yet.</p>
                {user.is_main_admin && (
                  <button
                    type="button"
                    onClick={() => onNavigate('journeys')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 text-white px-3.5 py-2 text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create Journey</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Train 13352 Status */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Train className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Live Train Tracking (13352)</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('live-train')}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
            >
              Full Route
            </button>
          </div>

          {train13352?.liveAvailable && train13352.liveStatus ? (
            <div className="space-y-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3">
              <div className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                Current: {train13352.liveStatus.current_station_name || 'In Transit'}
                {train13352.liveStatus.current_station_code ? ` (${train13352.liveStatus.current_station_code})` : ''}
              </div>
              <div className="text-[11px] text-emerald-800 dark:text-emerald-300 truncate">
                {train13352.liveStatus.previous_station_name || '—'} → {train13352.liveStatus.next_station_name || '—'}
              </div>
              <div className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {(train13352.liveStatus.delay_minutes ?? 0) <= 0
                  ? 'On Time (0 min)'
                  : `+${train13352.liveStatus.delay_minutes} min Delay`}
              </div>
            </div>
          ) : (
            <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-1">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Verified Schedule Mode (ALLP → RNC → DHN)
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {train13352?.reason || 'Live tracking connects automatically when a Railway API key is configured by the Admin.'}
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 text-xs border-t border-slate-100 dark:border-slate-800 pt-2.5">
            <div>
              <span className="text-slate-500 block">Shoranur (SRR)</span>
              <span className="font-mono font-semibold">09:40 Dep (Day 1)</span>
            </div>
            <div>
              <span className="text-slate-500 block">Ranchi Jn (RNC)</span>
              <span className="font-mono font-semibold">03:35 Arr (Day 3)</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('rnc-dto-trains')}
            className="w-full py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5"
          >
            <span>Ranchi → Daltonganj Trains</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Quick Actions / Navigation */}
        <div className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
            {user.is_main_admin ? 'Quick Actions' : 'Quick Navigation'}
          </h2>
          <div className="grid grid-cols-2 gap-2 flex-1">
            {[
              { label: user.is_main_admin ? 'Add Student' : 'Students', mod: 'students' as NavModule, icon: Users },
              { label: user.is_main_admin ? 'Upload Ticket' : 'Tickets & PNR', mod: 'tickets' as NavModule, icon: Ticket },
              { label: 'Coach Layout', mod: 'coaches' as NavModule, icon: Armchair },
              { label: 'Khatabook', mod: 'khatabook' as NavModule, icon: BookOpen },
              { label: 'Group Split', mod: 'group-expenses' as NavModule, icon: Wallet },
              { label: 'View Reports', mod: 'reports' as NavModule, icon: BarChart3 },
              { label: 'Archives', mod: 'archived' as NavModule, icon: Archive },
              { label: user.is_main_admin ? 'New Journey' : 'Journeys', mod: 'journeys' as NavModule, icon: Route },
            ].map((q) => {
              const Icon = q.icon;
              return (
                <button
                  key={q.mod}
                  type="button"
                  onClick={() => onNavigate(q.mod)}
                  className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:border-blue-500 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors"
                >
                  <Icon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="truncate">{q.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Directory & Khatabook Row: Student Directory + Coach Berth Preview + Khatabook Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Student Directory Preview */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Student Directory</h3>
              <button type="button" onClick={() => onNavigate('students')} className="text-xs text-blue-600 dark:text-blue-400 hover:underline">
                View All
              </button>
            </div>
            <div className="flex items-center gap-1.5 mb-3">
              {(['ALL', 'CHS', 'SMS', 'PG'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setCourseTab(tab)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                    courseTab === tab
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab === 'ALL' ? 'All' : tab}
                </button>
              ))}
            </div>
            {filteredStudents.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">No students in this course yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-left">
                      <th className="pb-1.5 font-medium">Student</th>
                      <th className="pb-1.5 font-medium">Class</th>
                      <th className="pb-1.5 font-medium text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredStudents.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer" onClick={() => onNavigate('students', { studentId: s.id })}>
                        <td className="py-2 flex items-center gap-2">
                          {s.photo_path ? (
                            <img src={getAuthFileUrl(s.photo_path) || ''} alt={s.full_name} className="w-6 h-6 rounded-full object-cover shrink-0" />
                          ) : (
                            <div className="w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-700 text-[10px] font-bold flex items-center justify-center shrink-0">
                              {s.full_name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <span className="font-medium text-slate-900 dark:text-white truncate max-w-[130px]">{s.full_name}</span>
                        </td>
                        <td className="py-2 text-slate-500">{s.class_name || s.course_code || '—'}</td>
                        <td className={`py-2 font-mono font-semibold text-right ${s.balance < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                          {formatINR(s.balance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Coach & Seat Directory Preview */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Coach &amp; Seat Directory</h3>
            <button type="button" onClick={() => onNavigate('coaches')} className="text-xs text-blue-600 dark:text-blue-400 hover:underline">
              View All
            </button>
          </div>
          {coaches.length === 0 ? (
            <p className="text-xs text-slate-400 py-10 text-center">No coach allocations yet.</p>
          ) : (
            <div className="flex gap-3">
              <div className="space-y-1 w-16 shrink-0">
                {coaches.slice(0, 6).map((c) => (
                  <button
                    key={`${c.journey_id}-${c.coach_name}`}
                    type="button"
                    onClick={() => setSelectedCoach(c.coach_name)}
                    className={`w-full py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                      selectedCoach === c.coach_name
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {c.coach_name}
                  </button>
                ))}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  {selectedCoach} Coach · {coachSeats.length} Assigned Berths
                </div>
                <div className="grid grid-cols-3 gap-1.5 max-h-44 overflow-y-auto pr-1">
                  {coachSeats.slice(0, 12).map((p, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => onNavigate('coaches')}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1.5 text-left hover:border-blue-500"
                    >
                      <div className="text-[11px] font-mono font-bold text-blue-700 dark:text-blue-400">
                        {p.seat_number || '—'} {p.berth_type || ''}
                      </div>
                      <div className="text-[10px] text-slate-600 dark:text-slate-300 truncate">
                        {p.student_name || p.passenger_name}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Khatabook - Financial Ledger Preview */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Khatabook – Ledger</h3>
            <button type="button" onClick={() => onNavigate('khatabook')} className="text-xs text-blue-600 dark:text-blue-400 hover:underline">
              Full Ledger
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-2">
              <div className="text-xs font-bold font-mono text-emerald-700 dark:text-emerald-300">{formatINR(m.totalMoneyCollected)}</div>
              <div className="text-[10px] text-slate-500">Total Received</div>
            </div>
            <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-2">
              <div className="text-xs font-bold font-mono text-rose-700 dark:text-rose-300">{formatINR(m.totalJourneyExpenses)}</div>
              <div className="text-[10px] text-slate-500">Total Spent</div>
            </div>
            <div className="rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 p-2">
              <div className="text-xs font-bold font-mono text-blue-700 dark:text-blue-300">{formatINR(m.totalRemainingBalance)}</div>
              <div className="text-[10px] text-slate-500">Balance</div>
            </div>
          </div>
          {recentTx.length === 0 ? (
            <p className="text-xs text-slate-400 py-5 text-center">No transactions recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentTx.slice(0, 4).map((tx) => (
                <div key={tx.id} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-white truncate">{tx.title}</div>
                    <div className="text-[10px] text-slate-400 font-mono">{tx.tx_date} · {tx.payment_method}</div>
                  </div>
                  <div className={`font-mono font-semibold whitespace-nowrap ${tx.tx_type === 'INCOME' ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {tx.tx_type === 'INCOME' ? '+' : '-'}{formatINR(tx.amount)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Analytics Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Monthly Income vs Expenses</h3>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
            >
              Open Reports &amp; Analytics
            </button>
          </div>
          <div className="h-56">
            {overview.charts.monthlyTrend.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No financial transactions recorded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={overview.charts.monthlyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val: unknown) => formatINR(Number(val))} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="income" name="Income" stroke="#16a34a" strokeWidth={2.5} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="expense" name="Expenses" stroke="#dc2626" strokeWidth={2.5} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">District-wise Students</h3>
          <div className="h-56">
            {overview.charts.districtStats.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No students registered yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={overview.charts.districtStats.slice(0, 6)} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
                  <YAxis type="category" dataKey="district" tick={{ fontSize: 11 }} width={80} />
                  <Tooltip />
                  <Bar dataKey="students" fill="#1d4ed8" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Ticket Allocation</h3>
          <div className="h-56">
            {overview.charts.ticketStats.every((t) => t.value === 0) ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No ticket records yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={overview.charts.ticketStats.filter((t) => t.value > 0)}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={40}
                    outerRadius={66}
                    paddingAngle={2}
                  >
                    {overview.charts.ticketStats.map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Row: Group Expenses Summary + Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Wallet className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Group Expenses Settlement</span>
            </h3>
            <button type="button" onClick={() => onNavigate('group-expenses')} className="text-xs text-blue-600 dark:text-blue-400 hover:underline">
              View All
            </button>
          </div>
          {groupExpenses.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No group expenses created yet.</p>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">Total: <span className="font-mono">{formatINR(totalGroupAmount)}</span></span>
                <span className="text-slate-500">
                  Paid: <strong className="text-emerald-600 font-mono">{formatINR(totalGroupPaid)}</strong> · Pending:{' '}
                  <strong className="text-rose-600 font-mono">{formatINR(Math.max(0, totalGroupAmount - totalGroupPaid))}</strong>
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${groupPct}%` }} />
              </div>
              <div className="text-[11px] text-slate-500 text-right font-mono">{groupPct}% settled across {groupExpenses.length} group bills</div>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Bell className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Recent Notifications</span>
            </h3>
            <button type="button" onClick={() => onNavigate('notifications')} className="text-xs text-blue-600 dark:text-blue-400 hover:underline">
              View All
            </button>
          </div>
          {notifications.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No activity notifications yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {notifications.map((n) => (
                <div key={n.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">{n.title}</div>
                    <div className="text-[11px] text-slate-500 truncate">{n.message}</div>
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 shrink-0">{n.created_at.slice(0, 10)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
