import express, { type Router } from 'express';
import { z } from 'zod';
import type { DB } from '../db.ts';
import { audit, nowIso, tx } from '../db.ts';
import { randomId } from '../lib/crypto.ts';
import { HttpError, parse } from '../lib/http.ts';
import { encryptWithPassphrase, decryptWithPassphrase, type EncryptedEnvelope } from '../lib/crypto.ts';
import { createSnapshot, restoreSnapshot, wipeData, type Snapshot } from '../lib/backup.ts';
import {
  singletonSchemas,
  resourceMeta,
  resourceNames,
  vaultSetupSchema,
  vaultItemSchema,
  vaultRekeySchema,
  backupPassphraseSchema,
  type SingletonName,
} from '../../shared/schemas.ts';
import { listRows } from './resources.ts';
import type { Config } from '../config.ts';

type ConfirmPassword = (req: express.Request, password: unknown) => Promise<void>;

const idParam = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);

/* ------------------------------------------------------------------ singletons */
export function singletonRouter(db: DB): Router {
  const r = express.Router();
  for (const key of Object.keys(singletonSchemas) as SingletonName[]) {
    const schema = singletonSchemas[key];
    const read = () => {
      const row = db.prepare('SELECT value FROM kv WHERE key = ?').get(key) as { value: string } | undefined;
      const stored = row ? JSON.parse(row.value) : {};
      // Parse leniently so a newer default never breaks old data.
      const parsed = schema.safeParse(stored);
      return parsed.success ? parsed.data : schema.parse({});
    };
    r.get(`/${key}`, (_req, res) => res.json(read()));
    r.put(`/${key}`, (req, res) => {
      const value = parse(schema, { ...read(), ...(req.body ?? {}) });
      db.prepare('INSERT INTO kv(key, value, updatedAt) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt').run(
        key,
        JSON.stringify(value),
        nowIso(),
      );
      res.json(value);
    });
  }
  return r;
}

/* ------------------------------------------------------------------ search */
export function searchRouter(db: DB): Router {
  const r = express.Router();
  r.get('/', (req, res) => {
    const q = parse(z.string().trim().min(1).max(200), req.query.q);
    const includePrivate = req.query.private === '1';
    const results: { resource: string; id: string; title: string; snippet: string; route: string; label: string; date?: string }[] = [];
    for (const name of resourceNames) {
      const meta = resourceMeta[name];
      if (!meta.search.length || name === 'habitLogs') continue;
      for (const row of listRows(db, name, { q, limit: 25 })) {
        if (meta.privateField && row[meta.privateField] && !includePrivate) continue;
        const text = meta.search.map((c) => String(row[c] ?? '')).join(' ');
        const i = text.toLowerCase().indexOf(q.toLowerCase());
        results.push({
          resource: name,
          id: String(row.id),
          title: String(row[meta.titleField] || '(untitled)'),
          snippet: i >= 0 ? text.slice(Math.max(0, i - 40), i + 80) : text.slice(0, 120),
          route: meta.route,
          label: meta.label,
          date: meta.dateField ? String(row[meta.dateField] ?? '') : undefined,
        });
      }
    }
    res.json(results.slice(0, 100));
  });
  return r;
}

