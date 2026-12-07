import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { db, mapUserRow, seedStarterWorkspaceForUser, type DbUserRow } from './db.ts';

const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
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
    const payload = jwt.verify(token, JWT_SECRET) as { sub: number; email: string; name: string };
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
      .prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
      .run(name, email, passwordHash);

    const userId = Number(result.lastInsertRowid);
    seedStarterWorkspaceForUser(userId);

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

    const token = signToken({ id: userRow.id, email: userRow.email, name: userRow.name });
    res.json({ token, user: mapUserRow(userRow) });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Unable to sign in right now.' });
  }
}

export async function handleCreateDemoSession(_req: Request, res: Response): Promise<void> {
  try {
    const suffix = crypto.randomBytes(3).toString('hex');
    const email = `demo-${suffix}@codeloop.student`;
    const randomPass = crypto.randomBytes(16).toString('hex');
    const passwordHash = await bcrypt.hash(randomPass, 10);

    const result = db
      .prepare('INSERT INTO users (name, email, password_hash, bio) VALUES (?, ?, ?, ?)')
      .run(
        'Aarav Sharma (Demo)',
        email,
        passwordHash,
        'B.Tech CSE (AI & ML) student practicing algorithms, C/C++, and Python.'
      );

    const userId = Number(result.lastInsertRowid);
    seedStarterWorkspaceForUser(userId);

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
