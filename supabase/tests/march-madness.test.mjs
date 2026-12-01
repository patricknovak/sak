// March Madness with a 76-team field (2027 on): twelve Opening Round games before the 64-team bracket, run through
// espnTournamentPayload as ESPN's scoreboard would show it on three days: Selection Sunday (the Opening Round still to
// play, its winners' first-round places held by a stand-in for both teams), after the Opening Round, and after the
// final. Test data only (supabase/tests/fixtures/mm76.mjs). Run by `npm run test:nhl`.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { espnTournamentPayload, tourneyRound } from '../functions/_shared/soccer.ts';
import { H, REGIONS, SEED_PAIRS, opening, place, teams, placeholderSides, openingWinner, tournament, pagesOf, payload, fixtureFile } from './fixtures/mm76.mjs';

// ── the round from a headline: only the parts after the event's name count, each matched whole ──
for (const [h, r] of [
  [`${H} - West Region - Opening Round`, 0], [`${H} - Midwest Region - First Four`, 0], [`${H} - Opening Round`, 0],
  [`${H} - East Region - 1st Round`, 1], [`${H} - East Region - First Round`, 1],
  [`${H} - South Region - 2nd Round`, 2], [`${H} - South Region - Second Round`, 2],
  [`${H} - West Region - Sweet 16`, 3], [`${H} - West Region - Elite 8`, 4], [`${H} - West Region - Elite Eight`, 4],
  [`${H} - Final Four`, 5], [`${H} - Final Four - Detroit`, 5], [`${H} - National Semifinal`, 5],
  [`${H} - National Championship`, 6], [`${H} – East Region – 2nd Round`, 2],
  [H, -1], [`${H} - South Region - Consolation`, -1], ['', -1],
]) assert.equal(tourneyRound(h), r, h);
console.log('ok: a tournament headline names its round, and the event\'s own name never does');

const seriesKey = (round, region, pos) => `2027:R${round}:${round <= 4 ? region : 'N'}:${pos}`;

// ── Selection Sunday: 63 slots, no Opening Round game anywhere, the twelve places it decides held by a stand-in for
// both teams, so the whole first round is set and a bracket can open the same day ──
{
  const t = espnTournamentPayload('2027', pagesOf(tournament(0)), ['South', 'East', 'West', 'Midwest']);
  assert.equal(t.series.length, 63, 'every slot, from the start');
  assert.equal(new Set(t.series.map((s) => s.ext_id)).size, 63);
  assert.equal(t.fixtures.length, 20, 'only the first-round games between two known teams are fixtures yet');
  const openingTeams = new Set(opening.flatMap((g) => [g.a.id, g.b.id]));
  assert.ok(!t.fixtures.some((f) => openingTeams.has(f.home) || openingTeams.has(f.away)), 'no Opening Round team plays a fixture yet');
  assert.ok(!t.clubs.some((c) => openingTeams.has(c.ext_id) || Number(c.ext_id) >= 900000), 'no Opening Round team or ESPN placeholder is a club yet');
  assert.ok(!t.series.some((s) => s.round >= 2 && (s.high || s.low)), 'no later round has a team');
  const final = t.series.find((s) => s.round === 6);
  assert.equal(final.tbd, true, 'the final waits for its teams');
  assert.equal(final.starts_at, null, 'the final has no tip-off yet (an Opening Round game is never filed as the final)');
  const r1 = t.series.filter((s) => s.round === 1);
  assert.ok(r1.every((s) => s.high && s.low && !s.tbd), 'the whole first round is set on Selection Sunday');
  const standins = t.clubs.filter((c) => c.ext_id.startsWith('standin:'));
  assert.equal(standins.length, 12, 'one stand-in for each place the Opening Round decides');
  for (const g of opening) {
    const pos = SEED_PAIRS.findIndex((p) => p.includes(g.seed));
    const s = t.series.find((x) => x.ext_id === seriesKey(1, g.region, pos));
    const id = `standin:2027:${g.region}:${g.seed}`;
    assert.ok([s.high, s.low].includes(id), `${g.region} ${g.seed}: the stand-in holds the place`);
    assert.equal(t.clubs.find((c) => c.ext_id === id).name, `${g.a.abbr} or ${g.b.abbr}`, 'named for both teams');
    // the better seed on top: a 16 under the 1, an 11 under the 6, a 12 under the 5
    assert.equal(s.low, id, `${g.region} ${g.seed}: the stand-in is the lower seed`);
  }
  // the 1 seed of each region plays the 16 seeds' Opening Round winner in its first slot
  for (const region of REGIONS) {
    const s = t.series.find((x) => x.ext_id === seriesKey(1, region, 0));
    assert.equal(s.high, place.get(`${region}:1`).id);
    assert.equal(s.short, `${region} 1v16`);
  }
  // the first round's earliest tip-off is what the bracket locks on; no Opening Round date reaches any slot
  const starts = t.series.filter((s) => s.starts_at).map((s) => s.starts_at).sort();
  assert.ok(starts[0] >= '2027-03-18', `the earliest slot tips off on 18 March, not ${starts[0]}`);
}
console.log('ok: Selection Sunday with a 76-team field: 63 slots, the Opening Round left out, its places held by stand-ins');

