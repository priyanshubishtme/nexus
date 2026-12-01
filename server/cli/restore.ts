/** Restore an encrypted backup: npm run restore -- --in ./file.nexusbak [--with-account] */
import { readFileSync } from 'node:fs';
import { loadConfig } from '../config.ts';
import { openDatabase, audit } from '../db.ts';
import { restoreSnapshot } from '../lib/backup.ts';
import { decryptWithPassphrase } from '../lib/crypto.ts';
import { ask, arg } from './prompt.ts';

const file = arg('in');
if (!file) {
  console.error('Usage: npm run restore -- --in <file.nexusbak> [--with-account]');
  process.exit(1);
}
const cfg = loadConfig();
const db = openDatabase(cfg.dbFile);
const withAccount = process.argv.includes('--with-account');
const passphrase = await ask('Backup passphrase: ', true);
try {
  const plain = await decryptWithPassphrase(JSON.parse(readFileSync(file, 'utf8')), passphrase);
  const snap = JSON.parse(plain.toString('utf8'));
  const confirm = await ask(`This REPLACES all data in ${cfg.dbFile} with the backup from ${snap.exportedAt}. Type yes: `);
  if (confirm.trim() !== 'yes') {
    console.log('Aborted.');
    process.exit(1);
  }
  restoreSnapshot(db, snap, { restoreUsers: withAccount });
  audit(db, 'backup.restore', 'cli');
  console.log(`Restored backup from ${snap.exportedAt}${withAccount ? ' including the account' : ''}.`);
} catch (e) {
  console.error('Restore failed:', (e as Error).message);
  process.exit(1);
} finally {
  db.close();
}
