// The widget's numbers (src/lib/glanceCalc.ts)
import assert from 'node:assert/strict';
import { fantasyGlance, poolGlance, poolUnit, feedGlance, ordinal } from '../../src/lib/glanceCalc.ts';

assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 103, 111].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '103rd', '111th']);
const now = Date.UTC(2026, 11, 20, 20);
const games = [{ start_utc: '2026-12-20T18:00:00Z', state: 'LIVE' }, { start_utc: '2026-12-21T00:00:00Z', state: 'FUT' }, { start_utc: '2026-12-20T23:00:00Z', state: 'PRE' }, { start_utc: '2026-12-20T22:00:00Z', state: 'PPD' }];
const f = fantasyGlance({ league: 'SaK', color: '#f7c548', table: true, rank: 3, points: 1412.46, teams: 8, games, scheduled: ['FUT', 'PRE'] }, now);
assert.deepEqual(f, { league: 'SaK', color: '#f7c548', place: '3rd', of: 'of 8', score: '1,412.5 pts', next: 'Puck drops', nextAt: Date.UTC(2026, 11, 20, 23), route: '/team' });
const h = fantasyGlance({ league: 'H2H', color: '#fff', table: false, rank: 1, points: 10, teams: 8, games: [], scheduled: ['FUT'] }, now);
assert.equal(h.place + h.of + h.score + h.next, '', 'a league with no one table shows no place, and no countdown without a game');
assert.equal('nextAt' in h, false);

const lock = { round: 'week 16', at: '2026-12-21T18:00:00Z', route: '/picks?g=3' };
const p = poolGlance({ league: 'Pod Squad', color: '#fb7185', rank: 2, members: 6, score: 41, unit: 'pts', lock, closing: { at: '2026-12-22T00:00:00Z', n: 2 } }, now);
assert.deepEqual(p, { league: 'Pod Squad', color: '#fb7185', place: '2nd', of: 'of 6', score: '41 pts', next: 'Week 16 locks', nextAt: Date.UTC(2026, 11, 21, 18), route: '/picks?g=3' });
const q = poolGlance({ league: 'Pod Squad', color: '#fb7185', rank: 1, members: 1, unit: 'coins', lock: { ...lock, at: '2026-12-19T00:00:00Z' }, closing: { at: '2026-12-22T00:00:00Z', n: 2 } }, now);
assert.equal(q.next, '2 questions close');
assert.equal(q.route, '/picks');
assert.equal(q.place, '', 'first of one tells nobody anything');
// nobody has a point, or a coin more than anybody else: everyone is first, so nobody is
const placeOf = (a) => poolGlance({ league: 'x', color: '#fff', unit: 'pts', members: 4, ...a }, now).place;
assert.deepEqual([placeOf({ rank: 1, score: 0 }), placeOf({ rank: 1, score: 3 }), placeOf({ rank: 2, score: 0 })], ['', '1st', '2nd']);
assert.deepEqual([placeOf({ rank: 1, score: 1000, unit: 'coins', level: true }), placeOf({ rank: 1, score: 1200, unit: 'coins', level: false })], ['', '1st']);
assert.equal(fantasyGlance({ league: 'New', color: '#fff', table: true, rank: 1, points: 0, teams: 8, games: [], scheduled: ['FUT'] }, now).place, '', 'a season not begun');
assert.equal(poolGlance({ league: 'x', color: '#fff', unit: 'pts', closing: { at: '2026-12-22T00:00:00Z', n: 1 } }, now).next, 'A question closes');
assert.equal(poolGlance({ league: 'x', color: '#fff', unit: 'pts' }, now).next, '');
// the widget's words are in the league's colour on the night's: a navy is lifted until it reads there, and SaK's gold is left alone
assert.deepEqual([poolGlance({ league: 'x', color: '#0b2a5b', unit: 'pts' }, now).color === '#0b2a5b', f.color], [false, '#f7c548']);

