// The line where a member left off in the chat, and what it shows once it has been read again after a break
// (src/lib/chatSince.ts, docs/DEVELOPMENT.md §9.115 and §9.156).
import assert from 'node:assert/strict';
import { caughtUp, leftOff } from '../../src/lib/chatSince.ts';

const m = (id, team_id = 2, channel = 'general') => ({ id, channel, team_id });
const ME = 1;

// above the first message someone else wrote after the mark, with how many came after
assert.deepEqual(leftOff([m(1), m(2), m(3), m(4), m(5)], { general: 3 }, ME), { id: 4, n: 2 });
// my own messages are never new, and don't count
assert.deepEqual(leftOff([m(1), m(2), m(3, ME), m(4, ME), m(5), m(6, ME), m(7)], { general: 2 }, ME), { id: 5, n: 2 });
// a league line (nobody's seat) is someone else's
assert.deepEqual(leftOff([m(1), m(2, null)], { general: 1 }, ME), { id: 2, n: 1 });
// nothing new, no line
assert.equal(leftOff([m(1), m(2), m(3)], { general: 3 }, ME), null);
assert.equal(leftOff([m(1), m(2), m(3)], { general: 9 }, ME), null);
assert.equal(leftOff([], { general: 3 }, ME), null);
// the first message on the page is already new: the place is further back, and a line here would be a guess
assert.equal(leftOff([m(4), m(5)], { general: 3 }, ME), null);
// a room never read has no mark: someone new is new, not behind
assert.equal(leftOff([m(1), m(2)], {}, ME), null);
// the one feed: each room by its own mark; the private line was read to 8, the main room to 5
const feed = [m(4), m(5), m(6, 3, 'dm:1:3'), m(7), m(8, 3, 'dm:1:3'), m(9, 3, 'dm:1:3')];
assert.deepEqual(leftOff(feed, { general: 5, 'dm:1:3': 8 }, ME), { id: 7, n: 2 });
// a room with no mark among rooms with one is left alone, never the start of the line
assert.deepEqual(leftOff([m(1), m(2, 3, 'garry:1'), m(3)], { general: 2 }, ME), { id: 3, n: 1 });

// the chat after a break: the newest page, read again, laid over what is on the screen
const at = (had, page, whole = false) => { const { msgs, hole } = caughtUp(had, page, whole); return [msgs.map((x) => x.id), hole]; };
const run = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => m(a + i));
// what was said meanwhile is at the end, and what was read further back stays
assert.deepEqual(at(run(1, 6), run(4, 9)), [[1, 2, 3, 4, 5, 6, 7, 8, 9], false]);
// the page is right about its own stretch: a message taken down goes, one that was fixed reads as it does now
const fixed = { ...m(5), body: 'fixed' };
assert.deepEqual(at(run(1, 6), [m(3), fixed, m(6), m(7)]), [[1, 2, 3, 5, 6, 7], false]);
assert.equal(caughtUp(run(1, 6), [m(3), fixed, m(6)], false).msgs[3], fixed);
// one that came down the live line while the page was being read is not lost behind it
assert.deepEqual(at([...run(1, 6), m(12)], run(4, 11)), [[...run(1, 12).map((x) => x.id)], false]);
// more was said than one page holds: the page stands alone and says there is more above it, never joined up over the gap
assert.deepEqual(at(run(1, 6), run(20, 29)), [run(20, 29).map((x) => x.id), true]);
// unless the page is everything there is (the chat was cleared, or it is a short one)
assert.deepEqual(at(run(1, 6), run(20, 22), true), [[1, 2, 3, 4, 5, 6, 20, 21, 22], false]);
// nothing on the screen yet, and nothing read
assert.deepEqual(at([], run(1, 3)), [[1, 2, 3], false]);
assert.deepEqual(at(run(1, 3), []), [[1, 2, 3], false]);

console.log('left-off tests passed');
