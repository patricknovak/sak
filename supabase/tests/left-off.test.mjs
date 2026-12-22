// The line where a member left off in the chat (src/lib/chatSince.ts, docs/DEVELOPMENT.md §9.115).
import assert from 'node:assert/strict';
import { leftOff } from '../../src/lib/chatSince.ts';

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

console.log('left-off tests passed');
