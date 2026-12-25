import crypto from 'crypto';
import { Router } from 'express';
import { db, logActivity } from '../db/database.ts';
import {
  clearSessionCookie,
  createSession,
  hashPassword,
  requireAuth,
  setSessionCookie,
  verifyPassword,
  type AuthedRequest,
} from '../middleware/auth.ts';

export const authRouter = Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

authRouter.post('/register', (req, res) => {
  try {
    const { name, email, password, major } = req.body ?? {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const rawPassword = typeof password === 'string' ? password : '';
    const cleanMajor =
      typeof major === 'string' && major.trim().length > 0
        ? major.trim().slice(0, 80)
        : 'Computer Science';

    if (cleanName.length < 2 || cleanName.length > 80) {
      res.status(400).json({ error: 'Please enter your full name (2–80 characters).' });
      return;
    }
    if (!EMAIL_REGEX.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (rawPassword.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }

    const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(cleanEmail);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    const id = `usr_${crypto.randomUUID()}`;
    const { hash, salt } = hashPassword(rawPassword);
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, password_salt, major, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, cleanName, cleanEmail, hash, salt, cleanMajor, now, now);

    const { token } = createSession(id);
    setSessionCookie(req, res, token);

    logActivity(id, 'account_created', 'Joined EduSync AI');

    const user = db
      .prepare(
        `SELECT id, name, email, major, study_goal, daily_goal_minutes, theme_preference, created_at
         FROM users WHERE id = ?`
      )
      .get(id);

    res.status(201).json({ user, token });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Unable to create your account right now. Please try again.' });
  }
});

authRouter.post('/login', (req, res) => {
  try {
    const { email, password } = req.body ?? {};
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const rawPassword = typeof password === 'string' ? password : '';

    if (!cleanEmail || !rawPassword) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const row = db
      .prepare(
        `SELECT id, name, email, password_hash, password_salt, major, study_goal,
                daily_goal_minutes, theme_preference, created_at
         FROM users WHERE email = ?`
      )
      .get(cleanEmail) as
      | {
          id: string;
          name: string;
          email: string;
          password_hash: string;
          password_salt: string;
          major: string;
          study_goal: string;
          daily_goal_minutes: number;
          theme_preference: string;
          created_at: string;
        }
      | undefined;

    if (!row || !verifyPassword(rawPassword, row.password_hash, row.password_salt)) {
      res.status(401).json({ error: 'Invalid email or password. Please check your credentials.' });
      return;
    }

    const { token } = createSession(row.id);
    setSessionCookie(req, res, token);

    const { password_hash: _h, password_salt: _s, ...safeUser } = row;
    res.json({ user: safeUser, token });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Unable to sign in right now. Please try again.' });
  }
});

authRouter.post('/logout', requireAuth, (req: AuthedRequest, res) => {
  try {
    if (req.sessionTokenHash) {
      db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(req.sessionTokenHash);
    }
    clearSessionCookie(req, res);
    res.json({ success: true });
  } catch (err) {
    console.error('Logout error:', err);
    res.status(500).json({ error: 'Failed to log out cleanly.' });
  }
});

authRouter.get('/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user });
});

authRouter.patch('/profile', requireAuth, (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const { name, major, study_goal, daily_goal_minutes, theme_preference } =
      req.body ?? {};

    const cleanName =
      typeof name === 'string' && name.trim().length >= 2
        ? name.trim().slice(0, 80)
        : req.user!.name;
    const cleanMajor =
      typeof major === 'string' ? major.trim().slice(0, 80) : req.user!.major;
    const cleanGoal =
      typeof study_goal === 'string' ? study_goal.trim().slice(0, 240) : req.user!.study_goal;
    const cleanMinutes =
      typeof daily_goal_minutes === 'number' && daily_goal_minutes >= 10 && daily_goal_minutes <= 600
        ? Math.round(daily_goal_minutes)
        : req.user!.daily_goal_minutes;
    const cleanTheme =
      theme_preference === 'light' || theme_preference === 'dark'
        ? theme_preference
        : req.user!.theme_preference;

    db.prepare(
      `UPDATE users
       SET name = ?, major = ?, study_goal = ?, daily_goal_minutes = ?,
           theme_preference = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      cleanName,
      cleanMajor,
      cleanGoal,
      cleanMinutes,
      cleanTheme,
      new Date().toISOString(),
      userId
    );

    const updated = db
      .prepare(
        `SELECT id, name, email, major, study_goal, daily_goal_minutes, theme_preference, created_at
         FROM users WHERE id = ?`
      )
      .get(userId);

    res.json({ user: updated });
  } catch (err) {
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Could not update profile settings.' });
  }
});

authRouter.post('/change-password', requireAuth, (req: AuthedRequest, res) => {
  try {
    const userId = req.user!.id;
    const { currentPassword, newPassword } = req.body ?? {};
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
      res.status(400).json({ error: 'Current password and new password are required.' });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      return;
    }

    const row = db
      .prepare(`SELECT password_hash, password_salt FROM users WHERE id = ?`)
      .get(userId) as { password_hash: string; password_salt: string } | undefined;

    if (!row || !verifyPassword(currentPassword, row.password_hash, row.password_salt)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }

    const { hash, salt } = hashPassword(newPassword);
    db.prepare(
      `UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?`
    ).run(hash, salt, new Date().toISOString(), userId);

    res.json({ success: true, message: 'Password updated successfully.' });
  } catch (err) {
    console.error('Change password error:', err);
    res.status(500).json({ error: 'Could not update password.' });
  }
});
