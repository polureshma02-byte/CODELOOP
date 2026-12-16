import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { db, DEMO_CODE_LIMIT, mapUserRow, recordLoginEvent, type DbUserRow } from './db.ts';

function resolveJwtSecret(): string {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16) {
    return process.env.JWT_SECRET.trim();
  }
  const existing = db
    .prepare("SELECT value FROM app_settings WHERE key = 'jwt_secret'")
    .get() as { value: string } | undefined;
  if (existing?.value && existing.value.length >= 32) {
    return existing.value;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES ('jwt_secret', ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(generated);
  return generated;
}

const JWT_SECRET = resolveJwtSecret();
const JWT_EXPIRES_IN = '7d';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: number;
    email: string;
    name: string;
  };
}

export function signToken(user: { id: number; email: string; name: string }): string {
  return jwt.sign({ sub: user.id, email: user.email, name: user.name }, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN,
  });
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice(7).trim();
  try {
    const payload = jwt.verify(token, JWT_SECRET) as unknown as { sub: number; email: string; name: string };
    const row = db.prepare('SELECT id, email, name FROM users WHERE id = ?').get(payload.sub) as
      | { id: number; email: string; name: string }
      | undefined;

    if (!row) {
      res.status(401).json({ error: 'Account no longer exists. Please sign in again.' });
      return;
    }

    req.user = row;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid token. Please sign in again.' });
  }
}

