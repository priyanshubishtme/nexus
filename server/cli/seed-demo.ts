/** Load fictional demonstration data into an empty database. */
import { loadConfig } from '../config.ts';
import { openDatabase } from '../db.ts';
import { seedDemo } from '../lib/demo.ts';

const cfg = loadConfig();
const db = openDatabase(cfg.dbFile);
const existing = (db.prepare('SELECT COUNT(*) AS n FROM tasks').get() as { n: number }).n;
if (existing > 0 && !process.argv.includes('--force')) {
  console.error('Database already contains data. Re-run with -- --force to add demo data anyway.');
  process.exit(1);
}
seedDemo(db);
console.log('Fictional demo data loaded.');
db.close();
