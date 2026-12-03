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
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Menu,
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

const NAV_ITEMS: Array<{ id: NavModule; label: string; icon: React.FC<{ className?: string }>; adminOnly?: boolean }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'journeys', label: 'Journeys', icon: Route },
  { id: 'students', label: 'Students', icon: Users },
  { id: 'tickets', label: 'Tickets & PNR', icon: Ticket },
  { id: 'coaches', label: 'Coach & Seat Directory', icon: Armchair },
  { id: 'live-train', label: 'Live Train Tracking', icon: Train },
  { id: 'rnc-dto-trains', label: 'Ranchi–Daltonganj Trains', icon: MapPin },
  { id: 'khatabook', label: 'Khatabook', icon: BookOpen },
  { id: 'group-expenses', label: 'Group Expenses', icon: Wallet },
  { id: 'reports', label: 'Reports & Analytics', icon: BarChart3 },
  { id: 'google-sheets', label: 'Google Sheets DB', icon: FileSpreadsheet, adminOnly: true },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'users', label: 'User Management', icon: Shield, adminOnly: true },
  { id: 'settings', label: 'Settings', icon: Settings, adminOnly: true },
  { id: 'archived', label: 'Archived Journeys', icon: Archive },
];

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
  const [mobileOpen, setMobileOpen] = useState(false);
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

  // Top-bar Admin Login state
  const [adminClaimed, setAdminClaimed] = useState(true);
  const [loginPopoverOpen, setLoginPopoverOpen] = useState(false);
  const [loginUsername, setLoginUsername] = useState('dilshad1345');
  const [loginPassword, setLoginPassword] = useState('');
  const [confirmSetupPassword, setConfirmSetupPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState('');

  const searchInputRef = useRef<HTMLInputElement>(null);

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
        searchInputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        setSearchResults(null);
        setProfileMenuOpen(false);
        setLoginPopoverOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Left Deep Navy Sidebar */}
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-50 h-screen flex flex-col bg-[#0B1938] text-slate-200 border-r border-slate-800/80 transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-64'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="flex items-center justify-between px-4 h-16 border-b border-slate-800/80 shrink-0">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
              <Train className="w-5 h-5 text-white" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">DHIU Journey</div>
                <div className="text-[11px] text-slate-400 truncate">Jharkhand Wing</div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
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
                onClick={() => {
                  onNavigate(item.id);
                  setMobileOpen(false);
                }}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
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
          <div className="p-3 border-t border-slate-800/80 text-[11px] text-slate-400 space-y-0.5 shrink-0">
            <div className="font-semibold text-slate-200">CHS · SMS · PG</div>
            <div>Train 13352 · Ranchi–DTO</div>
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar with Search + Right-Aligned Admin Login / Profile */}
        <header className="no-print sticky top-0 z-30 h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-1 max-w-md relative min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 shrink-0"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student, PNR, coach, journey... (Ctrl+K)"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-8 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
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

              {/* Global Search Dropdown */}
              {searchResults && (
                <div className="absolute left-0 right-0 top-11 z-50 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl max-h-96 overflow-y-auto p-3 space-y-3">
                  {searchResults.students.length === 0 &&
                    searchResults.journeys.length === 0 &&
                    searchResults.tickets.length === 0 &&
                    searchResults.transactions.length === 0 && (
                      <p className="text-xs text-slate-500 text-center py-4">No matching records found.</p>
                    )}

                  {searchResults.students.length > 0 && (
                    <div>
                      <div className="text-[11px] font-semibold text-slate-400 px-2 mb-1">Students</div>
                      {searchResults.students.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            onNavigate('students', { studentId: s.id });
                            setSearchResults(null);
                            setSearchQuery('');
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between text-xs"
                        >
                          <span className="font-medium text-slate-900 dark:text-white">{s.full_name}</span>
                          <span className="text-slate-500 font-mono">{s.student_uid} · {s.class_name || ''} · {s.district_name || ''}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.tickets.length > 0 && (
                    <div>
                      <div className="text-[11px] font-semibold text-slate-400 px-2 mb-1">Tickets &amp; Coaches</div>
                      {searchResults.tickets.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            onNavigate('tickets', { pnr: t.pnr });
                            setSearchResults(null);
                            setSearchQuery('');
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between text-xs"
                        >
                          <span className="font-medium">{t.student_name || 'Passenger'}</span>
                          <span className="font-mono text-slate-500">PNR {t.pnr} · {t.coach || 'WL'} {t.seat_number || ''}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.journeys.length > 0 && (
                    <div>
                      <div className="text-[11px] font-semibold text-slate-400 px-2 mb-1">Journeys</div>
                      {searchResults.journeys.map((j) => (
                        <button
                          key={j.id}
                          type="button"
                          onClick={() => {
                            onNavigate('journeys', { journeyId: j.id });
                            setSearchResults(null);
                            setSearchQuery('');
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between text-xs"
                        >
                          <span className="font-medium">{j.name}</span>
                          <span className="text-slate-500">{j.journey_code} · {j.status}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchResults.transactions.length > 0 && (
                    <div>
                      <div className="text-[11px] font-semibold text-slate-400 px-2 mb-1">Khatabook Transactions</div>
                      {searchResults.transactions.map((tx) => (
                        <button
                          key={tx.id}
                          type="button"
                          onClick={() => {
                            onNavigate('khatabook');
                            setSearchResults(null);
                            setSearchQuery('');
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between text-xs"
                        >
                          <span className="font-medium">{tx.title}</span>
                          <span className="font-mono text-slate-500">₹{tx.amount.toLocaleString('en-IN')} · {tx.tx_date}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Controls: View-Only Indicator + Notifications + Dark Mode + Admin Login / Profile */}
          <div className="flex items-center gap-2 shrink-0 relative">
            {(!isAuthenticated || user.read_only) && (
              <span className="hidden md:inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-md px-2 py-1 whitespace-nowrap">
                <Eye className="w-3 h-3" />
                <span>View Only</span>
              </span>
            )}

            {isAuthenticated && user.is_main_admin && (
              <button
                type="button"
                onClick={() => onNavigate('google-sheets')}
                className={`hidden sm:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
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
              className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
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
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Top-Bar Admin Login (when browsing in Public View-Only mode) */}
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
                        className="w-28 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-7 pr-2 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                        className="w-28 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-7 pr-2 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authSubmitting}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1938] dark:bg-blue-600 text-white px-3 py-1.5 text-xs font-semibold hover:bg-blue-700 transition-colors whitespace-nowrap disabled:opacity-50"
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
                  className={`${adminClaimed ? 'xl:hidden' : ''} inline-flex items-center gap-1.5 rounded-lg bg-[#0B1938] dark:bg-blue-600 text-white px-3 py-2 text-xs font-semibold hover:bg-blue-700 transition-colors whitespace-nowrap`}
                >
                  {adminClaimed ? <LogIn className="w-3.5 h-3.5" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                  <span>{adminClaimed ? 'Admin Login' : 'Setup Admin Login'}</span>
                </button>

                {/* Top-Right Anchored Login / First-Run Setup Popover */}
                {loginPopoverOpen && (
                  <div className="absolute right-0 top-12 w-80 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-4 z-50 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          {adminClaimed ? 'Admin Login' : 'First-Run Admin Setup'}
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {adminClaimed
                            ? 'Sign in with username & password to manage records.'
                            : 'Claim initial password for Main Admin (dilshad1345).'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setLoginPopoverOpen(false)}
                        className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {authError && (
                      <div className="flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-2.5 text-xs text-red-700 dark:text-red-300">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{authError}</span>
                      </div>
                    )}

                    {adminClaimed ? (
                      <form onSubmit={handleTopLogin} className="space-y-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Username</label>
                          <div className="relative">
                            <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                            <input
                              type="text"
                              value={loginUsername}
                              onChange={(e) => setLoginUsername(e.target.value)}
                              required
                              autoComplete="username"
                              placeholder="Enter username"
                              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-2 text-xs"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Password</label>
                          <div className="relative">
                            <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                            <input
                              type={showPassword ? 'text' : 'password'}
                              value={loginPassword}
                              onChange={(e) => setLoginPassword(e.target.value)}
                              required
                              autoComplete="current-password"
                              placeholder="Enter password"
                              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-9 py-2 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((s) => !s)}
                              className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                            >
                              {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </div>
                        <button
                          type="submit"
                          disabled={authSubmitting}
                          className="w-full rounded-lg bg-[#0B1938] dark:bg-blue-600 text-white py-2 text-xs font-semibold hover:bg-blue-700 transition-colors disabled:opacity-50"
                        >
                          {authSubmitting ? 'Authenticating...' : 'Sign In as Admin'}
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={handleSetupAdmin} className="space-y-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Main Admin Username</label>
                          <input
                            type="text"
                            value="dilshad1345"
                            disabled
                            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">New Password (min 8 chars)</label>
                          <div className="relative">
                            <input
                              type={showPassword ? 'text' : 'password'}
                              value={loginPassword}
                              onChange={(e) => setLoginPassword(e.target.value)}
                              required
                              minLength={8}
                              placeholder="Create strong password"
                              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 pr-9 py-2 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((s) => !s)}
                              className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                            >
                              {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">Confirm Password</label>
                          <input
                            type={showPassword ? 'text' : 'password'}
                            value={confirmSetupPassword}
                            onChange={(e) => setConfirmSetupPassword(e.target.value)}
                            required
                            minLength={8}
                            placeholder="Re-enter password"
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={authSubmitting}
                          className="w-full rounded-lg bg-blue-600 text-white py-2 text-xs font-semibold hover:bg-blue-700 transition-colors disabled:opacity-50"
                        >
                          {authSubmitting ? 'Initializing...' : 'Set Password & Sign In'}
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((o) => !o)}
                  className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-left"
                >
                  <div className="w-7 h-7 rounded-full bg-[#0B1938] dark:bg-blue-600 text-white text-xs font-bold flex items-center justify-center">
                    {user.full_name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="hidden md:block">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white leading-tight">{user.full_name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">{user.role_name}</div>
                  </div>
                </button>

                {profileMenuOpen && (
                  <div className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1.5 z-50">
                    <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">{user.username}</div>
                      <div className="text-[11px] text-slate-500">{user.is_main_admin ? 'Main Admin · Full Control' : `${user.role_name} · Read Only`}</div>
                    </div>
                    {user.is_main_admin && (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          setPwModalOpen(true);
                        }}
                        className="w-full flex items-center gap-2 px-3.5 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Change Password</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onLogout();
                      }}
                      className="w-full flex items-center gap-2 px-3.5 py-2 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out (View-Only)</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 p-4 md:p-6 pb-20 md:pb-8 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="no-print md:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 grid grid-cols-5">
        {[
          { id: 'dashboard' as NavModule, label: 'Home', icon: LayoutDashboard },
          { id: 'students' as NavModule, label: 'Students', icon: Users },
          { id: 'tickets' as NavModule, label: 'Tickets', icon: Ticket },
          { id: 'khatabook' as NavModule, label: 'Khata', icon: BookOpen },
          { id: 'reports' as NavModule, label: 'Reports', icon: BarChart3 },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeModule === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Main Admin Password Change Modal */}
      {pwModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Change Main Admin Password</h3>
            <form onSubmit={handleChangePassword} className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1">Current Password</label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">New Password (min 8 chars)</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={8}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPwModalOpen(false)}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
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
