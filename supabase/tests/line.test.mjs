// The line to the server (src/lib/line.ts, docs/DEVELOPMENT.md §9.156), under the database client the site uses: with no way
// through a member stays signed in and is told so at once in plain words; with one again the sign-in is renewed once, and
// every read that waited gets its answer. Nobody holding a sign-in ever asks as a stranger.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { BUSY, cutOff, hearMet, lastMet, line, NO_ANSWER, NO_LINE } from '../../src/lib/line.ts';

const BASE = 'http://db.test', KEY = 'public-key';
let knows = true; // whether the phone notices it has no connection
let up = true;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { get onLine() { return up || !knows; } } });
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

// a database that answers as the real one does: a stranger gets no rows, a sign-in that has run out is turned away
function world({ hours = 1, over = false } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const kept = new Map([['sak-auth', JSON.stringify({ access_token: 't0', refresh_token: 'r0', token_type: 'bearer', expires_in: 3600, expires_at: now + hours * 3600, user: { id: 'u1' } })]]);
  const w = { asked: [], renewed: 0, good: hours > 0 ? 't0' : 't1', league: '7' };
  const send = async (input, init) => {
    const url = String(input), head = new Headers(init?.headers);
    w.asked.push({ url, method: init?.method ?? 'GET', as: head.get('authorization'), league: head.get('x-league'), body: init?.body });
    if (!up) throw new TypeError('Load failed');
    if (url.includes('grant_type=refresh_token')) {
      if (over) return json({ code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }, 400);
      w.renewed++;
      w.good = 't1';
      return json({ access_token: 't1', refresh_token: 'r1', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, user: { id: 'u1' } });
    }
    if (url.includes('/auth/v1/')) return json({});
    if (head.get('authorization') === `Bearer ${KEY}`) return json([]);
    if (head.get('authorization') !== `Bearer ${w.good}`) return json({ code: 'PGRST303', message: 'JWT expired', details: null, hint: null }, 401);
    return url.includes('/functions/v1/') ? json({ ok: true }) : json([{ id: 1 }]);
  };
  w.held = () => { const s = JSON.parse(kept.get('sak-auth') ?? 'null'); return s; };
  const db = createClient(BASE, KEY, {
    auth: { persistSession: true, autoRefreshToken: false, storageKey: 'sak-auth', storage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) } },
    global: { fetch: line({
      key: KEY, league: () => w.league, held: w.held, send,
      runOut: () => void kept.set('sak-auth', JSON.stringify({ ...w.held(), expires_at: 1 })),
      token: async () => (await db.auth.getSession()).data.session?.access_token ?? null,
    }) },
  });
  return { ...w, w, db };
}
const quick = async (f, ms = 1500) => { const t = performance.now(), r = await f(); assert.ok(performance.now() - t < ms, `took ${Math.round(performance.now() - t)} ms`); return r; };

// ───────── with a way through, nothing changes ─────────
{
  const { db, w } = world();
  assert.deepEqual((await db.from('teams').select('*')).data, [{ id: 1 }]);
  assert.deepEqual([w.asked.length, w.asked[0].as, w.asked[0].league], [1, 'Bearer t0', '7']);
  assert.deepEqual((await db.functions.invoke('garry', { body: {} })).data, { ok: true });
  assert.equal(w.asked[1].league, null, 'the league goes to the database alone');
  await db.from('messages').insert({ body: 'Said in the other pool' }).setHeader('x-league', '9');
  assert.equal(w.asked[2].league, '9', 'a message goes to the league it was said in, whichever is open');
}

// ───────── opened with none, hours after the sign-in ran out ─────────
for (knows of [true, false]) {
  up = false;
  const { db, w } = world({ hours: -5 });
  const { session } = (await quick(() => db.auth.getSession())).data;
  assert.equal(session?.user.id, 'u1', 'still signed in');
  assert.deepEqual([w.held().access_token, w.held().refresh_token], ['t0', 'r0'], 'and the sign-in it holds is the one it had');
  if (knows) {
    // the phone says it has no connection: told so at once, in our words
    const { error } = await quick(() => db.from('teams').select('*'));
    assert.deepEqual([error.message, cutOff(error)], [NO_LINE, true]);
  }
  // what is sent rather than read is never tried twice
  const before = w.asked.length;
  const { error } = await quick(() => db.rpc('trade_accept', { p_id: 1 }));
  assert.equal(error.message, NO_LINE);
  assert.equal(w.asked.length, before + 1);
  assert.equal((await (await quick(() => db.functions.invoke('garry', { body: {} }))).error.context.json()).error, NO_LINE);
  assert.equal((await quick(() => db.auth.signInWithPassword({ email: 'a@b.co', password: 'pw' }))).error.message, NO_LINE);

  // the signal is back: six pages' worth of reads at once, one renewal, every one answered, and nobody asked as a stranger
  up = true;
  const all = await Promise.all(Array.from({ length: 6 }, () => db.from('teams').select('*')));
  for (const r of all) assert.deepEqual([r.data, r.error], [[{ id: 1 }], null]);
  assert.equal(w.renewed, 1);
  assert.equal(w.held().access_token, 't1');
  assert.ok(w.asked.every((a) => a.as !== `Bearer ${KEY}` || a.url.includes('/auth/v1/')));
  assert.equal(w.asked.at(-1).league, '7');
  assert.deepEqual((await db.functions.invoke('garry', { body: { q: 1 } })).data, { ok: true });
}

