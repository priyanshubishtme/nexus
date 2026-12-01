/** Encrypted offline backup: npm run backup -- --out ./nexus.nexusbak */
import { writeFileSync } from 'node:fs';
import { loadConfig } from '../config.ts';
import { openDatabase, audit } from '../db.ts';
import { createSnapshot } from '../lib/backup.ts';
import { encryptWithPassphrase } from '../lib/crypto.ts';
import { passwordPolicy } from '../../shared/schemas.ts';
import { ask, arg } from './prompt.ts';

const cfg = loadConfig();
const db = openDatabase(cfg.dbFile);
const out = arg('out') ?? `nexus-${new Date().toISOString().slice(0, 10)}.nexusbak`;
const passphrase = await ask('Backup passphrase (min 12 chars, store it safely): ', true);
const ok = passwordPolicy.safeParse(passphrase);
if (!ok.success) {
  console.error(ok.error.issues.map((i) => i.message).join('; '));
  process.exit(1);
}
if ((await ask('Confirm passphrase: ', true)) !== passphrase) {
  console.error('Passphrases do not match.');
  process.exit(1);
}
const snap = createSnapshot(db, { includeUsers: true });
const env = await encryptWithPassphrase(Buffer.from(JSON.stringify(snap)), passphrase, cfg.scryptN);
writeFileSync(out, JSON.stringify(env), { mode: 0o600 });
audit(db, 'backup.export', 'cli');
console.log(`Encrypted backup written to ${out}`);
db.close();
