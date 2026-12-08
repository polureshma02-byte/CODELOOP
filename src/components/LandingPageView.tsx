import {
  ArrowRight,
  Code2,
  Eye,
  EyeOff,
  Loader2,
  Moon,
  Play,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { getLanguageMeta, LANGUAGES } from '../lib/languages';
import type { SupportedLanguage, UserProfile } from '../types';

interface LandingPageViewProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onAuthenticated: (token: string, user: UserProfile, preferredLanguage?: SupportedLanguage) => void;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

type AuthMode = 'login' | 'register' | 'forgot';

const SIMPLE_STEPS = [
  {
    number: '01',
    title: 'Pick a language',
    description: 'Choose Python, C, C++, Java, or JavaScript and open a clean coding workspace.',
  },
  {
    number: '02',
    title: 'Write or generate code',
    description: 'Type your own program or describe what you want in simple words to get starter code.',
  },
  {
    number: '03',
    title: 'Run and fix mistakes',
    description: 'Click Run to test your code live, see clear error hints, and read step-by-step explanations.',
  },
  {
    number: '04',
    title: 'Practice 5 levels',
    description: 'Build your skills across 25 coding programs and 5 quizzes from beginner to interview level.',
  },
];

const SAMPLE_OUTPUT: Record<SupportedLanguage, string> = {
  python: 'Hello, World!',
  c: 'Hello, World!',
  cpp: 'Hello, World!',
  java: 'Hello, World!',
  javascript: 'Hello, World!',
};

export function LandingPageView({
  theme,
  onToggleTheme,
  onAuthenticated,
  notify,
}: LandingPageViewProps) {
  const [selectedLang, setSelectedLang] = useState<SupportedLanguage>('python');

  // Auth modal state
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [demoIssuedCode, setDemoIssuedCode] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [error, setError] = useState('');

  // Escape key closes modal
  useEffect(() => {
    if (!authModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAuthModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen]);

  const openModal = (mode: AuthMode = 'login') => {
    setAuthMode(mode);
    setError('');
    setAuthModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (authMode === 'login') {
        const res = await api.login({ email, password });
        onAuthenticated(res.token, res.user, selectedLang);
        notify('success', `Welcome back, ${res.user.name}.`);
      } else if (authMode === 'register') {
        const res = await api.register({ name, email, password });
        onAuthenticated(res.token, res.user, selectedLang);
        notify('success', 'Account created with starter workspace.');
      } else {
        if (resetStep === 'request') {
          const res = await api.forgotPassword(email);
          setDemoIssuedCode(res.demoResetCode || null);
          setResetStep('confirm');
          notify('info', res.message);
        } else {
          const res = await api.resetPassword({ email, code: resetCode, newPassword });
          notify('success', res.message);
          setAuthMode('login');
          setResetStep('request');
          setResetCode('');
          setNewPassword('');
          setDemoIssuedCode(null);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication request failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLaunch = async () => {
    setError('');
    setDemoLoading(true);
    try {
      const res = await api.createDemoSession();
      onAuthenticated(res.token, res.user, selectedLang);
      notify('success', 'Demo student workspace ready.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to launch demo session.');
    } finally {
      setDemoLoading(false);
    }
  };

  const langMeta = getLanguageMeta(selectedLang);
  const fileName = selectedLang === 'java' ? 'Main.java' : `main.${langMeta.extension}`;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#060912] text-slate-900 dark:text-slate-100 transition-colors duration-200">
      {/* Main blurred content wrapper when modal is open */}
      <div
        className={`flex-1 flex flex-col transition-all duration-200 ${
          authModalOpen ? 'blur-sm scale-[0.995] pointer-events-none select-none' : ''
        }`}
      >
        {/* Clean Single-Row Top Bar */}
        <header className="sticky top-0 z-20 w-full bg-[#F8FAFC]/90 dark:bg-[#060912]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80">
          <div className="max-w-6xl mx-auto px-6 sm:px-8 h-16 flex items-center justify-between gap-8">
            <a
              href="#top"
              className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg"
            >
              <span className="w-8 h-8 rounded-xl bg-blue-600 dark:bg-blue-500 flex items-center justify-center text-white">
                <Code2 className="w-4 h-4" />
              </span>
              <span className="font-display font-bold text-lg tracking-tight text-slate-950 dark:text-white">
                Codeloop
              </span>
            </a>

            <nav className="hidden sm:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
              <a
                href="#steps"
                className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                How it works
              </a>
              <button
                type="button"
                onClick={() => openModal('register')}
                className="hover:text-slate-950 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Create Account
              </button>
            </nav>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] hover:border-blue-500 dark:hover:border-blue-400 flex items-center justify-center transition-colors shrink-0"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4 text-slate-700" />
                )}
              </button>

              <button
                type="button"
                onClick={() => openModal('login')}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400 dark:text-slate-950 transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            </div>
          </div>
        </header>

        {/* Hero Section */}
        <section id="top" className="relative overflow-hidden">
          <div className="max-w-6xl mx-auto px-6 sm:px-8 py-14 sm:py-20 lg:py-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              {/* Left Column: Clear Value Proposition + Language Switcher + CTA */}
              <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
                <div className="space-y-3.5">
                  <p className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                    Code Mentor &amp; Online Compiler
                  </p>
                  <h1 className="font-display font-extrabold tracking-tight text-slate-950 dark:text-white text-4xl sm:text-5xl leading-[1.08] max-w-xl">
                    Write, run, and learn code in one simple place.
                  </h1>
                  <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                    Test real programs, understand every line in plain English, fix errors faster, and practice across 5 skill levels.
                  </p>
                </div>

                {/* Interactive Language Selector */}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Choose your starting language
                  </p>
                  <div className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-200/70 dark:bg-[#0D1322] border border-slate-200 dark:border-slate-800">
                    {LANGUAGES.map((lang) => {
                      const active = selectedLang === lang.id;
                      return (
                        <button
                          key={lang.id}
                          type="button"
                          onClick={() => setSelectedLang(lang.id)}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-white dark:bg-blue-500 text-slate-950 dark:text-slate-950 shadow-xs'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                          }`}
                        >
                          {lang.id === 'python'
                            ? 'Python'
                            : lang.id === 'c'
                              ? 'C'
                              : lang.id === 'cpp'
                                ? 'C++'
                                : lang.id === 'java'
                                  ? 'Java'
                                  : 'JavaScript'}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Primary CTA + Demo */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => openModal('login')}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400 text-white dark:text-slate-950 font-display font-bold text-sm transition-colors whitespace-nowrap"
                  >
                    <span>Start Coding</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handleDemoLaunch}
                    disabled={demoLoading}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1322] hover:border-blue-500 dark:hover:border-blue-400 text-slate-800 dark:text-slate-100 text-sm font-semibold transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    {demoLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
                    ) : (
                      <Play className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    )}
                    Try Demo
                  </button>
                </div>
              </div>

              {/* Right Column: Live Dual-Theme Code Preview Card */}
              <div className="lg:col-span-5 flex flex-col">
                <div className="flex-1 flex flex-col rounded-2xl overflow-hidden bg-white dark:bg-[#0C111E] border border-slate-200 dark:border-slate-800 shadow-sm dark:shadow-none">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#101729] flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {fileName}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {langMeta.label}
                    </span>
                  </div>

                  <div className="p-5 flex-1 flex items-center overflow-x-auto">
                    <pre className="font-mono text-xs sm:text-[13px] leading-relaxed text-slate-800 dark:text-slate-100">
                      <code>{langMeta.starterCode.trim()}</code>
                    </pre>
                  </div>

                  <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#090D18] flex items-center justify-between gap-4">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Output
                      </p>
                      <p className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 truncate">
                        {SAMPLE_OUTPUT[selectedLang]}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleDemoLaunch}
                      disabled={demoLoading}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-950 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                    >
                      Run in Workspace
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Simple Steps Section */}
        <section
          id="steps"
          className="border-t border-slate-200/80 dark:border-slate-800/80 py-14 sm:py-16"
        >
          <div className="max-w-6xl mx-auto px-6 sm:px-8 space-y-8">
            <div className="space-y-1.5 max-w-xl">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
                How it works
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
                Four simple steps to start coding and improving right away.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {SIMPLE_STEPS.map((step) => (
                <div
                  key={step.number}
                  className="rounded-2xl p-6 bg-white dark:bg-[#0C111E] border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <p className="font-mono tabular-nums text-xs font-semibold text-blue-600 dark:text-blue-400">
                    Step {step.number}
                  </p>
                  <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                    {step.title}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {step.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Minimal Footer */}
        <footer className="mt-auto border-t border-slate-200/80 dark:border-slate-800/80 py-6">
          <div className="max-w-6xl mx-auto px-6 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-display font-semibold text-slate-800 dark:text-slate-200">
              Codeloop
            </span>
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => openModal('login')}
                className="hover:text-slate-950 dark:hover:text-white transition-colors"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => openModal('register')}
                className="hover:text-slate-950 dark:hover:text-white transition-colors"
              >
                Create Account
              </button>
            </div>
          </div>
        </footer>
      </div>

      {/* Auth Modal (Light + Dark themed) */}
      {authModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="codeloop-auth-title"
          onClick={() => setAuthModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 shadow-2xl p-6 sm:p-7 space-y-5 relative"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-blue-600 dark:bg-blue-500 flex items-center justify-center text-white">
                  <Code2 className="w-4 h-4" />
                </span>
                <span id="codeloop-auth-title" className="font-display font-bold text-lg text-slate-900 dark:text-white">
                  Codeloop
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                aria-label="Close sign in dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Segmented Mode Switcher */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#080D1A] border border-slate-200/70 dark:border-slate-800">
              {(
                [
                  { id: 'login', label: 'Sign In' },
                  { id: 'register', label: 'Create Account' },
                  { id: 'forgot', label: 'Reset' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setAuthMode(tab.id);
                    setError('');
                  }}
                  className={`py-2 px-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    authMode === tab.id
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {error && (
              <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            {authMode === 'forgot' && demoIssuedCode && (
              <div className="px-3.5 py-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/70 text-xs text-indigo-800 dark:text-indigo-200 space-y-1">
                <p className="font-semibold">Local Recovery Inbox Preview</p>
                <p>
                  Your 6-digit reset code is{' '}
                  <span className="font-mono font-bold tracking-wider">{demoIssuedCode}</span> (expires in 15 min).
                </p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {authMode === 'register' && (
                <div className="space-y-1">
                  <label htmlFor="modal-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Full Name
                  </label>
                  <input
                    id="modal-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Reshma Polu"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#080D1A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="modal-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Email Address
                </label>
                <input
                  id="modal-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@university.edu"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#080D1A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {authMode !== 'forgot' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label htmlFor="modal-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Password
                    </label>
                    {authMode === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('forgot');
                          setResetStep('request');
                          setError('');
                        }}
                        className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="modal-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={authMode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                      className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-slate-50 dark:bg-[#080D1A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {authMode === 'forgot' && resetStep === 'confirm' && (
                <>
                  <div className="space-y-1">
                    <label htmlFor="modal-code" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      6-Digit Reset Code
                    </label>
                    <input
                      id="modal-code"
                      type="text"
                      required
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value)}
                      placeholder="123456"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#080D1A] border border-slate-200 dark:border-slate-700 font-mono text-sm tracking-widest text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="modal-newpass" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      New Password
                    </label>
                    <input
                      id="modal-newpass"
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#080D1A] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {authMode === 'login'
                  ? 'Sign In'
                  : authMode === 'register'
                    ? 'Create Account'
                    : resetStep === 'request'
                      ? 'Send Reset Code'
                      : 'Update Password'}
              </button>
            </form>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col items-center gap-2.5">
              <button
                type="button"
                onClick={handleDemoLaunch}
                disabled={demoLoading}
                className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080D1A] hover:bg-slate-100 dark:hover:bg-[#131C31] text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors disabled:opacity-60"
              >
                {demoLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-blue-500" />}
                Continue in Demo Mode ({langMeta.label})
              </button>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="px-5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
