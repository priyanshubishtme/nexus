import express, { type Router } from 'express';
import { z } from 'zod';
import type { DB } from '../db.ts';
import { nowIso, tx } from '../db.ts';
import { randomId } from '../lib/crypto.ts';
import { HttpError, parse } from '../lib/http.ts';
import { resourceMeta, resourceSchemas, resourceNames, type ResourceName } from '../../shared/schemas.ts';

type Row = Record<string, unknown>;

export function toRow(name: ResourceName, data: Row): Row {
  const meta = resourceMeta[name];
  const row: Row = {};
  for (const [k, v] of Object.entries(data)) {
    if (meta.json.includes(k)) row[k] = JSON.stringify(v);
    else if (meta.bool.includes(k)) row[k] = v ? 1 : 0;
    else row[k] = v === undefined ? null : v;
  }
  return row;
}

export function fromRow(name: ResourceName, row: Row): Row {
  const meta = resourceMeta[name];
  const out: Row = { ...row };
  for (const k of meta.json) if (typeof out[k] === 'string') out[k] = JSON.parse(out[k] as string);
  for (const k of meta.bool) if (k in out) out[k] = Boolean(out[k]);
  return out;
}

const listQuery = z.object({
  q: z.string().max(200).optional(),
  from: z.string().max(40).optional(),
  to: z.string().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(5000).optional(),
});

export function listRows(db: DB, name: ResourceName, query: Record<string, unknown>): Row[] {
  const meta = resourceMeta[name];
  const { q, from, to, limit } = parse(listQuery, {
    q: query.q,
    from: query.from,
    to: query.to,
    limit: query.limit,
  });
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (q && meta.search.length) {
    where.push(`(${meta.search.map((c) => `${c} LIKE ? ESCAPE '\\'`).join(' OR ')})`);
    const like = `%${q.replace(/[\\%_]/g, (m) => '\\' + m)}%`;
    for (let i = 0; i < meta.search.length; i++) params.push(like);
  }
  if (meta.dateField && from) {
    where.push(`${meta.dateField} >= ?`);
    params.push(from);
  }
  if (meta.dateField && to) {
    where.push(`${meta.dateField} <= ?`);
    params.push(to);
  }
  for (const f of meta.filters) {
    const v = query[f];
    if (typeof v === 'string' && v.length <= 200) {
      if (v === 'null') where.push(`${f} IS NULL`);
      else {
        where.push(`${f} = ?`);
        params.push(v);
      }
    }
  }
  // Column names come only from static metadata, never from the request.
  const sql = `SELECT * FROM ${meta.table}${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY ${meta.orderBy} LIMIT ${limit ?? 5000}`;
  return (db.prepare(sql).all(...params) as Row[]).map((r) => fromRow(name, r));
}

export function getRow(db: DB, name: ResourceName, id: string): Row | undefined {
  const row = db.prepare(`SELECT * FROM ${resourceMeta[name].table} WHERE id = ?`).get(id) as Row | undefined;
  return row ? fromRow(name, row) : undefined;
}

