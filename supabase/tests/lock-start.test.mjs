// The game night card that starts by itself (docs/DEVELOPMENT.md §9.175): the server's part, run whole against a small
// stand-in for the database and for Apple. What must hold: a card comes up once a night on each phone, only once one of
// the member's own is on, never in the small hours, and from then on every new number goes out on the seat's channel.
import assert from 'node:assert/strict';
import { webcrypto as crypto } from 'node:crypto';

const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const pem = `-----BEGIN PRIVATE KEY-----\n${Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64')}\n-----END PRIVATE KEY-----`;
globalThis.Deno = { env: { get: (k) => ({ APNS_KEY_ID: 'ABCDE12345', APNS_TEAM_ID: 'TEAM123456', APNS_KEY: pem })[k] } };

const { lockNights } = await import('../functions/_shared/liveActivity.ts');
const { hourIn, startsNow, startSaid } = await import('../functions/_shared/liveActivityRules.ts');
const { apnsChannel, broadcastCheck } = await import('../functions/_shared/nativePush.ts');

// ── the rules ──
const now = { points: 0, rank: 0, of: 8, live: 3, left: 5, line: '', lead: '', final: false };
assert.ok(startsNow(now, '2026-12-30', null, 19));
assert.ok(startsNow(now, '2026-12-30', '2026-12-29', 19), 'last night’s card is not tonight’s');
assert.ok(!startsNow(now, '2026-12-30', '2026-12-30', 19), 'once a night');
assert.ok(!startsNow({ ...now, live: 0 }, '2026-12-30', null, 19), 'none of theirs on yet');
assert.ok(!startsNow({ ...now, final: true }, '2026-12-30', null, 19));
assert.ok(!startsNow(now, '2026-12-30', null, 4), 'not in the small hours');
const evening = new Date('2026-12-31T01:10:00Z');
assert.equal(hourIn('America/Los_Angeles', evening), 17);
assert.equal(hourIn(null, evening), 20, 'Eastern when the phone’s own isn’t known');
assert.equal(hourIn('Nowhere/Atall', evening), 20);
assert.equal(hourIn('America/New_York', new Date('2026-12-31T05:10:00Z')), 0, 'midnight is 0, not 24');
const words = { league: 'SaK', team: 'Czechs', color: '#ef2a4f', route: '/p/sak/scoreboard', pointsWord: 'points tonight', rankWord: 'tonight', dayWord: 'Tonight', liveWord: 'on the ice', leftWord: 'to play' };
assert.deepEqual(startSaid(words, now), { title: 'SaK', body: 'Game on: 3 on the ice, 5 to play.' });
assert.equal(startSaid(words, { ...now, left: 0 }).body, 'Game on: 3 on the ice.');

// ── a database of plain rows, answering the few calls the code makes of it ──
function database(tables, rpcs = {}) {
  const from = (name) => {
    let rows = () => tables[name] ?? [], keep = [], op = 'select', patch, one = false;
    const run = () => {
      const hit = rows().filter((r) => keep.every((f) => f(r)));
      if (op === 'insert') {
        if (name === 'live_activities' && patch.via === 'channel' && rows().some((r) => r.team_id === patch.team_id && r.via === 'channel')) return { data: null, error: { message: 'duplicate key' } };
        tables[name].push({ last: null, ...patch }); return { data: null, error: null };
      }
      if (op === 'update') hit.forEach((r) => Object.assign(r, patch));
      if (op === 'delete') tables[name] = rows().filter((r) => !hit.includes(r));
      return { data: one ? hit[0] ?? null : hit.map((r) => ({ ...r })), error: null };
    };
    const q = {
      select: () => q, limit: () => q, maybeSingle: () => { one = true; return q; },
      eq: (c, v) => { keep.push((r) => r[c] === v); return q; }, neq: (c, v) => { keep.push((r) => r[c] !== v); return q; },
      in: (c, v) => { keep.push((r) => v.includes(r[c])); return q; }, is: (c, v) => { keep.push((r) => (r[c] ?? null) === v); return q; },
      gte: (c, v) => { keep.push((r) => r[c] >= v); return q; },
      or: (s) => { const ps = s.split(',').map((x) => x.split('.')); keep.push((r) => ps.some(([c, a, b, d]) => (a === 'lt' ? r[c] != null && r[c] < b : a === 'is' ? r[c] == null : a === 'not' && b === 'is' && d === 'null' ? r[c] != null : assert.fail(s)))); return q; },
      update: (p) => { op = 'update'; patch = p; return q; }, insert: (p) => { op = 'insert'; patch = p; return q; }, delete: () => { op = 'delete'; return q; },
      then: (ok, no) => Promise.resolve().then(run).then(ok, no),
    };
    return q;
  };
  return { from, rpc: async (f) => (f in rpcs ? { data: rpcs[f], error: null } : { data: null, error: { message: `no ${f}` } }) };
}

