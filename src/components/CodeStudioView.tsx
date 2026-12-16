import Editor from '@monaco-editor/react';
import {
  BookOpen,
  Bug,
  Check,
  Copy,
  Download,
  Eraser,
  Gauge,
  Hammer,
  Loader2,
  Play,
  Plus,
  Save,
  ShieldCheck,
  Terminal,
  X,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api';
import { copyToClipboard } from '../lib/clipboard';
import { downloadTextFile, getLanguageMeta, LANGUAGES } from '../lib/languages';
import type { EditorTab, ExecutionResult, NavSection, SupportedLanguage, UserProfile } from '../types';

interface CodeStudioViewProps {
  tabs: EditorTab[];
  activeTabId: string;
  onSelectTab: (id: string) => void;
  onAddTab: () => void;
  onCloseTab: (id: string) => void;
  onUpdateTab: (id: string, patch: Partial<EditorTab>) => void;
  user: UserProfile;
  theme: 'light' | 'dark';
  onNavigate: (section: NavSection) => void;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function CodeStudioView({
  tabs,
  activeTabId,
  onSelectTab,
  onAddTab,
  onCloseTab,
  onUpdateTab,
  user,
  theme,
  onNavigate,
  notify,
}: CodeStudioViewProps) {
  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const langMeta = getLanguageMeta(activeTab.language);

  const [running, setRunning] = useState(false);
  const [compiling, setCompiling] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<ExecutionResult | null>(null);

  const handleLanguageChange = (newLang: SupportedLanguage) => {
    const meta = getLanguageMeta(newLang);
    const shouldLoadTemplate =
      !activeTab.code.trim() ||
      LANGUAGES.some((l) => l.starterCode.trim() === activeTab.code.trim());
    onUpdateTab(activeTab.id, {
      language: newLang,
      code: shouldLoadTemplate ? meta.starterCode : activeTab.code,
      stdin: shouldLoadTemplate ? meta.starterStdin : activeTab.stdin,
      dirty: true,
    });
  };

  const handleRun = async (compileOnly: boolean) => {
    if (!activeTab.code.trim()) {
      notify('error', 'Write or paste some source code first.');
      return;
    }
    if (compileOnly) setCompiling(true);
    else setRunning(true);

    try {
      const execRes = await api.runCode({
        language: activeTab.language,
        code: activeTab.code,
        stdin: activeTab.stdin,
        compileOnly,
        programId: activeTab.programId,
      });
      setResult(execRes);
      if (execRes.stage === 'unavailable') {
        notify('info', 'Runtime unavailable in this preview container — see terminal output for details.');
      } else if (execRes.success) {
        notify('success', compileOnly ? 'Compilation passed with zero errors.' : `Executed in ${execRes.executionTimeMs}ms.`);
      } else {
        notify('error', execRes.timedOut ? 'Execution timed out.' : `${execRes.stage === 'compile' ? 'Compilation' : 'Runtime'} error detected.`);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Execution failed.');
    } finally {
      setRunning(false);
      setCompiling(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const status = result
        ? result.success
          ? 'passed'
          : 'failed'
        : 'untested';
      const output = result ? result.stdout || result.stderr : '';

      if (activeTab.programId) {
        const res = await api.updateProgram(activeTab.programId, {
          title: activeTab.title,
          language: activeTab.language,
          code: activeTab.code,
          stdin: activeTab.stdin,
          lastCompileStatus: status,
          lastOutput: output,
          note: 'Saved from Code Studio',
        });
        onUpdateTab(activeTab.id, { programId: res.program.id, dirty: false });
        notify('success', `Saved new version of "${res.program.title}".`);
      } else {
        const res = await api.createProgram({
          title: activeTab.title || 'Untitled Program',
          language: activeTab.language,
          code: activeTab.code,
          stdin: activeTab.stdin,
          lastCompileStatus: status,
          lastOutput: output,
          note: 'Created in Code Studio',
        });
        onUpdateTab(activeTab.id, { programId: res.program.id, dirty: false });
        notify('success', `Saved "${res.program.title}" to Code History.`);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save program.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    const ok = await copyToClipboard(activeTab.code);
    if (ok) {
      setCopied(true);
      notify('success', 'Source code copied to clipboard.');
      setTimeout(() => setCopied(false), 1600);
    } else {
      notify('info', 'Select the code and press Ctrl+C / Cmd+C to copy.');
    }
  };

  const handleDownload = () => {
    const safeName = (activeTab.title || 'main').toLowerCase().replace(/[^a-z0-9-_]+/g, '_');
    downloadTextFile(`${safeName}.${langMeta.extension}`, activeTab.code);
    notify('info', `Downloaded ${safeName}.${langMeta.extension}`);
  };

  return (
    <div className="space-y-4">
      {/* Studio toolbar */}
      <div className="surface-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <input
            type="text"
            value={activeTab.title}
            onChange={(e) => onUpdateTab(activeTab.id, { title: e.target.value, dirty: true })}
            aria-label="Program title"
            placeholder="Program title..."
            className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 w-56 sm:w-64"
          />

          <select
            aria-label="Select programming language"
            value={activeTab.language}
            onChange={(e) => handleLanguageChange(e.target.value as SupportedLanguage)}
            className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>

          <span className="hidden xl:inline text-xs text-slate-500 dark:text-slate-400">
            {langMeta.runtimeLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleRun(true)}
            disabled={compiling || running}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31] text-slate-800 dark:text-slate-100 hover:border-indigo-400 transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {compiling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Hammer className="w-3.5 h-3.5" />}
            Compile
          </button>

          <button
            type="button"
            onClick={() => handleRun(false)}
            disabled={running || compiling}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            Run Code
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31] text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save{activeTab.dirty ? ' *' : ''}
          </button>

          <button
            type="button"
            onClick={handleCopy}
            title="Copy source code"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            title="Download source file"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Multi-tab strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {tabs.map((tab) => {
          const active = tab.id === activeTab.id;
          return (
            <div
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              className={`group flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer border transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-white dark:bg-[#131C31] border-indigo-400 dark:border-indigo-500/70 text-slate-900 dark:text-white'
                  : 'bg-slate-100/80 dark:bg-[#0A101E] border-slate-200/70 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <span className="font-mono text-[11px] uppercase text-indigo-600 dark:text-indigo-400">
                {getLanguageMeta(tab.language).extension}
              </span>
              <span className="max-w-[140px] truncate">{tab.title}</span>
              {tab.dirty && <span className="text-indigo-500">*</span>}
              {tabs.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  aria-label={`Close ${tab.title}`}
                  className="text-slate-400 hover:text-rose-500 transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}
        <button
          type="button"
          onClick={onAddTab}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-[#131C31] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          New Tab
        </button>
      </div>

      {/* Main split: Editor + Stdin/Terminal */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-8 surface-card overflow-hidden flex flex-col">
          <div className="h-[460px] lg:h-[520px] w-full">
            <Editor
              height="100%"
              language={langMeta.monacoId}
              value={activeTab.code}
              onChange={(val) => onUpdateTab(activeTab.id, { code: val ?? '', dirty: true })}
              theme={theme === 'dark' ? 'vs-dark' : 'light'}
              options={{
                fontSize: user.fontSize,
                tabSize: user.tabSize,
                wordWrap: user.wordWrap ? 'on' : 'off',
                minimap: { enabled: user.minimap },
                fontFamily: "'JetBrains Mono', monospace",
                automaticLayout: true,
                scrollBeyondLastLine: false,
                smoothScrolling: true,
                padding: { top: 14, bottom: 14 },
              }}
            />
          </div>

          {/* One-click AI workflow handoff strip */}
          <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#0A101E] flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400 font-medium mr-1">Analyze active code:</span>
            <button
              type="button"
              onClick={() => onNavigate('explainer')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5 text-indigo-500" />
              Explain
            </button>
            <button
              type="button"
              onClick={() => onNavigate('debugger')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors whitespace-nowrap"
            >
              <Bug className="w-3.5 h-3.5 text-indigo-500" />
              Debug
            </button>
            <button
              type="button"
              onClick={() => onNavigate('evaluator')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-indigo-500" />
              Evaluate
            </button>
            <button
              type="button"
              onClick={() => onNavigate('optimizer')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors whitespace-nowrap"
            >
              <Zap className="w-3.5 h-3.5 text-indigo-500" />
              Optimize
            </button>
            <button
              type="button"
              onClick={() => onNavigate('complexity')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-[#131C31] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors whitespace-nowrap"
            >
              <Gauge className="w-3.5 h-3.5 text-indigo-500" />
              Complexity
            </button>
          </div>
        </div>

        {/* Right column: Stdin + Terminal output */}
        <div className="xl:col-span-4 flex flex-col gap-4">
          <div className="surface-card p-4 space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="studio-stdin" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Standard Input (stdin)
              </label>
              {activeTab.stdin && (
                <button
                  type="button"
                  onClick={() => onUpdateTab(activeTab.id, { stdin: '' })}
                  className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  Clear
                </button>
              )}
            </div>
            <textarea
              id="studio-stdin"
              rows={4}
              value={activeTab.stdin}
              onChange={(e) => onUpdateTab(activeTab.id, { stdin: e.target.value })}
              placeholder="Enter program input lines here..."
              className="w-full p-2.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
            />
          </div>

          <div className="surface-card flex-1 flex flex-col overflow-hidden min-h-[300px]">
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Terminal className="w-3.5 h-3.5 text-indigo-500" />
                <span>Execution Output</span>
              </div>
              <button
                type="button"
                onClick={() => setResult(null)}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
              >
                <Eraser className="w-3.5 h-3.5" />
                Clear
              </button>
            </div>

            {result && (
              <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/80 dark:bg-[#0A101E] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                <span
                  className={
                    result.success
                      ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                      : 'text-rose-600 dark:text-rose-400 font-semibold'
                  }
                >
                  {result.success ? 'Success' : result.timedOut ? 'Timed Out' : 'Failed'}
                </span>
                <span>·</span>
                <span>Exit {result.exitCode ?? '—'}</span>
                <span>·</span>
                <span>Compile {result.compileTimeMs}ms</span>
                <span>·</span>
                <span>Run {result.executionTimeMs}ms</span>
              </div>
            )}

            <div className="flex-1 p-4 overflow-auto font-mono text-xs leading-relaxed space-y-3 bg-slate-950 text-slate-100">
              {running || compiling ? (
                <div className="flex items-center gap-2 text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                  <span>{compiling ? 'Compiling in isolated sandbox...' : 'Compiling and executing in sandbox...'}</span>
                </div>
              ) : !result ? (
                <p className="text-slate-500">
                  Click &ldquo;Run Code&rdquo; or &ldquo;Compile&rdquo; to execute your program on the real backend runtime.
                </p>
              ) : (
                <>
                  {result.stdout && (
                    <div>
                      <p className="text-[11px] text-slate-400 mb-1">stdout</p>
                      <pre className="whitespace-pre-wrap break-words text-emerald-300">{result.stdout}</pre>
                    </div>
                  )}

                  {result.stderr && (
                    <div>
                      <p className="text-[11px] text-rose-400 mb-1">stderr / compiler messages</p>
                      <pre className="whitespace-pre-wrap break-words text-rose-300">{result.stderr}</pre>
                    </div>
                  )}

                  {!result.stdout && !result.stderr && (
                    <p className="text-slate-400">Program exited with no output.</p>
                  )}

                  {result.diagnostics.length > 0 && (
                    <div className="pt-2 border-t border-slate-800 space-y-1.5">
                      <p className="text-[11px] text-amber-300">Parsed Line Diagnostics</p>
                      {result.diagnostics.map((d, idx) => (
                        <div key={idx} className="text-slate-300">
                          <span className={d.severity === 'error' ? 'text-rose-400' : 'text-amber-400'}>
                            [{d.severity.toUpperCase()}]
                          </span>{' '}
                          {d.line !== null ? `Line ${d.line}${d.column ? `:${d.column}` : ''} — ` : ''}
                          {d.message}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