// ───────── a phone whose clock is slow: the sign-in looks good to it and the server says it isn't ─────────
{
  const { db, w } = world();
  w.good = 'somebody else’s';
  const { data } = await db.rpc('standings', { p: 1 });
  assert.deepEqual([data, w.renewed], [[{ id: 1 }], 1]);
  assert.equal(w.asked.at(-1).body, '{"p":1}', 'what was asked goes again whole');
}

// ───────── a sign-in the server has ended is over ─────────
{
  const { db, w } = world({ over: true });
  w.good = 'none';
  const { error } = await db.from('teams').select('*');
  assert.equal(error.code, 'PGRST303');
  assert.equal(w.held(), null);
}

// ───────── one request at a time ─────────
const REST = `${BASE}/rest/v1/teams`, TOKEN = `${BASE}/auth/v1/token?grant_type=refresh_token`;
const mine = { access_token: 't0', refresh_token: 'r0' };
let said = async () => json([]), sent = [];
const go = (url, init, held = () => mine) => line({ key: KEY, league: () => null, held, runOut() {}, token: async () => null, send: async (i, n) => { sent.push(n); return said(i, n); } })(url, init);
const as = (t, more = {}) => ({ method: 'GET', headers: { authorization: `Bearer ${t}`, ...more } });
const words = async (r) => [r.status, (await r.json()).message];
const down = async () => { throw new TypeError('Failed to fetch'); };
up = true;

// a stranger's read, while this browser holds a sign-in, is never sent: the database would answer that there is nothing
assert.deepEqual(await words(await go(REST, as(KEY))), [503, BUSY]);
assert.deepEqual(await words(await go(`${BASE}/storage/v1/object/chat/7/1/a.webp`, { ...as(KEY), method: 'POST' })), [503, BUSY], 'nor is a photo turned away as one');
assert.equal(sent.length, 0);
await go(REST, as(KEY), () => null);
assert.equal(sent.length, 1, 'somebody signed out reads as they always did');

// a read is asked for again as often as the client does by itself, and then says so in our words
said = down;
for (const n of [undefined, '1', '2']) await assert.rejects(go(REST, as('t0', n ? { 'X-Retry-Count': n } : {})), /Failed to fetch/);
assert.deepEqual(await words(await go(REST, as('t0', { 'X-Retry-Count': '3' }))), [504, NO_LINE]);
const client = readFileSync(new URL('../../node_modules/@supabase/postgrest-js/dist/index.mjs', import.meta.url), 'utf8');
assert.match(client, /DEFAULT_MAX_RETRIES = 3;/, 'the client gives up after another number of tries now: LAST_TRY in line.ts');
assert.match(client, /headers\["X-Retry-Count"\] = String\(attemptCount\)/);

// a sign-in on its way in from somewhere else has to be real, and so does one that was never here
const renew = (t) => ({ method: 'POST', headers: { authorization: `Bearer ${KEY}` }, body: JSON.stringify({ refresh_token: t }) });
await assert.rejects(go(TOKEN, renew('r0-of-another')));
await assert.rejects(go(TOKEN, renew('r0'), () => null));
const lent = await (await go(TOKEN, renew('r0'))).json();
assert.deepEqual([lent.access_token, lent.refresh_token], ['t0', 'r0']);
// longer than the ninety seconds the client keeps in hand, and not by much
assert.ok(lent.expires_at - Date.now() / 1000 > 95 && lent.expires_at - Date.now() / 1000 <= 120);

// a crowded Wi-Fi: Auth asks everyone to slow down, and that is not the end of a sign-in (§9.133)
said = async () => json({ code: 429, error_code: 'over_request_rate_limit' }, 429);
assert.equal((await go(TOKEN, renew('r0'))).status, 503);

