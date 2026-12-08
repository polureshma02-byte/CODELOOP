import { CheckCircle2, FlaskConical, Loader2, Play, Plus, Trash2, XCircle } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api';
import { LANGUAGES } from '../lib/languages';
import type { SupportedLanguage, TestCaseItem, TestRunResult } from '../types';

interface TestGeneratorViewProps {
  activeCode: string;
  activeLanguage: SupportedLanguage;
  onSyncFromStudio: () => { code: string; language: SupportedLanguage };
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function TestGeneratorView({
  activeCode,
  activeLanguage,
  onSyncFromStudio,
  notify,
}: TestGeneratorViewProps) {
  const [code, setCode] = useState(activeCode);
  const [language, setLanguage] = useState<SupportedLanguage>(activeLanguage);
  const [problemStatement, setProblemStatement] = useState('');
  const [testCases, setTestCases] = useState<TestCaseItem[]>([]);
  const [runResults, setRunResults] = useState<TestRunResult[] | null>(null);
  const [compileError, setCompileError] = useState('');
  const [generating, setGenerating] = useState(false);
  const [running, setRunning] = useState(false);

  // Custom test case form
  const [customName, setCustomName] = useState('');
  const [customInput, setCustomInput] = useState('');
  const [customExpected, setCustomExpected] = useState('');

  const handlePull = () => {
    const s = onSyncFromStudio();
    setCode(s.code);
    setLanguage(s.language);
    notify('info', 'Loaded active Code Studio tab.');
  };

  const handleGenerate = async () => {
    if (!code.trim()) {
      notify('error', 'Paste or pull source code first.');
      return;
    }
    setGenerating(true);
    setRunResults(null);
    setCompileError('');
    try {
      const data = await api.generateTestCases({
        code,
        language,
        problemStatement: problemStatement.trim() || undefined,
      });
      setTestCases(data.testCases);
      notify('success', `Generated ${data.testCases.length} test cases across Basic, Boundary, Edge, and Invalid tiers.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Test case generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleRunAll = async () => {
    if (testCases.length === 0) {
      notify('error', 'Generate or add at least one test case first.');
      return;
    }
    setRunning(true);
    setCompileError('');
    try {
      const data = await api.runTests({ language, code, testCases });
      setRunResults(data.results);
      if (!data.compiled) {
        setCompileError(data.compileError);
        notify('error', 'Compilation failed before tests could run.');
      } else {
        notify(
          data.failedCount === 0 ? 'success' : 'info',
          `Executed ${data.results.length} test cases: ${data.passedCount} passed, ${data.failedCount} failed.`
        );
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to run test suite.');
    } finally {
      setRunning(false);
    }
  };

  const handleAddCustom = () => {
    if (!customName.trim()) {
      notify('error', 'Enter a name for your custom test case.');
      return;
    }
    setTestCases((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        name: customName.trim(),
        category: 'Custom',
        input: customInput,
        expectedOutput: customExpected,
        explanation: 'User-defined custom test case',
      },
    ]);
    setCustomName('');
    setCustomInput('');
    setCustomExpected('');
    notify('success', 'Custom test case added.');
  };

  const handleRemove = (id: string) => {
    setTestCases((prev) => prev.filter((t) => t.id !== id));
    setRunResults((prev) => (prev ? prev.filter((t) => t.id !== id) : null));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">AI Test Case Generator</p>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
            Generate &amp; Execute Comprehensive Test Suites
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Create Basic, Normal, Boundary, Edge, Invalid, and Custom test cases, then run every case against the real compiler.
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
              placeholder="Optional problem description..."
              className="flex-1 min-w-[220px] px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31] text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-indigo-400 transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FlaskConical className="w-3.5 h-3.5 text-indigo-500" />}
              {generating ? 'Generating...' : 'Generate Test Cases'}
            </button>

            <button
              type="button"
              onClick={handleRunAll}
              disabled={running || testCases.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              Run All ({testCases.length})
            </button>
          </div>
        </div>

        <textarea
          rows={7}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="w-full p-3.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      {compileError && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 font-mono text-xs text-rose-700 dark:text-rose-300 whitespace-pre-wrap">
          {compileError}
        </div>
      )}

      {/* Add Custom Test Case */}
      <div className="surface-card p-5 space-y-3">
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
          Add Custom Test Case
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            placeholder="Case name (e.g. Zero input)"
            className="md:col-span-3 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
          />
          <input
            type="text"
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            placeholder="stdin (use \n for newlines if needed)"
            className="md:col-span-4 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100"
          />
          <input
            type="text"
            value={customExpected}
            onChange={(e) => setCustomExpected(e.target.value)}
            placeholder="Expected stdout"
            className="md:col-span-3 px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 font-mono text-xs text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={handleAddCustom}
            className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Case
          </button>
        </div>
      </div>

      {/* Test Cases List */}
      <div className="surface-card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Test Suite ({testCases.length})
          </h2>
          {runResults && (
            <span className="font-mono tabular-nums text-xs font-semibold text-slate-700 dark:text-slate-300">
              {runResults.filter((r) => r.passed).length} / {runResults.length} Passed
            </span>
          )}
        </div>

        {testCases.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
            Click &ldquo;Generate Test Cases&rdquo; or add a custom case above to build your test suite.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {testCases.map((tc) => {
              const res = runResults?.find((r) => r.id === tc.id);
              return (
                <div key={tc.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">{tc.name}</span>
                      <span className="text-slate-400">·</span>
                      <span className="text-indigo-600 dark:text-indigo-400 font-medium">{tc.category}</span>
                      {res && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              res.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {res.passed ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                            {res.passed ? 'Passed' : 'Failed'} ({res.executionTimeMs}ms)
                          </span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemove(tc.id)}
                      aria-label={`Remove ${tc.name}`}
                      className="text-slate-400 hover:text-rose-500 transition-colors p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div>
                      <p className="text-[11px] text-slate-500 mb-1">Input (stdin)</p>
                      <pre className="p-2.5 rounded-md bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-800 font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                        {tc.input || '(empty)'}
                      </pre>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500 mb-1">Expected Output</p>
                      <pre className="p-2.5 rounded-md bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-800 font-mono text-emerald-700 dark:text-emerald-300 whitespace-pre-wrap">
                        {tc.expectedOutput || '(empty)'}
                      </pre>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500 mb-1">Actual Output</p>
                      <pre
                        className={`p-2.5 rounded-md bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-800 font-mono whitespace-pre-wrap ${
                          res
                            ? res.passed
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {res ? res.actualOutput || res.stderr || '(empty)' : 'Not executed yet'}
                      </pre>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
