// What a member keeps from the AI (28 December 2026, docs/DEVELOPMENT.md §9.164). Whoever says no to "Can the AI read this?"
// still posts in the chat, and is promised that the model is never given a word of it. So the promise is tried on the real
// thing: the voice's own function is started here on a stand-in database and a stand-in model, everything it does with the
// chat is asked of it, and what the model was handed is searched for the words that were kept from it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { keptFromAi, keptWords, siteLine } from '../functions/garry/heard.ts';

// ─────────────── the rules by themselves ───────────────
assert.ok(keptFromAi({ meta: { no_ai: true } }) && keptFromAi({ meta: { image: { path: 'a' }, no_ai: true } }));
for (const m of [null, undefined, {}, { meta: null }, { meta: { image: {} } }]) assert.ok(!keptFromAi(m));
assert.equal(siteLine({ body: '📊 Sam started a poll: Is the host asleep?\nOr worse?', meta: { poll: 3 } }), '📊 Sam started a poll.');
assert.equal(siteLine({ body: '🔄 TRADE! Sam gets a goalie', meta: { trade: 9, poll: 3 } }), '🔄 TRADE! Sam gets a goalie', 'a trade’s line carries a poll and none of its words');
assert.equal(siteLine({ body: 'Sam started a poll: said by hand', meta: null }), 'Sam started a poll: said by hand');
assert.match(keptWords(1), /^One message isn’t/); assert.match(keptWords(4), /^4 messages aren’t/);

// ─────────────── the stand-in database ───────────────
const KEPT = 'xyzzy';   // in every message its writer keeps from the AI, and nowhere else
const HEARD = 'plugh';  // in every other
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();
const POOL = 5, LEAGUE = 2;
const seats = (lid) => [[1, 'Ana'], [2, 'Sam'], [3, 'Jo']].map(([n, gm]) => ({ id: lid * 10 + n, league_id: lid, name: `Team ${gm}`, gm_name: gm, role: 'gm', auto_lineup: false, auto_mode: 'off', keepers_submitted: true, user_id: `user-${n}`, is_commish: n === 1 }));
let id = 100;
const chat = (lid, n, body, over = {}) => ({ id: ++id, league_id: lid, channel: 'general', team_id: n ? lid * 10 + n : null, kind: 'user', body, reply_to: null, meta: null, deleted: false, created_at: ago((900 - id) / 60), ...over });
const talk = (lid) => [
  chat(lid, 1, `${HEARD} one: this table is a joke`), chat(lid, 2, `${KEPT} two: I am taking everybody's lunch`, { meta: { no_ai: true } }),
  chat(lid, 3, `${HEARD} three: somebody stop Sam`), chat(lid, 2, `${KEPT} four, with a picture`, { meta: { image: { path: 'a.webp', w: 1, h: 1 }, no_ai: true } }),
  chat(lid, null, `📊 Team Sam started a poll: ${KEPT} is the host asleep?`, { kind: 'system', meta: { poll: 3 } }),
  chat(lid, null, `${HEARD} five: the league says something`, { kind: 'system', meta: null }),
  chat(lid, 2, `${KEPT} six, in the draft room`, { channel: 'draft', meta: { no_ai: true } }),
  ...Array.from({ length: 8 }, (_, i) => chat(lid, 1 + 2 * (i % 2), `${HEARD} more talk ${i}`)),
  chat(lid, 2, `${KEPT} seven, on the private line`, { channel: `garry:${lid * 10 + 2}`, meta: { no_ai: true } }),
  chat(lid, 2, `${KEPT} eight, the last thing said`, { meta: { no_ai: true } }),
];
const tables = {
  leagues: [{ id: POOL, name: 'The Pool', short_name: 'Pool', brand: { bot: { name: 'Vee' } }, sport: 'nhl', kind: 'predict', status: 'active' }, { id: LEAGUE, name: 'The League', short_name: 'TL', brand: null, sport: 'nhl', kind: 'fantasy', status: 'active' }],
  teams: [...seats(POOL), ...seats(LEAGUE)],
  league_rules: [POOL, LEAGUE].map((league_id) => ({ league_id, phase: 'season', format: 'season', season_start: '2026-10-07', roster: { C: 2, BN: 4, IR: 2 }, max_acquisitions: 30, keepers: 0, features: {} })),
  league_members: [POOL, LEAGUE].flatMap((league_id) => [1, 2, 3].map((n) => ({ league_id, user_id: `user-${n}`, team_id: league_id * 10 + n, role: n === 1 ? 'commish' : 'gm' }))),
  garry_state: [POOL, LEAGUE].map((league_id) => ({ id: league_id, league_id, last_learned_msg: 0, persona: null, persona_updated_at: ago(60), briefing: null, persona_phase: 'season', moments: {}, usage: {} })),
  standings: [POOL, LEAGUE].flatMap((lid) => [1, 2, 3].map((n) => ({ team_id: lid * 10 + n, rank: n, points: 100 - n, today: 0, yesterday: 1, bench: 2 }))),
  messages: [...talk(POOL), ...talk(LEAGUE)],
};
const rpc = { today_et: () => new Date().toISOString().slice(0, 10), admin_key_ok: (a) => a.p_key === 'the admin key', garry_budget: () => ({ left: 5 }), pool_scoreboard: () => ({ games: [] }) };

