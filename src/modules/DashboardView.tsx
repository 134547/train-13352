import React, { useEffect, useState } from 'react';
import {
  Archive,
  Armchair,
  ArrowRight,
  BarChart3,
  Bell,
  BookOpen,
  ChevronRight,
  Database,
  MapPin,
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
      <div className="space-y-4 animate-pulse">
        <div className="h-32 rounded-3xl bg-slate-200 dark:bg-slate-800" />
        <div className="grid grid-cols-4 gap-2.5 lg:hidden">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-16 rounded-2xl bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 rounded-2xl bg-slate-200 dark:bg-slate-800" />
          ))}
        </div>
        <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800" />
      </div>
    );
  }

  const m = overview.metrics;
  const activeJourney = journeys[0];
  const isEmptySystem = m.totalStudents === 0 && m.totalJourneys === 0;

  const kpiCards = [
    { label: 'Students', value: String(m.totalStudents), sub: `${m.activeStudents} active`, icon: Users, accent: 'text-blue-600 dark:text-blue-400', tint: 'bg-blue-50 dark:bg-blue-950/60', target: 'students' as NavModule },
    { label: 'Journeys', value: String(m.activeJourneys), sub: `${m.archivedJourneys} archived`, icon: Route, accent: 'text-emerald-600 dark:text-emerald-400', tint: 'bg-emerald-50 dark:bg-emerald-950/60', target: 'journeys' as NavModule },
    { label: 'Tickets', value: String(m.totalTickets), sub: `${m.confirmedTickets} confirmed`, icon: Ticket, accent: 'text-violet-600 dark:text-violet-400', tint: 'bg-violet-50 dark:bg-violet-950/60', target: 'tickets' as NavModule },
    { label: 'Collected', value: formatINR(m.totalMoneyCollected), sub: `Cash ${formatINR(m.totalCashReceived)}`, icon: Wallet, accent: 'text-amber-600 dark:text-amber-400', tint: 'bg-amber-50 dark:bg-amber-950/60', target: 'khatabook' as NavModule },
    { label: 'Expenses', value: formatINR(m.totalJourneyExpenses), sub: `Group ${formatINR(m.totalGroupExpenses)}`, icon: BookOpen, accent: 'text-rose-600 dark:text-rose-400', tint: 'bg-rose-50 dark:bg-rose-950/60', target: 'khatabook' as NavModule },
    { label: 'Net Balance', value: formatINR(m.totalRemainingBalance), sub: `${formatINR(m.totalPendingPayments)} pending`, icon: BarChart3, accent: 'text-slate-800 dark:text-white', tint: 'bg-slate-100 dark:bg-slate-800', target: 'reports' as NavModule },
  ];

  const appQuickIcons = [
    { label: 'Live 13352', mod: 'live-train' as NavModule, icon: Train, bg: 'bg-sky-50 text-sky-600 dark:bg-sky-950/70 dark:text-sky-400' },
    { label: 'Coaches', mod: 'coaches' as NavModule, icon: Armchair, bg: 'bg-cyan-50 text-cyan-600 dark:bg-cyan-950/70 dark:text-cyan-400' },
    { label: 'RNC–DTO', mod: 'rnc-dto-trains' as NavModule, icon: MapPin, bg: 'bg-teal-50 text-teal-600 dark:bg-teal-950/70 dark:text-teal-400' },
    { label: 'Journeys', mod: 'journeys' as NavModule, icon: Route, bg: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-400' },
    { label: 'Group Split', mod: 'group-expenses' as NavModule, icon: Wallet, bg: 'bg-rose-50 text-rose-600 dark:bg-rose-950/70 dark:text-rose-400' },
    { label: 'Reports', mod: 'reports' as NavModule, icon: BarChart3, bg: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400' },
    { label: 'Tickets', mod: 'tickets' as NavModule, icon: Ticket, bg: 'bg-violet-50 text-violet-600 dark:bg-violet-950/70 dark:text-violet-400' },
    { label: 'Archives', mod: 'archived' as NavModule, icon: Archive, bg: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' },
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
    <div className="space-y-4 sm:space-y-5">
      {/* App Hero Banner */}
      <div className="relative rounded-3xl sm:rounded-2xl overflow-hidden bg-[#0B1938] text-white shadow-lg shadow-slate-900/10">
        <img
          src="/src/assets/images/dhanbad_express_train_1796294788269.jpg"
          alt="13352 Dhanbad Express"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-30"
        />
        <div className="relative z-10 p-4 sm:px-6 sm:py-5 flex flex-col md:flex-row md:items-center justify-between gap-3.5 bg-gradient-to-tr from-[#0B1938] via-[#0B1938]/85 to-[#0B1938]/40">
          <div className="space-y-1">
            <div className="text-[11px] font-medium text-blue-200">
              DHIU Jharkhand Wing · CHS · SMS · PG
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight leading-tight">
              {activeJourney ? activeJourney.name : 'DHIU Journey Manager'}
            </h1>
            <p className="text-xs text-slate-300">
              {activeJourney
                ? `${activeJourney.departure_station} → ${activeJourney.destination_station} · ${activeJourney.start_date}`
                : 'Railway Tickets, Coach Directory & Khatabook Accounting'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('live-train')}
              className="flex-1 sm:flex-initial min-h-[46px] rounded-2xl bg-white/12 hover:bg-white/20 backdrop-blur-md border border-white/15 px-3.5 py-2 flex items-center justify-between gap-3 text-left active:scale-[0.98] transition-all"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-blue-500/30 flex items-center justify-center shrink-0">
                  <Train className="w-4 h-4 text-white" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">13352 Dhanbad Exp</div>
                  <div className="text-[11px] text-emerald-300 truncate">
                    {train13352?.liveAvailable
                      ? train13352.liveStatus?.current_station_name || 'Live Tracking Active'
                      : 'Official Schedule & Route'}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-white/70 shrink-0" />
            </button>

            {isEmptySystem && user.is_main_admin && (
              <button
                type="button"
                onClick={handleLoadSample}
                disabled={seeding}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 text-xs font-semibold active:scale-[0.98] transition-all"
              >
                <Database className="w-4 h-4" />
                <span>{seeding ? 'Populating...' : 'Load Sample Data'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Native Quick-App Launcher Grid (< lg) */}
      <div className="lg:hidden rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-3.5 shadow-xs">
        <div className="grid grid-cols-4 gap-2">
          {appQuickIcons.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.mod}
                type="button"
                onClick={() => onNavigate(item.mod)}
                className="flex flex-col items-center justify-center gap-1.5 py-2 px-1 rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-800/60 active:scale-95 transition-transform"
              >
                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center ${item.bg}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 leading-tight truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 6 KPI Cards — 2-Column Compact Mobile Grid, 6-Column Desktop Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 sm:gap-3">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigate(card.target)}
              className="text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 hover:border-blue-400 dark:hover:border-blue-600 active:scale-[0.98] transition-all shadow-xs"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium truncate">
                  {card.label}
                </span>
                <span className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${card.tint}`}>
                  <Icon className={`w-3.5 h-3.5 ${card.accent}`} />
                </span>
              </div>
              <div className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-white truncate">
                {card.value}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {card.sub}
              </div>
            </button>
          );
        })}
      </div>

      {/* Primary Feature Row: Active Journey + Train 13352 Status + Desktop Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-4">
        {/* Active Journey Card */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col shadow-xs">
          <div className="px-4 py-3.5 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 min-w-0">
              <Route className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="truncate">{activeJourney ? activeJourney.name : 'Active Journey'}</span>
            </h2>
            {activeJourney && (
              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                {activeJourney.status}
              </span>
            )}
          </div>
          <div className="p-4 flex-1 flex flex-col justify-between space-y-3.5">
            {activeJourney ? (
              <>
                <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 dark:bg-slate-950 rounded-xl p-3">
                  <div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Start Date</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">{activeJourney.start_date}</span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Students</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">{activeJourney.total_students}</span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">Coaches</span>
                    <span className="font-mono font-bold text-slate-900 dark:text-white">{activeJourney.total_coaches}</span>
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-slate-500 dark:text-slate-400">Ticket Allocation</span>
                    <span className="font-mono font-semibold">
                      {activeJourney.total_students > 0
                        ? Math.round((activeJourney.ticketed_students / activeJourney.total_students) * 100)
                        : 0}% · {activeJourney.ticketed_students}/{activeJourney.total_students}
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full transition-all"
                      style={{
                        width: `${activeJourney.total_students > 0 ? Math.min(100, Math.round((activeJourney.ticketed_students / activeJourney.total_students) * 100)) : 0}%`,
                      }}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-slate-500 truncate">
                    {activeJourney.departure_station} → {activeJourney.destination_station}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('journeys', { journeyId: activeJourney.id })}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 py-1"
                  >
                    <span>{user.is_main_admin ? 'Manage' : 'Details'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </>
            ) : (
              <div className="py-4 text-center space-y-2.5">
                <p className="text-xs text-slate-500">No active journeys scheduled yet.</p>
                {user.is_main_admin && (
                  <button
                    type="button"
                    onClick={() => onNavigate('journeys')}
                    className="inline-flex items-center gap-1.5 min-h-[42px] rounded-xl bg-blue-600 text-white px-4 py-2 text-xs font-semibold"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Create Journey</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Train 13352 Status */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between space-y-3 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Train className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Train 13352 Tracker</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('live-train')}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline py-1"
            >
              Full Route
            </button>
          </div>

          {train13352?.liveAvailable && train13352.liveStatus ? (
            <div className="space-y-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3">
              <div className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                {train13352.liveStatus.current_station_name || 'In Transit'}
                {train13352.liveStatus.current_station_code ? ` (${train13352.liveStatus.current_station_code})` : ''}
              </div>
              <div className="text-[11px] text-emerald-800 dark:text-emerald-300 truncate">
                {train13352.liveStatus.previous_station_name || '—'} → {train13352.liveStatus.next_station_name || '—'}
              </div>
              <div className="text-xs font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                {(train13352.liveStatus.delay_minutes ?? 0) <= 0
                  ? 'On Time (0 min)'
                  : `+${train13352.liveStatus.delay_minutes} min Delay`}
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-1">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Verified Schedule · ALLP → RNC → DHN
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {train13352?.reason || 'Live tracking connects automatically when Railway API is configured.'}
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 text-xs border-t border-slate-100 dark:border-slate-800 pt-2.5">
            <div>
              <span className="text-[11px] text-slate-500 block">Shoranur (SRR)</span>
              <span className="font-mono font-bold">09:40 Dep · D1</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">Ranchi Jn (RNC)</span>
              <span className="font-mono font-bold">03:35 Arr · D3</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('rnc-dto-trains')}
            className="w-full min-h-[42px] py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
          >
            <span>Ranchi → Daltonganj Trains</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Desktop Quick Actions (hidden on mobile because top App Launcher already surfaces them!) */}
        <div className="hidden lg:flex lg:col-span-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex-col justify-between shadow-xs">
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
                  className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:border-blue-500 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors"
                >
                  <Icon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="truncate">{q.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Directory & Khatabook Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-4">
        {/* Student Directory Preview — Native Tap Rows */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between space-y-3 shadow-xs">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Students</h3>
              <button type="button" onClick={() => onNavigate('students')} className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline py-1">
                View All
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-950 mb-3">
              {(['ALL', 'CHS', 'SMS', 'PG'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setCourseTab(tab)}
                  className={`py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    courseTab === tab
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {tab === 'ALL' ? 'All' : tab}
                </button>
              ))}
            </div>
            {filteredStudents.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">No students in this course yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredStudents.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onNavigate('students', { studentId: s.id })}
                    className="w-full min-h-[54px] py-2.5 px-1 flex items-center justify-between gap-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-xl active:scale-[0.99] transition-all"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {s.photo_path ? (
                        <img src={getAuthFileUrl(s.photo_path) || ''} alt={s.full_name} className="w-9 h-9 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700" />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center justify-center shrink-0">
                          {s.full_name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">{s.full_name}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {s.class_name || s.course_code || '—'} · {s.district_name || 'Jharkhand'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className={`text-xs font-mono font-bold tabular-nums ${s.balance < 0 ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        {formatINR(s.balance)}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Coach & Seat Directory Preview */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Coach &amp; Seats</h3>
            <button type="button" onClick={() => onNavigate('coaches')} className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline py-1">
              View All
            </button>
          </div>
          {coaches.length === 0 ? (
            <p className="text-xs text-slate-400 py-10 text-center">No coach allocations yet.</p>
          ) : (
            <div className="space-y-3">
              {/* Horizontal Swipeable Coach Selector */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {coaches.slice(0, 10).map((c) => (
                  <button
                    key={`${c.journey_id}-${c.coach_name}`}
                    type="button"
                    onClick={() => setSelectedCoach(c.coach_name)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all whitespace-nowrap shrink-0 active:scale-95 ${
                      selectedCoach === c.coach_name
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {c.coach_name} · {c.passenger_count}
                  </button>
                ))}
              </div>
              <div>
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                  Coach {selectedCoach} · {coachSeats.length} Assigned Berths
                </div>
                <div className="grid grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-0.5">
                  {coachSeats.slice(0, 12).map((p, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => onNavigate('coaches')}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2 text-left hover:border-blue-500 active:scale-95 transition-all"
                    >
                      <div className="text-[11px] font-mono font-bold text-blue-700 dark:text-blue-400">
                        {p.seat_number || '—'} {p.berth_type || ''}
                      </div>
                      <div className="text-[10px] text-slate-700 dark:text-slate-300 font-medium truncate mt-0.5">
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
        <div className="lg:col-span-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Khatabook</h3>
            <button type="button" onClick={() => onNavigate('khatabook')} className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline py-1">
              Full Ledger
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800 p-2.5">
              <div className="text-xs font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 truncate">{formatINR(m.totalMoneyCollected)}</div>
              <div className="text-[10px] text-slate-500 mt-0.5">Received</div>
            </div>
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200/70 dark:border-rose-800 p-2.5">
              <div className="text-xs font-bold font-mono tabular-nums text-rose-700 dark:text-rose-300 truncate">{formatINR(m.totalJourneyExpenses)}</div>
              <div className="text-[10px] text-slate-500 mt-0.5">Spent</div>
            </div>
            <div className="rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200/70 dark:border-blue-800 p-2.5">
              <div className="text-xs font-bold font-mono tabular-nums text-blue-700 dark:text-blue-300 truncate">{formatINR(m.totalRemainingBalance)}</div>
              <div className="text-[10px] text-slate-500 mt-0.5">Balance</div>
            </div>
          </div>
          {recentTx.length === 0 ? (
            <p className="text-xs text-slate-400 py-5 text-center">No transactions recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentTx.slice(0, 4).map((tx) => (
                <div key={tx.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">{tx.title}</div>
                    <div className="text-[11px] text-slate-400 font-mono">{tx.tx_date} · {tx.payment_method}</div>
                  </div>
                  <div className={`font-mono font-bold tabular-nums whitespace-nowrap ${tx.tx_type === 'INCOME' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    {tx.tx_type === 'INCOME' ? '+' : '-'}{formatINR(tx.amount)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Analytics Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-4">
        <div className="lg:col-span-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Income vs Expenses</h3>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline py-1"
            >
              Reports
            </button>
          </div>
          <div className="h-52 sm:h-56">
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

        <div className="lg:col-span-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">District-wise Students</h3>
          <div className="h-52 sm:h-56">
            {overview.charts.districtStats.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No students registered yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={overview.charts.districtStats.slice(0, 6)} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
                  <YAxis type="category" dataKey="district" tick={{ fontSize: 11 }} width={76} />
                  <Tooltip />
                  <Bar dataKey="students" fill="#1d4ed8" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="lg:col-span-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-3">Ticket Allocation</h3>
          <div className="h-52 sm:h-56">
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
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-4">
        <div className="lg:col-span-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Wallet className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Group Expenses</span>
            </h3>
            <button type="button" onClick={() => onNavigate('group-expenses')} className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline py-1">
              View All
            </button>
          </div>
          {groupExpenses.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No group expenses created yet.</p>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                <span className="font-semibold">Total: <span className="font-mono">{formatINR(totalGroupAmount)}</span></span>
                <span className="text-slate-500">
                  Paid <strong className="text-emerald-600 font-mono">{formatINR(totalGroupPaid)}</strong> · Due{' '}
                  <strong className="text-rose-600 font-mono">{formatINR(Math.max(0, totalGroupAmount - totalGroupPaid))}</strong>
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${groupPct}%` }} />
              </div>
              <div className="text-[11px] text-slate-500 text-right font-mono">{groupPct}% settled · {groupExpenses.length} group bills</div>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Bell className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Recent Alerts</span>
            </h3>
            <button type="button" onClick={() => onNavigate('notifications')} className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline py-1">
              View All
            </button>
          </div>
          {notifications.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No activity notifications yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {notifications.map((n) => (
                <div key={n.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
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
