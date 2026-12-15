export type SupportedLanguage = 'c' | 'cpp' | 'python' | 'java' | 'javascript';

export type DifficultyLevel = 'Beginner' | 'Intermediate' | 'Advanced';

export type NavSection =
  | 'dashboard'
  | 'studio'
  | 'generator'
  | 'explainer'
  | 'debugger'
  | 'evaluator'
  | 'tests'
  | 'optimizer'
  | 'complexity'
  | 'assistant'
  | 'history'
  | 'practice'
  | 'logins'
  | 'settings';

export interface AdminDatabaseUser {
  id: number;
  name: string;
  email: string;
  isDemo: boolean;
  defaultLanguage: SupportedLanguage;
  createdAt: string;
  lastLoginAt: string | null;
  loginCount: number;
  programCount: number;
  executionCount: number;
}

export interface AdminLoginEvent {
  id: number;
  userId: number;
  userName: string;
  userEmail: string;
  isDemo: boolean;
  eventType: 'register' | 'login' | 'demo';
  ipAddress: string;
  userAgent: string;
  createdAt: string;
}

export interface AdminLoginsResponse {
  summary: {
    totalUsers: number;
    registeredUsers: number;
    demoUsers: number;
    totalLoginEvents: number;
    activeToday: number;
  };
  users: AdminDatabaseUser[];
  recentLogins: AdminLoginEvent[];
}

export interface UserProfile {
  id: number;
  name: string;
  email: string;
  bio: string;
  defaultLanguage: SupportedLanguage;
  fontSize: number;
  tabSize: number;
  wordWrap: boolean;
  minimap: boolean;
  createdAt: string;
  isDemo?: boolean;
  demoRunsUsed?: number;
  demoLimit?: number;
}

export interface CompilerDiagnostic {
  line: number | null;
  column: number | null;
  severity: 'error' | 'warning';
  message: string;
}

export interface ExecutionResult {
  success: boolean;
  stage: 'compile' | 'runtime' | 'unavailable' | 'mismatch';
  detectedLanguage?: SupportedLanguage;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  executionTimeMs: number;
  compileTimeMs: number;
  memoryKb: number | null;
  diagnostics: CompilerDiagnostic[];
  runtimeVersion: string;
}

export interface TestCaseItem {
  id: string;
  name: string;
  category: 'Basic' | 'Normal' | 'Boundary' | 'Edge' | 'Invalid' | 'Custom';
  input: string;
  expectedOutput: string;
  explanation?: string;
}

export interface TestRunResult extends TestCaseItem {
  actualOutput: string;
  stderr: string;
  passed: boolean;
  executionTimeMs: number;
  timedOut: boolean;
}

export interface ProgramRecord {
  id: number;
  userId: number;
  title: string;
  language: SupportedLanguage;
  code: string;
  stdin: string;
  lastCompileStatus: 'passed' | 'failed' | 'untested';
  lastOutput: string;
  lastScore: number | null;
  lastDebugReport: string | null;
  versionCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProgramVersion {
  id: number;
  programId: number;
  versionNumber: number;
  code: string;
  note: string;
  score: number | null;
  createdAt: string;
}

export interface ExecutionHistoryRecord {
  id: number;
  programId: number | null;
  language: SupportedLanguage;
  status: 'passed' | 'failed';
  stage: 'compile' | 'runtime' | 'unavailable' | 'mismatch';
  code: string;
  stdin: string;
  stdout: string;
  stderr: string;
  errorCount: number;
  score: number | null;
  executionTimeMs: number;
  createdAt: string;
}

export interface DashboardStats {
  totalPrograms: number;
  successfulCompilations: number;
  errorsDetected: number;
  averageQualityScore: number;
  codingStreak: number;
  languageUsage: { language: string; count: number }[];
  performanceTrend: { date: string; score: number; runs: number }[];
  recentActivity: {
    id: number;
    title: string;
    language: SupportedLanguage;
    status: 'passed' | 'failed' | 'untested';
    score: number | null;
    updatedAt: string;
  }[];
  completedChallenges: number;
  quizzesPassed: number;
}

export interface ExplanationResult {
  summary: string;
  algorithmOverview: string;
  lineByLine: { lines: string; explanation: string }[];
  functions: { name: string; purpose: string; parameters: string; returns: string }[];
  variablesAndLoops: { name: string; role: string }[];
  workedExample: { input: string; trace: string; expectedOutput: string };
}

export interface DebugIssue {
  errorType: string;
  location: string;
  reason: string;
  whyItHappened: string;
  suggestedCorrection: string;
}

export interface DebugResult {
  verifiedWithCompiler: boolean;
  compilerStatus: string;
  hasErrors: boolean;
  summary: string;
  issues: DebugIssue[];
  correctedCode: string;
  fixExplanation: string;
}

export interface EvaluationBreakdown {
  functionalCorrectness: { score: number; max: 40; notes: string };
  readability: { score: number; max: 15; notes: string };
  structure: { score: number; max: 15; notes: string };
  maintainability: { score: number; max: 10; notes: string };
  complexityEfficiency: { score: number; max: 10; notes: string };
  bestPractices: { score: number; max: 10; notes: string };
}

export interface EvaluationResult {
  totalScore: number;
  verdict: string;
  breakdown: EvaluationBreakdown;
  timeComplexity: string;
  spaceComplexity: string;
  testResults: TestRunResult[];
  passedCount: number;
  failedCount: number;
  edgeCaseSummary: string;
  performanceObservations: string[];
  codeQualityFeedback: string[];
  improvementSuggestions: string[];
}

export interface OptimizationResult {
  summary: string;
  originalComplexity: { time: string; space: string };
  optimizedComplexity: { time: string; space: string };
  improvements: { category: string; detail: string }[];
  optimizedCode: string;
  whyBetter: string;
}

export interface ComplexityResult {
  isEstimate: boolean;
  estimateDisclaimer: string;
  timeComplexity: string;
  spaceComplexity: string;
  bestCase: { complexity: string; explanation: string };
  averageCase: { complexity: string; explanation: string };
  worstCase: { complexity: string; explanation: string };
  detailedBreakdown: string;
  bottlenecks: string[];
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface PracticeChallenge {
  id: string;
  level: 1 | 2 | 3 | 4 | 5;
  levelName: string;
  title: string;
  difficulty: DifficultyLevel;
  category: string;
  description: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  hints: string[];
  solutionExplanation: string;
  starterCode: Record<SupportedLanguage, string>;
  solutionCode: Record<SupportedLanguage, string>;
  testCases: TestCaseItem[];
}

export interface PracticeQuiz {
  id: string;
  level: 1 | 2 | 3 | 4 | 5;
  levelName: string;
  title: string;
  difficulty: DifficultyLevel;
  topic: string;
  questions: {
    id: string;
    question: string;
    codeSnippet?: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }[];
}

export interface PracticeProgress {
  completedChallengeIds: string[];
  quizScores: Record<string, { score: number; total: number; completedAt: string }>;
  badges: {
    id: string;
    title: string;
    description: string;
    earned: boolean;
  }[];
}

export interface EditorTab {
  id: string;
  programId?: number;
  title: string;
  language: SupportedLanguage;
  code: string;
  stdin: string;
  dirty?: boolean;
}
