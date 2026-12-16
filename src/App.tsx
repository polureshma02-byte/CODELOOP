import { Code2, Menu, Moon, Sun, Target, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AiAssistantView } from './components/AiAssistantView';
import { CodeDebuggerView } from './components/CodeDebuggerView';
import { CodeEvaluatorView } from './components/CodeEvaluatorView';
import { CodeExplainerView } from './components/CodeExplainerView';
import { CodeGeneratorView } from './components/CodeGeneratorView';
import { CodeHistoryView } from './components/CodeHistoryView';
import { CodeOptimizerView } from './components/CodeOptimizerView';
import { ComplexityAnalyzerView } from './components/ComplexityAnalyzerView';
import { DashboardView } from './components/DashboardView';
import { DatabaseLoginsView } from './components/DatabaseLoginsView';
import { DemoLimitModal } from './components/DemoLimitModal';
import { LandingPageView } from './components/LandingPageView';
import { PracticeView } from './components/PracticeView';
import { SettingsView } from './components/SettingsView';
import { TestGeneratorView } from './components/TestGeneratorView';
import { ToastContainer, type ToastItem } from './components/Toast';
import { UnifiedWorkspaceView } from './components/UnifiedWorkspaceView';
import { api, setAuthErrorListener, setAuthToken, setDemoQuotaListeners } from './lib/api';
import { getLanguageMeta } from './lib/languages';
import type { EditorTab, NavSection, ProgramRecord, SupportedLanguage, UserProfile } from './types';

const TOP_NAV_ITEMS: { id: NavSection; label: string }[] = [
  { id: 'studio', label: 'Workspace' },
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'history', label: 'History' },
  { id: 'logins', label: 'Logins' },
  { id: 'settings', label: 'Settings' },
];

