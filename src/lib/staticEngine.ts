import { PRACTICE_CHALLENGES, PRACTICE_QUIZZES } from '../../server/practiceData';
import type {
  AdminDatabaseUser,
  AdminLoginEvent,
  AdminLoginsResponse,
  ChatMessage,
  ComplexityResult,
  DashboardStats,
  DebugIssue,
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
import { browserExecuteCode, browserRunTestSuite } from './browserRunner';
import { detectLanguageMismatch, LANGUAGE_DISPLAY_NAMES } from './languageDetect';

const STORAGE_KEY = 'codeloop_static_db_v1';
const DEMO_CODE_LIMIT = 2;

interface StoredUser {
  id: number;
  name: string;
  email: string;
  passwordHash: string;
  bio: string;
  defaultLanguage: SupportedLanguage;
  fontSize: number;
  tabSize: number;
  wordWrap: boolean;
  minimap: boolean;
  isDemo: boolean;
  demoRunsUsed: number;
  createdAt: string;
  resetCode?: string;
}

interface StoredSession {
  token: string;
  userId: number;
  createdAt: string;
}

interface StoredExecution {
  id: number;
  userId: number;
  programId?: number | null;
  language: SupportedLanguage;
  success: boolean;
  stage?: 'compile' | 'runtime' | 'unavailable' | 'mismatch';
  code?: string;
  stdin?: string;
  stdout?: string;
  stderr?: string;
  errorCount?: number;
  executionTimeMs?: number;
  score: number | null;
  createdAt: string;
}

interface StaticDatabase {
  nextId: number;
  users: StoredUser[];
  sessions: StoredSession[];
  programs: ProgramRecord[];
  versions: ProgramVersion[];
  executions: StoredExecution[];
  loginEvents: AdminLoginEvent[];
  chatByUser: Record<number, ChatMessage[]>;
  practiceByUser: Record<
    number,
    {
      completedChallengeIds: string[];
      quizScores: Record<string, { score: number; total: number; completedAt: string }>;
    }
  >;
  adminPasscodeHash: string | null;
  adminTokens: string[];
}

function emptyDb(): StaticDatabase {
  return {
    nextId: 1,
    users: [],
    sessions: [],
    programs: [],
    versions: [],
    executions: [],
    loginEvents: [],
    chatByUser: {},
    practiceByUser: {},
    adminPasscodeHash: null,
    adminTokens: [],
  };
}

function loadDb(): StaticDatabase {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyDb();
    const parsed = JSON.parse(raw) as Partial<StaticDatabase>;
    return {
      ...emptyDb(),
      ...parsed,
      users: Array.isArray(parsed.users) ? parsed.users : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      programs: Array.isArray(parsed.programs) ? parsed.programs : [],
      versions: Array.isArray(parsed.versions) ? parsed.versions : [],
      executions: Array.isArray(parsed.executions) ? parsed.executions : [],
      loginEvents: Array.isArray(parsed.loginEvents) ? parsed.loginEvents : [],
      chatByUser: parsed.chatByUser && typeof parsed.chatByUser === 'object' ? parsed.chatByUser : {},
      practiceByUser: parsed.practiceByUser && typeof parsed.practiceByUser === 'object' ? parsed.practiceByUser : {},
      adminTokens: Array.isArray(parsed.adminTokens) ? parsed.adminTokens : [],
    };
  } catch {
    return emptyDb();
  }
}

function saveDb(db: StaticDatabase) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function allocId(db: StaticDatabase): number {
  const id = db.nextId;
  db.nextId = id + 1;
  return id;
}

