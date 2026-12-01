import { existsSync } from 'node:fs';
import path from 'node:path';

if (existsSync('.env')) process.loadEnvFile('.env');

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`Invalid ${name}: ${raw}`);
  return n;
}

export interface Config {
  host: string;
  port: number;
  dataDir: string;
  dbFile: string;
  production: boolean;
  secureCookies: boolean;
  sessionIdleMs: number;
  sessionMaxMs: number;
  allowedOrigins: string[];
  /** scrypt cost parameter (N). Lowered only in automated tests. */
  scryptN: number;
}

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const dataDir = path.resolve(process.env.NEXUS_DATA_DIR || './data');
  const base: Config = {
    host: process.env.NEXUS_HOST || '127.0.0.1',
    port: int('NEXUS_PORT', 4317),
    dataDir,
    dbFile: path.join(dataDir, 'nexus.db'),
    production: process.env.NODE_ENV === 'production',
    secureCookies: process.env.NEXUS_SECURE_COOKIES === 'true',
    sessionIdleMs: int('NEXUS_SESSION_IDLE_MINUTES', 30) * 60_000,
    sessionMaxMs: int('NEXUS_SESSION_MAX_HOURS', 12) * 3_600_000,
    allowedOrigins: (process.env.NEXUS_ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    scryptN: 2 ** 17,
  };
  const cfg = { ...base, ...overrides };
  if (overrides.dataDir && !overrides.dbFile) cfg.dbFile = path.join(overrides.dataDir, 'nexus.db');
  return cfg;
}
