import {
  Clock,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, getAdminToken, setAdminToken } from '../lib/api';
import type { AdminLoginsResponse } from '../types';

interface DatabaseLoginsViewProps {
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

function formatSqlDate(raw: string | null): string {
  if (!raw) return '—';
  const iso = raw.includes('T') ? raw : raw.replace(' ', 'T') + 'Z';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function summarizeUserAgent(ua: string): string {
  if (!ua) return 'Unknown client';
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';
  else if (/curl/i.test(ua)) browser = 'curl';

  let os = '';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad/i.test(ua)) os = 'iOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return os ? `${browser} · ${os}` : browser;
}

export function DatabaseLoginsView({ notify }: DatabaseLoginsViewProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [configuredViaEnv, setConfiguredViaEnv] = useState(false);
  const [unlocked, setUnlocked] = useState(() => Boolean(getAdminToken()));

  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [data, setData] = useState<AdminLoginsResponse | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [activeTab, setActiveTab] = useState<'users' | 'events'>('users');
  const [search, setSearch] = useState('');
  const [accountFilter, setAccountFilter] = useState<'all' | 'registered' | 'demo'>('all');

  const loadLogins = useCallback(async () => {
    setLoadingData(true);
    try {
      const res = await api.getAdminLogins();
      setData(res);
      setUnlocked(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load database logins.';
      if (msg.toLowerCase().includes('admin') || msg.toLowerCase().includes('unlock') || msg.toLowerCase().includes('expired')) {
        setAdminToken(null);
        setUnlocked(false);
        setData(null);
      } else {
        notify('error', msg);
      }
    } finally {
      setLoadingData(false);
    }
  }, [notify]);

  useEffect(() => {
    let active = true;
    setStatusLoading(true);
    api
      .getAdminStatus()
      .then((res) => {
        if (!active) return;
        setNeedsSetup(res.needsSetup);
        setConfiguredViaEnv(res.configuredViaEnv);
        if (getAdminToken()) {
          void loadLogins();
        }
      })
      .catch((err) => {
        if (!active) return;
        notify('error', err instanceof Error ? err.message : 'Unable to check database access status.');
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadLogins, notify]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (needsSetup) {
      if (passcode.trim().length < 8) {
        setError('Passcode must be at least 8 characters.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setError('Passcodes do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = needsSetup
        ? await api.claimAdminPasscode(passcode)
        : await api.unlockAdminLogins(passcode);

      setAdminToken(res.adminToken);
      setPasscode('');
      setConfirmPasscode('');
      setNeedsSetup(false);
      setUnlocked(true);
      notify('success', needsSetup ? 'Admin passcode created and database unlocked.' : 'Database login directory unlocked.');
      await loadLogins();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify passcode.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLock = () => {
    setAdminToken(null);
    setUnlocked(false);
    setData(null);
    notify('info', 'Database login viewer locked.');
  };

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.users.filter((u) => {
      if (accountFilter === 'registered' && u.isDemo) return false;
      if (accountFilter === 'demo' && !u.isDemo) return false;
      if (!q) return true;
      return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
    });
  }, [data, search, accountFilter]);

  const filteredEvents = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.recentLogins.filter((ev) => {
      if (accountFilter === 'registered' && ev.isDemo) return false;
      if (accountFilter === 'demo' && !ev.isDemo) return false;
      if (!q) return true;
      return (
        ev.userName.toLowerCase().includes(q) ||
        ev.userEmail.toLowerCase().includes(q) ||
        ev.eventType.toLowerCase().includes(q) ||
        ev.ipAddress.toLowerCase().includes(q)
      );
    });
  }, [data, search, accountFilter]);

  if (statusLoading) {
    return (
      <div className="surface-card p-12 flex items-center justify-center gap-2.5 text-sm text-slate-500 dark:text-zinc-400">
        <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-zinc-200" />
        Checking database viewer access...
      </div>
    );
  }

  if (!unlocked) {
    return (
      <div className="max-w-lg mx-auto py-8">
        <div className="surface-card p-7 space-y-5">
          <div className="flex items-start gap-3.5">
            <span className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-zinc-800 border border-blue-200 dark:border-zinc-700 flex items-center justify-center text-blue-600 dark:text-amber-400 shrink-0">
              {needsSetup ? <KeyRound className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </span>
            <div className="space-y-1">
              <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                {needsSetup ? 'Set Admin Database Passcode' : 'Database Login Directory'}
              </h1>
              <p className="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed">
                {needsSetup
                  ? 'First-time setup: create a private admin passcode to unlock the user accounts and login activity stored in the database.'
                  : configuredViaEnv
                    ? 'Enter the server ADMIN_PASSCODE to view registered accounts and login timestamps.'
                    : 'Enter your admin passcode to inspect who has registered and signed in to the database.'}
              </p>
            </div>
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="admin-passcode" className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                {needsSetup ? 'Create Admin Passcode (min 8 characters)' : 'Admin Passcode'}
              </label>
              <div className="relative">
                <input
                  id="admin-passcode"
                  type={showPasscode ? 'text' : 'password'}
                  required
                  minLength={needsSetup ? 8 : 1}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder={needsSetup ? 'Choose a strong admin passcode' : 'Enter admin passcode'}
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-zinc-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode((v) => !v)}
                  aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200"
                >
                  {showPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {needsSetup && (
              <div className="space-y-1.5">
                <label htmlFor="admin-passcode-confirm" className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
                  Confirm Admin Passcode
                </label>
                <input
                  id="admin-passcode-confirm"
                  type={showPasscode ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Re-enter your admin passcode"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-zinc-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 text-sm font-semibold transition-colors disabled:opacity-60"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              {needsSetup ? 'Claim Admin Access & View Logins' : 'Unlock Database Logins'}
            </button>
          </form>

          <p className="text-[11px] text-slate-500 dark:text-zinc-500 leading-relaxed">
            Passwords are never exposed—only account profiles, join dates, login counts, and sign-in timestamps are shown. You can also override this passcode via the <code className="font-mono">ADMIN_PASSCODE</code> environment variable when deploying.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-blue-600 dark:text-amber-400" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Database Logins
            </h1>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Live SQLite directory of registered users, demo sessions, and recent sign-in timestamps.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadLogins()}
            disabled={loadingData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#111319] hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-semibold text-slate-800 dark:text-zinc-100 transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleLock}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#111319] hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
          >
            <Lock className="w-3.5 h-3.5" />
            Lock
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="surface-card p-4 space-y-1">
            <p className="text-xs text-slate-500 dark:text-zinc-400">Registered Accounts</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
              {data.summary.registeredUsers}
            </p>
          </div>
          <div className="surface-card p-4 space-y-1">
            <p className="text-xs text-slate-500 dark:text-zinc-400">Total Login Events</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-blue-600 dark:text-amber-400">
              {data.summary.totalLoginEvents}
            </p>
          </div>
          <div className="surface-card p-4 space-y-1">
            <p className="text-xs text-slate-500 dark:text-zinc-400">Active Today</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {data.summary.activeToday}
            </p>
          </div>
          <div className="surface-card p-4 space-y-1">
            <p className="text-xs text-slate-500 dark:text-zinc-400">Demo Sessions</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-slate-700 dark:text-zinc-300">
              {data.summary.demoUsers}
            </p>
          </div>
        </div>
      )}

      {/* Controls Bar: Tabs + Search + Filter */}
      <div className="surface-card overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200/80 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('users')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                activeTab === 'users'
                  ? 'bg-blue-600 text-white dark:bg-zinc-200 dark:text-zinc-950'
                  : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              All Accounts ({filteredUsers.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('events')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                activeTab === 'events'
                  ? 'bg-blue-600 text-white dark:bg-zinc-200 dark:text-zinc-950'
                  : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              Login History ({filteredEvents.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or email..."
                className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-zinc-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 w-52"
              />
            </div>

            <select
              aria-label="Filter account type"
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value as 'all' | 'registered' | 'demo')}
              className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-zinc-700 text-xs font-medium text-slate-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="all">All Accounts</option>
              <option value="registered">Registered Only</option>
              <option value="demo">Demo Only</option>
            </select>
          </div>
        </div>

        {loadingData && !data ? (
          <div className="p-10 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading database records...
          </div>
        ) : activeTab === 'users' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-[#0B0C10] text-slate-500 dark:text-zinc-400 font-semibold">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Joined</th>
                  <th className="px-4 py-3">Last Login</th>
                  <th className="px-4 py-3 text-right">Logins</th>
                  <th className="px-4 py-3 text-right">Programs</th>
                  <th className="px-4 py-3 text-right">Runs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500 dark:text-zinc-400">
                      No matching accounts found in the database.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/80 dark:hover:bg-zinc-900/50 transition-colors">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-white">{u.name}</p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">{u.email}</p>
                      </td>
                      <td className="px-4 py-3 font-medium">
                        <span className={u.isDemo ? 'text-slate-500 dark:text-zinc-400' : 'text-emerald-600 dark:text-emerald-400'}>
                          {u.isDemo ? 'Demo' : 'Registered'}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-600 dark:text-zinc-300 whitespace-nowrap">
                        {formatSqlDate(u.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-800 dark:text-zinc-200 whitespace-nowrap">
                        {formatSqlDate(u.lastLoginAt)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {u.loginCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-zinc-300">
                        {u.programCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-zinc-300">
                        {u.executionCount}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-[#0B0C10] text-slate-500 dark:text-zinc-400 font-semibold">
                <tr>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">IP Address</th>
                  <th className="px-4 py-3">Client</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800/80">
                {filteredEvents.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-500 dark:text-zinc-400">
                      No login events recorded yet. New sign-ups, sign-ins, and demo sessions appear here automatically.
                    </td>
                  </tr>
                ) : (
                  filteredEvents.map((ev) => (
                    <tr key={ev.id} className="hover:bg-slate-50/80 dark:hover:bg-zinc-900/50 transition-colors">
                      <td className="px-4 py-3 font-semibold whitespace-nowrap">
                        <span
                          className={
                            ev.eventType === 'register'
                              ? 'text-blue-600 dark:text-blue-400'
                              : ev.eventType === 'login'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {ev.eventType === 'register' ? 'Sign Up' : ev.eventType === 'login' ? 'Sign In' : 'Demo'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-white">{ev.userName}</p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">{ev.userEmail}</p>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-700 dark:text-zinc-300 whitespace-nowrap">
                        {formatSqlDate(ev.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 dark:text-zinc-400 whitespace-nowrap">
                        {ev.ipAddress || '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-zinc-400 whitespace-nowrap">
                        {summarizeUserAgent(ev.userAgent)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
