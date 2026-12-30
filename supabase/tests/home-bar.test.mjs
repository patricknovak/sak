// What the phone keeps for its home bar is asked for under one name, --sab (src/index.css, docs/DEVELOPMENT.md §9.170): from a
// Home Screen an iPhone can end the page above that bar and still say to keep clear of it, and --sab is where that is put
// right. What asks the phone itself would stand too high there.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../../src/', import.meta.url));
const asks = [];
for (const f of readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((x) => /\.(tsx?|css)$/.test(x))) {
  for (const [i, line] of readFileSync(src + f, 'utf8').split('\n').entries()) if (line.includes('safe-area-inset-bottom')) asks.push(`${f}:${i + 1} ${line.trim()}`);
}
assert.equal(asks.length, 1, `only --sab asks the phone for the home bar's room: ${asks.join('\n')}`);
assert.match(asks[0], /^index\.css:\d+ --cut: 0px; --sab: max\(0px, env\(safe-area-inset-bottom, 0px\) - var\(--cut\)\);$/);
console.log('home bar tests passed');
