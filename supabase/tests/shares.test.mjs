// Shares written side by side (`percent` in src/lib/format.ts, docs/DEVELOPMENT.md §9.184): the two sides of one thing
// add up to 100 wherever they are written, and no page promises that three or more do.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { percent } from '../../src/lib/format.ts';

// what was on the page on 30 December 2026: a game at 81% and 20%, another at 45% and 56%
assert.deepEqual([0.805, 0.195].map(percent), [80, 20]);
assert.deepEqual([0.445, 0.555].map(percent), [44, 56]);
// one pick of eight against seven, and three of eight against five
assert.deepEqual([1 / 8, 7 / 8, 3 / 8, 5 / 8].map(percent), [12, 88, 38, 62]);

// every chance a feed can send (they come to three places), with what is left for the other side
for (let i = 0; i <= 1000; i++) assert.equal(percent(i / 1000) + percent((1000 - i) / 1000), 100, `${i} in a thousand and the rest`);
// every way a pool of up to two hundred can split two ways
for (let n = 1; n <= 200; n++) for (let k = 0; k <= n; k++) assert.equal(percent(k / n) + percent((n - k) / n), 100, `${k} of ${n} and the rest`);

// always a nearest whole number: a share is never written further than half a point from itself
for (let i = 0; i <= 10000; i++) assert.ok(Math.abs(percent(i / 10000) - i / 100) <= 0.5 + 1e-9, `${i / 100}`);
// and anything that isn't halfway is rounded as it always was
for (let i = 0; i <= 10000; i++) if (i % 100 !== 50) assert.equal(percent(i / 10000), Math.round(i / 100), `${i / 100}`);
assert.deepEqual([0, 1, 0.5, 0.554, 0.556, 1 / 3, 2 / 3, 0.004, 0.996].map(percent), [0, 100, 50, 55, 56, 33, 67, 0, 100]);

// equal shares are written the same, so three or more may miss 100 by a point or two (33, 33, 33): nothing says otherwise
assert.deepEqual([1 / 3, 1 / 3, 1 / 3].map(percent), [33, 33, 33]);
assert.deepEqual(Array(8).fill(1 / 8).map(percent), Array(8).fill(12));
const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
assert.doesNotMatch(read('src/pages/Pool.tsx'), /add up to 100/, 'the questions page promises a sum that rounding cannot keep');

// the two helpers every page writes a chance or a price with go through it
assert.match(read('src/lib/market.ts'), /export const chance = .*`\$\{percent\(x\)\}%`/, 'a market\'s chance');
assert.match(read('src/lib/pool.ts'), /export const pct = .*`\$\{percent\(p \?\? 0\)\}%`/, 'a question\'s price');
// and the places that split a pool's picks or votes between sides
for (const f of ['src/components/Pickem.tsx', 'src/pages/RoundCentre.tsx', 'src/pages/SportCentre.tsx', 'src/pages/Picks.tsx', 'src/components/PropSheet.tsx', 'src/components/PollCard.tsx',
  'src/components/fan/FanVoice.tsx', 'src/pages/FanPulse.tsx']) {
  const text = read(f);
  assert.match(text, /\bpercent\(/, `${f} writes its shares with percent()`);
  assert.doesNotMatch(text, /Math\.round\([^\n;]*(split|calls|total|\.pct|pct\(k\))[^\n;]*\* ?100\)\}?%?|Math\.round\(\(100 \* n\) \/ total\)/, `${f} rounds a share by itself`);
}
// a pool's chance to win (two people in it are two sides), a shared call's price beside the question's own page, and a
// club's goalies, who are most often two
for (const [f, was] of [['src/pages/Pool.tsx', /Math\.round\((myChance|c) \* 100\)/], ['src/components/PoolTable.tsx', /Math\.round\(x \* 100\)/], ['src/lib/shareCard.ts', /Math\.round\(c\.chance \* 100\)/],
  ['src/components/fan/FanCrease.tsx', /Math\.round\((w\.share|plan\.split|\(1 - plan\.split\)) \* 100\)/], ['src/components/fan/FanMoves.tsx', /Math\.round\(w\.share \* 100\)/]]) {
  const text = read(f);
  assert.match(text, /\bpercent\(/, `${f} writes its shares with percent()`);
  assert.doesNotMatch(text, was, `${f} rounds a share by itself`);
}
console.log('shares: ok');
