import Editor from '@monaco-editor/react';
import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  Eye,
  HelpCircle,
  Loader2,
  Play,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { getLanguageMeta, LANGUAGES } from '../lib/languages';
import type {
  PracticeChallenge,
  PracticeProgress,
  PracticeQuiz,
  SupportedLanguage,
  TestRunResult,
} from '../types';

type LevelNumber = 1 | 2 | 3 | 4 | 5;
type LevelFilter = 'All' | LevelNumber;

const LEVELS: { level: LevelNumber; name: string; track: string }[] = [
  { level: 1, name: 'Foundations', track: 'Beginner' },
  { level: 2, name: 'Strings & Logic', track: 'Beginner' },
  { level: 3, name: 'Data Structures', track: 'Intermediate' },
  { level: 4, name: 'Algorithms & DP', track: 'Intermediate' },
  { level: 5, name: 'Mastery & Interviews', track: 'Advanced' },
];

interface PracticeViewProps {
  theme: 'light' | 'dark';
  defaultLanguage: SupportedLanguage;
  onOpenInStudio: (payload: { title: string; language: SupportedLanguage; code: string; stdin?: string }) => void;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function PracticeView({ theme, defaultLanguage, onOpenInStudio, notify }: PracticeViewProps) {
  const [challenges, setChallenges] = useState<PracticeChallenge[]>([]);
  const [quizzes, setQuizzes] = useState<PracticeQuiz[]>([]);
  const [progress, setProgress] = useState<PracticeProgress | null>(null);
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState<'challenges' | 'quizzes'>('challenges');
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Active challenge runner state
  const [selectedChallenge, setSelectedChallenge] = useState<PracticeChallenge | null>(null);
  const [challengeLang, setChallengeLang] = useState<SupportedLanguage>(defaultLanguage);
  const [challengeCode, setChallengeCode] = useState('');
  const [showHints, setShowHints] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [submittingChallenge, setSubmittingChallenge] = useState(false);
  const [challengeResults, setChallengeResults] = useState<{
    compiled: boolean;
    compileError: string;
    results: TestRunResult[];
    passedCount: number;
    totalCount: number;
    allPassed: boolean;
  } | null>(null);

  // Active quiz state
  const [selectedQuiz, setSelectedQuiz] = useState<PracticeQuiz | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [quizReview, setQuizReview] = useState<{
    score: number;
    total: number;
    review: { questionId: string; chosenIndex: number; correctIndex: number; correct: boolean; explanation: string }[];
  } | null>(null);
  const [submittingQuiz, setSubmittingQuiz] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [itemsRes, progRes] = await Promise.all([api.getPracticeItems(), api.getPracticeProgress()]);
      setChallenges(itemsRes.challenges);
      setQuizzes(itemsRes.quizzes);
      setProgress(progRes);
      if (itemsRes.challenges.length > 0 && !selectedChallenge) {
        const first = itemsRes.challenges[0];
        setSelectedChallenge(first);
        setChallengeCode(first.starterCode[defaultLanguage]);
      }
      if (itemsRes.quizzes.length > 0 && !selectedQuiz) {
        setSelectedQuiz(itemsRes.quizzes[0]);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load practice hub.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSelectChallenge = (ch: PracticeChallenge, langOverride?: SupportedLanguage) => {
    const lang = langOverride ?? challengeLang;
    setSelectedChallenge(ch);
    setChallengeCode(ch.starterCode[lang]);
    setChallengeResults(null);
    setShowHints(false);
    setShowSolution(false);
  };

  const handleChallengeLangChange = (newLang: SupportedLanguage) => {
    setChallengeLang(newLang);
    if (selectedChallenge) {
      setChallengeCode(selectedChallenge.starterCode[newLang]);
      setChallengeResults(null);
    }
  };

  const handleSelectLevel = (nextLevel: LevelFilter) => {
    setLevelFilter(nextLevel);
    const matchingChallenges =
      nextLevel === 'All' ? challenges : challenges.filter((c) => c.level === nextLevel);
    if (matchingChallenges.length > 0 && (!selectedChallenge || !matchingChallenges.some((c) => c.id === selectedChallenge.id))) {
      handleSelectChallenge(matchingChallenges[0]);
    }
    const matchingQuizzes =
      nextLevel === 'All' ? quizzes : quizzes.filter((q) => q.level === nextLevel);
    if (matchingQuizzes.length > 0 && (!selectedQuiz || !matchingQuizzes.some((q) => q.id === selectedQuiz.id))) {
      setSelectedQuiz(matchingQuizzes[0]);
      setQuizAnswers({});
      setQuizReview(null);
    }
  };

  const handleSubmitChallenge = async () => {
    if (!selectedChallenge) return;
    setSubmittingChallenge(true);
    try {
      const res = await api.submitChallenge({
        challengeId: selectedChallenge.id,
        language: challengeLang,
        code: challengeCode,
      });
      setChallengeResults(res);
      if (res.allPassed) {
        notify('success', `All ${res.totalCount} test cases passed! Challenge completed.`);
        const updatedProg = await api.getPracticeProgress();
        setProgress(updatedProg);
      } else {
        notify('info', `Passed ${res.passedCount}/${res.totalCount} test cases.`);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmittingChallenge(false);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!selectedQuiz) return;
    setSubmittingQuiz(true);
    try {
      const res = await api.submitQuiz({ quizId: selectedQuiz.id, answers: quizAnswers });
      setQuizReview(res);
      notify('success', `Quiz graded: ${res.score} / ${res.total} correct.`);
      const updatedProg = await api.getPracticeProgress();
      setProgress(updatedProg);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to grade quiz.');
    } finally {
      setSubmittingQuiz(false);
    }
  };

  const completedSet = useMemo(
    () => new Set(progress?.completedChallengeIds ?? []),
    [progress?.completedChallengeIds],
  );

  const levelStats = useMemo(() => {
    const map: Record<LevelNumber, { total: number; solved: number }> = {
      1: { total: 0, solved: 0 },
      2: { total: 0, solved: 0 },
      3: { total: 0, solved: 0 },
      4: { total: 0, solved: 0 },
      5: { total: 0, solved: 0 },
    };
    for (const ch of challenges) {
      const lvl = (ch.level ?? 1) as LevelNumber;
      if (map[lvl]) {
        map[lvl].total += 1;
        if (completedSet.has(ch.id)) {
          map[lvl].solved += 1;
        }
      }
    }
    return map;
  }, [challenges, completedSet]);

  const totalSolved = useMemo(
    () => challenges.filter((c) => completedSet.has(c.id)).length,
    [challenges, completedSet],
  );

  const filteredChallenges = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return challenges.filter((c) => {
      if (levelFilter !== 'All' && c.level !== levelFilter) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        c.levelName.toLowerCase().includes(q) ||
        `level ${c.level}`.includes(q)
      );
    });
  }, [challenges, levelFilter, searchQuery]);

