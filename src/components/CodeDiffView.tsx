import { useEffect, useRef } from 'react';
import { getLanguageMeta } from '../lib/languages';
import { monaco } from '../lib/monacoSetup';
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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const diffEditorRef = useRef<monaco.editor.IStandaloneDiffEditor | null>(null);
  const originalModelRef = useRef<monaco.editor.ITextModel | null>(null);
  const modifiedModelRef = useRef<monaco.editor.ITextModel | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const origModel = monaco.editor.createModel(original, langMeta.monacoId);
    const modModel = monaco.editor.createModel(modified, langMeta.monacoId);
    const diffEditor = monaco.editor.createDiffEditor(container, {
      readOnly: true,
      renderSideBySide: true,
      minimap: { enabled: false },
      fontSize: 13,
      fontFamily: "'JetBrains Mono', monospace",
      scrollBeyondLastLine: false,
      automaticLayout: true,
      theme: theme === 'dark' ? 'codeloop-dark' : 'codeloop-light',
    });

    diffEditor.setModel({ original: origModel, modified: modModel });
    diffEditorRef.current = diffEditor;
    originalModelRef.current = origModel;
    modifiedModelRef.current = modModel;

    return () => {
      // Strictly reset DiffEditor model BEFORE disposing models to prevent
      // "TextModel got disposed before DiffEditorWidget model got reset"
      diffEditor.setModel(null);
      diffEditor.dispose();
      origModel.dispose();
      modModel.dispose();
      diffEditorRef.current = null;
      originalModelRef.current = null;
      modifiedModelRef.current = null;
    };
    // Mount once per component instance; reactive prop updates are handled below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const origModel = originalModelRef.current;
    const modModel = modifiedModelRef.current;
    if (origModel && !origModel.isDisposed() && origModel.getValue() !== original) {
      origModel.setValue(original);
    }
    if (modModel && !modModel.isDisposed() && modModel.getValue() !== modified) {
      modModel.setValue(modified);
    }
  }, [original, modified]);

  useEffect(() => {
    const origModel = originalModelRef.current;
    const modModel = modifiedModelRef.current;
    if (origModel && !origModel.isDisposed()) {
      monaco.editor.setModelLanguage(origModel, langMeta.monacoId);
    }
    if (modModel && !modModel.isDisposed()) {
      monaco.editor.setModelLanguage(modModel, langMeta.monacoId);
    }
  }, [langMeta.monacoId]);

  useEffect(() => {
    monaco.editor.setTheme(theme === 'dark' ? 'codeloop-dark' : 'codeloop-light');
  }, [theme]);

  return (
    <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0A101E]">
      <div className="grid grid-cols-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0E1525] text-xs font-medium text-slate-600 dark:text-slate-300">
        <div className="px-4 py-2 border-r border-slate-200 dark:border-slate-800 truncate">{originalLabel}</div>
        <div className="px-4 py-2 truncate">{modifiedLabel}</div>
      </div>
      <div ref={containerRef} style={{ height }} className="w-full" />
    </div>
  );
}
