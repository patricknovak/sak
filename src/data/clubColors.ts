// Every NHL club's colours for its fan zone (25 October 2026: the fan zones opened to all 32 clubs). `accent` is the
// club's own colour that reads best on the site's dark ground (a navy club's lighter blue is drawn lighter still by
// clubTheme), `deep` its darkest colour, which the hero's gradient starts from; a club with no dark colour of its own
// gets its accent darkened. A club with lore (src/data/clubHistory.ts) keeps the colours written there.
import type { CSSProperties } from 'react';
import { bright, readable } from '../lib/format.ts';

export const CLUB_COLORS: Record<string, { accent: string; deep?: string }> = {
  ANA: { accent: '#F47A38', deep: '#111111' },
  BOS: { accent: '#FFB81C', deep: '#111111' },
  BUF: { accent: '#FFB81C', deep: '#003087' },
  CAR: { accent: '#CE1126', deep: '#111111' },
  CBJ: { accent: '#CE1126', deep: '#002654' },
  CGY: { accent: '#C8102E', deep: '#111111' },
  CHI: { accent: '#CF0A2C', deep: '#111111' },
  COL: { accent: '#236192', deep: '#6F263D' },
  DAL: { accent: '#006847', deep: '#111111' },
  DET: { accent: '#CE1126' },
  EDM: { accent: '#FF4C00', deep: '#041E42' },
  FLA: { accent: '#C8102E', deep: '#041E42' },
  LAK: { accent: '#A2AAAD', deep: '#111111' },
  MIN: { accent: '#EAAA00', deep: '#154734' },
  MTL: { accent: '#AF1E2D', deep: '#192168' },
  NJD: { accent: '#CE1126', deep: '#111111' },
  NSH: { accent: '#FFB81C', deep: '#041E42' },
  NYI: { accent: '#F47D30', deep: '#00539B' },
  NYR: { accent: '#0038A8' },
  OTT: { accent: '#C52032', deep: '#111111' },
  PHI: { accent: '#F74902', deep: '#111111' },
  PIT: { accent: '#FCB514', deep: '#111111' },
  SEA: { accent: '#99D9D9', deep: '#001628' },
  SJS: { accent: '#006D75', deep: '#111111' },
  STL: { accent: '#0070B9', deep: '#041E42' },
  TBL: { accent: '#002868' },
  TOR: { accent: '#00205B' },
  UTA: { accent: '#6CACE4', deep: '#010101' },
  VAN: { accent: '#00843D', deep: '#00205B' },
  VGK: { accent: '#B4975A', deep: '#333F42' },
  WPG: { accent: '#004C97', deep: '#041E42' },
  WSH: { accent: '#C8102E', deep: '#041E42' },
  // the league as a whole: ice blue on the night sky, the fan zones' own colours
  NHL: { accent: '#4CC3FF', deep: '#0F1830' },
};

// every club's full name, as the NHL writes it (the fan zones' titles, the link previews in worker/fans.ts)
export const CLUB_NAMES: Record<string, string> = {
  ANA: 'Anaheim Ducks', BOS: 'Boston Bruins', BUF: 'Buffalo Sabres', CAR: 'Carolina Hurricanes', CBJ: 'Columbus Blue Jackets',
  CGY: 'Calgary Flames', CHI: 'Chicago Blackhawks', COL: 'Colorado Avalanche', DAL: 'Dallas Stars', DET: 'Detroit Red Wings',
  EDM: 'Edmonton Oilers', FLA: 'Florida Panthers', LAK: 'Los Angeles Kings', MIN: 'Minnesota Wild', MTL: 'Montréal Canadiens',
  NJD: 'New Jersey Devils', NSH: 'Nashville Predators', NYI: 'New York Islanders', NYR: 'New York Rangers', OTT: 'Ottawa Senators',
  PHI: 'Philadelphia Flyers', PIT: 'Pittsburgh Penguins', SEA: 'Seattle Kraken', SJS: 'San Jose Sharks', STL: 'St. Louis Blues',
  TBL: 'Tampa Bay Lightning', TOR: 'Toronto Maple Leafs', UTA: 'Utah Mammoth', VAN: 'Vancouver Canucks', VGK: 'Vegas Golden Knights',
  WPG: 'Winnipeg Jets', WSH: 'Washington Capitals',
};

// the clubs by division, the way the NHL lists them (the fan zones' index)
export const DIVISIONS: [string, string[]][] = [
  ['Atlantic', ['BOS', 'BUF', 'DET', 'FLA', 'MTL', 'OTT', 'TBL', 'TOR']],
  ['Metropolitan', ['CAR', 'CBJ', 'NJD', 'NYI', 'NYR', 'PHI', 'PIT', 'WSH']],
  ['Central', ['CHI', 'COL', 'DAL', 'MIN', 'NSH', 'STL', 'UTA', 'WPG']],
  ['Pacific', ['ANA', 'CGY', 'EDM', 'LAK', 'SEA', 'SJS', 'VAN', 'VGK']],
];

