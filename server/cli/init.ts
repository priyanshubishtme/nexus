/** Create the single Architect account. There is no public registration endpoint. */
import { loadConfig } from '../config.ts';
import { openDatabase } from '../db.ts';
import { createUser } from '../auth.ts';
import { passwordPolicy } from '../../shared/schemas.ts';
import { ask } from './prompt.ts';

const cfg = loadConfig();
const db = openDatabase(cfg.dbFile);
const n = (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
if (n > 0) {
  console.error('An account already exists. Use `npm run reset-password` to change its password.');
  process.exit(1);
}
const username = (await ask('Username [architect]: ')).trim() || 'architect';
const password = await ask('Password (min 12 chars): ', true);
const check = passwordPolicy.safeParse(password);
if (!check.success) {
  console.error(check.error.issues.map((i) => i.message).join('; '));
  process.exit(1);
}
const confirm = await ask('Confirm password: ', true);
if (confirm !== password) {
  console.error('Passwords do not match.');
  process.exit(1);
}
await createUser(db, username, password, cfg.scryptN);
console.log(`Account "${username}" created in ${cfg.dbFile}. Start NEXUS with \`npm run dev\` or \`npm start\`.`);
db.close();