// ── Apple ──
let calls = [], says = () => null, channels = 0;
globalThis.fetch = async (url, init = {}) => {
  const c = { url: String(url), method: init.method ?? 'GET', headers: init.headers, body: init.body ? JSON.parse(init.body) : null };
  calls.push(c);
  const no = says(c);
  if (no) return new Response(JSON.stringify({ reason: no[1] }), { status: no[0] });
  return c.url.endsWith('/channels') ? new Response(null, { status: 201, headers: { 'apns-channel-id': `Y2hhbm5lbA${++channels}==` } }) : new Response('', { status: 200 });
};
const errors = console.error; console.error = () => {};
const starts = () => calls.filter((c) => c.body?.aps?.event === 'start');
const casts = () => calls.filter((c) => c.url.includes('/4/broadcasts/'));

const day = '2026-12-30', days = ['2026-12-29', day];
const RealDate = Date; // eight in the evening in Toronto
let clock = evening.getTime();
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } };
const phone = (token, team, over = {}) => ({ token, kind: 'fantasy', team_id: team, league_id: 1, card: words, tz: 'America/Toronto', day: null, seen_at: new Date().toISOString(), ...over });
const world = (phones) => ({
  live_starts: phones, live_activities: [], leagues: [{ id: 1, kind: 'fantasy', status: 'active' }, { id: 7, kind: 'predict', status: 'active' }],
  games: [{ id: 1, date: day, state: 'FUT' }, { id: 2, date: day, state: 'FUT' }],
  teams: [{ id: 1, league_id: 1, name: 'Czechs', role: 'commish' }, { id: 2, league_id: 1, name: 'Terry', role: 'gm' }, { id: 70, league_id: 7, name: 'Ann', role: 'gm' }, { id: 71, league_id: 7, name: 'Bo', role: 'gm' }],
  lineup_snapshots: [{ league_id: 1, date: day, team_id: 1, player_id: 97, slot: 'C', game_id: 1 }, { league_id: 1, date: day, team_id: 1, player_id: 29, slot: 'C', game_id: 2 }, { league_id: 1, date: day, team_id: 2, player_id: 8, slot: 'C', game_id: 2 }],
  league_games: [], players: [{ id: 97, name: 'Connor McDavid' }], fixtures: [], clubs: [{ id: 1, short: 'KC', name: 'Kansas City' }, { id: 2, short: 'BUF', name: 'Buffalo' }],
});
const run = async (t, only, rpcs) => { calls = []; const db = database(t, rpcs); return lockNights(db, () => db, days, only); };

// ── a fantasy night ──
let t = world([phone('aa'.repeat(40), 1), phone('bb'.repeat(40), 1, { tz: 'Europe/London' }), phone('cc'.repeat(40), 2)]);
assert.deepEqual(await run(t), { cards: 0, sent: 0, started: 0 });
assert.equal(calls.length, 0, 'before the first puck drops nobody is asked anything');

t.games[0].state = 'LIVE';
assert.equal((await run(t)).started, 1);
assert.equal(starts().length, 1, 'the member with a player on, and not on the phone where it is one in the morning, nor the one whose man plays later');
const s = starts()[0];
assert.equal(s.url, `https://api.push.apple.com/3/device/${'aa'.repeat(40)}`);
assert.equal(s.headers['apns-topic'], 'com.superpoolsai.app.push-type.liveactivity');
assert.equal(s.headers['apns-priority'], '10');
assert.equal(s.body.aps['attributes-type'], 'NightAttributes');
assert.deepEqual(s.body.aps.attributes, { ...words, kind: 'fantasy', day });
assert.deepEqual(s.body.aps['content-state'], { points: 0, rank: 0, of: 2, live: 1, left: 1, line: '', lead: '', final: false });
assert.deepEqual(s.body.aps.alert, { title: 'SaK', body: 'Game on: 1 on the ice, 1 to play.' });
assert.equal(s.body.aps['input-push-channel'], 'Y2hhbm5lbA1==');
assert.equal(t.live_activities.length, 1);
assert.equal(t.live_activities[0].via, 'channel');
assert.equal(t.live_activities[0].day, day);
assert.equal(t.live_starts[0].day, day);

assert.deepEqual(await run(t), { cards: 1, sent: 0, started: 0 });
assert.equal(calls.length, 0, 'nothing moved, nothing sent, and no second card');

t.league_games.push({ date: day, player_id: 97, game_id: 1, fpts: 3.5 });
assert.deepEqual(await run(t), { cards: 1, sent: 1, started: 0 });
assert.equal(casts().length, 1);
assert.equal(casts()[0].url, 'https://api.push.apple.com/4/broadcasts/apps/com.superpoolsai.app');
assert.equal(casts()[0].headers['apns-channel-id'], 'Y2hhbm5lbA1==');
assert.equal(casts()[0].headers['apns-priority'], '10');
assert.equal(casts()[0].body.aps.event, 'update');
assert.equal(casts()[0].body.aps['content-state'].points, 3.5);
assert.ok(Number(casts()[0].headers['apns-expiration']) > clock / 1000);

