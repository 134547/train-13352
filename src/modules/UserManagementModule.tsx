import React, { useEffect, useState } from 'react';
import { KeyRound, Plus, Shield, UserCheck, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AuthUser, MetaPayload } from '../types';

interface UserManagementModuleProps {
  user: AuthUser;
  meta: MetaPayload;
  onNotify: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export const UserManagementModule: React.FC<UserManagementModuleProps> = ({ user, meta, onNotify }) => {
  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [resetUserId, setResetUserId] = useState<number | null>(null);
  const [resetPassword, setResetPassword] = useState('');

  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [roleId, setRoleId] = useState('');
  const [readOnly, setReadOnly] = useState(true);

  const loadUsers = async () => {
    try {
      const res = await apiFetch<{ users: Array<Record<string, unknown>> }>('/api/users');
      setUsers(res.users || []);
      const viewer = meta.roles.find((r) => r.slug === 'viewer');
      if (viewer && !roleId) setRoleId(String(viewer.id));
    } catch {}
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          username,
          full_name: fullName,
          email,
          password,
          role_id: Number(roleId),
          read_only: readOnly,
        }),
      });
      onNotify('success', `User ${username} created.`);
      setModalOpen(false);
      setUsername('');
      setFullName('');
      setEmail('');
      setPassword('');
      await loadUsers();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create user.');
    }
  };

  const toggleReadOnly = async (u: Record<string, unknown>) => {
    try {
      const next = Number(u.read_only) === 1 ? false : true;
      await apiFetch(`/api/users/${u.id}`, {
        method: 'PUT',
        body: JSON.stringify({ read_only: next }),
      });
      onNotify('success', `Updated access mode for ${u.username}.`);
      await loadUsers();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const toggleActive = async (u: Record<string, unknown>) => {
    try {
      const next = Number(u.is_active) === 1 ? false : true;
      await apiFetch(`/api/users/${u.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: next }),
      });
      onNotify('success', `Account ${next ? 'activated' : 'deactivated'}.`);
      await loadUsers();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUserId) return;
    try {
      await apiFetch(`/api/users/${resetUserId}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword: resetPassword }),
      });
      onNotify('success', 'User password reset successfully.');
      setResetUserId(null);
      setResetPassword('');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Password reset failed.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">User &amp; Access Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Singleton Main Admin authority (<span className="font-mono">dilshad1345</span>). All other registered accounts default to strict View-Only access.
          </p>
        </div>
        {user.is_main_admin && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white px-4 py-2 text-xs font-semibold hover:bg-blue-800"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add User Account</span>
          </button>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="py-2.5 px-3 text-left">User</th>
                <th className="py-2.5 px-3 text-left">Role</th>
                <th className="py-2.5 px-3 text-left">Access Mode</th>
                <th className="py-2.5 px-3 text-left">Status</th>
                {user.is_main_admin && <th className="py-2.5 px-3 text-right">Controls</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => {
                const isMain = Number(u.is_main_admin) === 1;
                const isRo = Number(u.read_only) === 1;
                return (
                  <tr key={String(u.id)}>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                        {isMain ? <Shield className="w-3.5 h-3.5 text-blue-600" /> : <UserCheck className="w-3.5 h-3.5 text-slate-400" />}
                        <span>{String(u.full_name)}</span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">{String(u.username)}</div>
                    </td>
                    <td className="py-2.5 px-3">{String(u.role_name)}</td>
                    <td className="py-2.5 px-3">
                      {isMain ? (
                        <span className="font-semibold text-blue-600">Full Control (Main Admin)</span>
                      ) : isRo ? (
                        <span className="font-semibold text-amber-700 dark:text-amber-400">View-Only (Read Only)</span>
                      ) : (
                        <span className="font-semibold text-emerald-600">Authorized Role Writes</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      {Number(u.is_active) === 1 ? (
                        <span className="text-emerald-600 font-medium">Active</span>
                      ) : (
                        <span className="text-red-600 font-medium">Deactivated</span>
                      )}
                    </td>
                    {user.is_main_admin && (
                      <td className="py-2.5 px-3 text-right">
                        {!isMain && (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => toggleReadOnly(u)}
                              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              {isRo ? 'Grant Role Write' : 'Enforce Read-Only'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setResetUserId(Number(u.id))}
                              className="p-1.5 rounded border border-slate-300 dark:border-slate-700"
                              title="Reset Password"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleActive(u)}
                              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-rose-600"
                            >
                              {Number(u.is_active) === 1 ? 'Disable' : 'Enable'}
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add User Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Create User Account</h2>
              <button type="button" onClick={() => setModalOpen(false)}><X className="w-4 h-4 text-slate-400" /></button>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Full Name *</label>
                <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Username *</label>
                <input required value={username} onChange={(e) => setUsername(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono" />
              </div>
              <div>
                <label className="block font-medium mb-1">Password (min 6 chars) *</label>
                <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              </div>
              <div>
                <label className="block font-medium mb-1">Role</label>
                <select value={roleId} onChange={(e) => setRoleId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
                  {meta.roles.filter((r) => r.slug !== 'main_admin').map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input type="checkbox" checked={readOnly} onChange={(e) => setReadOnly(e.target.checked)} />
                <span>Enforce strict View-Only (Read-Only) access</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold">Create User</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetUserId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold">Reset User Password</h3>
            <form onSubmit={handleResetPassword} className="space-y-3 text-xs">
              <input type="password" required minLength={6} placeholder="New password (min 6 chars)" value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setResetUserId(null)} className="px-3 py-2 rounded-lg border">Cancel</button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white font-semibold">Reset Password</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
