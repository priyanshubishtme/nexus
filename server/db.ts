import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { resourceMeta, resourceSchemas, resourceNames } from '../shared/schemas.ts';

export type DB = DatabaseSync;

/** Tables that are not generated from resource schemas. */
export const CORE_DDL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  passwordHash TEXT NOT NULL,
  failedAttempts INTEGER NOT NULL DEFAULT 0,
  lockedUntil TEXT,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  tokenHash TEXT PRIMARY KEY,
  userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrfToken TEXT NOT NULL,
  locked INTEGER NOT NULL DEFAULT 0,
  userAgent TEXT NOT NULL DEFAULT '',
  createdAt TEXT NOT NULL,
  lastSeenAt TEXT NOT NULL,
  expiresAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  data BLOB NOT NULL,
  createdAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS vault_meta (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  kdf TEXT NOT NULL,
  iterations INTEGER NOT NULL,
  salt TEXT NOT NULL,
  verifierIv TEXT NOT NULL,
  verifier TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS vault_items (
  id TEXT PRIMARY KEY,
  iv TEXT NOT NULL,
  ciphertext TEXT NOT NULL,
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  event TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT ''
);
`;

/** Map a zod field schema to an SQLite column definition. */
function columnType(schema: z.ZodType): { sql: string; nullable: boolean } {
  let s: any = schema;
  let nullable = false;
  for (;;) {
    const t = s._zod.def.type;
    if (t === 'default' || t === 'optional' || t === 'prefault') s = s._zod.def.innerType;
    else if (t === 'nullable') {
      nullable = true;
      s = s._zod.def.innerType;
    } else break;
  }
  const t = s._zod.def.type;
  if (t === 'number') return { sql: s.isInt ? 'INTEGER' : 'REAL', nullable };
  if (t === 'boolean') return { sql: 'INTEGER', nullable };
  return { sql: 'TEXT', nullable };
}

/** DDL for every resource table, derived from the shared zod schemas. */
export function resourceDDL(): { table: string; columns: { name: string; def: string }[] }[] {
  return resourceNames.map((name) => {
    const meta = resourceMeta[name];
    const shape = (resourceSchemas[name] as z.ZodObject).shape as Record<string, z.ZodType>;
    const columns = Object.entries(shape).map(([col, sch]) => {
      const { sql, nullable } = columnType(sch);
      return { name: col, def: `${col} ${sql}${nullable ? '' : ' NOT NULL'}` };
    });
    return { table: meta.table, columns };
  });
}

export function schemaSQL(): string {
  const parts = [CORE_DDL.trim()];
  for (const { table, columns } of resourceDDL()) {
    parts.push(
      `CREATE TABLE IF NOT EXISTS ${table} (\n  id TEXT PRIMARY KEY,\n${columns
        .map((c) => `  ${c.def},`)
        .join('\n')}\n  createdAt TEXT NOT NULL,\n  updatedAt TEXT NOT NULL\n);`,
    );
  }
  parts.push(
    'CREATE UNIQUE INDEX IF NOT EXISTS habit_logs_unique ON habit_logs(habitId, date);',
    'CREATE INDEX IF NOT EXISTS journal_date ON journal_entries(entryDate);',
    'CREATE INDEX IF NOT EXISTS tasks_parent ON tasks(parentId);',
    'CREATE INDEX IF NOT EXISTS tx_date ON transactions(date);',
  );
  return parts.join('\n\n');
}

function migrate(db: DB) {
  db.exec(schemaSQL());
  // Additive migrations: add columns introduced after a table was created.
  for (const { table, columns } of resourceDDL()) {
    const existing = new Set(
      (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((r) => r.name),
    );
    for (const c of columns) {
      if (!existing.has(c.name)) {
        // New NOT NULL columns need a default for existing rows; use a neutral one.
        const def = c.def.includes('NOT NULL')
          ? `${c.def} DEFAULT ${c.def.includes('INTEGER') || c.def.includes('REAL') ? 0 : "''"}`
          : c.def;
        db.exec(`ALTER TABLE ${table} ADD COLUMN ${def}`);
      }
    }
  }
  db.exec(`INSERT OR IGNORE INTO kv(key, value, updatedAt) VALUES ('schemaVersion', '1', datetime('now'))`);
}

export function openDatabase(file: string): DB {
  if (file !== ':memory:') {
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  }
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  // Overwrite deleted content with zeros so removed records do not linger in free pages.
  db.exec('PRAGMA secure_delete = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  migrate(db);
  if (file !== ':memory:') {
    try {
      chmodSync(file, 0o600);
    } catch {
      /* non-POSIX filesystems */
    }
  }
  return db;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function audit(db: DB, event: string, detail = '', ip = '') {
  db.prepare('INSERT INTO audit_log(at, event, detail, ip) VALUES (?, ?, ?, ?)').run(nowIso(), event, detail, ip);
  db.exec('DELETE FROM audit_log WHERE id NOT IN (SELECT id FROM audit_log ORDER BY id DESC LIMIT 2000)');
}

/** Run fn inside a transaction. */
export function tx<T>(db: DB, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