/* ------------------------------------------------------------------ files */
const IMAGE_SIGNATURES: { mime: string; test: (b: Buffer) => boolean }[] = [
  { mime: 'image/png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/gif', test: (b) => b.subarray(0, 6).toString('ascii') === 'GIF89a' || b.subarray(0, 6).toString('ascii') === 'GIF87a' },
  { mime: 'image/webp', test: (b) => b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP' },
];

export function filesRouter(db: DB): Router {
  const r = express.Router();
  r.post('/', express.raw({ type: () => true, limit: '10mb' }), (req, res) => {
    const body = req.body as Buffer;
    if (!Buffer.isBuffer(body) || body.length < 12) throw new HttpError(400, 'Empty upload');
    // Trust magic bytes, not the client-supplied Content-Type. SVG is rejected (script risk).
    const sig = IMAGE_SIGNATURES.find((s) => s.test(body));
    if (!sig) throw new HttpError(415, 'Only PNG, JPEG, GIF or WebP images are accepted');
    const id = randomId();
    db.prepare('INSERT INTO files(id, mime, size, data, createdAt) VALUES (?,?,?,?,?)').run(id, sig.mime, body.length, body, nowIso());
    res.status(201).json({ id, mime: sig.mime, size: body.length });
  });
  r.get('/:id', (req, res) => {
    const row = db.prepare('SELECT mime, data FROM files WHERE id = ?').get(parse(idParam, req.params.id)) as
      | { mime: string; data: Uint8Array }
      | undefined;
    if (!row) throw new HttpError(404, 'Not found');
    res.set({
      'Content-Type': row.mime,
      'Cache-Control': 'private, max-age=3600',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Content-Disposition': 'inline',
    });
    res.send(Buffer.from(row.data));
  });
  r.delete('/:id', (req, res) => {
    db.prepare('DELETE FROM files WHERE id = ?').run(parse(idParam, req.params.id));
    res.json({ ok: true });
  });
  return r;
}

/* ------------------------------------------------------------------ vault (ciphertext only) */
export function vaultRouter(db: DB, confirmPassword: ConfirmPassword): Router {
  const r = express.Router();
  r.get('/meta', (_req, res) => {
    const meta = db.prepare('SELECT kdf, iterations, salt, verifierIv, verifier FROM vault_meta WHERE id = 1').get();
    res.json({ initialized: Boolean(meta), meta: meta ?? null });
  });
  r.post('/setup', (req, res) => {
    const m = parse(vaultSetupSchema, req.body);
    const exists = db.prepare('SELECT 1 FROM vault_meta WHERE id = 1').get();
    if (exists) throw new HttpError(409, 'Vault already initialised');
    const now = nowIso();
    db.prepare('INSERT INTO vault_meta(id, kdf, iterations, salt, verifierIv, verifier, createdAt, updatedAt) VALUES (1,?,?,?,?,?,?,?)').run(
      m.kdf,
      m.iterations,
      m.salt,
      m.verifierIv,
      m.verifier,
      now,
      now,
    );
    audit(db, 'vault.setup', '', req.ip);
    res.status(201).json({ ok: true });
  });
  r.get('/items', (_req, res) => {
    res.json(db.prepare('SELECT id, iv, ciphertext, createdAt, updatedAt FROM vault_items ORDER BY createdAt ASC').all());
  });
  r.post('/items', (req, res) => {
    const id = parse(idParam, req.body?.id ?? randomId());
    const item = parse(vaultItemSchema, req.body);
    const now = nowIso();
    db.prepare('INSERT INTO vault_items(id, iv, ciphertext, createdAt, updatedAt) VALUES (?,?,?,?,?)').run(id, item.iv, item.ciphertext, now, now);
    res.status(201).json({ id, createdAt: now, updatedAt: now });
  });
  r.put('/items/:id', (req, res) => {
    const item = parse(vaultItemSchema, req.body);
    const now = nowIso();
    const out = db.prepare('UPDATE vault_items SET iv = ?, ciphertext = ?, updatedAt = ? WHERE id = ?').run(item.iv, item.ciphertext, now, parse(idParam, req.params.id));
    if (!out.changes) throw new HttpError(404, 'Not found');
    res.json({ ok: true, updatedAt: now });
  });
  r.delete('/items/:id', (req, res) => {
    // secure_delete is enabled globally so freed pages are zeroed.
    db.prepare('DELETE FROM vault_items WHERE id = ?').run(parse(idParam, req.params.id));
    audit(db, 'vault.item.delete', '', req.ip);
    res.json({ ok: true });
  });
  r.post('/rekey', (req, res) => {
    const { meta, items } = parse(vaultRekeySchema, req.body);
    const existing = (db.prepare('SELECT id FROM vault_items').all() as { id: string }[]).map((x) => x.id).sort();
    const incoming = items.map((i) => i.id).sort();
    if (existing.join() !== incoming.join()) throw new HttpError(409, 'Vault changed during re-key; reload and retry');
    tx(db, () => {
      const now = nowIso();
      db.prepare('UPDATE vault_meta SET kdf=?, iterations=?, salt=?, verifierIv=?, verifier=?, updatedAt=? WHERE id = 1').run(
        meta.kdf,
        meta.iterations,
        meta.salt,
        meta.verifierIv,
        meta.verifier,
        now,
      );
      for (const it of items) db.prepare('UPDATE vault_items SET iv=?, ciphertext=?, updatedAt=? WHERE id=?').run(it.iv, it.ciphertext, now, it.id);
    });
    audit(db, 'vault.rekey', '', req.ip);
    res.json({ ok: true });
  });
  r.post('/destroy', async (req, res) => {
    await confirmPassword(req, req.body?.password);
    tx(db, () => {
      db.exec('DELETE FROM vault_items');
      db.exec('DELETE FROM vault_meta');
    });
    db.exec('VACUUM');
    audit(db, 'vault.destroy', '', req.ip);
    res.json({ ok: true });
  });
  return r;
}

/* ------------------------------------------------------------------ backup, export, deletion, status */
export function dataRouter(db: DB, cfg: Config, confirmPassword: ConfirmPassword): Router {
  const r = express.Router();
  const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');

  r.post('/backup', async (req, res) => {
    const { password, passphrase } = parse(backupPassphraseSchema, req.body);
    await confirmPassword(req, password);
    const snap = createSnapshot(db, { includeUsers: false });
    const env = await encryptWithPassphrase(Buffer.from(JSON.stringify(snap)), passphrase, cfg.scryptN);
    audit(db, 'backup.export', '', req.ip);
    res.set('Content-Disposition', `attachment; filename="nexus-${stamp()}.nexusbak"`);
    res.json(env);
  });

  r.post('/restore', express.json({ limit: '200mb' }), async (req, res) => {
    const body = parse(
      z.object({ password: z.string().max(1024), passphrase: z.string().min(1).max(1024), backup: z.any() }),
      req.body,
    );
    await confirmPassword(req, body.password);
    const plain = await decryptWithPassphrase(body.backup as EncryptedEnvelope, body.passphrase).catch((e: Error) => {
      throw new HttpError(400, e.message);
    });
    let snap: Snapshot;
    try {
      snap = JSON.parse(plain.toString('utf8'));
    } catch {
      throw new HttpError(400, 'Backup payload is not valid');
    }
    try {
      restoreSnapshot(db, snap, { restoreUsers: false });
    } catch (e) {
      throw new HttpError(400, (e as Error).message);
    }
    audit(db, 'backup.restore', snap.exportedAt, req.ip);
    res.json({ ok: true, exportedAt: snap.exportedAt });
  });

  /** Unencrypted, portable export of your data (vault stays ciphertext). Requires password. */
  r.post('/export', async (req, res) => {
    await confirmPassword(req, req.body?.password);
    const snap = createSnapshot(db, { includeUsers: false });
    delete snap.tables.files; // photos are large; use encrypted backup for full fidelity
    audit(db, 'data.export', '', req.ip);
    res.set('Content-Disposition', `attachment; filename="nexus-export-${stamp()}.json"`);
    res.json(snap);
  });

  r.post('/wipe', async (req, res) => {
    await confirmPassword(req, req.body?.password);
    if (req.body?.confirm !== 'DELETE EVERYTHING') throw new HttpError(400, 'Type DELETE EVERYTHING to confirm');
    wipeData(db);
    audit(db, 'data.wipe', '', req.ip);
    res.json({ ok: true });
  });

  r.get('/status', (_req, res) => {
    const counts: Record<string, number> = {};
    for (const n of resourceNames) {
      counts[n] = (db.prepare(`SELECT COUNT(*) AS n FROM ${resourceMeta[n].table}`).get() as { n: number }).n;
    }
    counts.vaultItems = (db.prepare('SELECT COUNT(*) AS n FROM vault_items').get() as { n: number }).n;
    counts.files = (db.prepare('SELECT COUNT(*) AS n FROM files').get() as { n: number }).n;
    const page = db.prepare('PRAGMA page_count').get() as { page_count: number };
    const size = db.prepare('PRAGMA page_size').get() as { page_size: number };
    const audits = db.prepare('SELECT at, event, detail, ip FROM audit_log ORDER BY id DESC LIMIT 50').all();
    const lastBackup = db.prepare("SELECT at FROM audit_log WHERE event = 'backup.export' ORDER BY id DESC LIMIT 1").get() as { at: string } | undefined;
    res.json({
      counts,
      dbBytes: page.page_count * size.page_size,
      uptimeSeconds: Math.round(process.uptime()),
      node: process.version,
      secureCookies: cfg.secureCookies,
      host: cfg.host,
      lastBackup: lastBackup?.at ?? null,
      audit: audits,
    });
  });
  return r;
}
