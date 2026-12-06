// node --experimental-strip-types supabase/tests/lineup.test.mjs
import { creaseCall, guardSwaps, optimize, weekEndOf } from '../functions/_shared/lineup.ts';
const assert = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } console.log('ok', m); };
const P = (id, pos, elig, proj, team, inj = null) => ({ id, pos, elig, proj, nhl_team: team, injury_status: inj });
const today = '2026-10-14';
const ctx = (extra = {}) => ({ today, weekEnd: weekEndOf(today), now: Date.parse('2026-10-14T15:00:00Z'),
  games: [
    { home: 'EDM', away: 'CGY', date: today, start_utc: '2026-10-15T01:00:00Z', state: 'FUT' },
    { home: 'TOR', away: 'MTL', date: today, start_utc: '2026-10-14T23:00:00Z', state: 'FUT' },
    { home: 'BOS', away: 'NYR', date: '2026-10-15', start_utc: '2026-10-15T23:00:00Z', state: 'FUT' },
    { home: 'BOS', away: 'PHI', date: '2026-10-17', start_utc: '2026-10-17T23:00:00Z', state: 'FUT' },
  ], season: new Map(), caps: { C: 1, LW: 1, RW: 0, D: 0, Util: 0, G: 0, IR: 1, BN: 5 }, ...extra });
