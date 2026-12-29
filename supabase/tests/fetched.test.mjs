// A page's own file that doesn't come: out of reach, or replaced by a new version (src/lib/fetched.ts, docs/DEVELOPMENT.md §9.163).
//   node --experimental-strip-types supabase/tests/fetched.test.mjs
import assert from 'node:assert/strict';
import { fetched } from '../../src/lib/fetched.ts';
import { NO_LINE } from '../../src/lib/line.ts';

const lost = () => { throw new TypeError('Failed to fetch dynamically imported module: https://x/assets/Standings-1.js'); };
// a file that fails `misses` times and then comes
const world = ({ misses = 0, there = true, reload = true } = {}) => {
  const w = { asked: 0, looked: 0, reloads: 0 };
  w.run = () => fetched(async () => { if (++w.asked <= misses) lost(); return 'the page'; },
    { there: async () => { w.looked++; return there; }, reload: () => { w.reloads++; return reload; } });
  return w;
};

// it is there: nothing else is asked
{ const w = world(); assert.equal(await w.run(), 'the page'); assert.deepEqual([w.asked, w.looked, w.reloads], [1, 0, 0]); }
// no way through: said in our own words, and the site is never loaded again for it
{ const w = world({ misses: 9, there: false }); await assert.rejects(w.run(), { message: NO_LINE }); assert.deepEqual([w.asked, w.reloads], [1, 0]); }
// a moment's bad luck, with the site answering: asked once more, and there it is
{ const w = world({ misses: 1 }); assert.equal(await w.run(), 'the page'); assert.deepEqual([w.asked, w.reloads], [2, 0]); }
// a new version replaced it: the site is loaded again, and the old page says nothing on its way out
{
  const w = world({ misses: 9 });
  let settled = false;
  void w.run().then(() => { settled = true; }, () => { settled = true; });
  await new Promise((go) => setTimeout(go, 20));
  assert.deepEqual([w.asked, w.reloads, settled], [2, 1, false]);
}
// loaded again only just now and still missing: the error itself, which the error screen knows for a new version
{ const w = world({ misses: 9, reload: false }); await assert.rejects(w.run(), /dynamically imported module/); assert.equal(w.reloads, 1); }

console.log('a page that couldn’t be fetched: ok');
