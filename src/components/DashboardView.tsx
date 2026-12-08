import {
  ArrowUpRight,
  BookOpen,
  Bot,
  Bug,
  Code2,
  FlaskConical,
  Gauge,
  GraduationCap,
  History,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api';
import { getLanguageMeta } from '../lib/languages';
import type { DashboardStats, NavSection, UserProfile } from '../types';

interface DashboardViewProps {
  user: UserProfile;
  theme: 'light' | 'dark';
  onNavigate: (section: NavSection) => void;
  onOpenProgram: (programId: number) => void;
}

const QUICK_MODULES: { id: NavSection; title: string; subtitle: string; icon: typeof Code2 }[] = [
  { id: 'generator', title: 'AI Generator', subtitle: 'Prompt to runnable code', icon: Sparkles },
  { id: 'studio', title: 'Code Studio', subtitle: 'Monaco editor & compiler', icon: Code2 },
  { id: 'explainer', title: 'Code Explainer', subtitle: 'Line-by-line & algorithm guide', icon: BookOpen },
  { id: 'debugger', title: 'AI Debugger', subtitle: 'Compiler-verified bug fixes', icon: Bug },
  { id: 'evaluator', title: 'Code Evaluator', subtitle: '100-point rubric & test runs', icon: ShieldCheck },
  { id: 'tests', title: 'Test Generator', subtitle: 'Edge & boundary test runner', icon: FlaskConical },
  { id: 'optimizer', title: 'Code Optimizer', subtitle: 'Side-by-side refactoring', icon: Zap },
  { id: 'complexity', title: 'Complexity Lab', subtitle: 'Big-O time & space breakdown', icon: Gauge },
  { id: 'assistant', title: 'AI Mentor Chat', subtitle: 'DSA & interview Q&A', icon: Bot },
  { id: 'practice', title: 'Practice Hub', subtitle: 'Challenges, quizzes & badges', icon: GraduationCap },
  { id: 'history', title: 'Code History', subtitle: 'Saved versions & diffs', icon: History },
];

export function DashboardView({ user, theme, onNavigate, onOpenProgram }: DashboardViewProps) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadStats = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getDashboardStats();
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStats();
  }, []);

  const gridStroke = theme === 'dark' ? '#1E293B' : '#E2E8F0';
  const tickColor = theme === 'dark' ? '#94A3B8' : '#64748B';
  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#0E1525' : '#FFFFFF',
    borderColor: theme === 'dark' ? '#1E293B' : '#E2E8F0',
    borderRadius: '10px',
    fontSize: '12px',
    color: theme === 'dark' ? '#F1F5F9' : '#0F172A',
  };

  const joinedDate = new Date(user.createdAt.includes('T') ? user.createdAt : user.createdAt + 'Z');
  const joinedFormatted = Number.isNaN(joinedDate.getTime())
    ? user.createdAt
    : joinedDate.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  const daysSinceJoined = Number.isNaN(joinedDate.getTime())
    ? 0
    : Math.max(0, Math.floor((Date.now() - joinedDate.getTime()) / (1000 * 60 * 60 * 24)));

  return (
    <div className="space-y-8">
      {/* Header row personalized to user */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-blue-600 dark:text-amber-400">
            Personal Coding Dashboard
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            Welcome, {user.name}
          </h1>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-zinc-400">
            <span>{user.email}</span>
            <span aria-hidden="true">·</span>
            <span>
              Joined {joinedFormatted}
              {daysSinceJoined === 0 ? ' (Today)' : ` (${daysSinceJoined}d ago)`}
            </span>
            <span aria-hidden="true">·</span>
            <span>Default: {getLanguageMeta(user.defaultLanguage).label}</span>
          </div>
          {user.bio && (
            <p className="text-sm text-slate-600 dark:text-zinc-400 pt-0.5 max-w-2xl">
              {user.bio}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={loadStats}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0D0E12] text-slate-700 dark:text-zinc-300 hover:border-blue-400 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => onNavigate('studio')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 transition-colors whitespace-nowrap"
          >
            <Code2 className="w-3.5 h-3.5" />
            Open Workspace
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-sm text-rose-700 dark:text-rose-300 flex items-center justify-between gap-4">
          <span>{error}</span>
          <button type="button" onClick={loadStats} className="text-xs font-semibold underline whitespace-nowrap">
            Try again
          </button>
        </div>
      )}

      {/* KPI metrics strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {loading || !stats
          ? Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="surface-card p-5 space-y-3 animate-pulse">
                <div className="h-3 w-24 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="h-7 w-16 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="h-3 w-20 bg-slate-100 dark:bg-slate-800/70 rounded" />
              </div>
            ))
          : [
              {
                label: 'Programs Written',
                value: String(stats.totalPrograms),
                sub: `${stats.completedChallenges} challenges solved`,
              },
              {
                label: 'Successful Runs',
                value: String(stats.successfulCompilations),
                sub: 'Verified executions',
              },
              {
                label: 'Errors Detected',
                value: String(stats.errorsDetected),
                sub: 'Caught in compile & debug',
              },
              {
                label: 'Avg Quality Score',
                value: stats.averageQualityScore > 0 ? `${stats.averageQualityScore}/100` : '—',
                sub: 'Test-backed evaluations',
              },
              {
                label: 'Coding Streak',
                value: `${stats.codingStreak}d`,
                sub: `${stats.quizzesPassed} quizzes completed`,
              },
            ].map((kpi) => (
              <div key={kpi.label} className="surface-card p-5 flex flex-col justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</span>
                <span className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
                  {kpi.value}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">{kpi.sub}</span>
              </div>
            ))}
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 surface-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Performance Progress
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Average evaluation score across recent coding sessions
              </p>
            </div>
          </div>

          <div className="h-64 w-full">
            {loading ? (
              <div className="h-full w-full rounded-lg bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
            ) : stats && stats.performanceTrend.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={stats.performanceTrend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="scoreFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366F1" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#6366F1" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis dataKey="date" stroke={tickColor} fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis domain={[0, 100]} stroke={tickColor} fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area
                    type="monotone"
                    dataKey="score"
                    name="Quality Score"
                    stroke="#6366F1"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#scoreFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center text-xs text-slate-500 dark:text-slate-400 gap-2">
                <p>No execution history recorded yet.</p>
                <button
                  type="button"
                  onClick={() => onNavigate('studio')}
                  className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
                >
                  Run your first program
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 surface-card p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Language Distribution
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Saved programs grouped by programming language
            </p>
          </div>

          <div className="h-64 w-full">
            {loading ? (
              <div className="h-full w-full rounded-lg bg-slate-100 dark:bg-slate-800/50 animate-pulse" />
            ) : stats && stats.languageUsage.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={stats.languageUsage.map((u) => ({
                    name: u.language.toUpperCase(),
                    count: u.count,
                  }))}
                  margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis dataKey="name" stroke={tickColor} fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} stroke={tickColor} fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="count" name="Programs" fill="#6366F1" radius={[6, 6, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                Save programs in Studio to track language usage.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Coding Activity */}
      <div className="surface-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Recent Coding Activity
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click any program to reopen it directly in Code Studio
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
          >
            View all history
          </button>
        </div>

        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-10 bg-slate-100 dark:bg-slate-800/60 rounded-lg" />
            ))}
          </div>
        ) : stats && stats.recentActivity.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-6">Program</th>
                  <th className="py-3 px-4">Language</th>
                  <th className="py-3 px-4">Build Status</th>
                  <th className="py-3 px-4 text-right">Score</th>
                  <th className="py-3 px-6 text-right">Last Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                {stats.recentActivity.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => onOpenProgram(item.id)}
                    className="hover:bg-slate-50 dark:hover:bg-[#131C31] cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-6 font-medium text-slate-900 dark:text-slate-100">{item.title}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 font-mono">
                      {getLanguageMeta(item.language).label}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium">
                      <span
                        className={
                          item.status === 'passed'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : item.status === 'failed'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-500 dark:text-slate-400'
                        }
                      >
                        {item.status === 'passed' ? 'Passed' : item.status === 'failed' ? 'Failed' : 'Untested'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                      {item.score !== null ? `${item.score}/100` : '—'}
                    </td>
                    <td className="py-3 px-6 text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                      {new Date(item.updatedAt + 'Z').toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm text-slate-600 dark:text-slate-400">No saved programs yet.</p>
            <button
              type="button"
              onClick={() => onNavigate('generator')}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Generate your first program with AI
            </button>
          </div>
        )}
      </div>

      {/* Quick Access Modules */}
      <div className="space-y-3">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Quick Access Modules
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {QUICK_MODULES.map((mod) => {
            const Icon = mod.icon;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => onNavigate(mod.id)}
                className="group surface-card p-4 text-left hover:border-indigo-400 dark:hover:border-indigo-500 transition-colors flex items-start justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                    <Icon className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span>{mod.title}</span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{mod.subtitle}</p>
                </div>
                <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-indigo-500 transition-colors shrink-0 mt-0.5" />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
