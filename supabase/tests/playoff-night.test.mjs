// The night the NFL's playoff field is set, on ESPN's pages as they really look (22 December 2026, the playoff
// rehearsal). ESPN lists the postseason's thirteen slots all season; the wild card and divisional ones say only "Wild
// Card Playoffs" and "Divisional Playoffs", with no conference, until their teams are named, and a named game can come
// under a new id. The seven pages below are those slots, moved from the last Sunday of the season to the Super Bowl.
//
// What espnPlayoffPayload and nflSeeds make of each is kept in fixtures/playoff-night.json, which playoff_night.sql
// feeds to a real database, so the reader and the bracket's rules are tested on the same thing. After a change to
// either function on purpose:  node --experimental-strip-types supabase/tests/playoff-night.test.mjs --write
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { espnPlayoffPayload, nflConfs, nflSeeds } from '../functions/_shared/soccer.ts';

const FILE = new URL('./fixtures/playoff-night.json', import.meta.url);
const ROUNDS = [{ label: 'Wild Card' }, { label: 'Divisional Round' }, { label: 'Conference Championship' }, { label: 'Super Bowl' }];
// made-up teams: AFC 9101 to 9116, NFC 9201 to 9216, the last digits their place in the conference
const id = (conf, n) => String((conf === 'AFC' ? 9100 : 9200) + n);
const team = (tid) => { const conf = tid[1] === '1' ? 'AFC' : 'NFC', n = Number(tid.slice(2)); return { id: tid, abbreviation: `${conf[0]}N${n}`, displayName: `${conf} Night ${n}` }; };
const A = (n) => id('AFC', n), N = (n) => id('NFC', n);
const TBD = { home: { id: '-1', abbreviation: 'TBD', displayName: 'TBD' }, away: { id: '-2', abbreviation: 'TBD', displayName: 'TBD' } };
const STATUS = { pre: { state: 'pre', name: 'STATUS_SCHEDULED', completed: false }, post: { state: 'post', name: 'STATUS_FINAL', completed: true }, ppd: { state: 'post', name: 'STATUS_POSTPONED', completed: false } };
const game = (eid, date, headline, home, away, { st = 'pre', score } = {}) => ({ id: String(eid), date, status: { type: STATUS[st] },
  competitions: [{ timeValid: !!home, notes: [{ type: 'event', headline }],
    competitors: ['home', 'away'].map((s, i) => ({ homeAway: s, team: [home, away][i] ? team([home, away][i]) : TBD[s], ...(score ? { score: String(score[i]) } : {}) })) }] });
const blank = (eid, date, headline) => game(eid, date, headline, null, null);

const WILD = [[910, 'NFC', '2027-01-16T21:30Z', N(4), N(5)], [911, 'AFC', '2027-01-17T01:15Z', A(2), A(7)], [912, 'AFC', '2027-01-17T18:00Z', A(3), A(6)],
  [913, 'NFC', '2027-01-17T21:30Z', N(2), N(7)], [914, 'NFC', '2027-01-18T01:15Z', N(3), N(6)], [915, 'AFC', '2027-01-19T01:15Z', A(4), A(5)]];
const wild = (n = 6, o = {}) => ({ events: WILD.map(([eid, conf, date, h, a], i) => (i < n ? game(eid, date, `${conf} Wild Card Playoffs`, h, a, o[eid]) : blank(eid, `2027-01-${16 + (i % 3)}T05:00Z`, 'Wild Card Playoffs'))) });
const DIVS = [[916, '2027-01-23T05:00Z'], [917, '2027-01-23T05:00Z'], [918, '2027-01-24T05:00Z'], [919, '2027-01-24T05:00Z']].map(([e, d]) => blank(e, d, 'Divisional Playoffs'));
const CONFS = { events: [blank(920, '2027-01-31T05:00Z', 'NFC Championship'), blank(921, '2027-01-31T05:00Z', 'AFC Championship')] };
const SUPER = { events: [{ ...blank(990, '2027-02-14T23:30Z', 'Super Bowl LXI'), competitions: blank(990, '', 'Super Bowl LXI').competitions.map((c) => ({ ...c, timeValid: true })) }] };
// the standings: sixteen teams a conference in seed order, or with two of them the other way round
const standings = (swap = []) => ({ children: ['AFC', 'NFC'].map((conf) => ({ name: conf === 'AFC' ? 'American Football Conference' : 'National Football Conference', abbreviation: conf,
  standings: { entries: Array.from({ length: 16 }, (_, i) => { const t = id(conf, i + 1), at = swap.indexOf(t); return { team: team(t), stats: [{ name: 'playoffSeed', value: at < 0 ? i + 1 : Number(swap[1 - at].slice(2)) }] }; }) } })) });
const read = (pages, table = standings()) => {
  const field = nflSeeds(table);
  const tops = Object.fromEntries(field.seeds.filter((x) => x.seed === 1).map((x) => [x.conf, field.clubs.find((c) => c.ext_id === x.club)]));
  const payload = espnPlayoffPayload(ROUNDS, pages, { season: '2026', confs: nflConfs(table), tops });
  const seeded = payload.series.length ? field : { clubs: [], seeds: [] };
  const known = new Set(payload.clubs.map((x) => x.ext_id));
  payload.clubs.push(...seeded.clubs.filter((x) => !known.has(x.ext_id)));
  return { payload, seeds: seeded.seeds };
};
const DIV = { events: DIVS };
const over = Object.fromEntries([[910, [20, 24]], [911, [27, 20]], [912, [13, 23]], [913, [31, 17]], [914, [10, 20]], [915, [14, 21]]].map(([e, score]) => [e, { st: 'post', score }]));

