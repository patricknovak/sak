// Every table the site asks to hear of when a row moves, read out of its code (docs/DEVELOPMENT.md §9.168): held against the
// migrations by supabase/tests/live-line.test.mjs, and asked for on the live project by scripts/live-line-check.mjs.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const STORE = 'lib/store.tsx';
// where `realtimeChannel` is made: it names what a line hears so that only rows reach a page (§9.190)
const LINE = 'lib/supabase.ts';

// `asked`: each table and where it is asked for. `faults`: what can't be read, or asks on a line of its own making
export function listenedTo() {
  const asked = [], faults = [];
  for (const f of readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((x) => /\.tsx?$/.test(x))) {
    const code = readFileSync(SRC + f, 'utf8');
    for (const m of code.matchAll(/'postgres_changes',\s*\{([^}]*(?:\{[^}]*\}[^}]*)*)\}/g)) {
      const at = `${f}:${code.slice(0, m.index).split('\n').length}`, table = /table:\s*'(\w+)'/.exec(m[1])?.[1];
      if (table) asked.push({ at, table });
      else if (f !== STORE) faults.push(`${at} asks for a table whose name can’t be read here`);
    }
    // a line of its own making is open before the database is, and may be a stranger's: `realtimeChannel` is neither
    if (code.includes("'postgres_changes'") && f !== STORE && f !== LINE && /supabase\.channel\(/.test(code)) faults.push(`${f} hears a table move on a line it made itself: open it with realtimeChannel`);
  }
  // the store's own list, the one place that asks for tables by a name in a variable
  const list = /const map: Record<string, Table\[\]> = \{([\s\S]*?)\n    \};/.exec(readFileSync(SRC + STORE, 'utf8'))?.[1].replace(/\/\/[^\n]*/g, '');
  if (!list) faults.push(`${STORE} has no list of what it hears`);
  for (const [, table] of (list ?? '').matchAll(/(\w+): \[/g)) asked.push({ at: STORE, table });
  return { asked, faults, tables: [...new Set(asked.map((x) => x.table))].sort() };
}
