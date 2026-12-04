import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  Copy,
  Database,
  ExternalLink,
  FileSpreadsheet,
  FolderPlus,
  LayoutGrid,
  List,
  LogOut,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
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

type ActiveModal =
  | null
  | { type: 'setup' }
  | { type: 'push'; syncAll: boolean }
  | { type: 'pull' }
  | { type: 'account' }
  | { type: 'inspect'; table: TableSummary };

const CATEGORY_ACCENT: Record<TableSummary['category'], string> = {
  Core: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-900',
  Travel: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-900',
  Finance: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900',
  Reference: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900',
  System: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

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

  // Modal & Explorer States
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | TableSummary['category']>('ALL');
  const [tableSearch, setTableSearch] = useState('');
  const [viewLayout, setViewLayout] = useState<'cards' | 'list'>('cards');
  const [copiedId, setCopiedId] = useState(false);

  // Live Sheet Inspector Modal States
  const [inspectTab, setInspectTab] = useState<'rows' | 'schema'>('rows');
  const [previewData, setPreviewData] = useState<{
    tableName: string;
    columns: string[];
    rows: Array<Record<string, unknown>>;
  } | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [rowSearch, setRowSearch] = useState('');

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
    setPreviewData(null);
    setActiveModal(null);
    setUiError(null);
    onGoogleAuthChanged();
    onNotify('info', 'Disconnected Google Sheets session.');
  };

  const fetchLivePreview = useCallback(async (tableName: string) => {
    const token = getGoogleAccessToken();
    if (!token) {
      setPreviewError('Sign in with Google first to load live rows from Google Sheets.');
      setPreviewData(null);
      return;
    }
    setLoadingPreview(true);
    setPreviewError(null);
    try {
      const res = await apiFetch<{ tableName: string; columns: string[]; rows: Array<Record<string, unknown>> }>(
        `/api/google-sheets/preview/${encodeURIComponent(tableName)}`,
        {
          method: 'POST',
          body: JSON.stringify({ googleAccessToken: token }),
        }
      );
      setPreviewData(res);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Could not load live rows from Google Sheets.');
      setPreviewData(null);
    } finally {
      setLoadingPreview(false);
    }
  }, []);

  const openTableInspector = (tbl: TableSummary) => {
    setRowSearch('');
    setPreviewData(null);
    setPreviewError(null);
    const exists = Boolean(discovery?.found && existingTabSet.has(tbl.tableName));
    setInspectTab(hasLiveGoogleSession && exists ? 'rows' : 'schema');
    setActiveModal({ type: 'inspect', table: tbl });
    if (hasLiveGoogleSession && exists) {
      fetchLivePreview(tbl.tableName);
    }
  };

  const runMutation = async (kind: 'init' | 'push' | 'pull', syncAllFlag = false) => {
    const token = getGoogleAccessToken();
    if (!token) {
      const msg = 'Google session expired. Please click "Sign in with Google" first.';
      setUiError(msg);
      onGoogleAuthChanged();
      onNotify('error', msg);
      return;
    }

    setUiError(null);
    setExecuting(true);
    try {
      if (kind === 'init') {
        const res = await apiFetch<{
          spreadsheetId: string;
          spreadsheetUrl: string;
          createdNewSpreadsheet: boolean;
          tabsAdded: number;
          totalRowsWritten: number;
        }>('/api/google-sheets/init', {
          method: 'POST',
          body: JSON.stringify({
            overwriteExisting: !discovery?.found,
            googleAccessToken: token,
          }),
        });
        onNotify(
          'success',
          res.createdNewSpreadsheet
            ? `Created workbook with all ${tables.length} tables (${res.totalRowsWritten} rows saved).`
            : `Updated Google Sheets schema (${res.tabsAdded} tabs added, ${res.totalRowsWritten} rows saved).`
        );
      } else if (kind === 'push') {
        const res = await apiFetch<{ tablesSynced: string[]; totalRowsWritten: number }>('/api/google-sheets/push', {
          method: 'POST',
          body: JSON.stringify({
            syncAll: syncAllFlag,
            googleAccessToken: token,
          }),
        });
        onNotify(
          'success',
          `Saved ${res.tablesSynced.length} table(s) (${res.totalRowsWritten} rows) to Google Sheets.`
        );
      } else if (kind === 'pull') {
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
      setActiveModal(null);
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

  const tables = status?.tables || [];
  const existingTabSet = useMemo(() => new Set(discovery?.existingTabs || []), [discovery]);
  const missingTabs = useMemo(
    () => (discovery?.found ? tables.filter((t) => !existingTabSet.has(t.tableName)) : tables),
    [discovery, tables, existingTabSet]
  );

  const filteredTables = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return tables.filter((t) => {
      if (categoryFilter !== 'ALL' && t.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        t.tableName.toLowerCase().includes(q) ||
        t.label.toLowerCase().includes(q) ||
        t.columns.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [tables, categoryFilter, tableSearch]);

  const filteredPreviewRows = useMemo(() => {
    if (!previewData) return [];
    const q = rowSearch.trim().toLowerCase();
    if (!q) return previewData.rows;
    return previewData.rows.filter((row) =>
      Object.values(row).some((v) => String(v ?? '').toLowerCase().includes(q))
    );
  }, [previewData, rowSearch]);

  const totalRows = tables.reduce((sum, t) => sum + t.rowCount, 0);
  const activeUrl = discovery?.spreadsheetUrl || status?.spreadsheetUrl;
  const activeId = discovery?.spreadsheetId || status?.spreadsheetId;

  const copySpreadsheetId = async () => {
    if (!activeId) return;
    try {
      await navigator.clipboard.writeText(activeId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1800);
    } catch {
      onNotify('info', `Spreadsheet ID: ${activeId}`);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sleek Google Sheets Cloud Hero Card */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F764A] via-[#0B5D3E] to-[#083B2A] text-white p-5 sm:p-6 shadow-lg">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-[11px] font-semibold text-emerald-100 bg-white/10 px-3 py-1 rounded-full border border-white/15">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Google Sheets Cloud Database</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              {discovery?.title || status?.spreadsheetTitle || 'DHIU Jharkhand Journey Database'}
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100/90 max-w-2xl">
              Live 2-way cloud sync for all {tables.length} structured DHIU tables — manage setup, push updates, restore backups, and inspect live Google Sheet rows in clean modals.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!hasLiveGoogleSession ? (
              <GoogleSignInButton onClick={handleGoogleSignIn} loading={signingIn} />
            ) : (
              <>
                {activeUrl && (
                  <a
                    href={activeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-white text-emerald-900 hover:bg-emerald-50 px-4 py-2 text-xs font-extrabold shadow-sm transition-colors"
                  >
                    <span>Open Sheet</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setActiveModal({ type: 'account' })}
                  className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 px-3.5 py-2 text-xs font-semibold transition-colors"
                >
                  <Settings2 className="w-4 h-4" />
                  <span className="max-w-[140px] truncate">{googleUserEmail || 'Google Account'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* 4 Clean Hero KPI Tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-5 pt-4 border-t border-white/15">
          <div className="rounded-2xl bg-black/20 border border-white/10 p-3">
            <div className="text-[11px] text-emerald-100/80">Workbook Tabs</div>
            <div className="text-lg font-extrabold font-mono tabular-nums mt-0.5">
              {discovery?.found ? `${existingTabSet.size}/${tables.length}` : `${tables.length}`}
            </div>
          </div>
          <div className="rounded-2xl bg-black/20 border border-white/10 p-3">
            <div className="text-[11px] text-emerald-100/80">Total Records</div>
            <div className="text-lg font-extrabold font-mono tabular-nums mt-0.5">
              {totalRows.toLocaleString('en-IN')}
            </div>
          </div>
          <div className="rounded-2xl bg-black/20 border border-white/10 p-3">
            <div className="text-[11px] text-emerald-100/80">Pending Sync</div>
            <div className="text-lg font-extrabold font-mono tabular-nums mt-0.5">
              {status?.dirtyCount || 0} <span className="text-xs font-normal text-emerald-200">tables</span>
            </div>
          </div>
          <div className="rounded-2xl bg-black/20 border border-white/10 p-3">
            <div className="text-[11px] text-emerald-100/80">Last Synced</div>
            <div className="text-xs font-bold font-mono mt-1.5 truncate">
              {status?.lastSyncedAt ? new Date(status.lastSyncedAt).toLocaleString('en-IN') : 'Not synced yet'}
            </div>
          </div>
        </div>
      </div>

      {/* Inline Error Banner if any */}
      {uiError && (
        <div className="rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 p-4 flex items-start justify-between gap-3 text-xs text-rose-900 dark:text-rose-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">Google Sheets Connection / Sync Error</div>
              <p className="mt-0.5 leading-relaxed">{uiError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setUiError(null)}
            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-900/40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Read-Only Notice */}
      {!user.is_main_admin && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-3.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
          <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>
            You are viewing in Public Read-Only mode. Sign in via top-right <strong>Admin Login</strong> to create workbooks or sync data with Google Sheets.
          </span>
        </div>
      )}

      {/* 3 Interactive Modal-Launcher Action Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {/* Card 1: Setup / Initialize Workbook Modal */}
        <button
          type="button"
          onClick={() => setActiveModal({ type: 'setup' })}
          className="group text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs hover:border-emerald-500 hover:shadow-md transition-all active:scale-[0.99] flex flex-col justify-between gap-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <FolderPlus className="w-5 h-5" />
            </div>
            <span
              className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${
                discovery?.found && missingTabs.length === 0
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
              }`}
            >
              {discovery?.found ? (missingTabs.length === 0 ? 'All Tabs Ready' : `${missingTabs.length} Missing`) : 'Setup Needed'}
            </span>
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center justify-between">
              <span>Workbook Setup &amp; Schema</span>
              <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 group-hover:translate-x-0.5 transition-all" />
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Create or verify all {tables.length} structured database tabs inside your Google Drive spreadsheet.
            </p>
          </div>
        </button>

        {/* Card 2: Push to Google Sheets Modal */}
        <button
          type="button"
          onClick={() => setActiveModal({ type: 'push', syncAll: (status?.dirtyCount || 0) === 0 })}
          className="group text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs hover:border-blue-500 hover:shadow-md transition-all active:scale-[0.99] flex flex-col justify-between gap-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
              <CloudUpload className="w-5 h-5" />
            </div>
            <span
              className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${
                (status?.dirtyCount || 0) > 0
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {(status?.dirtyCount || 0) > 0 ? `${status?.dirtyCount} Edited` : 'Up to Date'}
            </span>
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center justify-between">
              <span>Save / Push to Sheets</span>
              <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all" />
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Upload modified records or full snapshot ({totalRows.toLocaleString('en-IN')} rows) directly to Google Sheets.
            </p>
          </div>
        </button>

        {/* Card 3: Pull / Restore from Sheets Modal */}
        <button
          type="button"
          onClick={() => setActiveModal({ type: 'pull' })}
          className="group text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs hover:border-violet-500 hover:shadow-md transition-all active:scale-[0.99] flex flex-col justify-between gap-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="w-11 h-11 rounded-2xl bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-400 flex items-center justify-center shrink-0">
              <CloudDownload className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300">
              Cloud Restore
            </span>
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center justify-between">
              <span>Load / Pull from Sheets</span>
              <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-violet-600 group-hover:translate-x-0.5 transition-all" />
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Pull latest records from your Google Sheets workbook safely into the live app database.
            </p>
          </div>
        </button>
      </div>

      {/* Interactive Table Directory (Click any table -> opens Live Sheet Inspector Modal) */}
      <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Database className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Workbook Tables Explorer ({filteredTables.length})</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Tap any table card to open the Live Google Sheet Inspector &amp; Schema modal.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-56">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="Search table or column..."
                  className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-1.5 text-xs"
                />
              </div>

              <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewLayout('cards')}
                  title="Card Grid View"
                  className={`p-2 rounded-lg transition-colors ${
                    viewLayout === 'cards'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewLayout('list')}
                  title="Compact Table View"
                  className={`p-2 rounded-lg transition-colors ${
                    viewLayout === 'list'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Category Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {(['ALL', 'Core', 'Travel', 'Finance', 'Reference', 'System'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors border ${
                  categoryFilter === cat
                    ? 'bg-slate-900 dark:bg-emerald-600 text-white border-transparent'
                    : 'bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {cat === 'ALL' ? `All (${tables.length})` : cat}
              </button>
            ))}
          </div>
        </div>

        {loadingStatus ? (
          <div className="p-10 text-center text-xs text-slate-500">Loading workbook schema...</div>
        ) : viewLayout === 'cards' ? (
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredTables.map((tbl) => {
              const existsInDrive = Boolean(discovery?.found && existingTabSet.has(tbl.tableName));
              return (
                <button
                  key={tbl.tableName}
                  type="button"
                  onClick={() => openTableInspector(tbl)}
                  className="group text-left rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:bg-white dark:hover:bg-slate-900 hover:border-emerald-500 hover:shadow-md p-3.5 transition-all active:scale-[0.99] space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-extrabold text-slate-900 dark:text-white truncate">
                        {tbl.tableName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {tbl.label}
                      </div>
                    </div>
                    <span className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-lg border ${CATEGORY_ACCENT[tbl.category]}`}>
                      {tbl.category}
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-slate-800 text-[11px]">
                    <div className="flex items-center gap-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      <span>
                        <strong className="text-slate-900 dark:text-white">{tbl.rowCount.toLocaleString('en-IN')}</strong> rows
                      </span>
                      <span className="text-slate-400">·</span>
                      <span>{tbl.columns.length} cols</span>
                    </div>
                    {tbl.dirty ? (
                      <span className="text-amber-600 dark:text-amber-400 font-bold">Edited</span>
                    ) : existsInDrive ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Live</span>
                      </span>
                    ) : (
                      <span className="text-slate-400 group-hover:text-emerald-600 font-semibold">Inspect ›</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 px-4 text-left">Sheet Tab</th>
                  <th className="py-2.5 px-3 text-left">Purpose</th>
                  <th className="py-2.5 px-3 text-left">Category</th>
                  <th className="py-2.5 px-3 text-right">Rows</th>
                  <th className="py-2.5 px-3 text-left">Status</th>
                  <th className="py-2.5 px-4 text-right">Modal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTables.map((tbl) => {
                  const existsInDrive = Boolean(discovery?.found && existingTabSet.has(tbl.tableName));
                  return (
                    <tr
                      key={tbl.tableName}
                      onClick={() => openTableInspector(tbl)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                    >
                      <td className="py-2.5 px-4 font-mono font-bold text-slate-900 dark:text-white">{tbl.tableName}</td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{tbl.label}</td>
                      <td className="py-2.5 px-3">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border ${CATEGORY_ACCENT[tbl.category]}`}>
                          {tbl.category}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                        {tbl.rowCount.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-3">
                        {tbl.dirty ? (
                          <span className="text-amber-600 dark:text-amber-400 font-semibold">Pending Sync</span>
                        ) : existsInDrive ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Synced
                          </span>
                        ) : (
                          <span className="text-slate-400">Local Ready</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <span className="text-emerald-600 dark:text-emerald-400 font-bold">Open ›</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ================= MODAL 1: WORKBOOK SETUP & SCHEMA ================= */}
      {activeModal?.type === 'setup' && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-fade-fast"
          onClick={() => !executing && setActiveModal(null)}
        >
          <div
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border-t sm:border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden flex justify-center -mt-1 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Workbook Setup &amp; Schema
                  </h3>
                  <p className="text-xs text-slate-500">
                    3-step check &amp; automatic 26-table provisioning in Google Drive
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={executing}
                onClick={() => setActiveModal(null)}
                className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 3-Step Visual Readiness Checklist */}
            <div className="space-y-2 text-xs">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between">
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">1. App Main Admin Access</div>
                  <div className="text-slate-500">
                    {user.is_main_admin ? `Authorized as ${user.username}` : 'Admin Login required to write to Drive'}
                  </div>
                </div>
                <span className={`font-bold ${user.is_main_admin ? 'text-emerald-600' : 'text-amber-600'}`}>
                  {user.is_main_admin ? 'Ready' : 'Required'}
                </span>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-white">2. Google Drive &amp; Sheets OAuth</div>
                  <div className="text-slate-500 truncate">
                    {hasLiveGoogleSession ? googleUserEmail || 'Connected' : 'Not signed in yet'}
                  </div>
                </div>
                {hasLiveGoogleSession ? (
                  <span className="font-bold text-emerald-600 shrink-0">Connected</span>
                ) : (
                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={signingIn}
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-blue-600 text-white font-bold"
                  >
                    {signingIn ? '...' : 'Sign In'}
                  </button>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between">
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">3. Drive Spreadsheet Workbook</div>
                  <div className="text-slate-500">
                    {discovery?.found
                      ? `${existingTabSet.size} of ${tables.length} tabs found (${missingTabs.length} missing)`
                      : 'Will create new workbook "DHIU Jharkhand Journey Database"'}
                  </div>
                </div>
                <span className={`font-bold ${discovery?.found ? 'text-emerald-600' : 'text-blue-600'}`}>
                  {discovery?.found ? 'Found' : 'New'}
                </span>
              </div>
            </div>

            {missingTabs.length > 0 && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 space-y-1.5">
                <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  Tabs to Create ({missingTabs.length})
                </div>
                <div className="flex flex-wrap gap-1">
                  {missingTabs.slice(0, 14).map((t) => (
                    <span
                      key={t.tableName}
                      className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono text-[10px] text-slate-600 dark:text-slate-300"
                    >
                      {t.tableName}
                    </span>
                  ))}
                  {missingTabs.length > 14 && (
                    <span className="text-[10px] text-slate-500 self-center">+{missingTabs.length - 14} more</span>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={executing}
                onClick={() => setActiveModal(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!user.is_main_admin || !hasLiveGoogleSession || executing}
                onClick={() => runMutation('init')}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold disabled:opacity-50"
              >
                {executing
                  ? 'Setting up...'
                  : discovery?.found
                  ? 'Verify & Sync All 26 Tabs'
                  : 'Create Workbook & 26 Tables'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL 2: PUSH / SAVE TO SHEETS ================= */}
      {activeModal?.type === 'push' && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-fade-fast"
          onClick={() => !executing && setActiveModal(null)}
        >
          <div
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border-t sm:border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-2xl space-y-4 animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden flex justify-center -mt-1 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <CloudUpload className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">Save to Google Sheets</h3>
                  <p className="text-xs text-slate-500">Choose sync scope before updating your Drive workbook</p>
                </div>
              </div>
              <button
                type="button"
                disabled={executing}
                onClick={() => setActiveModal(null)}
                className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={(status?.dirtyCount || 0) === 0}
                onClick={() => setActiveModal({ type: 'push', syncAll: false })}
                className={`rounded-2xl border p-3.5 text-left transition-all disabled:opacity-45 ${
                  !activeModal.syncAll
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 ring-1 ring-blue-600'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="text-xs font-extrabold text-slate-900 dark:text-white">Quick Sync (Edited)</div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Only push {status?.dirtyCount || 0} modified table(s)
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveModal({ type: 'push', syncAll: true })}
                className={`rounded-2xl border p-3.5 text-left transition-all ${
                  activeModal.syncAll
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 ring-1 ring-blue-600'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="text-xs font-extrabold text-slate-900 dark:text-white">Full Snapshot Sync</div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Push all {tables.length} tables ({totalRows.toLocaleString('en-IN')} rows)
                </div>
              </button>
            </div>

            {!activeModal.syncAll && (status?.dirtyTables?.length || 0) > 0 && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 text-xs">
                <span className="text-slate-500 block mb-1">Tables to upload:</span>
                <div className="flex flex-wrap gap-1.5">
                  {status!.dirtyTables.map((t) => (
                    <span key={t} className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 font-mono text-[11px] font-bold">
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={executing}
                onClick={() => setActiveModal(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!user.is_main_admin || !hasLiveGoogleSession || executing}
                onClick={() => runMutation('push', activeModal.syncAll)}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold disabled:opacity-50"
              >
                {executing ? 'Uploading...' : 'Confirm & Push to Sheets'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL 3: PULL / RESTORE FROM SHEETS ================= */}
      {activeModal?.type === 'pull' && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-fade-fast"
          onClick={() => !executing && setActiveModal(null)}
        >
          <div
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border-t sm:border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-2xl space-y-4 animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden flex justify-center -mt-1 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-400 flex items-center justify-center shrink-0">
                  <CloudDownload className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Restore / Load from Google Sheets
                  </h3>
                  <p className="text-xs text-slate-500">Pull all live records from Drive into this app</p>
                </div>
              </div>
              <button
                type="button"
                disabled={executing}
                onClick={() => setActiveModal(null)}
                className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-3.5 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              This reads all tabs from <strong>{discovery?.title || 'DHIU Jharkhand Journey Database'}</strong> in Google Sheets and updates your local app database. Passwords and API secrets remain safely protected locally.
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={executing}
                onClick={() => setActiveModal(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!user.is_main_admin || !hasLiveGoogleSession || !discovery?.found || executing}
                onClick={() => runMutation('pull')}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold disabled:opacity-50"
              >
                {executing ? 'Loading...' : 'Confirm & Load Data'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL 4: GOOGLE ACCOUNT & WORKBOOK INFO ================= */}
      {activeModal?.type === 'account' && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-fade-fast"
          onClick={() => setActiveModal(null)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border-t sm:border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe shadow-2xl space-y-4 animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden flex justify-center -mt-1 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
                  <Cloud className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">Google Drive Connection</h3>
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                    {googleUserEmail || 'Connected Session'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5 text-xs">
              <div>
                <span className="text-slate-500 block">Workbook Name</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {discovery?.title || status?.spreadsheetTitle || 'DHIU Jharkhand Journey Database'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Spreadsheet ID</span>
                <div className="flex items-center justify-between gap-2 mt-0.5">
                  <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate">
                    {activeId || 'Not yet created'}
                  </span>
                  {activeId && (
                    <button
                      type="button"
                      onClick={copySpreadsheetId}
                      className="shrink-0 inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:underline"
                    >
                      {copiedId ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId ? 'Copied' : 'Copy'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={discoverInDrive}
                disabled={discovering}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${discovering ? 'animate-spin' : ''}`} />
                <span>Refresh Drive</span>
              </button>
              <button
                type="button"
                onClick={handleGoogleSignOut}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900 text-xs font-bold hover:bg-rose-100"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Disconnect</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL 5: LIVE SHEET INSPECTOR & SCHEMA MODAL ================= */}
      {activeModal?.type === 'inspect' && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 animate-fade-fast"
          onClick={() => setActiveModal(null)}
        >
          <div
            className="w-full sm:max-w-4xl rounded-t-3xl sm:rounded-3xl border-t sm:border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sm:hidden flex justify-center pt-2.5 pb-1">
              <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>

            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <Table2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <h3 className="text-base font-extrabold font-mono text-slate-900 dark:text-white truncate">
                    {activeModal.table.tableName}
                  </h3>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border ${CATEGORY_ACCENT[activeModal.table.category]}`}>
                    {activeModal.table.category}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeModal.table.label} · {activeModal.table.rowCount.toLocaleString('en-IN')} local rows ·{' '}
                  {activeModal.table.columns.length} columns
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {hasLiveGoogleSession && (
                  <button
                    type="button"
                    onClick={() => fetchLivePreview(activeModal.table.tableName)}
                    disabled={loadingPreview}
                    className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingPreview ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">Reload</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Sub-Tabs + Search */}
            <div className="px-5 py-3 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="inline-flex rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-1 w-fit">
                <button
                  type="button"
                  onClick={() => {
                    setInspectTab('rows');
                    if (!previewData && !loadingPreview && hasLiveGoogleSession) {
                      fetchLivePreview(activeModal.table.tableName);
                    }
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    inspectTab === 'rows'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  Live Sheet Rows {previewData ? `(${previewData.rows.length})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setInspectTab('schema')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    inspectTab === 'schema'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                  }`}
                >
                  Table Columns ({activeModal.table.columns.length})
                </button>
              </div>

              {inspectTab === 'rows' && previewData && previewData.rows.length > 0 && (
                <div className="relative sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={rowSearch}
                    onChange={(e) => setRowSearch(e.target.value)}
                    placeholder="Filter rows inside sheet..."
                    className="w-full min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-3 py-1 text-xs"
                  />
                </div>
              )}
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-auto p-4 sm:p-5">
              {inspectTab === 'schema' ? (
                <div className="space-y-3">
                  <div className="text-xs text-slate-500">
                    Structured columns defined in Google Sheet tab <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{activeModal.table.tableName}</span>:
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                    {activeModal.table.columns.map((col, i) => (
                      <div
                        key={col}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 flex items-center justify-between text-xs"
                      >
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200">{col}</span>
                        <span className="font-mono text-[10px] text-slate-400">Col {i + 1}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : loadingPreview ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  Fetching live rows from Google Sheets...
                </div>
              ) : previewError ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{previewError}</p>
                  {!hasLiveGoogleSession && (
                    <div className="inline-block pt-1">
                      <GoogleSignInButton onClick={handleGoogleSignIn} loading={signingIn} />
                    </div>
                  )}
                </div>
              ) : !previewData || filteredPreviewRows.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  {previewData ? 'No matching rows found in this Google Sheet tab.' : 'Click Reload to fetch live rows from Google Sheets.'}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 sticky top-0">
                      <tr>
                        {previewData.columns.map((col) => (
                          <th
                            key={col}
                            className="py-2.5 px-3 text-left font-mono text-[11px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap"
                          >
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredPreviewRows.slice(0, 150).map((row, idx) => (
                        <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          {previewData.columns.map((col) => (
                            <td
                              key={col}
                              className="py-2 px-3 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap max-w-[240px] truncate"
                            >
                              {String(row[col] ?? '')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-2 pb-safe">
              <span className="text-[11px] text-slate-500">
                Showing up to 150 rows live from Google Sheets
              </span>
              {activeUrl && (
                <a
                  href={activeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  <span>Open in Google Sheets</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
