import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { loadConfig, type Config } from '../../server/config.ts';
import { openDatabase, type DB } from '../../server/db.ts';
import { createApp } from '../../server/app.ts';
import { createUser } from '../../server/auth.ts';

export const PASSWORD = 'correct horse battery staple';

export interface TestCtx {
  db: DB;
  cfg: Config;
  base: string;
  server: Server;
  close: () => Promise<void>;
}

export async function startServer(opts: { withUser?: boolean; cfg?: Partial<Config> } = {}): Promise<TestCtx> {
  const cfg = loadConfig({ dbFile: ':memory:', scryptN: 2 ** 10, ...opts.cfg });
  const db = openDatabase(':memory:');
  if (opts.withUser !== false) await createUser(db, 'architect', PASSWORD, cfg.scryptN);
  const app = createApp(db, cfg);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { db, cfg, base, server, close: () => new Promise((r) => server.close(() => r())) };
}

/** Minimal cookie-aware client mirroring the web app's api layer. */
export class Client {
  cookie = '';
  csrf = '';
  base: string;
  constructor(base: string) {
    this.base = base;
  }
  async req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(this.base + path, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...(this.csrf ? { 'x-csrf-token': this.csrf } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { status: res.status, json, headers: res.headers };
  }
  async login(password = PASSWORD) {
    const r = await this.req('POST', '/api/auth/login', { username: 'architect', password });
    if (r.status === 200) this.csrf = r.json.csrfToken;
    return r;
  }
}
