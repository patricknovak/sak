// What the site listens to can be listened to (docs/DEVELOPMENT.md §9.168). Realtime tells a page of a row that moved only
// in a table on the live line (the publication `supabase_realtime`), and a line that asks for one that isn't, a view among
// them, is turned down whole: from October to December 2026 the store's asked for `league`, a view, and heard nothing at all.
// So every table the site asks for is read out of its code and looked up in the migrations.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const src = `${root}src/`, dir = `${root}supabase/migrations/`;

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
const asked = [], loose = [];
for (const f of readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((x) => /\.tsx?$/.test(x))) {
  const code = readFileSync(src + f, 'utf8');
  for (const m of code.matchAll(/'postgres_changes',\s*\{([^}]*(?:\{[^}]*\}[^}]*)*)\}/g)) {
    const at = `${f}:${code.slice(0, m.index).split('\n').length}`, table = /table:\s*'(\w+)'/.exec(m[1])?.[1];
    if (table) asked.push({ at, table });
    else loose.push(at);
  }
  // a line of its own making is open before the database is, and may be a stranger's: `realtimeChannel` is neither
  if (code.includes("'postgres_changes'") && f !== 'lib/store.tsx') assert.ok(!/supabase\.channel\(/.test(code), `${f} hears a table move on a line it made itself: open it with realtimeChannel`);
}
// the store's own list, the one place that asks for tables by a name in a variable
const store = readFileSync(`${src}lib/store.tsx`, 'utf8');
const list = /const map: Record<string, Table\[\]> = \{([\s\S]*?)\n    \};/.exec(store)?.[1].replace(/\/\/[^\n]*/g, '');
assert.ok(list, 'found the store’s list of what it hears');
for (const [, table] of list.matchAll(/(\w+): \[/g)) asked.push({ at: 'lib/store.tsx', table });
assert.ok(loose.every((at) => at.startsWith('lib/store.tsx:')), `asks for a table this can’t read the name of: ${loose}`);

assert.ok(asked.length > 25, `found what the site listens to: ${asked.length}`);
assert.deepEqual(asked.filter((x) => !on.has(x.table)), [], 'these can’t be listened to, and take everything asked for beside them down too');
// and the line waits for the database, and goes out as the member
const client = readFileSync(`${src}lib/supabase.ts`, 'utf8');
assert.match(client, /postgres_changes_options: \{ wait: true \}/, 'a line is open once the database is listening');
console.log('live line tests passed');
