// A club's crest drawn from src/data/crestArt.ts, as a picture any page, canvas or share card can hold (27 December 2026,
// docs/DEVELOPMENT.md §9.144). Loaded through src/lib/crestLoad.ts, never straight: the site shows the clubs' own logos and
// only downloads this when one is missing; the store app has it before the first page draws.
import { LETTERS, MLB, MOTIFS, NBA, NFL, NHL, SOCCER, type ClubArt, type Layer, type Motif, type Paint, type Shirt } from '../data/crestArt.ts';

export interface CrestOf { sport?: string | null; short?: string | null; name?: string | null; color?: string | null; logo?: string | null }
type Frame = 'shield' | 'hex' | 'round' | 'plate' | 'badge';

// each sport's crests have a shape of their own: a hockey shield, football's six sides, a ball, home plate, a soccer badge
const FRAME_OF: Record<string, Frame> = { nhl: 'shield', nfl: 'hex', nba: 'round', wnba: 'round', ncaab: 'round', mlb: 'plate', soccer: 'badge' };
const FRAMES: Record<Frame, string> = {
  shield: 'M8.5 3.5h47a4 4 0 0 1 4 4V31C59.5 46.5 48 56.5 32 61.5 16 56.5 4.5 46.5 4.5 31V7.5a4 4 0 0 1 4-4z',
  hex: 'M29.8 2.6a5 5 0 0 1 4.4 0L56.5 13a4 4 0 0 1 2.3 3.6v24.8a5 5 0 0 1-2.6 4.4L34.3 61.2a5 5 0 0 1-4.6 0L7.8 45.8a5 5 0 0 1-2.6-4.4V16.6A4 4 0 0 1 7.5 13z',
  round: 'M32 2.5a29.5 29.5 0 1 0 0 59 29.5 29.5 0 0 0 0-59z',
  plate: 'M7.5 4h49a3.5 3.5 0 0 1 3.5 3.5V35a5 5 0 0 1-1.7 3.7L35 60.3a4.5 4.5 0 0 1-6 0L5.7 38.7A5 5 0 0 1 4 35V7.5A3.5 3.5 0 0 1 7.5 4z',
  badge: 'M30.3 2.3a3 3 0 0 1 3.4 0C39.5 6 47 8 55.3 8.2a3 3 0 0 1 2.9 2.9C59.5 34.5 50 52.5 33.7 61.4a3.5 3.5 0 0 1-3.4 0C14 52.5 4.5 34.5 5.8 11.1a3 3 0 0 1 2.9-2.9C17 8 24.5 6 30.3 2.3z',
};
// how the band of letters and the symbol sit in each shape
const FIT: Record<Frame, { band: number; base: number; cap: number; wide: number; at: [number, number, number]; small: [number, number, number] }> = {
  shield: { band: 19.5, base: 17, cap: 11.5, wide: 40, at: [15.8, 22.2, 0.675], small: [11.5, 9, 0.855] },
  hex: { band: 23.5, base: 21, cap: 10.5, wide: 36, at: [16.6, 25.6, 0.64], small: [12, 10.6, 0.835] },
  round: { band: 22, base: 19.6, cap: 10.5, wide: 32, at: [17, 24, 0.625], small: [12.4, 12.4, 0.815] },
  plate: { band: 19.5, base: 17, cap: 11, wide: 40, at: [17, 21.6, 0.625], small: [12.2, 7.4, 0.82] },
  badge: { band: 22.5, base: 20, cap: 10.5, wide: 34, at: [16.6, 24, 0.64], small: [12, 11, 0.83] },
};
// under this many points across, the letters would be a smudge: the crest is its symbol alone (its name is beside it)
export const SMALL = 26;

const TABLES: Record<string, Record<string, ClubArt>> = { nhl: NHL, nfl: NFL, nba: NBA, mlb: MLB };
// the same club under another feed's letters: ESPN's NHL, and its baseball
const ALIAS: Record<string, Record<string, string>> = {
  nhl: { LA: 'LAK', NJ: 'NJD', SJ: 'SJS', TB: 'TBL', UTAH: 'UTA', WAS: 'WSH', MON: 'MTL' },
  nfl: { WAS: 'WSH', JAC: 'JAX', LA: 'LAR' },
  nba: { GSW: 'GS', NOP: 'NO', NYK: 'NY', SAS: 'SA', UTA: 'UTAH', WAS: 'WSH', PHO: 'PHX', BRK: 'BKN', CHO: 'CHA' },
  mlb: { ARI: 'AZ', OAK: 'ATH', CHW: 'CWS', KCR: 'KC', SDP: 'SD', SFG: 'SF', TBR: 'TB', WSN: 'WSH', WAS: 'WSH', ANA: 'LAA' },
};