// ── after the Opening Round: all 64 set ──
{
  const t = espnTournamentPayload('2027', pagesOf(tournament(1)), ['South', 'East', 'West', 'Midwest']);
  const r1 = t.series.filter((s) => s.round === 1);
  assert.equal(r1.filter((s) => !s.tbd && s.high && s.low).length, 32, 'every first-round game has both teams');
  assert.equal(t.fixtures.length, 32, 'the 32 first-round games, and no Opening Round game');
  for (const g of opening) {
    const pos = SEED_PAIRS.findIndex((p) => p.includes(g.seed));
    const s = t.series.find((x) => x.ext_id === seriesKey(1, g.region, pos));
    assert.equal(s.low, openingWinner(g).id, `${g.region} ${g.seed}: the Opening Round winner takes the place`);
  }
  assert.equal(t.series.find((s) => s.round === 6).tbd, true);
  assert.ok(!t.clubs.some((c) => c.ext_id.startsWith('standin:')), 'no stand-in once the Opening Round is played');
}
// the Opening Round final but the first round's listing not yet updated: the winner takes the place straight away
{
  const ev0 = tournament(1).map((e) => {
    // ESPN still shows the placeholder in the first-round game
    const h = e.competitions[0].notes[0].headline;
    if (!/1st Round/.test(h)) return e;
    const c = e.competitions[0].competitors;
    const g = opening.find((o) => c.some((x) => x.team.id === o.a.id));
    if (!g) return e;
    return { ...e, competitions: [{ ...e.competitions[0], competitors: c.map((x) => (x.team.id === g.a.id ? placeholderSides[0](x.homeAway) : x)) }] };
  });
  const t = espnTournamentPayload('2027', pagesOf(ev0), ['South', 'East', 'West', 'Midwest']);
  for (const g of opening) {
    const pos = SEED_PAIRS.findIndex((p) => p.includes(g.seed));
    const s = t.series.find((x) => x.ext_id === seriesKey(1, g.region, pos));
    assert.equal(s.low, g.a.id, `${g.region} ${g.seed}: the Opening Round winner, from its own game`);
  }
  assert.ok(t.clubs.some((c) => c.ext_id === opening[0].a.id), 'and the winner is a club');
  assert.ok(!t.clubs.some((c) => c.ext_id.startsWith('standin:')));
}
console.log('ok: after the Opening Round every first-round place is filled by its winner');

