/** Reset the account password from a shell with access to the data directory. Revokes all sessions. */
import { loadConfig } from '../config.ts';
import { openDatabase, nowIso, audit } from '../db.ts';
import { hashPassword } from '../lib/crypto.ts';
import { passwordPolicy } from '../../shared/schemas.ts';
import { ask } from './prompt.ts';

const cfg = loadConfig();
const db = openDatabase(cfg.dbFile);
const user = db.prepare('SELECT id, username FROM users LIMIT 1').get() as { id: string; username: string } | undefined;
if (!user) {
  console.error('No account exists. Run `npm run init`.');
  process.exit(1);
}
const password = await ask(`New password for ${user.username}: `, true);
const check = passwordPolicy.safeParse(password);
if (!check.success) {
  console.error(check.error.issues.map((i) => i.message).join('; '));
  process.exit(1);
}
if ((await ask('Confirm: ', true)) !== password) {
  console.error('Passwords do not match.');
  process.exit(1);
}
db.prepare('UPDATE users SET passwordHash = ?, failedAttempts = 0, lockedUntil = NULL, updatedAt = ? WHERE id = ?').run(
  await hashPassword(password, cfg.scryptN),
  nowIso(),
  user.id,
);
db.exec('DELETE FROM sessions');
audit(db, 'password.reset-cli');
console.log('Password updated; all sessions revoked. Note: the Secure Vault passphrase is separate and cannot be reset.');
db.close();
