// A 76-team March Madness (2027 on) as ESPN's scoreboard would show it, test data only: four regions of sixteen seeds,
// three seed lines a region decided in a twelve-game Opening Round. `tournament(stage)` gives the events on Selection
// Sunday (0), after the Opening Round (1) and after the final (2); `pagesOf` files them by day as soccer-sync fetches
// them. Used by march-madness.test.mjs, and by flow.sql through the payloads this writes:
//   node --experimental-strip-types --no-warnings supabase/tests/fixtures/mm76.mjs --write
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { espnTournamentPayload } from '../../functions/_shared/soccer.ts';

export const H = "NCAA Men's Basketball Championship";
// ── the field: four regions of sixteen seeds; three seed lines in each region are decided in the Opening Round ──
export const REGIONS = ['South', 'East', 'West', 'Midwest'];
export const OPENING_SEEDS = [16, 12, 11]; // 3 a region, 12 games, 24 teams for 12 places: 76 in all
export const SEED_PAIRS = [[1, 16], [8, 9], [5, 12], [4, 13], [6, 11], [3, 14], [7, 10], [2, 15]];
let nextId = 1000;
export const teams = new Map(); // id -> { id, region, seed, abbr }
export const place = new Map(); // `${region}:${seed}` -> the team that holds the place in the 64
export const opening = []; // { region, seed, a, b }
for (const region of REGIONS) for (let seed = 1; seed <= 16; seed++) {
  const mk = (tag) => { const t = { id: String(nextId++), region, seed, abbr: `${region.slice(0, 2).toUpperCase()}${seed}${tag}` }; teams.set(t.id, t); return t; };
  if (OPENING_SEEDS.includes(seed)) opening.push({ region, seed, a: mk('a'), b: mk('b') });
  else place.set(`${region}:${seed}`, mk(''));
}
assert.equal(teams.size, 76, 'a 76-team field');
assert.equal(opening.length, 12, 'twelve Opening Round games');

// ── ESPN's events ──
let eventId = 1;
const side = (homeAway, t, score) => ({ homeAway, score: score == null ? '0' : String(score), curatedRank: { current: t.seed },
  team: { id: t.id, abbreviation: t.abbr, displayName: t.abbr } });
// the side still to be decided: the shapes ESPN has used (a TBD team, the two possible teams joined by a slash)
export const placeholderSides = [
  (homeAway) => ({ homeAway, score: '0', team: { id: '-2', abbreviation: 'TBD', displayName: 'TBD' } }),
  (homeAway, g) => ({ homeAway, score: '0', curatedRank: { current: g.seed }, team: { id: String(900000 + g.seed * 10 + REGIONS.indexOf(g.region)),
    abbreviation: `${g.a.abbr}/${g.b.abbr}`, displayName: `${g.a.abbr}/${g.b.abbr}` } }),
  (homeAway) => ({ homeAway, score: '0', team: { abbreviation: 'TBD', displayName: 'TBD' } }),
];
const ev = (id, date, headline, a, b, done, sa, sb) => ({ id: String(id), date,
  status: { type: { state: done ? 'post' : 'pre', name: done ? 'STATUS_FINAL' : 'STATUS_SCHEDULED', completed: !!done } },
  competitions: [{ notes: [{ headline: `${H} - ${headline}` }], competitors: [a(sa), b(sb)] }] });

// the favourite wins, except one first-round upset (a 12 over a 5) and one in the Elite Eight, so a slot's winner is
// never just its better seed
const upsets = new Set(['R1:East:5v12', 'R4:West']);
const winnerOf = (key, x, y) => { const fav = x.seed <= y.seed ? x : y, dog = fav === x ? y : x; return upsets.has(key) ? dog : fav; };

