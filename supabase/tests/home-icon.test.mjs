// The site's own icon (src/lib/homeIcon.ts, docs/DEVELOPMENT.md §9.144): the tab, a phone's Home Screen, an installed copy
// and a web alert open on the Super Pools mark, and only the founding league swaps in its crest. Every file named is
// there, at the size it says it is. After changing the mark: node scripts/app-icons.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { homeIcon, PRODUCT_ICON } from '../../src/lib/homeIcon.ts';

const pub = (f) => readFileSync(new URL(`../../public/${f}`, import.meta.url));
const size = (f) => { const b = pub(f); assert.equal(b.toString('latin1', 1, 4), 'PNG', f); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; };

// the page as it arrives, before any league is known
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
assert.equal(html.match(/<link rel="icon" href="([^"]+)"/)?.[1], PRODUCT_ICON.tab);
assert.equal(html.match(/<link rel="apple-touch-icon" href="([^"]+)"/)?.[1], PRODUCT_ICON.home);
assert.equal(size(PRODUCT_ICON.home), '180x180');
assert.equal(pub(PRODUCT_ICON.tab).toString(), readFileSync(new URL('../../landing/icon.svg', import.meta.url), 'utf8'), 'the tab wears the same mark as superpoolsai.com');

// an installed copy: every size it lists, one of them safe to cut to any shape, and nothing of SaK's
const m = JSON.parse(pub('manifest.webmanifest').toString());
const icons = [...m.icons, ...m.shortcuts.flatMap((s) => s.icons)];
for (const i of icons) {
  assert.ok(!/^(\.\/)?icon[-.]/.test(i.src), `${i.src} is SaK's crest`);
  if (i.type === 'image/png') assert.equal(size(i.src), i.sizes, i.src);
}
assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
assert.ok(m.icons.some((i) => i.sizes === '512x512' && !i.purpose));

// the founding league keeps its crest; a pool, a new league and nobody signed in have the product's
assert.deepEqual([homeIcon(1).tab, homeIcon(1).home], ['./icon.svg', './icon-192.png']);
assert.equal(size(homeIcon(1).home), '192x192');
for (const id of [2, 14, null, undefined]) assert.equal(homeIcon(id), PRODUCT_ICON);
// the push function names that same crest for that same league, and no other
const push = readFileSync(new URL('../functions/push/index.ts', import.meta.url), 'utf8');
assert.match(push, new RegExp(`l\\?\\.id === 1 \\? \\{ icon: '${homeIcon(1).home.replaceAll('.', '\\.')}' \\} : \\{\\}`));
// the iPhone's layered icon is the same mark at sixteen times the size, and has every layer it names
const inApp = (f) => new URL(`../../ios/App/App/AppIcon.icon/${f}`, import.meta.url), mark = pub(PRODUCT_ICON.tab).toString();
const named = JSON.parse(readFileSync(inApp('icon.json'), 'utf8')).groups.flatMap((g) => g.layers.map((l) => l['image-name']));
assert.deepEqual([...named].sort(), readdirSync(inApp('Assets')).sort());
const layer = (n) => readFileSync(inApp(`Assets/${named.find((f) => f.includes(n))}`), 'utf8');
const [, r, wide] = mark.match(/r="([\d.]+)" fill="none" stroke="url\(#gold\)" stroke-width="([\d.]+)"/).map(Number), dot = Number(mark.match(/r="([\d.]+)" fill="url\(#gold\)"/)[1]);
for (const radius of [r + wide / 2, r - wide / 2]) assert.match(layer('ring'), new RegExp(`a${radius * 16} ${radius * 16} `), `the ring at ${radius}`);
assert.match(layer('puck'), new RegExp(`a${dot * 16} ${dot * 16} `));
// the mark the page opens on, and the one on the app's own pages and the lock's cover, are that drawing in those colours (§9.167)
const brand = readFileSync(new URL('../../src/components/Brand.tsx', import.meta.url), 'utf8');
for (const [name, at] of [['index.html', html], ['Brand.tsx', brand]]) {
  assert.ok(at.includes(mark.match(/<path fill="#fff" d="[^"]+"/)[0]), `${name} draws other marks`);
  assert.match(at, new RegExp(`r="${r}" fill="none" stroke=\\S+ stroke-?[wW]idth="${wide}"`), `${name} draws another ring`);
  for (const id of ['gold', 'ice']) for (const [, c] of mark.match(new RegExp(`<linearGradient id="${id}".*?</linearGradient>`))[0].matchAll(/stop-color="(#\w+)"/g)) assert.ok(at.includes(c), `${name} has no ${c}`);
}
console.log('home-icon: ok');
