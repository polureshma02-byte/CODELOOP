import { Code2, GitCompare, Loader2, Pencil, Search, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { getLanguageMeta, LANGUAGES } from '../lib/languages';
import type { ProgramRecord, ProgramVersion, SupportedLanguage } from '../types';
import { CodeDiffView } from './CodeDiffView';

interface CodeHistoryViewProps {
  theme: 'light' | 'dark';
  onOpenProgram: (program: ProgramRecord) => void;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function CodeHistoryView({ theme, onOpenProgram, notify }: CodeHistoryViewProps) {
  const [programs, setPrograms] = useState<ProgramRecord[]>([]);
  const [search, setSearch] = useState('');
  const [langFilter, setLangFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);

  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameText, setRenameText] = useState('');

  const [selectedForDiff, setSelectedForDiff] = useState<ProgramRecord | null>(null);
  const [versions, setVersions] = useState<ProgramVersion[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [leftVersionIdx, setLeftVersionIdx] = useState(1);
  const [rightVersionIdx, setRightVersionIdx] = useState(0);

  const loadPrograms = async (q = search, lang = langFilter) => {
    setLoading(true);
    try {
      const res = await api.getPrograms({ search: q || undefined, language: lang || undefined });
      setPrograms(res.programs);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load code history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPrograms();
  }, [langFilter]);

  const handleDelete = async (prog: ProgramRecord) => {
    try {
      await api.deleteProgram(prog.id);
      setPrograms((prev) => prev.filter((p) => p.id !== prog.id));
      if (selectedForDiff?.id === prog.id) setSelectedForDiff(null);
      notify('info', `Deleted "${prog.title}".`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleSaveRename = async (id: number) => {
    if (!renameText.trim()) return;
    try {
      const res = await api.updateProgram(id, { title: renameText.trim() });
      setPrograms((prev) => prev.map((p) => (p.id === id ? res.program : p)));
      setRenamingId(null);
      notify('success', 'Program renamed.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Rename failed.');
    }
  };

  const handleCompareVersions = async (prog: ProgramRecord) => {
    setSelectedForDiff(prog);
    setLoadingVersions(true);
    try {
      const res = await api.getProgramVersions(prog.id);
      setVersions(res.versions);
      setRightVersionIdx(0);
      setLeftVersionIdx(res.versions.length > 1 ? 1 : 0);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load version history.');
    } finally {
      setLoadingVersions(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">Code History</p>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
          Saved Programs, Reports &amp; Version Diffs
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Reopen previous solutions, inspect evaluation scores, rename or delete programs, and compare revisions side by side.
        </p>
      </div>

      {/* Filter bar */}
      <div className="surface-card p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') loadPrograms(search, langFilter);
            }}
            placeholder="Search by program title or source code..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <select
          aria-label="Filter by language"
          value={langFilter}
          onChange={(e) => setLangFilter(e.target.value)}
          className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
        >
          <option value="">All Languages</option>
          {LANGUAGES.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => loadPrograms(search, langFilter)}
          className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
        >
          Search
        </button>
      </div>

      {/* Version comparison drawer/panel */}
      {selectedForDiff && (
        <div className="surface-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Version Comparison — {selectedForDiff.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {versions.length} saved revision(s)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedForDiff(null)}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
              Close Diff
            </button>
          </div>

          {loadingVersions ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading version snapshots...
            </div>
          ) : versions.length === 0 ? (
            <p className="text-xs text-slate-500">No version snapshots recorded yet.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="flex items-center gap-2">
                  <span className="text-slate-500">Left (Older):</span>
                  <select
                    value={leftVersionIdx}
                    onChange={(e) => setLeftVersionIdx(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
                  >
                    {versions.map((v, i) => (
                      <option key={v.id} value={i}>
                        v{v.versionNumber} — {v.note} ({new Date(v.createdAt + 'Z').toLocaleDateString()})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-2">
                  <span className="text-slate-500">Right (Newer):</span>
                  <select
                    value={rightVersionIdx}
                    onChange={(e) => setRightVersionIdx(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
                  >
                    {versions.map((v, i) => (
                      <option key={v.id} value={i}>
                        v{v.versionNumber} — {v.note} ({new Date(v.createdAt + 'Z').toLocaleDateString()})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <CodeDiffView
                original={versions[leftVersionIdx]?.code ?? ''}
                modified={versions[rightVersionIdx]?.code ?? ''}
                language={selectedForDiff.language as SupportedLanguage}
                theme={theme}
                originalLabel={`v${versions[leftVersionIdx]?.versionNumber ?? 1} (${versions[leftVersionIdx]?.note ?? ''})`}
                modifiedLabel={`v${versions[rightVersionIdx]?.versionNumber ?? 1} (${versions[rightVersionIdx]?.note ?? ''})`}
                height="340px"
              />
            </>
          )}
        </div>
      )}

      {/* Programs table */}
      <div className="surface-card overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-12 bg-slate-100 dark:bg-slate-800/60 rounded-lg" />
            ))}
          </div>
        ) : programs.length === 0 ? (
          <div className="p-12 text-center space-y-2 text-sm text-slate-500 dark:text-slate-400">
            <p>No matching programs found.</p>
            <p className="text-xs">Save code in Code Studio to track versions, scores, and debug reports here.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {programs.map((prog) => (
              <div
                key={prog.id}
                className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-[#131C31]/70 transition-colors"
              >
                <div className="space-y-1.5 flex-1 min-w-0">
                  {renamingId === prog.id ? (
                    <div className="flex items-center gap-2 max-w-md">
                      <input
                        type="text"
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveRename(prog.id);
                        }}
                        className="flex-1 px-2.5 py-1 rounded-md bg-white dark:bg-[#0A101E] border border-indigo-400 text-sm text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveRename(prog.id)}
                        className="px-2.5 py-1 rounded-md bg-indigo-600 text-white text-xs font-semibold"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingId(null)}
                        className="text-xs text-slate-500"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {prog.title}
                    </h3>
                  )}

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono text-indigo-600 dark:text-indigo-400">
                      {getLanguageMeta(prog.language).label}
                    </span>
                    <span>·</span>
                    <span
                      className={
                        prog.lastCompileStatus === 'passed'
                          ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                          : prog.lastCompileStatus === 'failed'
                            ? 'text-rose-600 dark:text-rose-400 font-medium'
                            : ''
                      }
                    >
                      {prog.lastCompileStatus === 'passed'
                        ? 'Build Passed'
                        : prog.lastCompileStatus === 'failed'
                          ? 'Build Failed'
                          : 'Untested'}
                    </span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">
                      Score: {prog.lastScore !== null ? `${prog.lastScore}/100` : '—'}
                    </span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">{prog.versionCount ?? 1} version(s)</span>
                    <span>·</span>
                    <span>Updated {new Date(prog.updatedAt + 'Z').toLocaleDateString()}</span>
                  </div>

                  {prog.lastDebugReport && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 truncate max-w-2xl">
                      Last debug note: {prog.lastDebugReport}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenProgram(prog)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    <Code2 className="w-3.5 h-3.5" />
                    Reopen
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCompareVersions(prog)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131C31] text-slate-700 dark:text-slate-200 hover:border-indigo-400 text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    <GitCompare className="w-3.5 h-3.5" />
                    Compare
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingId(prog.id);
                      setRenameText(prog.title);
                    }}
                    title="Rename program"
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(prog)}
                    title="Delete program"
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