export async function handleRegister(req: Request, res: Response): Promise<void> {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2 || name.length > 80) {
      res.status(400).json({ error: 'Full name must be between 2 and 80 characters.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = db
      .prepare('INSERT INTO users (name, email, password_hash, is_demo) VALUES (?, ?, ?, 0)')
      .run(name, email, passwordHash);

    const userId = Number(result.lastInsertRowid);
    recordLoginEvent({
      userId,
      eventType: 'register',
      ipAddress: getClientIp(req),
      userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '',
    });

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as DbUserRow;
    const token = signToken({ id: userRow.id, email: userRow.email, name: userRow.name });

    res.status(201).json({ token, user: mapUserRow(userRow) });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Unable to create account right now.' });
  }
}

export async function handleLogin(req: Request, res: Response): Promise<void> {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as DbUserRow | undefined;
    if (!userRow) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const valid = await bcrypt.compare(password, userRow.password_hash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    recordLoginEvent({
      userId: userRow.id,
      eventType: 'login',
      ipAddress: getClientIp(req),
      userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '',
    });

    const refreshed = db.prepare('SELECT * FROM users WHERE id = ?').get(userRow.id) as DbUserRow;
    const token = signToken({ id: refreshed.id, email: refreshed.email, name: refreshed.name });
    res.json({ token, user: mapUserRow(refreshed) });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Unable to sign in right now.' });
  }
}

export function getDemoQuotaStatus(userId: number): {
  isDemo: boolean;
  used: number;
  limit: number;
  exceeded: boolean;
} {
  const row = db
    .prepare('SELECT email, is_demo, demo_runs_used FROM users WHERE id = ?')
    .get(userId) as { email: string; is_demo?: number; demo_runs_used?: number } | undefined;
  if (!row) {
    return { isDemo: false, used: 0, limit: DEMO_CODE_LIMIT, exceeded: false };
  }
  const isDemo = Boolean(row.is_demo) || row.email.endsWith('@codeloop.student');
  const used = Number(row.demo_runs_used ?? 0);
  return {
    isDemo,
    used,
    limit: DEMO_CODE_LIMIT,
    exceeded: isDemo && used >= DEMO_CODE_LIMIT,
  };
}

export function enforceDemoQuota(userId: number, res: Response): boolean {
  const status = getDemoQuotaStatus(userId);
  if (status.exceeded) {
    res.status(403).json({
      code: 'DEMO_LIMIT_REACHED',
      demoRunsUsed: status.used,
      demoLimit: status.limit,
      error: `Demo mode is limited to ${status.limit} codes. Please sign up for a free account to continue coding.`,
    });
    return false;
  }
  return true;
}

export function incrementDemoUsage(userId: number): number {
  const status = getDemoQuotaStatus(userId);
  if (!status.isDemo) return 0;
  db.prepare('UPDATE users SET demo_runs_used = COALESCE(demo_runs_used, 0) + 1 WHERE id = ?').run(userId);
  return status.used + 1;
}

export async function handleCreateDemoSession(req: Request, res: Response): Promise<void> {
  try {
    const suffix = crypto.randomBytes(3).toString('hex');
    const email = `demo-${suffix}@codeloop.student`;
    const randomPass = crypto.randomBytes(16).toString('hex');
    const passwordHash = await bcrypt.hash(randomPass, 10);

    const result = db
      .prepare('INSERT INTO users (name, email, password_hash, bio, is_demo, demo_runs_used) VALUES (?, ?, ?, ?, 1, 0)')
      .run(
        'Guest (Demo)',
        email,
        passwordHash,
        'Exploring CodeLoop in Demo Mode (up to 2 codes).'
      );

    const userId = Number(result.lastInsertRowid);
    recordLoginEvent({
      userId,
      eventType: 'demo',
      ipAddress: getClientIp(req),
      userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '',
    });

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as DbUserRow;
    const token = signToken({ id: userRow.id, email: userRow.email, name: userRow.name });

    res.status(201).json({ token, user: mapUserRow(userRow) });
  } catch (err) {
    console.error('Demo session error:', err);
    res.status(500).json({ error: 'Unable to launch demo workspace.' });
  }
}

export function handleForgotPassword(req: Request, res: Response): void {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }

    const userRow = db.prepare('SELECT id, email FROM users WHERE email = ?').get(email) as
      | { id: number; email: string }
      | undefined;

    if (!userRow) {
      // Return generic success to avoid email enumeration
      res.json({
        message: 'If an account matches that email, a password reset code has been generated.',
      });
      return;
    }

    const resetCode = crypto.randomInt(100000, 999999).toString();
    const tokenHash = crypto.createHash('sha256').update(resetCode).digest('hex');

    db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(userRow.id);
    db.prepare(
      `INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, datetime('now', '+15 minutes'))`
    ).run(userRow.id, tokenHash);

    // Since local demo instances do not have an external SMTP relay configured,
    // surface the one-time code in development/demo mode so the workflow can be verified end-to-end.
    res.json({
      message: 'A 6-digit password reset code has been issued (valid for 15 minutes).',
      demoResetCode: process.env.SMTP_HOST ? undefined : resetCode,
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Unable to initiate password reset.' });
  }
}

export async function handleResetPassword(req: Request, res: Response): Promise<void> {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (!email || !code || newPassword.length < 8) {
      res.status(400).json({ error: 'Valid email, 6-digit reset code, and a password of at least 8 characters are required.' });
      return;
    }

    const userRow = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: number } | undefined;
    if (!userRow) {
      res.status(400).json({ error: 'Invalid or expired reset code.' });
      return;
    }

    const tokenHash = crypto.createHash('sha256').update(code).digest('hex');
    const resetRow = db
      .prepare(
        `SELECT id FROM password_resets
         WHERE user_id = ? AND token_hash = ? AND used = 0 AND expires_at > datetime('now')
         ORDER BY id DESC LIMIT 1`
      )
      .get(userRow.id, tokenHash) as { id: number } | undefined;

    if (!resetRow) {
      res.status(400).json({ error: 'Invalid or expired reset code.' });
      return;
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, userRow.id);
    db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(resetRow.id);

    res.json({ message: 'Password updated successfully. You can now sign in with your new password.' });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'Unable to reset password.' });
  }
}

export function handleGetProfile(req: AuthenticatedRequest, res: Response): void {
  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as DbUserRow;
  res.json({ user: mapUserRow(userRow) });
}