// Apple doesn't take a start: tried again on the next run; a phone Apple doesn't know is let go of
t.live_starts[1].tz = null;
says = (c) => (c.body?.aps?.event === 'start' ? [503, 'ServiceUnavailable'] : null);
assert.equal((await run(t)).started, 0);
assert.equal(t.live_starts[1].day, null, 'handed back');
says = (c) => (c.body?.aps?.event === 'start' ? [410, 'Unregistered'] : null);
await run(t);
assert.equal(t.live_starts.length, 2, 'gone from Apple, gone from us');
says = () => null;

// the end of the night
t.games.forEach((g) => { g.state = 'OFF'; });
await run(t);
assert.equal(casts()[0].body.aps.event, 'end');
assert.ok(casts()[0].body.aps['dismissal-date'] > casts()[0].body.aps.timestamp);
assert.ok(t.live_activities[0].ended_at);
await run(t);
assert.equal(calls.length, 0, 'said once');

// the night after, on the same channel; and one Apple has forgotten is made again by the card after that
const next = '2026-12-31';
clock += 86_400_000; days[0] = day; days[1] = next;
t.games.push({ id: 3, date: next, state: 'LIVE' });
t.lineup_snapshots.push({ league_id: 1, date: next, team_id: 1, player_id: 97, slot: 'C', game_id: 3 });
assert.equal((await run(t)).started, 1);
assert.equal(starts()[0].body.aps['input-push-channel'], 'Y2hhbm5lbA1==');
assert.equal(t.live_activities.length, 1);
assert.equal(t.live_activities[0].ended_at, null);
assert.equal(t.live_activities[0].day, next);
says = (c) => (c.url.includes('/4/broadcasts/') ? [400, 'ChannelNotRegistered'] : null);
t.league_games.push({ date: next, player_id: 97, game_id: 3, fpts: 2 });
await run(t);
assert.equal(t.live_activities.length, 0);
says = () => null;

// a phone nobody has opened the app on for a month, and a league that is put away, are left in peace
t.live_starts = [phone('dd'.repeat(40), 1, { seen_at: new Date(clock - 40 * 86_400_000).toISOString() })];
assert.equal((await run(t)).started, 0);
t.live_starts = [phone('dd'.repeat(40), 1)]; t.leagues[0].status = 'archived';
assert.equal((await run(t)).started, 0);
assert.equal(calls.length, 0);

// ── a pool's game day, from the feed that has its games ──
days[0] = '2026-12-29'; days[1] = day; clock = evening.getTime();
const poolWords = { ...words, league: 'Podsquad', pointsWord: 'in the pool', rankWord: 'in the pool', dayWord: 'Today', liveWord: 'live', leftWord: 'to start' };
t = world([phone('ee'.repeat(40), 70, { kind: 'predict', league_id: 7, card: poolWords }), phone('ff'.repeat(40), 1)]);
t.games[0].state = 'LIVE';
t.fixtures = [{ id: 9, competition: 'nfl-2026', date: day, kickoff: '2026-12-31T01:00:00Z', home_club: 1, away_club: 2, state: 'scheduled', home_score: null, away_score: null }];
const rpcs = { pool_competitions: [{ id: 'nfl-2026', format: 'rounds' }], pool_scoreboard: { games: [{ rows: [{ team_id: 70, rank: 2, score: 4 }, { team_id: 71, rank: 1, score: 6 }] }] } };
assert.equal((await run(t, 'predict', rpcs)).started, 0, 'an NHL game is no game of this pool’s');
t.fixtures[0].state = 'live';
assert.equal((await run(t, 'predict', rpcs)).started, 1, 'the pool’s own; the fantasy phone waits for the hockey feed');
assert.equal(starts()[0].body.aps.attributes.kind, 'predict');
assert.equal(starts()[0].body.aps.alert.body, 'Game on: 1 live.');
assert.equal(starts()[0].body.aps['content-state'].lead, 'Bo 6');

// ── Apple's own switch for channels is off ──
t = world([phone('aa'.repeat(40), 1)]); t.games[0].state = 'LIVE';
says = (c) => (/channels$/.test(c.url) ? [400, 'FeatureNotEnabled'] : null);
assert.deepEqual(await broadcastCheck(), { state: 'off', reason: 'FeatureNotEnabled' });
assert.equal((await run(t)).started, 0);
assert.equal(t.live_starts[0].day, null, 'the phone still waits for its card');
assert.equal(calls.length, 1);
await run(t);
assert.equal(calls.length, 0, 'not asked again on every run');
says = () => null; clock += 11 * 60_000;
assert.equal(typeof (await apnsChannel()), 'object');
assert.deepEqual(await broadcastCheck(), { state: 'ok' });

console.error = errors;
console.log('a card that starts by itself: tests passed');