// a gateway's own page is not words for a member; the database's are
said = async () => new Response('<html>502 Bad Gateway</html>', { status: 502, headers: { 'content-type': 'text/html' } });
assert.deepEqual(await words(await go(REST, as('t0'))), [502, BUSY]);
said = async () => json({ code: 'P0001', message: 'No roster spot to bring him off IR: 24 active players is the max.' }, 400);
assert.deepEqual(await words(await go(REST, as('t0'))), [400, 'No roster spot to bring him off IR: 24 active players is the max.']);

// The database's own trouble is not its answer (§9.179): stopped for taking too long, restarting, no connection to spare, two
// requests in each other's way. Nothing was done with it, so it is "busy" in our words, and asked for again like anything
// that didn't get through. Until 30 December 2026 it was handed on as the database's say: a first read that met it told a
// member they were in no pool.
const RPC = `${BASE}/rest/v1/rpc/trade_accept`, post = { ...as('t0'), method: 'POST', body: '{}' };
for (const [status, code, message] of [
  [500, '57014', 'canceling statement due to statement timeout'],
  [500, '57P01', 'terminating connection due to administrator command'],
  [500, '40001', 'could not serialize access due to concurrent update'],
  [500, '40P01', 'deadlock detected'],
  [500, '55P03', 'could not obtain lock on row in relation "rosters"'],
  [503, '57P03', 'the database system is starting up'],
  [503, '53300', 'sorry, too many clients already'],
  [503, '08006', 'connection failure'],
  [503, 'PGRST002', 'Could not query the database for the schema cache. Retrying.'],
  [504, 'PGRST003', 'Timed out acquiring connection from connection pool.'],
]) {
  said = async () => json({ code, message, details: null, hint: null }, status);
  // a read on its last try (the client asks three more times for a 503 by itself), and something sent
  for (const sent of [as('t0', { 'X-Retry-Count': '3' }), post]) {
    const back = await go(sent === post ? RPC : REST, sent), body = await back.clone().json();
    assert.deepEqual(await words(back), [status, BUSY], `${code} on a ${sent === post ? 'write' : 'read'}`);
    assert.equal(cutOff(body), true, `${code} is no way through`);
  }
}
// a gateway in front of the database that can't reach it says so in JSON of its own, with no code
said = async () => json({ message: 'An invalid response was received from the upstream server' }, 502);
assert.deepEqual(await words(await go(REST, as('t0'))), [502, BUSY]);
said = async () => json({ message: 'name resolution failed' }, 503);
assert.deepEqual(await words(await go(RPC, post)), [503, BUSY]);
// Something sent, and only the gateway to say the answer was cut or never came: the database may have done it all the same,
// so it is "no answer", which says to look before trying again. In JSON or as a page of its own, and never for a read
for (const [status, body] of [[502, json({ message: 'An invalid response was received from the upstream server' }, 502)], [504, json({ message: 'The upstream server is timing out' }, 504)],
  [502, new Response('<html>502 Bad Gateway</html>', { status: 502, headers: { 'content-type': 'text/html' } })], [524, new Response('error code: 524', { status: 524, headers: { 'content-type': 'text/plain' } })]]) {
  said = async () => body.clone();
  const sent = await go(RPC, post), sentSays = await sent.clone().json();
  assert.deepEqual(await words(sent), [status, NO_ANSWER]);
  assert.equal(cutOff(sentSays), true);
  assert.deepEqual(await words(await go(REST, as('t0', { 'X-Retry-Count': '3' }))), [status, BUSY]);
}
// a gateway that never reached the database (no upstream, a connection refused) is busy for something sent too
said = async () => new Response('error code: 521', { status: 521, headers: { 'content-type': 'text/plain' } });
assert.deepEqual(await words(await go(RPC, post)), [521, BUSY]);
// and a function is asked what it did by its own page: left as it was
said = async () => new Response('<html>502 Bad Gateway</html>', { status: 502, headers: { 'content-type': 'text/html' } });
assert.deepEqual(await words(await go(`${BASE}/functions/v1/join`, post)), [502, BUSY]);
// A fault in what the database was asked to do fails the same way every time: its own words, and never asked for again
for (const [code, message] of [['XX000', 'cache lookup failed for function 123'], ['42P17', 'infinite recursion detected in policy for relation "teams"'], ['P0002', 'query returned no rows'], ['54001', 'stack depth limit exceeded']]) {
  said = async () => json({ code, message, details: null, hint: null }, 500);
  const back = await go(REST, as('t0')), body = await back.clone().json();
  assert.deepEqual(await words(back), [500, message]);
  assert.equal(cutOff(body), false, `${code} is the database's own say`);
}
// a 500 that isn't JSON with a code in it is no rule of ours to read: as before
said = async () => json({ message: 'An unexpected error occurred' }, 500);
assert.deepEqual(await words(await go(REST, as('t0'))), [500, 'An unexpected error occurred']);
// and a function's own words stay its own, whatever its status
said = async () => json({ error: 'The NHL isn’t answering just now.' }, 503);
assert.equal((await (await go(`${BASE}/functions/v1/nhl-hub?task=standings`, as('t0'))).json()).error, 'The NHL isn’t answering just now.');

