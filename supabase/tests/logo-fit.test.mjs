// An NHL club's logo at its size (src/lib/logoFit.ts, docs/DEVELOPMENT.md §9.177). The NHL draws each mark in the middle
// of a wide sheet, so in a square it came out at six tenths of another league's. Its address is given the part of the
// sheet the mark stands in. This holds that every club of today has its part, that the part is on the sheet with room
// round the mark, that nothing but a club's logo of today is touched, and that the two places that draw a logo ask.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cutClose, cutFit } from '../../src/lib/logoFit.ts';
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

console.log('logo fit: ok');
