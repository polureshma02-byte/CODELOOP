import { Gauge, Info, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api';
import { LANGUAGES } from '../lib/languages';
import type { ComplexityResult, SupportedLanguage } from '../types';

interface ComplexityAnalyzerViewProps {
  activeCode: string;
  activeLanguage: SupportedLanguage;
  onSyncFromStudio: () => { code: string; language: SupportedLanguage };
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ComplexityAnalyzerView({
  activeCode,
  activeLanguage,
  onSyncFromStudio,
  notify,
}: ComplexityAnalyzerViewProps) {
  const [code, setCode] = useState(activeCode);
  const [language, setLanguage] = useState<SupportedLanguage>(activeLanguage);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ComplexityResult | null>(null);

  const handlePull = () => {
    const s = onSyncFromStudio();
    setCode(s.code);
    setLanguage(s.language);
    notify('info', 'Loaded active Code Studio tab.');
  };

  const handleAnalyze = async () => {
    if (!code.trim()) {
      notify('error', 'Provide code to analyze.');
      return;
    }
    setLoading(true);
    try {
      const data = await api.analyzeComplexity({ code, language });
      setResult(data);
      notify('success', 'Complexity analysis complete.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Complexity analysis failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">Complexity Analyzer</p>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
            Big-O Time &amp; Space Complexity Analysis
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Inspect best-case, average-case, and worst-case asymptotic bounds alongside scaling bottlenecks.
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
            onClick={handleAnalyze}
            disabled={loading}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Gauge className="w-4 h-4" />}
            {loading ? 'Analyzing Bounds...' : 'Analyze Complexity'}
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
          {result.isEstimate && (
            <div className="p-4 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex items-start gap-3 text-xs text-amber-800 dark:text-amber-200">
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
              <p>
                <strong>AI-Estimated Analysis:</strong> {result.estimateDisclaimer}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="surface-card p-6 space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Overall Time Complexity</p>
              <p className="font-mono text-3xl font-bold text-indigo-600 dark:text-indigo-400">
                {result.timeComplexity}
              </p>
            </div>
            <div className="surface-card p-6 space-y-1">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Overall Space Complexity</p>
              <p className="font-mono text-3xl font-bold text-slate-900 dark:text-white">
                {result.spaceComplexity}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { title: 'Best Case', data: result.bestCase },
              { title: 'Average Case', data: result.averageCase },
              { title: 'Worst Case', data: result.worstCase },
            ].map((item) => (
              <div key={item.title} className="surface-card p-5 space-y-2">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{item.title}</p>
                <p className="font-mono text-lg font-bold text-slate-900 dark:text-white">
                  {item.data.complexity}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {item.data.explanation}
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 surface-card p-6 space-y-2">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Detailed Complexity Derivation
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                {result.detailedBreakdown}
              </p>
            </div>

            <div className="lg:col-span-4 surface-card p-6 space-y-2.5">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Primary Bottlenecks
              </h2>
              <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                {result.bottlenecks.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
