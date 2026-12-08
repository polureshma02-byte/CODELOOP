import { DiffEditor } from '@monaco-editor/react';
import { getLanguageMeta } from '../lib/languages';
import type { SupportedLanguage } from '../types';

interface CodeDiffViewProps {
  original: string;
  modified: string;
  language: SupportedLanguage;
  theme: 'light' | 'dark';
  originalLabel?: string;
  modifiedLabel?: string;
  height?: string;
}

export function CodeDiffView({
  original,
  modified,
  language,
  theme,
  originalLabel = 'Original',
  modifiedLabel = 'Updated',
  height = '360px',
}: CodeDiffViewProps) {
  const langMeta = getLanguageMeta(language);

  return (
    <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A101E]">
      <div className="grid grid-cols-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0E1525] text-xs font-medium text-slate-600 dark:text-slate-300">
        <div className="px-4 py-2 border-r border-slate-200 dark:border-slate-800 truncate">{originalLabel}</div>
        <div className="px-4 py-2 truncate">{modifiedLabel}</div>
      </div>
      <DiffEditor
        height={height}
        language={langMeta.monacoId}
        original={original}
        modified={modified}
        theme={theme === 'dark' ? 'vs-dark' : 'light'}
        options={{
          readOnly: true,
          renderSideBySide: true,
          minimap: { enabled: false },
          fontSize: 13,
          fontFamily: "'JetBrains Mono', monospace",
          scrollBeyondLastLine: false,
          automaticLayout: true,
        }}
      />
    </div>
  );
}