const rgbOf = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const hexOf = (c: number[]) => `#${c.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: number[], b: number[], t: number) => a.map((x, i) => x + (b[i] - x) * t);

const lumOf = (c: number[]) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
const toHsl = ([r, g, b]: number[]) => {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B), min = Math.min(R, G, B), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === R ? ((G - B) / d + (G < B ? 6 : 0)) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h * 60, s, l];
};
const fromHsl = ([h, s, l]: number[]) => {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
};

// A club's colours as the fan zone draws them. `primary` is for words: the club's colour lifted until it reads on a card, the
// rule a team's colour follows everywhere (`readable`). `rgb` is for light and bars, "r g b" for rgb(var(--club-rgb) / alpha),
// and stays nearer the colour the club wears. `secondary` is its deep colour, and `own` its colour untouched, which a button
// is filled with (`fillOf`).
interface ClubTheme { primary: string; secondary: string; rgb: string; own: string }
type LoreColors = { primary: string; secondary: string } | null;
// from the club's lore when it has its own colours
export function clubTheme(abbr: string, lore?: LoreColors): ClubTheme {
  return themeFrom(lore ? { accent: lore.primary, deep: lore.secondary } : CLUB_COLORS[abbr] ?? { accent: '#f7c548', deep: '#0b1222' });
}
function themeFrom(c: { accent: string; deep?: string }): ClubTheme {
  const read = readable(c.accent), words = read[0] === '#' ? rgbOf(read) : read.match(/\d+/g)!.map(Number);
  let light = rgbOf(c.accent);
  if (lumOf(light) < 0.45) {
    const [h, sat, l] = toHsl(light);
    light = fromHsl([h, Math.min(sat, 0.8), Math.max(l, 0.6)]);
  }
  if (bright(light) > bright(words)) light = words;
  const secondary = c.deep ?? hexOf(mix(rgbOf(c.accent), [7, 11, 22], 0.72));
  return { primary: hexOf(words), secondary, rgb: light.map((x) => Math.round(x)).join(' '), own: c.accent };
}

// What is filled with a club's colour and carries words (a button, the page you're on, the answer you picked), as "r g b",
// with its ink. It is the club's own colour rather than the one lifted for words on the dark ground, so Calgary's button is
// Calgary's red and Dallas's is its green; a navy comes up only until the button stands off the page. Orange, gold and ice
// take dark ink, the rest white, and either reads at 4.5 to 1 or better (supabase/tests/legible.test.mjs)
export function fillOf(accent: string): { fill: string; ink: string } {
  let rgb = rgbOf(accent);
  const [h, sat, l] = toHsl(rgb);
  for (let up = l; bright(rgb) < 0.12 && up < 1; up += 0.01) rgb = fromHsl([h, Math.min(sat, 0.8), up]);
  const dark = bright(rgb) > 0.25;
  while (!dark && bright(rgb) > 0.178) rgb = rgb.map((c) => c * 0.99);
  return { fill: rgb.map((c) => Math.round(c)).join(' '), ink: dark ? '#0b1222' : '#ffffff' };
}

// the CSS variables a fan zone page draws with (--club, --club-rgb and --club2 for light, bars and words; --club-fill with
// --club-ink on it for a button)
export const clubVars = (abbr: string, lore?: LoreColors): CSSProperties => varsOf(clubTheme(abbr, lore));

// ── the other leagues (migration 338): a club's two colours come from ESPN (fan_clubs), its league's from here
export const LEAGUE_COLORS: Record<string, { accent: string; deep: string }> = {
  nfl: { accent: '#D50A0A', deep: '#013369' },
  nba: { accent: '#C9082A', deep: '#17408B' },
  epl: { accent: '#00FF85', deep: '#38003C' },
};
const okHex = (h: string | null | undefined): h is string => !!h && /^#[0-9a-f]{6}$/i.test(h);
// the colour to lead with: the club's first that is a colour (a black, a white or a grey makes a poor accent), the
// other as the deep one when it is dark enough to carry the hero
export function sportTheme(color: string | null | undefined, alt: string | null | undefined) {
  const cands = [color, alt].filter(okHex);
  const vivid = (h: string) => { const c = rgbOf(h), l = lumOf(c), [, sat] = toHsl(c); return sat >= 0.18 && l > 0.06 && l < 0.94; };
  const accent = cands.find(vivid) ?? cands[0] ?? '#4CC3FF';
  const other = cands.find((h) => h !== accent);
  return themeFrom({ accent, deep: other && lumOf(rgbOf(other)) < 0.32 ? other : undefined });
}
export const leagueTheme = (league: string) => (league === 'nhl' ? clubTheme('NHL') : themeFrom(LEAGUE_COLORS[league] ?? { accent: '#4CC3FF', deep: '#0F1830' }));
function varsOf(t: ClubTheme): CSSProperties {
  const { fill, ink } = fillOf(t.own);
  return { '--club': t.primary, '--club-rgb': t.rgb, '--club2': t.secondary, '--club-fill': fill, '--club-ink': ink } as CSSProperties;
}
export const sportVars = (color: string | null | undefined, alt: string | null | undefined) => varsOf(sportTheme(color, alt));
export const leagueVars = (league: string) => varsOf(leagueTheme(league));
