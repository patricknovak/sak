// Which club a feed means, and its one colour (28 December 2026, docs/DEVELOPMENT.md §9.144). Small on purpose: the crests'
// drawings (src/lib/crest.ts) are fetched only when a page needs one, and a page's colours can't wait for them.
import { HUES } from '../data/clubHues.ts';
import { NHL_COLORS } from './format.ts';

// a club as any feed or table of ours sends it
export interface ClubSaid { sport?: string | null; short?: string | null; name?: string | null; color?: string | null; logo?: string | null }

// the same club under another feed's letters: ESPN's NHL, and its baseball
export const ALIAS: Record<string, Record<string, string>> = {
  nhl: { LA: 'LAK', NJ: 'NJD', SJ: 'SJS', TB: 'TBL', UTAH: 'UTA', WAS: 'WSH', MON: 'MTL' },
  nfl: { WAS: 'WSH', JAC: 'JAX', LA: 'LAR' },
  nba: { GSW: 'GS', NOP: 'NO', NYK: 'NY', SAS: 'SA', UTA: 'UTAH', WAS: 'WSH', PHO: 'PHX', BRK: 'BKN', CHO: 'CHA' },
  mlb: { ARI: 'AZ', OAK: 'ATH', CHW: 'CWS', KCR: 'KC', SDP: 'SD', SFG: 'SF', TBR: 'TB', WSN: 'WSH', WAS: 'WSH', ANA: 'LAA' },
};

// which sport a club plays, read from its logo's address when the caller doesn't say: every feed names it there
export function sportOf(c: ClubSaid): string | null {
  if (c.sport) return c.sport === 'epl' ? 'soccer' : c.sport;
  const u = c.logo ?? '';
  const espn = /teamlogos\/([a-z]+)\//.exec(u)?.[1];
  if (espn) return espn === 'ncaa' ? 'ncaab' : espn;
  return u.includes('mlbstatic.com') ? 'mlb' : u.includes('nhle.com') ? 'nhl' : null;
}

// a soccer club's name without its letters: "AFC Bournemouth" and "Bournemouth" are one club
export const plainName = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/gi, 'o').toLowerCase()
  .replace(/\b(fc|cf|sc|afc|ac|as|ssc|rb|vfb|fk|cp|club de futbol)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

const tables = new Map<string, Map<string, string>>();
const tableOf = (sport: string) => {
  let t = tables.get(sport);
  if (!t) tables.set(sport, t = new Map((HUES[sport] ?? '').trim().split(/\s+/).filter(Boolean).map((x) => { const [k, hex] = x.split(':'); return [k, `#${hex}`]; })));
  return t;
};

// a club's colour: the one its row or its feed carries, else ours. Null for a club nobody has given one, and the caller
// falls back to the league's gold
export function hueOf(c: ClubSaid | null | undefined): string | null {
  if (!c) return null;
  if (/^#[0-9a-f]{6}$/i.test(c.color ?? '')) return c.color!;
  const sport = sportOf(c), code = (c.short ?? '').toUpperCase();
  if (!sport) return null;
  if (sport === 'soccer') return tableOf(sport).get(plainName(c.name ?? '').replace(/ /g, '_')) ?? null;
  const key = ALIAS[sport]?.[code] ?? code;
  return (sport === 'nhl' ? NHL_COLORS[key] : tableOf(sport).get(key)) ?? null;
}

// ESPN draws each logo twice, for a white ground and for a dark one, and its feeds name the first: the Giants, Spurs and
// the Lightning are navy, on pages that are navy. Flags are drawn once
export const darkLogo = (url: string | null | undefined): string | null =>
  (url && /\/teamlogos\/(?!countries\/)[a-z]+\/500\//.test(url) ? url.replace('/500/', '/500-dark/') : url ?? null);