export function insertRow(db: DB, name: ResourceName, input: unknown, idOverride?: string): Row {
  const data = parse(resourceSchemas[name], input) as Row;
  const now = nowIso();
  const row: Row = { id: idOverride ?? randomId(), ...toRow(name, data), createdAt: now, updatedAt: now };
  const keys = Object.keys(row);
  db.prepare(`INSERT INTO ${resourceMeta[name].table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(
    ...(keys.map((k) => row[k]) as never[]),
  );
  return getRow(db, name, row.id as string)!;
}

export function updateRow(db: DB, name: ResourceName, id: string, input: unknown): Row {
  const existing = getRow(db, name, id);
  if (!existing) throw new HttpError(404, 'Not found');
  const schema = resourceSchemas[name] as unknown as z.ZodObject;
  // Validate the merged record so cross-field defaults stay consistent.
  const patch = parse(schema.partial(), input) as Row;
  const merged = parse(schema, { ...stripMeta(existing), ...stripDefaults(patch, input) }) as Row;
  if (name === 'tasks') applyTaskRules(db, existing, merged);
  const row: Row = { ...toRow(name, merged), updatedAt: nowIso() };
  const keys = Object.keys(row);
  db.prepare(`UPDATE ${resourceMeta[name].table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(
    ...(keys.map((k) => row[k]) as never[]),
    id,
  );
  return getRow(db, name, id)!;
}

/**
 * Completing a task stamps completedAt; completing a recurring task schedules
 * its next occurrence (a new open copy with the due date advanced).
 */
function applyTaskRules(db: DB, before: Row, after: Row) {
  const wasDone = before.status === 'done';
  const isDone = after.status === 'done';
  if (isDone && !wasDone) {
    after.completedAt = nowIso();
    if (after.recurrence !== 'none') {
      const base = (after.dueDate as string | null) ?? nowIso().slice(0, 10);
      const next = advanceDate(base, after.recurrence as 'daily' | 'weekly' | 'monthly');
      insertRow(db, 'tasks', { ...after, status: 'todo', completedAt: null, dueDate: next });
    }
  } else if (!isDone && wasDone) {
    after.completedAt = null;
  }
}

export function advanceDate(date: string, rule: 'daily' | 'weekly' | 'monthly'): string {
  const d = new Date(date + 'T12:00:00Z');
  if (rule === 'daily') d.setUTCDate(d.getUTCDate() + 1);
  if (rule === 'weekly') d.setUTCDate(d.getUTCDate() + 7);
  if (rule === 'monthly') {
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + 1);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
  }
  return d.toISOString().slice(0, 10);
}

/** partial() still applies defaults for omitted keys in zod 4; keep only keys the client sent. */
function stripDefaults(patch: Row, input: unknown): Row {
  const sent = input && typeof input === 'object' ? Object.keys(input) : [];
  return Object.fromEntries(Object.entries(patch).filter(([k]) => sent.includes(k)));
}

function stripMeta(row: Row): Row {
  const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = row;
  return rest;
}

export function deleteRow(db: DB, name: ResourceName, id: string): boolean {
  const meta = resourceMeta[name];
  return tx(db, () => {
    const existing = getRow(db, name, id);
    if (!existing) return false;
    for (const f of meta.files ?? []) {
      if (typeof existing[f] === 'string') db.prepare('DELETE FROM files WHERE id = ?').run(existing[f] as string);
    }
    db.prepare(`DELETE FROM ${meta.table} WHERE id = ?`).run(id);
    cascade(db, name, id);
    return true;
  });
}

/** Keep references consistent when a parent record disappears. */
function cascade(db: DB, name: ResourceName, id: string) {
  switch (name) {
    case 'habits':
      db.prepare('DELETE FROM habit_logs WHERE habitId = ?').run(id);
      break;
    case 'projects':
      db.prepare('DELETE FROM milestones WHERE projectId = ?').run(id);
      db.prepare('UPDATE tasks SET projectId = NULL WHERE projectId = ?').run(id);
      break;
    case 'tasks':
      db.prepare('UPDATE tasks SET parentId = NULL WHERE parentId = ?').run(id);
      db.prepare('UPDATE focus_sessions SET taskId = NULL WHERE taskId = ?').run(id);
      break;
    case 'skills':
      db.prepare('UPDATE skills SET parentId = NULL WHERE parentId = ?').run(id);
      break;
  }
  const linkTables: Partial<Record<ResourceName, string>> = { knowledge: 'knowledge', ideas: 'ideas', projects: 'projects' };
  const table = linkTables[name];
  if (table) {
    const rows = db.prepare(`SELECT id, links FROM ${table} WHERE links LIKE ?`).all(`%"${id}"%`) as { id: string; links: string }[];
    for (const r of rows) {
      const links = (JSON.parse(r.links) as string[]).filter((l) => l !== id);
      db.prepare(`UPDATE ${table} SET links = ? WHERE id = ?`).run(JSON.stringify(links), r.id);
    }
  }
}

const idParam = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);

export function resourceRouter(db: DB): Router {
  const router = express.Router();
  for (const name of resourceNames) {
    const base = `/${name}`;
    router.get(base, (req, res) => res.json(listRows(db, name, req.query as Record<string, unknown>)));
    router.get(`${base}/:id`, (req, res) => {
      const row = getRow(db, name, parse(idParam, req.params.id));
      if (!row) throw new HttpError(404, 'Not found');
      res.json(row);
    });
    router.post(base, (req, res) => res.status(201).json(insertRow(db, name, req.body)));
    router.patch(`${base}/:id`, (req, res) => res.json(updateRow(db, name, parse(idParam, req.params.id), req.body)));
    router.delete(`${base}/:id`, (req, res) => {
      if (!deleteRow(db, name, parse(idParam, req.params.id))) throw new HttpError(404, 'Not found');
      res.json({ ok: true });
    });
  }
  // Bulk reorder (drag & drop) for tasks: [{id, sortOrder, status?, horizon?}]
  router.post('/tasks/reorder', (req, res) => {
    const items = parse(
      z
        .array(
          z.object({
            id: idParam,
            sortOrder: z.number().finite(),
            status: z.enum(['todo', 'doing', 'done']).optional(),
            horizon: z.enum(['today', 'week', 'month', 'someday']).optional(),
          }),
        )
        .max(2000),
      req.body,
    );
    tx(db, () => {
      for (const it of items) {
        const { id, ...patch } = it;
        if (getRow(db, 'tasks', id)) updateRow(db, 'tasks', id, patch);
      }
    });
    res.json({ ok: true });
  });
  return router;
}
