import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, Megaphone, Plus } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AuthUser, Journey } from '../types';

interface NotificationsModuleProps {
  user: AuthUser;
  onRefreshBadge: () => void;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export const NotificationsModule: React.FC<NotificationsModuleProps> = ({ user, onRefreshBadge, onNotify }) => {
  const [notifications, setNotifications] = useState<Array<Record<string, unknown>>>([]);
  const [announcements, setAnnouncements] = useState<Array<Record<string, unknown>>>([]);
  const [journeys, setJourneys] = useState<Journey[]>([]);

  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [journeyId, setJourneyId] = useState('');

  const loadData = async () => {
    try {
      const [res, jr] = await Promise.all([
        apiFetch<{ notifications: Array<Record<string, unknown>>; announcements: Array<Record<string, unknown>> }>('/api/notifications'),
        apiFetch<{ journeys: Journey[] }>('/api/journeys'),
      ]);
      setNotifications(res.notifications || []);
      setAnnouncements(res.announcements || []);
      setJourneys(jr.journeys || []);
    } catch {}
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleMarkAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    onNotify('success', 'All notifications marked as read.');
    await loadData();
    onRefreshBadge();
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/announcements', {
        method: 'POST',
        body: JSON.stringify({ title, message, journey_id: journeyId ? Number(journeyId) : null }),
      });
      onNotify('success', 'Announcement published.');
      setTitle('');
      setMessage('');
      await loadData();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to publish announcement.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Notifications &amp; Announcements</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">System alerts, automatic archival updates, and official journey circulars.</p>
        </div>
        {user.id > 0 && !user.read_only && (
          <button
            type="button"
            onClick={handleMarkAllRead}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium hover:bg-slate-50"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Mark All Read</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Announcements */}
        <div className="lg:col-span-5 space-y-4">
          {user.is_main_admin && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <h2 className="text-sm font-bold flex items-center gap-2"><Megaphone className="w-4 h-4 text-blue-600" /><span>Publish Announcement</span></h2>
              <form onSubmit={handlePublish} className="space-y-2.5 text-xs">
                <input required placeholder="Announcement title" value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2" />
                <select value={journeyId} onChange={(e) => setJourneyId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2">
                  <option value="">All Users (Global)</option>
                  {journeys.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
                </select>
                <textarea required rows={3} placeholder="Write announcement message..." value={message} onChange={(e) => setMessage(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2" />
                <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold">
                  <Plus className="w-3.5 h-3.5" />
                  <span>Publish</span>
                </button>
              </form>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <h2 className="text-sm font-bold">Official Announcements</h2>
            {announcements.length === 0 ? (
              <p className="text-xs text-slate-400 py-4">No announcements published yet.</p>
            ) : (
              <div className="space-y-2.5">
                {announcements.map((a) => (
                  <div key={String(a.id)} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs space-y-1">
                    <div className="font-bold text-slate-900 dark:text-white">{String(a.title)}</div>
                    <p className="text-slate-600 dark:text-slate-300">{String(a.message)}</p>
                    <div className="text-[11px] text-slate-400">
                      {a.journey_name ? `${String(a.journey_name)} · ` : 'Global · '}{String(a.created_at)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Notifications */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <h2 className="text-sm font-bold flex items-center gap-2"><Bell className="w-4 h-4 text-blue-600" /><span>Activity Notifications</span></h2>
          {notifications.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">No notifications yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {notifications.map((n) => (
                <div key={String(n.id)} className={`py-3 px-2 flex items-start justify-between gap-3 text-xs ${Number(n.is_read) === 0 ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''}`}>
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">{String(n.title)}</div>
                    <div className="text-slate-600 dark:text-slate-300 mt-0.5">{String(n.message)}</div>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 shrink-0">{String(n.created_at)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