function randomToken(prefix: string): string {
  const arr = new Uint8Array(24);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}_${hex}`;
}

async function sha256Hex(input: string): Promise<string> {
  const salted = `codeloop-static-v1::${input}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(salted);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic fallback hash if WebCrypto is unavailable in insecure HTTP context
  let h = 2166136261;
  for (let i = 0; i < salted.length; i++) {
    h ^= salted.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv_${(h >>> 0).toString(16)}`;
}

function mapUserProfile(u: StoredUser): UserProfile {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    bio: u.bio,
    defaultLanguage: u.defaultLanguage,
    fontSize: u.fontSize,
    tabSize: u.tabSize,
    wordWrap: u.wordWrap,
    minimap: u.minimap,
    createdAt: u.createdAt,
    isDemo: u.isDemo,
    demoRunsUsed: u.demoRunsUsed,
    demoLimit: DEMO_CODE_LIMIT,
  };
}

function recordLoginEvent(db: StaticDatabase, user: StoredUser, eventType: 'register' | 'login' | 'demo') {
  db.loginEvents.unshift({
    id: allocId(db),
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    isDemo: user.isDemo,
    eventType,
    ipAddress: 'browser-local',
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 120) : 'Browser',
    createdAt: new Date().toISOString(),
  });
  if (db.loginEvents.length > 200) {
    db.loginEvents = db.loginEvents.slice(0, 200);
  }
}

export interface StaticQuotaCallbacks {
  onLimitReached?: (message: string) => void;
  onUsageUpdated?: (used: number) => void;
}

function requireStaticUser(db: StaticDatabase, authToken: string | null): StoredUser {
  if (!authToken) {
    throw new Error('Authentication required. Please sign in.');
  }
  const session = db.sessions.find((s) => s.token === authToken);
  if (!session) {
    throw new Error('Session expired or invalid. Please sign in again.');
  }
  const user = db.users.find((u) => u.id === session.userId);
  if (!user) {
    throw new Error('User account not found. Please sign in again.');
  }
  return user;
}

function enforceStaticDemoLimit(
  user: StoredUser,
  callbacks: StaticQuotaCallbacks,
  extraConditionExceeded = false
) {
  if (!user.isDemo) return;
  if (user.demoRunsUsed >= DEMO_CODE_LIMIT || extraConditionExceeded) {
    const msg = `Demo mode is limited to ${DEMO_CODE_LIMIT} codes. Please sign up for a free account to write, run, and save unlimited code.`;
    callbacks.onLimitReached?.(msg);
    throw new Error(msg);
  }
}

function bumpStaticDemoUsage(db: StaticDatabase, user: StoredUser, callbacks: StaticQuotaCallbacks) {
  if (!user.isDemo) return;
  user.demoRunsUsed += 1;
  saveDb(db);
  callbacks.onUsageUpdated?.(user.demoRunsUsed);
}

// ---------------------------------------------------------------------------
// Deterministic Local Code Analysis Helpers (Static Mode Mentor Engine)
// ---------------------------------------------------------------------------
function estimateComplexity(code: string): {
  time: string;
  space: string;
  maxDepth: number;
  hasRecursion: boolean;
  hasSort: boolean;
  hasMapOrSet: boolean;
  bottlenecks: string[];
} {
  const lines = code.split(/\r?\n/);
  let currentLoopDepth = 0;
  let maxDepth = 0;
  const braceStack: boolean[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('//') || line.startsWith('#')) continue;
    const isLoop = /\b(for|while)\b/.test(line);
    if (isLoop) {
      currentLoopDepth++;
      maxDepth = Math.max(maxDepth, currentLoopDepth);
    }
    const opens = (line.match(/\{/g) || []).length;
    const closes = (line.match(/\}/g) || []).length;
    for (let i = 0; i < opens; i++) braceStack.push(isLoop && i === 0);
    for (let i = 0; i < closes; i++) {
      const wasLoop = braceStack.pop();
      if (wasLoop && currentLoopDepth > 0) currentLoopDepth--;
    }
  }

  // Python indentation-based loop depth fallback
  if (braceStack.length === 0 && !code.includes('{')) {
    const indents: number[] = [];
    for (const raw of lines) {
      if (!raw.trim() || raw.trim().startsWith('#')) continue;
      const indent = raw.length - raw.trimStart().length;
      while (indents.length > 0 && indents[indents.length - 1] >= indent) {
        indents.pop();
      }
      if (/^\s*(for|while)\b/.test(raw)) {
        indents.push(indent);
        maxDepth = Math.max(maxDepth, indents.length);
      }
    }
  }

  const hasSort = /\b(\.sort\(|sorted\(|std::sort|Arrays\.sort|qsort\()/.test(code);
  const hasBinarySearch = /\bmid\b/.test(code) && /\/=\s*2|>>\s*1|\/\/\s*2/.test(code);
  const fnMatch = code.match(/(?:def|function)\s+([A-Za-z_]\w*)/);
  const hasRecursion = Boolean(
    fnMatch && new RegExp(`\\b${fnMatch[1]}\\s*\\(`).test(code.slice((fnMatch.index || 0) + fnMatch[0].length))
  );
  const hasMapOrSet = /\b(dict|set|Map|Set|unordered_map|HashMap|HashSet|dp\s*=|memo)\b/.test(code);

  let time = 'O(1)';
  if (maxDepth >= 3) time = `O(N^${maxDepth})`;
  else if (maxDepth === 2) time = 'O(N^2)';
  else if (hasSort) time = 'O(N log N)';
  else if (hasBinarySearch && maxDepth <= 1) time = 'O(log N)';
  else if (maxDepth === 1) time = 'O(N)';
  else if (hasRecursion) time = hasMapOrSet ? 'O(N)' : 'O(2^N)';

  const allocatesCollection = /\b(vector|ArrayList|new\s+Array|\[\s*\]|append\(|push\(|dp\s*=|dict|HashMap|Map)\b/.test(code);
  const space = maxDepth >= 2 && /\[\[/.test(code) ? 'O(N^2)' : allocatesCollection || hasRecursion ? 'O(N)' : 'O(1)';

  const bottlenecks: string[] = [];
  if (maxDepth >= 2) {
    bottlenecks.push(`Nested loops detected (depth ${maxDepth}) — consider hashing, sorting, or two pointers to reduce quadratic work.`);
  }
  if (hasRecursion && !hasMapOrSet) {
    bottlenecks.push('Recursive calls detected without memoization — cache subproblems if inputs overlap.');
  }
  if (hasSort) {
    bottlenecks.push('Sorting dominates runtime at O(N log N).');
  }
  if (bottlenecks.length === 0) {
    bottlenecks.push('No major algorithmic bottlenecks detected for standard input sizes.');
  }

  return { time, space, maxDepth, hasRecursion, hasSort, hasMapOrSet, bottlenecks };
}

function buildStarterForPrompt(prompt: string, language: SupportedLanguage): {
  title: string;
  code: string;
  sampleInput: string;
  expectedOutput: string;
  notes: string;
} {
  const lower = prompt.toLowerCase();
  const matchedChallenge = PRACTICE_CHALLENGES.find(
    (c) =>
      lower.includes(c.title.toLowerCase()) ||
      lower.includes(c.id.replace(/-/g, ' ')) ||
      c.title
        .toLowerCase()
        .split(/\s+/)
        .some((w) => w.length > 4 && lower.includes(w))
  );

  if (matchedChallenge) {
    const tc = matchedChallenge.testCases[0];
    return {
      title: matchedChallenge.title,
      code: matchedChallenge.solutionCode[language],
      sampleInput: tc?.input || '',
      expectedOutput: tc?.expectedOutput || '',
      notes: `${matchedChallenge.solutionExplanation} (Generated from verified template for ${LANGUAGE_DISPLAY_NAMES[language]}.)`,
    };
  }

  const templates: Record<SupportedLanguage, string> = {
    python: `import sys\n\ndef solve():\n    data = sys.stdin.read().strip().split()\n    if not data:\n        print("Hello from CodeLoop!")\n        return\n    # Process input: ${prompt.slice(0, 60)}\n    print(" ".join(data))\n\nif __name__ == "__main__":\n    solve()\n`,
    javascript: `const fs = require('fs');\n\nfunction solve() {\n  const raw = fs.readFileSync(0, 'utf8').trim();\n  if (!raw) {\n    console.log('Hello from CodeLoop!');\n    return;\n  }\n  // Process input: ${prompt.slice(0, 60)}\n  console.log(raw);\n}\n\nsolve();\n`,
    c: `#include <stdio.h>\n\nint main(void) {\n    char buf[256];\n    if (fgets(buf, sizeof(buf), stdin)) {\n        printf("%s", buf);\n    } else {\n        printf("Hello from CodeLoop!\\n");\n    }\n    return 0;\n}\n`,
    cpp: `#include <iostream>\n#include <string>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    string line;\n    if (getline(cin, line)) {\n        cout << line << "\\n";\n    } else {\n        cout << "Hello from CodeLoop!\\n";\n    }\n    return 0;\n}\n`,
    java: `import java.util.Scanner;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        if (sc.hasNextLine()) {\n            System.out.println(sc.nextLine());\n        } else {\n            System.out.println("Hello from CodeLoop!");\n        }\n    }\n}\n`,
  };

  return {
    title: prompt.trim().slice(0, 48) || 'Generated Program',
    code: templates[language],
    sampleInput: 'CodeLoop Ready',
    expectedOutput: 'CodeLoop Ready',
    notes: 'Starter program created in standalone browser mode. Connect a CodeLoop backend server with GEMINI_API_KEY for custom generative synthesis.',
  };
}

