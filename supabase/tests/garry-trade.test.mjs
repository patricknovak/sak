// Garry's trade desk (garry/trade.ts): the 29 December 2026 offer, Todd to Panagiotis, as a keeper league weighs it
import assert from 'node:assert/strict';
import { tradeDesk, keeperSet, ageNextSeason, nextSeason, pickLine } from '../functions/garry/trade.ts';

// [team, id, name, pos, birth, proj, proj_gp, fpts, gp]
const rows = [
  [6, 1, 'Jack Eichel', 'C', '1996-10-28', 179.75, 75, 93.3, 41], [6, 2, 'Cale Makar', 'D', '1998-10-30', 185.51, 75, 83.3, 34],
  [6, 3, 'Lane Hutson', 'D', '2004-02-14', 134.93, 73, 76.7, 41], [6, 4, 'Carter Verhaeghe', 'C', '1995-08-14', 125.49, 77, 75.9, 39],
  [6, 5, 'Juuse Saros', 'G', '1995-04-19', 118.52, 55, 75.85, 30], [6, 6, 'Cole Perfetti', 'C', '2002-01-01', 110.88, 75, 73.5, 41],
  [6, 7, 'Rasmus Dahlin', 'D', '2000-04-13', 146.01, 75, 70.8, 36], [6, 8, 'Cole Caufield', 'RW', '2001-01-02', 157.75, 79, 70.6, 41],
  [6, 9, 'Brandon Hagel', 'LW', '1998-08-27', 141.58, 67, 55.4, 23], [6, 10, 'Jesper Bratt', 'LW', '1998-07-30', 133.21, 77, 52.1, 36],
  [7, 20, 'Kirill Kaprizov', 'LW', '1997-04-26', 188.76, 71, 116.5, 38], [7, 21, 'Wyatt Johnston', 'C', '2003-05-14', 181.75, 78, 99, 36],
  [7, 22, 'Quinn Hughes', 'D', '1999-10-14', 158.08, 73, 88.7, 35], [7, 23, 'Lucas Raymond', 'LW', '2002-03-28', 150.99, 79, 82.3, 40],
  [7, 24, 'Mika Zibanejad', 'C', '1993-04-18', 138.36, 78, 73.3, 39], [7, 25, 'Brandt Clarke', 'D', '2003-02-09', 99.06, 73, 50.7, 37],
  [7, 26, 'Mitch Marner', 'RW', '1997-05-05', 161.05, 77, 85.2, 39], [7, 27, 'Jesper Wallstedt', 'G', '2002-11-14', 115.89, 42, 89.65, 33],
];
const players = new Map(rows.map(([, id, name, pos, birth, proj, proj_gp, fpts, gp]) => [id, { id, name, pos, club: 'X', birth, proj, proj_gp, fpts, gp, injury: null }]));
const rosters = new Map([[6, rows.filter((r) => r[0] === 6).map((r) => r[1])], [7, rows.filter((r) => r[0] === 7).map((r) => r[1])]]);
const picks = new Map([[205, { id: 205, season: '2027-28', round: 2, original: 7 }], [213, { id: 213, season: '2027-28', round: 3, original: 7 }],
  [220, { id: 220, season: '2027-28', round: 4, original: 6 }], [228, { id: 228, season: '2027-28', round: 5, original: 6 }]]);
const gm = (t) => ({ 6: 'Panagiotis', 7: 'Todd' })[t];
const input = {
  trades: [{ id: 141, status: 'proposed', from: 7, to: 6, created: '2026-12-29T16:38:41Z', items: [
    { from: 7, player: 25 }, { from: 7, player: 23 }, { from: 7, player: 24 }, { from: 6, player: 1 }, { from: 6, player: 2 },
    { from: 7, pick: 205 }, { from: 7, pick: 213 }, { from: 6, pick: 220 }, { from: 6, pick: 228 }] },
    { id: 140, status: 'declined', from: 8, to: 6, created: '2026-12-28T17:01:54Z', items: [] }],
  players, picks, rosters, gm, rank: (t) => ({ 6: 7, 7: 4 })[t], teams: 8, keepers: 6, topScorerRule: true, today: '2026-12-30',
};

assert.equal(ageNextSeason('1996-10-28', '2026-12-30'), 30);   // Eichel on 1 October 2027
assert.equal(ageNextSeason('2003-02-09', '2026-12-30'), 24);
// a young player's next season is bent up, a 34-year-old's down
assert.ok(nextSeason(players.get(25), '2026-12-30') > nextSeason({ ...players.get(25), birth: '1992-01-01' }, '2026-12-30'));

const desk = tradeDesk(input, [6]);
assert.equal(desk.length, 1, 'only the open offer');
const [pan, todd] = [desk[0].sides.find((s) => s.gm === 'Panagiotis'), desk[0].sides.find((s) => s.gm === 'Todd')];
// Eichel leads Panagiotis's roster in points: the rule keeps him out of Panagiotis's keepers anyway
assert.match(pan.the_top_scorer_rule.join(' '), /Jack Eichel is Panagiotis's top scorer today/);
assert.ok(!keeperSet(rosters.get(6), players, 6, true, '2026-12-30').keep.some((p) => p.name === 'Jack Eichel'));
// this season the deal costs Panagiotis, and the desk says so with a sign
assert.match(pan.rest_of_this_season, /best lineup that's about [-+]\d/);
assert.equal(pan.gives.length, 4);
assert.equal(pan.gets.length, 5);
assert.match(pan.gets.join(' '), /2027-28 round 2 pick \(Todd's own, Todd 4th now; with 6 keepers a team it's somewhere around the 57th to 64th player taken\)/);
assert.ok(todd.keepers_if_picked_today.after.includes('Cale Makar') || todd.keepers_if_picked_today.after.includes('Jack Eichel'));
assert.equal(pickLine(picks.get(220), input).includes('73rd to 80th'), true);
// nobody's offer, nothing on the desk
assert.equal(tradeDesk(input, [1]).length, 0);

// a deal done (30 December: Terry got Draisaitl and the answer had him giving Draisaitl up): the same trade, approved, with
// the rosters already swapped, reads the same as the offer did, and coins and pickups are on the side that gets them
const swapped = new Map([[6, [...rosters.get(6).filter((id) => id !== 1 && id !== 2), 25, 23, 24]], [7, [...rosters.get(7).filter((id) => ![25, 23, 24].includes(id)), 1, 2]]]);
const doneInput = { ...input, rosters: swapped, trades: [{ ...input.trades[0], status: 'approved', items: [...input.trades[0].items, { from: 6, coins: 100 }, { from: 6, pickups: 1 }] }] };
const doneDesk = tradeDesk(doneInput, [6]);
assert.match(doneDesk[0].offer, /it's done/);
const [pan2, todd2] = [doneDesk[0].sides.find((s) => s.gm === 'Panagiotis'), doneDesk[0].sides.find((s) => s.gm === 'Todd')];
assert.deepEqual(pan2.keepers_if_picked_today, pan.keepers_if_picked_today);
assert.equal(pan2.rest_of_this_season, pan.rest_of_this_season);
assert.ok(todd2.gets.includes('100 coins') && todd2.gets.includes('1 free-agent pickup'));
assert.ok(pan2.gives.includes('100 coins') && !pan2.gets.includes('100 coins'));
assert.match(todd2.gets.join(' '), /Jack Eichel/);

console.log('garry trade tests passed');
