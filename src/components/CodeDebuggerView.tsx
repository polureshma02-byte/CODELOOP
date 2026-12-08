import { AlertTriangle, Bug, CheckCircle2, HelpCircle, Loader2, Wrench } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api';
import { LANGUAGES } from '../lib/languages';
import type { DebugResult, SupportedLanguage } from '../types';
import { CodeDiffView } from './CodeDiffView';

interface CodeDebuggerViewProps {
  activeCode: string;
  activeLanguage: SupportedLanguage;
  activeStdin: string;
  activeProgramId?: number;
  theme: 'light' | 'dark';
  onSyncFromStudio: () => { code: string; language: SupportedLanguage; stdin: string };
  onApplyFixToStudio: (fixedCode: string, language: SupportedLanguage) => void;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function CodeDebuggerView({
  activeCode,
  activeLanguage,
  activeStdin,
  activeProgramId,
  theme,
  onSyncFromStudio,
  onApplyFixToStudio,
  notify,
}: CodeDebuggerViewProps) {
  const [code, setCode] = useState(activeCode);
  const [language, setLanguage] = useState<SupportedLanguage>(activeLanguage);
  const [stdin, setStdin] = useState(activeStdin);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<DebugResult | null>(null);
  const [showFixExplanation, setShowFixExplanation] = useState(false);

  const handlePull = () => {
    const s = onSyncFromStudio();
    setCode(s.code);
    setLanguage(s.language);
    setStdin(s.stdin);
    notify('info', 'Loaded active Code Studio tab.');
  };

  const handleDebug = async () => {
    if (!code.trim()) {
      notify('error', 'Paste or load code to debug.');
      return;
    }
    setLoading(true);
    setShowFixExplanation(false);
    try {
      const data = await api.debugCode({ code, language, stdin, programId: activeProgramId });
      setResult(data);
      notify(
        data.hasErrors ? 'info' : 'success',
        data.hasErrors ? `Detected ${data.issues.length || 1} issue(s) with suggested fixes.` : 'Compiler check and static scan completed.'
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Debugging failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleApplyFix = () => {
    if (!result?.correctedCode) return;
    setCode(result.correctedCode);
    onApplyFixToStudio(result.correctedCode, language);
    notify('success', 'Applied corrected code to Code Studio.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">AI Code Debugger</p>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
            Compiler-Verified Bug Detection &amp; Repair
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Verifies your program against the real compiler first, then identifies syntax, logical, runtime, bounds, and loop bugs with before-and-after diffs.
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
            onClick={handleDebug}
            disabled={loading}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bug className="w-4 h-4" />}
            {loading ? 'Compiling & Debugging...' : 'Debug Code'}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-9 space-y-1.5">
            <label htmlFor="dbg-code" className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Source Code
            </label>
            <textarea
              id="dbg-code"
              rows={9}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="w-full p-3.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="lg:col-span-3 space-y-1.5">
            <label htmlFor="dbg-stdin" className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Test Input (stdin)
            </label>
            <textarea
              id="dbg-stdin"
              rows={9}
              value={stdin}
              onChange={(e) => setStdin(e.target.value)}
              placeholder="Optional stdin..."
              className="w-full p-3.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>
      </div>

      {result && (
        <div className="space-y-6">
          {/* Verification banner */}
          <div className="surface-card p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              {result.hasErrors ? (
                <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {result.compilerStatus}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{result.summary}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowFixExplanation((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31] text-slate-800 dark:text-slate-200 hover:border-indigo-400 transition-colors whitespace-nowrap"
              >
                <HelpCircle className="w-3.5 h-3.5 text-indigo-500" />
                {showFixExplanation ? 'Hide Fix Explanation' : 'Explain Fix'}
              </button>
              <button
                type="button"
                onClick={handleApplyFix}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors whitespace-nowrap"
              >
                <Wrench className="w-3.5 h-3.5" />
                Apply Fix to Studio
              </button>
            </div>
          </div>

          {showFixExplanation && (
            <div className="surface-card p-5 space-y-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Why This Fix Works
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{result.fixExplanation}</p>
            </div>
          )}

          {/* Detailed issues list */}
          {result.issues.length > 0 && (
            <div className="surface-card overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Detected Issues ({result.issues.length})
                </h2>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {result.issues.map((issue, i) => (
                  <div key={i} className="p-6 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-rose-600 dark:text-rose-400">{issue.errorType}</span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono text-slate-600 dark:text-slate-300">{issue.location}</span>
                    </div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">{issue.reason}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      <strong className="text-slate-700 dark:text-slate-200">Why it happened:</strong> {issue.whyItHappened}
                    </p>
                    <p className="text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">
                      <strong>Suggested correction:</strong> {issue.suggestedCorrection}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Side-by-side comparison */}
          <div className="space-y-2">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Before &amp; After Comparison
            </h2>
            <CodeDiffView
              original={code}
              modified={result.correctedCode}
              language={language}
              theme={theme}
              originalLabel="Original Code"
              modifiedLabel="Suggested Corrected Code"
            />
          </div>
        </div>
      )}
    </div>
  );
}
