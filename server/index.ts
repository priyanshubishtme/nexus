import { loadConfig } from './config.ts';
import { openDatabase } from './db.ts';
import { createApp } from './app.ts';

const cfg = loadConfig();
const db = openDatabase(cfg.dbFile);
const users = (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
const app = createApp(db, cfg);

app.listen(cfg.port, cfg.host, () => {
  console.log(`[nexus] core online at http://${cfg.host}:${cfg.port}  (data: ${cfg.dataDir})`);
  if (!users) console.log('[nexus] no account yet — run `npm run init` to create the Architect account.');
  if (cfg.host !== '127.0.0.1' && cfg.host !== 'localhost' && !cfg.secureCookies) {
    console.warn('[nexus] WARNING: listening beyond localhost without NEXUS_SECURE_COOKIES=true. Put NEXUS behind HTTPS.');
  }
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    db.close();
    process.exit(0);
  });
}
