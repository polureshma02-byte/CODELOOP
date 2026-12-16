import type {
  AdminLoginsResponse,
  ChatMessage,
  ComplexityResult,
  DashboardStats,
  DebugResult,
  DifficultyLevel,
  EvaluationResult,
  ExecutionHistoryRecord,
  ExecutionResult,
  ExplanationResult,
  OptimizationResult,
  PracticeChallenge,
  PracticeProgress,
  PracticeQuiz,
  ProgramRecord,
  ProgramVersion,
  SupportedLanguage,
  TestCaseItem,
  TestRunResult,
  UserProfile,
} from '../types';
import { createStaticEngine } from './staticEngine';

const API_BASE = ((import.meta.env.VITE_API_URL as string | undefined) || '').trim().replace(/\/+$/, '');

let authToken: string | null = null;
let adminToken: string | null = null;
let onDemoLimitCallback: ((message: string) => void) | null = null;
let onDemoUsageCallback: ((used: number) => void) | null = null;
let onAuthExpiredCallback: ((message: string) => void) | null = null;

type RuntimeMode = 'server' | 'static';
let resolvedMode: RuntimeMode | null = API_BASE ? 'server' : null;
let modeProbePromise: Promise<RuntimeMode> | null = null;

export function setAuthErrorListener(listener: ((message: string) => void) | null) {
  onAuthExpiredCallback = listener;
}

export function setDemoQuotaListeners(listeners: {
  onLimitReached?: (message: string) => void;
  onUsageUpdated?: (used: number) => void;
}) {
  onDemoLimitCallback = listeners.onLimitReached ?? null;
  onDemoUsageCallback = listeners.onUsageUpdated ?? null;
}

