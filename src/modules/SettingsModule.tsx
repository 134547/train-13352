import React, { useEffect, useState } from 'react';
import { Database, Download, Play, Plus, Save, Settings as SettingsIcon } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AuthUser, MetaPayload } from '../types';

interface SettingsModuleProps {
  user: AuthUser;
  meta: MetaPayload;
  onRefreshMeta: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export const SettingsModule: React.FC<SettingsModuleProps> = ({ user, meta, onRefreshMeta, onNotify }) => {
  const [settings, setSettings] = useState<Record<string, any>>({});
  const [institutionName, setInstitutionName] = useState('');
  const [graceDays, setGraceDays] = useState('5');
  const [retentionDays, setRetentionDays] = useState('90');
  const [railwayApiProvider, setRailwayApiProvider] = useState('rapidapi');
  const [railwayApiHost, setRailwayApiHost] = useState('irctc1.p.rapidapi.com');
  const [railwayCustomUrl, setRailwayCustomUrl] = useState('');
  const [railwayApiKey, setRailwayApiKey] = useState('');
  const [testingRailway, setTestingRailway] = useState(false);

  // Dynamic Config Inputs
  const [newClassCourseId, setNewClassCourseId] = useState('');
  const [newClassName, setNewClassName] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [geoDistrictId, setGeoDistrictId] = useState('');
  const [newBlockName, setNewBlockName] = useState('');
  const [geoBlockId, setGeoBlockId] = useState('');
  const [newVillageName, setNewVillageName] = useState('');
  const [newVillagePin, setNewVillagePin] = useState('');

  const loadSettings = async () => {
    try {
      const res = await apiFetch<{ settings: Record<string, any> }>('/api/settings');
      setSettings(res.settings);
      setInstitutionName(String(res.settings.institution_name || ''));
      setGraceDays(String(res.settings.grace_period_days || '5'));
      setRetentionDays(String(res.settings.ticket_retention_days || '90'));
      setRailwayApiProvider(String(res.settings.railway_api_provider || 'rapidapi'));
      setRailwayApiHost(String(res.settings.railway_api_host || 'irctc1.p.rapidapi.com'));
      setRailwayCustomUrl(String(res.settings.railway_api_custom_url || ''));
    } catch {}
  };

  useEffect(() => {
    loadSettings();
    const sms = meta.courses.find((c) => c.code === 'SMS');
    if (sms && !newClassCourseId) setNewClassCourseId(String(sms.id));
    if (meta.districts.length && !geoDistrictId) setGeoDistrictId(String(meta.districts[0].id));
    if (meta.blocks.length && !geoBlockId) setGeoBlockId(String(meta.blocks[0].id));
  }, [meta]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload: Record<string, string> = {
        institution_name: institutionName,
        grace_period_days: graceDays,
        ticket_retention_days: retentionDays,
        railway_api_provider: railwayApiProvider,
        railway_api_host: railwayApiHost,
        railway_api_custom_url: railwayCustomUrl,
      };
      if (railwayApiKey.trim()) payload.railway_api_key = railwayApiKey.trim();

      await apiFetch('/api/settings', { method: 'PUT', body: JSON.stringify(payload) });
      onNotify('success', 'System & API settings saved securely on the server.');
      setRailwayApiKey('');
      await loadSettings();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save settings.');
    }
  };

