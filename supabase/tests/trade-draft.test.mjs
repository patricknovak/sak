// The offer kept in the trade builder (src/lib/tradeDraft.ts): what an address does to it.
//   node --experimental-strip-types supabase/tests/trade-draft.test.mjs
import assert from 'node:assert/strict';
import { fill, isBlank, noOffer } from '../../src/lib/tradeDraft.ts';

const q = (s) => new URLSearchParams(s), list = (x) => [...x].sort((a, b) => a - b);
const mine = { ...noOffer(), give: new Set([1, 2]), get: new Set([9]), givePicks: new Set([31]), note: 'One for the road', future: 'A 4th if he plays 60' };

assert.ok(isBlank(noOffer()));
assert.ok(!isBlank(mine));
assert.ok(!isBlank({ ...noOffer(), future: 'Something to say' }) && isBlank({ ...noOffer(), note: '  ' }));

// the GM named and nothing else: the offer stands as it was left
assert.equal(fill(mine, q('with=3')), mine);

// something asked for, from a player's card or the ticks on a GM's own page: added to what is being built with that GM
const more = fill(mine, q('with=3&get=9,12&getPicks=40'));
assert.deepEqual([list(more.give), list(more.get), list(more.givePicks), list(more.getPicks), more.note, more.future], [[1, 2], [9, 12], [31], [40], mine.note, mine.future]);

// a whole deal (a suggestion, a counter, a declined offer opened again) takes its place, its own Future Considerations with it
const deal = fill(mine, q('with=3&give=5&get=6,7&givePk=2&getCoins=150'), 'Beer if he scores');
assert.deepEqual([list(deal.give), list(deal.get), list(deal.givePicks), deal.extras, deal.note, deal.future], [[5], [6, 7], [], { givePk: 2, getPk: 0, giveCoins: 0, getCoins: 150 }, '', 'Beer if he scores']);
// a counter to an offer that asked for nothing back is still a counter
const back = fill(mine, q('with=3&counter=8&give=&get=6'));
assert.deepEqual([list(back.give), list(back.get), back.note], [[], [6], '']);

// an address is typed by people too: what isn't a number is left out
assert.deepEqual(list(fill(noOffer(), q('with=3&get=4,x,,-2,0')).get), [4]);
assert.equal(fill(noOffer(), q('with=3&give=1&giveCoins=lots')).extras.giveCoins, 0);
console.log('trade draft: ok');
