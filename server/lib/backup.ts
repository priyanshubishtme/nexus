import type { DB } from '../db.ts';
import { tx, nowIso } from '../db.ts';
import { resourceMeta, resourceNames } from '../../shared/schemas.ts';

/** Tables captured by backups. Sessions are never exported. */
export const DATA_TABLES = [
  'kv',
  'files',
  'vault_meta',
  'vault_items',
  ...resourceNames.map((n) => resourceMeta[n].table),
];

export interface Snapshot {
  app: 'nexus';
  version: 1;
  exportedAt: string;
  tables: Record<string, Record<string, unknown>[]>;
  users?: Record<string, unknown>[];
}

function encodeRow(row: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = v instanceof Uint8Array ? { $b64: Buffer.from(v).toString('base64') } : v;
  }
  return out;
}

function decodeValue(v: unknown) {
  if (v && typeof v === 'object' && '$b64' in (v as object)) return Buffer.from(String((v as { $b64: string }).$b64), 'base64');
  return v as string | number | null | Buffer;
}

export function createSnapshot(db: DB, opts: { includeUsers: boolean }): Snapshot {
  const tables: Snapshot['tables'] = {};
  for (const t of DATA_TABLES) {
    tables[t] = (db.prepare(`SELECT * FROM ${t}`).all() as Record<string, unknown>[]).map(encodeRow);
  }
  const snap: Snapshot = { app: 'nexus', version: 1, exportedAt: nowIso(), tables };
  if (opts.includeUsers) {
    snap.users = db.prepare('SELECT id, username, passwordHash, createdAt, updatedAt FROM users').all() as Record<string, unknown>[];
  }
  return snap;
}

function columnsOf(db: DB, table: string): Set<string> {
  return new Set((db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((r) => r.name));
}

/** Replace all data tables with the snapshot contents, atomically. */
export function restoreSnapshot(db: DB, snap: Snapshot, opts: { restoreUsers: boolean }) {
  if (snap?.app !== 'nexus' || snap.version !== 1 || typeof snap.tables !== 'object') {
    throw new Error('Not a NEXUS snapshot');
  }
  tx(db, () => {
    for (const t of DATA_TABLES) db.exec(`DELETE FROM ${t}`);
    for (const t of DATA_TABLES) {
      const rows = snap.tables[t] ?? [];
      const cols = columnsOf(db, t);
      for (const row of rows) {
        const keys = Object.keys(row).filter((k) => cols.has(k));
        if (!keys.length) continue;
        const sql = `INSERT INTO ${t} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`;
        db.prepare(sql).run(...keys.map((k) => decodeValue(row[k]) as never));
      }
    }
    if (opts.restoreUsers && snap.users?.length) {
      db.exec('DELETE FROM sessions');
      db.exec('DELETE FROM users');
      for (const u of snap.users) {
        db.prepare('INSERT INTO users(id, username, passwordHash, createdAt, updatedAt) VALUES (?,?,?,?,?)').run(
          String(u.id),
          String(u.username),
          String(u.passwordHash),
          String(u.createdAt),
          String(u.updatedAt),
        );
      }
    }
  });
}

export function wipeData(db: DB) {
  tx(db, () => {
    for (const t of DATA_TABLES) db.exec(`DELETE FROM ${t}`);
  });
  db.exec('VACUUM');
}
