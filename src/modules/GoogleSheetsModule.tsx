import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Database,
  ExternalLink,
  FileSpreadsheet,
  FolderPlus,
  LogOut,
  RefreshCw,
  Table2,
  X,
} from 'lucide-react';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { apiFetch } from '../lib/api';
import { getGoogleAccessToken, googleLogout, googleSignIn } from '../lib/googleAuth';
import type { AuthUser } from '../types';

interface GoogleSheetsModuleProps {
  user: AuthUser;
  googleUserEmail: string | null;
  googleConnected: boolean;
  onGoogleAuthChanged: () => void;
  onDataReloaded: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

interface TableSummary {
  tableName: string;
  label: string;
  category: 'Core' | 'Travel' | 'Finance' | 'Reference' | 'System';
  columns: string[];
  rowCount: number;
  dirty: boolean;
}

interface LocalDbStatus {
  spreadsheetTitle: string;
  spreadsheetId: string | null;
  spreadsheetUrl: string | null;
  lastSyncedAt: string | null;
  lastSyncDirection: string | null;
  dirtyTables: string[];
  dirtyCount: number;
  tables: TableSummary[];
}

interface DriveDiscovery {
  found: boolean;
  spreadsheetId: string | null;
  spreadsheetUrl: string | null;
  title: string;
  existingTabs: string[];
}

type ConfirmAction =
  | { type: 'init'; overwriteExisting: boolean }
  | { type: 'push'; syncAll: boolean }
  | { type: 'pull' }
  | null;

export const GoogleSheetsModule: React.FC<GoogleSheetsModuleProps> = ({
  user,
  googleUserEmail,
  googleConnected,
  onGoogleAuthChanged,
  onDataReloaded,
  onNotify,
}) => {
  const [status, setStatus] = useState<LocalDbStatus | null>(null);
  const [discovery, setDiscovery] = useState<DriveDiscovery | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [discovering, setDiscovering] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [uiError, setUiError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'Core' | 'Travel' | 'Finance' | 'Reference' | 'System'>('ALL');
  const [previewTable, setPreviewTable] = useState<{
    tableName: string;
    columns: string[];
    rows: Array<Record<string, unknown>>;
  } | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const hasLiveGoogleSession = googleConnected && Boolean(getGoogleAccessToken());

  const loadLocalStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const res = await apiFetch<LocalDbStatus>('/api/google-sheets/status');
      setStatus(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load database summary.';
      setUiError(msg);
      onNotify('error', msg);
    } finally {
      setLoadingStatus(false);
    }
  }, [onNotify]);

  const discoverInDrive = useCallback(async () => {
    const token = getGoogleAccessToken();
    if (!googleConnected || !token) {
      setDiscovery(null);
      return;
    }
    setDiscovering(true);
    try {
      const res = await apiFetch<DriveDiscovery>('/api/google-sheets/discover', {
        method: 'POST',
        body: JSON.stringify({ googleAccessToken: token }),
      });
      setDiscovery(res);
      setUiError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not inspect Google Drive.';
      setUiError(msg);
      onNotify('error', msg);
    } finally {
      setDiscovering(false);
    }
  }, [googleConnected, onNotify]);

  useEffect(() => {
    loadLocalStatus();
  }, [loadLocalStatus]);

  useEffect(() => {
    discoverInDrive();
  }, [discoverInDrive]);

