// Our own crests (docs/DEVELOPMENT.md §9.144): the store app never shows a club's own logo (Apple's 5.2.1), so every club
// in the four big leagues has a crest of ours, no two in a league can be taken for each other, and none asks an outside
// address for anything.
import assert from 'node:assert/strict';
import { artFor, contrast, crestSvg, plainName, sportOf, symbolSvg } from '../../src/lib/crest.ts';
import { LETTERS, MLB, MOTIFS, NBA, NFL, NHL, SOCCER } from '../../src/data/crestArt.ts';
import { NHL_TEAMS, NHL_COLORS, clubGlow, gameLine, onClub, stop, versus } from '../../src/lib/format.ts';

const TABLES = { nhl: NHL, nfl: NFL, nba: NBA, mlb: MLB };
const COUNT = { nhl: 32, nfl: 32, nba: 30, mlb: 30 };

// every club has its own: the right number in each league, every hockey club the store knows among them
for (const [sport, table] of Object.entries(TABLES)) assert.equal(Object.keys(table).length, COUNT[sport], `${sport} clubs`);
for (const abbr of Object.keys(NHL_TEAMS)) assert.ok(artFor({ sport: 'nhl', short: abbr }).motif, `${abbr} has no crest of its own`);

for (const [sport, table] of Object.entries(TABLES)) {
  const seen = new Map();
  for (const [short, art] of Object.entries(table)) {
    const a = artFor({ sport, short });
    const at = `${sport} ${short}`;
    assert.ok(MOTIFS[art[0]], `${at}: no drawing called ${art[0]}`);
    // no two clubs in a league share a symbol on the same colour
    const look = `${art[0]} ${a.field}`;
    assert.ok(!seen.has(look), `${at} looks like ${seen.get(look)}`);
    seen.set(look, short);
    // the letters read on their band and the symbol on its field
    assert.ok(contrast(a.band, a.letters) >= 3, `${at}: letters ${a.letters} on ${a.band} is ${contrast(a.band, a.letters).toFixed(1)}`);
    assert.ok(contrast(a.field, a.ink) >= 3, `${at}: symbol ${a.ink} on ${a.field} is ${contrast(a.field, a.ink).toFixed(1)}`);
    // its edge stands off the app's night-coloured pages
    assert.ok(contrast(a.rim, '#05080F') >= 2.4, `${at}: rim ${a.rim} is lost on a dark page`);
    for (const ch of a.word) assert.ok(LETTERS[ch], `${at}: no letter ${ch}`);
    for (const svg of [crestSvg({ sport, short }), crestSvg({ sport, short }, true), symbolSvg({ sport, short })]) {
      assert.ok(svg.startsWith('<svg'), at);
      // drawn, never typed or fetched: no font, no picture, no address but the svg's own name
      assert.ok(!/<text|<image|<use|href|url\((?!#)|font/.test(svg), `${at} asks for something from outside`);
      assert.equal(svg.replace("http://www.w3.org/2000/svg", '').includes('http'), false, at);
      assert.ok(svg.length < 12_000, `${at} is ${svg.length} characters`);
      assert.ok(!/NaN|undefined/.test(svg), `${at} is broken`);
    }
  }
}

// soccer goes by the club's name, whatever a feed adds to it, in its own shirt
assert.ok(Object.keys(SOCCER).length >= 90);
assert.equal(plainName('AFC Bournemouth'), plainName('Bournemouth'));
for (const [name, s] of Object.entries(SOCCER)) {
  assert.equal(plainName(name), name, `${name} isn't written the way it is looked up`);
  assert.ok(contrast(s[3], s[4]) >= 3, `${name}: letters on the band`);
  const svg = crestSvg({ sport: 'soccer', name, short: name.slice(0, 3) });
  assert.ok(!/NaN|undefined|<text/.test(svg), name);
}

// a club we have no drawing for: its feed's colour and its letters, never a guess
const stranger = artFor({ sport: 'nfl', short: 'XYZ', color: '#123456' });
assert.deepEqual([stranger.motif, stranger.field, stranger.word], [undefined, '#123456', 'XYZ']);
assert.equal(artFor({ short: 'QQQ' }).field, '#1B2A4F');
assert.doesNotThrow(() => crestSvg({}));

// which sport a club plays is read from its logo's address, and a feed's other letters find the same club
assert.equal(sportOf({ logo: 'https://a.espncdn.com/i/teamlogos/nfl/500/kc.png' }), 'nfl');
assert.equal(sportOf({ logo: 'https://assets.nhle.com/logos/nhl/svg/EDM_light.svg' }), 'nhl');
assert.equal(artFor({ sport: 'nhl', short: 'NJ' }).motif, artFor({ sport: 'nhl', short: 'NJD' }).motif);
assert.equal(artFor({ sport: 'mlb', short: 'ARI' }).word, 'AZ');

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