// one filter of PostgREST's, on one row
const part = (row, path) => { const v = path.split(/->>?/).reduce((x, k) => x?.[k], row) ?? null; return path.includes('->>') && v !== null ? String(v) : v; };
const holds = (v, want) => (want && typeof want === 'object' ? !!v && Object.entries(want).every(([k, x]) => holds(v[k], x)) : v === want);
function passes(v, how) {
  if (how.startsWith('not.')) return !passes(v, how.slice(4));
  const [, op, arg] = how.match(/^(\w+)\.([\s\S]*)$/);
  const n = Number(arg), both = typeof v === 'number' && !Number.isNaN(n), a = both ? v : String(v), b = both ? n : arg;
  if (op === 'is') return arg === 'null' ? v === null : String(v) === arg;
  if (v === null) return false;
  if (op === 'in') return arg.slice(1, -1).split(',').map((x) => x.replace(/^"|"$/g, '')).includes(String(v));
  if (op === 'like') return new RegExp(`^${arg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*')}$`, 's').test(String(v));
  if (op === 'cs') return holds(v, JSON.parse(arg));
  const is = { eq: a === b, neq: a !== b, gt: a > b, gte: a >= b, lt: a < b, lte: a <= b }[op];
  assert.notEqual(is, undefined, `the stand-in database doesn't know ${op}`);
  return is;
}
const answered = (data, status = 200, headers = {}) => new Response(data === null ? 'null' : JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...headers } });
function database(url, init) {
  const path = url.pathname.split('/rest/v1/')[1], q = url.searchParams, headers = new Headers(init.headers), body = init.body ? JSON.parse(init.body) : null;
  if (path.startsWith('rpc/')) return answered(rpc[path.slice(4)]?.(body ?? {}) ?? null);
  const rows = tables[path] ??= [], filters = [...q].filter(([k]) => !['select', 'order', 'limit', 'offset', 'on_conflict', 'columns', 'or'].includes(k));
  let hit = rows.filter((r) => filters.every(([k, how]) => passes(part(r, k), how)));
  if (init.method === 'POST') { const add = [body].flat().map((r) => ({ id: ++id, created_at: ago(0), deleted: false, meta: null, reply_to: null, ...r })); rows.push(...add); hit = add; }
  if (init.method === 'PATCH') hit.forEach((r) => Object.assign(r, body));
  for (const by of (q.get('order') ?? '').split(',').filter(Boolean).reverse()) { const [k, dir] = by.split('.'); hit = [...hit].sort((a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0) * (dir === 'desc' ? -1 : 1)); }
  const count = hit.length;
  if (q.get('limit')) hit = hit.slice(0, Number(q.get('limit')));
  const want = (q.get('select') ?? '*').split(',');
  if (!want.includes('*')) hit = hit.map((r) => Object.fromEntries(want.map((k) => [k, r[k] ?? null])));
  const range = { 'content-range': `0-${Math.max(0, hit.length - 1)}/${count}` };
  if (init.method === 'HEAD') return new Response(null, { status: 200, headers: range });
  if ((headers.get('accept') ?? '').includes('pgrst.object')) return hit.length === 1 ? answered(hit[0]) : answered({ code: 'PGRST116', message: 'not one row' }, 406);
  return answered(hit, 200, range);
}

