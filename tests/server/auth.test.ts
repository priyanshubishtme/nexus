import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { startServer, Client, PASSWORD, type TestCtx } from './helpers.ts';
import { hashPassword, verifyPassword } from '../../server/lib/crypto.ts';

let ctx: TestCtx;
beforeEach(async () => {
  ctx = await startServer();
});
afterEach(async () => {
  await ctx.close();
});

describe('password hashing', () => {
  it('hashes with scrypt and verifies', async () => {
    const h = await hashPassword('a very good password', 2 ** 10);
    expect(h.startsWith('scrypt$1024$8$1$')).toBe(true);
    expect(h).not.toContain('a very good password');
    expect(await verifyPassword('a very good password', h)).toBe(true);
    expect(await verifyPassword('wrong', h)).toBe(false);
  });
});

describe('authentication', () => {
  it('rejects unauthenticated access to data', async () => {
    const c = new Client(ctx.base);
    expect((await c.req('GET', '/api/r/journal')).status).toBe(401);
    expect((await c.req('GET', '/api/s/settings')).status).toBe(401);
    expect((await c.req('GET', '/api/vault/items')).status).toBe(401);
  });

  it('has no public registration endpoint', async () => {
    const c = new Client(ctx.base);
    const r = await c.req('POST', '/api/auth/register', { username: 'x', password: 'y'.repeat(20) });
    expect([401, 404]).toContain(r.status);
    const count = ctx.db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number };
    expect(count.n).toBe(1);
  });

  it('logs in with an HttpOnly SameSite=Strict cookie and stores only a token hash', async () => {
    const c = new Client(ctx.base);
    const r = await c.login();
    expect(r.status).toBe(200);
    const set = r.headers.get('set-cookie')!;
    expect(set).toMatch(/HttpOnly/i);
    expect(set).toMatch(/SameSite=Strict/i);
    const token = c.cookie.split('=')[1];
    const rows = ctx.db.prepare('SELECT tokenHash FROM sessions').all() as { tokenHash: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).not.toBe(token);
    expect((await c.req('GET', '/api/r/journal')).status).toBe(200);
  });

  it('rejects wrong passwords with a generic message', async () => {
    const c = new Client(ctx.base);
    const bad = await c.login('nope');
    expect(bad.status).toBe(401);
    const unknown = await c.req('POST', '/api/auth/login', { username: 'ghost', password: 'nope' });
    expect(unknown.status).toBe(401);
    expect(unknown.json.error).toBe(bad.json.error);
  });

  it('rate limits repeated failures', async () => {
    const c = new Client(ctx.base);
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await c.login('wrong-' + i)).status);
    expect(statuses).toContain(429);
    // Even the right password is refused while limited.
    expect((await c.login()).status).toBe(429);
  });

  it('requires a CSRF token for state-changing requests', async () => {
    const c = new Client(ctx.base);
    await c.login();
    const csrf = c.csrf;
    c.csrf = '';
    expect((await c.req('POST', '/api/r/reminders', { text: 'x' })).status).toBe(403);
    c.csrf = 'forged';
    expect((await c.req('POST', '/api/r/reminders', { text: 'x' })).status).toBe(403);
    c.csrf = csrf;
    expect((await c.req('POST', '/api/r/reminders', { text: 'x' })).status).toBe(201);
  });

  it('rejects cross-origin and non-JSON writes', async () => {
    const c = new Client(ctx.base);
    await c.login();
    expect((await c.req('POST', '/api/r/reminders', { text: 'x' }, { origin: 'https://evil.example' })).status).toBe(403);
    const form = await fetch(ctx.base + '/api/r/reminders', {
      method: 'POST',
      headers: { cookie: c.cookie, 'x-csrf-token': c.csrf, 'content-type': 'application/x-www-form-urlencoded' },
      body: 'text=x',
    });
    expect(form.status).toBe(415);
  });

  it('locks and unlocks a session with the password', async () => {
    const c = new Client(ctx.base);
    await c.login();
    expect((await c.req('POST', '/api/auth/lock', {})).status).toBe(200);
    expect((await c.req('GET', '/api/r/tasks')).status).toBe(423);
    expect((await c.req('POST', '/api/auth/unlock', { password: 'wrong' })).status).toBe(401);
    expect((await c.req('POST', '/api/auth/unlock', { password: PASSWORD })).status).toBe(200);
    expect((await c.req('GET', '/api/r/tasks')).status).toBe(200);
  });

  it('auto-locks idle sessions', async () => {
    const c = new Client(ctx.base);
    await c.login();
    ctx.db.prepare('UPDATE sessions SET lastSeenAt = ?').run(new Date(Date.now() - 2 * ctx.cfg.sessionIdleMs).toISOString());
    expect((await c.req('GET', '/api/r/tasks')).status).toBe(423);
  });

  it('expires sessions past their absolute lifetime', async () => {
    const c = new Client(ctx.base);
    await c.login();
    ctx.db.prepare('UPDATE sessions SET expiresAt = ?').run(new Date(Date.now() - 1000).toISOString());
    expect((await c.req('GET', '/api/r/tasks')).status).toBe(401);
  });

  it('logout destroys the session server-side', async () => {
    const c = new Client(ctx.base);
    await c.login();
    const cookie = c.cookie;
    await c.req('POST', '/api/auth/logout', {});
    c.cookie = cookie;
    expect((await c.req('GET', '/api/r/tasks')).status).toBe(401);
  });

  it('changes password and revokes other sessions', async () => {
    const a = new Client(ctx.base);
    const b = new Client(ctx.base);
    await a.login();
    await b.login();
    const r = await a.req('POST', '/api/auth/change-password', { currentPassword: PASSWORD, newPassword: 'an even better passphrase' });
    expect(r.status).toBe(200);
    expect((await b.req('GET', '/api/r/tasks')).status).toBe(401);
    expect((await a.req('GET', '/api/r/tasks')).status).toBe(200);
  });

  it('sends security headers including a strict CSP', async () => {
    const r = await fetch(ctx.base + '/api/health');
    const csp = r.headers.get('content-security-policy')!;
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('referrer-policy')).toBe('no-referrer');
    expect(r.headers.get('x-powered-by')).toBeNull();
  });
});