const steps = {
  // Sunday, before the last game ends: nothing named, then five of the six
  sunday: read([wild(0), DIV, CONFS, SUPER]),
  partial: read([wild(5), DIV, CONFS, SUPER]),
  // all six, with last week's seeds still in the standings (the 2 and the 5 the other way round), then right
  stale: read([wild(), DIV, CONFS, SUPER], standings([A(2), A(5)])),
  night: read([wild(), DIV, CONFS, SUPER]),
  // the first game put off to Monday
  postponed: read([{ events: wild().events.map((e) => (e.id === '910' ? game(910, '2027-01-18T21:30Z', 'NFC Wild Card Playoffs', N(4), N(5)) : e)) }, DIV, CONFS, SUPER]),
  // wild card weekend over, and one divisional game named: the 2 against the 5, before the 1 seed's, under a new id
  first: read([wild(6, over), { events: [DIVS[0], game(99001, '2027-01-23T21:30Z', 'AFC Divisional Playoffs', A(2), A(5)), DIVS[2], DIVS[3]] }, CONFS, SUPER]),
  // all four, their conferences only in their teams
  divisional: read([wild(6, over), { events: [game(99001, '2027-01-23T21:30Z', 'AFC Divisional Playoffs', A(2), A(5)), game(916, '2027-01-24T01:15Z', 'Divisional Playoffs', N(1), N(6)),
    game(918, '2027-01-24T20:00Z', 'Divisional Playoffs', A(1), A(6)), game(919, '2027-01-24T23:30Z', 'Divisional Playoffs', N(2), N(5))] }, CONFS, SUPER]),
};
const brief = (s, round) => s.payload.series.filter((x) => x.round === round).map((x) => `${x.ext_id} ${x.short} ${x.high ?? '-'} ${x.low ?? '-'}`);

for (const k of ['sunday', 'partial']) assert.deepEqual([steps[k].payload.series, steps[k].payload.clubs, steps[k].seeds], [[], [], []], `${k}: nothing is filed before the whole field is named`);
assert.equal(steps.night.payload.series.length, 13);
assert.equal(steps.night.payload.clubs.length, 14, 'the 1 seeds come in with the field');
assert.deepEqual(brief(steps.night, 2), [`P2026-AFC-DIV-1 AFC DIV ${A(1)} -`, 'P2026-AFC-DIV-2 AFC DIV - -', `P2026-NFC-DIV-1 NFC DIV ${N(1)} -`, 'P2026-NFC-DIV-2 NFC DIV - -'],
  'ESPN\'s divisional slots say no conference; the bracket\'s do');
assert.deepEqual(brief(steps.night, 3).map((x) => x.split(' ')[0]), ['P2026-AFC-CC', 'P2026-NFC-CC']);
assert.deepEqual(brief(steps.night, 4), ['P2026-SB SB - -']);
assert.ok(steps.night.payload.series.filter((x) => x.round > 1).every((x) => x.starts_at), 'every later slot keeps a date');
// a game takes its own place, whichever is named first and whatever id it comes under
assert.deepEqual(brief(steps.first, 2), [`P2026-AFC-DIV-1 AFC DIV ${A(1)} -`, `P2026-AFC-DIV-2 AFC DIV ${A(2)} ${A(5)}`, `P2026-NFC-DIV-1 NFC DIV ${N(1)} -`, 'P2026-NFC-DIV-2 NFC DIV - -']);
assert.deepEqual(brief(steps.divisional, 2), [`P2026-AFC-DIV-1 AFC DIV ${A(1)} ${A(6)}`, `P2026-AFC-DIV-2 AFC DIV ${A(2)} ${A(5)}`, `P2026-NFC-DIV-1 NFC DIV ${N(1)} ${N(6)}`, `P2026-NFC-DIV-2 NFC DIV ${N(2)} ${N(5)}`]);
const ids = (s) => s.payload.series.map((x) => x.ext_id).sort();
for (const k of ['stale', 'postponed', 'first', 'divisional']) assert.deepEqual(ids(steps[k]), ids(steps.night), `${k}: the same thirteen series all postseason`);
// without the standings a game's conference still comes from the wild card games, and the round is still whole
const bare = espnPlayoffPayload(ROUNDS, [wild(6, over), { events: [game(918, '2027-01-24T20:00Z', 'Divisional Playoffs', A(1), A(6)), DIVS[1], DIVS[2], DIVS[3]] }, CONFS, SUPER], { season: '2026' });
assert.deepEqual(bare.series.filter((x) => x.round === 2).map((x) => [x.short, x.high]), [['AFC DIV', A(1)], ['AFC DIV', null], ['NFC DIV', null], ['NFC DIV', null]]);

const json = `${JSON.stringify(steps, null, 1)}\n`;
if (process.argv.includes('--write')) writeFileSync(FILE, json);
assert.equal(readFileSync(FILE, 'utf8'), json, 'fixtures/playoff-night.json is out of date: run this file with --write');
console.log('ok: the night the NFL field is set, from ESPN\'s own slots to a bracket\'s thirteen places');
