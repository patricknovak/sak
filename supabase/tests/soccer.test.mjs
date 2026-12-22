// Soccer (migration 148): the sport row is consistent with itself, and API-Football's answers become the neutral rows
// soccer_ingest() writes. The sample items follow API-Football v3's documented shape.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { afClub, afFixture, espnFixture, espnOdds, espnPlayoffPayload, espnTournamentPayload, gameweekOf, nflSeeds } from '../functions/_shared/soccer.ts';

const sql = fs.readFileSync(new URL('../migrations/20261005000148_soccer.sql', import.meta.url), 'utf8');
const row = JSON.parse(sql.match(/\$sport\$([\s\S]*?)\$sport\$/)[1]);
const pos = new Set(row.positions.map((p) => p.key)), groups = new Set(row.groups.map((g) => g.key));
for (const p of row.positions) assert.ok(groups.has(p.group), `position ${p.key} in unknown group`);
for (const s of row.slots) for (const a of s.accepts) assert.ok(pos.has(a), `slot ${s.key} accepts unknown ${a}`);
for (const s of row.stats) assert.ok(groups.has(s.group), `stat ${s.key} in unknown group ${s.group}`);
assert.deepEqual(Object.keys(row.states).sort(), ['cancelled', 'final', 'live', 'postponed', 'scheduled']);
const all = Object.values(row.states).flat();
assert.equal(new Set(all).size, all.length, 'a status is in two states');
// every status API-Football documents has a state
for (const s of ['TBD', 'NS', '1H', 'HT', '2H', 'ET', 'BT', 'P', 'SUSP', 'INT', 'FT', 'AET', 'PEN', 'PST', 'CANC', 'ABD', 'AWD', 'WO', 'LIVE']) {
  assert.ok(all.includes(s), `status ${s} has no state`);
}
// the words every sport carries (the NHL's keys)
const nhl = fs.readFileSync(new URL('../migrations/20261005000135_sports.sql', import.meta.url), 'utf8');
const nhlWords = Object.keys(JSON.parse(nhl.match(/\$sport\$([\s\S]*?)\$sport\$/)[1]).words);
for (const w of [...nhlWords, 'game', 'rec', 'room', 'voice']) assert.ok(row.words[w], `soccer has no word for ${w}`);
console.log('ok: the soccer sport row is consistent');

assert.equal(gameweekOf('Regular Season - 8'), 8);
assert.equal(gameweekOf('Regular Season - 38'), 38);
assert.equal(gameweekOf('Round of 16'), null);
assert.equal(gameweekOf(null), null);

const sample = (short, goals, fulltime, extra = {}) => ({
  fixture: { id: 1208021, date: '2026-10-17T14:00:00+00:00', timestamp: 1792245600, venue: { name: 'Emirates Stadium', city: 'London' },
    status: { long: 'x', short, elapsed: short === 'NS' ? null : 90 } },
  league: { id: 39, season: 2026, round: 'Regular Season - 8' },
  teams: { home: { id: 42, name: 'Arsenal', logo: 'a.png' }, away: { id: 49, name: 'Chelsea', logo: 'c.png' } },
  goals, score: { halftime: { home: 1, away: 0 }, fulltime, extratime: { home: null, away: null }, penalty: { home: null, away: null }, ...extra },
});
const ns = afFixture(sample('NS', { home: null, away: null }, { home: null, away: null }));
assert.equal(ns.ext_id, '1208021'); assert.equal(ns.gameweek, 8); assert.equal(ns.kickoff, '2026-10-17T14:00:00.000Z');
assert.equal(ns.home, '42'); assert.equal(ns.away_club.name, 'Chelsea'); assert.equal(ns.home_score, null); assert.equal(ns.home_ft, null);
assert.equal(ns.venue, 'Emirates Stadium, London');
const live = afFixture(sample('2H', { home: 1, away: 1 }, { home: null, away: null }));
assert.equal(live.status, '2H'); assert.equal(live.home_score, 1); assert.equal(live.home_ft, null, 'no ninety-minute score while the match is on');
const ft = afFixture(sample('FT', { home: 2, away: 1 }, { home: 2, away: 1 }));
assert.deepEqual([ft.home_score, ft.away_score, ft.home_ft, ft.away_ft], [2, 1, 2, 1]);
// a cup tie: level after ninety, won in extra time; the result question reads the ninety-minute draw
const aet = afFixture(sample('AET', { home: 2, away: 1 }, { home: 1, away: 1 }, { extratime: { home: 1, away: 0 } }));
assert.deepEqual([aet.home_score, aet.home_ft, aet.away_ft], [2, 1, 1]);
const pen = afFixture(sample('PEN', { home: 1, away: 1 }, { home: 1, away: 1 }, { penalty: { home: 4, away: 3 } }));
assert.deepEqual([pen.home_pens, pen.away_pens], [4, 3]);
assert.deepEqual(afClub({ team: { id: 42, name: 'Arsenal', code: 'ARS', logo: 'a.png' } }), { ext_id: '42', name: 'Arsenal', short: 'ARS', logo: 'a.png' });
console.log('ok: API-Football fixtures and clubs parse into neutral rows');

