// Our own crests (docs/DEVELOPMENT.md §9.144): every club in the four big leagues has an emblem of ours and every soccer
// club its shirt. They stand in when a club's own logo doesn't come, and are the way back if the store app may not show
// the logos (§9.177). No two in a league are the same drawing, none spells anything, none is cut off at its edge, and
// none asks an outside address for anything.
import assert from 'node:assert/strict';
import { artFor, crestSvg, SMALL, symbolSvg } from '../../src/lib/crest.ts';
import { contrast, emblem } from '../../src/lib/crestKit.ts';
import { LEAGUES } from '../../src/data/crests/leagues.ts';
import { MLB } from '../../src/data/crests/mlb.ts';
import { NBA } from '../../src/data/crests/nba.ts';
import { NFL } from '../../src/data/crests/nfl.ts';
import { NHL } from '../../src/data/crests/nhl.ts';
import { shirt, SOCCER } from '../../src/data/crests/soccer.ts';
import { HUES } from '../../src/data/clubHues.ts';
import { darkLogo, hueOf, plainName, sportOf } from '../../src/lib/clubOf.ts';
import { NHL_TEAMS, NHL_COLORS, clubGlow, gameLine, onClub, stop, versus } from '../../src/lib/format.ts';

const TABLES = { nhl: NHL, nfl: NFL, nba: NBA, mlb: MLB };
const COUNT = { nhl: 32, nfl: 32, nba: 30, mlb: 30 };
const HEX = /^#[0-9A-F]{6}$/i;
const NIGHT = '#05080F'; // the app's pages

// drawn, never typed or fetched: no font, no picture, no address but the svg's own name and the outline it lays twice
function drawn(svg, at) {
  assert.ok(svg.startsWith('<svg'), at);
  const own = svg.replace('http://www.w3.org/2000/svg', '').replaceAll("href='#o'", '');
  assert.ok(!/<text|<image|<style|href|url\(|font|http/.test(own), `${at} asks for something from outside`);
  assert.ok(!/NaN|undefined|null/.test(svg), `${at} is broken`);
  assert.ok(svg.length < 20_000, `${at} is ${svg.length} characters`);
}
// how far the emblem's outline reaches, its curves followed and its two lines (4.9 points) added
function reach(svg) {
  const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  const put = (p, by) => [0, 1].forEach((k) => { lo[k] = Math.min(lo[k], p[k] - by); hi[k] = Math.max(hi[k], p[k] + by); });
  const walk = (d, by, over) => {
    let cur;
    for (const [, c, a] of d.matchAll(/([MLC])([^MLCZ]*)/g)) {
      const n = (a.match(/-?\d*\.?\d+/g) ?? []).map(Number).map((v, i) => (over && i % 2 === 0 ? 100 - v : v));
      const ps = [cur, ...Array.from({ length: n.length / 2 }, (_, i) => [n[2 * i], n[2 * i + 1]])];
      if (c === 'C') for (let i = 1; i <= 12; i++) {
        const t = i / 12, u = 1 - t;
        put([0, 1].map((k) => u ** 3 * ps[0][k] + 3 * u * u * t * ps[1][k] + 3 * u * t * t * ps[2][k] + t ** 3 * ps[3][k]), by);
      } else put(ps[1], by);
      cur = ps[ps.length - 1];
    }
  };
  for (const [, d] of /<defs>(.*?)<\/defs>/.exec(svg)[1].matchAll(/d='([^']+)'/g)) walk(d, 4.9);
  for (const [, path] of /<\/defs><g [^>]*>(.*?)<\/g>/.exec(svg)[1].matchAll(/<path ([^>]+)\/>/g)) walk(/ d='([^']+)'/.exec(path)[1], Number(/stroke-width='([^']+)'/.exec(path)[1]) / 2, path.includes('matrix'));
  return [lo, hi];
}
function sound(e, at) {
  // it is painted in colours it has, and its pale line stands off the app's night-coloured pages
  for (const [paint] of e.parts) assert.match(e.pal[paint] ?? paint, HEX, `${at}: no colour called ${paint}`);
  assert.ok(contrast(e.rim ?? '#FFFFFF', NIGHT) >= 2.4, `${at}: its outline is lost on a dark page`);
  // all of it is inside its square, and it isn't small in it (scripts/crests.mjs fit, after a change to a drawing)
  const [lo, hi] = reach(emblem(e)), [x, y, size] = e.box;
  assert.ok(lo[0] >= x && lo[1] >= y && hi[0] <= x + size && hi[1] <= y + size, `${at} is cut off: it reaches ${lo} to ${hi}, and its box is ${e.box}`);
  assert.ok(Math.max(hi[0] - lo[0], hi[1] - lo[1]) >= size * 0.8, `${at} is lost in a box of ${e.box}`);
}

