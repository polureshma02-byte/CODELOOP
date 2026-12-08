import { CheckCircle2, Loader2, ShieldCheck, XCircle } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api';
import { LANGUAGES } from '../lib/languages';
import type { EvaluationResult, SupportedLanguage } from '../types';

interface CodeEvaluatorViewProps {
  activeCode: string;
  activeLanguage: SupportedLanguage;
  activeProgramId?: number;
  onSyncFromStudio: () => { code: string; language: SupportedLanguage };
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function CodeEvaluatorView({
  activeCode,
  activeLanguage,
  activeProgramId,
  onSyncFromStudio,
  notify,
}: CodeEvaluatorViewProps) {
  const [code, setCode] = useState(activeCode);
  const [language, setLanguage] = useState<SupportedLanguage>(activeLanguage);
  const [problemStatement, setProblemStatement] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<EvaluationResult | null>(null);

  const handlePull = () => {
    const s = onSyncFromStudio();
    setCode(s.code);
    setLanguage(s.language);
    notify('info', 'Loaded active Code Studio tab.');
  };

  const handleEvaluate = async () => {
    if (!code.trim()) {
      notify('error', 'Provide source code to evaluate.');
      return;
    }
    setLoading(true);
    try {
      const data = await api.evaluateCode({
        code,
        language,
        problemStatement: problemStatement.trim() || undefined,
        programId: activeProgramId,
      });
      setResult(data);
      notify('success', `Evaluation complete: ${data.totalScore}/100 (${data.passedCount}/${data.testResults.length} tests passed).`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Code evaluation failed.');
    } finally {
      setLoading(false);
    }
  };

  const breakdownItems = result
    ? [
        { label: 'Functional Correctness (Real Tests)', ...result.breakdown.functionalCorrectness },
        { label: 'Code Readability', ...result.breakdown.readability },
        { label: 'Code Structure', ...result.breakdown.structure },
        { label: 'Maintainability', ...result.breakdown.maintainability },
        { label: 'Time & Space Efficiency', ...result.breakdown.complexityEfficiency },
        { label: 'Best Coding Practices', ...result.breakdown.bestPractices },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">Code Evaluator</p>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
            Test-Backed 100-Point Engineering Evaluation
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Generates and executes real test cases on the server, then grades correctness, structure, complexity, and best practices transparently.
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
          <div className="flex flex-wrap items-center gap-3 flex-1">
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

            <input
              type="text"
              value={problemStatement}
              onChange={(e) => setProblemStatement(e.target.value)}
              placeholder="Optional problem specification (helps generate targeted test cases)..."
              className="flex-1 min-w-[240px] px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <button
            type="button"
            onClick={handleEvaluate}
            disabled={loading}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            {loading ? 'Running Tests & Grading...' : 'Evaluate Code'}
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
          {/* Top summary metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="surface-card p-5 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Overall Score</p>
              <p className="font-mono tabular-nums text-3xl font-bold text-indigo-600 dark:text-indigo-400">
                {result.totalScore}/100
              </p>
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">{result.verdict}</p>
            </div>
            <div className="surface-card p-5 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Real Test Cases</p>
              <p className="font-mono tabular-nums text-3xl font-bold text-slate-900 dark:text-white">
                {result.passedCount}/{result.testResults.length}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {result.failedCount === 0 ? 'All test cases passed' : `${result.failedCount} failed`}
              </p>
            </div>
            <div className="surface-card p-5 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Time Complexity</p>
              <p className="font-mono text-xl font-bold text-slate-900 dark:text-white pt-1">
                {result.timeComplexity}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Estimated runtime bound</p>
            </div>
            <div className="surface-card p-5 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Space Complexity</p>
              <p className="font-mono text-xl font-bold text-slate-900 dark:text-white pt-1">
                {result.spaceComplexity}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Estimated memory bound</p>
            </div>
          </div>

          {/* Transparent Rubric Breakdown */}
          <div className="surface-card p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Transparent Scoring Breakdown
            </h2>
            <div className="space-y-4">
              {breakdownItems.map((item) => {
                const pct = Math.round((item.score / item.max) * 100);
                return (
                  <div key={item.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{item.label}</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {item.score} / {item.max}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{item.notes}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Executed Test Results Table */}
          <div className="surface-card overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Executed Test Results &amp; Edge Cases
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{result.edgeCaseSummary}</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-6">Test Case</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Expected</th>
                    <th className="py-3 px-4">Actual</th>
                    <th className="py-3 px-4 text-right">Time</th>
                    <th className="py-3 px-6 text-right">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {result.testResults.map((tc) => (
                    <tr key={tc.id}>
                      <td className="py-3 px-6 font-medium text-slate-900 dark:text-slate-100">{tc.name}</td>
                      <td className="py-3 px-4 text-slate-500 dark:text-slate-400">{tc.category}</td>
                      <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300 max-w-[180px] truncate">
                        {tc.expectedOutput || '(empty)'}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300 max-w-[180px] truncate">
                        {tc.actualOutput || tc.stderr || '(empty)'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500">
                        {tc.executionTimeMs}ms
                      </td>
                      <td className="py-3 px-6 text-right">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            tc.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {tc.passed ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                          {tc.passed ? 'Passed' : 'Failed'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Observations & Suggestions */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="surface-card p-5 space-y-2.5">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Performance Observations
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                {result.performanceObservations.map((obs, i) => (
                  <li key={i}>{obs}</li>
                ))}
              </ul>
            </div>
            <div className="surface-card p-5 space-y-2.5">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Code Quality Feedback
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                {result.codeQualityFeedback.map((fb, i) => (
                  <li key={i}>{fb}</li>
                ))}
              </ul>
            </div>
            <div className="surface-card p-5 space-y-2.5">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Improvement Suggestions
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
                {result.improvementSuggestions.map((sug, i) => (
                  <li key={i}>{sug}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
