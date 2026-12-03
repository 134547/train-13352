import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Lock, ShieldCheck, Train, User } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import type { AuthUser } from '../types';

interface LoginScreenProps {
  onAuthenticated: (user: AuthUser) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onAuthenticated }) => {
  const [statusLoading, setStatusLoading] = useState(true);
  const [adminClaimed, setAdminClaimed] = useState(true);
  const [username, setUsername] = useState('dilshad1345');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<{ adminClaimed: boolean; adminUsername: string }>('/api/auth/status')
      .then((res) => {
        setAdminClaimed(res.adminClaimed);
        setUsername(res.adminUsername || 'dilshad1345');
      })
      .catch(() => setAdminClaimed(true))
      .finally(() => setStatusLoading(false));
  }, []);

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/setup-admin', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initialize Main Admin.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-slate-950 p-4">
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xl">
        {/* Left Hero Visual Panel */}
        <div className="relative bg-slate-900 text-white p-8 flex flex-col justify-between min-h-[280px]">
          <img
            src="/src/assets/images/dhanbad_express_train_1796294788269.jpg"
            alt="13352 Dhanbad Express travelling through Jharkhand"
            className="absolute inset-0 w-full h-full object-cover opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-900/75 to-slate-900/60" />

          <div className="relative z-10 flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-600 flex items-center justify-center">
              <Train className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">DHIU Journey Manager</h1>
              <p className="text-xs text-slate-300">Jharkhand Student Wing</p>
            </div>
          </div>

          <div className="relative z-10 space-y-3 mt-8">
            <h2 className="text-2xl font-bold leading-snug">
              Student, Railway &amp; Khatabook Control Center
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Manage Jharkhand student rosters, 13352 Dhanbad Express tickets, coach &amp; berth directories, group expenses, and audit-ready financial reports.
            </p>
            <div className="pt-2 flex items-center gap-4 text-xs text-slate-300">
              <span>Main Admin Full Control</span>
              <span aria-hidden="true">·</span>
              <span>Role-Based View Access</span>
            </div>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="p-8 flex flex-col justify-center">
          {statusLoading ? (
            <div className="py-12 text-center text-sm text-slate-500">Checking authentication status...</div>
          ) : !adminClaimed ? (
            <div>
              <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400 text-xs font-semibold mb-2">
                <ShieldCheck className="w-4 h-4" />
                <span>First-Run Main Admin Setup</span>
              </div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">Claim Main Admin Password</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 mb-6">
                Set a secure initial password for Main Admin <span className="font-mono font-semibold text-slate-900 dark:text-slate-200">dilshad1345</span>.
              </p>

              {error && (
                <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSetupAdmin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Main Admin Username</label>
                  <input
                    type="text"
                    value="dilshad1345"
                    disabled
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 py-2.5 text-sm font-mono text-slate-700 dark:text-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Create Password (min 8 characters)</label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={8}
                      placeholder="Enter strong password"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 pr-10 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Confirm Password</label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={8}
                    placeholder="Re-enter password"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full flex items-center justify-center gap-2 rounded-lg bg-slate-900 dark:bg-blue-600 text-white py-2.5 px-4 text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 transition-colors disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{submitting ? 'Securing Account...' : 'Initialize Main Admin & Sign In'}</span>
                </button>
              </form>
            </div>
          ) : (
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">Sign In</h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 mb-6">
                Enter your username and password to access the management console.
              </p>

              {error && (
                <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Username</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      required
                      autoComplete="username"
                      placeholder="Enter username"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Password</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                      placeholder="Enter password"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-10 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-slate-900 dark:bg-blue-600 text-white py-2.5 px-4 text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 transition-colors disabled:opacity-50"
                >
                  {submitting ? 'Authenticating...' : 'Sign In'}
                </button>
              </form>
              <p className="mt-5 text-xs text-slate-500 dark:text-slate-400">
                Main Admin: <span className="font-mono">dilshad1345</span> · Other accounts have strict View-Only permissions unless authorized by the Main Admin.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
