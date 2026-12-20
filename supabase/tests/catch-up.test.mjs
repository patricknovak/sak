// "What did I miss?": the checking between the model and the member (supabase/functions/garry/catchup.ts)
import assert from 'node:assert/strict';
import { catchSystem, catchUser, cleanCatchUp } from '../functions/garry/catchup.ts';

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
console.log('catch-up tests passed');
