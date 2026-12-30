// An NHL club's logo at its size (src/lib/logoFit.ts, docs/DEVELOPMENT.md §9.177). The NHL draws each mark in the middle
// of a wide sheet, so in a square it came out at six tenths of another league's. Its address is given the part of the
// sheet the mark stands in. This holds that every club of today has its part, that the part is on the sheet with room
// round the mark, that nothing but a club's logo of today is touched, and that the two places that draw a logo ask.
// And for what draws a logo itself, a shared picture's canvas and the Worker's cards: that the drawing is told the same
// part and a size of its shape, and that drawn the way the Worker draws it a round mark comes out round.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import satori from 'satori';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import { contain, cutClose, cutFit, cutSheet } from '../../src/lib/logoFit.ts';
import { NHL } from '../../src/data/crests/nhl.ts';
import { teamLogo } from '../../src/lib/format.ts';

const VIEW = /#svgView\(viewBox\((-?\d+),(-?\d+),(\d+),(\d+)\)\)$/;
const clubs = Object.keys(NHL);
assert.equal(clubs.length, 32);

const shapes = [];
for (const code of clubs) {
  const dark = cutClose(teamLogo(code)), light = cutClose(`https://assets.nhle.com/logos/nhl/svg/${code}_light.svg`);
  const d = VIEW.exec(dark), l = VIEW.exec(light);
  assert.ok(d && l, `${code} has no part of its sheet named`);
  assert.ok(dark.startsWith(`${teamLogo(code)}#`) && light.startsWith(`https://assets.nhle.com/logos/nhl/svg/${code}_light.svg#`), `${code}: the file asked for is the same one`);
  assert.equal(d[0], l[0], `${code}: one part for both grounds`);
  const [x, y, w, h] = d.slice(1).map(Number);
  // on the sheet, so nothing of a neighbour's or of nothing is shown, and no smaller than a mark can be
  assert.ok(x >= 0 && y >= 0 && x + w <= 960 && y + h <= 640, `${code}: ${d[0]} runs off the sheet`);
  assert.ok(w >= 400 && h >= 400, `${code}: ${d[0]} is too small to be a logo`);
  // the mark stands in the middle of its sheet, and so does the part
  assert.ok(Math.abs(x + w / 2 - 480) < 20 && Math.abs(y + h / 2 - 320) < 20, `${code}: ${d[0]} is off the middle`);
  // in a square the longer side is what fills it: every club's comes out the same
  shapes.push(Math.max(w, h));
  // asked twice it is still asked once
  assert.equal(cutClose(dark), dark);
}
// how much larger the mark is drawn than on its whole sheet, in a square: from a fifth again (the Kings, as wide as
// the sheet lets a mark be) to three quarters again (the Rangers' shield, the smallest on its sheet)
const gains = shapes.map((side) => 960 / side);
assert.ok(Math.min(...gains) > 1.15 && Math.max(...gains) < 1.8, `the gains run from ${Math.min(...gains).toFixed(2)} to ${Math.max(...gains).toFixed(2)}`);

// the league's own shield is as tall as its sheet, so the room round it is past the sheet's top and foot
assert.equal(cutClose('https://assets.nhle.com/logos/nhl/svg/NHL_light.svg'), 'https://assets.nhle.com/logos/nhl/svg/NHL_light.svg#svgView(viewBox(166,-32,629,704))');

// everything else is left as it came: another league's picture, an old season's logo, a second mark, a club nobody
// has measured (the App Store pictures' made-up ones), a picture through the Worker's door
for (const other of [
  '', 'https://a.espncdn.com/i/teamlogos/nfl/500/kc.png', 'https://a.espncdn.com/i/teamlogos/nhl/500/edm.png',
  'https://assets.nhle.com/logos/nhl/svg/TOR_19271928-19371938_light.svg', 'https://assets.nhle.com/logos/nhl/svg/EDM_secondary_dark.svg',
  'https://assets.nhle.com/logos/nhl/svg/HAR_light.svg', 'https://assets.nhle.com/logos/nhl/svg/ARI_dark.svg',
  'https://assets.nhle.com/mugs/nhl/20262027/EDM/8478402.png', 'https://app.superpoolsai.com/api/img?u=https%3A%2F%2Fassets.nhle.com%2Flogos%2Fnhl%2Fsvg%2FEDM_light.svg',
  'http://assets.nhle.com/logos/nhl/svg/EDM_light.svg', 'https://assets.nhle.com/logos/nhl/svg/EDM_light.svg#svgView(viewBox(0,0,10,10))',
]) assert.equal(cutClose(other), other, `${other} was changed`);
// an address with a question in it keeps it, ahead of the part
assert.ok(cutClose('https://assets.nhle.com/logos/nhl/svg/EDM_light.svg?v=2').startsWith('https://assets.nhle.com/logos/nhl/svg/EDM_light.svg?v=2#svgView('));