// ── the whole tournament, regions in Final Four order from the competition, then worked out from the games ──
for (const order of [['South', 'East', 'West', 'Midwest'], null]) {
  const t = espnTournamentPayload('2027', pagesOf(tournament(2)), order);
  // as the competition names them; without that, as the Final Four games pair them (either side of a pair first)
  if (order) assert.deepEqual(t.regions, order, 'the regions in the competition\'s order');
  const pairs = (r) => [r.slice(0, 2), r.slice(2)].map((p) => [...p].sort().join('+')).sort();
  assert.deepEqual(pairs(t.regions), ['East+South', 'Midwest+West'], 'the Final Four pairs the regions');
  assert.equal(t.series.length, 63);
  assert.equal(t.fixtures.length, 63, 'one game per slot, no Opening Round game');
  assert.equal(new Set(t.fixtures.map((f) => f.series)).size, 63, 'no slot holds two games');
  assert.ok(t.series.every((s) => !s.tbd && s.high && s.low), 'every slot has both teams');
  // each later slot holds the two teams that won the slots below it
  const won = new Map();
  for (const f of t.fixtures) won.set(f.series, f.home_score > f.away_score ? f.home : f.away);
  for (const s of t.series.filter((s) => s.round >= 2)) {
    const below = s.round <= 4
      ? [seriesKey(s.round - 1, s.ext_id.split(':')[2], 2 * Number(s.ext_id.split(':')[3])), seriesKey(s.round - 1, s.ext_id.split(':')[2], 2 * Number(s.ext_id.split(':')[3]) + 1)]
      : s.round === 5
        ? [seriesKey(4, t.regions[2 * Number(s.ext_id.split(':')[3])], 0), seriesKey(4, t.regions[2 * Number(s.ext_id.split(':')[3]) + 1], 0)]
        : [seriesKey(5, null, 0), seriesKey(5, null, 1)];
    assert.deepEqual(new Set([s.high, s.low]), new Set(below.map((k) => won.get(k))), `${s.ext_id} holds the winners below it`);
  }
  const final = t.series.find((s) => s.round === 6);
  assert.equal(won.get(final.ext_id), tournament.champion.id, 'the champion wins the final');
  assert.ok(final.starts_at.startsWith('2027-04-05'), 'the final tips off on its own date');
  // the bracket's order: each round's slots numbered 1..n, top to bottom
  for (let round = 1; round <= 6; round++) {
    const sorts = t.series.filter((s) => s.round === round).map((s) => s.sort).sort((a, b) => a - b);
    assert.deepEqual(sorts, Array.from({ length: sorts.length }, (_, i) => i + 1), `round ${round} numbered top to bottom`);
  }
  // the upset: a 12 seed out of the East's 5v12 slot
  const up = t.series.find((s) => s.ext_id === seriesKey(1, 'East', 2));
  assert.equal(won.get(up.ext_id), up.low, 'the 12 seed won the East 5v12');
}
console.log('ok: a whole 76-team tournament files 63 games in 63 slots, the champion in the final');

// ── the edge function fetches the days the Opening Round is played ──
const sync = fs.readFileSync(new URL('../functions/soccer-sync/index.ts', import.meta.url), 'utf8');
const from = /const from = Date\.UTC\(y, (\d+), (\d+)\)/.exec(sync.slice(sync.indexOf('async function espnTournament')));
assert.ok(from && Date.UTC(2027, Number(from[1]), Number(from[2])) <= Date.UTC(2027, 2, 16), 'the fetch window opens by the Opening Round');
console.log('ok: the tournament fetch covers the Opening Round days');

// ── flow.sql ingests these payloads; they stay what the generator makes ──
for (const stage of [0, 1, 2]) {
  assert.deepEqual(JSON.parse(fs.readFileSync(fixtureFile(stage), 'utf8')), JSON.parse(JSON.stringify(payload(stage))),
    `supabase/tests/fixtures/mm76-${stage}.json is out of date: node --experimental-strip-types --no-warnings supabase/tests/fixtures/mm76.mjs --write`);
}
console.log('ok: the 76-team payloads flow.sql ingests match the generator');
