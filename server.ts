import 'dotenv/config';
import express from 'express';
import rateLimit from 'express-rate-limit';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  analyzeComplexityWithAi,
  chatWithAiMentor,
  debugCodeWithAi,
  evaluateCodeWithAi,
  explainCodeWithAi,
  generateCodeWithAi,
  generateTestCasesWithAi,
  optimizeCodeWithAi,
} from './server/ai.ts';
import {
  enforceDemoQuota,
  getDemoQuotaStatus,
  handleAdminClaim,
  handleAdminStatus,
  handleAdminUnlock,
  handleChangePassword,
  handleCreateDemoSession,
  handleForgotPassword,
  handleGetAdminLogins,
  handleGetProfile,
  handleLogin,
  handleRegister,
  handleResetPassword,
  handleUpdateProfile,
  incrementDemoUsage,
  requireAdminAccess,
  requireAuth,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { executeCode, runtimeCapabilities, runTestSuite } from './server/compiler.ts';
import { db } from './server/db.ts';
import { PRACTICE_CHALLENGES, PRACTICE_QUIZZES } from './server/practiceData.ts';
import type { DifficultyLevel, SupportedLanguage, TestCaseItem } from './src/types.ts';

const ALLOWED_LANGUAGES = new Set<SupportedLanguage>(['c', 'cpp', 'python', 'java', 'javascript']);
const ALLOWED_DIFFICULTIES = new Set<DifficultyLevel>(['Beginner', 'Intermediate', 'Advanced']);

function parseLanguage(val: unknown): SupportedLanguage {
  if (typeof val === 'string' && ALLOWED_LANGUAGES.has(val as SupportedLanguage)) {
    return val as SupportedLanguage;
  }
  throw new Error('Invalid programming language. Supported: c, cpp, python, java, javascript.');
}

function formatAiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('GEMINI_API_KEY')) {
    return { status: 503, message: 'AI service key is not configured on the server. Please set GEMINI_API_KEY in Settings > Secrets.' };
  }
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return { status: 429, message: 'AI rate limit reached. Please wait a moment and try again.' };
  }
  if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    return { status: 403, message: 'AI API key was rejected. Please verify GEMINI_API_KEY in Settings > Secrets.' };
  }
  return { status: 500, message: msg || 'AI request failed. Please try again.' };
}

