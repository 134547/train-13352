/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { AppShell } from './components/AppShell';
import { FloatingCalculator } from './components/FloatingCalculator';
import { ToastContainer, type ToastItem } from './components/UiPrimitives';
import { apiFetch, setAuthToken } from './lib/api';
import { getCurrentGoogleUser, getGoogleAccessToken, initGoogleAuth } from './lib/googleAuth';
import { CoachesModule } from './modules/CoachesModule';
import { DashboardView } from './modules/DashboardView';
import { GoogleSheetsModule } from './modules/GoogleSheetsModule';
import { GroupExpensesModule } from './modules/GroupExpensesModule';
import { JourneysModule } from './modules/JourneysModule';
import { KhatabookModule } from './modules/KhatabookModule';
import { LiveTrainModule } from './modules/LiveTrainModule';
import { NotificationsModule } from './modules/NotificationsModule';
import { RanchiDaltonganjModule } from './modules/RanchiDaltonganjModule';
import { ReportsModule } from './modules/ReportsModule';
import { SettingsModule } from './modules/SettingsModule';
import { StudentsModule } from './modules/StudentsModule';
import { TicketsModule } from './modules/TicketsModule';
import { UserManagementModule } from './modules/UserManagementModule';
import type { AuthUser, MetaPayload, NavModule } from './types';

const EMPTY_META: MetaPayload = {
  courses: [],
  classes: [],
  states: [],
  districts: [],
  blocks: [],
  villages: [],
  expenseCategories: [],
  roles: [],
  permissions: [],
};