export async function handleUpdateProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const userId = req.user!.id;
    const current = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as DbUserRow;

    const name = typeof req.body?.name === 'string' && req.body.name.trim().length >= 2
      ? req.body.name.trim().slice(0, 80)
      : current.name;
    const bio = typeof req.body?.bio === 'string'
      ? req.body.bio.trim().slice(0, 300)
      : current.bio;
    const allowedLangs = ['c', 'cpp', 'python', 'java', 'javascript'];
    const defaultLanguage = allowedLangs.includes(req.body?.defaultLanguage)
      ? req.body.defaultLanguage
      : current.default_language;
    const fontSize =
      typeof req.body?.fontSize === 'number' && req.body.fontSize >= 11 && req.body.fontSize <= 22
        ? Math.round(req.body.fontSize)
        : current.font_size;
    const tabSize =
      typeof req.body?.tabSize === 'number' && [2, 4].includes(req.body.tabSize)
        ? req.body.tabSize
        : current.tab_size;
    const wordWrap = typeof req.body?.wordWrap === 'boolean' ? (req.body.wordWrap ? 1 : 0) : current.word_wrap;
    const minimap = typeof req.body?.minimap === 'boolean' ? (req.body.minimap ? 1 : 0) : current.minimap;

    db.prepare(`
      UPDATE users
      SET name = ?, bio = ?, default_language = ?, font_size = ?, tab_size = ?, word_wrap = ?, minimap = ?
      WHERE id = ?
    `).run(name, bio, defaultLanguage, fontSize, tabSize, wordWrap, minimap, userId);

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as DbUserRow;
    res.json({ user: mapUserRow(updated) });
  } catch (err) {
    console.error('Update profile error:', err);
    res.status(500).json({ error: 'Unable to save profile preferences.' });
  }
}

export async function handleChangePassword(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const userId = req.user!.id;
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      return;
    }

    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as { password_hash: string };
    const valid = await bcrypt.compare(currentPassword, row.password_hash);
    if (!valid) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, userId);
    res.json({ message: 'Password changed successfully.' });
  } catch (err) {
    console.error('Change password error:', err);
    res.status(500).json({ error: 'Unable to update password.' });
  }
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function getClaimedAdminHash(): string | null {
  const row = db.prepare(`SELECT value FROM app_settings WHERE key = 'admin_passcode_hash'`).get() as
    | { value: string }
    | undefined;
  return row ? row.value : null;
}

function signAdminToken(userId: number): string {
  return jwt.sign({ sub: userId, scope: 'admin-logins' }, JWT_SECRET, { expiresIn: '2h' });
}

function timingSafeCompareText(a: string, b: string): boolean {
  const aBuf = crypto.createHash('sha256').update(a).digest();
  const bBuf = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export function handleAdminStatus(_req: AuthenticatedRequest, res: Response): void {
  const configuredViaEnv = getEnvAdminPasscode().length > 0;
  const hasClaimedPasscode = Boolean(getClaimedAdminHash());
  res.json({
    configuredViaEnv,
    needsSetup: !configuredViaEnv && !hasClaimedPasscode,
  });
}

export async function handleAdminClaim(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    if (getEnvAdminPasscode().length > 0) {
      res.status(409).json({ error: 'Admin passcode is already managed via server environment settings.' });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 8 || passcode.length > 128) {
      res.status(400).json({ error: 'Admin passcode must be between 8 and 128 characters.' });
      return;
    }

    const hash = await bcrypt.hash(passcode, 10);
    const info = db
      .prepare(`INSERT OR IGNORE INTO app_settings (key, value) VALUES ('admin_passcode_hash', ?)`)
      .run(hash);

    if (info.changes === 0) {
      res.status(409).json({ error: 'Admin passcode has already been claimed. Please sign in with the existing passcode.' });
      return;
    }

    const adminToken = signAdminToken(req.user!.id);
    res.status(201).json({ adminToken, message: 'Admin database viewer passcode configured.' });
  } catch (err) {
    console.error('Admin claim error:', err);
    res.status(500).json({ error: 'Unable to configure admin passcode.' });
  }
}

export async function handleAdminUnlock(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode) {
      res.status(400).json({ error: 'Admin passcode is required.' });
      return;
    }

    const envPasscode = getEnvAdminPasscode();
    let valid = false;

    if (envPasscode.length > 0) {
      // Server environment passcode always overrides any claimed fallback hash
      valid = timingSafeCompareText(passcode, envPasscode);
    } else {
      const claimedHash = getClaimedAdminHash();
      if (!claimedHash) {
        res.status(409).json({ error: 'Admin passcode has not been set up yet.' });
        return;
      }
      valid = await bcrypt.compare(passcode, claimedHash);
    }

    if (!valid) {
      res.status(403).json({ error: 'Incorrect admin passcode.' });
      return;
    }

    const adminToken = signAdminToken(req.user!.id);
    res.json({ adminToken });
  } catch (err) {
    console.error('Admin unlock error:', err);
    res.status(500).json({ error: 'Unable to verify admin passcode.' });
  }
}

