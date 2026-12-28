// The Sports centre's readers (supabase/functions/_shared/sportsDesk.ts) and its board rules (src/lib/sportsBoard.ts):
// small answers in ESPN's shapes, and what the page may say from them. docs/DEVELOPMENT.md §9.143.
import assert from 'node:assert/strict';
import { blurb, gameOf, leaderCat, newsImage, readClub, readEvents, readGame, readMoments, readRankings, readRoster, readSchedule, readTable, readTeams, readWeeks, sportOk, webLink } from '../functions/_shared/sportsDesk.ts';
import { boardDay, byDay, lastAndNext } from '../../src/lib/sportsBoard.ts';

// what may be asked for
for (const s of ['hockey/nhl', 'soccer/eng.1', 'golf/pga', 'racing/f1', 'mma/ufc']) assert.ok(sportOk(s), s);
for (const s of ['hockey/../x', 'soccer/', 'golf/x', 'evil']) assert.ok(!sportOk(s), s);
assert.equal(webLink('javascript:alert(1)'), null);
assert.equal(webLink('http://www.espn.com/x'), 'https://www.espn.com/x');
assert.equal(newsImage('https://s.espncdn.com/stitcher/sports/hockey/nhl/events/1.png'), null);
assert.equal(gameOf('http://www.espn.com/nhl/recap?gameId=401893010'), '401893010');
assert.equal(gameOf('https://www.espn.com/nhl/story/_/id/50897428/x'), null);
assert.ok(!leaderCat('Kickoff Yards') && leaderCat('Passing Yards'));

// hockey's table has overtime losses and points, not basketball's games behind; divisions gather into conferences
const st = (name, displayValue, value = Number(displayValue)) => ({ name, displayValue, value });
const club = (id, abbreviation, w, l, o, seed) => ({ team: { id, abbreviation, displayName: `${abbreviation} Club`, shortDisplayName: abbreviation, color: '112233' }, stats: [st('gamesPlayed', String(w + l + o)), st('wins', String(w)), st('losses', String(l)), st('otLosses', String(o)), st('points', String(w * 2 + o)), st('playoffSeed', String(seed)), { name: 'Last Ten Games', type: 'lasttengames', summary: '7-2-1' }] });
const deep = { children: ['East', 'West'].map((n, c) => ({ name: n, children: [0, 1].map((d) => ({ name: `${n} ${d}`, standings: { entries: [club(`${c}${d}1`, `A${c}${d}`, 20 - d, 5, 3, 1 + d * 2), club(`${c}${d}2`, `B${c}${d}`, 10 + d, 12, 6, 2 + d * 2)] } })) })) };
const t = readTable(deep, 'hockey/nhl');
assert.deepEqual(t.cols, ['GP', 'W', 'L', 'OTL', 'Pts', 'L10']);
assert.deepEqual(t.groups.map((g) => [g.name, g.rows.length]), [['East', 4], ['West', 4]]);
assert.equal(t.divisions.length, 4);
assert.equal(t.overall[0].rows.length, 8);
assert.deepEqual(t.groups[0].rows[0].cells, ['28', '20', '5', '3', '43', '7-2-1']);
// one table stays one table, by points then goal difference
const pl = readTable({ children: [{ name: 'Premier League', standings: { entries: [['X', 10, 2], ['Y', 12, 1], ['Z', 10, 5]].map(([n, p, gd]) => ({ team: { id: n, displayName: n }, stats: [st('points', String(p)), st('pointDifferential', `+${gd}`, gd)] })) } }] }, 'soccer/eng.1');
assert.deepEqual(pl.groups[0].rows.map((r) => r.name), ['Y', 'Z', 'X']);
assert.equal(pl.divisions, undefined);

// football's weeks
const weeks = readWeeks({ leagues: [{ season: { year: 2026 }, calendar: [{ label: 'Regular Season', value: '2', entries: [{ label: 'Week 17', value: '17', startDate: '2026-12-30T08:00Z', endDate: '2027-01-06T07:59Z' }] }, { label: 'Off Season', entries: [{ label: 'x', startDate: '2027-02-10T08:00Z', endDate: '2027-07-01T07:59Z' }] }] }] });
assert.deepEqual(weeks, [{ key: '2026-2-17', label: 'Week 17', from: '2026-12-30', to: '2027-01-05' }]);
assert.deepEqual(readWeeks({ leagues: [{ calendar: ['2026-12-30T08:00Z'] }] }), []);

