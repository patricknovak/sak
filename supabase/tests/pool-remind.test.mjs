// "Remind the group" (src/lib/poolRemind.ts): the message a member sends to the group chat, from what the pool knows
import assert from 'node:assert/strict';
import { crewNames, crewText, inWords, nameList, remindText } from '../../src/lib/poolRemind.ts';

assert.deepEqual([20e3, 60e3, 45 * 60e3, 89 * 60e3, 2 * 3.6e6, 35 * 3.6e6, 37 * 3.6e6, 5 * 864e5].map(inWords),
  ['in 1 minute', 'in 1 minute', 'in 45 minutes', 'in about an hour', 'in about 2 hours', 'in about 35 hours', 'in 2 days', 'in 5 days']);
assert.equal(nameList(['Sam']), 'Sam');
assert.equal(nameList(['Sam', 'Jo']), 'Sam and Jo');
assert.equal(nameList(['Sam', 'Jo', 'Riley']), 'Sam, Jo and Riley');
assert.equal(nameList(['A', 'B', 'C', 'D', 'E', 'F']), 'A, B, C, D and 2 more');
assert.equal(nameList(['Alex', 'Sam'], 'Alex'), 'Sam and me');
assert.equal(nameList(['A', 'B', 'Alex', 'C', 'D', 'E'], 'Alex'), 'A, B, C, 2 more and me');

const now = Date.UTC(2026, 11, 21, 20);
const at = (h) => new Date(now + h * 3.6e6).toISOString();
const base = { pool: 'Oscars Night', me: 'Alex', now };
assert.equal(remindText({ ...base, lock: { round: 'wild card weekend', at: at(3), missing: ['Sam', 'Jo', 'Riley'] } }),
  'Wild card weekend in Oscars Night locks in about 3 hours, and Sam, Jo and Riley still have to pick.');
assert.equal(remindText({ ...base, lock: { round: 'week 16', at: at(50), missing: ['Sam'] } }), 'Week 16 in Oscars Night locks in 2 days, and Sam still has to pick.');
assert.equal(remindText({ ...base, lock: { round: 'week 16', at: at(1), missing: ['Sam', 'Alex'] } }), 'Week 16 in Oscars Night locks in about an hour, and Sam and me still have to pick.');
// nobody but the sender, nobody at all, or a lock already gone: nothing to send
assert.equal(remindText({ ...base, lock: { round: 'week 16', at: at(3), missing: ['Alex'] } }), null);
assert.equal(remindText({ ...base, lock: { round: 'week 16', at: at(3), missing: [] } }), null);
assert.equal(remindText({ ...base, lock: { round: 'week 16', at: at(-1), missing: ['Sam'] } }), null);
assert.equal(remindText({ ...base }), null);
// the questions closing today
assert.equal(remindText({ ...base, closing: { n: 3, at: at(5), missing: ['Sam', 'Jo'] } }), '3 questions close in about 5 hours in Oscars Night, and Sam and Jo haven’t called them all yet.');
assert.equal(remindText({ ...base, closing: { n: 1, at: at(0.5), missing: ['Jo'] } }), 'A question closes in 30 minutes in Oscars Night, and Jo hasn’t called it yet.');
assert.equal(remindText({ ...base, closing: { n: 2, at: at(5), missing: ['Alex'] } }), null);
// both due: the lock is the one that can't be made up later; a lock with nobody missing gives way to the questions
assert.match(remindText({ ...base, lock: { round: 'week 16', at: at(3), missing: ['Sam'] }, closing: { n: 2, at: at(2), missing: ['Jo'] } }), /^Week 16/);
assert.match(remindText({ ...base, lock: { round: 'week 16', at: at(3), missing: [] }, closing: { n: 2, at: at(2), missing: ['Jo'] } }), /^2 questions close/);
// never a word the brand doesn't use
for (const t of [remindText({ ...base, lock: { round: 'week 16', at: at(3), missing: ['Sam'] } }), remindText({ ...base, closing: { n: 2, at: at(2), missing: ['Jo'] } })]) assert.doesNotMatch(t, /\bbet|wager|gambl|odds|stake/i);
// "Who's in" (§9.139): the message that names who is already there
assert.equal(crewText({ pool: 'The Red Zone', others: ['Sam'], bracket: { what: 'The playoff bracket', opens: 'the night the field is set, Sunday January 10' }, question: 'Never read' }),
  'Sam and I are in The Red Zone on Super Pools. Join us! The playoff bracket opens the night the field is set, Sunday January 10. Pick a name and you’re in. Free, never money.');
assert.equal(crewText({ pool: 'The Red Zone', others: [' Sam ', 'Jo', 'Riley'], bracket: { what: 'The playoff bracket', locks: 'Saturday, January 16 at 4:30 PM Eastern' } }),
  'Sam, Jo, Riley and I are in The Red Zone on Super Pools. Join us! The playoff bracket is open, and locks Saturday, January 16 at 4:30 PM Eastern. Pick a name and you’re in. Free, never money.');
assert.equal(crewText({ pool: 'Oscars Night', others: ['Sam', 'Jo'], question: 'Best picture?' }), 'Sam, Jo and I are in Oscars Night on Super Pools. Join us! First up: “Best picture?” Pick a name and you’re in. Free, never money.');
assert.equal(crewText({ pool: 'Oscars Night', others: ['A', 'B', 'C', 'D', 'E'] }), 'A, B, C, 2 more and I are in Oscars Night on Super Pools. Join us! Pick a name and you’re in. Free, never money.');
assert.equal(crewText({ pool: 'Oscars Night', others: ['', ' '] }), 'I’m in Oscars Night on Super Pools. Join us! Pick a name and you’re in. Free, never money.');
assert.equal(crewNames(['Sam', 'Jo ', '']), 'Sam and Jo');
for (const t of [crewText({ pool: 'P', others: ['Sam'], question: 'Q?' }), crewText({ pool: 'P', others: ['Sam'], bracket: { what: 'The playoff bracket', locks: 'Saturday' } })]) assert.doesNotMatch(t, /\bbet|wager|gambl|odds|stake/i);
console.log('pool-remind: ok');
