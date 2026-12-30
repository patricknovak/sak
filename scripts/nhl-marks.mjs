// Where each NHL club's mark stands on its sheet (src/lib/logoFit.ts, docs/DEVELOPMENT.md §9.177). The NHL draws every
// logo in the middle of a sheet of 960 by 640, and the site asks for the part the mark stands in, from a table. This
// reads the NHL's own files, for a white ground and for a dark one, draws each and finds how far its ink reaches, and
// says where the table no longer fits: a club that changed its logo, or a club the table doesn't have. It needs a way
// through to assets.nhle.com, which a cloud session doesn't have: run it on a Mac or in a workflow.
//
//   node scripts/nhl-marks.mjs             every club in the table (ends 1 when a line is off by more than 3 points)
//   node scripts/nhl-marks.mjs SEA XYZ     those clubs only, in the table or not
import { readFileSync } from 'node:fs';
import { initWasm, Resvg } from '@resvg/resvg-wasm';

const at = (p) => new URL(`../${p}`, import.meta.url);
await initWasm(readFileSync(at('node_modules/@resvg/resvg-wasm/index_bg.wasm')));

const FROM = process.env.NHL_LOGOS ?? 'https://assets.nhle.com/logos/nhl/svg/';
const WIDE = 960, TALL = 640, NEAR = 3;
const table = Object.fromEntries([...readFileSync(at('src/lib/logoFit.ts'), 'utf8').matchAll(/\b([A-Z]{2,4}): \[(\d+), (\d+), (\d+), (\d+)\]/g)].map((m) => [m[1], m.slice(2).map(Number)]));

// how far one file's ink reaches on its sheet: left, top, right, bottom
async function reach(code, ground) {
  // asked three times before it counts: a file that didn't come is not a logo that changed
  let said;
  for (let go = 0; go < 3; go++) {
    said = await fetch(`${FROM}${code}_${ground}.svg`).catch(() => null);
    if (said?.ok || said?.status === 404) break;
    await new Promise((r) => setTimeout(r, 4000));
  }
  if (!said) throw new Error(`${code}_${ground}.svg: no way through to ${new URL(FROM).host}`);
  if (!said.ok) throw new Error(`${code}_${ground}.svg answers ${said.status}`);
  const svg = await said.text();
  if (!/viewBox=["']0 0 960 640["']/.test(svg)) throw new Error(`${code}_${ground}.svg is not drawn on a sheet of 960 by 640 any more: the whole table needs another look`);
  const { pixels, width, height } = new Resvg(svg, { fitTo: { mode: 'width', value: WIDE } }).render();
  if (width !== WIDE || height !== TALL) throw new Error(`${code}_${ground}.svg came out ${width} by ${height}`);
  let left = WIDE, top = TALL, right = -1, bottom = -1;
  for (let y = 0; y < TALL; y++) for (let x = 0; x < WIDE; x++) {
    if (pixels[(y * WIDE + x) * 4 + 3] <= 8) continue;
    if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y;
  }
  if (right < 0) throw new Error(`${code}_${ground}.svg draws nothing`);
  return [left, top, right, bottom];
}

const asked = process.argv.slice(2).filter((a) => /^[A-Z]{2,4}$/.test(a));
let off = 0;
for (const code of asked.length ? asked : Object.keys(table)) {
  try {
    const [l, d] = [await reach(code, 'light'), await reach(code, 'dark')];
    // the wider of the two grounds, so neither is cut
    const now = [Math.min(l[0], d[0]), Math.min(l[1], d[1]), Math.max(l[2], d[2]), Math.max(l[3], d[3])];
    const line = `${code}: [${now.join(', ')}],`, has = table[code];
    if (!has) { off++; console.log(`${line}   not in the table`); continue; }
    const far = Math.max(...now.map((n, i) => Math.abs(n - has[i])));
    if (far > NEAR) off++;
    console.log(far > NEAR ? `${line}   the table has [${has.join(', ')}]: ${far} points off, measure it into src/lib/logoFit.ts` : `${line}   as the table has it`);
  } catch (e) { off++; console.log(`${code}: ${e.message}`); }
}
console.log(off ? `${off} to look at` : 'every mark stands where the table says');
process.exit(off ? 1 : 0);
