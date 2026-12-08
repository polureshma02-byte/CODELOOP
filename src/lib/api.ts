import type {
  AdminLoginsResponse,
  ChatMessage,
  ComplexityResult,
  DashboardStats,
  DebugResult,
  DifficultyLevel,
  EvaluationResult,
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

const API_BASE = ((import.meta.env.VITE_API_URL as string | undefined) || '').trim().replace(/\/+$/, '');

let authToken: string | null = null;
let adminToken: string | null = null;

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
    const looksLikeHtml = /^\s*</.test(text);
    data = {
      error:
        looksLikeHtml && !API_BASE
          ? 'Backend API is not connected to this static page yet. Set VITE_API_URL in your GitHub repository variables to your Render/Cloud Run server URL.'
          : text || `Request failed (${res.status})`,
    };
  }

  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data !== null && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with status ${res.status}`;
    throw new Error(errMsg);
  }

  return data as T;
}

export const api = {
  health: () =>
    apiRequest<{ ok: boolean; runtimes: Record<SupportedLanguage, { available: boolean; version: string }> }>('/api/health'),

  register: (body: { name: string; email: string; password: string }) =>
    apiRequest<{ token: string; user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  login: (body: { email: string; password: string }) =>
    apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  createDemoSession: () =>
    apiRequest<{ token: string; user: UserProfile }>('/api/auth/demo', {
      method: 'POST',
    }),

  forgotPassword: (email: string) =>
    apiRequest<{ message: string; demoResetCode?: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  resetPassword: (body: { email: string; code: string; newPassword: string }) =>
    apiRequest<{ message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getProfile: () => apiRequest<{ user: UserProfile }>('/api/auth/me'),

  updateProfile: (body: Partial<Pick<UserProfile, 'name' | 'bio' | 'defaultLanguage' | 'fontSize' | 'tabSize' | 'wordWrap' | 'minimap'>>) =>
    apiRequest<{ user: UserProfile }>('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    apiRequest<{ message: string }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getAdminStatus: () =>
    apiRequest<{ configuredViaEnv: boolean; needsSetup: boolean }>('/api/admin/status'),

  claimAdminPasscode: (passcode: string) =>
    apiRequest<{ adminToken: string; message: string }>('/api/admin/claim', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  unlockAdminLogins: (passcode: string) =>
    apiRequest<{ adminToken: string }>('/api/admin/unlock', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  getAdminLogins: () =>
    apiRequest<AdminLoginsResponse>('/api/admin/logins', {
      headers: adminToken ? { 'X-Admin-Token': adminToken } : {},
    }),

  getDashboardStats: () => apiRequest<DashboardStats>('/api/dashboard/stats'),

  getPrograms: (params?: { search?: string; language?: string }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.language) qs.set('language', params.language);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{ programs: ProgramRecord[] }>(`/api/programs${suffix}`);
  },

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
    apiRequest<{ program: ProgramRecord }>('/api/programs', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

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
    apiRequest<{ program: ProgramRecord }>(`/api/programs/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  deleteProgram: (id: number) =>
    apiRequest<{ deleted: boolean }>(`/api/programs/${id}`, { method: 'DELETE' }),

  getProgramVersions: (id: number) =>
    apiRequest<{ versions: ProgramVersion[] }>(`/api/programs/${id}/versions`),

  runCode: (body: {
    language: SupportedLanguage;
    code: string;
    stdin?: string;
    compileOnly?: boolean;
    programId?: number;
  }) =>
    apiRequest<ExecutionResult>('/api/compiler/run', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  runTests: (body: { language: SupportedLanguage; code: string; testCases: TestCaseItem[] }) =>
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

  generateCode: (body: { prompt: string; language: SupportedLanguage; difficulty: DifficultyLevel }) =>
    apiRequest<{ title: string; code: string; sampleInput: string; expectedOutput: string; notes: string }>(
      '/api/ai/generate',
      { method: 'POST', body: JSON.stringify(body) }
    ),

  explainCode: (body: {
    code: string;
    language: SupportedLanguage;
    beginnerFriendly: boolean;
    focusMode: 'full' | 'line-by-line' | 'functions' | 'algorithms';
  }) =>
    apiRequest<ExplanationResult>('/api/ai/explain', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  debugCode: (body: { code: string; language: SupportedLanguage; stdin?: string; programId?: number }) =>
    apiRequest<DebugResult>('/api/ai/debug', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  generateTestCases: (body: { code: string; language: SupportedLanguage; problemStatement?: string }) =>
    apiRequest<{ testCases: TestCaseItem[] }>('/api/ai/test-cases', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  evaluateCode: (body: {
    code: string;
    language: SupportedLanguage;
    problemStatement?: string;
    testCases?: TestCaseItem[];
    programId?: number;
  }) =>
    apiRequest<EvaluationResult>('/api/ai/evaluate', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  optimizeCode: (body: { code: string; language: SupportedLanguage }) =>
    apiRequest<OptimizationResult>('/api/ai/optimize', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  analyzeComplexity: (body: { code: string; language: SupportedLanguage }) =>
    apiRequest<ComplexityResult>('/api/ai/complexity', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getChatHistory: () => apiRequest<{ messages: ChatMessage[] }>('/api/ai/chat/history'),

  clearChatHistory: () => apiRequest<{ cleared: boolean }>('/api/ai/chat/history', { method: 'DELETE' }),

  sendChatMessage: (body: { message: string; contextCode?: string; contextLanguage?: string }) =>
    apiRequest<{ userMessage: ChatMessage; assistantMessage: ChatMessage }>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getPracticeItems: () =>
    apiRequest<{ challenges: PracticeChallenge[]; quizzes: PracticeQuiz[] }>('/api/practice/items'),

  getPracticeProgress: () => apiRequest<PracticeProgress>('/api/practice/progress'),

  submitChallenge: (body: { challengeId: string; language: SupportedLanguage; code: string }) =>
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

  submitQuiz: (body: { quizId: string; answers: Record<string, number> }) =>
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
};