  const handleGoogleSignIn = async () => {
    setUiError(null);
    setSigningIn(true);
    try {
      const res = await googleSignIn();
      onGoogleAuthChanged();
      onNotify('success', `Connected Google account: ${res.user.email || res.user.displayName || 'Authorized'}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setUiError(msg);
      onNotify('error', msg);
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleSignOut = async () => {
    await googleLogout();
    setDiscovery(null);
    setPreviewTable(null);
    setUiError(null);
    onGoogleAuthChanged();
    onNotify('info', 'Disconnected Google Sheets session.');
  };

  const requestActionWithTokenCheck = (action: ConfirmAction) => {
    setUiError(null);
    const token = getGoogleAccessToken();
    if (!token) {
      const msg = 'Google session token is missing or expired. Please click "Sign in with Google" first.';
      setUiError(msg);
      onGoogleAuthChanged();
      onNotify('error', msg);
      return;
    }
    setConfirmAction(action);
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    const token = getGoogleAccessToken();
    if (!token) {
      const msg = 'Google session token is missing or expired. Click "Sign in with Google" and try again.';
      setUiError(msg);
      setConfirmAction(null);
      onGoogleAuthChanged();
      onNotify('error', msg);
      return;
    }

    setUiError(null);
    setExecuting(true);
    try {
      if (confirmAction.type === 'init') {
        const res = await apiFetch<{
          spreadsheetId: string;
          spreadsheetUrl: string;
          createdNewSpreadsheet: boolean;
          tabsAdded: number;
          totalRowsWritten: number;
        }>('/api/google-sheets/init', {
          method: 'POST',
          body: JSON.stringify({
            overwriteExisting: confirmAction.overwriteExisting,
            googleAccessToken: token,
          }),
        });
        onNotify(
          'success',
          res.createdNewSpreadsheet
            ? `Created 'DHIU Jharkhand Journey Database' with all 26 tables (${res.totalRowsWritten} rows saved).`
            : `Updated Google Sheets schema (${res.tabsAdded} tabs added, ${res.totalRowsWritten} rows saved).`
        );
      } else if (confirmAction.type === 'push') {
        const res = await apiFetch<{ tablesSynced: string[]; totalRowsWritten: number }>('/api/google-sheets/push', {
          method: 'POST',
          body: JSON.stringify({
            syncAll: confirmAction.syncAll,
            googleAccessToken: token,
          }),
        });
        onNotify(
          'success',
          `Saved ${res.tablesSynced.length} table(s) (${res.totalRowsWritten} rows) to Google Sheets.`
        );
      } else if (confirmAction.type === 'pull') {
        const res = await apiFetch<{ tablesLoaded: string[]; totalRowsLoaded: number }>('/api/google-sheets/pull', {
          method: 'POST',
          body: JSON.stringify({ googleAccessToken: token }),
        });
        onNotify(
          'success',
          `Loaded ${res.totalRowsLoaded} row(s) across ${res.tablesLoaded.length} tables from Google Sheets.`
        );
        onDataReloaded();
      }
      setConfirmAction(null);
      await loadLocalStatus();
      await discoverInDrive();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sheets operation failed.';
      setUiError(msg);
      onNotify('error', msg);
    } finally {
      setExecuting(false);
    }
  };

  const handlePreviewSheet = async (tableName: string) => {
    const token = getGoogleAccessToken();
    if (!token) {
      const msg = 'Sign in with Google first to inspect live Google Sheets rows.';
      setUiError(msg);
      onNotify('info', msg);
      return;
    }
    setUiError(null);
    setLoadingPreview(true);
    try {
      const res = await apiFetch<{ tableName: string; columns: string[]; rows: Array<Record<string, unknown>> }>(
        `/api/google-sheets/preview/${encodeURIComponent(tableName)}`,
        {
          method: 'POST',
          body: JSON.stringify({ googleAccessToken: token }),
        }
      );
      setPreviewTable(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not read rows from Google Sheets.';
      setUiError(msg);
      onNotify('error', msg);
    } finally {
      setLoadingPreview(false);
    }
  };

  const tables = status?.tables || [];
  const filteredTables = tables.filter((t) => categoryFilter === 'ALL' || t.category === categoryFilter);
  const totalRows = tables.reduce((sum, t) => sum + t.rowCount, 0);
  const activeUrl = discovery?.spreadsheetUrl || status?.spreadsheetUrl;
  const activeId = discovery?.spreadsheetId || status?.spreadsheetId;
  const existingTabSet = new Set(discovery?.existingTabs || []);
  const missingTabsCount = discovery?.found
    ? tables.filter((t) => !existingTabSet.has(t.tableName)).length
    : tables.length;

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <span>Google Sheets Database</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Automatically create and store all {tables.length} structured DHIU Jharkhand tables in your Google Sheets workbook.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!hasLiveGoogleSession ? (
            <GoogleSignInButton onClick={handleGoogleSignIn} loading={signingIn} />
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                {googleUserEmail || 'Google Connected'}
              </span>
              <button
                type="button"
                onClick={discoverInDrive}
                disabled={discovering}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${discovering ? 'animate-spin' : ''}`} />
                <span>Refresh Status</span>
              </button>
              <button
                type="button"
                onClick={handleGoogleSignOut}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Disconnect</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Persistent Inline Error Alert if Google Sign-In or Sheets API Fails */}
      {uiError && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 p-4 flex items-start justify-between gap-3 text-xs text-rose-900 dark:text-rose-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold">Google Sheets Connection / Sync Error</div>
              <p className="leading-relaxed">{uiError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setUiError(null)}
            className="p-1 rounded text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-900/40 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Clear 3-Step Connection Readiness Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex items-center justify-between gap-2">
          <div>
            <div className="text-slate-500 dark:text-slate-400">Step 1 · App Admin</div>
            <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
              {user.is_main_admin ? `Signed in (${user.username})` : 'Not signed in as Admin'}
            </div>
          </div>
          <span className={`font-semibold ${user.is_main_admin ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
            {user.is_main_admin ? 'Ready' : 'Required'}
          </span>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-slate-500 dark:text-slate-400">Step 2 · Google Account</div>
            <div className="font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
              {hasLiveGoogleSession ? (googleUserEmail || 'Google Token Active') : 'Click Sign in with Google'}
            </div>
          </div>
          <span className={`font-semibold shrink-0 ${hasLiveGoogleSession ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
            {hasLiveGoogleSession ? 'Connected' : 'Pending'}
          </span>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-slate-500 dark:text-slate-400">Step 3 · Google Sheet</div>
            <div className="font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
              {discovery?.found ? 'Workbook Created' : activeId ? 'Saved ID Linked' : 'Not Created Yet'}
            </div>
          </div>
          <span className={`font-semibold shrink-0 ${discovery?.found ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'}`}>
            {discovery?.found ? `${existingTabSet.size} tabs` : 'Ready'}
          </span>
        </div>
      </div>

      {/* Admin notice if viewing in Read-Only mode */}
      {!user.is_main_admin && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-3.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>
            You are currently in Public View-Only mode. Sign in via the top-right <strong>Admin Login</strong> to create tables or save/load data in Google Sheets.
          </span>
        </div>
      )}

      {/* Workbook Status + Primary Database Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Target Google Spreadsheet</div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                {discovery?.title || status?.spreadsheetTitle || 'DHIU Jharkhand Journey Database'}
              </h2>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1 break-all">
                {activeId ? `Spreadsheet ID: ${activeId}` : 'Not yet created in Google Drive'}
              </div>
            </div>

            {activeUrl && (
              <a
                href={activeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 text-xs font-semibold shrink-0 whitespace-nowrap"
              >
                <span>Open Google Sheet</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div>
              <div className="text-slate-500 dark:text-slate-400">Schema Tables</div>
              <div className="font-mono font-bold text-sm tabular-nums text-slate-900 dark:text-white mt-0.5">
                {tables.length} tabs
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Total Records</div>
              <div className="font-mono font-bold text-sm tabular-nums text-slate-900 dark:text-white mt-0.5">
                {totalRows.toLocaleString('en-IN')} rows
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Unsaved Edits</div>
              <div
                className={`font-mono font-bold text-sm tabular-nums mt-0.5 ${
                  (status?.dirtyCount || 0) > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {status?.dirtyCount || 0} table(s)
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400">Last Synced</div>
              <div className="font-mono text-[11px] font-medium text-slate-700 dark:text-slate-300 mt-1 truncate">
                {status?.lastSyncedAt
                  ? new Date(status.lastSyncedAt).toLocaleString('en-IN')
                  : 'Never'}
              </div>
            </div>
          </div>
        </div>

        {/* Actions Card */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Database className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Spreadsheet Database Controls</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Every update asks for your confirmation before writing to or loading from Google Sheets.
            </p>
          </div>

          <div className="space-y-2">
            {!hasLiveGoogleSession ? (
              <div className="py-2">
                <GoogleSignInButton
                  onClick={handleGoogleSignIn}
                  loading={signingIn}
                  label="Connect Google Account to Continue"
                />
              </div>
            ) : (
              <>
                <button
                  type="button"
                  disabled={!user.is_main_admin || executing}
                  onClick={() =>
                    requestActionWithTokenCheck({
                      type: 'init',
                      overwriteExisting: !discovery?.found,
                    })
                  }
                  className="w-full flex items-center justify-center gap-2 rounded-lg bg-[#0B1938] dark:bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 text-xs font-semibold disabled:opacity-50 transition-colors"
                >
                  <FolderPlus className="w-4 h-4" />
                  <span>
                    {discovery?.found
                      ? missingTabsCount > 0
                        ? `Create ${missingTabsCount} Missing Table Sheets & Initialize`
                        : 'Verify All 26 Tables & Re-Sync Schema'
                      : 'Create Google Sheets Database & All 26 Tables'}
                  </span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!user.is_main_admin || executing}
                    onClick={() =>
                      requestActionWithTokenCheck({
                        type: 'push',
                        syncAll: (status?.dirtyCount || 0) === 0,
                      })
                    }
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-600 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 text-xs font-semibold disabled:opacity-50 transition-colors"
                  >
                    <CloudUpload className="w-3.5 h-3.5" />
                    <span>
                      {(status?.dirtyCount || 0) > 0
                        ? `Save ${status?.dirtyCount} Edited Table(s)`
                        : 'Save All Tables'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={!user.is_main_admin || executing || !discovery?.found}
                    onClick={() => requestActionWithTokenCheck({ type: 'pull' })}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 px-3 py-2 text-xs font-semibold disabled:opacity-50 transition-colors"
                  >
                    <CloudDownload className="w-3.5 h-3.5" />
                    <span>Load from Sheets</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Live Preview Drawer/Panel if selected */}
      {previewTable && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Table2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Live Google Sheet Tab: <span className="font-mono">{previewTable.tableName}</span>
              </h3>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                ({previewTable.rows.length} rows)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPreviewTable(null)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="overflow-x-auto max-h-80">
            {previewTable.rows.length === 0 ? (
              <p className="p-6 text-center text-xs text-slate-500">
                This Google Sheet tab currently has headers only (0 data rows).
              </p>
            ) : (
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 sticky top-0">
                  <tr>
                    {previewTable.columns.map((col) => (
                      <th key={col} className="py-2 px-3 text-left font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {previewTable.rows.slice(0, 100).map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      {previewTable.columns.map((col) => (
                        <td key={col} className="py-2 px-3 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap max-w-[220px] truncate">
                          {String(row[col] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* 26 Structured Table Directory */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Structured Google Sheet Tables ({filteredTables.length})
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Each module stores its relational records in a dedicated worksheet tab inside Google Sheets.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            {(['ALL', 'Core', 'Travel', 'Finance', 'Reference', 'System'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  categoryFilter === cat
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cat === 'ALL' ? 'All' : cat}
              </button>
            ))}
          </div>
        </div>

        {loadingStatus ? (
          <div className="p-6 text-center text-xs text-slate-500">Loading database schema...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 px-3 text-left">Sheet Tab</th>
                  <th className="py-2.5 px-3 text-left">Module Purpose</th>
                  <th className="py-2.5 px-3 text-left">Category</th>
                  <th className="py-2.5 px-3 text-right">Columns</th>
                  <th className="py-2.5 px-3 text-right">Rows</th>
                  <th className="py-2.5 px-3 text-left">Sync Status</th>
                  <th className="py-2.5 px-3 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTables.map((tbl) => {
                  const existsInDrive = discovery?.found && existingTabSet.has(tbl.tableName);
                  return (
                    <tr key={tbl.tableName} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-900 dark:text-white">
                        {tbl.tableName}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">{tbl.label}</td>
                      <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400">{tbl.category}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                        {tbl.columns.length}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {tbl.rowCount.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3">
                        {tbl.dirty ? (
                          <span className="text-amber-700 dark:text-amber-400 font-semibold">
                            Pending Save to Sheets
                          </span>
                        ) : existsInDrive ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Tab Ready</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">
                            {discovery?.found ? 'Missing Tab' : 'Ready to Create'}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          disabled={!hasLiveGoogleSession || !existsInDrive || loadingPreview}
                          onClick={() => handlePreviewSheet(tbl.tableName)}
                          className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-40 disabled:no-underline"
                        >
                          Preview Sheet
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Mandatory Explicit User Confirmation Dialog Before Google Sheets Mutation */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {confirmAction.type === 'init'
                    ? 'Confirm Google Sheets Database Creation'
                    : confirmAction.type === 'push'
                    ? 'Confirm Save to Google Sheets'
                    : 'Confirm Load Data from Google Sheets'}
                </h3>
              </div>
              <button
                type="button"
                disabled={executing}
                onClick={() => setConfirmAction(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed">
              {confirmAction.type === 'init' && (
                <>
                  <p>
                    This will {discovery?.found ? 'update the schema and write tables inside' : 'create a new spreadsheet named'}{' '}
                    <strong className="text-slate-900 dark:text-white">DHIU Jharkhand Journey Database</strong> in your Google Drive with{' '}
                    <strong className="text-slate-900 dark:text-white">{tables.length} structured table tabs</strong> and save{' '}
                    <strong className="font-mono">{totalRows.toLocaleString('en-IN')}</strong> rows.
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Tables: {tables.map((t) => t.tableName).slice(0, 10).join(', ')} and {Math.max(0, tables.length - 10)} more.
                  </p>
                </>
              )}

              {confirmAction.type === 'push' && (
                <>
                  <p>
                    This will update{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {confirmAction.syncAll || (status?.dirtyCount || 0) === 0
                        ? `all ${tables.length} table tabs`
                        : `${status?.dirtyCount} modified table tab(s)`}
                    </strong>{' '}
                    in <strong className="text-slate-900 dark:text-white">DHIU Jharkhand Journey Database</strong> on Google Sheets, replacing those tabs&apos; sheet rows with your current app records.
                  </p>
                  {(status?.dirtyTables?.length || 0) > 0 && !confirmAction.syncAll && (
                    <p className="text-[11px] font-mono text-slate-500">
                      Tables to update: {status?.dirtyTables.join(', ')}
                    </p>
                  )}
                </>
              )}

              {confirmAction.type === 'pull' && (
                <p>
                  This will read all rows from <strong className="text-slate-900 dark:text-white">DHIU Jharkhand Journey Database</strong> in Google Sheets and replace the local runtime records across all synced tables (passwords and API secrets stay protected locally).
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={executing}
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={executing}
                onClick={executeConfirmedAction}
                className="px-4 py-2 rounded-lg bg-[#0B1938] dark:bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {executing ? 'Processing...' : 'Confirm & Proceed'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