export function requireAdminAccess(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const adminToken = typeof req.headers['x-admin-token'] === 'string' ? req.headers['x-admin-token'].trim() : '';
  if (!adminToken) {
    res.status(403).json({ error: 'Admin unlock required to view database logins.' });
    return;
  }

  try {
    const payload = jwt.verify(adminToken, JWT_SECRET) as unknown as { sub: number; scope?: string };
    if (payload.scope !== 'admin-logins' || payload.sub !== req.user?.id) {
      res.status(403).json({ error: 'Invalid admin session. Please unlock again.' });
      return;
    }
    next();
  } catch {
    res.status(403).json({ error: 'Admin session expired. Please unlock again.' });
  }
}

export function handleGetAdminLogins(_req: AuthenticatedRequest, res: Response): void {
  try {
    const users = db
      .prepare(
        `SELECT u.id,
                u.name,
                u.email,
                COALESCE(u.is_demo, CASE WHEN u.email LIKE 'demo-%@codeloop.student' THEN 1 ELSE 0 END) as isDemo,
                u.default_language as defaultLanguage,
                u.created_at as createdAt,
                COALESCE(u.last_login_at, u.created_at) as lastLoginAt,
                COALESCE(u.login_count, 1) as loginCount,
                (SELECT COUNT(*) FROM programs p WHERE p.user_id = u.id) as programCount,
                (SELECT COUNT(*) FROM executions e WHERE e.user_id = u.id) as executionCount
         FROM users u
         ORDER BY COALESCE(u.last_login_at, u.created_at) DESC, u.id DESC
         LIMIT 500`
      )
      .all() as {
        id: number;
        name: string;
        email: string;
        isDemo: number;
        defaultLanguage: string;
        createdAt: string;
        lastLoginAt: string | null;
        loginCount: number;
        programCount: number;
        executionCount: number;
      }[];

    const recentLogins = db
      .prepare(
        `SELECT l.id,
                l.user_id as userId,
                u.name as userName,
                u.email as userEmail,
                COALESCE(u.is_demo, CASE WHEN u.email LIKE 'demo-%@codeloop.student' THEN 1 ELSE 0 END) as isDemo,
                l.event_type as eventType,
                l.ip_address as ipAddress,
                l.user_agent as userAgent,
                l.created_at as createdAt
         FROM login_events l
         JOIN users u ON u.id = l.user_id
         ORDER BY l.id DESC
         LIMIT 150`
      )
      .all() as {
        id: number;
        userId: number;
        userName: string;
        userEmail: string;
        isDemo: number;
        eventType: 'register' | 'login' | 'demo';
        ipAddress: string;
        userAgent: string;
        createdAt: string;
      }[];

    const totalEventsRow = db.prepare('SELECT COUNT(*) as c FROM login_events').get() as { c: number };
    const activeTodayRow = db
      .prepare(`SELECT COUNT(*) as c FROM users WHERE date(COALESCE(last_login_at, created_at)) = date('now')`)
      .get() as { c: number };

    const formattedUsers = users.map((u) => ({
      ...u,
      isDemo: Boolean(u.isDemo),
    }));

    const registeredUsers = formattedUsers.filter((u) => !u.isDemo).length;
    const demoUsers = formattedUsers.length - registeredUsers;

    res.json({
      summary: {
        totalUsers: formattedUsers.length,
        registeredUsers,
        demoUsers,
        totalLoginEvents: totalEventsRow.c,
        activeToday: activeTodayRow.c,
      },
      users: formattedUsers,
      recentLogins: recentLogins.map((r) => ({
        ...r,
        isDemo: Boolean(r.isDemo),
      })),
    });
  } catch (err) {
    console.error('Admin logins fetch error:', err);
    res.status(500).json({ error: 'Unable to load database login records.' });
  }
}