// the NFL's playoffs (migration 187): a game is a best-of-1 series, and its score by quarter rides along for squares
const side = (homeAway, id, abbr, score, q) => ({ homeAway, score: String(score), team: { id, abbreviation: abbr, displayName: abbr }, linescores: q.map((value) => ({ value })) });
const sb = espnPlayoffPayload([{ label: 'Super Bowl' }], [{ events: [{ id: '401', date: '2026-02-08T23:30Z', status: { type: { state: 'post', name: 'STATUS_FINAL', completed: true } },
  competitions: [{ notes: [{ headline: 'Super Bowl LX' }], competitors: [side('home', '21', 'PHI', 27, [7, 10, 0, 10]), side('away', '12', 'KC', 24, [3, 7, 7, 7])] }] }] }]);
assert.equal(sb.series.length, 1); assert.equal(sb.series[0].best_of, 1); assert.equal(sb.series[0].short, 'SB');
assert.deepEqual(sb.fixtures[0].periods, [{ n: 1, home: 7, away: 3 }, { n: 2, home: 10, away: 7 }, { n: 3, home: 0, away: 7 }, { n: 4, home: 10, away: 7 }]);
assert.equal(sb.fixtures[0].state, 'final');
console.log('ok: the NFL playoffs carry their quarters');

// a whole NFL postseason (1 December 2026): 14 teams, 13 games in four rounds. Every slot ESPN lists is filed once the
// field is set, empty until its teams are named, so the divisional bracket has its rounds down to the Super Bowl
const TBD = (homeAway) => ({ homeAway, team: { id: '-1', abbreviation: 'TBD', displayName: 'TBD' } });
const nflTeam = (homeAway, id, score, q) => ({ homeAway, ...(score == null ? {} : { score: String(score) }), team: { id: String(id), abbreviation: `T${id}`, displayName: `Team ${id}` },
  ...(q ? { linescores: q.map((value) => ({ value })) } : {}) });
const pre = { type: { state: 'pre', name: 'STATUS_SCHEDULED', completed: false } };
const fin = { type: { state: 'post', name: 'STATUS_FINAL', completed: true } };
const nflEv = (id, date, headline, home, away, status = pre, timeValid = true) => ({ id: String(id), date, status,
  competitions: [{ timeValid, notes: headline ? [{ headline }] : [], competitors: [home, away] }] });
const ROUNDS = [{ label: 'Wild Card' }, { label: 'Divisional Round' }, { label: 'Conference Championship' }, { label: 'Super Bowl' }];
// ESPN lists the NFC's games first on some days; the payload puts each round's AFC games first all the same
const wcPage = { events: [
  nflEv(11, '2027-01-16T21:30Z', 'NFC Wild Card Playoffs', nflTeam('home', 22), nflTeam('away', 27)),
  nflEv(12, '2027-01-17T01:15Z', 'AFC Wild Card Playoffs', nflTeam('home', 2), nflTeam('away', 7)),
  nflEv(13, '2027-01-17T18:00Z', 'AFC Wild Card Playoffs', nflTeam('home', 3), nflTeam('away', 6)),
  nflEv(14, '2027-01-17T21:30Z', 'NFC Wild Card Playoffs', nflTeam('home', 23), nflTeam('away', 26)),
  nflEv(15, '2027-01-18T01:15Z', 'NFC Wild Card Playoffs', nflTeam('home', 24), nflTeam('away', 25)),
  nflEv(16, '2027-01-19T01:15Z', 'AFC Wild Card Playoffs', nflTeam('home', 4), nflTeam('away', 5))] };
