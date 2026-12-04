import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  Armchair,
  BarChart3,
  Bell,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Moon,
  Route,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Sun,
  Ticket,
  Train,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import type { AuthUser, NavModule } from '../types';

interface AppShellProps {
  user: AuthUser;
  isAuthenticated: boolean;
  onAuthenticated: (user: AuthUser) => void;
  activeModule: NavModule;
  onNavigate: (mod: NavModule, context?: { studentId?: number; journeyId?: number; pnr?: string }) => void;
  unreadNotifications: number;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  googleConnected?: boolean;
  onLogout: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: NavModule;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
  tint: string;
  adminOnly?: boolean;
}> = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard, tint: 'bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400' },
  { id: 'journeys', label: 'Journeys', shortLabel: 'Journeys', icon: Route, tint: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400' },
  { id: 'students', label: 'Students', shortLabel: 'Students', icon: Users, tint: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400' },
  { id: 'tickets', label: 'Tickets & PNR', shortLabel: 'Tickets', icon: Ticket, tint: 'bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400' },
  { id: 'coaches', label: 'Coach & Seat Directory', shortLabel: 'Coaches', icon: Armchair, tint: 'bg-cyan-50 text-cyan-600 dark:bg-cyan-950/60 dark:text-cyan-400' },
  { id: 'live-train', label: 'Live Train Tracking', shortLabel: 'Live Train', icon: Train, tint: 'bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400' },
  { id: 'rnc-dto-trains', label: 'Ranchi–Daltonganj Trains', shortLabel: 'RNC–DTO', icon: MapPin, tint: 'bg-teal-50 text-teal-600 dark:bg-teal-950/60 dark:text-teal-400' },
  { id: 'khatabook', label: 'Khatabook', shortLabel: 'Khata', icon: BookOpen, tint: 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400' },
  { id: 'group-expenses', label: 'Group Expenses', shortLabel: 'Group Split', icon: Wallet, tint: 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400' },
  { id: 'reports', label: 'Reports & Analytics', shortLabel: 'Reports', icon: BarChart3, tint: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400' },
  { id: 'google-sheets', label: 'Google Sheets DB', shortLabel: 'Sheets DB', icon: FileSpreadsheet, tint: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400', adminOnly: true },
  { id: 'notifications', label: 'Notifications', shortLabel: 'Alerts', icon: Bell, tint: 'bg-orange-50 text-orange-600 dark:bg-orange-950/60 dark:text-orange-400' },
  { id: 'users', label: 'User Management', shortLabel: 'Users', icon: Shield, tint: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300', adminOnly: true },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings, tint: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300', adminOnly: true },
  { id: 'archived', label: 'Archived Journeys', shortLabel: 'Archived', icon: Archive, tint: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400' },
];

const PRIMARY_BOTTOM_TABS: NavModule[] = ['dashboard', 'students', 'tickets', 'khatabook'];

export const AppShell: React.FC<AppShellProps> = ({
  user,
  isAuthenticated,
  onAuthenticated,
  activeModule,
  onNavigate,
  unreadNotifications,
  darkMode,
  onToggleDarkMode,
  googleConnected,
  onLogout,
  onNotify,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{
    students: Array<{ id: number; student_uid: string; full_name: string; class_name: string | null; district_name: string | null }>;
    journeys: Array<{ id: number; journey_code: string; name: string; status: string }>;
    tickets: Array<{ id: number; pnr: string; coach: string | null; seat_number: number | null; student_name: string | null; journey_id: number }>;
    transactions: Array<{ id: number; tx_code: string; title: string; amount: number; tx_type: string; tx_date: string }>;
  } | null>(null);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Admin Login state
  const [adminClaimed, setAdminClaimed] = useState(true);
  const [loginPopoverOpen, setLoginPopoverOpen] = useState(false);
  const [loginUsername, setLoginUsername] = useState('dilshad1345');
  const [loginPassword, setLoginPassword] = useState('');
  const [confirmSetupPassword, setConfirmSetupPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState('');

  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    apiFetch<{ adminClaimed: boolean; adminUsername: string }>('/api/auth/status')
      .then((res) => {
        setAdminClaimed(res.adminClaimed);
        if (res.adminUsername) setLoginUsername(res.adminUsername);
      })
      .catch(() => setAdminClaimed(true));
  }, [isAuthenticated]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (window.innerWidth < 1024) {
          setMobileSearchOpen(true);
        } else {
          searchInputRef.current?.focus();
        }
      }
      if (e.key === 'Escape') {
        setSearchResults(null);
        setProfileMenuOpen(false);
        setLoginPopoverOpen(false);
        setMoreSheetOpen(false);
        setMobileSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (mobileSearchOpen) {
      setTimeout(() => mobileSearchInputRef.current?.focus(), 60);
    }
  }, [mobileSearchOpen]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(() => {
      apiFetch<typeof searchResults>(`/api/search?q=${encodeURIComponent(q)}`)
        .then(setSearchResults)
        .catch(() => {});
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleTopLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: loginUsername.trim(), password: loginPassword }),
      });
      setAuthToken(res.token);
      setLoginPassword('');
      setLoginPopoverOpen(false);
      onAuthenticated(res.user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login failed.';
      setAuthError(msg);
      onNotify('error', msg);
      setLoginPopoverOpen(true);
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (loginPassword.length < 8) {
      setAuthError('Password must be at least 8 characters.');
      return;
    }
    if (loginPassword !== confirmSetupPassword) {
      setAuthError('Passwords do not match.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/setup-admin', {
        method: 'POST',
        body: JSON.stringify({ password: loginPassword }),
      });
      setAuthToken(res.token);
      setAdminClaimed(true);
      setLoginPassword('');
      setConfirmSetupPassword('');
      setLoginPopoverOpen(false);
      onAuthenticated(res.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to initialize Main Admin.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      onNotify('success', 'Main Admin password updated securely.');
      setPwModalOpen(false);
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Password update failed.');
    }
  };

  const visibleNavItems = NAV_ITEMS.filter((item) => !item.adminOnly || (isAuthenticated && user.is_main_admin));
  const currentNavMeta = NAV_ITEMS.find((i) => i.id === activeModule);
  const isMoreActive = !PRIMARY_BOTTOM_TABS.includes(activeModule);

  const navigateAndClose = (mod: NavModule, ctx?: { studentId?: number; journeyId?: number; pnr?: string }) => {
    onNavigate(mod, ctx);
    setMoreSheetOpen(false);
    setMobileSearchOpen(false);
    setSearchResults(null);
    setSearchQuery('');
  };

  const renderSearchResultsList = () => {
    if (!searchResults) return null;
    const isEmpty =
      searchResults.students.length === 0 &&
      searchResults.journeys.length === 0 &&
      searchResults.tickets.length === 0 &&
      searchResults.transactions.length === 0;

    if (isEmpty) {
      return <p className="text-xs text-slate-500 text-center py-6">No matching records found for &ldquo;{searchQuery}&rdquo;.</p>;
    }

    return (
      <div className="space-y-3">
        {searchResults.students.length > 0 && (
          <div>
            <div className="text-[11px] font-semibold text-slate-400 px-2 mb-1">Students</div>
            <div className="space-y-1">
              {searchResults.students.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => navigateAndClose('students', { studentId: s.id })}
                  className="w-full min-h-[44px] text-left px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 text-xs transition-colors"
                >
                  <span className="font-semibold text-slate-900 dark:text-white truncate">{s.full_name}</span>
                  <span className="text-slate-500 font-mono shrink-0 text-[11px]">{s.student_uid} · {s.class_name || s.district_name || ''}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {searchResults.tickets.length > 0 && (
          <div>
            <div className="text-[11px] font-semibold text-slate-400 px-2 mb-1">Tickets &amp; Coaches</div>
            <div className="space-y-1">
              {searchResults.tickets.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => navigateAndClose('tickets', { pnr: t.pnr })}
                  className="w-full min-h-[44px] text-left px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 text-xs transition-colors"
                >
                  <span className="font-semibold truncate">{t.student_name || 'Passenger'}</span>
                  <span className="font-mono text-slate-500 shrink-0 text-[11px]">PNR {t.pnr} · {t.coach || 'WL'} {t.seat_number || ''}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {searchResults.journeys.length > 0 && (
          <div>
            <div className="text-[11px] font-semibold text-slate-400 px-2 mb-1">Journeys</div>
            <div className="space-y-1">
              {searchResults.journeys.map((j) => (
                <button
                  key={j.id}
                  type="button"
                  onClick={() => navigateAndClose('journeys', { journeyId: j.id })}
                  className="w-full min-h-[44px] text-left px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 text-xs transition-colors"
                >
                  <span className="font-semibold truncate">{j.name}</span>
                  <span className="text-slate-500 shrink-0 text-[11px]">{j.journey_code} · {j.status}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {searchResults.transactions.length > 0 && (
          <div>
            <div className="text-[11px] font-semibold text-slate-400 px-2 mb-1">Khatabook Transactions</div>
            <div className="space-y-1">
              {searchResults.transactions.map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => navigateAndClose('khatabook')}
                  className="w-full min-h-[44px] text-left px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 text-xs transition-colors"
                >
                  <span className="font-semibold truncate">{tx.title}</span>
                  <span className="font-mono text-slate-500 shrink-0 text-[11px]">₹{tx.amount.toLocaleString('en-IN')} · {tx.tx_date}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen flex bg-[#F3F5F9] dark:bg-[#080D18] text-slate-900 dark:text-slate-100">
      {/* Desktop Left Deep Navy Sidebar */}
      <aside
        className={`no-print hidden lg:flex sticky top-0 left-0 z-40 h-screen flex-col bg-[#0B1938] text-slate-200 border-r border-slate-800/80 transition-all duration-200 shrink-0 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="flex items-center justify-between px-4 h-16 border-b border-slate-800/80 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="flex items-center gap-2.5 overflow-hidden text-left"
          >
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center shrink-0 shadow-sm">
              <Train className="w-5 h-5 text-white" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">DHIU Journey</div>
                <div className="text-[11px] text-slate-400 truncate">Jharkhand Wing</div>
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && item.id === 'notifications' && unreadNotifications > 0 && (
                  <span className="text-[11px] font-mono font-semibold text-amber-300">
                    {unreadNotifications}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {!collapsed && (
          <div className="p-3.5 border-t border-slate-800/80 text-[11px] text-slate-400 space-y-0.5 shrink-0">
            <div className="font-semibold text-slate-200">CHS · SMS · PG</div>
            <div>Train 13352 · Ranchi–DTO</div>
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Native Mobile App Header (< lg) */}
        <header className="no-print lg:hidden sticky top-0 z-30 pt-safe bg-white/90 dark:bg-[#0D1424]/90 backdrop-blur-xl border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="h-[54px] px-3 flex items-center justify-between gap-2">
            {/* Left: Brand Logo + Active Page Title */}
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="flex items-center gap-2.5 min-w-0 active:opacity-75 transition-opacity"
            >
              <div className="w-9 h-9 rounded-xl bg-[#0B1938] dark:bg-blue-600 flex items-center justify-center shrink-0 shadow-sm">
                <Train className="w-4 h-4 text-white" />
              </div>
              <div className="min-w-0 text-left">
                <div className="text-[15px] font-extrabold tracking-tight text-slate-900 dark:text-white truncate leading-tight">
                  {activeModule === 'dashboard' ? 'DHIU Journey' : currentNavMeta?.shortLabel || 'DHIU Journey'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate leading-tight">
                  {isAuthenticated ? `${user.full_name} · ${user.role_name}` : 'Jharkhand Wing · View Only'}
                </div>
              </div>
            </button>

            {/* Right: 3 clean 44px Touch Actions */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setMobileSearchOpen(true)}
                className="w-11 h-11 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-transform"
                aria-label="Search records"
              >
                <Search className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="relative w-11 h-11 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-transform"
                aria-label="Notifications"
              >
                <Bell className="w-5 h-5" />
                {unreadNotifications > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadNotifications > 9 ? '9+' : unreadNotifications}
                  </span>
                )}
              </button>

              {!isAuthenticated ? (
                <button
                  type="button"
                  onClick={() => {
                    setAuthError('');
                    setLoginPopoverOpen(true);
                  }}
                  className="h-10 px-3 rounded-xl bg-[#0B1938] dark:bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 active:scale-95 transition-transform whitespace-nowrap"
                >
                  {adminClaimed ? <LogIn className="w-3.5 h-3.5" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                  <span>{adminClaimed ? 'Admin' : 'Setup'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((o) => !o)}
                  className="w-10 h-10 rounded-xl bg-[#0B1938] dark:bg-blue-600 text-white text-xs font-bold flex items-center justify-center active:scale-95 transition-transform"
                  aria-label="Account menu"
                >
                  {user.full_name.slice(0, 2).toUpperCase()}
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Desktop Top Bar (lg+) */}
        <header className="no-print hidden lg:flex sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-6 items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 flex-1 max-w-md relative min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student, PNR, coach, journey... (Ctrl+K)"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-8 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => { setSearchQuery(''); setSearchResults(null); }}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {/* Desktop Search Dropdown */}
              {searchResults && (
                <div className="absolute left-0 right-0 top-11 z-50 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl max-h-96 overflow-y-auto p-3">
                  {renderSearchResultsList()}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            {(!isAuthenticated || user.read_only) && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 px-2 whitespace-nowrap">
                <Eye className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>View Only</span>
              </span>
            )}

            {isAuthenticated && user.is_main_admin && (
              <button
                type="button"
                onClick={() => onNavigate('google-sheets')}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  googleConnected
                    ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title="Google Sheets Database"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{googleConnected ? 'Sheets Connected' : 'Google Sheets'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="relative p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadNotifications}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleDarkMode}
              className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {!isAuthenticated ? (
              <div className="flex items-center gap-1.5">
                {adminClaimed && (
                  <form onSubmit={handleTopLogin} className="hidden xl:flex items-center gap-1.5">
                    <div className="relative">
                      <User className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                      <input
                        type="text"
                        value={loginUsername}
                        onChange={(e) => setLoginUsername(e.target.value)}
                        placeholder="Admin User"
                        autoComplete="username"
                        required
                        className="w-28 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-7 pr-2 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div className="relative">
                      <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Password"
                        autoComplete="current-password"
                        required
                        className="w-28 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-7 pr-2 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authSubmitting}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1938] dark:bg-blue-600 text-white px-3.5 py-2 text-xs font-semibold hover:bg-blue-700 transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>{authSubmitting ? '...' : 'Admin Login'}</span>
                    </button>
                  </form>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setAuthError('');
                    setLoginPopoverOpen((o) => !o);
                  }}
                  className={`${adminClaimed ? 'xl:hidden' : ''} inline-flex items-center gap-1.5 rounded-xl bg-[#0B1938] dark:bg-blue-600 text-white px-3.5 py-2 text-xs font-semibold hover:bg-blue-700 transition-colors whitespace-nowrap`}
                >
                  {adminClaimed ? <LogIn className="w-3.5 h-3.5" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                  <span>{adminClaimed ? 'Admin Login' : 'Setup Admin Login'}</span>
                </button>
              </div>
            ) : (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((o) => !o)}
                  className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-left"
                >
                  <div className="w-7 h-7 rounded-full bg-[#0B1938] dark:bg-blue-600 text-white text-xs font-bold flex items-center justify-center">
                    {user.full_name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-white leading-tight">{user.full_name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">{user.role_name}</div>
                  </div>
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 px-3.5 py-4 md:p-6 pb-24 lg:pb-8 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Native Mobile Fixed Bottom Tab Bar (< lg) */}
      <nav
        aria-label="Primary Mobile Navigation"
        className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0D1424]/95 backdrop-blur-xl border-t border-slate-200/80 dark:border-slate-800/80 pb-safe shadow-[0_-4px_20px_rgba(15,23,42,0.06)]"
      >
        <div className="grid grid-cols-5 h-[58px] max-w-lg mx-auto px-1">
          {[
            { id: 'dashboard' as NavModule, label: 'Home', icon: LayoutDashboard },
            { id: 'students' as NavModule, label: 'Students', icon: Users },
            { id: 'tickets' as NavModule, label: 'Tickets', icon: Ticket },
            { id: 'khatabook' as NavModule, label: 'Khata', icon: BookOpen },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id && !moreSheetOpen;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateAndClose(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl active:scale-95 transition-all ${
                  active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <span
                  className={`flex items-center justify-center w-11 h-7 rounded-full transition-colors ${
                    active ? 'bg-blue-600/12 dark:bg-blue-500/20' : ''
                  }`}
                >
                  <Icon className="w-[20px] h-[20px]" />
                </span>
                <span className={`text-[10px] leading-none tracking-tight ${active ? 'font-bold' : 'font-medium'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}

          {/* 5th Tab: More / All Modules App Drawer */}
          <button
            type="button"
            onClick={() => setMoreSheetOpen((o) => !o)}
            className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl active:scale-95 transition-all ${
              moreSheetOpen || isMoreActive
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <span
              className={`flex items-center justify-center w-11 h-7 rounded-full transition-colors ${
                moreSheetOpen || isMoreActive ? 'bg-blue-600/12 dark:bg-blue-500/20' : ''
              }`}
            >
              <LayoutGrid className="w-[20px] h-[20px]" />
            </span>
            <span className={`text-[10px] leading-none tracking-tight ${moreSheetOpen || isMoreActive ? 'font-bold' : 'font-medium'}`}>
              More
            </span>
          </button>
        </div>
      </nav>

      {/* Mobile "More Modules" Native Bottom Sheet App Launcher */}
      {moreSheetOpen && (
        <div
          className="no-print lg:hidden fixed inset-0 z-50 flex items-end bg-black/50 backdrop-blur-xs animate-fade-fast"
          onClick={() => setMoreSheetOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 p-4 pb-safe shadow-2xl max-h-[82vh] overflow-y-auto space-y-4 animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto" />
            <div className="flex items-center justify-between px-1">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">All Modules</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">CHS · SMS · PG · Train 13352</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleDarkMode}
                  className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 active:scale-95 transition-transform"
                >
                  {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
                  <span>{darkMode ? 'Light' : 'Dark'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMoreSheetOpen(false)}
                  className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500"
                  aria-label="Close menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateAndClose(item.id)}
                    className={`relative flex flex-col items-center justify-center gap-2 p-3 rounded-2xl border text-center active:scale-95 transition-all ${
                      active
                        ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <div className={`w-11 h-11 rounded-2xl flex items-center justify-center ${active ? 'bg-blue-600 text-white shadow-sm' : item.tint}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-[11px] font-semibold leading-tight line-clamp-1">
                      {item.shortLabel}
                    </span>
                    {item.id === 'notifications' && unreadNotifications > 0 && (
                      <span className="absolute top-2 right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                        {unreadNotifications}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Full-Width Search Sheet */}
      {mobileSearchOpen && (
        <div
          className="no-print lg:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-start justify-center p-3 pt-safe animate-fade-fast"
          onClick={() => setMobileSearchOpen(false)}
        >
          <div
            className="w-full mt-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 px-3 py-2.5 border-b border-slate-200 dark:border-slate-800">
              <Search className="w-5 h-5 text-blue-600 shrink-0" />
              <input
                ref={mobileSearchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student, PNR, coach, journey..."
                className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none py-1"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => { setSearchQuery(''); setSearchResults(null); }}
                  className="p-2 text-slate-400"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setMobileSearchOpen(false)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-blue-600 dark:text-blue-400"
              >
                Done
              </button>
            </div>
            <div className="max-h-[65vh] overflow-y-auto p-3">
              {searchQuery.trim().length < 2 ? (
                <p className="text-xs text-slate-400 text-center py-6">
                  Type at least 2 characters to search across students, PNRs, coaches, journeys &amp; Khatabook.
                </p>
              ) : (
                renderSearchResultsList()
              )}
            </div>
          </div>
        </div>
      )}

      {/* Account / Profile Bottom Sheet (Mobile) or Dropdown (Desktop) */}
      {profileMenuOpen && isAuthenticated && (
        <div
          className="no-print fixed inset-0 z-50 flex items-end lg:items-start lg:justify-end bg-black/45 lg:bg-transparent backdrop-blur-xs lg:backdrop-blur-none lg:pt-16 lg:pr-6 animate-fade-fast"
          onClick={() => setProfileMenuOpen(false)}
        >
          <div
            className="w-full lg:w-64 rounded-t-3xl lg:rounded-2xl border-t lg:border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-4 lg:p-2 pb-safe space-y-1 animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="lg:hidden w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto mb-3" />
            <div className="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800">
              <div className="text-sm font-bold text-slate-900 dark:text-white">{user.full_name}</div>
              <div className="text-xs text-slate-500 font-mono">@{user.username}</div>
              <div className="text-[11px] text-blue-600 dark:text-blue-400 font-medium mt-0.5">
                {user.is_main_admin ? 'Main Admin · Full Control' : `${user.role_name} · Read Only`}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onToggleDarkMode();
              }}
              className="lg:hidden w-full min-h-[44px] flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <span className="flex items-center gap-2.5">
                {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
                <span>{darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
              </span>
            </button>
            {user.is_main_admin && (
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  setPwModalOpen(true);
                }}
                className="w-full min-h-[44px] lg:min-h-0 flex items-center gap-2.5 px-3 py-2.5 lg:py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <KeyRound className="w-4 h-4" />
                <span>Change Password</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setProfileMenuOpen(false);
                onLogout();
              }}
              className="w-full min-h-[44px] lg:min-h-0 flex items-center gap-2.5 px-3 py-2.5 lg:py-2 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out (View-Only)</span>
            </button>
          </div>
        </div>
      )}

      {/* Admin Login / Setup Sheet (Bottom sheet on Mobile, Popover Dialog on Desktop) */}
      {loginPopoverOpen && !isAuthenticated && (
        <div
          className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs sm:p-4 animate-fade-fast"
          onClick={() => setLoginPopoverOpen(false)}
        >
          <div
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-5 sm:p-6 pb-safe space-y-4 animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1" />
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {adminClaimed ? 'Admin Login' : 'First-Run Admin Setup'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {adminClaimed
                    ? 'Sign in with username & password to edit records.'
                    : 'Claim initial password for Main Admin (dilshad1345).'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLoginPopoverOpen(false)}
                className="p-2 -mr-2 rounded-xl text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {authError && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            {adminClaimed ? (
              <form onSubmit={handleTopLogin} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">Username</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      value={loginUsername}
                      onChange={(e) => setLoginUsername(e.target.value)}
                      required
                      autoComplete="username"
                      placeholder="Enter username"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-3 py-2.5 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">Password</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                      placeholder="Enter password"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-11 py-2.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-2 top-1.5 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full min-h-[46px] rounded-xl bg-[#0B1938] dark:bg-blue-600 text-white py-2.5 text-sm font-semibold hover:bg-blue-700 active:scale-[0.98] transition-all disabled:opacity-50"
                >
                  {authSubmitting ? 'Authenticating...' : 'Sign In as Admin'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleSetupAdmin} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">Main Admin Username</label>
                  <input
                    type="text"
                    value="dilshad1345"
                    disabled
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3.5 py-2.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">New Password (min 8 chars)</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      required
                      minLength={8}
                      placeholder="Create strong password"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 pr-11 py-2.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-2 top-1.5 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">Confirm Password</label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmSetupPassword}
                    onChange={(e) => setConfirmSetupPassword(e.target.value)}
                    required
                    minLength={8}
                    placeholder="Re-enter password"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full min-h-[46px] rounded-xl bg-blue-600 text-white py-2.5 text-sm font-semibold hover:bg-blue-700 active:scale-[0.98] transition-all disabled:opacity-50"
                >
                  {authSubmitting ? 'Initializing...' : 'Set Password & Sign In'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Main Admin Password Change Sheet/Modal */}
      {pwModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs sm:p-4 animate-fade-fast">
          <div className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-2xl space-y-4 animate-sheet-up">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Change Main Admin Password</h3>
            <form onSubmit={handleChangePassword} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1.5">Current Password</label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">New Password (min 8 chars)</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={8}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPwModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                >
                  Update Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