// every club has its own: the right number in each league, every hockey club the store knows among them
for (const [sport, table] of Object.entries(TABLES)) assert.equal(Object.keys(table).length, COUNT[sport], `${sport} clubs`);
for (const abbr of Object.keys(NHL_TEAMS)) assert.ok(NHL[abbr], `${abbr} has no crest of its own`);

for (const [sport, table] of Object.entries(TABLES)) {
  const seen = new Map();
  for (const [short, e] of Object.entries(table)) {
    const at = `${sport} ${short}`, look = JSON.stringify(e.parts);
    assert.equal(artFor({ sport, short }), e, `${at} is drawn as something else`);
    assert.ok(!seen.has(look), `${at} is the same drawing as ${seen.get(look)}`);
    seen.set(look, short);
    // a club's letters are half its mark, so an emblem of ours never has any
    assert.equal(e.word, undefined, `${at} has letters on it`);
    sound(e, at);
    for (const svg of [crestSvg({ sport, short }), crestSvg({ sport, short }, true), symbolSvg({ sport, short })]) drawn(svg, at);
  }
}
// a page about a whole league has that league's own mark of ours, whatever sport the page says
for (const [short, e] of Object.entries(LEAGUES)) {
  sound(e, short);
  assert.equal(e.word, undefined, `${short}'s mark has letters on it`);
  assert.equal(artFor({ sport: 'nhl', short }), e);
  for (const svg of [crestSvg({ short }), symbolSvg({ short })]) drawn(svg, short);
}

// soccer goes by the club's name, whatever a feed adds to it, in its own shirt with the feed's letters on the chest
assert.ok(Object.keys(SOCCER).length >= 130);
assert.equal(plainName('AFC Bournemouth'), plainName('Bournemouth'));
for (const [name, s] of Object.entries(SOCCER)) {
  assert.equal(plainName(name), name, `${name} isn't written the way it is looked up`);
  const club = { sport: 'soccer', name, short: name.replace(/ /g, '').slice(0, 3) }, e = artFor(club);
  sound(e, name);
  assert.equal(e.word.at.length, 3, `${name}: its letters`);
  assert.ok(contrast(e.word.ink, e.word.line) >= 3, `${name}: letters ${e.word.ink} on ${e.word.line} is ${contrast(e.word.ink, e.word.line).toFixed(1)}`);
  // small, the shirt alone: the name is beside it
  assert.equal(artFor(club, true).word, undefined, name);
  for (const svg of [crestSvg(club), crestSvg(club, true), symbolSvg(club)]) drawn(svg, name);
}

// every club has one colour to draw beside or behind it, since the feeds that fill `clubs` send none: it is close to one of
// its own crest's, and only a club that plays in black, white and silver comes out grey
const hsl = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2;
  return [d === 0 ? 0 : 60 * (hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4), d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)), l]; };