function makeInitialTab(language: SupportedLanguage = 'python'): EditorTab {
  const meta = getLanguageMeta(language);
  return {
    id: crypto.randomUUID(),
    title: language === 'python' ? 'main.py' : `main.${meta.extension}`,
    language,
    code: meta.starterCode,
    stdin: meta.starterStdin,
    dirty: false,
  };
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('codeloop-theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Ignore storage access failures
    }
    return 'dark';
  });

  const [user, setUser] = useState<UserProfile | null>(null);
  const [section, setSection] = useState<NavSection>('studio');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [demoModalReason, setDemoModalReason] = useState<string | undefined>(undefined);

  const [tabs, setTabs] = useState<EditorTab[]>(() => [makeInitialTab('python')]);
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0].id);

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('codeloop-theme', theme);
    } catch {
      // Ignore storage failures
    }
  }, [theme]);

  const notify = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    setDemoQuotaListeners({
      onUsageUpdated: (used) => {
        setUser((prev) => (prev && prev.isDemo ? { ...prev, demoRunsUsed: used } : prev));
      },
      onLimitReached: (msg) => {
        setDemoModalReason(msg);
        setDemoModalOpen(true);
      },
    });
    setAuthErrorListener((msg) => {
      setAuthToken(null);
      setUser(null);
      notify('error', msg || 'Your session expired. Please sign in again.');
    });
    return () => {
      setDemoQuotaListeners({});
      setAuthErrorListener(null);
    };
  }, [notify]);

  const handleAuthenticated = (
    token: string,
    loggedInUser: UserProfile,
    preferredLanguage?: SupportedLanguage
  ) => {
    setAuthToken(token);
    setUser(loggedInUser);
    const starter = makeInitialTab(preferredLanguage || loggedInUser.defaultLanguage);
    setTabs([starter]);
    setActiveTabId(starter.id);
    // Land directly into the clean split-pane CodeLoop IDE just like the reference screenshots
    setSection('studio');
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setSection('studio');
    notify('info', 'Signed out of Codeloop.');
  };

  const handleUpgradedFromDemo = (token: string, upgradedUser: UserProfile) => {
    setAuthToken(token);
    setUser(upgradedUser);
    setDemoModalOpen(false);
    setDemoModalReason(undefined);
  };

  const handleAddTab = () => {
    if (user?.isDemo && (tabs.length >= 2 || (user.demoRunsUsed ?? 0) >= (user.demoLimit ?? 2))) {
      setDemoModalReason('Demo mode is limited to 2 codes. Please sign up for a free account to open more code tabs.');
      setDemoModalOpen(true);
      return;
    }
    const lang = user?.defaultLanguage || 'python';
    const meta = getLanguageMeta(lang);
    const newTab: EditorTab = {
      id: crypto.randomUUID(),
      title: `untitled_${tabs.length + 1}.${meta.extension}`,
      language: lang,
      code: '',
      stdin: '',
      dirty: false,
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newTab.id);
  };

  const handleCloseTab = (id: string) => {
    setTabs((prev) => {
      if (prev.length <= 1) return prev;
      const filtered = prev.filter((t) => t.id !== id);
      if (activeTabId === id) {
        setActiveTabId(filtered[filtered.length - 1].id);
      }
      return filtered;
    });
  };

  const handleUpdateTab = (id: string, patch: Partial<EditorTab>) => {
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const openPayloadInStudio = (payload: {
    title: string;
    language: SupportedLanguage;
    code: string;
    stdin?: string;
    programId?: number;
  }) => {
    const existing = payload.programId
      ? tabs.find((t) => t.programId === payload.programId)
      : undefined;
    if (existing) {
      setActiveTabId(existing.id);
      setSection('studio');
      return;
    }

    const tab: EditorTab = {
      id: crypto.randomUUID(),
      programId: payload.programId,
      title: payload.title,
      language: payload.language,
      code: payload.code,
      stdin: payload.stdin ?? '',
      dirty: !payload.programId,
    };
    setTabs((prev) => [...prev, tab]);
    setActiveTabId(tab.id);
    setSection('studio');
  };

  const handleOpenProgramRecord = (prog: ProgramRecord) => {
    openPayloadInStudio({
      programId: prog.id,
      title: prog.title,
      language: prog.language,
      code: prog.code,
      stdin: prog.stdin,
    });
  };

  const handleOpenProgramById = async (programId: number) => {
    try {
      const res = await api.getPrograms();
      const found = res.programs.find((p) => p.id === programId);
      if (found) handleOpenProgramRecord(found);
      else notify('error', 'Program could not be found.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to open program.');
    }
  };

  const handleApplyCodeToActiveStudio = (updatedCode: string, language: SupportedLanguage) => {
    handleUpdateTab(activeTab.id, { code: updatedCode, language, dirty: true });
    setSection('studio');
  };

  const handleNavigate = (target: NavSection) => {
    setSection(target);
    setMobileMenuOpen(false);
  };

  if (!user) {
    return (
      <>
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <LandingPageView
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onAuthenticated={handleAuthenticated}
          notify={notify}
        />
      </>
    );
  }

  const displayName = user.email.includes('@') ? user.email.split('@')[0] : user.name.split(' ')[0];

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F7FD] dark:bg-[#050608] text-slate-900 dark:text-zinc-100">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <DemoLimitModal
        open={demoModalOpen}
        reason={demoModalReason}
        onClose={() => setDemoModalOpen(false)}
        onUpgraded={handleUpgradedFromDemo}
        notify={notify}
      />

      {/* CLEAN TOP BAR (matching image_483a9565 & image_419338af) */}
      <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 bg-white/95 dark:bg-[#090A0D]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-zinc-800/90 flex items-center justify-between gap-4">
        {/* Left: Brand + Clean Nav Links */}
        <div className="flex items-center gap-6 min-w-0">
          <button
            type="button"
            onClick={() => handleNavigate('studio')}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg"
          >
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-blue-700 dark:from-zinc-200 dark:to-zinc-300 flex items-center justify-center text-white dark:text-zinc-950 shadow-xs">
              <Code2 className="w-4 h-4" />
            </span>
            <span className="font-display font-extrabold text-lg tracking-tight text-slate-950 dark:text-white">
              Codeloop
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-5 text-xs font-medium text-slate-600 dark:text-zinc-400">
            {TOP_NAV_ITEMS.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-blue-600 dark:text-white font-semibold'
                      : 'hover:text-slate-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Greeting / Demo Counter · Practice · Sign out · Theme Toggle */}
        <div className="flex items-center gap-2.5 shrink-0">
          {user.isDemo ? (
            <button
              type="button"
              onClick={() => {
                setDemoModalReason('Sign up for a free account to unlock unlimited code runs, saved history, and full practice tracking.');
                setDemoModalOpen(true);
              }}
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 hover:underline whitespace-nowrap mr-1 tabular-nums"
            >
              Demo: {Math.max(0, (user.demoLimit ?? 2) - (user.demoRunsUsed ?? 0))}/{user.demoLimit ?? 2} codes left · Sign up
            </button>
          ) : (
            <span className="hidden xl:inline text-xs text-slate-500 dark:text-zinc-400 whitespace-nowrap mr-1">
              Hi, {displayName}
            </span>
          )}

          <button
            type="button"
            onClick={() => handleNavigate('practice')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              section === 'practice'
                ? 'bg-blue-700 text-white dark:bg-white dark:text-zinc-950'
                : 'bg-blue-600 hover:bg-blue-700 text-white dark:bg-zinc-200 dark:hover:bg-white dark:text-zinc-950'
            }`}
          >
            <Target className="w-3.5 h-3.5" />
            Practice
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="hidden sm:inline-flex items-center px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#111319] hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-semibold text-slate-800 dark:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
          >
            Sign out
          </button>

          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="w-9 h-9 rounded-full border border-slate-200 dark:border-zinc-700 bg-white dark:bg-[#111319] hover:border-blue-400 dark:hover:border-zinc-500 flex items-center justify-center shadow-xs transition-colors shrink-0"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-amber-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="md:hidden p-2 rounded-xl border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-300"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Mobile Nav Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-b border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#0B0C10] px-4 py-3 flex flex-wrap items-center gap-2">
          {TOP_NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                section === item.id
                  ? 'bg-blue-600 text-white dark:bg-zinc-200 dark:text-zinc-950'
                  : 'text-slate-600 dark:text-zinc-300'
              }`}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={handleLogout}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400"
          >
            Sign out
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 p-3.5 sm:p-5 max-w-[1600px] w-full mx-auto">
        {section === 'studio' && (
          <UnifiedWorkspaceView
            tabs={tabs}
            activeTabId={activeTab.id}
            onSelectTab={setActiveTabId}
            onAddTab={handleAddTab}
            onCloseTab={handleCloseTab}
            onUpdateTab={handleUpdateTab}
            user={user}
            theme={theme}
            notify={notify}
          />
        )}

        {section === 'dashboard' && (
          <div className="max-w-7xl mx-auto py-2">
            <DashboardView
              user={user}
              theme={theme}
              onNavigate={handleNavigate}
              onOpenProgram={handleOpenProgramById}
            />
          </div>
        )}

        {section === 'generator' && (
          <div className="max-w-6xl mx-auto py-2">
            <CodeGeneratorView
              theme={theme}
              defaultLanguage={user.defaultLanguage}
              onOpenInStudio={openPayloadInStudio}
              onExplainCode={(payload) => {
                openPayloadInStudio(payload);
                setSection('explainer');
              }}
              notify={notify}
            />
          </div>
        )}

        {section === 'explainer' && (
          <div className="max-w-6xl mx-auto py-2">
            <CodeExplainerView
              activeCode={activeTab.code}
              activeLanguage={activeTab.language}
              onSyncFromStudio={() => ({ code: activeTab.code, language: activeTab.language })}
              notify={notify}
            />
          </div>
        )}

        {section === 'debugger' && (
          <div className="max-w-6xl mx-auto py-2">
            <CodeDebuggerView
              activeCode={activeTab.code}
              activeLanguage={activeTab.language}
              activeStdin={activeTab.stdin}
              activeProgramId={activeTab.programId}
              theme={theme}
              onSyncFromStudio={() => ({
                code: activeTab.code,
                language: activeTab.language,
                stdin: activeTab.stdin,
              })}
              onApplyFixToStudio={handleApplyCodeToActiveStudio}
              notify={notify}
            />
          </div>
        )}

        {section === 'evaluator' && (
          <div className="max-w-6xl mx-auto py-2">
            <CodeEvaluatorView
              activeCode={activeTab.code}
              activeLanguage={activeTab.language}
              activeProgramId={activeTab.programId}
              onSyncFromStudio={() => ({ code: activeTab.code, language: activeTab.language })}
              notify={notify}
            />
          </div>
        )}

        {section === 'tests' && (
          <div className="max-w-6xl mx-auto py-2">
            <TestGeneratorView
              activeCode={activeTab.code}
              activeLanguage={activeTab.language}
              onSyncFromStudio={() => ({ code: activeTab.code, language: activeTab.language })}
              notify={notify}
            />
          </div>
        )}

        {section === 'optimizer' && (
          <div className="max-w-6xl mx-auto py-2">
            <CodeOptimizerView
              activeCode={activeTab.code}
              activeLanguage={activeTab.language}
              theme={theme}
              onSyncFromStudio={() => ({ code: activeTab.code, language: activeTab.language })}
              onApplyToStudio={handleApplyCodeToActiveStudio}
              notify={notify}
            />
          </div>
        )}

        {section === 'complexity' && (
          <div className="max-w-6xl mx-auto py-2">
            <ComplexityAnalyzerView
              activeCode={activeTab.code}
              activeLanguage={activeTab.language}
              onSyncFromStudio={() => ({ code: activeTab.code, language: activeTab.language })}
              notify={notify}
            />
          </div>
        )}

        {section === 'assistant' && (
          <div className="max-w-5xl mx-auto py-2">
            <AiAssistantView
              activeCode={activeTab.code}
              activeLanguage={activeTab.language}
              onOpenCodeInStudio={(code, language) =>
                openPayloadInStudio({ title: 'Mentor Snippet', language, code })
              }
              notify={notify}
            />
          </div>
        )}

        {section === 'history' && (
          <div className="max-w-6xl mx-auto py-2">
            <CodeHistoryView
              theme={theme}
              onOpenProgram={handleOpenProgramRecord}
              onOpenExecution={(ex) =>
                openPayloadInStudio({
                  title: `run_${ex.id}.${getLanguageMeta(ex.language).extension}`,
                  language: ex.language,
                  code: ex.code,
                  stdin: ex.stdin,
                })
              }
              notify={notify}
            />
          </div>
        )}

        {section === 'practice' && (
          <div className="max-w-7xl mx-auto py-2">
            <PracticeView
              theme={theme}
              defaultLanguage={user.defaultLanguage}
              onOpenInStudio={openPayloadInStudio}
              notify={notify}
            />
          </div>
        )}

        {section === 'logins' && (
          <div className="max-w-6xl mx-auto py-2">
            <DatabaseLoginsView notify={notify} />
          </div>
        )}

        {section === 'settings' && (
          <div className="max-w-5xl mx-auto py-2">
            <SettingsView
              user={user}
              theme={theme}
              onSetTheme={setTheme}
              onUserUpdated={setUser}
              onLogout={handleLogout}
              notify={notify}
            />
          </div>
        )}
      </main>
    </div>
  );
}