const divPage = (named) => ({ events: [
  nflEv(21, '2027-01-23T21:30Z', 'AFC Divisional Playoffs', named ? nflTeam('home', 1) : TBD('home'), TBD('away'), pre, false),
  nflEv(22, '2027-01-24T01:15Z', 'AFC Divisional Playoffs', TBD('home'), TBD('away'), pre, false),
  nflEv(23, '2027-01-24T18:00Z', 'NFC Divisional Playoffs', named ? nflTeam('home', 21) : TBD('home'), TBD('away'), pre, false),
  nflEv(24, '2027-01-24T21:30Z', 'NFC Divisional Playoffs', TBD('home'), TBD('away'), pre, false)] });
const ccPage = { events: [
  // the NFC's game first in the day, the AFC's later: the order in the bracket still puts the AFC first
  nflEv(31, '2027-01-31T20:00Z', 'NFC Championship', TBD('home'), TBD('away'), pre, false),
  nflEv(32, '2027-01-31T23:30Z', 'AFC Championship', TBD('home'), TBD('away'), pre, false)] };
// the Super Bowl's slot names its sides as the conferences; the Pro Bowl, if ESPN files it on the same page, is no slot
const sbSlot = (home, away, status = pre) => nflEv(41, '2027-02-14T23:30Z', 'Super Bowl LXI', home, away, status, status === pre ? false : true);
const proBowl = { ...nflEv(40, '2027-02-07T20:00Z', 'Pro Bowl Games', { homeAway: 'home', team: { id: '31', abbreviation: 'AFC' } }, { homeAway: 'away', team: { id: '32', abbreviation: 'NFC' } }), name: 'AFC vs NFC Pro Bowl' };
const sbPlaceholder = { events: [sbSlot({ homeAway: 'home', team: { id: '-2', abbreviation: 'AFC', displayName: 'AFC Champion' } }, { homeAway: 'away', team: { id: '-3', abbreviation: 'NFC', displayName: 'NFC Champion' } }), proBowl] };

// before the field is set nothing is filed: every slot is still empty
const before = espnPlayoffPayload(ROUNDS, [{ events: wcPage.events.map((e) => nflEv(e.id, e.date, e.competitions[0].notes[0].headline, TBD('home'), TBD('away'))) }, divPage(false), ccPage, sbPlaceholder]);
assert.deepEqual([before.series.length, before.fixtures.length, before.clubs.length], [0, 0, 0], 'no field, no series');

// the field set: the six wild card games with their teams, the seven later slots empty
const set = espnPlayoffPayload(ROUNDS, [wcPage, divPage(false), ccPage, sbPlaceholder]);
assert.equal(set.series.length, 13, 'all 13 games are series');
assert.deepEqual([1, 2, 3, 4].map((r) => set.series.filter((x) => x.round === r).length), [6, 4, 2, 1], 'the rounds halve from the divisional to the Super Bowl');
assert.ok(set.series.every((x) => x.best_of === 1 && x.ext_id.startsWith('P')), 'single games, keyed apart from the season copy');
assert.equal(set.fixtures.length, 6, 'only a game with both teams named is a game');
assert.equal(set.clubs.length, 12, 'the twelve teams playing on wild card weekend');
assert.ok(!set.clubs.some((c) => ['TBD', 'AFC', 'NFC'].includes(c.short)), 'a placeholder side is never a club');
// each round in bracket order: the AFC's games first (by kickoff), then the NFC's, numbered from 1
const order = (r) => set.series.filter((x) => x.round === r).sort((a, b) => a.sort - b.sort).map((x) => x.short);
assert.deepEqual(order(1), ['AFC WC', 'AFC WC', 'AFC WC', 'NFC WC', 'NFC WC', 'NFC WC']);
assert.deepEqual(set.series.filter((x) => x.round === 1).sort((a, b) => a.sort - b.sort).map((x) => x.ext_id), ['P12', 'P13', 'P16', 'P11', 'P14', 'P15']);
assert.deepEqual(order(2), ['AFC DIV', 'AFC DIV', 'NFC DIV', 'NFC DIV']);
assert.deepEqual(order(3), ['AFC CC', 'NFC CC'], 'the AFC Championship is first even when the NFC plays first');
assert.deepEqual(order(4), ['SB'], 'the Super Bowl slot, and no Pro Bowl');
// the tree the bracket reads (_bracket_tree): within a round by sort, a pair's winner goes to position pos/2 of the next
const tree = (r) => set.series.filter((x) => x.round === r).sort((a, b) => a.sort - b.sort);
for (const r of [2]) tree(r).forEach((x, pos) => {
  const next = tree(r + 1)[Math.floor(pos / 2)];
  assert.equal(x.short.slice(0, 3) === 'AFC' ? 'AFC' : 'NFC', next.short.slice(0, 3) === 'AFC' ? 'AFC' : 'NFC', `${x.short} feeds its own conference`);
});
assert.ok(set.series.filter((x) => x.round > 1).every((x) => x.high === null && x.low === null && x.tbd === true), 'later slots: no clubs yet, time to be set');
assert.ok(set.series.filter((x) => x.round === 1).every((x) => x.tbd === false && x.high && x.low), 'wild card games are set');
assert.equal(set.series.find((x) => x.ext_id === 'P-SB').starts_at, '2027-02-14T23:30:00.000Z', 'an empty slot keeps its date, so the lock and the start page read it');
assert.ok(set.fixtures.every((f) => f.state === 'scheduled' && f.home_score === null && f.periods.length === 0));