// a goal, a penalty, an own goal and a red card on the card
const mo = readMoments({ competitors: [{ id: '1', homeAway: 'home' }, { id: '2', homeAway: 'away' }], details: [
  { scoringPlay: true, clock: { displayValue: "23'" }, team: { id: '1' }, athletesInvolved: [{ shortName: 'E. One' }] },
  { scoringPlay: true, penaltyKick: true, clock: { displayValue: "60'" }, team: { id: '2' }, athletesInvolved: [{ shortName: 'T. Two' }] },
  { yellowCard: true, team: { id: '2' }, athletesInvolved: [{ shortName: 'N. No' }] }, { redCard: true, clock: { displayValue: "80'" }, team: { id: '2' }, athletesInvolved: [{ shortName: 'R. Red' }] }] });
assert.deepEqual(mo.map((m) => [m.who, m.home, m.kind]), [['E. One', true, 'goal'], ['T. Two', false, 'pen'], ['R. Red', false, 'red']]);

// a whole game
const T = (id, a) => ({ id, abbreviation: a, displayName: a, shortDisplayName: a });
const g = readGame({
  header: { id: '9', competitions: [{ date: '2026-12-28T01:00Z', status: { displayClock: '4:10', period: 4, type: { state: 'in', shortDetail: '4:10 - 4th' } }, competitors: [{ homeAway: 'home', score: '21', team: T('1', 'HOM'), linescores: [{ displayValue: '7' }], record: [{ type: 'total', summary: '9-6' }] }, { homeAway: 'away', score: '17', team: T('2', 'AWY'), linescores: [{ displayValue: '3' }] }] }] },
  boxscore: { teams: [{ team: T('2'), statistics: [{ name: 'totalYards', displayValue: '300' }, { name: 'odd', displayValue: '1' }] }, { team: T('1'), statistics: [{ name: 'totalYards', displayValue: '350' }] }],
    players: [{ team: T('1'), statistics: [{ name: 'passing', labels: ['C/ATT', 'YDS'], athletes: [{ athlete: { displayName: 'Quinn Back' }, stats: ['20/30', '250'] }, { athlete: { displayName: 'Did Not' }, didNotPlay: true, stats: [] }], totals: ['20/30', '250'] }, { name: 'fumbles', labels: ['FUM'], athletes: [] }] }] },
  scoringPlays: [{ text: 'Quinn Back 5 Yd Run', period: { number: 1 }, clock: { displayValue: '9:01' }, team: { id: '1' }, awayScore: 0, homeScore: 7, scoringType: { abbreviation: 'TD' } }],
  drives: { current: { plays: [{ text: 'First', period: { number: 4 }, clock: { displayValue: '4:30' } }, { text: 'Second', period: { number: 4 }, clock: { displayValue: '4:10' } }] } },
  winprobability: [{ homeWinPercentage: 0.5 }, { homeWinPercentage: 0.82 }], videos: [{ headline: 'Bad', links: { web: { href: 'javascript:x' } } }],
}, 'football/nfl');
assert.equal(g.state, 'in');
assert.deepEqual([g.away.score, g.home.score, g.home.record], ['17', '21', '9-6']);
assert.deepEqual(g.stats, [{ label: 'Total yards', away: '300', home: '350' }]);
assert.deepEqual(g.scoring[0], { when: 'Q1 9:01', text: 'Quinn Back 5 Yd Run', home: true, score: '0-7', tag: 'TD' });
assert.deepEqual(g.recent.map((p) => p.text), ['Second', 'First']);
assert.equal(g.chance.home, 82);
assert.equal(g.box.length, 1);
assert.deepEqual(g.box[0].groups.map((b) => b.rows.length), [1]);
assert.equal(g.clips.length, 0);
// an empty answer is an empty page, never a crash or a made-up 0
const none = readGame({}, 'hockey/nhl');
assert.equal(none.home, null);
assert.deepEqual([none.stats, none.scoring, none.box, none.chance, none.attendance], [[], [], [], null, null]);