  const filteredQuizzes = useMemo(
    () => (levelFilter === 'All' ? quizzes : quizzes.filter((q) => q.level === levelFilter)),
    [quizzes, levelFilter],
  );

  const activeChallengeIndex = selectedChallenge
    ? filteredChallenges.findIndex((c) => c.id === selectedChallenge.id)
    : -1;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">Learning &amp; Practice</p>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
            5-Level Coding Curriculum &amp; Quizzes
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Progress from Level 1 Foundations to Level 5 Interview Mastery across {challenges.length || 25} judged programs and {quizzes.length || 5} level quizzes.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0A101E] border border-slate-200/70 dark:border-slate-800">
          {(['challenges', 'quizzes'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === t
                  ? 'bg-white dark:bg-[#16213A] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {t === 'challenges' ? `Coding Programs (${challenges.length || 25})` : `Level Quizzes (${quizzes.length || 5})`}
            </button>
          ))}
        </div>
      </div>

      {/* 5-Level Navigation Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <button
          type="button"
          onClick={() => handleSelectLevel('All')}
          className={`text-left p-3.5 rounded-xl border transition-colors flex flex-col justify-between gap-2 ${
            levelFilter === 'All'
              ? 'bg-white dark:bg-[#131C31] border-indigo-500 shadow-sm'
              : 'bg-white/80 dark:bg-[#0E1525] border-slate-200 dark:border-slate-800 hover:border-indigo-400'
          }`}
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
              All Levels
            </p>
            <p className="font-display text-sm font-bold text-slate-900 dark:text-white mt-0.5 truncate">
              Full Track
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              <span>{totalSolved}/{challenges.length} solved</span>
              <span>{challenges.length > 0 ? Math.round((totalSolved / challenges.length) * 100) : 0}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400 transition-all"
                style={{ width: `${challenges.length > 0 ? (totalSolved / challenges.length) * 100 : 0}%` }}
              />
            </div>
          </div>
        </button>

        {LEVELS.map((lvl) => {
          const stat = levelStats[lvl.level];
          const pct = stat.total > 0 ? (stat.solved / stat.total) * 100 : 0;
          const isComplete = stat.total > 0 && stat.solved === stat.total;
          const active = levelFilter === lvl.level;
          return (
            <button
              key={lvl.level}
              type="button"
              onClick={() => handleSelectLevel(lvl.level)}
              className={`text-left p-3.5 rounded-xl border transition-colors flex flex-col justify-between gap-2 ${
                active
                  ? 'bg-white dark:bg-[#131C31] border-indigo-500 shadow-sm'
                  : 'bg-white/80 dark:bg-[#0E1525] border-slate-200 dark:border-slate-800 hover:border-indigo-400'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Level {lvl.level}
                  </span>
                  {isComplete && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
                </div>
                <p className="font-display text-sm font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                  {lvl.name}
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <span>{stat.solved}/{stat.total} solved</span>
                  <span>{lvl.track}</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      isComplete ? 'bg-emerald-500' : 'bg-indigo-600 dark:bg-indigo-400'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Achievement Badges strip */}
      {progress && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {progress.badges.map((badge) => (
            <div
              key={badge.id}
              className={`surface-card p-4 flex items-start gap-3 ${
                badge.earned ? '' : 'opacity-60'
              }`}
            >
              <Award
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  badge.earned ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400'
                }`}
              />
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  {badge.title}{' '}
                  <span className="font-normal text-slate-500 dark:text-slate-400">
                    · {badge.earned ? 'Unlocked' : 'Locked'}
                  </span>
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{badge.description}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {loading ? (
        <div className="surface-card p-8 animate-pulse h-64" />
      ) : tab === 'challenges' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Challenge list with search */}
          <div className="xl:col-span-4 space-y-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${levelFilter === 'All' ? 'all 25' : `Level ${levelFilter}`} programs...`}
                className="w-full pl-9 pr-8 py-2 rounded-lg bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="space-y-2 max-h-[680px] overflow-y-auto pr-1">
              {filteredChallenges.length === 0 ? (
                <div className="surface-card p-5 text-center space-y-2">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No programs match &ldquo;{searchQuery}&rdquo;.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    Clear search
                  </button>
                </div>
              ) : (
                filteredChallenges.map((ch, idx) => {
                  const solved = completedSet.has(ch.id);
                  const active = selectedChallenge?.id === ch.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => handleSelectChallenge(ch)}
                      className={`w-full text-left p-3.5 rounded-xl border transition-colors space-y-1 ${
                        active
                          ? 'bg-white dark:bg-[#131C31] border-indigo-500 shadow-sm'
                          : 'bg-white/80 dark:bg-[#0E1525] border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                          <span className="font-mono tabular-nums text-xs text-slate-400 mr-1.5">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          {ch.title}
                        </span>
                        {solved && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Level {ch.level} · {ch.levelName} · {ch.category}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Challenge workspace */}
          {selectedChallenge && (
            <div className="xl:col-span-8 space-y-4">
              <div className="surface-card p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      <span>Level {selectedChallenge.level} · {selectedChallenge.levelName}</span>
                      {completedSet.has(selectedChallenge.id) && (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Solved
                        </span>
                      )}
                    </div>
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                      {selectedChallenge.title}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {selectedChallenge.difficulty} · {selectedChallenge.category} · {selectedChallenge.testCases.length} judge test cases
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {activeChallengeIndex >= 0 && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label="Previous program"
                          disabled={activeChallengeIndex <= 0}
                          onClick={() => handleSelectChallenge(filteredChallenges[activeChallengeIndex - 1])}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400 disabled:opacity-40"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Next program"
                          disabled={activeChallengeIndex >= filteredChallenges.length - 1}
                          onClick={() => handleSelectChallenge(filteredChallenges[activeChallengeIndex + 1])}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-indigo-400 disabled:opacity-40"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onOpenInStudio({
                          title: selectedChallenge.title,
                          language: challengeLang,
                          code: challengeCode,
                          stdin: selectedChallenge.testCases[0]?.input,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400 whitespace-nowrap"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      Open in Studio
                    </button>
                  </div>
                </div>

                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {selectedChallenge.description}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="surface-subtle p-3 space-y-1">
                    <p className="font-semibold text-slate-700 dark:text-slate-300">Input Format</p>
                    <p className="text-slate-600 dark:text-slate-400 whitespace-pre-line">
                      {selectedChallenge.inputFormat}
                    </p>
                  </div>
                  <div className="surface-subtle p-3 space-y-1">
                    <p className="font-semibold text-slate-700 dark:text-slate-300">Output &amp; Constraints</p>
                    <p className="text-slate-600 dark:text-slate-400">{selectedChallenge.outputFormat}</p>
                    <p className="font-mono text-[11px] text-slate-500">{selectedChallenge.constraints}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowHints((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400"
                  >
                    <HelpCircle className="w-3.5 h-3.5 text-indigo-500" />
                    {showHints ? 'Hide Hints' : `Show Hints (${selectedChallenge.hints.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSolution((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400"
                  >
                    <Eye className="w-3.5 h-3.5 text-indigo-500" />
                    {showSolution ? 'Hide Solution' : 'Reveal Solution Explanation'}
                  </button>
                </div>

                {showHints && (
                  <div className="surface-subtle p-4 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                    <p className="font-semibold text-indigo-600 dark:text-indigo-400">Hints</p>
                    <ul className="list-disc pl-4 space-y-1">
                      {selectedChallenge.hints.map((h, i) => (
                        <li key={i}>{h}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {showSolution && (
                  <div className="surface-subtle p-4 space-y-2.5 text-xs">
                    <p className="font-semibold text-slate-900 dark:text-white">Solution Approach</p>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      {selectedChallenge.solutionExplanation}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setChallengeCode(selectedChallenge.solutionCode[challengeLang]);
                        notify('info', 'Reference solution loaded into editor.');
                      }}
                      className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline"
                    >
                      Load reference solution into editor
                    </button>
                  </div>
                )}
              </div>

              {/* Editor + Submit */}
              <div className="surface-card overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                  <select
                    aria-label="Challenge language"
                    value={challengeLang}
                    onChange={(e) => handleChallengeLangChange(e.target.value as SupportedLanguage)}
                    className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.label}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={handleSubmitChallenge}
                    disabled={submittingChallenge}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    {submittingChallenge ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    Run Judge &amp; Submit
                  </button>
                </div>

                <div className="h-[320px]">
                  <Editor
                    height="100%"
                    language={getLanguageMeta(challengeLang).monacoId}
                    value={challengeCode}
                    onChange={(val) => setChallengeCode(val ?? '')}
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
              </div>

              {challengeResults && (
                <div className="surface-card p-5 space-y-3">
                  <div className="flex items-center justify-between text-sm font-semibold">
                    <span className={challengeResults.allPassed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                      {challengeResults.allPassed
                        ? 'Accepted — All test cases passed'
                        : !challengeResults.compiled
                          ? 'Compilation Error'
                          : `Partial Pass (${challengeResults.passedCount}/${challengeResults.totalCount})`}
                    </span>
                  </div>
                  {challengeResults.compileError && (
                    <pre className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 font-mono text-xs text-rose-700 dark:text-rose-300 whitespace-pre-wrap">
                      {challengeResults.compileError}
                    </pre>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {challengeResults.results.map((r) => (
                      <div key={r.id} className="surface-subtle p-3 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">{r.name}</span>
                          <span className={`inline-flex items-center gap-1 font-semibold ${r.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                            {r.passed ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                            {r.passed ? 'Pass' : 'Fail'}
                          </span>
                        </div>
                        <p className="font-mono text-[11px] text-slate-500 truncate">Expected: {r.expectedOutput}</p>
                        <p className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate">
                          Actual: {r.actualOutput || r.stderr || '(empty)'}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* MCQ Quizzes tab */
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-4 space-y-2.5">
            {filteredQuizzes.map((q) => {
              const savedScore = progress?.quizScores[q.id];
              const active = selectedQuiz?.id === q.id;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setSelectedQuiz(q);
                    setQuizAnswers({});
                    setQuizReview(null);
                  }}
                  className={`w-full text-left p-4 rounded-xl border transition-colors space-y-1 ${
                    active
                      ? 'bg-white dark:bg-[#131C31] border-indigo-500 shadow-sm'
                      : 'bg-white/80 dark:bg-[#0E1525] border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                  }`}
                >
                  <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">{q.title}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    Level {q.level} · {q.levelName} · {q.topic}
                    {savedScore ? ` · Best ${savedScore.score}/${savedScore.total}` : ''}
                  </p>
                </button>
              );
            })}
          </div>

          {selectedQuiz && (
            <div className="xl:col-span-8 surface-card p-6 space-y-6">
              <div>
                <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                  Level {selectedQuiz.level} · {selectedQuiz.levelName}
                </p>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                  {selectedQuiz.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {selectedQuiz.difficulty} · {selectedQuiz.topic} · {selectedQuiz.questions.length} questions
                </p>
              </div>

              <div className="space-y-6">
                {selectedQuiz.questions.map((q, qi) => {
                  const rev = quizReview?.review.find((r) => r.questionId === q.id);
                  return (
                    <div key={q.id} className="space-y-3 pb-5 border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {qi + 1}. {q.question}
                      </p>
                      {q.codeSnippet && (
                        <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto">
                          {q.codeSnippet}
                        </pre>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {q.options.map((opt, oi) => {
                          const selected = quizAnswers[q.id] === oi;
                          const isCorrectOption = rev && oi === rev.correctIndex;
                          const isWrongSelected = rev && selected && !rev.correct;
                          return (
                            <button
                              key={oi}
                              type="button"
                              onClick={() => setQuizAnswers((prev) => ({ ...prev, [q.id]: oi }))}
                              className={`text-left px-3.5 py-2.5 rounded-lg border text-xs transition-colors ${
                                isCorrectOption
                                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-semibold'
                                  : isWrongSelected
                                    ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
                                    : selected
                                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200 font-semibold'
                                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0A101E] text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                      {rev && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          <strong className={rev.correct ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                            {rev.correct ? 'Correct:' : 'Explanation:'}
                          </strong>{' '}
                          {rev.explanation}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-4 pt-2">
                {quizReview ? (
                  <p className="font-mono tabular-nums text-sm font-bold text-indigo-600 dark:text-indigo-400">
                    Score: {quizReview.score} / {quizReview.total}
                  </p>
                ) : (
                  <span className="text-xs text-slate-500">Select an answer for each question to submit.</span>
                )}
                <button
                  type="button"
                  onClick={handleSubmitQuiz}
                  disabled={submittingQuiz}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
                >
                  {submittingQuiz && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Submit Quiz
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