// the top seeds named after their bye: the slot keeps the side it knows
const half = espnPlayoffPayload(ROUNDS, [wcPage, divPage(true), ccPage, sbPlaceholder]);
assert.deepEqual(half.series.filter((x) => x.round === 2).map((x) => [x.high, x.low]), [['1', null], [null, null], ['21', null], [null, null]]);
assert.equal(half.fixtures.length, 6, 'no game until both sides are named');

// the Super Bowl to overtime: five periods, the final the score after overtime
const sb2 = espnPlayoffPayload(ROUNDS, [wcPage, divPage(false), ccPage, { events: [sbSlot(nflTeam('home', 2, 30, [7, 3, 7, 7, 6]), nflTeam('away', 22, 24, [0, 10, 7, 7, 0]), fin), proBowl] }]);
const sbx = sb2.fixtures.find((f) => f.ext_id === 'P-SB');
assert.equal(sb2.series.filter((x) => x.round === 4).length, 1);
assert.deepEqual([sbx.state, sbx.home_score, sbx.away_score, sbx.periods.length], ['final', 30, 24, 5]);
assert.deepEqual(sbx.periods.map((p) => [p.home, p.away]), [[7, 0], [3, 10], [7, 7], [7, 7], [6, 0]]);
assert.equal(sb2.series.find((x) => x.ext_id === 'P-SB').high, '2', "the home side is the series high, the grid's top");
console.log('ok: a whole NFL postseason files all 13 slots in bracket order, the empty ones too');

// March Madness (migration 201): 63 slots from the start, each game in the slot its seeds lead to, the regions in Final
// Four order as the competition names them, the First Four left out
const team = (homeAway, id, abbr, seed, score) => ({ homeAway, score: String(score), curatedRank: { current: seed }, team: { id, abbreviation: abbr, displayName: abbr } });
const mm = (id, date, headline, a, b) => ({ id, date, status: { type: { state: 'post', name: 'STATUS_FINAL', completed: true } },
  competitions: [{ notes: [{ headline: `NCAA Men's Basketball Championship - ${headline}` }], competitors: [a, b] }] });
const t = espnTournamentPayload('2027', [{ events: [
  mm('1', '2027-03-16T23:00Z', 'West Region - First Four', team('home', '90', 'FF1', 11, 70), team('away', '91', 'FF2', 11, 60)),
  mm('2', '2027-03-18T16:00Z', 'East Region - 1st Round', team('home', '10', 'EA5', 5, 77), team('away', '11', 'EA12', 12, 70)),
  mm('3', '2027-03-18T19:00Z', 'South Region - 1st Round', team('home', '20', 'SO1', 1, 90), team('away', '21', 'SO16', 16, 50)),
  mm('4', '2027-03-20T19:00Z', 'South Region - 2nd Round', team('home', '20', 'SO1', 1, 80), team('away', '22', 'SO8', 8, 71)),
] }], ['South', 'East', 'West', 'Midwest']);
assert.equal(t.series.length, 63, 'every slot, from the start');
assert.deepEqual(t.regions, ['South', 'East', 'West', 'Midwest']);
const slot = (k) => t.series.find((x) => x.ext_id === k);
assert.equal(slot('2027:R1:East:2').high, '10', 'a 5 v 12 is the third game of its region');
assert.equal(slot('2027:R1:East:2').low, '11');
assert.equal(slot('2027:R1:East:2').sort, 8 + 3, 'East second in Final Four order: after South\'s eight');
assert.equal(slot('2027:R2:South:0').high, '20', 'the 1 v 8 winner meets in the region\'s first second-round slot');
assert.equal(slot('2027:R5:N:0').tbd, true, 'the Final Four waits for its teams');
assert.equal(t.fixtures.length, 3, 'the First Four is left out');
assert.ok(!t.fixtures.some((f) => f.home === '90'));
console.log('ok: March Madness slots by seed and region');

