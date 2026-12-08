import { ArrowRight, Check, Loader2, Zap } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api';
import { LANGUAGES } from '../lib/languages';
import type { OptimizationResult, SupportedLanguage } from '../types';
import { CodeDiffView } from './CodeDiffView';

interface CodeOptimizerViewProps {
  activeCode: string;
  activeLanguage: SupportedLanguage;
  theme: 'light' | 'dark';
  onSyncFromStudio: () => { code: string; language: SupportedLanguage };
  onApplyToStudio: (optimizedCode: string, language: SupportedLanguage) => void;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function CodeOptimizerView({
  activeCode,
  activeLanguage,
  theme,
  onSyncFromStudio,
  onApplyToStudio,
  notify,
}: CodeOptimizerViewProps) {
  const [code, setCode] = useState(activeCode);
  const [language, setLanguage] = useState<SupportedLanguage>(activeLanguage);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<OptimizationResult | null>(null);

  const handlePull = () => {
    const s = onSyncFromStudio();
    setCode(s.code);
    setLanguage(s.language);
    notify('info', 'Loaded active Code Studio tab.');
  };

  const handleOptimize = async () => {
    if (!code.trim()) {
      notify('error', 'Provide code to optimize.');
      return;
    }
    setLoading(true);
    try {
      const data = await api.optimizeCode({ code, language });
      setResult(data);
      notify('success', 'Optimization analysis ready.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Code optimization failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">Code Optimizer</p>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
            Refactor Algorithms &amp; Reduce Complexity
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Identify redundant work, sub-optimal data structures, and algorithmic bottlenecks with side-by-side comparisons.
          </p>
        </div>

        <button
          type="button"
          onClick={handlePull}
          className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E1525] text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors whitespace-nowrap"
        >
          Pull Active Studio Code
        </button>
      </div>

      <div className="surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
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

          <button
            type="button"
            onClick={handleOptimize}
            disabled={loading}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
            {loading ? 'Optimizing...' : 'Optimize Code'}
          </button>
        </div>

        <textarea
          rows={8}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="w-full p-3.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      {result && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="surface-card p-5 flex items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs text-slate-500 dark:text-slate-400">Time Complexity</p>
                <div className="flex items-center gap-2 font-mono text-sm font-bold">
                  <span className="text-slate-500 dark:text-slate-400">{result.originalComplexity.time}</span>
                  <ArrowRight className="w-4 h-4 text-indigo-500" />
                  <span className="text-emerald-600 dark:text-emerald-400">{result.optimizedComplexity.time}</span>
                </div>
              </div>
              <div className="space-y-1 text-right">
                <p className="text-xs text-slate-500 dark:text-slate-400">Space Complexity</p>
                <div className="flex items-center justify-end gap-2 font-mono text-sm font-bold">
                  <span className="text-slate-500 dark:text-slate-400">{result.originalComplexity.space}</span>
                  <ArrowRight className="w-4 h-4 text-indigo-500" />
                  <span className="text-emerald-600 dark:text-emerald-400">{result.optimizedComplexity.space}</span>
                </div>
              </div>
            </div>

            <div className="surface-card p-5 flex items-center justify-between gap-4">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{result.summary}</p>
              <button
                type="button"
                onClick={() => {
                  onApplyToStudio(result.optimizedCode, language);
                  notify('success', 'Optimized code applied to Code Studio.');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <Check className="w-3.5 h-3.5" />
                Apply to Studio
              </button>
            </div>
          </div>

          <CodeDiffView
            original={code}
            modified={result.optimizedCode}
            language={language}
            theme={theme}
            originalLabel="Original Code"
            modifiedLabel="Optimized Code"
            height="380px"
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="surface-card p-6 space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Key Improvements Made
              </h2>
              <div className="space-y-3">
                {result.improvements.map((imp, idx) => (
                  <div key={idx} className="space-y-0.5 text-xs">
                    <p className="font-semibold text-indigo-600 dark:text-indigo-400">{imp.category}</p>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{imp.detail}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="surface-card p-6 space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Why the Optimized Version Is Better
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{result.whyBetter}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