// ─────────────── the stand-in model, which keeps what it is handed ───────────────
let given = [], says = () => '{"mode":"banter","target":null,"reply":"Fair enough."}';
globalThis.fetch = async (to, init = {}) => {
  const url = new URL(String(to?.url ?? to));
  if (url.host === 'api.x.ai') { given.push(String(init.body)); return answered({ choices: [{ message: { content: says(String(init.body)) } }], usage: {} }); }
  if (url.pathname.startsWith('/auth/v1/user')) return answered({ id: new Headers(init.headers).get('authorization').replace(/^Bearer /, ''), aud: 'authenticated', role: 'authenticated' });
  if (url.pathname.startsWith('/rest/v1/')) return database(url, init);
  throw new Error(`nothing stands in for ${url.href}`);
};

let handle;
const env = { SUPABASE_URL: 'http://db.test', SUPABASE_SERVICE_ROLE_KEY: 'service', SUPABASE_ANON_KEY: 'anon', XAI_API_KEY: 'a key' };
globalThis.Deno = { env: { get: (k) => env[k] }, serve: (fn) => { handle = fn; } };
registerHooks({ resolve: (name, ctx, next) => (name.startsWith('jsr:@supabase/supabase-js') ? next('@supabase/supabase-js', { ...ctx, parentURL: import.meta.url }) : next(name, ctx)) });
const quiet = { warn: console.warn, error: console.error }, grumbles = [];
console.warn = (...a) => grumbles.push(a.map(String).join(' ')); console.error = console.warn;
await import('../functions/garry/index.ts');