// Which of the two was met last is kept for what a page says when it couldn't read (`lastMet`; `LoadError`, the pull to
// update, an invite): the server's own trouble is "busy", and so is a gateway that lost the answer to something sent, since
// there was a way through to it and nothing of the reader's to check. A fault, or an answer, changes nothing; whoever
// listens hears a change and nothing else.
let heard = 0;
const deaf = hearMet(() => { heard++; });
said = async () => json({ code: '57014', message: 'canceling statement due to statement timeout' }, 500);
await go(REST, as('t0'));
assert.equal(lastMet(), 'busy');
const before = heard;
await go(REST, as('t0'));
assert.equal(heard, before, 'the same trouble twice is no news');
said = async () => json({ code: 'XX000', message: 'cache lookup failed for function 123' }, 500);
await go(REST, as('t0'));
said = async () => json([{ id: 1 }]);
await go(REST, as('t0'));
assert.equal(lastMet(), 'busy', 'a fault and an answer are neither');

// a Wi-Fi that says nothing at all: twenty seconds, and not asked again
mock.timers.enable({ apis: ['setTimeout'] });
said = (_, init) => new Promise((_done, no) => { init.signal?.addEventListener('abort', () => no(init.signal.reason)); });
const silent = go(REST, as('t0'));
await Promise.resolve(); mock.timers.tick(20_000);
assert.deepEqual(await words(await silent), [504, NO_LINE]);
assert.deepEqual([lastMet(), heard], ['line', before + 1], 'no way through is the line, and it was heard once');
// a gateway that lost the answer to something sent: "no answer" for whoever sent it, and still the server's side
said = async () => new Response('error code: 524', { status: 524, headers: { 'content-type': 'text/plain' } });
assert.deepEqual(await words(await go(RPC, post)), [524, NO_ANSWER]);
assert.equal(lastMet(), 'busy');
said = (_, init) => new Promise((_done, no) => { init.signal?.addEventListener('abort', () => no(init.signal.reason)); });
// something sent into the same silence may have been done all the same, and says so
const saved = go(`${BASE}/rest/v1/rpc/trade_accept`, { ...as('t0'), method: 'POST', body: '{}' });
await Promise.resolve(); mock.timers.tick(20_000);
assert.deepEqual(await words(await saved), [504, NO_ANSWER]);
assert.equal(lastMet(), 'line', 'an answer that never came at all is the line');
deaf();
// Garry thinks for as long as he needs
let thinking = true;
void go(`${BASE}/functions/v1/garry`, { ...as('t0'), method: 'POST', body: '{}' }).finally(() => { thinking = false; });
await Promise.resolve(); mock.timers.tick(90_000);
for (let i = 0; i < 6; i++) await Promise.resolve();
assert.equal(thinking, true);
// a photo on its way up takes the time it takes, longer the heavier it is: two megabytes have a minute and a hundred seconds more
const carrying = new FormData();
carrying.append('cacheControl', '3600'); carrying.append('', new Blob([new Uint8Array(2_000_000)]));
let there = false;
const sending = go(`${BASE}/storage/v1/object/chat/7/1/a.webp`, { ...as('t0'), method: 'POST', body: carrying }).finally(() => { there = true; });
await Promise.resolve(); mock.timers.tick(159_000);
for (let i = 0; i < 6; i++) await Promise.resolve();
assert.equal(there, false);
mock.timers.tick(1_000);
assert.deepEqual(await words(await sending), [504, NO_ANSWER]);
// one called off by the page that asked is called off, and nothing more
const off = new AbortController(), called = go(REST, { ...as('t0'), signal: off.signal });
off.abort();
await assert.rejects(called, { name: 'AbortError' });
mock.timers.reset();

// told apart: a browser's own words, ours, and the server's
assert.deepEqual([new TypeError('Failed to fetch'), { message: 'TypeError: Load failed' }, { message: NO_LINE, code: 'unsent' }, new Error(NO_LINE), new Error(BUSY), new Error('Trade not found'), null, undefined].map(cutOff), [true, true, true, true, true, false, false, false]);

console.log('line to the server test passed');