const GUEST_VIEWER: AuthUser = {
  id: 0,
  username: 'public-viewer',
  full_name: 'Public Viewer',
  email: null,
  role_id: 0,
  role_slug: 'viewer',
  role_name: 'View Only',
  is_main_admin: false,
  read_only: true,
  permissions: ['students.view', 'journeys.view', 'tickets.view', 'finance.view', 'reports.view'],
};

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeModule, setActiveModule] = useState<NavModule>('dashboard');
  const [navContext, setNavContext] = useState<{ studentId?: number; journeyId?: number; pnr?: string }>({});
  const [meta, setMeta] = useState<MetaPayload>(EMPTY_META);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [darkMode, setDarkMode] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [calculatorAmount, setCalculatorAmount] = useState('');
  const [googleConnected, setGoogleConnected] = useState(false);
  const [googleUserEmail, setGoogleUserEmail] = useState<string | null>(null);
  const [dataRevision, setDataRevision] = useState(0);

  const effectiveUser = user || GUEST_VIEWER;
  const isAuthenticated = Boolean(user);

  const refreshGoogleAuthState = useCallback(() => {
    const token = getGoogleAccessToken();
    const gUser = getCurrentGoogleUser();
    setGoogleConnected(Boolean(token));
    setGoogleUserEmail(gUser?.email || gUser?.displayName || null);
  }, []);

  useEffect(() => {
    const unsub = initGoogleAuth(
      (gUser) => {
        setGoogleConnected(true);
        setGoogleUserEmail(gUser.email || gUser.displayName || null);
      },
      () => {
        setGoogleConnected(Boolean(getGoogleAccessToken()));
        setGoogleUserEmail(null);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const notify = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadMeta = useCallback(async () => {
    try {
      const payload = await apiFetch<MetaPayload>('/api/meta');
      setMeta(payload);
    } catch {
      // Non-blocking
    }
  }, []);

  const loadUnreadNotifications = useCallback(async () => {
    try {
      const res = await apiFetch<{ unreadCount: number }>('/api/notifications');
      setUnreadNotifications(Number(res.unreadCount || 0));
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    loadMeta();
    loadUnreadNotifications();
  }, [user, dataRevision, loadMeta, loadUnreadNotifications]);

  const handleNavigate = useCallback(
    (mod: NavModule, context?: { studentId?: number; journeyId?: number; pnr?: string }) => {
      setActiveModule(mod);
      setNavContext(context || {});
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const handleAuthenticated = useCallback(
    (authUser: AuthUser) => {
      setUser(authUser);
      notify('success', `Signed in as ${authUser.full_name}`);
    },
    [notify]
  );

  const handleLogout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless
    }
    setAuthToken(null);
    setUser(null);
    if (activeModule === 'users' || activeModule === 'settings' || activeModule === 'google-sheets') {
      setActiveModule('dashboard');
    }
    setNavContext({});
    notify('info', 'Signed out. Switched to Public View-Only mode.');
  }, [activeModule, notify]);

  const authKey = `${effectiveUser.id}-${dataRevision}`;

  return (
    <>
      <AppShell
        user={effectiveUser}
        isAuthenticated={isAuthenticated}
        onAuthenticated={handleAuthenticated}
        activeModule={activeModule}
        onNavigate={handleNavigate}
        unreadNotifications={unreadNotifications}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        googleConnected={googleConnected}
        onLogout={handleLogout}
        onNotify={notify}
      >
        <div key={authKey}>
          {activeModule === 'dashboard' && (
            <DashboardView user={effectiveUser} onNavigate={handleNavigate} onNotify={notify} />
          )}
          {activeModule === 'journeys' && (
            <JourneysModule user={effectiveUser} archivedMode={false} onNotify={notify} />
          )}
          {activeModule === 'archived' && (
            <JourneysModule user={effectiveUser} archivedMode={true} onNotify={notify} />
          )}
          {activeModule === 'students' && (
            <StudentsModule
              user={effectiveUser}
              meta={meta}
              initialStudentId={navContext.studentId}
              onNotify={notify}
            />
          )}
          {activeModule === 'tickets' && (
            <TicketsModule user={effectiveUser} initialPnr={navContext.pnr} onNotify={notify} />
          )}
          {activeModule === 'coaches' && <CoachesModule onNotify={notify} />}
          {activeModule === 'live-train' && <LiveTrainModule onNavigate={handleNavigate} />}
          {activeModule === 'rnc-dto-trains' && (
            <RanchiDaltonganjModule user={effectiveUser} onNotify={notify} />
          )}
          {activeModule === 'khatabook' && (
            <KhatabookModule
              user={effectiveUser}
              meta={meta}
              calculatorAmount={calculatorAmount}
              onNotify={notify}
            />
          )}
          {activeModule === 'group-expenses' && (
            <GroupExpensesModule
              user={effectiveUser}
              meta={meta}
              calculatorAmount={calculatorAmount}
              onNotify={notify}
            />
          )}
          {activeModule === 'reports' && (
            <ReportsModule user={effectiveUser} meta={meta} onNotify={notify} />
          )}
          {activeModule === 'google-sheets' && isAuthenticated && effectiveUser.is_main_admin && (
            <GoogleSheetsModule
              user={effectiveUser}
              googleUserEmail={googleUserEmail}
              googleConnected={googleConnected}
              onGoogleAuthChanged={refreshGoogleAuthState}
              onDataReloaded={() => setDataRevision((r) => r + 1)}
              onNotify={notify}
            />
          )}
          {activeModule === 'notifications' && (
            <NotificationsModule
              user={effectiveUser}
              onRefreshBadge={loadUnreadNotifications}
              onNotify={notify}
            />
          )}
          {activeModule === 'users' && isAuthenticated && effectiveUser.is_main_admin && (
            <UserManagementModule user={effectiveUser} meta={meta} onNotify={notify} />
          )}
          {activeModule === 'settings' && isAuthenticated && effectiveUser.is_main_admin && (
            <SettingsModule
              user={effectiveUser}
              meta={meta}
              onRefreshMeta={loadMeta}
              onNotify={notify}
            />
          )}
        </div>
      </AppShell>

      <FloatingCalculator
        onUseAmount={(val) => {
          setCalculatorAmount(val);
          notify('info', `Calculated amount ₹${val} ready for Khatabook or Group Expenses.`);
        }}
      />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