export function setAuthToken(token: string | null) {
  authToken = token;
  if (!token) {
    adminToken = null;
  }
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setAdminToken(token: string | null) {
  adminToken = token;
}

export function getAdminToken(): string | null {
  return adminToken;
}

export function isStaticStandaloneMode(): boolean {
  return resolvedMode === 'static';
}

const staticEngine = createStaticEngine(
  () => authToken,
  () => adminToken,
  {
    onLimitReached: (msg) => onDemoLimitCallback?.(msg),
    onUsageUpdated: (used) => onDemoUsageCallback?.(used),
  }
);

async function detectRuntimeMode(): Promise<RuntimeMode> {
  if (resolvedMode) return resolvedMode;
  if (modeProbePromise) return modeProbePromise;

  modeProbePromise = (async (): Promise<RuntimeMode> => {
    if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
      resolvedMode = 'static';
      return 'static';
    }

    // Retry transient timeouts/5xx (e.g. cold-starting container) while switching
    // immediately to static mode on 404 or HTML fallback (GitHub Pages / Netlify / Vercel).
    for (let attempt = 0; attempt < 3; attempt++) {
      const controller = new AbortController();
      const timer =
        typeof window !== 'undefined'
          ? window.setTimeout(() => controller.abort(), 6000)
          : undefined;

      try {
        const res = await fetch('/api/health', {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (timer !== undefined) window.clearTimeout(timer);

        if (res.status === 404 || res.status === 405) {
          resolvedMode = 'static';
          return 'static';
        }

        if (res.status >= 500) {
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
            continue;
          }
          resolvedMode = 'static';
          return 'static';
        }

        const text = await res.text();
        if (!text || /^\s*</.test(text)) {
          resolvedMode = 'static';
          return 'static';
        }
        const parsed = JSON.parse(text) as { ok?: boolean };
        if (parsed && parsed.ok === true) {
          resolvedMode = 'server';
          return 'server';
        }
        resolvedMode = 'static';
        return 'static';
      } catch {
        if (timer !== undefined) window.clearTimeout(timer);
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
          continue;
        }
        resolvedMode = 'static';
        return 'static';
      }
    }

    resolvedMode = 'static';
    return 'static';
  })();

  return modeProbePromise;
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const url = API_BASE ? `${API_BASE}${path}` : path;
  const res = await fetch(url, {
    ...options,
    headers,
  });

  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {
      error: text || `Request failed (${res.status})`,
    };
  }

  if (typeof data === 'object' && data !== null) {
    const record = data as Record<string, unknown>;
    if (typeof record.demoRunsUsed === 'number' && onDemoUsageCallback) {
      onDemoUsageCallback(record.demoRunsUsed);
    }
    if (record.code === 'DEMO_LIMIT_REACHED' && onDemoLimitCallback) {
      onDemoLimitCallback(
        typeof record.error === 'string'
          ? record.error
          : 'Demo mode is limited to 2 codes. Please sign up for a free account to continue.'
      );
    }
  }

  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data !== null && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with status ${res.status}`;
    if (res.status === 401 && authToken && !path.startsWith('/api/auth/login') && !path.startsWith('/api/auth/register')) {
      onAuthExpiredCallback?.(errMsg);
    }
    throw new Error(errMsg);
  }

  return data as T;
}

async function callWithFallback<T>(
  serverFn: () => Promise<T>,
  staticFn: () => Promise<T>
): Promise<T> {
  const mode = await detectRuntimeMode();
  if (mode === 'static') {
    return staticFn();
  }
  return serverFn();
}

export const api = {
  health: () =>
    callWithFallback(
      () =>
        apiRequest<{ ok: boolean; runtimes: Record<SupportedLanguage, { available: boolean; version: string }> }>(
          '/api/health'
        ),
      () => staticEngine.health()
    ),

  register: (body: { name: string; email: string; password: string }) =>
    callWithFallback(
      () =>
        apiRequest<{ token: string; user: UserProfile }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => staticEngine.register(body)
    ),

  login: (body: { email: string; password: string }) =>
    callWithFallback(
      () =>
        apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => staticEngine.login(body)
    ),

  createDemoSession: () =>
    callWithFallback(
      () =>
        apiRequest<{ token: string; user: UserProfile }>('/api/auth/demo', {
          method: 'POST',
        }),
      () => staticEngine.createDemoSession()
    ),

  forgotPassword: (email: string) =>
    callWithFallback(
      () =>
        apiRequest<{ message: string; demoResetCode?: string }>('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
        }),
      () => staticEngine.forgotPassword(email)
    ),

  resetPassword: (body: { email: string; code: string; newPassword: string }) =>
    callWithFallback(
      () =>
        apiRequest<{ message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => staticEngine.resetPassword(body)
    ),

  getProfile: () =>
    callWithFallback(
      () => apiRequest<{ user: UserProfile }>('/api/auth/me'),
      () => staticEngine.getProfile()
    ),

  updateProfile: (
    body: Partial<Pick<UserProfile, 'name' | 'bio' | 'defaultLanguage' | 'fontSize' | 'tabSize' | 'wordWrap' | 'minimap'>>
  ) =>
    callWithFallback(
      () =>
        apiRequest<{ user: UserProfile }>('/api/auth/profile', {
          method: 'PUT',
          body: JSON.stringify(body),
        }),
      () => staticEngine.updateProfile(body)
    ),

  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    callWithFallback(
      () =>
        apiRequest<{ message: string }>('/api/auth/change-password', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => staticEngine.changePassword(body)
    ),

  getAdminStatus: () =>
    callWithFallback(
      () => apiRequest<{ configuredViaEnv: boolean; needsSetup: boolean }>('/api/admin/status'),
      () => staticEngine.getAdminStatus()
    ),

  claimAdminPasscode: (passcode: string) =>
    callWithFallback(
      () =>
        apiRequest<{ adminToken: string; message: string }>('/api/admin/claim', {
          method: 'POST',
          body: JSON.stringify({ passcode }),
        }),
      () => staticEngine.claimAdminPasscode(passcode)
    ),

  unlockAdminLogins: (passcode: string) =>
    callWithFallback(
      () =>
        apiRequest<{ adminToken: string }>('/api/admin/unlock', {
          method: 'POST',
          body: JSON.stringify({ passcode }),
        }),
      () => staticEngine.unlockAdminLogins(passcode)
    ),

  getAdminLogins: () =>
    callWithFallback(
      () =>
        apiRequest<AdminLoginsResponse>('/api/admin/logins', {
          headers: adminToken ? { 'X-Admin-Token': adminToken } : {},
        }),
      () => staticEngine.getAdminLogins()
    ),

  getDashboardStats: () =>
    callWithFallback(
      () => apiRequest<DashboardStats>('/api/dashboard/stats'),
      () => staticEngine.getDashboardStats()
    ),

  getPrograms: (params?: { search?: string; language?: string }) =>
    callWithFallback(
      () => {
        const qs = new URLSearchParams();
        if (params?.search) qs.set('search', params.search);
        if (params?.language) qs.set('language', params.language);
        const suffix = qs.toString() ? `?${qs.toString()}` : '';
        return apiRequest<{ programs: ProgramRecord[] }>(`/api/programs${suffix}`);
      },
      () => staticEngine.getPrograms(params)
    ),

  createProgram: (body: {
    title: string;
    language: SupportedLanguage;
    code: string;
    stdin?: string;
    note?: string;
    lastCompileStatus?: 'passed' | 'failed' | 'untested';
    lastOutput?: string;
    lastScore?: number | null;
  }) =>
    callWithFallback(
      () =>
        apiRequest<{ program: ProgramRecord }>('/api/programs', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => staticEngine.createProgram(body)
    ),

  updateProgram: (
    id: number,
    body: {
      title?: string;
      language?: SupportedLanguage;
      code?: string;
      stdin?: string;
      note?: string;
      lastCompileStatus?: 'passed' | 'failed' | 'untested';
      lastOutput?: string;
      lastScore?: number | null;
      forceVersion?: boolean;
    }
  ) =>
    callWithFallback(
      () =>
        apiRequest<{ program: ProgramRecord }>(`/api/programs/${id}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        }),
      () => staticEngine.updateProgram(id, body)
    ),

  deleteProgram: (id: number) =>
    callWithFallback(
      () => apiRequest<{ deleted: boolean }>(`/api/programs/${id}`, { method: 'DELETE' }),
      () => staticEngine.deleteProgram(id)
    ),

  getProgramVersions: (id: number) =>
    callWithFallback(
      () => apiRequest<{ versions: ProgramVersion[] }>(`/api/programs/${id}/versions`),
      () => staticEngine.getProgramVersions(id)
    ),

  getExecutions: (params?: { language?: string }) =>
    callWithFallback(
      () => {
        const qs = new URLSearchParams();
        if (params?.language) qs.set('language', params.language);
        const suffix = qs.toString() ? `?${qs.toString()}` : '';
        return apiRequest<{ executions: ExecutionHistoryRecord[] }>(`/api/executions${suffix}`);
      },
      () => staticEngine.getExecutions(params)
    ),

  deleteExecution: (id: number) =>
    callWithFallback(
      () => apiRequest<{ deleted: boolean }>(`/api/executions/${id}`, { method: 'DELETE' }),
      () => staticEngine.deleteExecution(id)
    ),

  clearExecutions: () =>
    callWithFallback(
      () => apiRequest<{ cleared: boolean }>('/api/executions', { method: 'DELETE' }),
      () => staticEngine.clearExecutions()
    ),

  runCode: (body: {
    language: SupportedLanguage;
    code: string;
    stdin?: string;
    compileOnly?: boolean;
    programId?: number;
  }) =>
    callWithFallback(
      () =>
        apiRequest<ExecutionResult>('/api/compiler/run', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => staticEngine.runCode(body)
    ),

  runTests: (body: { language: SupportedLanguage; code: string; testCases: TestCaseItem[] }) =>
    callWithFallback(
      () =>
        apiRequest<{
          compiled: boolean;
          compileError: string;
          results: TestRunResult[];
          passedCount: number;
          failedCount: number;
        }>('/api/compiler/run-tests', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => staticEngine.runTests(body)
    ),

  generateCode: (body: { prompt: string; language: SupportedLanguage; difficulty: DifficultyLevel }) =>
    callWithFallback(
      () =>
        apiRequest<{ title: string; code: string; sampleInput: string; expectedOutput: string; notes: string }>(
          '/api/ai/generate',
          { method: 'POST', body: JSON.stringify(body) }
        ),
      () => staticEngine.generateCode(body)
    ),

  explainCode: (body: {
    code: string;
    language: SupportedLanguage;
    beginnerFriendly: boolean;
    focusMode: 'full' | 'line-by-line' | 'functions' | 'algorithms';
  }) =>
    callWithFallback(
      () =>
        apiRequest<ExplanationResult>('/api/ai/explain', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => staticEngine.explainCode(body)
    ),

  debugCode: (body: { code: string; language: SupportedLanguage; stdin?: string; programId?: number }) =>
    callWithFallback(
      () =>
        apiRequest<DebugResult>('/api/ai/debug', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => staticEngine.debugCode(body)
    ),

  generateTestCases: (body: { code: string; language: SupportedLanguage; problemStatement?: string }) =>
    callWithFallback(
      () =>
        apiRequest<{ testCases: TestCaseItem[] }>('/api/ai/test-cases', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => staticEngine.generateTestCases(body)
    ),

  evaluateCode: (body: {
    code: string;
    language: SupportedLanguage;
    problemStatement?: string;
    testCases?: TestCaseItem[];
    programId?: number;
  }) =>
    callWithFallback(
      () =>
        apiRequest<EvaluationResult>('/api/ai/evaluate', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => staticEngine.evaluateCode(body)
    ),

  optimizeCode: (body: { code: string; language: SupportedLanguage }) =>
    callWithFallback(
      () =>
        apiRequest<OptimizationResult>('/api/ai/optimize', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => staticEngine.optimizeCode(body)
    ),

  analyzeComplexity: (body: { code: string; language: SupportedLanguage }) =>
    callWithFallback(
      () =>
        apiRequest<ComplexityResult>('/api/ai/complexity', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => staticEngine.analyzeComplexity(body)
    ),

  getChatHistory: () =>
    callWithFallback(
      () => apiRequest<{ messages: ChatMessage[] }>('/api/ai/chat/history'),
      () => staticEngine.getChatHistory()
    ),

  clearChatHistory: () =>
    callWithFallback(
      () => apiRequest<{ cleared: boolean }>('/api/ai/chat/history', { method: 'DELETE' }),
      () => staticEngine.clearChatHistory()
    ),

  sendChatMessage: (body: { message: string; contextCode?: string; contextLanguage?: string }) =>
    callWithFallback(
      () =>
        apiRequest<{ userMessage: ChatMessage; assistantMessage: ChatMessage }>('/api/ai/chat', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => staticEngine.sendChatMessage(body)
    ),

  getPracticeItems: () =>
    callWithFallback(
      () => apiRequest<{ challenges: PracticeChallenge[]; quizzes: PracticeQuiz[] }>('/api/practice/items'),
      () => staticEngine.getPracticeItems()
    ),

  getPracticeProgress: () =>
    callWithFallback(
      () => apiRequest<PracticeProgress>('/api/practice/progress'),
      () => staticEngine.getPracticeProgress()
    ),

  submitChallenge: (body: { challengeId: string; language: SupportedLanguage; code: string }) =>
    callWithFallback(
      () =>
        apiRequest<{
          compiled: boolean;
          compileError: string;
          results: TestRunResult[];
          passedCount: number;
          totalCount: number;
          allPassed: boolean;
        }>('/api/practice/submit-challenge', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => staticEngine.submitChallenge(body)
    ),

  submitQuiz: (body: { quizId: string; answers: Record<string, number> }) =>
    callWithFallback(
      () =>
        apiRequest<{
          score: number;
          total: number;
          review: {
            questionId: string;
            chosenIndex: number;
            correctIndex: number;
            correct: boolean;
            explanation: string;
          }[];
        }>('/api/practice/submit-quiz', {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      () => staticEngine.submitQuiz(body)
    ),
};
