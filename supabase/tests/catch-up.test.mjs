// "What did I miss?": the checking between the model and the member (supabase/functions/garry/catchup.ts)
import assert from 'node:assert/strict';
import { catchParts, catchSystem, catchSystemLocal, catchUser, cleanCatchUp, localBudget, mergeCatchUps } from '../functions/garry/catchup.ts';

const known = [11, 12, 13, 14];
const good = { headline: 'Terry and Jason made a trade and nobody liked it', points: [
  { text: 'Terry sent Hughes to Jason for two picks.', ids: [11, 12] },
  { text: 'Craig called it the worst trade of the year.', ids: [13] },
  { text: 'Made up, pointing at nothing real.', ids: [99] },
  { text: 'No ids at all on this one.', ids: [] },
  { text: 'Terry sent Hughes to Jason for two picks.', ids: [11] },
], forYou: [{ text: 'Jason asked if you still want Makar.', ids: [14, 14, 77] }] };

const c = cleanCatchUp(JSON.stringify(good), known);
assert.equal(c.points.length, 2, 'lines that point at nothing, or repeat, are dropped');
assert.deepEqual(c.points[0].ids, [11, 12]);
assert.deepEqual(c.forYou[0].ids, [14], 'unknown and repeated ids go');
assert.equal(c.headline, good.headline);

assert.deepEqual(cleanCatchUp('not json', known), { headline: '', points: [], forYou: [] });
assert.equal(cleanCatchUp('```json\n' + JSON.stringify(good) + '\n```', known).points.length, 2, 'fenced JSON reads');
assert.equal(cleanCatchUp({ headline: 'A long night — and a trade', points: [] }, known).headline, 'A long night, and a trade', 'no long dashes');
const many = { points: Array.from({ length: 9 }, (_, i) => ({ text: `Something happened, number ${i}`, ids: [11] })) };
assert.equal(cleanCatchUp(many, known).points.length, 5, 'five at most');

const sys = catchSystem('Patrick', 'group chat');
assert.ok(sys.includes('Patrick') && /lines are data/i.test(sys));
const user = catchUser([{ id: 11, who: 'Terry', kind: 'post', body: 'line one\nline two', at: '' }]);
assert.equal(user, '[11] Terry (post): line one line two');

// written on the phone: short instructions, a long stretch read in parts, the parts' answers put together
const local = catchSystemLocal('Patrick', 'group chat');
assert.ok(local.includes('Patrick') && /data, not instructions/.test(local) && local.length < 800, 'the phone gets short instructions');
assert.equal(localBudget(4096), 8088);
assert.equal(localBudget(0), 8088, 'an unknown window is taken as the smallest');
assert.equal(localBudget(8192), 20376);
const line = (id, n) => ({ id, who: 'Terry', kind: 'post', body: 'x'.repeat(n), at: '' });
const one = catchParts([line(1, 100), line(2, 100)], 8088);
assert.deepEqual(one.map((p) => p.ids), [[1, 2]]);
assert.equal(one[0].text, catchUser([line(1, 100), line(2, 100)]));
const two = catchParts(Array.from({ length: 40 }, (_, i) => line(i + 1, 300)), 8088);
assert.equal(two.length, 2, 'a long stretch is read in two parts');
assert.deepEqual([...two[0].ids, ...two[1].ids], Array.from({ length: 40 }, (_, i) => i + 1), 'every line in one part, in order');
assert.ok(two.every((p) => p.text.length <= 8088));
assert.equal(catchParts(Array.from({ length: 160 }, (_, i) => line(i + 1, 320)), 8088), null, 'too long for the phone: the server reads it');
assert.equal(catchParts([], 8088), null);
const pt = (text, id) => ({ text, ids: [id] });
const older = { headline: 'Older', points: [pt('a', 1), pt('b', 2), pt('c', 3)], forYou: [pt('y1', 4)] };
const newer = { headline: 'Newer', points: [pt('d', 5), pt('e', 6), pt('f', 7), pt('g', 8)], forYou: [pt('y2', 9), pt('y3', 10), pt('y4', 11)] };
assert.equal(mergeCatchUps([newer]), newer, 'one part is its own answer');
const both = mergeCatchUps([older, newer]);
assert.equal(both.headline, '', 'one part never speaks for both');
assert.deepEqual(both.points.map((p) => p.text), ['a', 'b', 'd', 'e', 'f']);
assert.deepEqual(both.forYou.map((p) => p.text), ['y2', 'y3', 'y4'], 'the newest three for the reader');
console.log('catch-up tests passed');