// which sport a club plays, read from its logo's address when the caller doesn't say: every feed names it there
export function sportOf(c: CrestOf): string | null {
  if (c.sport) return c.sport === 'epl' ? 'soccer' : c.sport;
  const u = c.logo ?? '';
  const espn = /teamlogos\/([a-z]+)\//.exec(u)?.[1];
  if (espn) return espn === 'ncaa' ? 'ncaab' : espn;
  return u.includes('mlbstatic.com') ? 'mlb' : u.includes('nhle.com') ? 'nhl' : null;
}

// a soccer club's name without its letters: "AFC Bournemouth" and "Bournemouth" are one club
export const plainName = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/gi, 'o').toLowerCase()
  .replace(/\b(fc|cf|sc|afc|ac|as|ssc|rb|vfb|fk|cp|club de futbol)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

const lum = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// a rim has to stand off the app's night-coloured pages: a white shirt's takes its band's colour if that can, or pale steel
const PALE = '#C9D6F2';
const onNight = (hex: string) => (contrast(hex, '#05080F') >= 2.4 ? hex : PALE);
const inkOn = (hex: string) => (contrast('#0B1220', hex) > contrast('#FFFFFF', hex) ? '#0B1220' : '#FFFFFF');

export interface Art { frame: Frame; word: string; field: string; accent: string; band: string; letters: string; rim: string; ink: string; motif?: Motif; shirt?: Shirt }

// everything needed to draw one club's crest. A club with no art of ours gets its feed's colour, or the night colour, and
// its letters: never a guess at colours that aren't its own.
export function artFor(c: CrestOf): Art {
  const sport = sportOf(c), code = (c.short ?? '').toUpperCase();
  const word = (code || (c.name ?? '?').slice(0, 3).toUpperCase()).replace(/[^A-Z0-9&]/g, '').slice(0, 4);
  const frame = FRAME_OF[sport ?? ''] ?? 'shield';
  if (code === 'NHL') return { frame, word, field: '#0F1830', accent: '#4CC3FF', band: '#4CC3FF', letters: '#0F1830', rim: '#4CC3FF', ink: '#FFFFFF', motif: 'faceoff' };
  const key = ALIAS[sport ?? '']?.[code] ?? code;
  const t = TABLES[sport ?? '']?.[key];
  if (t) return { frame, word: key, motif: t[0], field: t[1], accent: t[2], band: t[3], letters: t[4], rim: t[5], ink: t[6] ?? '#FFFFFF' };
  const s = sport === 'soccer' && c.name ? SOCCER[plainName(c.name)] : undefined;
  if (s) return { frame, word, shirt: s[0], field: s[1], accent: s[2], band: s[3], letters: s[4], rim: s[1] === '#FFFFFF' ? onNight(s[3]) : '#FFFFFF', ink: '#FFFFFF' };
  const own = /^#?([0-9a-f]{6})$/i.exec(c.color ?? '')?.[1];
  const field = own ? `#${own.toUpperCase()}` : '#1B2A4F', ink = inkOn(field);
  return { frame, word, shirt: 'plain', field, accent: ink, band: ink, letters: ink === '#FFFFFF' && contrast(field, ink) < 3 ? '#0B1220' : field, rim: PALE, ink };
}

const line = (color: string, w: number) => `fill='none' stroke='${color}' stroke-width='${w}' stroke-linecap='round' stroke-linejoin='round'`;

function symbol(layers: readonly Layer[], paint: Record<Paint, string>, small: boolean) {
  let out = '';
  for (const [p, d, o = {}] of layers) {
    if (o.x && small) continue;
    const c = paint[p];
    const el = `<path d='${d}' ${o.w ? line(c, o.w) : o.b ? `fill='${c}' stroke='${c}' stroke-width='${o.b}' stroke-linejoin='round'` : `fill='${c}'`}/>`;
    let one = '';
    for (let k = 0; k < (o.n ?? 1); k++) { const deg = (o.o ?? 0) + (k * 360) / (o.n ?? 1); one += deg ? `<g transform='rotate(${+deg.toFixed(2)} 24 ${o.y ?? 24})'>${el}</g>` : el; }
    out += one + (o.m ? `<g transform='matrix(-1 0 0 1 48 0)'>${one}</g>` : '');
  }
  return out;
}

// a word set in the crest's own letters, centred on x with its feet on `base`
function set(word: string, x: number, base: number, cap: number, wide: number, color: string) {
  const track = 3, w = [...word].reduce((t, ch) => t + (LETTERS[ch]?.[0] ?? 40) + track, -track);
  const k = Math.min(cap / 100, wide / w);
  let at = x - (w * k) / 2, out = '';
  for (const ch of word) {
    const g = LETTERS[ch];
    if (g) out += `<path transform='translate(${at.toFixed(2)} ${(base - 100 * k).toFixed(2)}) scale(${k.toFixed(4)})' d='${g[1]}'/>`;
    at += ((g?.[0] ?? 40) + track) * k;
  }
  return `<g fill='${color}'>${out}</g>`;
}

const SHIRTS: Record<Shirt, (a: string) => string> = {
  plain: () => '',
  stripes: (a) => `<path d='M12.5 0h7.8v64h-7.8zM28.1 0h7.8v64h-7.8zM43.7 0h7.8v64h-7.8z' fill='${a}'/>`,
  hoops: (a) => `<path d='M0 12h64v8H0zM0 28h64v8H0zM0 44h64v8H0z' fill='${a}'/>`,
  halves: (a) => `<path d='M32 0h32v64H32z' fill='${a}'/>`,
  sash: (a) => `<path d='M-2 8 8-2 66 56 56 66z' fill='${a}'/>`,
};

export function crestSvg(c: CrestOf, small = false): string {
  const a = artFor(c), S = FRAMES[a.frame], F = FIT[a.frame];
  let inside: string;
  if (a.motif) {
    const paint = { i: a.ink, a: a.accent, f: a.field }, [x, y, k] = small ? F.small : F.at;
    inside = (small ? '' : `<path d='M0 0h64v${F.band}H0z' fill='${a.band}'/><path d='M0 ${F.band}h64v1.8H0z' fill='${a.rim}'/>`)
      + `<g transform='translate(${x} ${y}) scale(${k})'>${symbol(MOTIFS[a.motif] as readonly Layer[], paint, small)}</g>`
      + (small ? '' : set(a.word, 32, F.base, F.cap, F.wide, a.letters));
  } else {
    inside = SHIRTS[a.shirt ?? 'plain'](a.accent) + (small
      ? `<circle cx='32' cy='31' r='17' fill='${a.band}'/>${set(a.word.slice(0, 1), 32, 42, 22, 24, a.letters)}`
      : `<path d='M0 21h64v21H0z' fill='${a.band}'/>${set(a.word, 32, 38.5, 14, 42, a.letters)}`);
  }
  // light falls from the top left; the rim keeps a dark club off a dark page, with a thin shadow inside it
  return `<svg xmlns='http://www.w3.org/2000/svg' width='256' height='256' viewBox='0 0 64 64'><defs><clipPath id='c'><path d='${S}'/></clipPath>`
    + `<linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#fff' stop-opacity='.2'/><stop offset='.5' stop-color='#fff' stop-opacity='0'/><stop offset='1' stop-color='#000' stop-opacity='.24'/></linearGradient></defs>`
    + `<g clip-path='url(#c)'><path d='${S}' fill='${a.field}'/>${inside}<path d='${S}' fill='url(#g)'/>${small ? '' : `<path d='${S}' fill='none' stroke='#000' stroke-opacity='.22' stroke-width='4.6'/>`}</g>`
    + `<path d='${S}' fill='none' stroke='${a.rim}' stroke-width='${small ? 4 : 2.8}' stroke-linejoin='round'/></svg>`;
}

// the symbol on its own, for a watermark behind a card: one colour, no shape round it
export function symbolSvg(c: CrestOf, color = '#FFFFFF'): string | null {
  const m = artFor(c).motif;
  return m ? `<svg xmlns='http://www.w3.org/2000/svg' width='512' height='512' viewBox='0 0 48 48'>${symbol((MOTIFS[m] as readonly Layer[]).filter((l) => l[0] !== 'f'), { i: color, a: color, f: color }, false)}</svg>` : null;
}

const asUrl = (svg: string) => `data:image/svg+xml,${svg.replace(/%/g, '%25').replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E')}`;
const made = new Map<string, string>();
const once = (key: string, make: () => string) => { let u = made.get(key); if (!u) made.set(key, u = make()); return u; };
const keyOf = (c: CrestOf) => [sportOf(c), c.short, c.name, c.color].join('|');

export const crestUrl = (c: CrestOf, px: number) => { const small = px < SMALL; return once(`${small}|${keyOf(c)}`, () => asUrl(crestSvg(c, small))); };
export const symbolUrl = (c: CrestOf) => once(`w|${keyOf(c)}`, () => { const s = symbolSvg(c); return s ? asUrl(s) : crestUrl(c, 64); });