// what tonight needs: a starter who is out, picks that aren't in (until they lock)
const o1 = fantasyGlance({ league: 'SaK', color: '#f7c548', table: true, rank: 3, points: 10, teams: 8, games, scheduled: ['FUT', 'PRE'], out: 1 }, now);
assert.equal(o1.alert, '1 starter is out tonight');
assert.equal(o1.alertRoute, '/team?best=1');
assert.equal('alertUntil' in o1, false);
const o2 = fantasyGlance({ league: 'SaK', color: '#f7c548', table: true, rank: 3, points: 10, teams: 8, games, scheduled: ['FUT', 'PRE'], out: 2, outUntil: '2026-12-21T00:00:00Z' }, now);
assert.deepEqual([o2.alert, o2.alertUntil], ['2 starters are out tonight', Date.UTC(2026, 11, 21)]);
assert.equal('alert' in fantasyGlance({ league: 'SaK', color: '#f7c548', table: true, teams: 8, games, scheduled: ['FUT'], out: 2, outUntil: '2026-12-20T19:00:00Z' }, now), false, 'once their games have started there is nothing left to fix');
assert.equal('alert' in f, false, 'no warning when nobody is out');
const m1 = poolGlance({ league: 'Pod Squad', color: '#fb7185', rank: 2, members: 6, score: 41, unit: 'pts', lock, lockMissing: true }, now);
assert.deepEqual([m1.alert, m1.alertRoute, m1.alertUntil], ['Your week 16 picks aren’t in', '/picks?g=3', Date.UTC(2026, 11, 21, 18)]);
assert.equal('alert' in poolGlance({ league: 'x', color: '#fff', unit: 'pts', lock: { ...lock, at: '2026-12-19T00:00:00Z' }, lockMissing: true }, now), false, 'a lock that has passed asks for nothing');
assert.equal('alert' in p, false);
// the widget's own address answers the same words (worker/glance.ts)
const path = (l) => (l.kind === 'survivor' ? '/survivor' : `/picks?g=${l.game}`);
assert.deepEqual(feedGlance({ kind: 'fantasy', league: 'SaK', color: '#f7c548', table: true, rank: 3, points: 1412.46, teams: 8, next_game: '2026-12-20T23:00:00Z', out: 0 }, path, now), f);
assert.deepEqual(feedGlance({ kind: 'predict', league: 'Pod Squad', color: '#fb7185', rank: 2, members: 6, score: 41, unit: 'pts', lock_missing: false,
  lock: { game: 3, kind: 'pickem', round: 'week 16', at: '2026-12-21T18:00:00Z' }, closing: { at: '2026-12-22T00:00:00Z', n: 2 } }, path, now), p);
// a score in its own game's words, the same from the app and from the address (which names the game since migration 415)
const feed = (a) => feedGlance({ kind: 'predict', league: 'x', color: '#fff', members: 4, rank: 2, ...a }, path, now);
assert.deepEqual([poolUnit('survivor', 1, 'Coins'), poolUnit('survivor', 3, 'Coins'), poolUnit('questions', 1300, 'Goblets'), poolUnit('squares', 50, 'Coins'), poolUnit('pickem', 1, 'Coins')], ['week', 'weeks', 'goblets', 'coins', 'pt']);
assert.deepEqual([feed({ game: 'survivor', unit: 'pts', score: 3 }).score, feed({ game: 'squares', unit: 'goblets', score: 50 }).score, feed({ unit: 'pts', score: 3 }).score], ['3 weeks', '50 goblets', '3 pts']);
assert.equal(feed({ game: 'questions', unit: 'coins', rank: null, score: 1000 }).place, '', 'everyone level');
assert.equal(feedGlance({ kind: 'fantasy', league: 'H2H', color: '#fff', table: false, rank: null, points: null, teams: 8, next_game: null }, path, now).place, '');
console.log('glance: ok');
