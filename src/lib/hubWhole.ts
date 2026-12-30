// What each of the sports feed's answers can't be drawn without (30 December 2026, docs/DEVELOPMENT.md §9.178).
//
// A page reads an answer's lists as they come: `standings.rows.map(...)`, `data.upcoming.find(...)`. An answer that came
// back with one missing took the whole screen down with it: NHL centre's standings, schedule, leaders and clubs, and every
// fan zone. Seen in the simulator on a made-up league, whose feed answers `{}` for what it wasn't given. It can happen for
// real: the feed hands out copies it kept (`cached` in supabase/functions/nhl-hub) and so does the phone (hubKeep.ts),
// and a copy made before a page learned to read something doesn't have it.
//
// So each task says what it can't be drawn without, and the rule is held at the two doors an answer comes in by. Fresh
// from the feed (`hub` in nhlhub.ts) one that isn't whole is a read that failed; from the phone's own copies
// (`useKeptHub`) one that isn't whole is not shown. The page then keeps what it had, or says it couldn't be read and
// offers to ask again (§9.156): a read that failed is not an answer.
//
// The names here are the ones a page reads with no guard: the lists and parts its type says are always there. What was
// added to an answer later is optional in its type (`table?`, `moves?`) and read with a guard, so a copy from before it
// existed still draws. A new part read without a guard joins its task here in the same pull request. A task with no rule
// passes as it came, and its readers guard for themselves (the scores' `games ?? []`).
import type { FanHistory } from './fanDeep';
import type { FanOffice } from './fanOffice';
import type { SportClub, SportLeague } from './fanSport';
import type { SportHistory } from './fanSportHistory';
import type { FanLeague } from './fanVoice';
import type { FanData } from './fanZone';
import type { Leaders } from './nhlhub';

// What one answer, or one part of it, can't be drawn without: these names are lists, these are parts with names of their
// own, and `within` says the same of one of those parts. Held to each answer's type, so a name that isn't in it won't build.
interface Need<T> { lists?: (keyof T & string)[]; parts?: (keyof T & string)[]; within?: { [K in keyof T & string]?: Need<NonNullable<T[K]>> } }
export interface Needs { lists?: string[]; parts?: string[]; within?: Record<string, Needs> }
const need = <T,>(n: Need<T>) => n as Needs;

interface Roster { forwards: unknown[]; defense: unknown[]; goalies: unknown[] }
export const NEEDS: Record<string, Needs> = {
  // NHL centre (src/pages/NHL.tsx, src/components/NhlMore.tsx)
  standings: need<{ rows: unknown[] }>({ lists: ['rows'] }),
  schedule: need<{ days: unknown[] }>({ lists: ['days'] }),
  leaders: need<Leaders>({ parts: ['skaters', 'goalies'] }),
  team: need<{ roster: Roster }>({ parts: ['roster'], within: { roster: { lists: ['forwards', 'defense', 'goalies'] } } }),
  // the NHL's fan zones (src/pages/FanZone.tsx, FansIndex.tsx)
  fan: need<FanData>({ lists: ['league', 'leaguePrev', 'skaters', 'goalies', 'skatersPrev', 'goaliesPrev', 'roster', 'prospects', 'recent', 'upcoming', 'playoffs', 'news'] }),
  'fan-history': need<FanHistory>({ lists: ['seasons', 'captains', 'coaches', 'gms', 'retired', 'vs', 'vsPlayoffs', 'firsts', 'steals', 'awards'], parts: ['totals', 'leaders', 'best'] }),
  'fan-office': need<FanOffice>({ lists: ['goalies', 'leagueGoalies', 'seasons', 'club'], parts: ['lgSvp', 'targets'] }),
  'fan-league': need<FanLeague>({ lists: ['skaters', 'defence', 'goalies', 'table'] }),
  // every other league's (src/components/fan/SportBits.tsx)
  'fan-sport-league': need<SportLeague>({ lists: ['clubs', 'games', 'leaders'], parts: ['stats'], within: { stats: { lists: ['keys'], parts: ['own', 'opp'] } } }),
  'fan-sport': need<SportClub>({ lists: ['players', 'leaders', 'news'] }),
  'fan-sport-history': need<SportHistory>({ lists: ['champions'], parts: ['clubs'] }),
};

const part = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const has = (d: unknown, n: Needs): boolean => part(d)
  && (n.lists ?? []).every((k) => Array.isArray(d[k]))
  && (n.parts ?? []).every((k) => part(d[k]))
  && Object.entries(n.within ?? {}).every(([k, inner]) => has(d[k], inner));

// Whether this answer to `task` can be drawn. Nothing at all is never an answer.
export function whole(task: string, d: unknown): boolean {
  if (d == null) return false;
  const n = NEEDS[task];
  return !n || has(d, n);
}

// what a read says when the feed's answer wasn't whole: said to the console, never to a member
export const NOT_WHOLE = 'The feed’s answer came without its numbers.';
