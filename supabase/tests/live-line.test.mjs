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

// ---- a page hears rows and nothing else (31 December 2026, docs/DEVELOPMENT.md §9.190)
// A line that went out as a stranger's is told, for every row that moves in a table it may not read, that it may not read
// it, and the library hands that on as a row with nothing in it. One took the whole app to its error screen.
const { notARow, turnedAway, AGAIN_AFTER, TRIES, LISTENING_AFTER, MISSED, newLine, told, heardRow } = await import('../../src/lib/lineRow.ts');
const row = { eventType: 'INSERT', new: { id: 4, channel: 'general' }, old: {}, errors: null };
const notice = { eventType: 'INSERT', new: {}, old: {}, errors: ['Error 401: Unauthorized'] };
const cutShort = { eventType: 'INSERT', new: { id: 4 }, old: {}, errors: ['Error 413: Payload Too Large'] };
assert.equal(notARow(row), false);
assert.equal(notARow({ ...row, errors: [] }), false);
assert.equal(notARow({ eventType: 'DELETE', new: {}, old: { id: 4 } }), false, 'a row taken away has no new one, and is still news');
assert.equal(notARow(notice), true);
assert.equal(turnedAway(notice), true);
assert.equal(notARow(cutShort), true, 'a row cut short is not one a page can draw');
assert.equal(turnedAway(cutShort), false, 'and says nothing about whose line this is');
assert.equal(turnedAway(row), false);
assert.equal(notARow({ ...row, errors: 'Error 401: Unauthorized' }), true, 'said as a string, it is the same notice');
assert.equal(turnedAway({ ...row, errors: 'Error 401: Unauthorized' }), true);
assert.ok(AGAIN_AFTER >= 10_000 && TRIES >= 1 && TRIES <= 5, 'a line is not handed a sign-in over and over');
assert.ok(LISTENING_AFTER > 5_000, 'the server waits up to five seconds before it listens again');
{
  // what a line does about a notice. Handing over the sign-in is the caller's, and so is counting it (`tries`)
  const t0 = 1_800_000_000_000, line = newLine();
  const hand = (at) => { const to = told(line, notice, at); if (to === 'hand') line.tries++; return to; };
  assert.equal(hand(t0), 'hand', 'told it may not read: it is handed the sign-in');
  assert.equal(line.owed, true, 'and is owed what moved');
  assert.equal(hand(t0 + 1), null, 'a second notice in the same moment asks for nothing more');
  assert.equal(hand(t0 + AGAIN_AFTER - 1), null);
  for (let n = 1; n < TRIES; n++) assert.equal(hand(t0 + n * AGAIN_AFTER), 'hand', 'still a stranger’s a while later: once more');
  assert.equal(hand(t0 + TRIES * AGAIN_AFTER), 'down', 'that many with no row heard, and it says it is down');
  assert.equal(line.down, true);
  assert.equal(hand(t0 + TRIES * AGAIN_AFTER + 5), null);
  assert.equal(hand(t0 + (TRIES + 1) * AGAIN_AFTER), 'read', 'from then on it only says that something moved');
  assert.equal(hand(t0 + (TRIES + 2) * AGAIN_AFTER), 'read');
  assert.equal(line.tries, TRIES, 'and is handed nothing more');
  // a row: it is the member's after all, is owed a read, and starts over
  assert.equal(heardRow(line), true);
  assert.deepEqual([line.tries, line.down], [0, false]);
  line.owed = false; // read
  assert.equal(heardRow(line), false, 'a line that missed nothing is owed nothing');
  assert.equal(hand(t0 + (TRIES + 4) * AGAIN_AFTER), 'hand');
  // a row too big to send says nothing about whose line it is: it is read, no more often than that, and nothing is handed over
  const big = newLine();
  assert.equal(told(big, cutShort, t0), 'read');
  assert.equal(told(big, cutShort, t0 + 10), null);
  assert.equal(told(big, cutShort, t0 + AGAIN_AFTER), 'read');
  assert.deepEqual([big.owed, big.tries, big.down], [false, 0, false]);
}
// every line that hears a table is made by realtimeChannel, which asks before a page hears
assert.match(client, /\(\(p: Heard\) => \{\n    if \(notARow\(p\)\) \{ flagged\(p\); return; \}\n    if \(heardRow\(state\) && !timer\) missed\(0\);\n    heard\(p as never\);/);
assert.match(client, /type !== 'postgres_changes' \? heard : /, 'what isn’t a table moving goes straight through');
// (that no page hears a table on a line of its own making is `faults`, above)
// a line that can't be made the member's says it is down in the library's own word, on which the store opens a new one,
// and what moved is read on a word of ours, which nothing takes for a line that has just opened
assert.match(client, /if \(to === 'down'\) opened\?\.\('CHANNEL_ERROR'\);\n    if \(to === 'read' \|\| to === 'down'\) missed\(0\);/);
assert.match(client, /if \(here\(\)\) opened\?\.\(MISSED\);/);
assert.match(client, /if \(status === MISSED\) \{ void again\(\); return; \}/, 'a page reads what its line missed');
assert.ok(!['SUBSCRIBED', 'CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(MISSED));
const store = readFileSync(`${root}src/lib/store.tsx`, 'utf8');
assert.match(store, /\} else if \(\(status as string\) === MISSED\) \{[^}]*refresh\(\[/, 'and so does the league');
assert.match(store, /status === 'CHANNEL_ERROR' \|\| status === 'TIMED_OUT' \|\| status === 'CLOSED'\) \{[\s\S]{0,400}setRtEpoch/, 'a line that is down is opened afresh');
// the shell's own count takes nothing for a message that isn't one
assert.match(readFileSync(`${root}src/components/Layout.tsx`, 'utf8'), /if \(m\?\.id == null \|\| !m\.channel\) return;/);
// What this stands on in the library, so a new version that changes one of them says so here:
const lib = `${root}node_modules/@supabase/realtime-js/dist/main/`;
// a notice with no row is handed on as an empty one
assert.match(readFileSync(`${lib}lib/transformers.js`, 'utf8'), /if \(!record\) \{\s*return \{\};\s*\}/);
// the socket tells its lines of a sign-in only when it is not the one it holds, so a line is told by itself
const socket = readFileSync(`${lib}RealtimeClient.js`, 'utf8');
assert.match(socket, /if \(this\.accessTokenValue != tokenToSend\) \{/);
assert.match(socket, /channel\.channelAdapter\.push\(constants_1\.CHANNEL_EVENTS\.access_token, \{\s*access_token: tokenToSend,\s*\}\)/);
// and what a line is sent goes out under the name given as its type
assert.match(readFileSync(`${lib}RealtimeChannel.js`, 'utf8'), /this\.channelAdapter\.push\(args\.type, args, opts\.timeout \|\| this\.timeout\)/);
assert.match(readFileSync(`${lib}lib/constants.js`, 'utf8'), /access_token: 'access_token'|\["access_token"\] = "access_token"/);
assert.match(client, /send\(\{ type: 'access_token', access_token: mine \}, \{ timeout: 1000 \}\)/);
// Whose the socket is: the library's own answer is the site's public key whenever the session can't be had, handed to every
// open line. Ours never is while somebody is signed in, and the client takes ours in its place
const auth = readFileSync(`${root}node_modules/@supabase/supabase-js/dist/index.cjs`, 'utf8');
assert.match(auth, /_await\$this\$_getSessi : _this2\.supabaseKey;/, 'the library falls back to the public key');
assert.match(auth, /accessToken: this\._getAccessToken\.bind\(this\),\s*fetch: this\.fetch\s*\}, settings\.realtime\)/, 'and what the site passes for the socket comes after it');
assert.match(socket, /if \(status == 'sent'\)\s*this\._setAuthSafely\(\);/, 'asked at every heartbeat');
assert.match(client, /realtime: \{ params: \{ eventsPerSecond: 20 \}, accessToken: async \(\) => \(await whose\(\)\) \?\? KEY \}/);
assert.match(client, /return now \?\? lastMine \?\? signInHeld\(\)\?\.access_token \?\? null;/);
assert.match(client, /lastMine = event === 'SIGNED_OUT' \? null : session\?\.access_token \?\? lastMine;/, 'until somebody signs out');
assert.equal((client.match(/void whose\(\)\.then\(\(mine\) => \{/g) ?? []).length, 2, 'a line goes out on it, and is handed it');
console.log('live line tests passed');