function computeCodingStreak(userId: number): number {
  const rows = db
    .prepare(
      `SELECT DISTINCT date(created_at) as d FROM executions WHERE user_id = ?
       UNION
       SELECT DISTINCT date(updated_at) as d FROM programs WHERE user_id = ?
       ORDER BY d DESC`
    )
    .all(userId, userId) as { d: string }[];

  if (rows.length === 0) return 0;

  let streak = 0;
  const today = new Date();
  const cursor = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));

  for (let i = 0; i < rows.length; i++) {
    const rowDate = rows[i].d;
    const expectedStr = cursor.toISOString().slice(0, 10);

    if (rowDate === expectedStr) {
      streak++;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    } else if (i === 0) {
      // Allow streak to remain active if latest activity was yesterday
      cursor.setUTCDate(cursor.getUTCDate() - 1);
      if (rowDate === cursor.toISOString().slice(0, 10)) {
        streak++;
        cursor.setUTCDate(cursor.getUTCDate() - 1);
      } else {
        break;
      }
    } else {
      break;
    }
  }
  return streak;
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Strict origin-allowlist CORS for optional cross-origin frontend (e.g. GitHub Pages -> Render/Cloud Run API)
  const allowedOrigins = new Set(
    (process.env.ALLOWED_ORIGIN || '')
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean)
  );
  if (allowedOrigins.size > 0) {
    app.use('/api', (req, res, next) => {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin.replace(/\/+$/, '') : '';
      if (origin && allowedOrigins.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Admin-Token');
      }
      if (req.method === 'OPTIONS') {
        res.sendStatus(204);
        return;
      }
      next();
    });
  }

  // Rate limiters
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication requests. Please wait a few minutes.' },
  });

  const compilerLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 35,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Execution rate limit exceeded. Please pause briefly before running again.' },
  });

  const aiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 25,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'AI request rate limit exceeded. Please wait a moment.' },
  });

  // Health & runtime capabilities
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, runtimes: runtimeCapabilities });
  });

  // Auth routes
  app.post('/api/auth/register', authLimiter, handleRegister);
  app.post('/api/auth/login', authLimiter, handleLogin);
  app.post('/api/auth/demo', authLimiter, handleCreateDemoSession);
  app.post('/api/auth/forgot-password', authLimiter, handleForgotPassword);
  app.post('/api/auth/reset-password', authLimiter, handleResetPassword);
  app.get('/api/auth/me', requireAuth, handleGetProfile);
  app.put('/api/auth/profile', requireAuth, handleUpdateProfile);
  app.post('/api/auth/change-password', requireAuth, handleChangePassword);

  // Admin Database Logins Viewer (protected by user auth + server-verified admin passcode)
  app.get('/api/admin/status', requireAuth, handleAdminStatus);
  app.post('/api/admin/claim', requireAuth, authLimiter, handleAdminClaim);
  app.post('/api/admin/unlock', requireAuth, authLimiter, handleAdminUnlock);
  app.get('/api/admin/logins', requireAuth, requireAdminAccess, handleGetAdminLogins);

  // Dashboard analytics
  app.get('/api/dashboard/stats', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.user!.id;

      const totalPrograms = (
        db.prepare('SELECT COUNT(*) as c FROM programs WHERE user_id = ?').get(userId) as { c: number }
      ).c;

      const successfulCompilations = (
        db
          .prepare("SELECT COUNT(*) as c FROM executions WHERE user_id = ? AND status = 'passed'")
          .get(userId) as { c: number }
      ).c;

      const errorsDetected = (
        db
          .prepare('SELECT COALESCE(SUM(error_count), 0) as c FROM executions WHERE user_id = ?')
          .get(userId) as { c: number }
      ).c;

      const avgRow = db
        .prepare('SELECT AVG(last_score) as avgScore FROM programs WHERE user_id = ? AND last_score IS NOT NULL')
        .get(userId) as { avgScore: number | null };

      const averageQualityScore = avgRow.avgScore ? Math.round(avgRow.avgScore) : 0;
      const codingStreak = computeCodingStreak(userId);

      const languageUsage = db
        .prepare(
          `SELECT language, COUNT(*) as count
           FROM programs WHERE user_id = ?
           GROUP BY language ORDER BY count DESC`
        )
        .all(userId) as { language: string; count: number }[];

      const trendRows = db
        .prepare(
          `SELECT date(created_at) as date,
                  ROUND(AVG(COALESCE(score, CASE WHEN status = 'passed' THEN 80 ELSE 40 END))) as score,
                  COUNT(*) as runs
           FROM executions
           WHERE user_id = ?
           GROUP BY date(created_at)
           ORDER BY date ASC
           LIMIT 14`
        )
        .all(userId) as { date: string; score: number; runs: number }[];

      const recentActivity = db
        .prepare(
          `SELECT id, title, language, last_compile_status as status, last_score as score, updated_at as updatedAt
           FROM programs
           WHERE user_id = ?
           ORDER BY updated_at DESC
           LIMIT 8`
        )
        .all(userId);

      const completedChallenges = (
        db
          .prepare("SELECT COUNT(*) as c FROM practice_progress WHERE user_id = ? AND item_type = 'challenge'")
          .get(userId) as { c: number }
      ).c;

      const quizzesPassed = (
        db
          .prepare("SELECT COUNT(*) as c FROM practice_progress WHERE user_id = ? AND item_type = 'quiz'")
          .get(userId) as { c: number }
      ).c;

      res.json({
        totalPrograms,
        successfulCompilations,
        errorsDetected,
        averageQualityScore,
        codingStreak,
        languageUsage,
        performanceTrend: trendRows,
        recentActivity,
        completedChallenges,
        quizzesPassed,
      });
    } catch (err) {
      console.error('Dashboard stats error:', err);
      res.status(500).json({ error: 'Unable to load dashboard analytics.' });
    }
  });

  // Programs CRUD & Version History
  app.get('/api/programs', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const language = typeof req.query.language === 'string' ? req.query.language.trim().toLowerCase() : '';

    let query = `
      SELECT p.id, p.user_id as userId, p.title, p.language, p.code, p.stdin,
             p.last_compile_status as lastCompileStatus, p.last_output as lastOutput,
             p.last_score as lastScore, p.last_debug_report as lastDebugReport,
             p.created_at as createdAt, p.updated_at as updatedAt,
             (SELECT COUNT(*) FROM program_versions v WHERE v.program_id = p.id) as versionCount
      FROM programs p
      WHERE p.user_id = ?
    `;
    const params: unknown[] = [userId];

    if (language && ALLOWED_LANGUAGES.has(language as SupportedLanguage)) {
      query += ' AND p.language = ?';
      params.push(language);
    }
    if (search) {
      query += ' AND (LOWER(p.title) LIKE ? OR LOWER(p.code) LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }
    query += ' ORDER BY p.updated_at DESC';

    const rows = db.prepare(query).all(...params);
    res.json({ programs: rows });
  });

  app.post('/api/programs', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.user!.id;
      const demoStatus = getDemoQuotaStatus(userId);
      if (demoStatus.isDemo) {
        const existingCount = (
          db.prepare('SELECT COUNT(*) as c FROM programs WHERE user_id = ?').get(userId) as { c: number }
        ).c;
        if (existingCount >= demoStatus.limit || demoStatus.exceeded) {
          res.status(403).json({
            code: 'DEMO_LIMIT_REACHED',
            demoRunsUsed: Math.max(demoStatus.used, existingCount),
            demoLimit: demoStatus.limit,
            error: `Demo mode is limited to ${demoStatus.limit} codes. Please sign up for a free account to save and run more code.`,
          });
          return;
        }
      }
      const title = typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim().slice(0, 120)
        : 'Untitled Program';
      const language = parseLanguage(req.body?.language);
      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      const stdin = typeof req.body?.stdin === 'string' ? req.body.stdin : '';
      const note = typeof req.body?.note === 'string' && req.body.note.trim()
        ? req.body.note.trim().slice(0, 160)
        : 'Initial saved version';
      const lastCompileStatus = ['passed', 'failed', 'untested'].includes(req.body?.lastCompileStatus)
        ? req.body.lastCompileStatus
        : 'untested';
      const lastOutput = typeof req.body?.lastOutput === 'string' ? req.body.lastOutput.slice(0, 8000) : '';
      const lastScore = typeof req.body?.lastScore === 'number' ? Math.round(req.body.lastScore) : null;
      const lastDebugReport = typeof req.body?.lastDebugReport === 'string' ? req.body.lastDebugReport.slice(0, 8000) : null;

      const info = db
        .prepare(
          `INSERT INTO programs (user_id, title, language, code, stdin, last_compile_status, last_output, last_score, last_debug_report)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(userId, title, language, code, stdin, lastCompileStatus, lastOutput, lastScore, lastDebugReport);

      const programId = Number(info.lastInsertRowid);
      db.prepare(
        `INSERT INTO program_versions (program_id, version_number, code, note, score) VALUES (?, 1, ?, ?, ?)`
      ).run(programId, code, note, lastScore);

      const created = db
        .prepare(
          `SELECT id, user_id as userId, title, language, code, stdin,
                  last_compile_status as lastCompileStatus, last_output as lastOutput,
                  last_score as lastScore, last_debug_report as lastDebugReport,
                  created_at as createdAt, updated_at as updatedAt, 1 as versionCount
           FROM programs WHERE id = ?`
        )
        .get(programId);

      res.status(201).json({ program: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save program.' });
    }
  });

  app.put('/api/programs/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.user!.id;
      const programId = Number(req.params.id);
      if (!Number.isInteger(programId)) {
        res.status(400).json({ error: 'Invalid program ID.' });
        return;
      }

      const existing = db
        .prepare('SELECT * FROM programs WHERE id = ? AND user_id = ?')
        .get(programId, userId) as
        | {
            id: number;
            title: string;
            language: string;
            code: string;
            stdin: string;
            last_compile_status: string;
            last_output: string;
            last_score: number | null;
            last_debug_report: string | null;
          }
        | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Program not found.' });
        return;
      }

      const title = typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim().slice(0, 120)
        : existing.title;
      const language = req.body?.language ? parseLanguage(req.body.language) : existing.language;
      const code = typeof req.body?.code === 'string' ? req.body.code : existing.code;
      const stdin = typeof req.body?.stdin === 'string' ? req.body.stdin : existing.stdin;
      const lastCompileStatus = ['passed', 'failed', 'untested'].includes(req.body?.lastCompileStatus)
        ? req.body.lastCompileStatus
        : existing.last_compile_status;
      const lastOutput = typeof req.body?.lastOutput === 'string' ? req.body.lastOutput.slice(0, 8000) : existing.last_output;
      const lastScore = typeof req.body?.lastScore === 'number' ? Math.round(req.body.lastScore) : existing.last_score;
      const lastDebugReport =
        typeof req.body?.lastDebugReport === 'string'
          ? req.body.lastDebugReport.slice(0, 8000)
          : existing.last_debug_report;
      const note = typeof req.body?.note === 'string' && req.body.note.trim()
        ? req.body.note.trim().slice(0, 160)
        : 'Updated code';

      db.prepare(
        `UPDATE programs
         SET title = ?, language = ?, code = ?, stdin = ?,
             last_compile_status = ?, last_output = ?, last_score = ?, last_debug_report = ?,
             updated_at = datetime('now')
         WHERE id = ? AND user_id = ?`
      ).run(title, language, code, stdin, lastCompileStatus, lastOutput, lastScore, lastDebugReport, programId, userId);

      // Save a new version snapshot if code changed
      if (code !== existing.code || req.body?.forceVersion) {
        const verRow = db
          .prepare('SELECT COALESCE(MAX(version_number), 0) as maxV FROM program_versions WHERE program_id = ?')
          .get(programId) as { maxV: number };
        db.prepare(
          'INSERT INTO program_versions (program_id, version_number, code, note, score) VALUES (?, ?, ?, ?, ?)'
        ).run(programId, verRow.maxV + 1, code, note, lastScore);
      }

      const updated = db
        .prepare(
          `SELECT p.id, p.user_id as userId, p.title, p.language, p.code, p.stdin,
                  p.last_compile_status as lastCompileStatus, p.last_output as lastOutput,
                  p.last_score as lastScore, p.last_debug_report as lastDebugReport,
                  p.created_at as createdAt, p.updated_at as updatedAt,
                  (SELECT COUNT(*) FROM program_versions v WHERE v.program_id = p.id) as versionCount
           FROM programs p WHERE p.id = ?`
        )
        .get(programId);

      res.json({ program: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update program.' });
    }
  });

  app.delete('/api/programs/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    const programId = Number(req.params.id);
    if (!Number.isInteger(programId)) {
      res.status(400).json({ error: 'Invalid program ID.' });
      return;
    }

    const result = db.prepare('DELETE FROM programs WHERE id = ? AND user_id = ?').run(programId, userId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Program not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.get('/api/programs/:id/versions', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    const programId = Number(req.params.id);
    const owns = db.prepare('SELECT id FROM programs WHERE id = ? AND user_id = ?').get(programId, userId);
    if (!owns) {
      res.status(404).json({ error: 'Program not found.' });
      return;
    }

    const versions = db
      .prepare(
        `SELECT id, program_id as programId, version_number as versionNumber, code, note, score, created_at as createdAt
         FROM program_versions
         WHERE program_id = ?
         ORDER BY version_number DESC`
      )
      .all(programId);

    res.json({ versions });
  });

  // Execution History routes (scoped strictly to authenticated user)
  app.get('/api/executions', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    const language = typeof req.query.language === 'string' ? req.query.language.trim().toLowerCase() : '';

    let query = `
      SELECT id, program_id as programId, language, status, stage,
             code, stdin, stdout, stderr, error_count as errorCount,
             score, execution_time_ms as executionTimeMs, created_at as createdAt
      FROM executions
      WHERE user_id = ?
    `;
    const params: unknown[] = [userId];

    if (language && ALLOWED_LANGUAGES.has(language as SupportedLanguage)) {
      query += ' AND language = ?';
      params.push(language);
    }

    query += ' ORDER BY id DESC LIMIT 100';
    const executions = db.prepare(query).all(...params);
    res.json({ executions });
  });

  app.delete('/api/executions/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    const execId = Number(req.params.id);
    if (!Number.isInteger(execId)) {
      res.status(400).json({ error: 'Invalid execution ID.' });
      return;
    }

    const result = db.prepare('DELETE FROM executions WHERE id = ? AND user_id = ?').run(execId, userId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Execution record not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.delete('/api/executions', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare('DELETE FROM executions WHERE user_id = ?').run(req.user!.id);
    res.json({ cleared: true });
  });

  // Real Compiler & Execution routes
  app.post('/api/compiler/run', requireAuth, compilerLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const language = parseLanguage(req.body?.language);
      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      const stdin = typeof req.body?.stdin === 'string' ? req.body.stdin : '';
      const compileOnly = Boolean(req.body?.compileOnly);
      const programId = typeof req.body?.programId === 'number' ? req.body.programId : null;

      if (!code.trim()) {
        res.status(400).json({ error: 'Source code cannot be empty.' });
        return;
      }

      if (!compileOnly && !enforceDemoQuota(req.user!.id, res)) {
        return;
      }

      const result = await executeCode({ language, code, stdin, compileOnly });

      let demoRunsUsed: number | undefined;
      // Record execution metrics for dashboard analytics
      if (result.stage !== 'unavailable' && result.stage !== 'mismatch') {
        if (!compileOnly) {
          demoRunsUsed = incrementDemoUsage(req.user!.id);
        }
        const errorCount = result.success
          ? 0
          : Math.max(1, result.diagnostics.filter((d) => d.severity === 'error').length);

        db.prepare(
          `INSERT INTO executions (user_id, program_id, language, status, stage, code, stdin, stdout, stderr, error_count, execution_time_ms)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          req.user!.id,
          programId,
          language,
          result.success ? 'passed' : 'failed',
          result.stage,
          code.slice(0, 32000),
          stdin.slice(0, 16000),
          result.stdout.slice(0, 16000),
          result.stderr.slice(0, 16000),
          errorCount,
          result.executionTimeMs
        );

        if (programId) {
          db.prepare(
            `UPDATE programs
             SET last_compile_status = ?, last_output = ?, updated_at = datetime('now')
             WHERE id = ? AND user_id = ?`
          ).run(
            result.success ? 'passed' : 'failed',
            (result.stdout || result.stderr).slice(0, 8000),
            programId,
            req.user!.id
          );
        }
      }

      res.json(demoRunsUsed !== undefined ? { ...result, demoRunsUsed } : result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Execution error.' });
    }
  });

  app.post('/api/compiler/run-tests', requireAuth, compilerLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const language = parseLanguage(req.body?.language);
      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      const testCases = Array.isArray(req.body?.testCases) ? (req.body.testCases as TestCaseItem[]) : [];

      if (!code.trim()) {
        res.status(400).json({ error: 'Source code cannot be empty.' });
        return;
      }
      if (testCases.length === 0) {
        res.status(400).json({ error: 'Provide at least one test case to run.' });
        return;
      }

      if (!enforceDemoQuota(req.user!.id, res)) {
        return;
      }

      const suite = await runTestSuite(language, code, testCases);
      const demoRunsUsed = incrementDemoUsage(req.user!.id);
      const passedCount = suite.results.filter((r) => r.passed).length;
      const failedCount = suite.results.length - passedCount;

      db.prepare(
        `INSERT INTO executions (user_id, language, status, error_count, execution_time_ms)
         VALUES (?, ?, ?, ?, ?)`
      ).run(
        req.user!.id,
        language,
        suite.compiled && failedCount === 0 ? 'passed' : 'failed',
        failedCount,
        suite.results.reduce((acc, r) => acc + r.executionTimeMs, 0)
      );

      res.json({ ...suite, passedCount, failedCount, demoRunsUsed });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to execute test cases.' });
    }
  });

  // AI Routes (All powered by real server-side Gemini API calls)
  app.post('/api/ai/generate', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      const language = parseLanguage(req.body?.language);
      const difficulty = ALLOWED_DIFFICULTIES.has(req.body?.difficulty)
        ? (req.body.difficulty as DifficultyLevel)
        : 'Intermediate';

      if (prompt.length < 4) {
        res.status(400).json({ error: 'Please enter a clearer description of what code to generate.' });
        return;
      }

      if (!enforceDemoQuota(req.user!.id, res)) {
        return;
      }

      const data = await generateCodeWithAi({ prompt, language, difficulty });
      const demoRunsUsed = incrementDemoUsage(req.user!.id);
      res.json({ ...data, demoRunsUsed });
    } catch (err) {
      const e = formatAiError(err);
      res.status(e.status).json({ error: e.message });
    }
  });

  app.post('/api/ai/explain', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const language = parseLanguage(req.body?.language);
      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      const beginnerFriendly = Boolean(req.body?.beginnerFriendly);
      const focusMode = ['full', 'line-by-line', 'functions', 'algorithms'].includes(req.body?.focusMode)
        ? req.body.focusMode
        : 'full';

      if (!code.trim()) {
        res.status(400).json({ error: 'Please provide code to explain.' });
        return;
      }

      const data = await explainCodeWithAi({ code, language, beginnerFriendly, focusMode });
      res.json(data);
    } catch (err) {
      const e = formatAiError(err);
      res.status(e.status).json({ error: e.message });
    }
  });

  app.post('/api/ai/debug', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const language = parseLanguage(req.body?.language);
      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      const stdin = typeof req.body?.stdin === 'string' ? req.body.stdin : '';
      const programId = typeof req.body?.programId === 'number' ? req.body.programId : null;

      if (!code.trim()) {
        res.status(400).json({ error: 'Please provide code to debug.' });
        return;
      }

      const data = await debugCodeWithAi({ code, language, stdin });

      if (data.issues.length > 0) {
        db.prepare(
          `INSERT INTO executions (user_id, program_id, language, status, error_count, execution_time_ms)
           VALUES (?, ?, ?, 'failed', ?, 0)`
        ).run(req.user!.id, programId, language, data.issues.length);
      }

      if (programId) {
        db.prepare(
          `UPDATE programs SET last_debug_report = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`
        ).run(data.summary.slice(0, 4000), programId, req.user!.id);
      }

      res.json(data);
    } catch (err) {
      const e = formatAiError(err);
      res.status(e.status).json({ error: e.message });
    }
  });

  app.post('/api/ai/test-cases', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const language = parseLanguage(req.body?.language);
      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      const problemStatement = typeof req.body?.problemStatement === 'string' ? req.body.problemStatement.trim() : '';

      if (!code.trim()) {
        res.status(400).json({ error: 'Please provide code to generate test cases for.' });
        return;
      }

      const testCases = await generateTestCasesWithAi({ code, language, problemStatement });
      res.json({ testCases });
    } catch (err) {
      const e = formatAiError(err);
      res.status(e.status).json({ error: e.message });
    }
  });

  app.post('/api/ai/evaluate', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const language = parseLanguage(req.body?.language);
      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      const problemStatement = typeof req.body?.problemStatement === 'string' ? req.body.problemStatement.trim() : '';
      const testCases = Array.isArray(req.body?.testCases) ? (req.body.testCases as TestCaseItem[]) : undefined;
      const programId = typeof req.body?.programId === 'number' ? req.body.programId : null;

      if (!code.trim()) {
        res.status(400).json({ error: 'Please provide code to evaluate.' });
        return;
      }

      const data = await evaluateCodeWithAi({ code, language, problemStatement, testCases });

      db.prepare(
        `INSERT INTO executions (user_id, program_id, language, status, error_count, score, execution_time_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        req.user!.id,
        programId,
        language,
        data.failedCount === 0 ? 'passed' : 'failed',
        data.failedCount,
        data.totalScore,
        data.testResults.reduce((acc, r) => acc + r.executionTimeMs, 0)
      );

      if (programId) {
        db.prepare(
          `UPDATE programs
           SET last_score = ?, last_compile_status = ?, updated_at = datetime('now')
           WHERE id = ? AND user_id = ?`
        ).run(data.totalScore, data.failedCount === 0 ? 'passed' : 'failed', programId, req.user!.id);
      }

      res.json(data);
    } catch (err) {
      const e = formatAiError(err);
      res.status(e.status).json({ error: e.message });
    }
  });

  app.post('/api/ai/optimize', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const language = parseLanguage(req.body?.language);
      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      if (!code.trim()) {
        res.status(400).json({ error: 'Please provide code to optimize.' });
        return;
      }
      const data = await optimizeCodeWithAi({ code, language });
      res.json(data);
    } catch (err) {
      const e = formatAiError(err);
      res.status(e.status).json({ error: e.message });
    }
  });

  app.post('/api/ai/complexity', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const language = parseLanguage(req.body?.language);
      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      if (!code.trim()) {
        res.status(400).json({ error: 'Please provide code to analyze.' });
        return;
      }
      const data = await analyzeComplexityWithAi({ code, language });
      res.json(data);
    } catch (err) {
      const e = formatAiError(err);
      res.status(e.status).json({ error: e.message });
    }
  });

  // AI Assistant Chat with DB history
  app.get('/api/ai/chat/history', requireAuth, (req: AuthenticatedRequest, res) => {
    const messages = db
      .prepare(
        `SELECT id, role, content, created_at as createdAt
         FROM chat_messages
         WHERE user_id = ?
         ORDER BY id ASC
         LIMIT 100`
      )
      .all(req.user!.id);
    res.json({ messages });
  });

  app.delete('/api/ai/chat/history', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare('DELETE FROM chat_messages WHERE user_id = ?').run(req.user!.id);
    res.json({ cleared: true });
  });

  app.post('/api/ai/chat', requireAuth, aiLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.user!.id;
      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      const contextCode = typeof req.body?.contextCode === 'string' ? req.body.contextCode : undefined;
      const contextLanguage = typeof req.body?.contextLanguage === 'string' ? req.body.contextLanguage : undefined;

      if (!message) {
        res.status(400).json({ error: 'Message cannot be empty.' });
        return;
      }

      const history = db
        .prepare('SELECT role, content FROM chat_messages WHERE user_id = ? ORDER BY id DESC LIMIT 12')
        .all(userId)
        .reverse() as { role: 'user' | 'assistant'; content: string }[];

      const userInsert = db
        .prepare("INSERT INTO chat_messages (user_id, role, content) VALUES (?, 'user', ?)")
        .run(userId, message);

      const replyText = await chatWithAiMentor({ history, message, contextCode, contextLanguage });

      const aiInsert = db
        .prepare("INSERT INTO chat_messages (user_id, role, content) VALUES (?, 'assistant', ?)")
        .run(userId, replyText);

      const userMsg = db
        .prepare('SELECT id, role, content, created_at as createdAt FROM chat_messages WHERE id = ?')
        .get(Number(userInsert.lastInsertRowid));
      const aiMsg = db
        .prepare('SELECT id, role, content, created_at as createdAt FROM chat_messages WHERE id = ?')
        .get(Number(aiInsert.lastInsertRowid));

      res.json({ userMessage: userMsg, assistantMessage: aiMsg });
    } catch (err) {
      const e = formatAiError(err);
      res.status(e.status).json({ error: e.message });
    }
  });

  // Learning & Practice routes
  app.get('/api/practice/items', requireAuth, (_req, res) => {
    res.json({ challenges: PRACTICE_CHALLENGES, quizzes: PRACTICE_QUIZZES });
  });

  app.get('/api/practice/progress', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    const rows = db
      .prepare('SELECT item_type, item_id, score, total, completed_at FROM practice_progress WHERE user_id = ?')
      .all(userId) as { item_type: string; item_id: string; score: number; total: number; completed_at: string }[];

    const completedChallengeIds = rows.filter((r) => r.item_type === 'challenge').map((r) => r.item_id);
    const quizScores: Record<string, { score: number; total: number; completedAt: string }> = {};
    for (const r of rows.filter((r) => r.item_type === 'quiz')) {
      quizScores[r.item_id] = { score: r.score, total: r.total, completedAt: r.completed_at };
    }

    const totalRuns = (
      db.prepare("SELECT COUNT(*) as c FROM executions WHERE user_id = ? AND status = 'passed'").get(userId) as {
        c: number;
      }
    ).c;

    const badges = [
      {
        id: 'first-compile',
        title: 'Clean Compiler',
        description: 'Successfully compile and execute at least 1 program.',
        earned: totalRuns >= 1,
      },
      {
        id: 'challenge-starter',
        title: 'Problem Solver',
        description: 'Pass all test cases on your first coding challenge.',
        earned: completedChallengeIds.length >= 1,
      },
      {
        id: 'dsa-builder',
        title: 'DSA Practitioner',
        description: 'Solve 3 or more coding challenges across difficulty tiers.',
        earned: completedChallengeIds.length >= 3,
      },
      {
        id: 'quiz-ace',
        title: 'Theory Master',
        description: 'Score 100% on any CS fundamentals quiz.',
        earned: Object.values(quizScores).some((q) => q.score === q.total && q.total > 0),
      },
    ];

    res.json({ completedChallengeIds, quizScores, badges });
  });

  app.post('/api/practice/submit-challenge', requireAuth, compilerLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.user!.id;
      const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId : '';
      const language = parseLanguage(req.body?.language);
      const code = typeof req.body?.code === 'string' ? req.body.code : '';

      const challenge = PRACTICE_CHALLENGES.find((c) => c.id === challengeId);
      if (!challenge) {
        res.status(404).json({ error: 'Practice challenge not found.' });
        return;
      }

      if (!enforceDemoQuota(userId, res)) {
        return;
      }

      const suite = await runTestSuite(language, code, challenge.testCases);
      const demoRunsUsed = incrementDemoUsage(userId);
      const passedCount = suite.results.filter((r) => r.passed).length;
      const allPassed = suite.compiled && passedCount === challenge.testCases.length;

      db.prepare(
        `INSERT INTO executions (user_id, language, status, error_count, score, execution_time_ms)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        userId,
        language,
        allPassed ? 'passed' : 'failed',
        challenge.testCases.length - passedCount,
        Math.round((passedCount / challenge.testCases.length) * 100),
        suite.results.reduce((acc, r) => acc + r.executionTimeMs, 0)
      );

      if (allPassed) {
        db.prepare(
          `INSERT INTO practice_progress (user_id, item_type, item_id, score, total, completed_at)
           VALUES (?, 'challenge', ?, ?, ?, datetime('now'))
           ON CONFLICT(user_id, item_type, item_id)
           DO UPDATE SET score = excluded.score, total = excluded.total, completed_at = datetime('now')`
        ).run(userId, challenge.id, passedCount, challenge.testCases.length);
      }

      res.json({
        compiled: suite.compiled,
        compileError: suite.compileError,
        results: suite.results,
        passedCount,
        totalCount: challenge.testCases.length,
        allPassed,
        demoRunsUsed,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to evaluate submission.' });
    }
  });

  app.post('/api/practice/submit-quiz', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    const quizId = typeof req.body?.quizId === 'string' ? req.body.quizId : '';
    const answers = req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};

    const quiz = PRACTICE_QUIZZES.find((q) => q.id === quizId);
    if (!quiz) {
      res.status(404).json({ error: 'Quiz not found.' });
      return;
    }

    let score = 0;
    const review = quiz.questions.map((q) => {
      const chosen = typeof answers[q.id] === 'number' ? answers[q.id] : -1;
      const correct = chosen === q.correctIndex;
      if (correct) score++;
      return {
        questionId: q.id,
        chosenIndex: chosen,
        correctIndex: q.correctIndex,
        correct,
        explanation: q.explanation,
      };
    });

    db.prepare(
      `INSERT INTO practice_progress (user_id, item_type, item_id, score, total, completed_at)
       VALUES (?, 'quiz', ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id, item_type, item_id)
       DO UPDATE SET score = MAX(score, excluded.score), total = excluded.total, completed_at = datetime('now')`
    ).run(userId, quiz.id, score, quiz.questions.length);

    res.json({ score, total: quiz.questions.length, review });
  });

  // Frontend serving (Vite dev middleware or built static dist/)
  const isProduction = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProduction || !fs.existsSync(distDir)) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CodeLoop server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CodeLoop server:', err);
  process.exit(1);
});