  const handleDownloadBackup = async () => {
    try {
      const backup = await apiFetch('/api/settings/backup');
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `DHIU_Backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('success', 'Full database JSON backup exported.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Backup failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Application Settings &amp; Configuration</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Configure journey archiving rules, railway API integration, academic SMS/PG classes, Jharkhand geography, and backups.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Core & Railway API Settings */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h2 className="text-sm font-bold flex items-center gap-2"><SettingsIcon className="w-4 h-4 text-blue-600" /><span>General &amp; Railway API Configuration</span></h2>
          <form onSubmit={handleSaveSettings} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Institution Name</label>
              <input disabled={!user.is_main_admin} value={institutionName} onChange={(e) => setInstitutionName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Archive Grace Period (Days)</label>
                <input type="number" min="1" max="30" disabled={!user.is_main_admin} value={graceDays} onChange={(e) => setGraceDays(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono" />
              </div>
              <div>
                <label className="block font-medium mb-1">Ticket PDF Retention (Days)</label>
                <input type="number" min="7" disabled={!user.is_main_admin} value={retentionDays} onChange={(e) => setRetentionDays(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono" />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Railway API Provider</label>
                <select
                  disabled={!user.is_main_admin}
                  value={railwayApiProvider}
                  onChange={(e) => setRailwayApiProvider(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
                >
                  <option value="rapidapi">RapidAPI (irctc1)</option>
                  <option value="railcore">RailCore (ir.railcore.tech)</option>
                  <option value="railradar">RailRadar (api.railradar.in)</option>
                  <option value="indianrailapi">IndianRailAPI v2</option>
                  <option value="custom">Custom HTTPS Endpoint</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">API Host (for RapidAPI)</label>
                <input disabled={!user.is_main_admin} value={railwayApiHost} onChange={(e) => setRailwayApiHost(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono" />
              </div>
            </div>
            {railwayApiProvider === 'custom' && (
              <div>
                <label className="block font-medium mb-1">Custom HTTPS Endpoint URL</label>
                <input
                  disabled={!user.is_main_admin}
                  value={railwayCustomUrl}
                  onChange={(e) => setRailwayCustomUrl(e.target.value)}
                  placeholder="https://api.example.com/trains/{trainNumber}/live?date={date}"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
                />
              </div>
            )}
            <div>
              <label className="block font-medium mb-1">
                Railway API Key {settings.railway_api_key?.configured || settings.railway_env_configured ? '(Configured on Server)' : '(Not Configured)'}
              </label>
              <input
                type="password"
                disabled={!user.is_main_admin}
                value={railwayApiKey}
                onChange={(e) => setRailwayApiKey(e.target.value)}
                placeholder="Enter new server-side API key to update..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Keys are stored strictly on the backend and never exposed to the browser.
              </p>
            </div>
            {user.is_main_admin && (
              <div className="flex flex-wrap items-center gap-2">
                <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700">
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Settings</span>
                </button>
                <button
                  type="button"
                  disabled={testingRailway}
                  onClick={async () => {
                    setTestingRailway(true);
                    try {
                      const res = await apiFetch<{ liveAvailable: boolean; reason?: string; provider?: string }>('/api/trains/13352/live');
                      if (res.liveAvailable) {
                        onNotify('success', `Live Train 13352 connection succeeded (${res.provider}).`);
                      } else {
                        onNotify('info', res.reason || 'Live status unavailable.');
                      }
                    } catch (err) {
                      onNotify('error', err instanceof Error ? err.message : 'Connection test failed.');
                    } finally {
                      setTestingRailway(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <span>{testingRailway ? 'Testing...' : 'Test Train 13352 API'}</span>
                </button>
              </div>
            )}
          </form>
        </div>

        {/* Academic, Geography & Categories */}
        <div className="lg:col-span-6 space-y-4">
          {user.is_main_admin && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs">
              <h2 className="text-sm font-bold">Configure Classes, Geography &amp; Expense Categories</h2>

              {/* Add SMS/PG Class */}
              <div className="flex gap-2">
                <select value={newClassCourseId} onChange={(e) => setNewClassCourseId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5">
                  {meta.courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
                </select>
                <input placeholder="New class (e.g. S3, PG3)" value={newClassName} onChange={(e) => setNewClassName(e.target.value)} className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5" />
                <button
                  type="button"
                  onClick={async () => {
                    if (!newClassName.trim()) return;
                    await apiFetch('/api/meta/classes', { method: 'POST', body: JSON.stringify({ course_id: Number(newClassCourseId), name: newClassName }) });
                    setNewClassName('');
                    onRefreshMeta();
                    onNotify('success', 'Class added.');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold"
                >
                  Add Class
                </button>
              </div>

              {/* Add Expense Category */}
              <div className="flex gap-2">
                <input placeholder="New expense category..." value={newCatName} onChange={(e) => setNewCatName(e.target.value)} className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5" />
                <button
                  type="button"
                  onClick={async () => {
                    if (!newCatName.trim()) return;
                    await apiFetch('/api/meta/expense-categories', { method: 'POST', body: JSON.stringify({ name: newCatName }) });
                    setNewCatName('');
                    onRefreshMeta();
                    onNotify('success', 'Expense category added.');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold"
                >
                  Add Category
                </button>
              </div>

              {/* Add Block */}
              <div className="flex gap-2">
                <select value={geoDistrictId} onChange={(e) => setGeoDistrictId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5">
                  {meta.districts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
                <input placeholder="New block name..." value={newBlockName} onChange={(e) => setNewBlockName(e.target.value)} className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5" />
                <button
                  type="button"
                  onClick={async () => {
                    if (!newBlockName.trim()) return;
                    await apiFetch('/api/meta/geography', { method: 'POST', body: JSON.stringify({ type: 'block', parent_id: Number(geoDistrictId), name: newBlockName }) });
                    setNewBlockName('');
                    onRefreshMeta();
                    onNotify('success', 'Block added.');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold"
                >
                  Add Block
                </button>
              </div>

              {/* Add Village */}
              <div className="flex gap-2">
                <select value={geoBlockId} onChange={(e) => setGeoBlockId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5">
                  {meta.blocks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
                <input placeholder="Village name..." value={newVillageName} onChange={(e) => setNewVillageName(e.target.value)} className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5" />
                <input placeholder="PIN" value={newVillagePin} onChange={(e) => setNewVillagePin(e.target.value)} className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1.5 font-mono" />
                <button
                  type="button"
                  onClick={async () => {
                    if (!newVillageName.trim()) return;
                    await apiFetch('/api/meta/geography', { method: 'POST', body: JSON.stringify({ type: 'village', parent_id: Number(geoBlockId), name: newVillageName, pin_code: newVillagePin }) });
                    setNewVillageName('');
                    setNewVillagePin('');
                    onRefreshMeta();
                    onNotify('success', 'Village added.');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Automation & Data Utilities */}
          {user.is_main_admin && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 text-xs">
              <h2 className="text-sm font-bold">Automation, Backup &amp; Sample Data</h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Full JSON Backup</span>
                </button>
                <button
                  type="button"
                  onClick={() => apiFetch('/api/automation/run', { method: 'POST' }).then(() => onNotify('success', 'Journey archive & notification cycle executed.'))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Run Archiving Job Now</span>
                </button>
                <button
                  type="button"
                  onClick={() => apiFetch<{ message: string }>('/api/settings/seed-sample', { method: 'POST' }).then((r) => onNotify('info', r.message))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white font-semibold"
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>Load Sample December Journey</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