// the Opening Round: the first-named team wins
const openingIds = opening.map(() => eventId++);
export const openingWinner = (g) => g.a;
// day by day: Opening Round 16-17 March, first round 18-19, then the later rounds
export function tournament(stage) {
  // stage 0: Selection Sunday; 1: the Opening Round played; 2: the whole tournament played
  const events = [];
  opening.forEach((g, i) => events.push(ev(openingIds[i], `2027-03-${16 + (i % 2)}T23:00Z`, `${g.region} Region - Opening Round`,
    (s) => side('home', g.a, s), (s) => side('away', g.b, s), stage >= 1, 70, 61)));
  // the 64 as they stand at this stage
  const holder = (region, seed, nth) => {
    const t = place.get(`${region}:${seed}`);
    if (t) return t;
    const g = opening.find((o) => o.region === region && o.seed === seed);
    return stage >= 1 ? openingWinner(g) : { placeholder: true, g, nth };
  };
  let n = 0;
  const r1 = new Map(); // `${region}:${pos}` -> winner
  for (const region of REGIONS) SEED_PAIRS.forEach(([s1, s2], pos) => {
    const x = holder(region, s1, n), y = holder(region, s2, n);
    const mkSide = (t, ha) => (t.placeholder ? (sc) => placeholderSides[(t.nth + (ha === 'home' ? 0 : 1)) % placeholderSides.length](ha, t.g, sc)
      : (sc) => side(ha, t, sc));
    const id = 5000 + n++;
    const done = stage >= 2;
    const w = done ? winnerOf(`R1:${region}:${s1}v${s2}`, x, y) : null;
    events.push(ev(id, `2027-03-${18 + (pos % 2)}T${16 + (pos % 4)}:00Z`, `${region} Region - 1st Round`, mkSide(x, 'home'), mkSide(y, 'away'),
      done, w === x ? 80 : 70, w === y ? 80 : 70));
    if (done) r1.set(`${region}:${pos}`, w);
  });
  if (stage < 2) return events;
  // rounds 2 to 4 inside each region: slot p meets the winners of p*2 and p*2+1
  const regionWinner = new Map();
  for (const region of REGIONS) {
    let prev = [0, 1, 2, 3, 4, 5, 6, 7].map((p) => r1.get(`${region}:${p}`));
    for (let round = 2; round <= 4; round++) {
      const next = [];
      for (let p = 0; p < prev.length / 2; p++) {
        const x = prev[2 * p], y = prev[2 * p + 1];
        const w = winnerOf(round === 4 ? `R4:${region}` : `R${round}:${region}:${p}`, x, y);
        const label = ['', '', '2nd Round', 'Sweet 16', 'Elite 8'][round];
        // home/away flipped on odd slots, so the payload can't lean on ESPN's order
        const [h, a] = p % 2 ? [y, x] : [x, y];
        events.push(ev(6000 + round * 100 + REGIONS.indexOf(region) * 10 + p, `2027-03-${18 + round * 2}T20:00Z`, `${region} Region - ${label}`,
          (s) => side('home', h, s), (s) => side('away', a, s), true, w === h ? 75 : 68, w === a ? 75 : 68));
        next.push(w);
      }
      prev = next;
    }
    regionWinner.set(region, prev[0]);
  }
  // the Final Four pairs South with East and West with Midwest
  const semis = [['South', 'East'], ['West', 'Midwest']].map(([ra, rb], i) => {
    const x = regionWinner.get(ra), y = regionWinner.get(rb), w = winnerOf(`R5:${i}`, x, y);
    events.push(ev(7000 + i, '2027-04-03T22:00Z', 'Final Four', (s) => side('home', y, s), (s) => side('away', x, s), true, w === y ? 71 : 66, w === x ? 71 : 66));
    return w;
  });
  const champ = winnerOf('R6', semis[0], semis[1]);
  events.push(ev(7100, '2027-04-05T01:00Z', 'National Championship', (s) => side('home', semis[0], s), (s) => side('away', semis[1], s),
    true, champ === semis[0] ? 77 : 70, champ === semis[1] ? 77 : 70));
  tournament.champion = champ; tournament.finalists = semis;
  return events;
}
// ESPN serves the tournament a day at a time; the same event can sit on two days' pages
export const pagesOf = (events) => { const byDay = new Map(); for (const e of events) { const d = e.date.slice(0, 10); byDay.set(d, [...(byDay.get(d) ?? []), e]); }
  const pages = [...byDay.values()].map((events) => ({ events })); if (events.length) pages.push({ events: [events[0]] }); return pages; };


// the payloads soccer-sync would send sport_ingest on the three days, the regions as the competition names them
export const payload = (stage) => {
  const p = espnTournamentPayload('2027', pagesOf(tournament(stage)), ['South', 'East', 'West', 'Midwest']);
  return { clubs: p.clubs, series: p.series, fixtures: p.fixtures };
};
export const fixtureFile = (stage) => new URL(`./mm76-${stage}.json`, import.meta.url);
if (process.argv.includes('--write')) for (const stage of [0, 1, 2]) fs.writeFileSync(fixtureFile(stage), JSON.stringify(payload(stage)) + '\n');