// a club's season: results from its own side, a score as words or an object
const sched = readSchedule({ events: [
  { id: '2', date: '2026-12-30T00:00Z', competitions: [{ status: { type: { state: 'pre' } }, competitors: [{ homeAway: 'home', team: T('1', 'ME') }, { homeAway: 'away', team: T('3', 'THR') }] }] },
  { id: '1', date: '2026-12-26T00:00Z', competitions: [{ status: { type: { state: 'post' } }, competitors: [{ homeAway: 'away', winner: true, score: { displayValue: '4' }, team: T('1', 'ME') }, { homeAway: 'home', winner: false, score: '2', team: T('2', 'TWO') }] }] }] }, '1');
assert.deepEqual(sched.map((x) => [x.id, x.us, x.them, x.won, x.home]), [['1', '4', '2', 'W', false], ['2', null, null, null, true]]);
assert.deepEqual([lastAndNext(sched).last.id, lastAndNext(sched).next.id], ['1', '2']);
assert.equal(readRoster({ athletes: [{ position: 'offense', items: [{ id: 1, displayName: 'A' }] }] })[0].rows[0].name, 'A');
assert.equal(readRoster({ athletes: [{ id: 1, displayName: 'B', age: 25 }] })[0].rows[0].age, 25);
assert.equal(readTeams({ sports: [{ leagues: [{ teams: [{ team: { id: 5, displayName: 'Club' } }] }] }] })[0].id, '5');
assert.equal(readRankings({ rankings: [{ name: 'AP', ranks: [{ current: 1, previous: 3, team: { id: 1, location: 'Big', name: 'State' }, recordSummary: '12-0' }] }] })[0].rows[0].name, 'Big State');

// golf: ties share a place; a race weekend: no order before a session starts; a card: the main event first
const golf = readEvents({ events: [{ id: '1', name: 'Open', status: { type: { state: 'in' } }, competitions: [{ competitors: [['A', '-9'], ['B', '-7'], ['C', '-7']].map(([n, score], i) => ({ order: i + 1, score, athlete: { displayName: n }, linescores: [{ value: 66, displayValue: '-6' }, { displayValue: '-3' }] })) }] }] }, 'golf/pga')[0];
assert.deepEqual(golf.parts[0].rows.map((r) => r.pos), ['1', 'T2', 'T2']);
assert.deepEqual(golf.parts[0].rows[0].cells, ['66', '-3']);
const f1 = readEvents({ events: [{ id: '1', name: 'GP', competitions: [{ type: { abbreviation: 'Qual' }, status: { type: { state: 'post' } }, competitors: [{ order: 2, athlete: { displayName: 'B' } }, { order: 1, athlete: { displayName: 'A' } }] }, { type: { abbreviation: 'Race' }, status: { type: { state: 'pre' } }, competitors: [{ order: 1, athlete: { displayName: 'A' } }] }] }] }, 'racing/f1')[0];
assert.equal(f1.state, 'in');
assert.deepEqual(f1.parts.map((p) => [p.title, p.rows.length]), [['Qualifying', 2], ['Race', 0]]);
assert.equal(f1.parts[0].rows[0].name, 'A');
const bout = (id, a, b) => ({ id, competitors: [{ order: 1, athlete: { displayName: a } }, { order: 2, athlete: { displayName: b } }] });
assert.equal(readEvents({ events: [{ id: '1', name: 'UFC', competitions: [bout('1', 'Early', 'Prelim'), bout('2', 'Main', 'Event')] }] }, 'mma/ufc')[0].parts[0].matches[0].a.name, 'Main');

