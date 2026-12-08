import { ArrowRight, Code2, Cpu, Eye, EyeOff, KeyRound, Loader2, ShieldCheck, Sparkles, Terminal } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import type { UserProfile } from '../types';

interface AuthViewProps {
  onAuthenticated: (token: string, user: UserProfile) => void;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}

type AuthMode = 'login' | 'register' | 'forgot';

export function AuthView({ onAuthenticated, notify }: AuthViewProps) {
  const [mode, setMode] = useState<AuthMode>('login');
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await api.login({ email, password });
        onAuthenticated(res.token, res.user);
        notify('success', `Welcome back, ${res.user.name}.`);
      } else if (mode === 'register') {
        const res = await api.register({ name, email, password });
        onAuthenticated(res.token, res.user);
        notify('success', 'Account created with starter workspace.');
      } else if (mode === 'forgot') {
        if (resetStep === 'request') {
          const res = await api.forgotPassword(email);
          setDemoIssuedCode(res.demoResetCode || null);
          setResetStep('confirm');
          notify('info', res.message);
        } else {
          const res = await api.resetPassword({ email, code: resetCode, newPassword });
          notify('success', res.message);
          setMode('login');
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
      onAuthenticated(res.token, res.user);
      notify('success', 'Demo student workspace ready with sample history.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to launch demo session.');
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#070B14] text-slate-900 dark:text-slate-100">
      <header className="w-full border-b border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-[#0A101E]/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white">
              <Code2 className="w-4 h-4" />
            </div>
            <span className="font-display font-bold text-lg tracking-tight text-slate-900 dark:text-white">
              CodeLoop
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <span className="whitespace-nowrap">AI Generator</span>
            <span className="whitespace-nowrap">GCC &amp; Python Compiler</span>
            <span className="whitespace-nowrap">Test Evaluator</span>
            <span className="whitespace-nowrap">DSA Practice</span>
          </nav>

          <button
            type="button"
            onClick={handleDemoLaunch}
            disabled={demoLoading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {demoLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Explore Demo
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="max-w-6xl w-full grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-8">
            <div className="space-y-4">
              <p className="text-sm font-medium text-indigo-600 dark:text-indigo-400">
                AI-Powered Code Mentor &amp; Evaluator
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-white leading-[1.12] max-w-2xl">
                Write, compile, debug, and master code in one loop.
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                Built for computer science students and developers. Execute C, C++, Python, and JavaScript in isolated server sandboxes, verify solutions against real test suites, and receive structured AI debugging, complexity analysis, and refactoring feedback.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="p-4 rounded-xl bg-white dark:bg-[#0E1525] border border-slate-200/90 dark:border-slate-800/90 space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <Terminal className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  Real Compiler Execution
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Compiles C/C++ with GCC/G++ and runs Python 3 and Node.js with custom stdin, line diagnostics, and timeout guards.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-white dark:bg-[#0E1525] border border-slate-200/90 dark:border-slate-800/90 space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <Cpu className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  Verified AI Debugging &amp; Evaluation
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Combines real test-case runs with a transparent 100-point rubric breakdown, side-by-side diffs, and Big-O complexity estimates.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-white dark:bg-[#0E1525] border border-slate-200/90 dark:border-slate-800/90 space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  Persistent Version History
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Track every revision, compare versions side by side, and monitor your coding streak and quality progress over time.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-white dark:bg-[#0E1525] border border-slate-200/90 dark:border-slate-800/90 space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <KeyRound className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  Curated DSA Practice &amp; Quizzes
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Solve beginner-to-advanced challenges with live test judges, hints, MCQ quizzes, and achievement badges.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="surface-card p-6 sm:p-8 space-y-6">
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0A101E] border border-slate-200/70 dark:border-slate-800">
                {(
                  [
                    { id: 'login', label: 'Sign In' },
                    { id: 'register', label: 'Register' },
                    { id: 'forgot', label: 'Reset' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setMode(tab.id);
                      setError('');
                    }}
                    className={`py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      mode === tab.id
                        ? 'bg-white dark:bg-[#16213A] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div>
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {mode === 'login'
                    ? 'Sign in to your workspace'
                    : mode === 'register'
                      ? 'Create your student account'
                      : 'Reset your password'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {mode === 'login'
                    ? 'Access your saved programs, test suites, and AI mentor history.'
                    : mode === 'register'
                      ? 'Register with bcrypt-hashed credentials and JWT session security.'
                      : resetStep === 'request'
                        ? 'Enter your account email to generate a 6-digit recovery code.'
                        : 'Enter the 6-digit recovery code and choose a new password.'}
                </p>
              </div>

              {error && (
                <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              {mode === 'forgot' && demoIssuedCode && (
                <div className="px-3.5 py-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/70 text-xs text-indigo-800 dark:text-indigo-200 space-y-1">
                  <p className="font-semibold">Local Recovery Inbox Preview</p>
                  <p>
                    Your one-time reset code is{' '}
                    <span className="font-mono font-bold tracking-wider">{demoIssuedCode}</span> (expires in 15 min).
                  </p>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'register' && (
                  <div className="space-y-1.5">
                    <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Full Name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Priya Nair"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Email Address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@university.edu"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                {mode !== 'forgot' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Password
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => {
                            setMode('forgot');
                            setResetStep('request');
                            setError('');
                          }}
                          className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter your password'}
                        className="w-full pl-3.5 pr-10 py-2.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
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

                {mode === 'forgot' && resetStep === 'confirm' && (
                  <>
                    <div className="space-y-1.5">
                      <label htmlFor="reset-code" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        6-Digit Reset Code
                      </label>
                      <input
                        id="reset-code"
                        type="text"
                        required
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        placeholder="123456"
                        className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-sm font-mono tracking-widest text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="new-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        New Password
                      </label>
                      <input
                        id="new-password"
                        type="password"
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        className="w-full px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-[#0A101E] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  </>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors disabled:opacity-60"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  {mode === 'login'
                    ? 'Sign In'
                    : mode === 'register'
                      ? 'Create Account'
                      : resetStep === 'request'
                        ? 'Send Reset Code'
                        : 'Update Password'}
                  {!loading && <ArrowRight className="w-4 h-4" />}
                </button>
              </form>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <button
                  type="button"
                  onClick={handleDemoLaunch}
                  disabled={demoLoading}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0A101E] hover:bg-slate-100 dark:hover:bg-[#131C31] text-slate-800 dark:text-slate-200 text-xs font-semibold transition-colors disabled:opacity-60"
                >
                  {demoLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-indigo-500" />}
                  Launch Instant Student Demo Workspace
                </button>
                <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
                  Provisions a dedicated student account with sample C, C++, and Python history.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
