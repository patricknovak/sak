// The Book in hand, and what is laid over it as it moves (src/lib/bookShelf.ts, docs/DEVELOPMENT.md §9.156).
//   node --experimental-strip-types supabase/tests/book-shelf.test.mjs
import assert from 'node:assert/strict';
import { completed, laidOver, withMarkets } from '../../src/lib/bookShelf.ts';

const market = (id, closes, status = 'open') => ({ id, closes_at: `2027-01-${String(closes).padStart(2, '0')}T00:00:00Z`, status });
const ticket = (id, market_id, status = 'open') => ({ id, market_id, status });
const held = { markets: [market(1, 5), market(2, 9), market(3, 2, 'settled')], tickets: [ticket(30, 2), ticket(20, 1), ticket(10, 3, 'won')], standings: [{ team_id: 1 }] };
const ids = (s) => [s.markets.map((m) => m.id), s.tickets.map((t) => t.id)];

// one market moved, with a ticket placed on it: read by their ids and laid in place, in the order the pages show them
const moved = laidOver(held, { markets: [2], tickets: [40] }, { markets: [market(2, 3)], tickets: [ticket(40, 2)], standings: [{ team_id: 2 }] });
assert.deepEqual(ids(moved), [[3, 2, 1], [40, 30, 20, 10]]);
assert.equal(moved.markets[1].closes_at, '2027-01-03T00:00:00Z');
assert.deepEqual(moved.standings, [{ team_id: 2 }]);
// what stands is the same row as before: a page draws again only what changed
assert.equal(moved.markets[0], held.markets[2]);
assert.equal(moved.tickets[1], held.tickets[0]);
// asked for and not there any more: a market taken down goes, with nothing else
assert.deepEqual(ids(laidOver(held, { markets: [1], tickets: [20] }, { markets: [], tickets: [], standings: [] })), [[3, 2], [30, 10]]);
// a market opened since joins the list where it closes
assert.deepEqual(ids(laidOver(held, { markets: [7], tickets: [] }, { markets: [market(7, 6)], tickets: [], standings: [] }))[0], [3, 1, 7, 2]);

// a whole reading brings the open markets and every ticket. An older market a ticket was placed on: settled and already in
// hand, it stands; one that was still open when last seen has moved since, so it is asked for with the ones never seen
const read = { markets: [market(1, 5)], tickets: [ticket(10, 3, 'won'), ticket(20, 1), ticket(30, 2), ticket(5, 9, 'lost')], standings: [] };
const whole = completed(read, held);
assert.deepEqual(ids(whole.shelf), [[3, 1], [30, 20, 10, 5]]);
assert.deepEqual(whole.missing.sort(), [2, 9]);
// the first reading of the visit has nothing in hand
assert.deepEqual(completed(read, null).missing.sort(), [2, 3, 9]);
// and a settled market nobody has a ticket on is let go
assert.deepEqual(ids(completed({ markets: [market(1, 5)], tickets: [], standings: [] }, held).shelf)[0], [1]);
// the missing ones are laid in as they come
assert.deepEqual(ids(withMarkets(whole.shelf, [market(2, 4, 'settled'), market(9, 1, 'settled')]))[0], [9, 3, 2, 1]);
assert.equal(withMarkets(whole.shelf, []), whole.shelf);

console.log('book-shelf tests passed');
