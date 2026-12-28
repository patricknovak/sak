// Words anyone can read (docs/DEVELOPMENT.md §9.151): 4.5 to 1 against what they are written on, WCAG's line for small
// words, whatever colour a team, a club or a league brings. A name in the team's colour is lifted until it reads on the
// lightest card, a chat bubble keeps its colour and picks its ink, and a club's button is the club's own colour.
import assert from 'node:assert/strict';
import { CLUB_COLORS, LEAGUE_COLORS, clubTheme, clubVars, fillOf, leagueTheme, sportTheme } from '../../src/data/clubColors.ts';
import { HUES } from '../../src/data/clubHues.ts';
import { bright, bubble, readable, signed, withSign } from '../../src/lib/format.ts';

const rgb = (c) => (c[0] === '#' ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : c.match(/\d+/g).slice(0, 3).map(Number));
const against = (a, b) => { const [x, y] = [bright(rgb(a)), bright(rgb(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const reads = (words, ground, what) => assert.ok(against(words, ground) >= 4.45, `${what}: ${words} on ${ground} is ${against(words, ground).toFixed(2)} to 1`);
const CARD = '#182240';   // --color-boards, the lightest card a name stands on

// every hue, from nearly black to nearly white, and the colours of every club we know
const wheel = [];
for (let h = 0; h < 360; h += 12) for (const s of [0, 0.4, 1]) for (const l of [0.04, 0.15, 0.3, 0.5, 0.7, 0.95]) {
  const at = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  wheel.push(`#${at(0)}${at(8)}${at(4)}`);
}
const clubs = Object.values(HUES).flatMap((rows) => [...rows.matchAll(/:([0-9A-F]{6})/g)].map((m) => `#${m[1]}`));
assert.ok(clubs.length > 100, 'the clubs’ colours are read');

for (const c of [...wheel, ...clubs]) {
  reads(readable(c), CARD, `a name in ${c}`);
  const b = bubble(c), ends = b.background.match(/rgb\([^)]+\)/g);
  assert.equal(ends.length, 2);
  for (const end of ends) reads(b.ink, end, `a bubble in ${c}`);
  const f = fillOf(c);
  reads(f.ink, `rgb(${f.fill})`, `a button in ${c}`);
}
assert.equal(readable('#4cc3ff'), '#4cc3ff', 'a colour that reads as it is stays as it is');
assert.equal(bubble(null).background, bubble('#2f6fed').background, 'a team with no colour gets the blue');

// a club's fan zone: its words, and the button in the colour it wears
for (const [code, { accent }] of Object.entries(CLUB_COLORS)) {
  const t = clubTheme(code), v = clubVars(code);
  reads(t.primary, CARD, `${code}'s words`);
  assert.match(t.primary, /^#[0-9a-f]{6}$/i, 'the shared pictures are given a hex');
  assert.equal(t.own, accent);
  reads(v['--club-ink'], `rgb(${v['--club-fill']})`, `${code}'s button`);
}
for (const league of Object.keys(LEAGUE_COLORS)) reads(leagueTheme(league).primary, CARD, `${league}'s words`);
assert.equal(fillOf('#C8102E').fill, '200 16 46', 'Calgary’s button is Calgary’s red');
assert.equal(clubTheme('EDM', { primary: '#003087', secondary: '#111111' }).own, '#003087', 'a club’s lore can bring its own colours');
assert.equal(sportTheme('#000000', '#97233F').own, '#97233F', 'a black leads nowhere: the other colour does');

// a figure that wears its sign takes it from what is shown, so nothing reads "−0" or "+0.0"
assert.deepEqual([signed(0.04), signed(-0.04), signed(0), signed(-1.25), signed(3), signed(-0.4, 0), signed(12.345, 2)], ['0.0', '0.0', '0.0', '−1.3', '+3.0', '0', '+12.35']);
const pct = withSign((v) => `${Math.round(v * 100)}%`);
assert.deepEqual([pct(0.002), pct(-0.002), pct(0.11), pct(-0.2)], ['0%', '0%', '+11%', '−20%']);

console.log('words that read: ok');
