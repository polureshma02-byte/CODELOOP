import Editor, { type OnMount } from '@monaco-editor/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  Bug,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  Eraser,
  FlaskConical,
  Gauge,
  Hammer,
  HelpCircle,
  Info,
  Loader2,
  Play,
  Plus,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wrench,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { copyToClipboard } from '../lib/clipboard';
import { detectLanguageMismatch, LANGUAGE_DISPLAY_NAMES } from '../lib/languageDetect';
import { downloadTextFile, getLanguageMeta, LANGUAGES } from '../lib/languages';
import type {
  ChatMessage,
  ComplexityResult,
  DebugResult,
  DifficultyLevel,
  EditorTab,
  EvaluationResult,
  ExecutionResult,
  ExplanationResult,
  OptimizationResult,
  SupportedLanguage,
  TestCaseItem,
  TestRunResult,
  UserProfile,
} from '../types';
import { CodeDiffView } from './CodeDiffView';
import { MarkdownView } from './MarkdownView';

interface UnifiedWorkspaceViewProps {
  tabs: EditorTab[];
  activeTabId: string;
  onSelectTab: (id: string) => void;
  onAddTab: () => void;
  onCloseTab: (id: string) => void;
  onUpdateTab: (id: string, patch: Partial<EditorTab>) => void;
  user: UserProfile;
  theme: 'light' | 'dark';
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

type RightTab = 'output' | 'debug' | 'ai' | 'chat';
type AiSubTab = 'explain' | 'evaluate' | 'tests' | 'optimize' | 'complexity' | 'generate' | 'chat';
type PanelMode = 'editor-full' | 'split' | 'right-full';

const AI_MODES: { id: AiSubTab; label: string; icon: typeof Sparkles }[] = [
  { id: 'explain', label: 'Explain', icon: BookOpen },
  { id: 'evaluate', label: 'Evaluate', icon: ShieldCheck },
  { id: 'tests', label: 'Tests', icon: FlaskConical },
  { id: 'optimize', label: 'Optimize', icon: Zap },
  { id: 'complexity', label: 'Big-O', icon: Gauge },
  { id: 'generate', label: 'Generate', icon: Sparkles },
  { id: 'chat', label: 'Chat', icon: Bot },
];

export function UnifiedWorkspaceView({
  tabs,
  activeTabId,
  onSelectTab,
  onAddTab,
  onCloseTab,
  onUpdateTab,
  user,
  theme,
  notify,
}: UnifiedWorkspaceViewProps) {
  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const langMeta = getLanguageMeta(activeTab.language);
  const languageMismatch = useMemo(
    () => detectLanguageMismatch(activeTab.language, activeTab.code),
    [activeTab.language, activeTab.code]
  );

  const [rightTab, setRightTab] = useState<RightTab>('output');
  const [aiTab, setAiTab] = useState<AiSubTab>('explain');
  const [panelMode, setPanelMode] = useState<PanelMode>('split');
  const [showStdin, setShowStdin] = useState(true);
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const stdinRef = useRef<HTMLTextAreaElement | null>(null);
  const rightSectionRef = useRef<HTMLElement | null>(null);
  const handleRunRef = useRef<(compileOnly?: boolean) => void>(() => {});
  const isExecutingRef = useRef(false);

  // Run / Compile / Save state
  const [running, setRunning] = useState(false);
  const [compiling, setCompiling] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [execResult, setExecResult] = useState<ExecutionResult | null>(null);

  // Debug state
  const [debugLoading, setDebugLoading] = useState(false);
  const [debugResult, setDebugResult] = useState<DebugResult | null>(null);
  const [showFixExplanation, setShowFixExplanation] = useState(false);

  // Explain state
  const [explainLoading, setExplainLoading] = useState(false);
  const [beginnerMode, setBeginnerMode] = useState(true);
  const [focusMode, setFocusMode] = useState<'full' | 'line-by-line' | 'functions' | 'algorithms'>('full');
  const [explainResult, setExplainResult] = useState<ExplanationResult | null>(null);

  // Evaluate state
  const [evalLoading, setEvalLoading] = useState(false);
  const [evalPrompt, setEvalPrompt] = useState('');
  const [evalResult, setEvalResult] = useState<EvaluationResult | null>(null);

  // Test cases state
  const [testsGenLoading, setTestsGenLoading] = useState(false);
  const [testsRunLoading, setTestsRunLoading] = useState(false);
  const [testCases, setTestCases] = useState<TestCaseItem[]>([]);
  const [testRunResults, setTestRunResults] = useState<TestRunResult[] | null>(null);
  const [customTestName, setCustomTestName] = useState('');
  const [customTestInput, setCustomTestInput] = useState('');
  const [customTestExpected, setCustomTestExpected] = useState('');

  // Optimize state
  const [optLoading, setOptLoading] = useState(false);
  const [optResult, setOptResult] = useState<OptimizationResult | null>(null);

  // Complexity state
  const [compLoading, setCompLoading] = useState(false);
  const [compResult, setCompResult] = useState<ComplexityResult | null>(null);

  // Generate state
  const [genPrompt, setGenPrompt] = useState('');
  const [genDifficulty, setGenDifficulty] = useState<DifficultyLevel>('Intermediate');
  const [genLoading, setGenLoading] = useState(false);
  const [genNotes, setGenNotes] = useState('');

  // Chat state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [chatLoaded, setChatLoaded] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if ((rightTab === 'chat' || (rightTab === 'ai' && aiTab === 'chat')) && !chatLoaded) {
      api
        .getChatHistory()
        .then((res) => {
          setChatMessages(res.messages);
          setChatLoaded(true);
        })
        .catch(() => {});
    }
  }, [rightTab, aiTab, chatLoaded]);

  const handleOpenRightTab = (next: RightTab) => {
    setRightTab(next);
    if (next === 'chat') {
      setPanelMode('right-full');
    } else if (panelMode === 'editor-full') {
      setPanelMode('split');
    }
  };

  const handleStepLeft = () => {
    setPanelMode((m) => (m === 'right-full' ? 'split' : 'editor-full'));
  };

  const handleStepRight = () => {
    setPanelMode((m) => (m === 'editor-full' ? 'split' : 'right-full'));
  };

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, chatSending]);

  const handleEditorMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monaco.editor.defineTheme('codeloop-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [],
      colors: {
        'editor.background': '#08090C',
        'editorGutter.background': '#08090C',
        'editorLineNumber.foreground': '#525866',
        'editorLineNumber.activeForeground': '#E2E8F0',
        'editor.lineHighlightBackground': '#11131A',
      },
    });
    monaco.editor.defineTheme('codeloop-light', {
      base: 'vs',
      inherit: true,
      rules: [],
      colors: {
        'editor.background': '#FFFFFF',
        'editorGutter.background': '#FFFFFF',
        'editorLineNumber.foreground': '#94A3B8',
        'editorLineNumber.activeForeground': '#1E293B',
        'editor.lineHighlightBackground': '#F8FAFC',
      },
    });
    monaco.editor.setTheme(theme === 'dark' ? 'codeloop-dark' : 'codeloop-light');
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      handleRunRef.current(false);
    });
  };

  const handleLanguageChange = (newLang: SupportedLanguage) => {
    const meta = getLanguageMeta(newLang);
    const currentCode = editorRef.current?.getValue() ?? activeTab.code;
    const matchesExistingStarter =
      currentCode.trim().length > 0 &&
      LANGUAGES.some((l) => l.starterCode.trim() === currentCode.trim());
    onUpdateTab(activeTab.id, {
      language: newLang,
      code: matchesExistingStarter ? meta.starterCode : currentCode,
      stdin: matchesExistingStarter ? meta.starterStdin : activeTab.stdin,
      dirty: true,
    });
  };

  const handleRun = async (compileOnly = false, overrideLanguage?: SupportedLanguage) => {
    if (isExecutingRef.current) return;
    const currentCode = editorRef.current?.getValue() ?? activeTab.code;
    const currentStdin = stdinRef.current?.value ?? activeTab.stdin;
    if (!currentCode.trim()) {
      notify('error', 'Write or paste code before running.');
      return;
    }
    if (currentCode !== activeTab.code || currentStdin !== activeTab.stdin) {
      onUpdateTab(activeTab.id, {
        code: currentCode,
        stdin: currentStdin,
        dirty: currentCode !== activeTab.code ? true : activeTab.dirty,
      });
    }
    const targetLang = overrideLanguage ?? activeTab.language;
    isExecutingRef.current = true;
    setRightTab('output');
    if (panelMode === 'editor-full') {
      setPanelMode('split');
    }
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      window.setTimeout(() => {
        rightSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 50);
    }
    setExecResult(null);
    if (compileOnly) setCompiling(true);
    else setRunning(true);

    try {
      const res = await api.runCode({
        language: targetLang,
        code: currentCode,
        stdin: currentStdin,
        compileOnly,
        programId: activeTab.programId,
      });
      setExecResult(res);
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        window.setTimeout(() => {
          rightSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 50);
      }
      if (res.stage === 'mismatch') {
        notify('error', res.diagnostics[0]?.message || 'Selected language does not match your code.');
      } else if (res.stage === 'unavailable') {
        notify('info', 'Runtime unavailable in this preview container — see output details.');
      } else if (res.success) {
        notify('success', compileOnly ? 'Compilation succeeded.' : `Executed in ${res.executionTimeMs}ms.`);
      } else {
        notify(
          'error',
          res.timedOut
            ? 'Execution timed out.'
            : res.stage === 'compile'
              ? 'Compilation error detected.'
              : 'Runtime error detected.'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Execution failed.';
      setExecResult({
        success: false,
        stage: 'runtime',
        stdout: '',
        stderr: msg,
        exitCode: 1,
        timedOut: false,
        executionTimeMs: 0,
        compileTimeMs: 0,
        memoryKb: null,
        diagnostics: [],
        runtimeVersion: langMeta.runtimeLabel,
      });
      notify('error', msg);
    } finally {
      isExecutingRef.current = false;
      setRunning(false);
      setCompiling(false);
    }
  };

  handleRunRef.current = (compileOnly = false) => {
    void handleRun(compileOnly);
  };

  const handleSwitchToDetectedLanguage = (targetLang: SupportedLanguage, shouldRun = false) => {
    onUpdateTab(activeTab.id, {
      language: targetLang,
      dirty: true,
    });
    setExecResult(null);
    notify('info', `Switched language to ${LANGUAGE_DISPLAY_NAMES[targetLang]}.`);
    if (shouldRun) {
      void handleRun(false, targetLang);
    }
  };

  const getLiveCode = () => editorRef.current?.getValue() ?? activeTab.code;
  const getLiveStdin = () => stdinRef.current?.value ?? activeTab.stdin;

  const handleSave = async () => {
    const liveCode = getLiveCode();
    const liveStdin = getLiveStdin();
    setSaving(true);
    try {
      const status = execResult ? (execResult.success ? 'passed' : 'failed') : 'untested';
      const output = execResult ? execResult.stdout || execResult.stderr : '';
      if (activeTab.programId) {
        const res = await api.updateProgram(activeTab.programId, {
          title: activeTab.title,
          language: activeTab.language,
          code: liveCode,
          stdin: liveStdin,
          lastCompileStatus: status,
          lastOutput: output,
          note: 'Saved from Workspace',
        });
        onUpdateTab(activeTab.id, { programId: res.program.id, code: liveCode, stdin: liveStdin, dirty: false });
        notify('success', `Saved new version of "${res.program.title}".`);
      } else {
        const res = await api.createProgram({
          title: activeTab.title || 'Untitled Program',
          language: activeTab.language,
          code: liveCode,
          stdin: liveStdin,
          lastCompileStatus: status,
          lastOutput: output,
          note: 'Created in Workspace',
        });
        onUpdateTab(activeTab.id, { programId: res.program.id, code: liveCode, stdin: liveStdin, dirty: false });
        notify('success', `Saved "${res.program.title}" to Code History.`);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save program.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    const ok = await copyToClipboard(getLiveCode());
    if (ok) {
      setCopied(true);
      notify('success', 'Code copied to clipboard.');
      setTimeout(() => setCopied(false), 1500);
    } else {
      notify('info', 'Select the code and press Ctrl+C / Cmd+C to copy.');
    }
  };

  const handleDownload = () => {
    const safe = (activeTab.title || 'main').toLowerCase().replace(/[^a-z0-9-_]+/g, '_');
    downloadTextFile(`${safe}.${langMeta.extension}`, getLiveCode());
  };

  const handleDebug = async () => {
    const liveCode = getLiveCode();
    const liveStdin = getLiveStdin();
    if (!liveCode.trim()) return notify('error', 'Add some code to debug.');
    setDebugLoading(true);
    setShowFixExplanation(false);
    try {
      const data = await api.debugCode({
        code: liveCode,
        language: activeTab.language,
        stdin: liveStdin,
        programId: activeTab.programId,
      });
      setDebugResult(data);
      notify(data.hasErrors ? 'info' : 'success', data.hasErrors ? `Found ${data.issues.length || 1} issue(s).` : 'Compiler & static check complete.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Debug request failed.');
    } finally {
      setDebugLoading(false);
    }
  };

  const handleExplain = async () => {
    const liveCode = getLiveCode();
    if (!liveCode.trim()) return notify('error', 'Add code to explain.');
    setExplainLoading(true);
    try {
      const data = await api.explainCode({
        code: liveCode,
        language: activeTab.language,
        beginnerFriendly: beginnerMode,
        focusMode,
      });
      setExplainResult(data);
      notify('success', 'Explanation generated.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Explain failed.');
    } finally {
      setExplainLoading(false);
    }
  };

  const handleEvaluate = async () => {
    const liveCode = getLiveCode();
    if (!liveCode.trim()) return notify('error', 'Add code to evaluate.');
    setEvalLoading(true);
    try {
      const data = await api.evaluateCode({
        code: liveCode,
        language: activeTab.language,
        problemStatement: evalPrompt.trim() || undefined,
        programId: activeTab.programId,
      });
      setEvalResult(data);
      notify('success', `Scored ${data.totalScore}/100 (${data.passedCount}/${data.testResults.length} tests passed).`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Evaluation failed.');
    } finally {
      setEvalLoading(false);
    }
  };

  const handleGenerateTests = async () => {
    const liveCode = getLiveCode();
    if (!liveCode.trim()) return notify('error', 'Add code first.');
    setTestsGenLoading(true);
    setTestRunResults(null);
    try {
      const data = await api.generateTestCases({ code: liveCode, language: activeTab.language });
      setTestCases(data.testCases);
      notify('success', `Generated ${data.testCases.length} test cases.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to generate tests.');
    } finally {
      setTestsGenLoading(false);
    }
  };

  const handleRunTests = async () => {
    const liveCode = getLiveCode();
    if (testCases.length === 0) return notify('error', 'Generate or add a test case first.');
    setTestsRunLoading(true);
    try {
      const data = await api.runTests({ language: activeTab.language, code: liveCode, testCases });
      setTestRunResults(data.results);
      notify(data.failedCount === 0 ? 'success' : 'info', `${data.passedCount}/${data.results.length} tests passed.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Test execution failed.');
    } finally {
      setTestsRunLoading(false);
    }
  };

  const handleOptimize = async () => {
    const liveCode = getLiveCode();
    if (!liveCode.trim()) return notify('error', 'Add code to optimize.');
    setOptLoading(true);
    try {
      const data = await api.optimizeCode({ code: liveCode, language: activeTab.language });
      setOptResult(data);
      notify('success', 'Optimization ready.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Optimization failed.');
    } finally {
      setOptLoading(false);
    }
  };

  const handleComplexity = async () => {
    const liveCode = getLiveCode();
    if (!liveCode.trim()) return notify('error', 'Add code to analyze.');
    setCompLoading(true);
    try {
      const data = await api.analyzeComplexity({ code: liveCode, language: activeTab.language });
      setCompResult(data);
      notify('success', 'Complexity analysis complete.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Complexity analysis failed.');
    } finally {
      setCompLoading(false);
    }
  };

  const handleGenerateCode = async (e: FormEvent) => {
    e.preventDefault();
    if (genPrompt.trim().length < 4) return notify('error', 'Describe what you want to generate.');
    setGenLoading(true);
    try {
      const data = await api.generateCode({
        prompt: genPrompt.trim(),
        language: activeTab.language,
        difficulty: genDifficulty,
      });
      onUpdateTab(activeTab.id, {
        title: data.title,
        code: data.code,
        stdin: data.sampleInput,
        dirty: true,
      });
      setGenNotes(data.notes);
      notify('success', `Generated "${data.title}" directly into the editor.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Code generation failed.');
    } finally {
      setGenLoading(false);
    }
  };

  const handleSendChat = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || chatSending) return;
    setChatInput('');
    setChatSending(true);
    const optimistic: ChatMessage = {
      id: -Date.now(),
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, optimistic]);
    try {
      const res = await api.sendChatMessage({
        message: trimmed,
        contextCode: getLiveCode(),
        contextLanguage: activeTab.language,
      });
      setChatMessages((prev) => [
        ...prev.filter((m) => m.id !== optimistic.id),
        res.userMessage,
        res.assistantMessage,
      ]);
    } catch (err) {
      setChatMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      notify('error', err instanceof Error ? err.message : 'Chat failed.');
    } finally {
      setChatSending(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:h-[calc(100vh-5.75rem)] min-h-[620px]">
      {/* LEFT PANE: CLEAN CODE EDITOR (kept mounted via CSS hidden when full-screen right pane is active) */}
      <section
        className={`${
          panelMode === 'right-full'
            ? 'hidden'
            : panelMode === 'editor-full'
              ? 'lg:col-span-12'
              : 'lg:col-span-6'
        } flex flex-col rounded-2xl overflow-hidden bg-white dark:bg-[#08090C] border border-blue-200/90 dark:border-zinc-800 shadow-[0_2px_14px_rgba(37,99,235,0.06)] dark:shadow-none min-h-[540px]`}
      >
        {/* Editor Header Row */}
        <div className="px-4 py-3 border-b border-slate-200/80 dark:border-zinc-800/90 flex flex-wrap items-center justify-between gap-2.5 bg-white dark:bg-[#0D0E12]">
          <div className="flex items-center gap-2.5">
            <span className="font-display font-bold text-sm text-slate-900 dark:text-white">Code</span>
            <select
              aria-label="Select programming language"
              value={activeTab.language}
              onChange={(e) => handleLanguageChange(e.target.value as SupportedLanguage)}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#14161D] border border-blue-200 dark:border-zinc-700 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {LANGUAGES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={activeTab.title}
              onChange={(e) => onUpdateTab(activeTab.id, { title: e.target.value, dirty: true })}
              aria-label="Program filename"
              className="hidden sm:block w-36 xl:w-44 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-[#14161D] border border-transparent hover:border-slate-200 dark:hover:border-zinc-700 focus:border-blue-400 text-xs text-slate-700 dark:text-slate-300 focus:outline-none truncate"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              title="Save program"
              className="p-2 rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={handleCopy}
              title="Copy code"
              className="p-2 rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              title="Download source file"
              className="p-2 rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleRun(true)}
              disabled={compiling || running}
              title="Compile / syntax check only"
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {compiling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Hammer className="w-3.5 h-3.5" />}
              Check
            </button>
            <button
              type="button"
              onClick={() => handleRun(false)}
              disabled={running || compiling}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 text-xs font-bold shadow-sm transition-colors whitespace-nowrap disabled:opacity-60"
            >
              {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
              Run
            </button>
            {panelMode === 'editor-full' && (
              <button
                type="button"
                onClick={handleStepRight}
                title="Show Output / Chat panel"
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
              >
                <span>Panels</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Compact Multi-Tab Bar */}
        <div className="px-3 py-1.5 border-b border-slate-100 dark:border-zinc-900 bg-slate-50/60 dark:bg-[#0A0B0E] flex items-center gap-1.5 overflow-x-auto">
          {tabs.map((tab) => {
            const isActive = tab.id === activeTab.id;
            return (
              <div
                key={tab.id}
                onClick={() => onSelectTab(tab.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white border border-slate-200 dark:border-zinc-700'
                    : 'text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200'
                }`}
              >
                <span className="font-mono uppercase text-[10px] text-blue-600 dark:text-zinc-300">
                  {getLanguageMeta(tab.language).extension}
                </span>
                <span className="max-w-[110px] truncate">{tab.title}</span>
                {tab.dirty && <span className="text-blue-500">*</span>}
                {tabs.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(tab.id);
                    }}
                    aria-label={`Close ${tab.title}`}
                    className="text-slate-400 hover:text-rose-500"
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
            title="New tab"
            className="p-1 rounded-md text-slate-500 hover:text-blue-600 dark:text-zinc-400 dark:hover:text-white transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Live Language Mismatch Warning Bar */}
        {languageMismatch && (
          <div className="px-4 py-2 border-b border-amber-200 dark:border-amber-900/60 bg-amber-50/90 dark:bg-amber-950/35 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200 font-medium">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>{languageMismatch.message}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleSwitchToDetectedLanguage(languageMismatch.detected, false)}
                className="px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-zinc-900 text-[11px] font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors whitespace-nowrap"
              >
                Switch to {languageMismatch.detectedLabel}
              </button>
              <button
                type="button"
                onClick={() => handleSwitchToDetectedLanguage(languageMismatch.detected, true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold transition-colors whitespace-nowrap"
              >
                <Play className="w-3 h-3 fill-current" />
                Switch &amp; Run
              </button>
            </div>
          </div>
        )}

        {/* Monaco Editor */}
        <div className="flex-1 min-h-[220px]">
          <Editor
            height="100%"
            language={langMeta.monacoId}
            value={activeTab.code}
            onChange={(val) => onUpdateTab(activeTab.id, { code: val ?? '', dirty: true })}
            onMount={handleEditorMount}
            theme={theme === 'dark' ? 'codeloop-dark' : 'codeloop-light'}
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
              lineNumbersMinChars: 3,
              renderLineHighlight: 'line',
            }}
          />
        </div>

        {/* Dedicated Custom Input (stdin) Box */}
        <div className="shrink-0 border-t border-slate-200/80 dark:border-zinc-800/90 bg-slate-50/70 dark:bg-[#0D0E12]">
          <div className="px-4 py-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowStdin((v) => !v)}
              className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-zinc-100 transition-colors"
            >
              <span>
                Custom Input (stdin)
                {activeTab.stdin.length > 0
                  ? ` · ${activeTab.stdin.split('\n').length} line${activeTab.stdin.split('\n').length === 1 ? '' : 's'}`
                  : ''}
              </span>
              {showStdin ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
            <div className="flex items-center gap-3">
              {activeTab.language === 'javascript' && (
                <span className="hidden sm:inline text-[11px] text-slate-400 dark:text-zinc-500">
                  Node.js: use readline, process.stdin, or fs.readFileSync(0)
                </span>
              )}
              {activeTab.stdin.length > 0 && (
                <button
                  type="button"
                  onClick={() => onUpdateTab(activeTab.id, { stdin: '' })}
                  className="text-[11px] font-medium text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white transition-colors"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
          {showStdin && (
            <div className="px-4 pb-3">
              <textarea
                ref={stdinRef}
                rows={3}
                value={activeTab.stdin}
                onChange={(e) => onUpdateTab(activeTab.id, { stdin: e.target.value })}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void handleRun(false);
                  }
                }}
                placeholder="Enter single-line, multi-line, spaced, or array stdin input here (Ctrl+Enter to run)..."
                className="w-full p-2.5 rounded-xl bg-white dark:bg-[#08090C] border border-slate-200 dark:border-zinc-800 font-mono text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
              />
            </div>
          )}
        </div>
      </section>

      {/* RIGHT PANE: OUTPUT / DEBUG / AI / FULL-SCREEN CHAT */}
      <section
        ref={rightSectionRef}
        className={`${
          panelMode === 'editor-full'
            ? 'hidden'
            : panelMode === 'right-full'
              ? 'lg:col-span-12'
              : 'lg:col-span-6'
        } flex flex-col rounded-2xl overflow-hidden bg-white dark:bg-[#08090C] border border-slate-200/90 dark:border-zinc-800 shadow-[0_2px_14px_rgba(15,23,42,0.04)] dark:shadow-none min-h-[540px]`}
      >
        {/* Clean 4-Tab Header: Output | Debug | AI | Chat + Directional Arrows */}
        <div className="px-4 py-3 border-b border-slate-200/80 dark:border-zinc-800/90 bg-white dark:bg-[#0D0E12] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5">
            {panelMode === 'right-full' && (
              <button
                type="button"
                onClick={handleStepLeft}
                title="Back to Split View with Code Editor"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-[#14161D] text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:border-blue-500 dark:hover:border-blue-400 transition-colors whitespace-nowrap mr-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Code</span>
              </button>
            )}
            {(
              [
                { id: 'output', label: 'Output' },
                { id: 'debug', label: 'Debug' },
                { id: 'ai', label: 'AI' },
                { id: 'chat', label: 'Chat' },
              ] as const
            ).map((t) => {
              const active = rightTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleOpenRightTab(t.id)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-600 text-white dark:bg-zinc-200 dark:text-zinc-950 shadow-sm'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800/70'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {rightTab === 'output' && execResult && (
              <button
                type="button"
                onClick={() => setExecResult(null)}
                className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white transition-colors mr-1"
              >
                <Eraser className="w-3.5 h-3.5" />
                Clear
              </button>
            )}

            {/* Directional Left / Right Panel Arrows */}
            <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-[#14161D] p-0.5">
              <button
                type="button"
                onClick={handleStepLeft}
                aria-label="Move view back toward Code Editor"
                title={panelMode === 'right-full' ? 'Back to Split View' : 'Expand Code Editor'}
                className="p-1.5 rounded-lg text-slate-600 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-800 hover:text-blue-600 dark:hover:text-white transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleStepRight}
                disabled={panelMode === 'right-full'}
                aria-label="Move view forward to Full Screen"
                title={panelMode === 'right-full' ? 'Already Full Screen' : 'Expand Panel Full Screen'}
                className="p-1.5 rounded-lg text-slate-600 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-800 hover:text-blue-600 dark:hover:text-white transition-colors disabled:opacity-35"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* TAB 1: OUTPUT */}
        {rightTab === 'output' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            {execResult && (
              <div className="px-5 py-2.5 border-b border-slate-100 dark:border-zinc-900 bg-slate-50/70 dark:bg-[#0B0C10] flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-zinc-400">
                <span
                  className={
                    execResult.success
                      ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                      : execResult.stage === 'mismatch'
                        ? 'text-amber-600 dark:text-amber-400 font-semibold'
                        : 'text-rose-600 dark:text-rose-400 font-semibold'
                  }
                >
                  {execResult.success
                    ? 'Success'
                    : execResult.stage === 'mismatch'
                      ? 'Wrong Language'
                      : execResult.timedOut
                        ? 'Timed Out'
                        : execResult.stage === 'compile'
                          ? 'Compilation Error'
                          : 'Runtime Error'}
                </span>
                <span>·</span>
                <span>Exit {execResult.exitCode ?? '—'}</span>
                <span>·</span>
                <span>Compile {execResult.compileTimeMs}ms</span>
                <span>·</span>
                <span>Run {execResult.executionTimeMs}ms</span>
                {execResult.memoryKb !== null && (
                  <>
                    <span>·</span>
                    <span>
                      Mem{' '}
                      {execResult.memoryKb >= 1024
                        ? `${(execResult.memoryKb / 1024).toFixed(1)} MB`
                        : `${execResult.memoryKb} KB`}
                    </span>
                  </>
                )}
              </div>
            )}

            <div className="flex-1 p-5 overflow-auto font-mono text-sm leading-relaxed space-y-4">
              {running || compiling ? (
                <div className="flex items-center gap-2.5 text-slate-500 dark:text-zinc-400 text-xs">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-500 dark:text-zinc-200" />
                  <span>{compiling ? 'Checking syntax & compiling...' : 'Compiling and executing in sandbox...'}</span>
                </div>
              ) : !execResult ? (
                <p className="text-slate-600 dark:text-zinc-300 text-sm">Press Run to see output.</p>
              ) : (
                <>
                  {execResult.stdout && (
                    <div className="space-y-1">
                      {execResult.stderr && (
                        <p className="font-sans text-xs text-emerald-700 dark:text-emerald-400 font-semibold">
                          Program Output (stdout)
                        </p>
                      )}
                      <pre className="whitespace-pre-wrap break-words text-slate-900 dark:text-emerald-300">
                        {execResult.stdout}
                      </pre>
                    </div>
                  )}

                  {execResult.stage === 'mismatch' && execResult.stderr ? (
                    <div className="font-sans p-4 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/60 space-y-3">
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                            Wrong Programming Language Selected
                          </p>
                          <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                            {execResult.stderr}
                          </p>
                        </div>
                      </div>
                      {execResult.detectedLanguage && (
                        <button
                          type="button"
                          onClick={() => handleSwitchToDetectedLanguage(execResult.detectedLanguage!, true)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          Switch to {LANGUAGE_DISPLAY_NAMES[execResult.detectedLanguage]} &amp; Run
                        </button>
                      )}
                    </div>
                  ) : execResult.stderr ? (
                    <div className="space-y-2">
                      <p className="font-sans text-xs text-rose-600 dark:text-rose-400 font-semibold">
                        {execResult.stage === 'compile'
                          ? 'Compilation Error'
                          : execResult.timedOut
                            ? 'Execution Timeout'
                            : execResult.success
                              ? 'Warnings / Standard Error (stderr)'
                              : 'Runtime Error'}
                      </p>
                      <pre className="whitespace-pre-wrap break-words text-xs text-rose-700 dark:text-rose-300 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60">
                        {execResult.stderr}
                      </pre>
                      {/EOFError|NoSuchElementException|end of file/i.test(execResult.stderr) && (
                        <p className="font-sans text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-lg px-3 py-2">
                          Tip: Your program tried to read input from stdin. Enter the required values in the <strong>Custom Input (stdin)</strong> box below the editor, then click <strong>Run</strong> again.
                        </p>
                      )}
                    </div>
                  ) : null}

                  {!execResult.stdout && !execResult.stderr && (
                    <p className="font-sans text-xs text-slate-500 dark:text-zinc-400">
                      Program exited cleanly with no output. Make sure your code prints a result (e.g. <code className="font-mono">print(...)</code>, <code className="font-mono">printf(...)</code>, <code className="font-mono">cout</code>, <code className="font-mono">System.out.println</code>, or <code className="font-mono">console.log</code>) and provide any required values in Custom Input (stdin).
                    </p>
                  )}

                  {execResult.diagnostics.length > 0 && (
                    <div className="pt-3 border-t border-slate-200 dark:border-zinc-800 space-y-1.5 text-xs">
                      <p className="font-semibold text-amber-600 dark:text-amber-400">Line Diagnostics</p>
                      {execResult.diagnostics.map((d, i) => (
                        <p key={i} className="text-slate-700 dark:text-zinc-300">
                          <span className={d.severity === 'error' ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-amber-600'}>
                            [{d.severity.toUpperCase()}]
                          </span>{' '}
                          {d.line !== null ? `Line ${d.line}${d.column ? `:${d.column}` : ''} — ` : ''}
                          {d.message}
                        </p>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: COMPILER-VERIFIED DEBUG */}
        {rightTab === 'debug' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100 dark:border-zinc-900 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Runs real compiler verification before diagnosing syntax, logic, loop, or memory bugs.
              </p>
              <button
                type="button"
                onClick={handleDebug}
                disabled={debugLoading}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-zinc-100 dark:hover:bg-white dark:text-zinc-950 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
              >
                {debugLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bug className="w-3.5 h-3.5" />}
                {debugLoading ? 'Debugging...' : 'Debug Code'}
              </button>
            </div>

            <div className="flex-1 p-5 overflow-y-auto space-y-4">
              {!debugResult && !debugLoading && (
                <div className="py-12 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-700 dark:text-zinc-300">
                    Click &ldquo;Debug Code&rdquo; to inspect your active program.
                  </p>
                  <p className="text-xs text-slate-500 dark:text-zinc-500">
                    Detects syntax errors, logical bugs, infinite loops, array bounds, and uninitialized variables.
                  </p>
                </div>
              )}

              {debugResult && (
                <>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111319] border border-slate-200 dark:border-zinc-800 space-y-3">
                    <div className="flex items-start gap-2.5">
                      {debugResult.hasErrors ? (
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      )}
                      <div className="space-y-1 flex-1">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          {debugResult.compilerStatus}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
                          {debugResult.summary}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateTab(activeTab.id, { code: debugResult.correctedCode, dirty: true });
                          notify('success', 'Applied fix directly to the editor.');
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        Apply Fix
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowFixExplanation((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 text-xs font-medium text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 whitespace-nowrap"
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                        {showFixExplanation ? 'Hide Explanation' : 'Explain Fix'}
                      </button>
                    </div>

                    {showFixExplanation && (
                      <p className="text-xs text-slate-600 dark:text-zinc-300 pt-2 border-t border-slate-200 dark:border-zinc-800 leading-relaxed">
                        {debugResult.fixExplanation}
                      </p>
                    )}
                  </div>

                  {debugResult.issues.length > 0 && (
                    <div className="space-y-2.5">
                      {debugResult.issues.map((issue, idx) => (
                        <div
                          key={idx}
                          className="p-4 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0D0E12] space-y-1.5 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-rose-600 dark:text-rose-400">{issue.errorType}</span>
                            <span className="text-slate-400">·</span>
                            <span className="font-mono text-slate-500 dark:text-zinc-400">{issue.location}</span>
                          </div>
                          <p className="font-medium text-slate-900 dark:text-white">{issue.reason}</p>
                          <p className="text-slate-600 dark:text-zinc-400">{issue.whyItHappened}</p>
                          <p className="text-emerald-700 dark:text-emerald-400 font-medium">
                            Fix: {issue.suggestedCorrection}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  <CodeDiffView
                    original={activeTab.code}
                    modified={debugResult.correctedCode}
                    language={activeTab.language}
                    theme={theme}
                    originalLabel="Before"
                    modifiedLabel="After Fix"
                    height="260px"
                  />
                </>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: UNIFIED AI MENTOR SUITE */}
        {rightTab === 'ai' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Compact AI Sub-Mode Bar */}
            <div className="px-4 py-2 border-b border-slate-100 dark:border-zinc-900 bg-slate-50/70 dark:bg-[#0B0C10] flex items-center gap-1 overflow-x-auto">
              {AI_MODES.map((m) => {
                const Icon = m.icon;
                const active = aiTab === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      if (m.id === 'chat') {
                        handleOpenRightTab('chat');
                      } else {
                        setAiTab(m.id);
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white dark:bg-zinc-800 text-blue-600 dark:text-white border border-slate-200 dark:border-zinc-700 font-semibold'
                        : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {m.label}
                  </button>
                );
              })}
            </div>

            <div className="flex-1 p-5 overflow-y-auto space-y-4">
              {/* EXPLAIN */}
              {aiTab === 'explain' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <select
                        value={focusMode}
                        onChange={(e) => setFocusMode(e.target.value as typeof focusMode)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14161D] border border-slate-200 dark:border-zinc-700 text-xs font-medium text-slate-800 dark:text-zinc-200"
                      >
                        <option value="full">Full Explanation</option>
                        <option value="line-by-line">Line by Line</option>
                        <option value="functions">Functions</option>
                        <option value="algorithms">Algorithms</option>
                      </select>
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={beginnerMode}
                          onChange={(e) => setBeginnerMode(e.target.checked)}
                          className="rounded border-slate-300 text-blue-600"
                        />
                        Simple English
                      </label>
                    </div>
                    <button
                      type="button"
                      onClick={handleExplain}
                      disabled={explainLoading}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-zinc-100 dark:text-zinc-950 text-xs font-semibold whitespace-nowrap disabled:opacity-60"
                    >
                      {explainLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BookOpen className="w-3.5 h-3.5" />}
                      Explain Code
                    </button>
                  </div>

                  {!explainResult ? (
                    <p className="text-xs text-slate-500 dark:text-zinc-400 py-8 text-center">
                      Click &ldquo;Explain Code&rdquo; to break down variables, loops, functions, and a worked example.
                    </p>
                  ) : (
                    <div className="space-y-4 text-xs">
                      <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111319] border border-slate-200 dark:border-zinc-800 space-y-1.5">
                        <p className="font-semibold text-slate-900 dark:text-white">Summary</p>
                        <p className="text-slate-600 dark:text-zinc-300 leading-relaxed">{explainResult.summary}</p>
                        <p className="text-slate-500 dark:text-zinc-400 leading-relaxed pt-1">{explainResult.algorithmOverview}</p>
                      </div>

                      <div className="space-y-1.5">
                        <p className="font-semibold text-slate-900 dark:text-white">Line-by-Line Walkthrough</p>
                        <div className="divide-y divide-slate-100 dark:divide-zinc-800 border border-slate-200 dark:border-zinc-800 rounded-xl overflow-hidden">
                          {explainResult.lineByLine.map((row, i) => (
                            <div key={i} className="p-3 flex gap-3">
                              <span className="font-mono font-semibold text-blue-600 dark:text-amber-400 shrink-0 min-w-[74px]">
                                {row.lines}
                              </span>
                              <span className="text-slate-700 dark:text-zinc-300 leading-relaxed">{row.explanation}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111319] border border-slate-200 dark:border-zinc-800 space-y-1.5">
                        <p className="font-semibold text-slate-900 dark:text-white">Worked Example</p>
                        <p className="font-mono text-slate-600 dark:text-zinc-300">Input: {explainResult.workedExample.input || '(none)'}</p>
                        <p className="text-slate-600 dark:text-zinc-300">{explainResult.workedExample.trace}</p>
                        <p className="font-mono text-emerald-700 dark:text-emerald-400">
                          Output: {explainResult.workedExample.expectedOutput || '(none)'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* EVALUATE */}
              {aiTab === 'evaluate' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={evalPrompt}
                      onChange={(e) => setEvalPrompt(e.target.value)}
                      placeholder="Optional goal/problem spec..."
                      className="flex-1 min-w-[180px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#14161D] border border-slate-200 dark:border-zinc-700 text-xs text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={handleEvaluate}
                      disabled={evalLoading}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-zinc-100 dark:text-zinc-950 text-xs font-semibold whitespace-nowrap disabled:opacity-60"
                    >
                      {evalLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                      Run Test Evaluation
                    </button>
                  </div>

                  {!evalResult ? (
                    <p className="text-xs text-slate-500 dark:text-zinc-400 py-8 text-center">
                      Generates real test cases, executes them on the compiler, and scores your code out of 100.
                    </p>
                  ) : (
                    <div className="space-y-4 text-xs">
                      <div className="grid grid-cols-3 gap-2.5">
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111319] border border-slate-200 dark:border-zinc-800">
                          <p className="text-slate-500">Score</p>
                          <p className="font-mono tabular-nums text-xl font-bold text-blue-600 dark:text-amber-400">
                            {evalResult.totalScore}/100
                          </p>
                          <p className="text-[11px] text-slate-500">{evalResult.verdict}</p>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111319] border border-slate-200 dark:border-zinc-800">
                          <p className="text-slate-500">Tests</p>
                          <p className="font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-white">
                            {evalResult.passedCount}/{evalResult.testResults.length}
                          </p>
                          <p className="text-[11px] text-slate-500">Real runtime runs</p>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111319] border border-slate-200 dark:border-zinc-800">
                          <p className="text-slate-500">Complexity</p>
                          <p className="font-mono font-bold text-slate-900 dark:text-white pt-1">{evalResult.timeComplexity}</p>
                          <p className="font-mono text-[11px] text-slate-500">Space {evalResult.spaceComplexity}</p>
                        </div>
                      </div>

                      <div className="space-y-2">
                        {[
                          { label: 'Functional Correctness', ...evalResult.breakdown.functionalCorrectness },
                          { label: 'Readability', ...evalResult.breakdown.readability },
                          { label: 'Structure', ...evalResult.breakdown.structure },
                          { label: 'Maintainability', ...evalResult.breakdown.maintainability },
                          { label: 'Complexity Efficiency', ...evalResult.breakdown.complexityEfficiency },
                          { label: 'Best Practices', ...evalResult.breakdown.bestPractices },
                        ].map((b) => (
                          <div key={b.label} className="space-y-1">
                            <div className="flex justify-between font-medium">
                              <span className="text-slate-700 dark:text-zinc-200">{b.label}</span>
                              <span className="font-mono tabular-nums">{b.score}/{b.max}</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                              <div
                                className="h-full bg-blue-600 dark:bg-amber-400 rounded-full"
                                style={{ width: `${Math.round((b.score / b.max) * 100)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="space-y-1.5">
                        <p className="font-semibold text-slate-900 dark:text-white">Executed Cases</p>
                        {evalResult.testResults.map((tc) => (
                          <div key={tc.id} className="p-2.5 rounded-lg border border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-medium text-slate-800 dark:text-zinc-200 truncate">
                                {tc.name} <span className="text-slate-400">· {tc.category}</span>
                              </p>
                              <p className="font-mono text-[11px] text-slate-500 truncate">
                                Exp: {tc.expectedOutput || '(empty)'} | Got: {tc.actualOutput || tc.stderr || '(empty)'}
                              </p>
                            </div>
                            <span className={`inline-flex items-center gap-1 font-semibold shrink-0 ${tc.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                              {tc.passed ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                              {tc.passed ? 'Pass' : 'Fail'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TESTS */}
              {aiTab === 'tests' && (
                <div className="space-y-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleGenerateTests}
                      disabled={testsGenLoading}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-700 font-semibold text-slate-800 dark:text-zinc-100 hover:bg-slate-50 dark:hover:bg-zinc-800 whitespace-nowrap disabled:opacity-60"
                    >
                      {testsGenLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FlaskConical className="w-3.5 h-3.5" />}
                      Generate AI Cases
                    </button>
                    <button
                      type="button"
                      onClick={handleRunTests}
                      disabled={testsRunLoading || testCases.length === 0}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-zinc-100 dark:text-zinc-950 font-semibold whitespace-nowrap disabled:opacity-60"
                    >
                      {testsRunLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                      Run All ({testCases.length})
                    </button>
                  </div>

                  {/* Quick custom case adder */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={customTestName}
                      onChange={(e) => setCustomTestName(e.target.value)}
                      placeholder="Custom case name"
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14161D] border border-slate-200 dark:border-zinc-700"
                    />
                    <input
                      type="text"
                      value={customTestInput}
                      onChange={(e) => setCustomTestInput(e.target.value)}
                      placeholder="stdin"
                      className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14161D] border border-slate-200 dark:border-zinc-700 font-mono"
                    />
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={customTestExpected}
                        onChange={(e) => setCustomTestExpected(e.target.value)}
                        placeholder="Expected stdout"
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14161D] border border-slate-200 dark:border-zinc-700 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!customTestName.trim()) return;
                          setTestCases((prev) => [
                            ...prev,
                            {
                              id: crypto.randomUUID(),
                              name: customTestName.trim(),
                              category: 'Custom',
                              input: customTestInput,
                              expectedOutput: customTestExpected,
                            },
                          ]);
                          setCustomTestName('');
                          setCustomTestInput('');
                          setCustomTestExpected('');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-zinc-200 text-white dark:text-zinc-950 font-semibold"
                      >
                        Add
                      </button>
                    </div>
                  </div>

                  {testCases.length === 0 ? (
                    <p className="text-slate-500 dark:text-zinc-400 text-center py-6">
                      Generate Basic, Boundary, Edge, and Invalid cases or add a custom case above.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {testCases.map((tc) => {
                        const res = testRunResults?.find((r) => r.id === tc.id);
                        return (
                          <div key={tc.id} className="p-3 rounded-xl border border-slate-200 dark:border-zinc-800 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {tc.name} <span className="font-normal text-slate-400">· {tc.category}</span>
                              </span>
                              <div className="flex items-center gap-2">
                                {res && (
                                  <span className={res.passed ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-rose-600 dark:text-rose-400 font-semibold'}>
                                    {res.passed ? 'Pass' : 'Fail'} ({res.executionTimeMs}ms)
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setTestCases((prev) => prev.filter((x) => x.id !== tc.id))}
                                  className="text-slate-400 hover:text-rose-500"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            <p className="font-mono text-[11px] text-slate-500">In: {tc.input || '(empty)'}</p>
                            <p className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                              Expected: {tc.expectedOutput || '(empty)'}
                            </p>
                            {res && (
                              <p className="font-mono text-[11px] text-slate-700 dark:text-zinc-300">
                                Actual: {res.actualOutput || res.stderr || '(empty)'}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* OPTIMIZE */}
              {aiTab === 'optimize' && (
                <div className="space-y-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-slate-500 dark:text-zinc-400">Analyze algorithms, redundant code, and data structures.</p>
                    <button
                      type="button"
                      onClick={handleOptimize}
                      disabled={optLoading}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-zinc-100 dark:text-zinc-950 font-semibold whitespace-nowrap disabled:opacity-60"
                    >
                      {optLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
                      Optimize Code
                    </button>
                  </div>

                  {optResult && (
                    <div className="space-y-4">
                      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#111319] border border-slate-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 font-mono font-semibold">
                          <span className="text-slate-500">{optResult.originalComplexity.time}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-blue-500" />
                          <span className="text-emerald-600 dark:text-emerald-400">{optResult.optimizedComplexity.time}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateTab(activeTab.id, { code: optResult.optimizedCode, dirty: true });
                            notify('success', 'Applied optimized code to editor.');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Apply to Editor
                        </button>
                      </div>

                      <p className="text-slate-600 dark:text-zinc-300 leading-relaxed">{optResult.whyBetter}</p>

                      <CodeDiffView
                        original={activeTab.code}
                        modified={optResult.optimizedCode}
                        language={activeTab.language}
                        theme={theme}
                        originalLabel="Original"
                        modifiedLabel="Optimized"
                        height="250px"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* COMPLEXITY */}
              {aiTab === 'complexity' && (
                <div className="space-y-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-slate-500 dark:text-zinc-400">Inspect Big-O Time &amp; Space across best, average, and worst cases.</p>
                    <button
                      type="button"
                      onClick={handleComplexity}
                      disabled={compLoading}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-zinc-100 dark:text-zinc-950 font-semibold whitespace-nowrap disabled:opacity-60"
                    >
                      {compLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Gauge className="w-3.5 h-3.5" />}
                      Analyze Big-O
                    </button>
                  </div>

                  {compResult && (
                    <div className="space-y-3">
                      {compResult.isEstimate && (
                        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 flex items-start gap-2 text-amber-800 dark:text-amber-200">
                          <Info className="w-4 h-4 shrink-0 mt-0.5" />
                          <p>
                            <strong>AI-Estimated Analysis:</strong> {compResult.estimateDisclaimer}
                          </p>
                        </div>
                      )}
                      <div className="grid grid-cols-2 gap-3">
                        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#111319] border border-slate-200 dark:border-zinc-800">
                          <p className="text-slate-500">Time Complexity</p>
                          <p className="font-mono text-xl font-bold text-blue-600 dark:text-amber-400">{compResult.timeComplexity}</p>
                        </div>
                        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#111319] border border-slate-200 dark:border-zinc-800">
                          <p className="text-slate-500">Space Complexity</p>
                          <p className="font-mono text-xl font-bold text-slate-900 dark:text-white">{compResult.spaceComplexity}</p>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { label: 'Best', d: compResult.bestCase },
                          { label: 'Average', d: compResult.averageCase },
                          { label: 'Worst', d: compResult.worstCase },
                        ].map((c) => (
                          <div key={c.label} className="p-3 rounded-xl border border-slate-200 dark:border-zinc-800 space-y-1">
                            <p className="text-slate-500">{c.label}</p>
                            <p className="font-mono font-bold text-slate-900 dark:text-white">{c.d.complexity}</p>
                            <p className="text-[11px] text-slate-500 dark:text-zinc-400">{c.d.explanation}</p>
                          </div>
                        ))}
                      </div>
                      <p className="text-slate-600 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                        {compResult.detailedBreakdown}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* GENERATE */}
              {aiTab === 'generate' && (
                <form onSubmit={handleGenerateCode} className="space-y-3 text-xs">
                  <p className="text-slate-600 dark:text-zinc-400">
                    Generate runnable <strong>{langMeta.label}</strong> code directly into your left editor.
                  </p>
                  <textarea
                    rows={4}
                    value={genPrompt}
                    onChange={(e) => setGenPrompt(e.target.value)}
                    placeholder="Example: Write merge sort reading N and an array from stdin..."
                    className="w-full p-3 rounded-xl bg-slate-50 dark:bg-[#14161D] border border-slate-200 dark:border-zinc-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#14161D]">
                      {(['Beginner', 'Intermediate', 'Advanced'] as DifficultyLevel[]).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setGenDifficulty(lvl)}
                          className={`px-2.5 py-1 rounded-md font-medium ${
                            genDifficulty === lvl
                              ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-500'
                          }`}
                        >
                          {lvl}
                        </button>
                      ))}
                    </div>
                    <button
                      type="submit"
                      disabled={genLoading}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-zinc-100 dark:text-zinc-950 font-semibold whitespace-nowrap disabled:opacity-60"
                    >
                      {genLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      Generate into Editor
                    </button>
                  </div>
                  {genNotes && (
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#111319] border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-300 leading-relaxed">
                      {genNotes}
                    </div>
                  )}
                </form>
              )}

              {/* CHAT */}
              {aiTab === 'chat' && (
                <div className="flex flex-col h-full min-h-[360px] space-y-3">
                  <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                    {chatMessages.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-zinc-400 text-center py-8">
                        Ask anything about your active code, DSA concepts, or interview questions.
                      </p>
                    ) : (
                      chatMessages.map((m) => (
                        <div
                          key={m.id}
                          className={`p-3 rounded-xl text-xs ${
                            m.role === 'user'
                              ? 'bg-blue-600 text-white ml-8'
                              : 'bg-slate-50 dark:bg-[#111319] border border-slate-200 dark:border-zinc-800 mr-4'
                          }`}
                        >
                          {m.role === 'user' ? (
                            <p className="whitespace-pre-wrap">{m.content}</p>
                          ) : (
                            <MarkdownView
                              content={m.content}
                              onOpenCode={(code, lang) => {
                                onUpdateTab(activeTab.id, { code, language: lang, dirty: true });
                                notify('info', 'Inserted code snippet into editor.');
                              }}
                            />
                          )}
                        </div>
                      ))
                    )}
                    {chatSending && (
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Thinking...
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  <form onSubmit={handleSendChat} className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-zinc-800">
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Ask AI Mentor about your code or DSA..."
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#14161D] border border-slate-200 dark:border-zinc-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="submit"
                      disabled={chatSending || !chatInput.trim()}
                      className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-zinc-100 dark:text-zinc-950 text-xs font-semibold disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: FULL-SCREEN AI MENTOR CHAT */}
        {rightTab === 'chat' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100 dark:border-zinc-900 bg-slate-50/70 dark:bg-[#0B0C10] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-zinc-300">
                <Bot className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span className="font-semibold text-slate-900 dark:text-white">AI Mentor Chat</span>
                <span className="text-slate-400">·</span>
                <span>Ask questions about your {langMeta.label} code or DSA</span>
              </div>
              <div className="flex items-center gap-2">
                {chatMessages.length > 0 && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await api.clearChatHistory();
                        setChatMessages([]);
                        notify('info', 'Chat history cleared.');
                      } catch (err) {
                        notify('error', err instanceof Error ? err.message : 'Unable to clear chat.');
                      }
                    }}
                    className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPanelMode((m) => (m === 'right-full' ? 'split' : 'right-full'))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#14161D] text-xs font-medium text-slate-700 dark:text-zinc-200 hover:border-blue-500 transition-colors whitespace-nowrap"
                >
                  {panelMode === 'right-full' ? (
                    <>
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Split with Editor
                    </>
                  ) : (
                    <>
                      Expand Full
                      <ChevronRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex-1 p-5 overflow-y-auto">
              <div className="max-w-4xl mx-auto space-y-3">
                {chatMessages.length === 0 ? (
                  <div className="py-16 text-center space-y-2">
                    <p className="text-sm font-semibold text-slate-800 dark:text-zinc-200">
                      Ask anything about your code, errors, or algorithms.
                    </p>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      Use the arrow buttons in the top-right to move back to Split View or forward to Full Screen anytime.
                    </p>
                  </div>
                ) : (
                  chatMessages.map((m) => (
                    <div
                      key={m.id}
                      className={`p-3.5 rounded-xl text-xs ${
                        m.role === 'user'
                          ? 'bg-blue-600 text-white ml-12'
                          : 'bg-slate-50 dark:bg-[#111319] border border-slate-200 dark:border-zinc-800 mr-6'
                      }`}
                    >
                      {m.role === 'user' ? (
                        <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                      ) : (
                        <MarkdownView
                          content={m.content}
                          onOpenCode={(code, lang) => {
                            onUpdateTab(activeTab.id, { code, language: lang, dirty: true });
                            setPanelMode('split');
                            notify('info', 'Inserted code snippet into editor.');
                          }}
                        />
                      )}
                    </div>
                  ))
                )}
                {chatSending && (
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Thinking...
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>
            </div>

            <form
              onSubmit={handleSendChat}
              className="p-4 border-t border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-[#0D0E12]"
            >
              <div className="max-w-4xl mx-auto flex items-center gap-2">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask AI Mentor about your code, input/output, or DSA..."
                  className="flex-1 px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-[#14161D] border border-slate-200 dark:border-zinc-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="submit"
                  disabled={chatSending || !chatInput.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-zinc-100 dark:text-zinc-950 text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              </div>
            </form>
          </div>
        )}
      </section>
    </div>
  );
}