const ask = async (query, { as, body, admin } = {}) => {
  given = [];
  const r = await handle(new Request(`http://db.test/functions/v1/garry?${query}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(as ? { authorization: `Bearer ${as}` } : {}), ...(admin ? { 'x-admin-key': 'the admin key' } : {}) }, body: JSON.stringify(body ?? {}) }));
  return { status: r.status, said: await r.json(), given: given.join('\n') };
};
const post = (row) => { tables.messages.push(row); return row; };
const answerTo = (m) => tables.messages.filter((x) => x.reply_to === m.id && x.kind === 'bot');
const never = (r, what) => assert.ok(!r.given.includes(KEPT), `${what}: the model was given what its writer keeps from it`);

for (const lid of [POOL, LEAGUE]) {
  const at = lid === POOL ? 'a pool' : 'a league', bot = lid === POOL ? 'Vee' : 'Garry';
  const kept = tables.messages.find((m) => m.league_id === lid && m.body.startsWith(`${KEPT} two`));

  // somebody else asks: the thread, who said what lately and the message replied to all go in, less the ones kept from it
  const asked = post(chat(lid, 1, `${HEARD} ${bot}, roast Sam for that`, { reply_to: kept.id }));
  let r = await ask('task=reply', { body: { message_id: asked.id } });
  assert.equal(r.status, 200, JSON.stringify(r.said));
  assert.ok(r.given.includes(`${HEARD} three`), `${at}: the test would see the chat if it were given`);
  assert.match(r.given, /Team Sam( \(Sam's team\))? started a poll\./, `${at}: that there is a poll is known`);
  never(r, `${at}, an answer to somebody else`);
  assert.equal(answerTo(asked).length, 1);

  // the one who said no asks: answered all the same, from the numbers, with the model left out of it altogether. What the
  // others said since it last remembered anything still waits to be: read with no model to read it, it would be passed over
  const mind = tables.garry_state.find((x) => x.league_id === lid);
  mind.last_learned_msg = 0;
  for (const [channel, text] of [['general', `${bot}, who’s winning?`], [`garry:${lid * 10 + 2}`, `${KEPT} what should I name my dog?`]]) {
    const mine = post(chat(lid, 2, text, { channel, meta: { no_ai: true } }));
    r = await ask('task=reply', { body: { message_id: mine.id } });
    assert.equal(r.status, 200, JSON.stringify(r.said));
    assert.equal(r.given, '', `${at}: the model isn't asked about a message kept from it (${channel})`);
    assert.equal(answerTo(mine).length, 1, `${at}: and it is answered (${channel})`);
    const said = answerTo(mine)[0].body;
    // why there is no more to it is for them alone
    assert.equal(/keep your messages from the AI/.test(said), channel !== 'general', said);
    // the same words again are the same question
    if (channel === 'general') { const twin = post(chat(lid, 2, text, { channel, meta: { no_ai: true } })); assert.equal((await ask('task=reply', { body: { message_id: twin.id } })).said.result.skipped, 'duplicate question'); }
  }

  assert.equal(mind.last_learned_msg, 0, `${at}: nothing is passed over`);

  // what it remembers of the chat
  says = () => '{"memories":[]}';
  r = await ask(`task=learn&league=${lid}`, { admin: true });
  assert.ok(r.given.includes(HEARD), `${at}: it reads the chat to remember: ${JSON.stringify(r.said)}`);
  never(r, `${at}, what it remembers`);

  // what a member missed: written without them, and the card is told which they are
  const missed = tables.messages.filter((m) => m.league_id === lid && ['general', 'draft'].includes(m.channel) && m.team_id !== lid * 10 + 3 && keptFromAi(m)).map((m) => m.id);
  says = (body) => JSON.stringify({ headline: 'Quiet, for them', points: [{ text: 'Ana thinks the table is a joke', ids: [Number(body.match(/\[(\d+)\] Ana/)[1])] }], forYou: [] });
  r = await ask(`task=catchup&league=${lid}`, { as: 'user-3', body: { since: 1 } });
  assert.equal(r.status, 200, JSON.stringify(r.said));
  assert.ok(r.given.includes(HEARD) && r.said.result.points.length === 1);
  assert.deepEqual(r.said.kept, missed);
  never(r, `${at}, a catch-up`);
  says = () => '{"mode":"banter","target":null,"reply":"Fair enough."}';
}

// the pool's morning, with the site's own lines of the last day in it
let r = await ask(`task=daily&dry=1&league=${POOL}`, { admin: true });
assert.ok(r.given.includes(`${HEARD} five`), `the morning reads the site's lines: ${JSON.stringify(r.said)}`);
never(r, 'the pool’s morning');

// Every read of the chat goes through one of two doors: `from('messages')`, which leaves the kept ones behind (all of the
// above), or `everyMessage()`, which doesn't. The second is for looking up and counting: one more of them is looked at
// before it is added here
const source = readFileSync(new URL('../functions/garry/index.ts', import.meta.url), 'utf8');
assert.deepEqual([...source.matchAll(/everyMessage\(\)\.select\('([^']*)'\)/g)].map((m) => m[1]), ['*', 'id,body', 'team_id', 'id']);
assert.deepEqual([...source.matchAll(/(?:db|L\.db)\.from\('messages'\)\.?(?:select\('([^']*)'\))?/g)].map((m) => m[1]), [undefined, 'league_id', 'league_id']);
Object.assign(console, quiet);
const odd = grumbles.filter((g) => !/converse: rewriting|write: /.test(g));
if (odd.length) console.log(odd.slice(0, 5).join('\n'));
console.log('what a member keeps from the AI: ok');
process.exit(0);