// a C/LW must go to LW so the pure C can start: greedy-by-value would put the C/LW at C
const players = new Map([
  [1, P(1, 'C', ['C', 'LW'], 200, 'EDM')], [2, P(2, 'C', ['C'], 150, 'TOR')], [3, P(3, 'LW', ['LW'], 90, 'MTL')],
  [4, P(4, 'LW', ['LW'], 300, 'BOS')], [5, P(5, 'C', ['C'], 250, 'CGY', 'Out')],
]);
const rows = [1, 2, 3, 4, 5].map((id) => ({ player_id: id, slot: 'BN' }));
let plan = optimize(rows, players, 'day', 'proj', ctx());
assert(plan.slots.get(1) === 'LW' && plan.slots.get(2) === 'C', 'day: C/LW slides to LW so both play tonight');
assert(plan.slots.get(4) === 'BN', 'day: Boston winger has no game today, sits');
assert(plan.slots.get(5) === 'BN', 'IR is the GM\'s call: the optimizer never moves anyone onto it');
plan = optimize(rows, players, 'week', 'proj', ctx());
assert(plan.slots.get(4) === 'LW', 'week: Boston winger (2 games left) starts over one-game wingers');
plan = optimize(rows, players, 'season', 'proj', ctx());
assert(plan.slots.get(4) === 'LW' && plan.slots.get(1) === 'C', 'season: best season values start regardless of schedule');
plan = optimize(rows.map((r) => (r.player_id === 2 ? { ...r, pin: 'bench' } : r.player_id === 3 ? { ...r, pin: 'start' } : r)), players, 'day', 'proj', ctx());
assert(plan.slots.get(3) === 'LW' && plan.slots.get(2) === 'BN' && plan.slots.get(1) === 'C', 'pins: forced start and forced bench respected');
// a started game locks that player where he is
plan = optimize(rows.map((r) => (r.player_id === 3 ? { ...r, slot: 'LW' } : r)), players, 'day', 'proj', ctx({ now: Date.parse('2026-10-14T23:30:00Z') }));
assert(plan.slots.get(3) === 'LW' && plan.slots.get(2) === 'BN', 'locked Montreal winger keeps LW; Toronto centre locked on bench');
// October 2026 (Panagiotis): four scoreless games must not make a player who plays worth less than a starter with
// no game. Kyrou (projected 1.7 a game, 0 points in 4) plays tonight; Eichel (hot, 22.7 in 5) doesn't.
{
  const ps = new Map([[10, P(10, 'RW', ['RW'], 135, 'EDM')], [11, P(11, 'C', ['C'], 200, 'BOS')], [12, P(12, 'D', ['D'], 110, 'BOS')], [13, P(13, 'D', ['D'], 100, 'TOR')]]);
  const season = new Map([[10, { gp: 4, fpts: 0, gp14: 4, fpts14: 0 }], [11, { gp: 5, fpts: 22.7, gp14: 5, fpts14: 22.7 }]]);
  const caps = { C: 0, LW: 0, RW: 0, D: 1, Util: 1, G: 0, IR: 0, BN: 5 };
  const r = [{ player_id: 10, slot: 'BN' }, { player_id: 11, slot: 'Util' }, { player_id: 12, slot: 'D', pin: 'start' }, { player_id: 13, slot: 'BN' }];
  for (const basis of ['form', 'season', 'proj', 'ros']) {
    const x = optimize(r, ps, 'day', basis, ctx({ season, caps }));
    assert(x.slots.get(10) === 'Util' && x.slots.get(11) === 'BN', `${basis}: a cold player with a game starts over a hot one without`);
    assert(x.slots.get(13) === 'D' && x.slots.get(12) === 'BN', `${basis}: a pin to start counts only on a night he plays`);
  }
  // the pin still wins when he plays
  const x = optimize(r.map((y) => (y.player_id === 12 ? { ...y, pin: 'start' } : y)), new Map([...ps, [12, P(12, 'D', ['D'], 110, 'MTL')]]), 'day', 'proj', ctx({ season, caps }));
  assert(x.slots.get(12) === 'D', 'a pinned player who plays keeps his start');
}
assert(weekEndOf('2026-10-14') === '2026-10-18' && weekEndOf('2026-10-18') === '2026-10-18', 'week ends Sunday');
// the night's guard (December 2026): only the swaps that take out a starter who won't play tonight
{
  const caps = { C: 1, LW: 1, RW: 0, D: 1, Util: 1, G: 1, IR: 1, BN: 6 };
  const ps = new Map([
    [20, P(20, 'D', ['D'], 160, 'EDM', 'Injured Reserve')],   // started from IR on a plan day
    [21, P(21, 'D', ['D'], 90, 'TOR')], [22, P(22, 'D', ['D'], 120, 'CGY')], [23, P(23, 'D', ['D'], 200, 'BOS')],
    [24, P(24, 'C', ['C'], 150, 'TOR')], [25, P(25, 'LW', ['LW'], 140, 'MTL')],
    [26, { ...P(26, 'G', ['G'], 150, 'EDM'), gs: 'backup' }], [27, { ...P(27, 'G', ['G'], 100, 'TOR'), gs: 'confirmed' }],
    [28, P(28, 'C', ['C', 'LW'], 130, 'CGY')], [29, P(29, 'LW', ['LW'], 300, 'EDM', 'Day-To-Day')],
  ]);
  const r = [{ player_id: 20, slot: 'D' }, { player_id: 21, slot: 'BN' }, { player_id: 22, slot: 'BN' }, { player_id: 23, slot: 'BN' },
    { player_id: 24, slot: 'C' }, { player_id: 25, slot: 'LW' }, { player_id: 26, slot: 'G' }, { player_id: 27, slot: 'BN' },
    { player_id: 28, slot: 'Util' }, { player_id: 29, slot: 'BN' }];
  let g = guardSwaps(r, ps, 'proj', ctx({ caps }));
  const to = (id) => g.moves.find((m) => m.player_id === id)?.to;
  assert(to(20) === 'BN' && to(22) === 'D', 'guard: the IR defenceman sits, the best bench D who plays tonight takes his slot');
  assert(to(23) === undefined, 'guard: a bench player with no game tonight is never the swap');
  assert(to(26) === 'BN' && to(27) === 'G', 'guard: the named backup sits for the confirmed starter on the bench');
  assert(to(24) === undefined && to(25) === undefined && to(28) === undefined && to(29) === undefined, 'guard: every other choice of the GM stands (a day-to-day player is his call)');
  // nobody on the bench fits: the swap is reported for a bell, and nothing moves
  g = guardSwaps(r.filter((x) => ![21, 22].includes(x.player_id)), ps, 'proj', ctx({ caps }));
  assert(g.swaps.some((x) => x.out === 20 && x.in === null) && !g.moves.some((m) => m.player_id === 20), 'guard: no D on the bench who plays, the IR man is reported, not moved');
  // through Util: a scratched winger, a C/LW in Util who can slide over, a pure C on the bench
  const ps2 = new Map([...ps, [25, { ...P(25, 'LW', ['LW'], 140, 'MTL'), gs: 'scratched' }], [30, P(30, 'C', ['C'], 110, 'TOR')]]);
  g = guardSwaps([...r.filter((x) => x.player_id !== 29), { player_id: 30, slot: 'BN' }], ps2, 'proj', ctx({ caps }));
  const to2 = (id) => g.moves.find((m) => m.player_id === id)?.to;
  assert(to2(25) === 'BN' && to2(28) === 'LW' && to2(30) === 'Util', 'guard: through Util, the C/LW slides to LW and the bench centre takes Util');
  // a game under way locks the starter where he is
  g = guardSwaps(r, ps, 'proj', ctx({ caps, now: Date.parse('2026-10-15T02:00:00Z') }));
  assert(!g.moves.some((m) => m.player_id === 20), 'guard: once his game has started nothing moves him');
  // a pin to bench keeps a player off
  g = guardSwaps(r.map((x) => (x.player_id === 22 ? { ...x, pin: 'bench' } : x)), ps, 'proj', ctx({ caps }));
  assert(g.moves.find((m) => m.player_id === 21)?.to === 'D' && !g.moves.some((m) => m.player_id === 22), 'guard: a pin to bench is respected, the next D takes the slot');
}
// the crease call (December 2026): no goalie of yours starts tonight and a confirmed one is free
{
  const caps = { C: 1, LW: 1, RW: 0, D: 1, Util: 1, G: 1, IR: 1, BN: 6 };
  const ps = new Map([
    [40, { ...P(40, 'G', ['G'], 150, 'EDM'), gs: 'backup' }], [41, P(41, 'G', ['G'], 120, 'BOS')],   // BOS is off tonight
    [42, { ...P(42, 'G', ['G'], 90, 'TOR'), gs: 'confirmed' }], [43, { ...P(43, 'G', ['G'], 130, 'CGY'), gs: 'confirmed' }],
    [44, { ...P(44, 'G', ['G'], 200, 'MTL'), gs: 'confirmed' }], [45, { ...P(45, 'G', ['G'], 300, 'TOR'), gs: 'expected' }],
  ]);
  const r = [{ player_id: 40, slot: 'G' }, { player_id: 41, slot: 'BN' }];
  const taken = new Set([40, 41, 44]);
  assert(creaseCall(r, taken, ps, 'proj', ctx({ caps })) === 43, 'crease: both goalies sit, the best confirmed free agent is the call (never one another GM holds, never a maybe)');
  assert(creaseCall(r, taken, new Map([...ps, [40, P(40, 'G', ['G'], 150, 'EDM')]]), 'proj', ctx({ caps })) === null, 'crease: nothing while a goalie of his own might still start');
  assert(creaseCall(r, taken, new Map([...ps, [40, { ...P(40, 'G', ['G'], 150, 'EDM'), gs: 'confirmed' }]]), 'proj', ctx({ caps })) === null, 'crease: nothing when his own goalie starts');
  assert(creaseCall(r, new Set([40, 41, 42, 43, 44]), ps, 'proj', ctx({ caps })) === null, 'crease: nothing when no confirmed starter is free');
  assert(creaseCall(r, taken, ps, 'proj', ctx({ caps: { ...caps, G: 0 } })) === null, 'crease: nothing in a league with no goalie slot');
  assert(creaseCall([{ player_id: 41, slot: 'G' }], taken, ps, 'proj', ctx({ caps })) === null, 'crease: nothing on a night none of his goalies has a game (the schedule, not a dead start)');
  assert(creaseCall([{ player_id: 40, slot: 'G' }, { player_id: 42, slot: 'IR' }], new Set([40, 42, 44]), ps, 'proj', ctx({ caps })) === 43, 'crease: a goalie on IR is not one he can dress');
}
console.log('lineup optimizer tests passed');
