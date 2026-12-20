// The widget's numbers (src/lib/glanceCalc.ts)
import assert from 'node:assert/strict';
import { fantasyGlance, poolGlance, ordinal } from '../../src/lib/glanceCalc.ts';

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
assert.equal(poolGlance({ league: 'x', color: '#fff', unit: 'pts', closing: { at: '2026-12-22T00:00:00Z', n: 1 } }, now).next, 'A question closes');
assert.equal(poolGlance({ league: 'x', color: '#fff', unit: 'pts' }, now).next, '');
console.log('glance: ok');