// a weekly game's score by quarter rides along once it has started (migration 216: prop sheets on an NFL week)
const wk = (state, lines) => ({ id: '9', date: '2026-10-11T17:00:00Z', status: { type: { state, name: state === 'post' ? 'STATUS_FINAL' : state === 'in' ? 'STATUS_IN_PROGRESS' : 'STATUS_SCHEDULED' } },
  competitions: [{ competitors: [
    { homeAway: 'home', score: '20', team: { id: '1', displayName: 'Home', abbreviation: 'HOM' }, linescores: lines.map((x) => ({ value: x[0] })) },
    { homeAway: 'away', score: '17', team: { id: '2', displayName: 'Away', abbreviation: 'AWY' }, linescores: lines.map((x) => ({ value: x[1] })) }] }] });
assert.deepEqual(espnFixture(wk('post', [[7, 3], [6, 7], [0, 7], [7, 0]]), null, { week: 6, label: 'Week 6', clock: false }).periods,
  [{ n: 1, home: 7, away: 3 }, { n: 2, home: 6, away: 7 }, { n: 3, home: 0, away: 7 }, { n: 4, home: 7, away: 0 }]);
assert.deepEqual(espnFixture(wk('pre', []), null, { week: 6, label: 'Week 6', clock: false }).periods, []);
console.log('ok: a weekly game carries its quarters');

// an even-money price ('EVEN') is +100, and the spread rides along with it
const even = espnOdds({ odds: [{ moneyline: { home: { close: { odds: 'EVEN' } }, away: { close: { odds: '-120' } } },
  pointSpread: { home: { close: { line: '+1.5' } } }, overUnder: 221.5 }] });
assert.ok(even && even.line === 1.5 && even.total === 221.5, 'an EVEN moneyline keeps the line');
assert.ok(even.home < even.away && Math.abs(even.home + even.away - 1) < 0.002, 'EVEN reads as +100');

// the NFL's seeds from ESPN's standings (migration 375): seven a conference or none
const conf = (abbr, name, base, n) => ({ abbreviation: abbr, name, standings: { entries: Array.from({ length: 16 }, (_, i) => ({
  team: { id: String(base + i), displayName: `${abbr} ${i + 1}`, abbreviation: `${abbr[0]}${i + 1}` },
  stats: [{ name: 'wins', value: 10 }, { name: 'playoffSeed', value: i < n ? i + 1 : i + 1 > 7 ? i + 1 : 0 }] })) } });
const full = nflSeeds({ children: [conf('AFC', 'American Football Conference', 100, 7), conf('NFC', 'National Football Conference', 200, 7)] });
assert.equal(full.seeds.length, 14, 'fourteen seeds');
assert.deepEqual(full.seeds.find((x) => x.club === '201'), { club: '201', conf: 'NFC', seed: 2 });
assert.equal(full.clubs.length, 14, 'the seeded teams go in as clubs (the 1 seeds play no wild card game)');
assert.equal(full.clubs[0].name, 'AFC 1');
assert.deepEqual(nflSeeds({ children: [conf('AFC', 'American Football Conference', 100, 7), conf('NFC', 'National Football Conference', 200, 6)] }),
  { clubs: [], seeds: [] }, 'a conference short of a seed sends none');
assert.deepEqual(nflSeeds(null), { clubs: [], seeds: [] }, 'a failed read sends none');
console.log('ok: the NFL seeds come from the standings, a whole field or nothing');
