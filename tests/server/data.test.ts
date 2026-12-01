import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { startServer, Client, PASSWORD, type TestCtx } from './helpers.ts';
import { seedDemo } from '../../server/lib/demo.ts';
import { advanceDate } from '../../server/routes/resources.ts';

let ctx: TestCtx;
let c: Client;
beforeEach(async () => {
  ctx = await startServer();
  c = new Client(ctx.base);
  await c.login();
});
afterEach(async () => {
  await ctx.close();
});

const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'hello' }] }] };

describe('resource CRUD', () => {
  it('creates, reads, updates, filters and deletes journal entries', async () => {
    const created = await c.req('POST', '/api/r/journal', { entryDate: '2026-11-30', title: 'Day', content: doc, text: 'hello world', tags: ['a'], mood: 4 });
    expect(created.status).toBe(201);
    expect(created.json.tags).toEqual(['a']);
    expect(created.json.private).toBe(false);
    const id = created.json.id;
    const upd = await c.req('PATCH', `/api/r/journal/${id}`, { mood: 5 });
    expect(upd.json.mood).toBe(5);
    expect(upd.json.title).toBe('Day');
    expect((await c.req('GET', '/api/r/journal?q=world')).json).toHaveLength(1);
    expect((await c.req('GET', '/api/r/journal?q=zzz')).json).toHaveLength(0);
    expect((await c.req('GET', '/api/r/journal?from=2026-12-01')).json).toHaveLength(0);
    expect((await c.req('DELETE', `/api/r/journal/${id}`)).status).toBe(200);
    expect((await c.req('GET', `/api/r/journal/${id}`)).status).toBe(404);
  });

  it('validates input and rejects unknown enum values', async () => {
    const r = await c.req('POST', '/api/r/tasks', { title: '', priority: 9 });
    expect(r.status).toBe(400);
    expect(r.json.details.length).toBeGreaterThan(0);
    const bad = await c.req('POST', '/api/r/projects', { name: 'x', repoUrl: 'javascript:alert(1)' });
    expect(bad.status).toBe(400);
  });

  it('treats SQL metacharacters in search as data', async () => {
    await c.req('POST', '/api/r/reminders', { text: "100% o'clock_" });
    const r = await c.req('GET', `/api/r/reminders?q=${encodeURIComponent("' OR 1=1 --")}`);
    expect(r.status).toBe(200);
    expect(r.json).toHaveLength(0);
    expect((await c.req('GET', `/api/r/reminders?q=${encodeURIComponent('100%')}`)).json).toHaveLength(1);
  });

  it('stamps completion and schedules the next recurring task', async () => {
    const t = await c.req('POST', '/api/r/tasks', { title: 'Run', recurrence: 'weekly', dueDate: '2026-12-01' });
    const done = await c.req('PATCH', `/api/r/tasks/${t.json.id}`, { status: 'done' });
    expect(done.json.completedAt).toBeTruthy();
    const all = (await c.req('GET', '/api/r/tasks')).json;
    expect(all).toHaveLength(2);
    expect(all.find((x: any) => x.status === 'todo').dueDate).toBe('2026-12-08');
    expect(advanceDate('2026-01-31', 'monthly')).toBe('2026-02-28');
  });

  it('reorders tasks for drag and drop', async () => {
    const a = (await c.req('POST', '/api/r/tasks', { title: 'A' })).json;
    const b = (await c.req('POST', '/api/r/tasks', { title: 'B', sortOrder: 1 })).json;
    await c.req('POST', '/api/r/tasks/reorder', [
      { id: a.id, sortOrder: 5, horizon: 'week' },
      { id: b.id, sortOrder: 0 },
    ]);
    const list = (await c.req('GET', '/api/r/tasks')).json;
    expect(list[0].id).toBe(b.id);
    expect(list[1].horizon).toBe('week');
  });

  it('cascades habit log deletion and link cleanup', async () => {
    const h = (await c.req('POST', '/api/r/habits', { name: 'Read' })).json;
    await c.req('POST', '/api/r/habitLogs', { habitId: h.id, date: '2026-12-01' });
    const dup = await c.req('POST', '/api/r/habitLogs', { habitId: h.id, date: '2026-12-01' });
    expect(dup.status).toBe(409);
    await c.req('DELETE', `/api/r/habits/${h.id}`);
    expect((await c.req('GET', '/api/r/habitLogs')).json).toHaveLength(0);
    const k1 = (await c.req('POST', '/api/r/knowledge', { title: 'A' })).json;
    const k2 = (await c.req('POST', '/api/r/knowledge', { title: 'B', links: [k1.id] })).json;
    await c.req('DELETE', `/api/r/knowledge/${k1.id}`);
    expect((await c.req('GET', `/api/r/knowledge/${k2.id}`)).json.links).toEqual([]);
  });

  it('stores singletons with validation', async () => {
    const s = await c.req('GET', '/api/s/settings');
    expect(s.json.mode).toBe('nexus');
    expect((await c.req('PUT', '/api/s/settings', { mode: 'zen', accent: '#ff00aa' })).json.mode).toBe('zen');
    expect((await c.req('PUT', '/api/s/settings', { accent: 'red' })).status).toBe(400);
    expect((await c.req('GET', '/api/s/settings')).json.accent).toBe('#ff00aa');
  });

  it('searches across modules and hides private journal entries by default', async () => {
    await c.req('POST', '/api/r/journal', { entryDate: '2026-11-30', title: 'Nebula secret', content: doc, text: 'nebula', private: true });
    await c.req('POST', '/api/r/knowledge', { title: 'Nebula formation', body: 'gas' });
    const r = await c.req('GET', '/api/search?q=nebula');
    expect(r.json.map((x: any) => x.resource)).toEqual(['knowledge']);
    const p = await c.req('GET', '/api/search?q=nebula&private=1');
    expect(p.json).toHaveLength(2);
  });
});