const colourful = (hex) => { const [, s, l] = hsl(hex); return s >= 0.25 && l >= 0.07 && l <= 0.9; };
const GREY = ['nhl LAK', 'nfl LV', 'nba BKN', 'nba SA', 'mlb CWS', 'fulham', 'newcastle united', 'juventus'];
const ownColour = (at, hue, crest) => {
  assert.match(hue ?? '', /^#[0-9A-F]{6}$/i, `${at} has no colour`);
  assert.equal(!colourful(hue), GREY.includes(at), `${at} is ${hue}`);
  if (GREY.includes(at)) return;
  const apart = Math.min(...crest.filter(colourful).map((c) => { const gap = Math.abs(hsl(c)[0] - hsl(hue)[0]); return Math.min(gap, 360 - gap); }));
  assert.ok(apart <= 25, `${at}: ${hue} is no colour of its crest's (${crest})`);
};
for (const [sport, table] of Object.entries(TABLES)) for (const [short, e] of Object.entries(table)) ownColour(`${sport} ${short}`, hueOf({ sport, short }), Object.values(e.pal));
for (const [name, s] of Object.entries(SOCCER)) ownColour(name, hueOf({ sport: 'soccer', name }), [...Object.values(shirt(s, '').pal), s.ink ?? '#FFFFFF']);
for (const sport of Object.keys(HUES)) assert.equal(HUES[sport].trim().split(/\s+/).length, Object.keys(TABLES[sport] ?? SOCCER).length, `${sport}: a colour for a club that has no crest`);
// as our `clubs` table has them: a logo's address and no colour; one with its own keeps it; one nobody knows has none
assert.equal(hueOf({ short: 'KC', name: 'Kansas City Chiefs', color: null, logo: 'https://a.espncdn.com/i/teamlogos/nfl/500/kc.png' }), '#E31837');
assert.equal(hueOf({ short: 'LA', name: 'Los Angeles Kings', color: null, logo: 'https://a.espncdn.com/i/teamlogos/nhl/500/la.png' }), NHL_COLORS.LAK);
// the website's own logos: the one ESPN draws for a dark page, from either of its two addresses; anything else as it came
const espn = 'https://a.espncdn.com/i/teamlogos/';
assert.equal(darkLogo(`${espn}nfl/500/scoreboard/nyg.png`), `${espn}nfl/500-dark/scoreboard/nyg.png`);
assert.equal(darkLogo(`${espn}soccer/500/367.png`), `${espn}soccer/500-dark/367.png`);
for (const u of [`${espn}countries/500/usa.png`, `${espn}leagues/500-dark/nfl.png`, 'https://assets.nhle.com/logos/nhl/svg/TBL_dark.svg', 'https://www.mlbstatic.com/team-logos/team-cap-on-dark/147.svg']) assert.equal(darkLogo(u), u);
assert.equal(darkLogo(null), null);
assert.equal(hueOf({ short: 'MNC', name: 'Manchester City', color: null, logo: 'https://a.espncdn.com/i/teamlogos/soccer/500/382.png' }), '#6CABDD');
assert.equal(hueOf({ short: 'TB', color: '#38bdf8', logo: 'https://www.mlbstatic.com/team-logos/team-cap-on-dark/139.svg' }), '#38bdf8');
assert.deepEqual([hueOf(null), hueOf({}), hueOf({ short: 'TBD A', name: 'TBD Away', logo: null })], [null, null, null]);

// a club we have no drawing for: a cut stone in its feed's colour with its letters, one of them when it is small, or a plain
// shirt; never a guess at anybody's colours
const stranger = artFor({ sport: 'nfl', short: 'XYZ', color: '#123456' });
assert.deepEqual([stranger.pal, stranger.word.at.length], [{ f: '#123456' }, 3]);
assert.equal(artFor({ sport: 'nfl', short: 'XYZ', color: '123456' }, true).word.at.length, 1);
assert.deepEqual(artFor({ short: 'QQQ' }).pal, { f: '#1B2A4F' });
assert.equal(artFor({ sport: 'soccer', name: 'Nobody City', short: 'NYC', color: '#F5E050' }).pal.b, '#F5E050');
for (const c of [{}, { short: 'XYZ', color: '#FFFFFF' }, { sport: 'soccer' }, { sport: 'soccer', name: 'Nobody City', color: 'red' }]) for (const px of [SMALL - 1, SMALL]) drawn(crestSvg(c, px < SMALL), JSON.stringify(c));
for (const c of [{ short: 'XYZ' }, { sport: 'soccer', name: 'Nobody City', short: 'NYC' }]) sound(artFor(c), JSON.stringify(c));

// which sport a club plays is read from its logo's address, and a feed's other letters find the same club
assert.equal(sportOf({ logo: 'https://a.espncdn.com/i/teamlogos/nfl/500/kc.png' }), 'nfl');
assert.equal(sportOf({ logo: 'https://assets.nhle.com/logos/nhl/svg/EDM_light.svg' }), 'nhl');
assert.equal(artFor({ sport: 'nhl', short: 'NJ' }), NHL.NJD);
assert.equal(artFor({ sport: 'mlb', short: 'ARI' }), MLB.AZ);

// two clubs in one bar are always told apart: both navy, both red, both black, and a pair that already differs
const pairs = [['#002a5c', '#0a2343'], ['#aa0000', '#bd1c36'], ['#000000', '#a5acaf'], ['#0080c6', '#fb4f14']];
for (const [a, b] of pairs) { const [x, y] = versus(a, b); assert.notEqual(x, y); }
assert.equal(versus('#002a5c', '#0a2343')[1], '#cbd5e1');
assert.notEqual(versus('#0080c6', '#fb4f14')[1], '#cbd5e1');
// a club's colour behind a card is never as dark as the card, nor a glare
for (const abbr of Object.keys(NHL_COLORS)) {
  const l = Number(/ (\d+)%\)$/.exec(clubGlow(abbr))[1]);
  assert.ok(l >= 34 && l <= 50, `${abbr} glows at ${l}`);
}
assert.equal(onClub('#ffb612'), '#0b1220');
assert.equal(onClub('#002a5c'), '#fff');

// a time at the end of a sentence: a Canadian phone's "p.m." has its full stop already
assert.equal(stop('7:30 p.m.'), '7:30 p.m.');
assert.equal(stop('7:30 PM'), '7:30 PM.');

// one night in a log reads in the same order whatever order the feed sent it in
assert.deepEqual(gameLine({ blk: 1, a: 1, pts: 2, g: 1, pm: -2, fol: 8, fow: 5, sog: 4, sa: 9 }), ['1 G', '1 A', '\u22122', '4 SOG', '1 BLK', '5 of 13 FO']);
assert.deepEqual(gameLine({ w: 1, sv: 31, sa: 33, ga: 2 }), ['W', '31 SV', '2 GA']);
assert.deepEqual(gameLine({}), []);

console.log('crests, club colours and game lines: ok');
