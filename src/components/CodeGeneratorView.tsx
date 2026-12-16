import Editor from '@monaco-editor/react';
import { BookOpen, Check, Copy, Download, Loader2, Play, RefreshCw, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api';
import { copyToClipboard } from '../lib/clipboard';
import { downloadTextFile, getLanguageMeta, LANGUAGES } from '../lib/languages';
import type { DifficultyLevel, SupportedLanguage } from '../types';

interface CodeGeneratorViewProps {
  theme: 'light' | 'dark';
  defaultLanguage: SupportedLanguage;
  onOpenInStudio: (payload: { title: string; language: SupportedLanguage; code: string; stdin?: string }) => void;
  onExplainCode: (payload: { title: string; language: SupportedLanguage; code: string }) => void;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const PRESET_PROMPTS = [
  'Implement merge sort that reads N and N integers from stdin and prints the sorted array',
  'Detect whether a directed graph contains a cycle using DFS',
  'Implement an LRU Cache class with O(1) get and put operations and a small driver',
  'Find all prime numbers up to N using the Sieve of Eratosthenes',
];

export function CodeGeneratorView({
  theme,
  defaultLanguage,
  onOpenInStudio,
  onExplainCode,
  notify,
}: CodeGeneratorViewProps) {
  const [prompt, setPrompt] = useState('');
  const [language, setLanguage] = useState<SupportedLanguage>(defaultLanguage);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('Intermediate');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const [generated, setGenerated] = useState<{
    title: string;
    code: string;
    sampleInput: string;
    expectedOutput: string;
    notes: string;
  } | null>(null);

  const handleGenerate = async () => {
    if (prompt.trim().length < 4) {
      notify('error', 'Describe the algorithm or program you want to generate.');
      return;
    }
    setLoading(true);
    try {
      const data = await api.generateCode({ prompt: prompt.trim(), language, difficulty });
      setGenerated(data);
      notify('success', `Generated "${data.title}" in ${getLanguageMeta(language).label}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Code generation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!generated) return;
    const ok = await copyToClipboard(generated.code);
    if (ok) {
      setCopied(true);
      notify('success', 'Generated code copied.');
      setTimeout(() => setCopied(false), 1600);
    } else {
      notify('info', 'Press Ctrl+C / Cmd+C to copy the generated code.');
    }
  };

  const handleDownload = () => {
    if (!generated) return;
    const ext = getLanguageMeta(language).extension;
    const filename = generated.title.toLowerCase().replace(/[^a-z0-9-_]+/g, '_') + '.' + ext;
    downloadTextFile(filename, generated.code);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">AI Code Generator</p>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
          Generate Runnable Code from Natural Language
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Specify your problem, target language, and complexity tier to generate clean, compilable code with test inputs.
        </p>
      </div>

      {/* Controls card */}
      <div className="surface-card p-5 space-y-4">
        <div className="space-y-2">
          <label htmlFor="gen-prompt" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            What should the program do?
          </label>
          <textarea
            id="gen-prompt"
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Example: Write a C++ program to find the shortest path in a weighted graph using Dijkstra's algorithm..."
            className="w-full p-3.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400">Try a prompt:</span>
          {PRESET_PROMPTS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setPrompt(preset)}
              className="text-xs text-left px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0A101E] text-slate-600 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors"
            >
              {preset.length > 52 ? preset.slice(0, 52) + '...' : preset}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100 dark:border-slate-800/80">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <label htmlFor="gen-lang" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Language
              </label>
              <select
                id="gen-lang"
                value={language}
                onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
                className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0A101E] border border-slate-200/70 dark:border-slate-800">
              {(['Beginner', 'Intermediate', 'Advanced'] as DifficultyLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setDifficulty(lvl)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    difficulty === lvl
                      ? 'bg-white dark:bg-[#16213A] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {loading ? 'Generating Code...' : 'Generate Code'}
          </button>
        </div>
      </div>

      {/* Output area */}
      {loading && !generated && (
        <div className="surface-card p-8 space-y-4 animate-pulse">
          <div className="h-5 w-48 bg-slate-200 dark:bg-slate-800 rounded" />
          <div className="h-64 w-full bg-slate-100 dark:bg-slate-800/60 rounded-lg" />
        </div>
      )}

      {generated && (
        <div className="surface-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {generated.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {getLanguageMeta(language).label} · {difficulty}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleGenerate}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Regenerate
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </button>
              <button
                type="button"
                onClick={() => onExplainCode({ title: generated.title, language, code: generated.code })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400 transition-colors whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 text-indigo-500" />
                Explain Code
              </button>
              <button
                type="button"
                onClick={() =>
                  onOpenInStudio({
                    title: generated.title,
                    language,
                    code: generated.code,
                    stdin: generated.sampleInput,
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                Run in Studio
              </button>
            </div>
          </div>

          <div className="h-[380px]">
            <Editor
              height="100%"
              language={getLanguageMeta(language).monacoId}
              value={generated.code}
              onChange={(val) => setGenerated((prev) => (prev ? { ...prev, code: val ?? '' } : prev))}
              theme={theme === 'dark' ? 'vs-dark' : 'light'}
              options={{
                fontSize: 13.5,
                fontFamily: "'JetBrains Mono', monospace",
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                automaticLayout: true,
              }}
            />
          </div>

          <div className="p-5 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-4 bg-slate-50/70 dark:bg-[#0A101E]">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Implementation Notes</p>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{generated.notes}</p>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Sample Input (stdin)</p>
              <pre className="p-2.5 rounded-md bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                {generated.sampleInput || '(none)'}
              </pre>
            </div>
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Expected Output</p>
              <pre className="p-2.5 rounded-md bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 font-mono text-xs text-emerald-700 dark:text-emerald-300 whitespace-pre-wrap">
                {generated.expectedOutput || '(none)'}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