describe('files', () => {
  it('accepts images by magic bytes and rejects other content', async () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
    const up = await fetch(ctx.base + '/api/files', { method: 'POST', headers: { cookie: c.cookie, 'x-csrf-token': c.csrf, 'content-type': 'image/png' }, body: png });
    expect(up.status).toBe(201);
    const { id } = await up.json();
    const get = await fetch(ctx.base + `/api/files/${id}`, { headers: { cookie: c.cookie } });
    expect(get.headers.get('content-type')).toBe('image/png');
    expect(get.headers.get('content-security-policy')).toContain('sandbox');
    const svg = await fetch(ctx.base + '/api/files', {
      method: 'POST',
      headers: { cookie: c.cookie, 'x-csrf-token': c.csrf, 'content-type': 'image/png' },
      body: '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    });
    expect(svg.status).toBe(415);
    // Deleting a memory removes its photo
    const m = (await c.req('POST', '/api/r/memories', { title: 'x', date: '2026-01-01', photoId: id })).json;
    await c.req('DELETE', `/api/r/memories/${m.id}`);
    expect((await fetch(ctx.base + `/api/files/${id}`, { headers: { cookie: c.cookie } })).status).toBe(404);
  });
});

describe('vault (server sees ciphertext only)', () => {
  const meta = { kdf: 'PBKDF2-SHA256', iterations: 600000, salt: 'c2FsdHNhbHRzYWx0c2FsdA==', verifierIv: 'aXZpdml2aXZpdml2', verifier: 'Y2lwaGVydGV4dA==' };
  it('sets up once, stores opaque items, rekeys atomically and destroys with password', async () => {
    expect((await c.req('GET', '/api/vault/meta')).json.initialized).toBe(false);
    expect((await c.req('POST', '/api/vault/setup', meta)).status).toBe(201);
    expect((await c.req('POST', '/api/vault/setup', meta)).status).toBe(409);
    const item = await c.req('POST', '/api/vault/items', { iv: 'aXZpdml2aXZpdml2', ciphertext: 'QUJDRA==' });
    expect(item.status).toBe(201);
    expect((await c.req('POST', '/api/vault/items', { iv: 'aXZ', ciphertext: 'not base64!' })).status).toBe(400);
    const rk = await c.req('POST', '/api/vault/rekey', { meta: { ...meta, salt: 'bmV3c2FsdG5ld3NhbHQ=' }, items: [] });
    expect(rk.status).toBe(409);
    const ok = await c.req('POST', '/api/vault/rekey', { meta: { ...meta, salt: 'bmV3c2FsdG5ld3NhbHQ=' }, items: [{ id: item.json.id, iv: 'aXZpdml2aXZpdml2', ciphertext: 'RUZHSA==' }] });
    expect(ok.status).toBe(200);
    expect((await c.req('POST', '/api/vault/destroy', { password: 'wrong' })).status).toBe(401);
    expect((await c.req('POST', '/api/vault/destroy', { password: PASSWORD })).status).toBe(200);
    expect((await c.req('GET', '/api/vault/meta')).json.initialized).toBe(false);
  });
  it('enforces a minimum PBKDF2 work factor', async () => {
    expect((await c.req('POST', '/api/vault/setup', { ...meta, iterations: 1000 })).status).toBe(400);
  });
});

describe('backup, export and deletion', () => {
  it('round-trips an encrypted backup and refuses a wrong passphrase', async () => {
    seedDemo(ctx.db);
    const before = (await c.req('GET', '/api/r/journal')).json.length;
    expect(before).toBeGreaterThan(0);
    const b = await c.req('POST', '/api/data/backup', { password: PASSWORD, passphrase: 'backup passphrase 123' });
    expect(b.status).toBe(200);
    expect(b.json.cipher).toBe('aes-256-gcm');
    expect(JSON.stringify(b.json)).not.toContain('Quiet morning');
    expect((await c.req('POST', '/api/data/backup', { password: 'nope', passphrase: 'backup passphrase 123' })).status).toBe(401);

    expect((await c.req('POST', '/api/data/wipe', { password: PASSWORD, confirm: 'nope' })).status).toBe(400);
    expect((await c.req('POST', '/api/data/wipe', { password: PASSWORD, confirm: 'DELETE EVERYTHING' })).status).toBe(200);
    expect((await c.req('GET', '/api/r/journal')).json).toHaveLength(0);
    // Account survives a data wipe
    expect((await c.req('GET', '/api/r/tasks')).status).toBe(200);

    const wrong = await c.req('POST', '/api/data/restore', { password: PASSWORD, passphrase: 'wrong passphrase!!', backup: b.json });
    expect(wrong.status).toBe(400);
    const tampered = { ...b.json, ciphertext: 'A' + b.json.ciphertext.slice(1) };
    expect((await c.req('POST', '/api/data/restore', { password: PASSWORD, passphrase: 'backup passphrase 123', backup: tampered })).status).toBe(400);
    const r = await c.req('POST', '/api/data/restore', { password: PASSWORD, passphrase: 'backup passphrase 123', backup: b.json });
    expect(r.status).toBe(200);
    expect((await c.req('GET', '/api/r/journal')).json).toHaveLength(before);
  });

  it('exports data only after password confirmation and never includes credentials', async () => {
    expect((await c.req('POST', '/api/data/export', { password: 'x' })).status).toBe(401);
    const r = await c.req('POST', '/api/data/export', { password: PASSWORD });
    expect(r.status).toBe(200);
    const s = JSON.stringify(r.json);
    expect(s).not.toContain('scrypt$');
    expect(r.json.tables.sessions).toBeUndefined();
  });

  it('reports system status with an audit trail', async () => {
    const r = await c.req('GET', '/api/data/status');
    expect(r.json.audit.some((a: any) => a.event === 'login.success')).toBe(true);
  });
});