// a picture cut close fills its box: told to keep the sheet's shape, an iPhone draws the mark as small as before
assert.deepEqual(cutFit, { objectFit: 'fill' });

// the two places that draw a club's logo ask for it close, and give the picture its fit
const read = (f) => readFileSync(new URL(`../../src/components/${f}`, import.meta.url), 'utf8');
for (const f of ['ui.tsx', 'Crest.tsx']) {
  const code = read(f);
  assert.ok(/cutClose\(/.test(code) && /cutFit/.test(code), `${f} draws a logo without asking for it close`);
}
// and a watermark, the faint mark behind a card, keeps the sheet's room round it in both
assert.ok(/size >= 120 \? whole : cutClose\(whole\)/.test(read('ui.tsx')));
assert.ok(/size < 120 \? cutClose\(own\) : own/.test(read('Crest.tsx')));

// What draws a logo itself (a shared picture's canvas, the Worker's cards) is handed the drawing: it is told its mark's
// part, the same one the address names, and a size of that shape. Stand-ins for the NHL's files: the sheet, no size.
const sheet = (ink, root = 'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 640"') => `<?xml version="1.0" encoding="UTF-8"?>\n<!-- a club's mark -->\n<svg ${root}><g id="mark">${ink}</g></svg>\n`;
const ROUND = '<circle cx="479.5" cy="319.5" r="282" fill="#f00"/>', WIDE = '<rect x="119" y="90" width="722" height="460" fill="#f00"/>';   // the Oilers' place on the sheet, and the Kings'
const rootOf = (svg) => /<svg\b[^>]*>/.exec(svg)[0];
for (const code of [...clubs, 'NHL']) {
  const url = `https://assets.nhle.com/logos/nhl/svg/${code}_dark.svg`, [x, y, w, h] = VIEW.exec(cutClose(url)).slice(1).map(Number);
  const cut = cutSheet(sheet(ROUND), url);
  assert.equal(rootOf(cut), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}">`, `${code}: the drawing and the address name one part`);
  // nothing but the opening of the drawing is touched
  assert.equal(cut.replace(rootOf(cut), ''), sheet(ROUND).replace(rootOf(sheet(ROUND)), ''));
  assert.equal(cutSheet(cut, url), cut, `${code}: cut twice it is cut once`);
}
{
  const edm = 'https://assets.nhle.com/logos/nhl/svg/EDM_light.svg';
  // a size or a fit the drawing said for itself gives way, in either kind of quotes, and a drawing that closes itself still does
  assert.equal(rootOf(cutSheet(sheet(ROUND, `xmlns='http://www.w3.org/2000/svg' width="100%" height='640' preserveAspectRatio="none" viewBox='0,0,960,640' stroke-width="2"`), edm)),
    `<svg xmlns='http://www.w3.org/2000/svg' stroke-width="2" viewBox="170 10 620 620" width="620" height="620">`);
  assert.equal(cutSheet('<svg viewBox="0 0 960 640"/>', edm), '<svg viewBox="170 10 620 620" width="620" height="620"/>');
  // a club we haven't measured keeps its sheet and is told the sheet's size, so nothing stretches it
  for (const url of ['https://assets.nhle.com/logos/nhl/svg/HAR_light.svg', 'https://assets.nhle.com/logos/nhl/svg/EDM_secondary_dark.svg', 'https://example.com/EDM_light.svg'])
    assert.equal(rootOf(cutSheet(sheet(ROUND), url)), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 640" width="960" height="640">', url);
  // on another sheet the table's numbers mean nothing: the drawing keeps its own view
  assert.equal(rootOf(cutSheet(sheet(ROUND, 'viewBox="0 0 500 500"'), edm)), '<svg viewBox="0 0 500 500" width="500" height="500">');
  assert.equal(rootOf(cutSheet(sheet(ROUND, 'viewBox="-10 -20 300.5 150"'), edm)), '<svg viewBox="-10 -20 300.5 150" width="300.5" height="150">');
  // with no view to read, or nothing drawn at all, it comes back as it came
  for (const odd of ['', 'not found', '<html><body>no</body></html>', '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>', '<svg viewBox="0 0 0 0"/>', '<svg viewBox="0 0 960"/>'])
    assert.equal(cutSheet(odd, edm), odd);
}

// a picture in a box at its own shape, in the middle; one whose shape isn't known takes the box, as it always did
assert.deepEqual(contain(620, 620, 86, 86, 104, 104), [86, 86, 104, 104]);
assert.deepEqual(contain(800, 400, 0, 0, 100, 100), [0, 25, 100, 50]);
assert.deepEqual(contain(300, 600, 10, 20, 100, 100), [35, 20, 50, 100]);
assert.deepEqual(contain(50, 25, 0, 0, 200, 200), [0, 50, 200, 100], 'a small picture is drawn up to its box');
for (const [w, h] of [[0, 0], [0, 150], [NaN, 10], [undefined, undefined]]) assert.deepEqual(contain(w, h, 5, 6, 70, 80), [5, 6, 70, 80]);

// Drawn the way the Worker draws a link's picture (satori, then resvg): where the ink comes out in a square of 380
await initWasm(readFileSync(new URL('../../node_modules/@resvg/resvg-wasm/index_bg.wasm', import.meta.url)));
const inter = { name: 'Inter', data: readFileSync(new URL('../../worker/fonts/inter-500.ttf', import.meta.url)), weight: 500, style: 'normal' };
async function drawn(svg, style) {
  const src = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  const card = await satori({ type: 'div', props: { style: { display: 'flex', width: 380, height: 380, background: '#fff' }, children: [{ type: 'img', props: { src, width: 380, height: 380, style } }] } }, { width: 380, height: 380, fonts: [inter] });
  const { pixels, width, height } = new Resvg(card).render();
  let l = 1e9, t = 1e9, r = -1, b = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const o = (y * width + x) * 4; if (pixels[o] > 200 && pixels[o + 1] < 80) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); } }
  return { wide: r - l + 1, tall: b - t + 1, left: l, top: t };
}
const fans = readFileSync(new URL('../../worker/fans.ts', import.meta.url), 'utf8');
const fit = /const LOGO_FIT = (\{[^}]*\}) as const;/.exec(fans);
assert.ok(fit, 'the Worker’s cards no longer say how a logo fits its square');
const LOGO_FIT = Function(`return ${fit[1]}`)();
{
  // as it was: the sheet as it came, stretched to the square, a round mark half again as tall as it is wide
  const was = await drawn(sheet(ROUND), {});
  assert.ok(was.tall / was.wide > 1.45 && was.tall / was.wide < 1.55, `the measure can't see a stretched mark: ${was.wide} by ${was.tall}`);
  // now: round, in the middle, and as large as its square lets it be with its air round it
  const round = await drawn(cutSheet(sheet(ROUND), 'https://assets.nhle.com/logos/nhl/svg/EDM_dark.svg'), LOGO_FIT);
  assert.ok(Math.abs(round.wide - round.tall) <= 1, `a round mark came out ${round.wide} by ${round.tall}`);
  assert.ok(round.wide >= 340 && round.wide <= 350 && Math.abs(round.left - round.top) <= 1 && Math.abs(round.left - (380 - round.wide) / 2) <= 1, JSON.stringify(round));
  // a wide mark is as wide as its square and keeps its own shape (722 by 460)
  const wide = await drawn(cutSheet(sheet(WIDE), 'https://assets.nhle.com/logos/nhl/svg/LAK_dark.svg'), LOGO_FIT);
  assert.ok(wide.wide >= 340 && Math.abs(wide.wide / wide.tall - 722 / 460) < 0.02, JSON.stringify(wide));
  // and the fit alone is not enough for a square: cut close with no fit said, a wide mark is pulled tall again
  const pulled = await drawn(cutSheet(sheet(WIDE), 'https://assets.nhle.com/logos/nhl/svg/LAK_dark.svg'), {});
  assert.ok(pulled.wide / pulled.tall < 1.2, JSON.stringify(pulled));
  // a club we haven't measured: small in its sheet as on a page, and never stretched
  const whole = await drawn(cutSheet(sheet(ROUND), 'https://assets.nhle.com/logos/nhl/svg/HAR_dark.svg'), LOGO_FIT);
  assert.ok(Math.abs(whole.wide - whole.tall) <= 1 && whole.wide > 215 && whole.wide < 230, JSON.stringify(whole));
}
// both of the Worker's logos are cut and carry the fit, and a shared picture's canvas draws no logo but through `contain`
assert.ok(/cutSheet\(await r\.text\(\), url\)/.test(fans));
assert.equal((fans.match(/src: o\.logo,[^\n]*?\.\.\.LOGO_FIT/g) ?? []).length, 2);
assert.equal((fans.match(/src: o\.logo/g) ?? []).length, 2);
const cards = readFileSync(new URL('../../src/lib/fanCards.ts', import.meta.url), 'utf8');
assert.ok(/cutSheet\(svg, url\)/.test(cards));
assert.deepEqual(cards.match(/ctx\.drawImage\([^)]*\)/g), ['ctx.drawImage(img, ...contain(img.naturalWidth, img.naturalHeight, x, y, side, side)'], 'a picture is drawn onto a shared card without its shape being kept');
assert.equal((cards.match(/drawIn\(ctx, /g) ?? []).length, 3);

console.log('logo fit: ok');
