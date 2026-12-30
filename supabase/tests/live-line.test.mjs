// What the site listens to can be listened to (docs/DEVELOPMENT.md §9.168). Realtime tells a page of a row that moved only
// in a table on the live line (the publication `supabase_realtime`), and a line that asks for one that isn't, a view among
// them, is turned down whole: from October to December 2026 the store's asked for `league`, a view, and heard nothing at all.
// So every table the site asks for is read out of its code and looked up in the migrations.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { listenedTo } from '../../scripts/live-tables.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const dir = `${root}supabase/migrations/`;

// ---- what is on the live line once every migration has run
const on = new Set();
const bare = (t) => t.trim().replace(/^only\s+/i, '').replace(/^public\./, '').replaceAll('"', '');
for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
  const sql = readFileSync(dir + f, 'utf8').replace(/--[^\n]*/g, '');
  const steps = /alter\s+publication\s+supabase_realtime\s+(add|drop)\s+table\s+([^;]+?);|alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?([\w."]+)\s+rename\s+to\s+(\w+)|drop\s+table\s+(?:if\s+exists\s+)?([^;]+?);/gi;
  for (const [, how, named, was, now, gone] of sql.matchAll(steps)) {
    if (how) for (const t of named.split(',')) on[how.toLowerCase() === 'add' ? 'add' : 'delete'](bare(t));
    else if (was) { if (on.delete(bare(was))) on.add(now); } else if (gone) for (const t of gone.split(',')) on.delete(bare(t));
  }
}
assert.ok(on.has('messages') && on.has('games') && on.size > 20, `read the live line out of the migrations: ${[...on]}`);
assert.ok(on.has('league_rules') && !on.has('league'), 'a table that was renamed is on it under its new name');

// ---- what the site asks for
const { asked, faults } = listenedTo();
assert.deepEqual(faults, []);
assert.ok(asked.length > 25, `found what the site listens to: ${asked.length}`);
assert.deepEqual(asked.filter((x) => !on.has(x.table)), [], 'these can’t be listened to, and take everything asked for beside them down too');
// and the line waits for the database, and goes out as the member
const client = readFileSync(`${root}src/lib/supabase.ts`, 'utf8');
assert.match(client, /postgres_changes_options: \{ wait: true \}/, 'a line is open once the database is listening');
console.log('live line tests passed');
