// A club's crest, as a picture any page, canvas or share card can hold (27 December 2026, redrawn on the 28th:
// docs/DEVELOPMENT.md §9.144). Loaded through src/lib/crestLoad.ts, never straight: the site shows the clubs' own logos and
// only downloads this when one is missing; the store app has it before the first page draws. The drawings are in
// src/data/crests, and how one becomes a picture is in src/lib/crestKit.ts.
import { ALIAS, plainName, sportOf, type ClubSaid } from './clubOf.ts';
import { contrast, emblem, INK, type Emblem } from './crestKit.ts';
import { LEAGUES, stone } from '../data/crests/leagues.ts';
import { MLB } from '../data/crests/mlb.ts';
import { NBA } from '../data/crests/nba.ts';
import { NFL } from '../data/crests/nfl.ts';
import { NHL } from '../data/crests/nhl.ts';
import { shirt, SOCCER } from '../data/crests/soccer.ts';

export type CrestOf = ClubSaid;
// under this many points across, a crest leaves out its fine detail and a shirt its letters: they would be a smudge, and
// the club's name is beside it
export const SMALL = 26;

const TABLES: Record<string, Record<string, Emblem>> = { nhl: NHL, nfl: NFL, nba: NBA, mlb: MLB };

// what stands for one club. A club nobody has drawn gets its feed's colour, or the night's, and its letters: never a guess
// at colours that aren't its own
export function artFor(c: CrestOf, small = false): Emblem {
  const sport = sportOf(c), code = (c.short ?? '').toUpperCase(), league = LEAGUES[code];
  if (league) return league;
  const club = TABLES[sport ?? '']?.[ALIAS[sport ?? '']?.[code] ?? code];
  if (club) return club;
  const letters = (code || (c.name ?? '').slice(0, 3).toUpperCase()).replace(/[^A-Z0-9&]/g, '').slice(0, 4);
  const own = /^#?([0-9a-f]{6})$/i.exec(c.color ?? '')?.[1], color = own ? `#${own.toUpperCase()}` : '#1B2A4F';
  if (sport !== 'soccer') return stone(color, letters, small);
  const plain = contrast(color, '#FFFFFF') < 3 ? { body: color, trim: INK, ink: INK } : { body: color };
  return shirt(SOCCER[plainName(c.name ?? '')] ?? plain, small ? '' : letters);
}

export const crestSvg = (c: CrestOf, small = false) => emblem(artFor(c, small), { small });
// the same in greys, with no outline and no letters, for a watermark behind a card
export const symbolSvg = (c: CrestOf) => emblem(artFor(c), { ghost: true });

const asUrl = (svg: string) => `data:image/svg+xml,${svg.replace(/%/g, '%25').replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E')}`;
const made = new Map<string, string>();
const once = (key: string, make: () => string) => { let u = made.get(key); if (!u) made.set(key, u = asUrl(make())); return u; };
const keyOf = (c: CrestOf) => [sportOf(c), c.short, c.name, c.color].join('|');

export const crestUrl = (c: CrestOf, px: number) => { const small = px < SMALL; return once(`${small}|${keyOf(c)}`, () => crestSvg(c, small)); };
export const symbolUrl = (c: CrestOf) => once(`w|${keyOf(c)}`, () => symbolSvg(c));
