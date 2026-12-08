import { BookOpen, Loader2, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api';
import { getLanguageMeta, LANGUAGES } from '../lib/languages';
import type { ExplanationResult, SupportedLanguage } from '../types';

interface CodeExplainerViewProps {
  activeCode: string;
  activeLanguage: SupportedLanguage;
  onSyncFromStudio: () => { code: string; language: SupportedLanguage };
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function CodeExplainerView({
  activeCode,
  activeLanguage,
  onSyncFromStudio,
  notify,
}: CodeExplainerViewProps) {
  const [code, setCode] = useState(activeCode);
  const [language, setLanguage] = useState<SupportedLanguage>(activeLanguage);
  const [beginnerFriendly, setBeginnerFriendly] = useState(true);
  const [focusMode, setFocusMode] = useState<'full' | 'line-by-line' | 'functions' | 'algorithms'>('full');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ExplanationResult | null>(null);

  const handleLoadStudio = () => {
    const s = onSyncFromStudio();
    setCode(s.code);
    setLanguage(s.language);
    notify('info', 'Loaded current active Code Studio tab.');
  };

  const handleExplain = async () => {
    if (!code.trim()) {
      notify('error', 'Paste code or load from Studio first.');
      return;
    }
    setLoading(true);
    try {
      const data = await api.explainCode({ code, language, beginnerFriendly, focusMode });
      setResult(data);
      notify('success', 'Code explanation generated.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to explain code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">AI Code Explainer</p>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
            Understand Any Program Step by Step
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Break down algorithms, functions, loops, variables, and execution traces in plain English.
          </p>
        </div>

        <button
          type="button"
          onClick={handleLoadStudio}
          className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E1525] text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors whitespace-nowrap"
        >
          Pull Active Studio Code
        </button>
      </div>

      <div className="surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Language"
              value={language}
              onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
              className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              {LANGUAGES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0A101E] border border-slate-200/70 dark:border-slate-800">
              {(
                [
                  { id: 'full', label: 'Full Overview' },
                  { id: 'line-by-line', label: 'Line by Line' },
                  { id: 'functions', label: 'Functions' },
                  { id: 'algorithms', label: 'Algorithms' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setFocusMode(m.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    focusMode === m.id
                      ? 'bg-white dark:bg-[#16213A] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={beginnerFriendly}
              onChange={(e) => setBeginnerFriendly(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Beginner-friendly English
          </label>
        </div>

        <textarea
          rows={8}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder={`Paste ${getLanguageMeta(language).label} code to explain...`}
          className="w-full p-3.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />

        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleExplain}
            disabled={loading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <BookOpen className="w-4 h-4" />}
            {loading ? 'Analyzing Code...' : 'Explain Code'}
          </button>
        </div>
      </div>

      {loading && !result && (
        <div className="surface-card p-6 space-y-4 animate-pulse">
          <div className="h-4 w-1/3 bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="h-20 w-full bg-slate-100 dark:bg-slate-800/60 rounded-lg" />
          <div className="h-32 w-full bg-slate-100 dark:bg-slate-800/60 rounded-lg" />
        </div>
      )}

      {result && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="surface-card p-6 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Sparkles className="w-4 h-4 text-indigo-500" />
                High-Level Summary
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{result.summary}</p>
            </div>

            <div className="surface-card p-6 space-y-2.5">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Algorithm &amp; Logic Overview</h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{result.algorithmOverview}</p>
            </div>
          </div>

          <div className="surface-card overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Line-by-Line Walkthrough
              </h2>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {result.lineByLine.map((item, idx) => (
                <div key={idx} className="px-6 py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 text-sm">
                  <div className="sm:col-span-3 font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                    {item.lines}
                  </div>
                  <div className="sm:col-span-9 text-slate-700 dark:text-slate-300 leading-relaxed">
                    {item.explanation}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="surface-card p-6 space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Functions &amp; Routines
              </h2>
              {result.functions.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No standalone functions declared in this snippet.</p>
              ) : (
                <div className="space-y-3">
                  {result.functions.map((fn, idx) => (
                    <div key={idx} className="pb-3 border-b last:border-b-0 border-slate-100 dark:border-slate-800/80 space-y-1">
                      <p className="font-mono text-xs font-semibold text-slate-900 dark:text-white">{fn.name}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{fn.purpose}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Params: {fn.parameters} · Returns: {fn.returns}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="surface-card p-6 space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Variables &amp; Control Loops
              </h2>
              <div className="space-y-2.5">
                {result.variablesAndLoops.map((v, idx) => (
                  <div key={idx} className="flex items-start gap-3 text-xs">
                    <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400 shrink-0 min-w-[96px]">
                      {v.name}
                    </span>
                    <span className="text-slate-600 dark:text-slate-300 leading-relaxed">{v.role}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="surface-card p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Worked Example &amp; Expected Output
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">Sample Input</p>
                <pre className="p-3 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                  {result.workedExample.input || '(none)'}
                </pre>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">Execution Trace</p>
                <p className="p-3 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {result.workedExample.trace}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">Expected Output</p>
                <pre className="p-3 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-800 font-mono text-xs text-emerald-700 dark:text-emerald-300 whitespace-pre-wrap">
                  {result.workedExample.expectedOutput || '(none)'}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
