// Runs one of the site's edge functions in Node as it is written, against an in-memory database and a stand-in for the
// feeds, so a test asks the function itself rather than a copy of its rules. `load('nhl-sync', { tables, rpc, feed })`
// answers with a `call(query, headers)`. The database knows the few filters the functions use; one it doesn't know
// throws, so a test can't pass on a filter that was quietly ignored.
import { registerHooks } from 'node:module';

let world = null;
const pathOf = (row, col) => col.split('->').reduce((v, k) => (v == null ? v : v[k]), row);
class Query {
  constructor(table) { this.t = table; this.f = []; this.sort = []; this.cut = null; this.op = 'select'; this.one = null; this.opts = {}; }
  select(cols = '*', opts = {}) { this.cols = cols; Object.assign(this.opts, opts); return this; }
  where(fn) { this.f.push(fn); return this; }
  eq(c, v) { return this.where((r) => pathOf(r, c) === v); }
  neq(c, v) { return this.where((r) => pathOf(r, c) !== v); }
  gt(c, v) { return this.where((r) => pathOf(r, c) != null && pathOf(r, c) > v); }
  gte(c, v) { return this.where((r) => pathOf(r, c) != null && pathOf(r, c) >= v); }
  lte(c, v) { return this.where((r) => pathOf(r, c) != null && pathOf(r, c) <= v); }
  in(c, vs) { return this.where((r) => vs.includes(pathOf(r, c))); }
  is(c, v) { return this.where((r) => (pathOf(r, c) ?? null) === v); }
  not(c, op, v) { if (op !== 'is') throw new Error(`the test database has no "not ${op}"`); return this.where((r) => (pathOf(r, c) ?? null) !== v); }
  order(c, o = {}) { this.sort.push([c, o.ascending === false ? -1 : 1]); return this; }
  range(a, b) { this.cut = [a, b + 1]; return this; }
  limit(n) { this.cut = [0, n]; return this; }
  single() { this.one = 'single'; return this; }
  maybeSingle() { this.one = 'maybe'; return this; }
  upsert(rows, o = {}) { this.op = 'upsert'; this.rows = [rows].flat(); this.key = (o.onConflict ?? KEYS[this.t] ?? 'id').split(','); return this; }
  update(v) { this.op = 'update'; this.values = v; return this; }
  run() {
    const all = (world.tables[this.t] ??= []);
    if (world.broken?.has(this.t)) return { data: null, error: { message: `${this.t} is not answering` }, count: null };
    if (this.op === 'upsert') {
      for (const n of this.rows) { const o = all.find((r) => this.key.every((k) => r[k] === n[k])); if (o) Object.assign(o, structuredClone(n)); else all.push(structuredClone(n)); }
      return { data: null, error: null };
    }
    let rows = all.filter((r) => this.f.every((f) => f(r)));
    if (this.op === 'update') { rows.forEach((r) => Object.assign(r, structuredClone(this.values))); return { data: rows, error: null }; }
    const count = this.opts.count ? rows.length : null;
    if (this.opts.head) return { data: null, error: null, count };
    rows = [...rows].sort((a, b) => { for (const [c, d] of this.sort) if (a[c] !== b[c]) return a[c] < b[c] ? -d : d; return 0; });
    // the real one hands back at most a thousand rows a request
    rows = rows.slice(...(this.cut ?? [0, 1000])).slice(0, 1000);
    if (this.cols && this.cols !== '*') rows = rows.map((r) => Object.fromEntries(this.cols.split(',').map((c) => { const [as, from] = c.includes(':') ? c.split(':') : [c, c]; return [as.trim(), pathOf(r, from.trim()) ?? null]; })));
    rows = structuredClone(rows);
    if (this.one) return rows.length || this.one === 'maybe' ? { data: rows[0] ?? null, error: null } : { data: null, error: { message: 'no rows' } };
    return { data: rows, error: null, count };
  }
  then(ok, no) { return Promise.resolve().then(() => this.run()).then(ok, no); }
}
const KEYS = { hub_cache: 'key', player_history: 'player_id' };
globalThis.__edgeClient = () => ({ from: (t) => new Query(t), rpc: async (fn, args) => (world.rpc[fn] ? { data: await world.rpc[fn](args, world.tables), error: null } : { data: null, error: { message: `no rpc ${fn}` } }) });

registerHooks({
  resolve: (s, c, next) => (s.startsWith('jsr:@supabase/supabase-js') ? { url: 'edge:supabase', shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (u === 'edge:supabase' ? { format: 'module', source: 'export const createClient = () => globalThis.__edgeClient();', shortCircuit: true } : next(u, c)),
});

let n = 0;
export async function load(name, w) {
  world = { rpc: {}, ...w };
  let handler;
  globalThis.Deno = { env: { get: (k) => (/URL/.test(k) ? 'http://db.test' : 'test') }, serve: (f) => { handler = f; } };
  globalThis.fetch = async (url) => world.feed(String(url));
  await import(`../../functions/${name}/index.ts?run=${n++}`);
  return { world, call: async (query, headers = {}) => { const r = await handler(new Request(`http://fn.test/${name}?${query}`, { headers })); return { status: r.status, body: await r.json() }; } };
}
export const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