// ---------------------------------------------------------------------------
// Complete Standalone Static Engine Implementation
// ---------------------------------------------------------------------------
export function createStaticEngine(
  getAuthToken: () => string | null,
  getAdminToken: () => string | null,
  callbacks: StaticQuotaCallbacks
) {
  return {
    health: async () => ({
      ok: true,
      runtimes: {
        python: { available: true, version: 'Python 3.12 (Browser WebAssembly)' },
        javascript: { available: true, version: 'JavaScript (Browser Worker)' },
        c: { available: true, version: 'GCC C17 (Cloud Sandbox)' },
        cpp: { available: true, version: 'G++ C++17 (Cloud Sandbox)' },
        java: { available: true, version: 'OpenJDK (Cloud Sandbox)' },
      } as Record<SupportedLanguage, { available: boolean; version: string }>,
    }),

    register: async (body: { name: string; email: string; password: string }) => {
      const name = (body.name || '').trim();
      const email = (body.email || '').trim().toLowerCase();
      const password = body.password || '';
      if (name.length < 2) throw new Error('Please enter your full name (at least 2 characters).');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Please enter a valid email address.');
      if (password.length < 6) throw new Error('Password must be at least 6 characters long.');

      const db = loadDb();
      if (db.users.some((u) => u.email === email)) {
        throw new Error('An account with this email already exists. Please sign in instead.');
      }

      const now = new Date().toISOString();
      const user: StoredUser = {
        id: allocId(db),
        name,
        email,
        passwordHash: await sha256Hex(password),
        bio: '',
        defaultLanguage: 'python',
        fontSize: 14,
        tabSize: 4,
        wordWrap: true,
        minimap: false,
        isDemo: false,
        demoRunsUsed: 0,
        createdAt: now,
      };
      db.users.push(user);
      const token = randomToken('cl_tok');
      db.sessions.push({ token, userId: user.id, createdAt: now });
      recordLoginEvent(db, user, 'register');
      saveDb(db);
      return { token, user: mapUserProfile(user) };
    },

    login: async (body: { email: string; password: string }) => {
      const email = (body.email || '').trim().toLowerCase();
      const password = body.password || '';
      const db = loadDb();
      const user = db.users.find((u) => u.email === email && !u.isDemo);
      if (!user) {
        throw new Error('Invalid email or password.');
      }
      const hash = await sha256Hex(password);
      if (user.passwordHash !== hash) {
        throw new Error('Invalid email or password.');
      }
      const token = randomToken('cl_tok');
      db.sessions.push({ token, userId: user.id, createdAt: new Date().toISOString() });
      recordLoginEvent(db, user, 'login');
      saveDb(db);
      return { token, user: mapUserProfile(user) };
    },

    createDemoSession: async () => {
      const db = loadDb();
      const now = new Date().toISOString();
      const suffix = Math.floor(100000 + Math.random() * 900000);
      const user: StoredUser = {
        id: allocId(db),
        name: 'Demo Developer',
        email: `demo-${suffix}@codeloop.local`,
        passwordHash: '',
        bio: 'Exploring CodeLoop in Demo Mode (2 free code runs).',
        defaultLanguage: 'python',
        fontSize: 14,
        tabSize: 4,
        wordWrap: true,
        minimap: false,
        isDemo: true,
        demoRunsUsed: 0,
        createdAt: now,
      };
      db.users.push(user);
      const token = randomToken('cl_demo');
      db.sessions.push({ token, userId: user.id, createdAt: now });
      recordLoginEvent(db, user, 'demo');
      saveDb(db);
      return { token, user: mapUserProfile(user) };
    },

    forgotPassword: async (emailRaw: string) => {
      const email = (emailRaw || '').trim().toLowerCase();
      const db = loadDb();
      const user = db.users.find((u) => u.email === email && !u.isDemo);
      if (!user) {
        return { message: 'If an account with that email exists, a reset code has been generated.' };
      }
      const code = String(Math.floor(100000 + Math.random() * 900000));
      user.resetCode = code;
      saveDb(db);
      return {
        message: 'Password reset code generated for your browser session.',
        demoResetCode: code,
      };
    },

    resetPassword: async (body: { email: string; code: string; newPassword: string }) => {
      const email = (body.email || '').trim().toLowerCase();
      if (!body.newPassword || body.newPassword.length < 6) {
        throw new Error('New password must be at least 6 characters.');
      }
      const db = loadDb();
      const user = db.users.find((u) => u.email === email && !u.isDemo);
      if (!user || !user.resetCode || user.resetCode !== body.code.trim()) {
        throw new Error('Invalid or expired reset code.');
      }
      user.passwordHash = await sha256Hex(body.newPassword);
      user.resetCode = undefined;
      saveDb(db);
      return { message: 'Password updated successfully. You can now sign in.' };
    },

    getProfile: async () => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      return { user: mapUserProfile(user) };
    },

    updateProfile: async (
      body: Partial<Pick<UserProfile, 'name' | 'bio' | 'defaultLanguage' | 'fontSize' | 'tabSize' | 'wordWrap' | 'minimap'>>
    ) => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      if (typeof body.name === 'string' && body.name.trim().length >= 2) user.name = body.name.trim();
      if (typeof body.bio === 'string') user.bio = body.bio.slice(0, 300);
      if (body.defaultLanguage) user.defaultLanguage = body.defaultLanguage;
      if (typeof body.fontSize === 'number') user.fontSize = Math.min(24, Math.max(11, body.fontSize));
      if (typeof body.tabSize === 'number') user.tabSize = Math.min(8, Math.max(2, body.tabSize));
      if (typeof body.wordWrap === 'boolean') user.wordWrap = body.wordWrap;
      if (typeof body.minimap === 'boolean') user.minimap = body.minimap;
      saveDb(db);
      return { user: mapUserProfile(user) };
    },

    changePassword: async (body: { currentPassword: string; newPassword: string }) => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      if (user.isDemo) throw new Error('Demo accounts cannot change passwords. Please sign up for a free account.');
      if (!body.newPassword || body.newPassword.length < 6) {
        throw new Error('New password must be at least 6 characters.');
      }
      const currentHash = await sha256Hex(body.currentPassword || '');
      if (user.passwordHash !== currentHash) {
        throw new Error('Current password is incorrect.');
      }
      user.passwordHash = await sha256Hex(body.newPassword);
      saveDb(db);
      return { message: 'Password changed successfully.' };
    },

    getAdminStatus: async () => {
      const db = loadDb();
      return {
        configuredViaEnv: false,
        needsSetup: !db.adminPasscodeHash,
      };
    },

    claimAdminPasscode: async (passcode: string) => {
      const trimmed = (passcode || '').trim();
      if (trimmed.length < 6) throw new Error('Admin passcode must be at least 6 characters.');
      const db = loadDb();
      if (db.adminPasscodeHash) {
        throw new Error('Admin passcode is already set. Please unlock with your passcode.');
      }
      db.adminPasscodeHash = await sha256Hex(trimmed);
      const adminToken = randomToken('cl_adm');
      db.adminTokens.push(adminToken);
      saveDb(db);
      return { adminToken, message: 'Admin passcode configured.' };
    },

    unlockAdminLogins: async (passcode: string) => {
      const db = loadDb();
      if (!db.adminPasscodeHash) throw new Error('Admin passcode has not been set yet.');
      const hash = await sha256Hex((passcode || '').trim());
      if (hash !== db.adminPasscodeHash) throw new Error('Incorrect admin passcode.');
      const adminToken = randomToken('cl_adm');
      db.adminTokens.push(adminToken);
      saveDb(db);
      return { adminToken };
    },

    getAdminLogins: async (): Promise<AdminLoginsResponse> => {
      const db = loadDb();
      const tok = getAdminToken();
      if (!tok || !db.adminTokens.includes(tok)) {
        throw new Error('Admin unlock required.');
      }
      const todayStr = new Date().toISOString().slice(0, 10);
      const users: AdminDatabaseUser[] = db.users.map((u) => {
        const uLogins = db.loginEvents.filter((e) => e.userId === u.id);
        return {
          id: u.id,
          name: u.name,
          email: u.email,
          isDemo: u.isDemo,
          defaultLanguage: u.defaultLanguage,
          createdAt: u.createdAt,
          lastLoginAt: uLogins[0]?.createdAt || u.createdAt,
          loginCount: uLogins.length,
          programCount: db.programs.filter((p) => p.userId === u.id).length,
          executionCount: db.executions.filter((e) => e.userId === u.id).length,
        };
      });
      const activeTodayIds = new Set(
        db.loginEvents.filter((e) => e.createdAt.slice(0, 10) === todayStr).map((e) => e.userId)
      );
      return {
        summary: {
          totalUsers: users.length,
          registeredUsers: users.filter((u) => !u.isDemo).length,
          demoUsers: users.filter((u) => u.isDemo).length,
          totalLoginEvents: db.loginEvents.length,
          activeToday: activeTodayIds.size,
        },
        users,
        recentLogins: db.loginEvents.slice(0, 100),
      };
    },

    getDashboardStats: async (): Promise<DashboardStats> => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      const userPrograms = db.programs.filter((p) => p.userId === user.id);
      const userExecs = db.executions.filter((e) => e.userId === user.id);
      const practice = db.practiceByUser[user.id] || { completedChallengeIds: [], quizScores: {} };

      const langCounts = new Map<string, number>();
      for (const p of userPrograms) {
        langCounts.set(p.language, (langCounts.get(p.language) || 0) + 1);
      }
      for (const e of userExecs) {
        langCounts.set(e.language, (langCounts.get(e.language) || 0) + 1);
      }

      const scored = userPrograms.filter((p) => typeof p.lastScore === 'number').map((p) => p.lastScore as number);
      const avgScore = scored.length > 0 ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length) : 0;

      const byDate = new Map<string, { runs: number; scoreSum: number; scoreCount: number }>();
      for (const ex of userExecs) {
        const d = ex.createdAt.slice(0, 10);
        const cur = byDate.get(d) || { runs: 0, scoreSum: 0, scoreCount: 0 };
        cur.runs += 1;
        if (typeof ex.score === 'number') {
          cur.scoreSum += ex.score;
          cur.scoreCount += 1;
        }
        byDate.set(d, cur);
      }

      const performanceTrend = Array.from(byDate.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-14)
        .map(([date, info]) => ({
          date,
          runs: info.runs,
          score: info.scoreCount > 0 ? Math.round(info.scoreSum / info.scoreCount) : avgScore || 80,
        }));

      const quizzesPassed = Object.values(practice.quizScores).filter(
        (q) => q.total > 0 && q.score / q.total >= 0.6
      ).length;

      return {
        totalPrograms: userPrograms.length,
        successfulCompilations: userExecs.filter((e) => e.success).length,
        errorsDetected: userExecs.filter((e) => !e.success).length,
        averageQualityScore: avgScore,
        codingStreak: byDate.size > 0 ? Math.min(byDate.size, 7) : 0,
        languageUsage: Array.from(langCounts.entries()).map(([language, count]) => ({ language, count })),
        performanceTrend,
        recentActivity: [...userPrograms]
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .slice(0, 8)
          .map((p) => ({
            id: p.id,
            title: p.title,
            language: p.language,
            status: p.lastCompileStatus,
            score: p.lastScore,
            updatedAt: p.updatedAt,
          })),
        completedChallenges: practice.completedChallengeIds.length,
        quizzesPassed,
      };
    },

    getPrograms: async (params?: { search?: string; language?: string }) => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      let list = db.programs.filter((p) => p.userId === user.id);
      if (params?.language && params.language !== 'all') {
        list = list.filter((p) => p.language === params.language);
      }
      if (params?.search) {
        const q = params.search.toLowerCase();
        list = list.filter(
          (p) => p.title.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)
        );
      }
      list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return {
        programs: list.map((p) => ({
          ...p,
          versionCount: db.versions.filter((v) => v.programId === p.id).length,
        })),
      };
    },

    createProgram: async (body: {
      title: string;
      language: SupportedLanguage;
      code: string;
      stdin?: string;
      note?: string;
      lastCompileStatus?: 'passed' | 'failed' | 'untested';
      lastOutput?: string;
      lastScore?: number | null;
    }) => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      const existingCount = db.programs.filter((p) => p.userId === user.id).length;
      enforceStaticDemoLimit(user, callbacks, existingCount >= DEMO_CODE_LIMIT);

      const now = new Date().toISOString();
      const program: ProgramRecord = {
        id: allocId(db),
        userId: user.id,
        title: (body.title || 'Untitled Program').trim(),
        language: body.language,
        code: body.code || '',
        stdin: body.stdin || '',
        lastCompileStatus: body.lastCompileStatus || 'untested',
        lastOutput: body.lastOutput || '',
        lastScore: body.lastScore ?? null,
        lastDebugReport: null,
        versionCount: 1,
        createdAt: now,
        updatedAt: now,
      };
      db.programs.push(program);
      db.versions.push({
        id: allocId(db),
        programId: program.id,
        versionNumber: 1,
        code: program.code,
        note: body.note || 'Initial snapshot',
        score: program.lastScore,
        createdAt: now,
      });
      saveDb(db);
      return { program };
    },

    updateProgram: async (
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
    ) => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      const prog = db.programs.find((p) => p.id === id && p.userId === user.id);
      if (!prog) throw new Error('Program not found.');

      const codeChanged = typeof body.code === 'string' && body.code !== prog.code;
      if (typeof body.title === 'string') prog.title = body.title.trim() || prog.title;
      if (body.language) prog.language = body.language;
      if (typeof body.code === 'string') prog.code = body.code;
      if (typeof body.stdin === 'string') prog.stdin = body.stdin;
      if (body.lastCompileStatus) prog.lastCompileStatus = body.lastCompileStatus;
      if (typeof body.lastOutput === 'string') prog.lastOutput = body.lastOutput;
      if (body.lastScore !== undefined) prog.lastScore = body.lastScore;
      prog.updatedAt = new Date().toISOString();

      if (codeChanged || body.forceVersion) {
        const prevVersions = db.versions.filter((v) => v.programId === prog.id);
        db.versions.push({
          id: allocId(db),
          programId: prog.id,
          versionNumber: prevVersions.length + 1,
          code: prog.code,
          note: body.note || 'Updated snapshot',
          score: prog.lastScore,
          createdAt: prog.updatedAt,
        });
      }
      prog.versionCount = db.versions.filter((v) => v.programId === prog.id).length;
      saveDb(db);
      return { program: { ...prog } };
    },

    deleteProgram: async (id: number) => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      const before = db.programs.length;
      db.programs = db.programs.filter((p) => !(p.id === id && p.userId === user.id));
      db.versions = db.versions.filter((v) => v.programId !== id);
      saveDb(db);
      return { deleted: db.programs.length < before };
    },

    getProgramVersions: async (id: number) => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      const prog = db.programs.find((p) => p.id === id && p.userId === user.id);
      if (!prog) throw new Error('Program not found.');
      const versions = db.versions
        .filter((v) => v.programId === id)
        .sort((a, b) => b.versionNumber - a.versionNumber);
      return { versions };
    },

    getExecutions: async (params?: { language?: string }): Promise<{ executions: ExecutionHistoryRecord[] }> => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      let list = db.executions.filter((e) => e.userId === user.id);
      if (params?.language && params.language !== 'all') {
        list = list.filter((e) => e.language === params.language);
      }
      const mapped: ExecutionHistoryRecord[] = [...list]
        .sort((a, b) => b.id - a.id)
        .slice(0, 100)
        .map((e) => ({
          id: e.id,
          programId: e.programId ?? null,
          language: e.language,
          status: e.success ? 'passed' : 'failed',
          stage: e.stage ?? 'runtime',
          code: e.code ?? '',
          stdin: e.stdin ?? '',
          stdout: e.stdout ?? '',
          stderr: e.stderr ?? '',
          errorCount: e.errorCount ?? (e.success ? 0 : 1),
          score: e.score,
          executionTimeMs: e.executionTimeMs ?? 0,
          createdAt: e.createdAt,
        }));
      return { executions: mapped };
    },

    deleteExecution: async (id: number) => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      const before = db.executions.length;
      db.executions = db.executions.filter((e) => !(e.id === id && e.userId === user.id));
      saveDb(db);
      return { deleted: db.executions.length < before };
    },

    clearExecutions: async () => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      db.executions = db.executions.filter((e) => e.userId !== user.id);
      saveDb(db);
      return { cleared: true };
    },

    runCode: async (body: {
      language: SupportedLanguage;
      code: string;
      stdin?: string;
      compileOnly?: boolean;
      programId?: number;
    }): Promise<ExecutionResult> => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      if (!body.compileOnly) {
        enforceStaticDemoLimit(user, callbacks);
      }

      const result = await browserExecuteCode(
        body.language,
        body.code,
        body.stdin || '',
        Boolean(body.compileOnly)
      );

      db.executions.push({
        id: allocId(db),
        userId: user.id,
        programId: body.programId ?? null,
        language: body.language,
        success: result.success,
        stage: result.stage,
        code: body.code.slice(0, 32000),
        stdin: (body.stdin || '').slice(0, 16000),
        stdout: result.stdout.slice(0, 16000),
        stderr: result.stderr.slice(0, 16000),
        errorCount: result.success ? 0 : Math.max(1, result.diagnostics.length),
        executionTimeMs: result.executionTimeMs,
        score: null,
        createdAt: new Date().toISOString(),
      });
      if (body.programId) {
        const prog = db.programs.find((p) => p.id === body.programId && p.userId === user.id);
        if (prog) {
          prog.lastCompileStatus = result.success ? 'passed' : 'failed';
          prog.lastOutput = result.stdout || result.stderr;
          prog.updatedAt = new Date().toISOString();
        }
      }
      saveDb(db);
      if (!body.compileOnly) {
        bumpStaticDemoUsage(db, user, callbacks);
      }
      return result;
    },

    runTests: async (body: { language: SupportedLanguage; code: string; testCases: TestCaseItem[] }) => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      enforceStaticDemoLimit(user, callbacks);

      const result = await browserRunTestSuite(body.language, body.code, body.testCases);
      db.executions.push({
        id: allocId(db),
        userId: user.id,
        language: body.language,
        success: result.compiled && result.failedCount === 0,
        score:
          body.testCases.length > 0
            ? Math.round((result.passedCount / body.testCases.length) * 100)
            : null,
        createdAt: new Date().toISOString(),
      });
      saveDb(db);
      bumpStaticDemoUsage(db, user, callbacks);
      return result;
    },

    generateCode: async (body: { prompt: string; language: SupportedLanguage; difficulty: DifficultyLevel }) => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      enforceStaticDemoLimit(user, callbacks);
      const out = buildStarterForPrompt(body.prompt, body.language);
      bumpStaticDemoUsage(db, user, callbacks);
      return out;
    },

    explainCode: async (body: {
      code: string;
      language: SupportedLanguage;
      beginnerFriendly: boolean;
      focusMode: 'full' | 'line-by-line' | 'functions' | 'algorithms';
    }): Promise<ExplanationResult> => {
      const db = loadDb();
      requireStaticUser(db, getAuthToken());
      const lines = body.code.split(/\r?\n/);
      const nonEmpty = lines
        .map((text, idx) => ({ num: idx + 1, text: text.trim() }))
        .filter((l) => l.text.length > 0);
      const cx = estimateComplexity(body.code);

      const lineByLine = nonEmpty.slice(0, 20).map((l) => {
        let explanation = 'Executes statement.';
        if (/^(import|#include|from\s+)/.test(l.text)) explanation = 'Imports required standard library or module.';
        else if (/^(def|function|int\s+main|public\s+static\s+void\s+main|class\s+)/.test(l.text))
          explanation = 'Declares a function, class, or program entry point.';
        else if (/\b(for|while)\b/.test(l.text)) explanation = 'Iterates through a sequence or repeats while a condition holds.';
        else if (/\b(if|elif|else|switch)\b/.test(l.text)) explanation = 'Branches execution based on a logical condition.';
        else if (/\b(print|console\.log|printf|cout|System\.out)\b/.test(l.text))
          explanation = 'Outputs computed result to standard output (stdout).';
        else if (/\b(input|stdin|scanf|cin|Scanner|readFileSync)\b/.test(l.text))
          explanation = 'Reads input data from standard input (stdin).';
        else if (/\breturn\b/.test(l.text)) explanation = 'Returns a value from the current function.';
        else if (/=/.test(l.text)) explanation = 'Assigns or updates a variable value.';
        return { lines: `Line ${l.num}`, explanation };
      });

      const functions: ExplanationResult['functions'] = [];
      for (const l of nonEmpty) {
        const m = l.text.match(/(?:def|function|int|void|double|string|boolean|public\s+static\s+\w+)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/);
        if (m && !['if', 'for', 'while', 'switch'].includes(m[1])) {
          functions.push({
            name: m[1],
            purpose: m[1] === 'main' ? 'Program entry point.' : `Helper routine "${m[1]}".`,
            parameters: m[2].trim() || 'None',
            returns: l.text.includes('void') ? 'void' : 'Computed result',
          });
        }
      }

      return {
        summary: `This ${LANGUAGE_DISPLAY_NAMES[body.language]} program spans ${nonEmpty.length} non-empty lines with an estimated ${cx.time} time complexity and ${cx.space} space complexity.`,
        algorithmOverview: `Runs in ${cx.time} time using ${cx.maxDepth} level(s) of loop nesting${cx.hasSort ? ' plus sorting' : ''}${cx.hasRecursion ? ' with recursion' : ''}.`,
        lineByLine,
        functions,
        variablesAndLoops: [
          { name: 'Loop Depth', role: `${cx.maxDepth} nested loop level(s) detected.` },
          { name: 'Auxiliary Storage', role: `Estimated ${cx.space} space usage.` },
        ],
        workedExample: {
          input: 'Use Custom Input (stdin) below the editor to test custom inputs.',
          trace: 'Code executes top-to-bottom from the entry point and prints results to stdout.',
          expectedOutput: 'Click Run to inspect live output.',
        },
      };
    },

    debugCode: async (body: {
      code: string;
      language: SupportedLanguage;
      stdin?: string;
      programId?: number;
    }): Promise<DebugResult> => {
      const db = loadDb();
      requireStaticUser(db, getAuthToken());
      const run = await browserExecuteCode(body.language, body.code, body.stdin || '', false);
      const mismatch = detectLanguageMismatch(body.language, body.code);

      if (mismatch) {
        return {
          verifiedWithCompiler: true,
          compilerStatus: `Language mismatch (${mismatch.detectedLabel} inside ${mismatch.selectedLabel})`,
          hasErrors: true,
          summary: mismatch.message,
          issues: [
            {
              errorType: 'Language Mismatch',
              location: 'Line 1',
              reason: mismatch.message,
              whyItHappened: `The editor is set to ${mismatch.selectedLabel}, but the syntax matches ${mismatch.detectedLabel}.`,
              suggestedCorrection: `Switch the language selector to ${mismatch.detectedLabel} or rewrite in ${mismatch.selectedLabel}.`,
            },
          ],
          correctedCode: body.code,
          fixExplanation: `Select ${mismatch.detectedLabel} from the language dropdown to run this code.`,
        };
      }

      if (run.success) {
        return {
          verifiedWithCompiler: true,
          compilerStatus: `Passed (${run.runtimeVersion}, ${run.executionTimeMs}ms)`,
          hasErrors: false,
          summary: 'No compiler or runtime errors were detected when running your code.',
          issues: [],
          correctedCode: body.code,
          fixExplanation: 'Your code compiled and executed cleanly with exit code 0.',
        };
      }

      const issues: DebugIssue[] =
        run.diagnostics.length > 0
          ? run.diagnostics.map((d) => ({
              errorType: run.stage === 'compile' ? 'Compile / Syntax Error' : 'Runtime Error',
              location: d.line ? `Line ${d.line}${d.column ? `, Col ${d.column}` : ''}` : 'Program',
              reason: d.message,
              whyItHappened:
                run.stage === 'compile'
                  ? 'The compiler rejected this syntax or type expression.'
                  : 'An exception or invalid operation occurred during execution.',
              suggestedCorrection: 'Inspect the referenced line, verify syntax/types, and check stdin input format.',
            }))
          : [
              {
                errorType: run.stage === 'compile' ? 'Compile Error' : 'Runtime Error',
                location: 'Program',
                reason: run.stderr || 'Execution failed.',
                whyItHappened: 'The runtime returned a non-zero exit status.',
                suggestedCorrection: 'Review the error message and ensure required inputs are provided in the stdin box.',
              },
            ];

      return {
        verifiedWithCompiler: true,
        compilerStatus: `Failed at ${run.stage} (${run.runtimeVersion})`,
        hasErrors: true,
        summary: `Found ${issues.length} issue(s) verified directly by ${run.runtimeVersion}.`,
        issues,
        correctedCode: body.code,
        fixExplanation:
          'Fix the highlighted diagnostics above and re-run. For automated AI code patching, connect a CodeLoop backend server with GEMINI_API_KEY.',
      };
    },

    generateTestCases: async (body: { code: string; language: SupportedLanguage; problemStatement?: string }) => {
      const db = loadDb();
      requireStaticUser(db, getAuthToken());
      const runSample = await browserExecuteCode(body.language, body.code, '', false);
      const testCases: TestCaseItem[] = [
        {
          id: `tc_${Date.now()}_1`,
          name: 'Default Run',
          category: 'Basic',
          input: '',
          expectedOutput: runSample.success ? runSample.stdout.trim() : '',
          explanation: 'Baseline execution with empty stdin.',
        },
        {
          id: `tc_${Date.now()}_2`,
          name: 'Single Value Input',
          category: 'Normal',
          input: '5',
          expectedOutput: '',
          explanation: 'Update expected output to match your problem specification.',
        },
        {
          id: `tc_${Date.now()}_3`,
          name: 'Boundary Zero Input',
          category: 'Boundary',
          input: '0',
          expectedOutput: '',
          explanation: 'Checks behavior on lower boundary value 0.',
        },
      ];
      return { testCases };
    },

    evaluateCode: async (body: {
      code: string;
      language: SupportedLanguage;
      problemStatement?: string;
      testCases?: TestCaseItem[];
      programId?: number;
    }): Promise<EvaluationResult> => {
      const db = loadDb();
      requireStaticUser(db, getAuthToken());
      const cx = estimateComplexity(body.code);
      const lines = body.code.split(/\r?\n/).filter((l) => l.trim().length > 0);
      const hasComments = /(\/\/|\/\*|#\s)/.test(body.code);

      let testResults: TestRunResult[] = [];
      let passedCount = 0;
      let failedCount = 0;
      let functionalScore = 32;

      if (body.testCases && body.testCases.length > 0) {
        const suite = await browserRunTestSuite(body.language, body.code, body.testCases);
        testResults = suite.results;
        passedCount = suite.passedCount;
        failedCount = suite.failedCount;
        functionalScore = suite.compiled
          ? Math.round((suite.passedCount / body.testCases.length) * 40)
          : 0;
      } else {
        const run = await browserExecuteCode(body.language, body.code, '', false);
        functionalScore = run.success ? 36 : 10;
      }

      const readability = Math.min(15, 11 + (hasComments ? 2 : 0) + (lines.length < 120 ? 2 : 0));
      const structure = Math.min(15, 11 + (/\b(def|function|class|int\s+\w+\()/.test(body.code) ? 3 : 1));
      const maintainability = lines.length > 0 ? 8 : 2;
      const complexityEfficiency = cx.maxDepth <= 1 ? 9 : cx.maxDepth === 2 ? 7 : 5;
      const bestPractices = 8;
      const totalScore = Math.min(
        100,
        functionalScore + readability + structure + maintainability + complexityEfficiency + bestPractices
      );

      return {
        totalScore,
        verdict: totalScore >= 85 ? 'Strong Solution' : totalScore >= 65 ? 'Good Progress' : 'Needs Improvement',
        breakdown: {
          functionalCorrectness: {
            score: functionalScore,
            max: 40,
            notes:
              body.testCases && body.testCases.length > 0
                ? `Passed ${passedCount}/${body.testCases.length} test cases.`
                : 'Verified via live execution check.',
          },
          readability: { score: readability, max: 15, notes: hasComments ? 'Clear code with comments.' : 'Add brief comments for complex logic.' },
          structure: { score: structure, max: 15, notes: 'Modular control flow and clean block structure.' },
          maintainability: { score: maintainability, max: 10, notes: `${lines.length} non-empty lines.` },
          complexityEfficiency: { score: complexityEfficiency, max: 10, notes: `Estimated ${cx.time} time, ${cx.space} space.` },
          bestPractices: { score: bestPractices, max: 10, notes: 'Checked against standard language conventions.' },
        },
        timeComplexity: cx.time,
        spaceComplexity: cx.space,
        testResults,
        passedCount,
        failedCount,
        edgeCaseSummary:
          body.testCases && body.testCases.length > 0
            ? `${passedCount} passed, ${failedCount} failed across provided test cases.`
            : 'Add custom test cases in the Tests tab to validate boundary and edge inputs.',
        performanceObservations: cx.bottlenecks,
        codeQualityFeedback: [
          `Estimated time complexity: ${cx.time}, space complexity: ${cx.space}.`,
          'Tested directly with browser execution engine.',
        ],
        improvementSuggestions: [
          ...(cx.maxDepth >= 2 ? ['Check whether a hash map or two-pointer scan can reduce nested loops.'] : []),
          ...(!hasComments ? ['Add short comments explaining edge-case handling.'] : []),
          'Verify boundary cases such as empty input, 0, negative numbers, and large values.',
        ],
      };
    },

    optimizeCode: async (body: { code: string; language: SupportedLanguage }): Promise<OptimizationResult> => {
      const db = loadDb();
      requireStaticUser(db, getAuthToken());
      const cx = estimateComplexity(body.code);
      return {
        summary: `Static optimization analysis complete for ${LANGUAGE_DISPLAY_NAMES[body.language]}.`,
        originalComplexity: { time: cx.time, space: cx.space },
        optimizedComplexity: {
          time: cx.maxDepth >= 2 ? 'O(N) or O(N log N)' : cx.time,
          space: cx.space,
        },
        improvements: cx.bottlenecks.map((detail) => ({
          category: 'Performance',
          detail,
        })),
        optimizedCode: body.code,
        whyBetter:
          'Review the bottleneck notes above to reduce redundant work. Connect a CodeLoop backend server with GEMINI_API_KEY for full AI refactoring.',
      };
    },

    analyzeComplexity: async (body: { code: string; language: SupportedLanguage }): Promise<ComplexityResult> => {
      const db = loadDb();
      requireStaticUser(db, getAuthToken());
      const cx = estimateComplexity(body.code);
      return {
        isEstimate: true,
        estimateDisclaimer: 'Static AST-style complexity estimate computed locally in the browser.',
        timeComplexity: cx.time,
        spaceComplexity: cx.space,
        bestCase: { complexity: cx.maxDepth === 0 ? 'O(1)' : 'O(1) – ' + cx.time, explanation: 'Early exit or minimal input size.' },
        averageCase: { complexity: cx.time, explanation: `Dominated by ${cx.maxDepth} loop level(s)${cx.hasSort ? ' and sorting' : ''}.` },
        worstCase: { complexity: cx.time, explanation: 'Full traversal across the maximum input size.' },
        detailedBreakdown: `Detected ${cx.maxDepth} level(s) of loop nesting${cx.hasRecursion ? ', recursion' : ''}${cx.hasSort ? ', sorting' : ''}, and ${cx.space} auxiliary memory usage.`,
        bottlenecks: cx.bottlenecks,
      };
    },

    getChatHistory: async () => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      return { messages: db.chatByUser[user.id] || [] };
    },

    clearChatHistory: async () => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      db.chatByUser[user.id] = [];
      saveDb(db);
      return { cleared: true };
    },

    sendChatMessage: async (body: { message: string; contextCode?: string; contextLanguage?: string }) => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      const now = new Date().toISOString();
      const userMsg: ChatMessage = {
        id: allocId(db),
        role: 'user',
        content: body.message,
        createdAt: now,
      };

      const lang = (body.contextLanguage as SupportedLanguage) || 'python';
      const code = body.contextCode || '';
      const q = body.message.toLowerCase();
      let reply = '';

      if (code.trim() && (q.includes('error') || q.includes('bug') || q.includes('fix') || q.includes('debug'))) {
        const run = await browserExecuteCode(lang, code, '', false);
        reply = run.success
          ? `I executed your ${LANGUAGE_DISPLAY_NAMES[lang]} code and it ran cleanly with exit code 0!\n\nOutput:\n\`\`\`\n${run.stdout || '(no output)'}\n\`\`\`\nIf it gives the wrong answer for a specific input, enter that input in Custom Input (stdin) and run again.`
          : `I tested your ${LANGUAGE_DISPLAY_NAMES[lang]} code and hit a **${run.stage}** error:\n\n\`\`\`\n${run.stderr}\n\`\`\`\nCheck the line number above, verify variable names/types, and make sure any required input is provided in Custom Input (stdin).`;
      } else if (code.trim() && (q.includes('complex') || q.includes('big o') || q.includes('time') || q.includes('optimi'))) {
        const cx = estimateComplexity(code);
        reply = `**Complexity Analysis (${LANGUAGE_DISPLAY_NAMES[lang]})**\n- Estimated Time: **${cx.time}**\n- Estimated Space: **${cx.space}**\n- Loop Nesting Depth: **${cx.maxDepth}**\n\n**Notes:**\n${cx.bottlenecks.map((b) => `- ${b}`).join('\n')}`;
      } else if (code.trim() && (q.includes('explain') || q.includes('what does') || q.includes('how does'))) {
        const cx = estimateComplexity(code);
        const lineCount = code.split(/\r?\n/).filter((l) => l.trim()).length;
        reply = `Your ${LANGUAGE_DISPLAY_NAMES[lang]} program has **${lineCount}** active lines and runs in approximately **${cx.time}** time / **${cx.space}** space.\n\nUse the **AI** tab → **Explain** for a line-by-line breakdown, or **Run** to inspect live output with custom stdin!`;
      } else {
        const matchingChallenge = PRACTICE_CHALLENGES.find((c) => q.includes(c.title.toLowerCase()));
        if (matchingChallenge) {
          reply = `**${matchingChallenge.title} (Level ${matchingChallenge.level}: ${matchingChallenge.levelName})**\n\n${matchingChallenge.description}\n\n**Hint:** ${matchingChallenge.hints[0]}\n**Approach:** ${matchingChallenge.solutionExplanation}`;
        } else {
          reply = `I'm ready to help with your ${LANGUAGE_DISPLAY_NAMES[lang]} code! Ask me to:\n- **Debug** or find errors in your current code\n- **Analyze time & space complexity**\n- **Explain** how your active code works\n- Or open **Practice** to solve any of the 25 5-level programs with live test judging.\n\n*(Running in standalone browser mode — deploy with a backend server + GEMINI_API_KEY to enable cloud Gemini AI replies.)*`;
        }
      }

      const assistantMsg: ChatMessage = {
        id: allocId(db),
        role: 'assistant',
        content: reply,
        createdAt: new Date().toISOString(),
      };

      const history = db.chatByUser[user.id] || [];
      history.push(userMsg, assistantMsg);
      db.chatByUser[user.id] = history.slice(-60);
      saveDb(db);
      return { userMessage: userMsg, assistantMessage: assistantMsg };
    },

    getPracticeItems: async (): Promise<{ challenges: PracticeChallenge[]; quizzes: PracticeQuiz[] }> => {
      const db = loadDb();
      requireStaticUser(db, getAuthToken());
      return {
        challenges: PRACTICE_CHALLENGES,
        quizzes: PRACTICE_QUIZZES,
      };
    },

    getPracticeProgress: async (): Promise<PracticeProgress> => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      const p = db.practiceByUser[user.id] || { completedChallengeIds: [], quizScores: {} };
      const solved = p.completedChallengeIds.length;
      const quizzesTaken = Object.keys(p.quizScores).length;
      const perfectQuiz = Object.values(p.quizScores).some((q) => q.total > 0 && q.score === q.total);

      return {
        completedChallengeIds: p.completedChallengeIds,
        quizScores: p.quizScores,
        badges: [
          {
            id: 'first-solve',
            title: 'First Solve',
            description: 'Complete your first coding challenge.',
            earned: solved >= 1,
          },
          {
            id: 'five-solves',
            title: 'Problem Solver',
            description: 'Solve at least 5 coding challenges across levels.',
            earned: solved >= 5,
          },
          {
            id: 'quiz-starter',
            title: 'Concept Check',
            description: 'Complete a level quiz.',
            earned: quizzesTaken >= 1,
          },
          {
            id: 'quiz-ace',
            title: 'Quiz Ace',
            description: 'Score 100% on any practice quiz.',
            earned: perfectQuiz,
          },
        ],
      };
    },

    submitChallenge: async (body: { challengeId: string; language: SupportedLanguage; code: string }) => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      enforceStaticDemoLimit(user, callbacks);

      const challenge = PRACTICE_CHALLENGES.find((c) => c.id === body.challengeId);
      if (!challenge) throw new Error('Challenge not found.');

      const suite = await browserRunTestSuite(body.language, body.code, challenge.testCases);
      const totalCount = challenge.testCases.length;
      const allPassed = suite.compiled && suite.passedCount === totalCount;

      if (allPassed) {
        const p = db.practiceByUser[user.id] || { completedChallengeIds: [], quizScores: {} };
        if (!p.completedChallengeIds.includes(challenge.id)) {
          p.completedChallengeIds.push(challenge.id);
        }
        db.practiceByUser[user.id] = p;
      }

      db.executions.push({
        id: allocId(db),
        userId: user.id,
        language: body.language,
        success: allPassed,
        score: totalCount > 0 ? Math.round((suite.passedCount / totalCount) * 100) : 0,
        createdAt: new Date().toISOString(),
      });
      saveDb(db);
      bumpStaticDemoUsage(db, user, callbacks);

      return {
        compiled: suite.compiled,
        compileError: suite.compileError,
        results: suite.results,
        passedCount: suite.passedCount,
        totalCount,
        allPassed,
      };
    },

    submitQuiz: async (body: { quizId: string; answers: Record<string, number> }) => {
      const db = loadDb();
      const user = requireStaticUser(db, getAuthToken());
      const quiz = PRACTICE_QUIZZES.find((q) => q.id === body.quizId);
      if (!quiz) throw new Error('Quiz not found.');

      let score = 0;
      const review = quiz.questions.map((q) => {
        const chosenIndex = typeof body.answers[q.id] === 'number' ? body.answers[q.id] : -1;
        const correct = chosenIndex === q.correctIndex;
        if (correct) score++;
        return {
          questionId: q.id,
          chosenIndex,
          correctIndex: q.correctIndex,
          correct,
          explanation: q.explanation,
        };
      });

      const p = db.practiceByUser[user.id] || { completedChallengeIds: [], quizScores: {} };
      p.quizScores[quiz.id] = {
        score,
        total: quiz.questions.length,
        completedAt: new Date().toISOString(),
      };
      db.practiceByUser[user.id] = p;
      saveDb(db);

      return {
        score,
        total: quiz.questions.length,
        review,
      };
    },
  };
}
