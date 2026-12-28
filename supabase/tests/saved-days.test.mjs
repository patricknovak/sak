// A lineup saved for a day ahead (src/lib/savedDays.ts, docs/DEVELOPMENT.md §9.156).
//   node --experimental-strip-types supabase/tests/saved-days.test.mjs
import assert from 'node:assert/strict';
import { dayAhead, laidOver } from '../../src/lib/savedDays.ts';

const rows = [{ player_id: 1, slot: 'C' }, { player_id: 2, slot: 'BN' }, { player_id: 3, slot: 'IR' }, { player_id: 4, slot: 'D' }];
const day = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));
const at = (saved, d) => { const { slots, from } = dayAhead(rows, saved, d); return { from, ...Object.fromEntries(slots) }; };
const saved = new Map([['2027-01-05', day({ 1: 'BN', 2: 'C', 3: 'D', 4: 'D' })], ['2027-01-08', day({ 1: 'C', 2: 'Util', 4: 'IR' })]]);

// nothing saved up to that day: the way today's lineup will be that morning
assert.deepEqual(at(new Map(), '2027-01-05'), { from: null, 1: 'C', 2: 'BN', 3: 'IR', 4: 'D' });
assert.deepEqual(at(saved, '2027-01-04'), { from: null, 1: 'C', 2: 'BN', 3: 'IR', 4: 'D' });
// its own, and the last one before it for the days in between; a player on IR stays there whatever was saved
assert.deepEqual(at(saved, '2027-01-05'), { from: '2027-01-05', 1: 'BN', 2: 'C', 3: 'IR', 4: 'D' });
assert.deepEqual(at(saved, '2027-01-07'), { from: '2027-01-05', 1: 'BN', 2: 'C', 3: 'IR', 4: 'D' });
// a saved lineup never puts a player on IR, and one it doesn't name (picked up since) sits
assert.deepEqual(at(saved, '2027-01-09'), { from: '2027-01-08', 1: 'C', 2: 'Util', 3: 'IR', 4: 'BN' });
assert.deepEqual(at(new Map([['2027-01-05', day({ 1: 'C' })]]), '2027-01-05'), { from: '2027-01-05', 1: 'C', 2: 'BN', 3: 'IR', 4: 'BN' });

// what was just saved is laid over the days in hand; a day handed back (an undo) goes again, and the rest stand
const after = laidOver(saved, new Map([['2027-01-06', day({ 1: 'LW' })], ['2027-01-08', null], ['2027-01-09', null]]));
assert.deepEqual([...after.keys()].sort(), ['2027-01-05', '2027-01-06']);
assert.equal(after.get('2027-01-05'), saved.get('2027-01-05'));
assert.equal(after.get('2027-01-06').get(1), 'LW');
// the days that were in hand are not touched: an undo reads them
assert.deepEqual([...saved.keys()], ['2027-01-05', '2027-01-08']);

console.log('saved-days tests passed');
