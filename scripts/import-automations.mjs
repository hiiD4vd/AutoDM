// Prints SQL that inserts automations (validated) into D1. Existing ids are left untouched.
// Usage: node scripts/import-automations.mjs data/creatorflow-import.mjs > /tmp/import.sql
//        npx wrangler d1 execute ig-dm-bot --remote --file=/tmp/import.sql
import { normalizeAutomation } from '../src/config.js';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const list = (await import(pathToFileURL(resolve(process.argv[2])).href)).default;
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const now = Date.now();
list.forEach((raw, i) => {
  const a = normalizeAutomation({ activeSince: now, ...raw }, raw.id);
  // created_at keeps the list order (first = highest priority when two match).
  console.log(`INSERT OR IGNORE INTO automations (id, data, created_at, updated_at) VALUES (${q(a.id)}, ${q(JSON.stringify(a))}, ${now + i}, ${now});`);
});
