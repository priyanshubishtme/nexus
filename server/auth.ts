import type { Request, Response, NextFunction, Router } from 'express';
import express from 'express';
import type { DB } from './db.ts';
import { audit, nowIso } from './db.ts';
import type { Config } from './config.ts';
import { randomId, sha256, verifyPassword, hashPassword, dummyPasswordHash } from './lib/crypto.ts';
import { loginSchema, changePasswordSchema } from '../shared/schemas.ts';
import { HttpError, parse } from './lib/http.ts';

export interface SessionRow {
  tokenHash: string;
  userId: string;
  csrfToken: string;
  locked: number;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    session?: SessionRow;
  }
}

const MAX_FAILED = 8;
const LOCKOUT_MS = 15 * 60_000;

export function cookieName(cfg: Config) {
  return cfg.secureCookies ? '__Host-nexus_session' : 'nexus_session';
}

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return undefined;
}

function setSessionCookie(res: Response, cfg: Config, token: string) {
  res.cookie(cookieName(cfg), token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: cfg.secureCookies,
    path: '/',
    maxAge: cfg.sessionMaxMs,
  });
}

/** Simple in-memory sliding-window limiter keyed by IP (single-process app). */
class AttemptLimiter {
  private hits = new Map<string, number[]>();
  private max: number;
  private windowMs: number;
  constructor(max: number, windowMs: number) {
    this.max = max;
    this.windowMs = windowMs;
  }
  check(key: string): boolean {
    const now = Date.now();
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < this.windowMs);
    this.hits.set(key, list);
    return list.length < this.max;
  }
  hit(key: string) {
    const list = this.hits.get(key) ?? [];
    list.push(Date.now());
    this.hits.set(key, list);
  }
  reset(key: string) {
    this.hits.delete(key);
  }
}

