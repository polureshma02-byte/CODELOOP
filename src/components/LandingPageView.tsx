import {
  ArrowRight,
  Code2,
  Eye,
  EyeOff,
  Loader2,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { getLanguageMeta, LANGUAGES } from '../lib/languages';
import type { SupportedLanguage, UserProfile } from '../types';

interface LandingPageViewProps {
  onAuthenticated: (token: string, user: UserProfile, preferredLanguage?: SupportedLanguage) => void;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

type AuthMode = 'login' | 'register' | 'forgot';

const HERO_SUBTITLE = 'AI-Powered Code Mentor & Evaluator';

export function LandingPageView({ onAuthenticated, notify }: LandingPageViewProps) {
  const [selectedLang, setSelectedLang] = useState<SupportedLanguage>('python');
  const [typedLength, setTypedLength] = useState(0);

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

  // Typewriter reveal for the hero subtitle
  useEffect(() => {
    if (typedLength >= HERO_SUBTITLE.length) return;
    const timer = setTimeout(() => {
      setTypedLength((n) => n + 1);
    }, 36);
    return () => clearTimeout(timer);
  }, [typedLength]);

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

  return (
    <div className="min-h-screen bg-[#04060B] text-white">
      {/* Main blurred content wrapper when modal is open */}
      <div className={`transition-all duration-200 ${authModalOpen ? 'blur-sm scale-[0.995] pointer-events-none select-none' : ''}`}>
        {/* Full-Viewport Cosmic Hero */}
        <section className="relative min-h-screen w-full overflow-hidden bg-[#04060B] text-white flex flex-col">
          {/* Cosmic Black Hole Code Vortex Background Asset */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
            <img
              src="./assets/aistudio/image_dc421e6e.png"
              alt=""
              referrerPolicy="no-referrer"
              className="absolute right-[-10%] top-[-14%] w-[115%] sm:w-[95%] lg:w-[74%] h-[130%] object-cover object-center opacity-90 select-none"
              style={{ transform: 'rotate(-74deg) scale(1.18)' }}
            />
            {/* Measured multi-stop scrim guaranteeing crisp 4.5:1+ legibility on the left */}
            <div className="absolute inset-0 bg-gradient-to-r from-[#04060B] via-[#04060B]/88 via-45% to-[#04060B]/20" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#04060B] via-transparent to-[#04060B]/60" />
            {/* Subtle warm event-horizon ambient bloom */}
            <div
              className="absolute -left-24 top-1/3 w-[440px] h-[440px] rounded-full opacity-20 blur-3xl"
              style={{ background: 'radial-gradient(circle, rgba(249,115,22,0.45) 0%, rgba(99,102,241,0.18) 55%, transparent 75%)' }}
            />
          </div>

          {/* Minimal Top Navigation Bar */}
          <header className="relative z-10 w-full">
            <div className="max-w-7xl mx-auto px-6 sm:px-8 h-20 flex items-center justify-between gap-8">
              <a
                href="#top"
                className="flex items-center gap-3 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-lg"
              >
                <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-indigo-950/50">
                  <Code2 className="w-5 h-5" />
                </span>
                <span className="font-display font-bold text-xl tracking-tight text-white">
                  Codeloop
                </span>
              </a>

              <button
                type="button"
                onClick={() => openModal('login')}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-white/10 hover:bg-white/18 border border-white/15 backdrop-blur-md transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            </div>
          </header>

          {/* Hero Core Content */}
          <div id="top" className="relative z-10 flex-1 flex items-center">
            <div className="max-w-7xl mx-auto w-full px-6 sm:px-8 py-12 lg:py-16">
              <div className="max-w-2xl space-y-7">
                {/* Iconic <CODELOOP> Display Headline */}
                <div className="space-y-4">
                  <h1
                    className="font-mono font-bold tracking-wider text-4xl sm:text-6xl lg:text-[4.25rem] leading-[1.06] text-[#FFD7B5] select-none"
                    style={{ textShadow: '0 0 38px rgba(251, 146, 60, 0.38)' }}
                  >
                    &lt;CODELOOP&gt;
                  </h1>

                  <p className="font-mono text-lg sm:text-2xl text-amber-400/95 tracking-tight min-h-[2rem]">
                    {HERO_SUBTITLE.slice(0, typedLength)}
                    <span className="inline-block w-[2px] h-[1.15em] align-[-0.18em] ml-1 bg-amber-400 animate-pulse" />
                  </p>
                </div>

                {/* Concise Tagline */}
                <div className="space-y-2.5 max-w-xl">
                  <p className="text-base sm:text-lg text-slate-200/90 leading-relaxed">
                    The power to change the world is hidden in the code. Symbols add up to programs, and programs add up to innovations.
                  </p>
                  <p className="font-display text-base sm:text-lg font-bold text-white tracking-tight">
                    Your code is your loop.
                  </p>
                </div>

                {/* Interactive Language Selector */}
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {LANGUAGES.map((lang) => {
                    const active = selectedLang === lang.id;
                    return (
                      <button
                        key={lang.id}
                        type="button"
                        onClick={() => setSelectedLang(lang.id)}
                        className={`px-4 py-1.5 rounded-full text-xs font-mono font-medium border transition-all duration-150 whitespace-nowrap shrink-0 ${
                          active
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200 shadow-[0_0_20px_rgba(249,115,22,0.25)]'
                            : 'border-amber-500/35 bg-black/40 text-amber-100/80 hover:border-amber-400/80 hover:text-white'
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

                {/* Primary CTA + Demo */}
                <div className="flex flex-wrap items-center gap-4 pt-3">
                  <button
                    type="button"
                    onClick={() => openModal('login')}
                    className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-400 hover:to-amber-400 text-slate-950 font-display font-bold text-sm sm:text-base shadow-[0_8px_32px_rgba(249,115,22,0.38)] hover:shadow-[0_10px_38px_rgba(249,115,22,0.52)] transition-all duration-150 whitespace-nowrap"
                  >
                    <span>Start Coding</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={handleDemoLaunch}
                    disabled={demoLoading}
                    className="inline-flex items-center gap-2 px-5 py-3.5 rounded-full border border-white/20 bg-white/5 hover:bg-white/12 text-white text-sm font-medium backdrop-blur-md transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    {demoLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin text-amber-300" />
                    ) : (
                      <Play className="w-3.5 h-3.5 text-amber-300" />
                    )}
                    Try Demo
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* BLURRED-BACKDROP AUTH MODAL (matching image_bcf24872.png format) */}
      {authModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="codeloop-auth-title"
          onClick={() => setAuthModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-800 shadow-2xl p-6 sm:p-7 space-y-5 relative"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white">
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
                {demoLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-amber-500" />}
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
