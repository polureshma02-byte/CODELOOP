import { Bot, Code2, Loader2, Send, Trash2, User } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import type { ChatMessage, SupportedLanguage } from '../types';
import { MarkdownView } from './MarkdownView';

interface AiAssistantViewProps {
  activeCode: string;
  activeLanguage: SupportedLanguage;
  onOpenCodeInStudio: (code: string, lang: SupportedLanguage) => void;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const STARTER_QUESTIONS = [
  'Explain dynamic programming vs greedy algorithms with a clear interview example.',
  'How do pointers and dynamic memory allocation work in C without memory leaks?',
  'Compare BFS and DFS time/space complexity and when to pick each.',
  'Review my active Studio code and suggest edge cases I might have missed.',
];

export function AiAssistantView({
  activeCode,
  activeLanguage,
  onOpenCodeInStudio,
  notify,
}: AiAssistantViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [includeCode, setIncludeCode] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api
      .getChatHistory()
      .then((res) => setMessages(res.messages))
      .catch((err) => notify('error', err instanceof Error ? err.message : 'Unable to load chat history.'))
      .finally(() => setLoadingHistory(false));
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setInput('');
    setSending(true);

    const optimisticUser: ChatMessage = {
      id: -Date.now(),
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const res = await api.sendChatMessage({
        message: trimmed,
        contextCode: includeCode ? activeCode : undefined,
        contextLanguage: includeCode ? activeLanguage : undefined,
      });
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUser.id),
        res.userMessage,
        res.assistantMessage,
      ]);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      notify('error', err instanceof Error ? err.message : 'Assistant request failed.');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  const handleClear = async () => {
    try {
      await api.clearChatHistory();
      setMessages([]);
      notify('info', 'Chat history cleared.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to clear chat history.');
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] min-h-[540px] space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4 shrink-0">
        <div>
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">AI Coding Assistant</p>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
            Programming, DSA &amp; Interview Mentor
          </h1>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-rose-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear History
          </button>
        )}
      </div>

      {/* Chat message list */}
      <div className="surface-card flex-1 overflow-y-auto p-5 space-y-5">
        {loadingHistory ? (
          <div className="space-y-4 animate-pulse">
            <div className="h-14 w-2/3 bg-slate-100 dark:bg-slate-800/70 rounded-xl" />
            <div className="h-24 w-3/4 bg-slate-100 dark:bg-slate-800/70 rounded-xl" />
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center max-w-2xl mx-auto text-center space-y-6 py-8">
            <div className="w-12 h-12 rounded-xl bg-indigo-600/10 dark:bg-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <Bot className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Ask anything about algorithms, syntax, or debugging
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Your conversation history is automatically saved to your account. Code snippets can be opened directly in Code Studio.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full text-left">
              {STARTER_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendMessage(q)}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0A101E] hover:border-indigo-400 text-xs text-slate-700 dark:text-slate-300 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex items-start gap-3.5 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.role === 'assistant' && (
                <div className="w-8 h-8 rounded-lg bg-indigo-600/10 dark:bg-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5">
                  <Bot className="w-4 h-4" />
                </div>
              )}
              <div
                className={`max-w-3xl rounded-xl px-4 py-3 ${
                  msg.role === 'user'
                    ? 'bg-indigo-600 text-white text-sm leading-relaxed'
                    : 'bg-slate-50 dark:bg-[#0A101E] border border-slate-200/80 dark:border-slate-800 flex-1'
                }`}
              >
                {msg.role === 'user' ? (
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                ) : (
                  <MarkdownView content={msg.content} onOpenCode={onOpenCodeInStudio} />
                )}
              </div>
              {msg.role === 'user' && (
                <div className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0 mt-0.5">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          ))
        )}

        {sending && (
          <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
            <span>CodeLoop Mentor is thinking...</span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <form onSubmit={handleSubmit} className="surface-card p-3.5 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2 text-xs">
          <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeCode}
              onChange={(e) => setIncludeCode(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <Code2 className="w-3.5 h-3.5 text-indigo-500" />
            Attach active Code Studio file ({activeLanguage}) as context
          </label>
        </div>

        <div className="flex items-end gap-2.5">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage(input);
              }
            }}
            placeholder="Ask a programming, DSA, debugging, or interview question... (Enter to send)"
            className="flex-1 p-2.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            Send
          </button>
        </div>
      </form>
    </div>
  );
}