export function createAuth(db: DB, cfg: Config) {
  const limiter = new AttemptLimiter(10, 15 * 60_000);

  function loadSession(req: Request): SessionRow | undefined {
    const token = readCookie(req, cookieName(cfg));
    if (!token || token.length > 200) return undefined;
    const row = db.prepare('SELECT * FROM sessions WHERE tokenHash = ?').get(sha256(token)) as SessionRow | undefined;
    if (!row) return undefined;
    const now = Date.now();
    if (Date.parse(row.expiresAt) < now) {
      db.prepare('DELETE FROM sessions WHERE tokenHash = ?').run(row.tokenHash);
      return undefined;
    }
    // Idle sessions lock automatically; they stay valid but require the password again.
    if (!row.locked && now - Date.parse(row.lastSeenAt) > cfg.sessionIdleMs) {
      db.prepare('UPDATE sessions SET locked = 1 WHERE tokenHash = ?').run(row.tokenHash);
      row.locked = 1;
      audit(db, 'session.idle-lock', '', req.ip);
    }
    return row;
  }

  /** Attach session; reject unauthenticated (401) and locked (423) requests. */
  function requireAuth(req: Request, _res: Response, next: NextFunction) {
    const s = loadSession(req);
    if (!s) return next(new HttpError(401, 'Authentication required'));
    if (s.locked) return next(new HttpError(423, 'Session locked'));
    req.session = s;
    // Touch at most every 30s to limit writes; passive polling still counts as activity.
    if (Date.now() - Date.parse(s.lastSeenAt) > 30_000) {
      db.prepare('UPDATE sessions SET lastSeenAt = ? WHERE tokenHash = ?').run(nowIso(), s.tokenHash);
    }
    next();
  }

  /** Synchronizer-token CSRF check for state-changing requests carrying a session. */
  function requireCsrf(req: Request, _res: Response, next: NextFunction) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const s = req.session ?? loadSession(req);
    const header = req.get('x-csrf-token');
    if (!s || !header || header !== s.csrfToken) return next(new HttpError(403, 'CSRF token missing or invalid'));
    next();
  }

  const router: Router = express.Router();

  router.get('/status', (req, res) => {
    const users = (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
    const s = loadSession(req);
    res.json({
      initialized: users > 0,
      authenticated: Boolean(s),
      locked: Boolean(s?.locked),
      csrfToken: s ? s.csrfToken : null,
      username: s ? (db.prepare('SELECT username FROM users WHERE id = ?').get(s.userId) as { username: string })?.username : null,
    });
  });

  router.post('/login', async (req, res, next) => {
    try {
      const ip = req.ip ?? 'unknown';
      if (!limiter.check(ip)) throw new HttpError(429, 'Too many attempts. Wait 15 minutes.');
      const { username, password } = parse(loginSchema, req.body);
      const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username) as
        | { id: string; passwordHash: string; failedAttempts: number; lockedUntil: string | null }
        | undefined;
      if (user?.lockedUntil && Date.parse(user.lockedUntil) > Date.now()) {
        limiter.hit(ip);
        throw new HttpError(429, 'Account temporarily locked after repeated failures.');
      }
      const ok = await verifyPassword(password, user?.passwordHash ?? (await dummyPasswordHash(cfg.scryptN)));
      if (!user || !ok) {
        limiter.hit(ip);
        if (user) {
          const failed = user.failedAttempts + 1;
          db.prepare('UPDATE users SET failedAttempts = ?, lockedUntil = ? WHERE id = ?').run(
            failed,
            failed >= MAX_FAILED ? new Date(Date.now() + LOCKOUT_MS).toISOString() : null,
            user.id,
          );
        }
        audit(db, 'login.failure', username.slice(0, 64), ip);
        throw new HttpError(401, 'Invalid credentials');
      }
      limiter.reset(ip);
      db.prepare('UPDATE users SET failedAttempts = 0, lockedUntil = NULL WHERE id = ?').run(user.id);
      // Rotate: a fresh token per login prevents session fixation.
      const old = readCookie(req, cookieName(cfg));
      if (old) db.prepare('DELETE FROM sessions WHERE tokenHash = ?').run(sha256(old));
      db.prepare('DELETE FROM sessions WHERE expiresAt < ?').run(nowIso());
      const token = randomId(32);
      const csrf = randomId(24);
      const now = nowIso();
      db.prepare(
        'INSERT INTO sessions(tokenHash, userId, csrfToken, locked, userAgent, createdAt, lastSeenAt, expiresAt) VALUES (?,?,?,?,?,?,?,?)',
      ).run(sha256(token), user.id, csrf, 0, (req.get('user-agent') ?? '').slice(0, 200), now, now, new Date(Date.now() + cfg.sessionMaxMs).toISOString());
      setSessionCookie(res, cfg, token);
      audit(db, 'login.success', '', ip);
      res.json({ ok: true, csrfToken: csrf });
    } catch (e) {
      next(e);
    }
  });

  router.post('/logout', requireCsrf, (req, res) => {
    const token = readCookie(req, cookieName(cfg));
    if (token) db.prepare('DELETE FROM sessions WHERE tokenHash = ?').run(sha256(token));
    res.clearCookie(cookieName(cfg), { path: '/', sameSite: 'strict', secure: cfg.secureCookies, httpOnly: true });
    audit(db, 'logout', '', req.ip);
    res.json({ ok: true });
  });

  router.post('/lock', requireCsrf, (req, res) => {
    const s = loadSession(req);
    if (s) db.prepare('UPDATE sessions SET locked = 1 WHERE tokenHash = ?').run(s.tokenHash);
    audit(db, 'session.lock', '', req.ip);
    res.json({ ok: true });
  });

  router.post('/unlock', requireCsrf, async (req, res, next) => {
    try {
      const ip = req.ip ?? 'unknown';
      if (!limiter.check(ip)) throw new HttpError(429, 'Too many attempts. Wait 15 minutes.');
      const s = loadSession(req);
      if (!s) throw new HttpError(401, 'Authentication required');
      const password = String(req.body?.password ?? '').slice(0, 1024);
      const user = db.prepare('SELECT passwordHash FROM users WHERE id = ?').get(s.userId) as { passwordHash: string };
      if (!(await verifyPassword(password, user.passwordHash))) {
        limiter.hit(ip);
        audit(db, 'unlock.failure', '', ip);
        throw new HttpError(401, 'Invalid password');
      }
      limiter.reset(ip);
      db.prepare('UPDATE sessions SET locked = 0, lastSeenAt = ? WHERE tokenHash = ?').run(nowIso(), s.tokenHash);
      audit(db, 'unlock.success', '', ip);
      res.json({ ok: true });
    } catch (e) {
      next(e);
    }
  });

  router.post('/change-password', requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = parse(changePasswordSchema, req.body);
      const s = req.session!;
      const user = db.prepare('SELECT passwordHash FROM users WHERE id = ?').get(s.userId) as { passwordHash: string };
      if (!(await verifyPassword(currentPassword, user.passwordHash))) throw new HttpError(401, 'Current password is incorrect');
      const hash = await hashPassword(newPassword, cfg.scryptN);
      db.prepare('UPDATE users SET passwordHash = ?, updatedAt = ? WHERE id = ?').run(hash, nowIso(), s.userId);
      // Revoke every other session.
      db.prepare('DELETE FROM sessions WHERE userId = ? AND tokenHash != ?').run(s.userId, s.tokenHash);
      audit(db, 'password.change', '', req.ip);
      res.json({ ok: true });
    } catch (e) {
      next(e);
    }
  });

  router.get('/sessions', requireAuth, (req, res) => {
    const rows = db
      .prepare('SELECT tokenHash, userAgent, createdAt, lastSeenAt, locked FROM sessions WHERE userId = ? ORDER BY lastSeenAt DESC')
        .all(req.session!.userId) as unknown as (SessionRow & { userAgent: string })[];
    res.json(
      rows.map((r) => ({
        id: r.tokenHash.slice(0, 12),
        current: r.tokenHash === req.session!.tokenHash,
        userAgent: r.userAgent,
        createdAt: r.createdAt,
        lastSeenAt: r.lastSeenAt,
        locked: Boolean(r.locked),
      })),
    );
  });

  router.post('/sessions/revoke-others', requireAuth, requireCsrf, (req, res) => {
    db.prepare('DELETE FROM sessions WHERE userId = ? AND tokenHash != ?').run(req.session!.userId, req.session!.tokenHash);
    audit(db, 'sessions.revoke', '', req.ip);
    res.json({ ok: true });
  });

  /** Re-verify the account password for destructive or exporting operations. */
  async function confirmPassword(req: Request, password: unknown) {
    const s = req.session!;
    const user = db.prepare('SELECT passwordHash FROM users WHERE id = ?').get(s.userId) as { passwordHash: string };
    if (typeof password !== 'string' || !(await verifyPassword(password, user.passwordHash))) {
      audit(db, 'reauth.failure', req.path, req.ip);
      throw new HttpError(401, 'Password confirmation failed');
    }
  }

  return { router, requireAuth, requireCsrf, confirmPassword };
}

export async function createUser(db: DB, username: string, password: string, N: number) {
  const now = nowIso();
  const hash = await hashPassword(password, N);
  db.prepare('INSERT INTO users(id, username, passwordHash, createdAt, updatedAt) VALUES (?,?,?,?,?)').run(randomId(), username, hash, now, now);
}
