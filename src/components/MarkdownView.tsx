import { Check, Code2, Copy } from 'lucide-react';
import { useState } from 'react';
import { copyToClipboard } from '../lib/clipboard';
import type { SupportedLanguage } from '../types';

interface MarkdownViewProps {
  content: string;
  onOpenCode?: (code: string, lang: SupportedLanguage) => void;
}

type Block =
  | { type: 'code'; language: string; code: string }
  | { type: 'text'; content: string };

function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  const regex = /```([a-zA-Z0-9+#-]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      blocks.push({ type: 'text', content: text.slice(lastIndex, match.index) });
    }
    blocks.push({
      type: 'code',
      language: (match[1] || 'text').toLowerCase(),
      code: match[2].replace(/\n$/, ''),
    });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    blocks.push({ type: 'text', content: text.slice(lastIndex) });
  }
  return blocks;
}

function mapCodeLanguage(lang: string): SupportedLanguage {
  if (lang === 'c') return 'c';
  if (lang === 'cpp' || lang === 'c++' || lang === 'cxx') return 'cpp';
  if (lang === 'java') return 'java';
  if (lang === 'js' || lang === 'javascript' || lang === 'node') return 'javascript';
  return 'python';
}

function renderInline(line: string) {
  const parts = line.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800/90 text-indigo-700 dark:text-indigo-300 font-mono text-[0.85em]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900 dark:text-slate-50">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function CodeBlockCard({
  language,
  code,
  onOpenCode,
}: {
  language: string;
  code: string;
  onOpenCode?: (code: string, lang: SupportedLanguage) => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const ok = await copyToClipboard(code);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="my-3 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100">
      <div className="flex items-center justify-between px-3.5 py-2 bg-slate-900 border-b border-slate-800 text-xs text-slate-400">
        <span className="font-mono">{language || 'code'}</span>
        <div className="flex items-center gap-3">
          {onOpenCode && (
            <button
              type="button"
              onClick={() => onOpenCode(code, mapCodeLanguage(language))}
              className="inline-flex items-center gap-1 text-xs text-indigo-300 hover:text-indigo-200 transition-colors whitespace-nowrap"
            >
              <Code2 className="w-3.5 h-3.5" />
              Open in Studio
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white transition-colors whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>
      <pre className="p-3.5 overflow-x-auto text-xs leading-relaxed font-mono">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function MarkdownView({ content, onOpenCode }: MarkdownViewProps) {
  const blocks = parseBlocks(content);

  return (
    <div className="space-y-2 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
      {blocks.map((block, index) => {
        if (block.type === 'code') {
          return (
            <CodeBlockCard
              key={index}
              language={block.language}
              code={block.code}
              onOpenCode={onOpenCode}
            />
          );
        }

        const lines = block.content.split('\n');
        return (
          <div key={index} className="space-y-1.5">
            {lines.map((rawLine, li) => {
              const line = rawLine.trim();
              if (!line) return null;
              if (line.startsWith('### ')) {
                return (
                  <h4 key={li} className="font-display font-semibold text-sm text-slate-900 dark:text-white pt-1.5">
                    {renderInline(line.slice(4))}
                  </h4>
                );
              }
              if (line.startsWith('## ')) {
                return (
                  <h3 key={li} className="font-display font-semibold text-base text-slate-900 dark:text-white pt-2">
                    {renderInline(line.slice(3))}
                  </h3>
                );
              }
              if (line.startsWith('- ') || line.startsWith('* ')) {
                return (
                  <div key={li} className="flex gap-2 pl-2">
                    <span className="text-slate-400 select-none">•</span>
                    <span>{renderInline(line.slice(2))}</span>
                  </div>
                );
              }
              return <p key={li}>{renderInline(line)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}