// a board says which day it's showing
const at = (id, iso, state) => ({ id, at: iso, state });
const wk = [at('sun', '2026-12-27T18:00Z', 'post'), at('mon', '2026-12-29T01:15Z', 'pre'), at('thu', '2026-12-25T01:00Z', 'post')];
assert.deepEqual(byDay(wk, '2026-12-28').map((d) => d.day), ['2026-12-28', '2026-12-27', '2026-12-24']);
assert.equal(boardDay(wk, '2026-12-28').games[0].id, 'mon');
assert.equal(boardDay([at('late', '2026-12-28T03:00Z', 'in')], '2026-12-28').day, '2026-12-28');
assert.equal(boardDay([at('old', '2026-10-31T00:00Z', 'post')], '2026-12-28'), null);
// what ESPN's own answers showed on 28 December 2026
const real = readTable({ season: { displayName: '2027' }, children: [{ name: 'Eastern', standings: { seasonDisplayName: '2026-27', entries: [{ team: { id: '1', displayName: 'A' }, stats: [
  { name: 'differential', type: 'differential', displayValue: '+0.5', value: 0.5 }, { name: 'pointDifferential', type: 'pointdifferential', displayValue: '+17', value: 17 },
  { name: 'Last Ten Games', type: 'lasttengames', summary: '7-3-0, 0 PTS' }] }] } }] }, 'hockey/nhl');
assert.deepEqual(real.groups[0].rows[0].cells, ['+17', '7-3-0']); // the season's goals, not a game's average
assert.equal(real.season, '2026-27'); // the table's own season, not the one the league is about to start
assert.equal(boardDay([at('spring', '2027-02-19T18:00Z')], '2026-12-28'), null); // spring training isn't tonight's board
const box = readGame({ header: { competitions: [{ status: { type: { state: 'post' } }, competitors: [{ homeAway: 'home', team: { id: '1' } }, { homeAway: 'away', team: { id: '2' } }] }] },
  article: { headline: 'H', description: '— The Lions lost their All-Pro receiver ' },
  boxscore: { players: [{ team: { id: '1' }, statistics: [{ name: 'forwards', labels: ['BS', 'G', 'A', 'YTDG'], athletes: [{ athlete: { shortName: 'X' }, stats: ['3', '1', '2', '9'] }] },
    { name: 'kickReturns', text: 'Detroit Kick Returns', labels: ['NO', 'YDS'], athletes: [{ athlete: { shortName: 'Y' }, stats: ['1', '20'] }] }] }] } }, 'hockey/nhl');
assert.deepEqual(box.box[0].groups.map((g) => [g.name, g.cols, g.rows[0].cells]), [['Forwards', ['G', 'A', 'BS'], ['1', '2', '3']], ['Kick returns', ['NO', 'YDS'], ['1', '20']]]);
assert.equal(box.recap.text, 'The Lions lost their All-Pro receiver…');
// the wire's dateline goes and leaves its dash, on a headline's first line too
assert.equal(blurb('— Scott Morrow and Alexis Lafreniere scored on Sunday.'), 'Scott Morrow and Alexis Lafreniere scored on Sunday.');
assert.deepEqual([blurb(null), blurb(' — ')], [null, null]);
const late = readSchedule({ events: [{ id: '9', date: '2027-01-10T05:00Z', timeValid: false, competitions: [{ status: { type: { state: 'pre', shortDetail: 'TBD' } }, competitors: [{ team: { id: '1' }, homeAway: 'home' }, { team: { id: '2' } }] }] }] }, '1');
assert.equal(late[0].tbd, true);
assert.equal(readEvents({ events: [{ id: '1', name: 'R', links: [{ href: 'https://www.vividseats.com/x' }, { href: 'https://www.espn.com/f1/race' }], competitions: [] }] }, 'racing/f1')[0].link, 'https://www.espn.com/f1/race');

const figures = (o) => Object.entries(o).map(([name, value]) => ({ name, value }));
const rec = (summary, stats) => readClub({ team: { id: '6', record: { items: [{ type: 'total', summary, stats: figures(stats) }] } } }).record;
assert.equal(rec('28-8', { wins: 28, losses: 8, otLosses: 4, gamesPlayed: 40 }), '28-8-4');
assert.equal(rec('10-5', { wins: 10, losses: 5, OTLosses: 1, gamesPlayed: 15 }), '10-5');

console.log('sports desk tests passed');
