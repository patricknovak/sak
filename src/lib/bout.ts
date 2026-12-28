// One game as a scoreboard draws it (28 December 2026, docs/DEVELOPMENT.md §9.144), read from the league's own games or
// from the NHL's feed, so a tile on the home page, the scoreboard and NHL centre say the same thing the same way.
import type { Game } from './types';
import { calledOff, extraTime, isFinal, isLive, periodShort, type SportConfig } from './sport';
import { clubGlow, fmtTime } from './format';
import { hueOf, sportOf, type ClubSaid } from './clubOf';
import { DONE, LIVE, status, type Clocked } from './nhlGame';

// `club` is a side from the pools' shared fixtures, any sport's; without one the letters are an NHL club's
export interface Side { abbr: string; score: number | null; logo?: string | null; club?: ClubSaid }
export interface Bout {
  id: number; away: Side; home: Side; label: string;
  // under way, over (the losing side is dimmed), called off
  live: boolean; done: boolean; off: boolean;
  // how far through regulation it is, 0 to 1; null when the clock doesn't say
  gone: number | null;
  // soccer names the home side first; everyone else the visitors
  homeFirst?: boolean;
}

// a side's own colour, held bright enough to sit behind words
export const glowOf = (t: Side) => (t.club ? clubGlow(null, hueOf(t.club) ?? undefined) : clubGlow(t.abbr));
// the two sides in the order the sport says them
export const inOrder = (g: Bout): [Side, Side] => (g.homeFirst ? [g.home, g.away] : [g.away, g.home]);

// three 20-minute periods, the clock counting down; overtime fills the bar
const gone = (period: string | number | null | undefined, clock: string | null | undefined) => {
  const per = Number(period) || 0;
  if (!per) return period ? 1 : null;
  const [mm, ss] = (clock ?? '20:00').split(':').map(Number);
  return Math.max(0, Math.min(1, ((per - 1) * 20 + (20 - (mm || 0) - (ss || 0) / 60)) / 60));
};

export function gameLabel(sport: SportConfig, g: Pick<Game, 'state' | 'period' | 'clock' | 'start_utc'>) {
  if (sport.states.postponed.includes(g.state)) return 'Postponed';
  if (sport.states.cancelled.includes(g.state)) return 'Cancelled';
  if (isFinal(sport, g.state)) return `Final${extraTime(g.period) ? `/${g.period}` : ''}`;
  if (isLive(sport, g.state)) return `${periodShort(sport, g.period)} ${g.clock ?? ''}`.trim() || 'Live';
  return fmtTime(g.start_utc);
}

export function storeBout(sport: SportConfig, g: Game): Bout {
  const live = isLive(sport, g.state), done = isFinal(sport, g.state);
  return {
    id: g.id, away: { abbr: g.away, score: live || done ? g.away_score : null }, home: { abbr: g.home, score: live || done ? g.home_score : null },
    label: gameLabel(sport, g), live, done, off: calledOff(sport, g.state), gone: live ? gone(g.period, g.clock) : null,
  };
}

export function hubBout(g: Clocked & { id: number } & Record<'home' | 'away', { abbrev: string; score: number | null; logo: string | null }>): Bout {
  const live = LIVE.has(g.state), done = DONE.has(g.state);
  const label = status(g);
  const side = (t: { abbrev: string; score: number | null; logo: string | null }): Side => ({ abbr: t.abbrev, score: live || done ? t.score : null, logo: t.logo });
  return { id: g.id, away: side(g.away), home: side(g.home), label, live, done, off: label === 'Postponed' || label === 'Cancelled', gone: live ? gone(g.period?.type === 'REG' ? g.period.n : g.period?.type, g.clock?.time) : null };
}

// a match on the pools' shared fixtures (or an NHL game in a box pool, which carries its clubs' letters)
export function poolBout(f: { id: number; state: string; minute: string | null; kickoff: string; home_score: number | null; away_score: number | null; home_abbr?: string; away_abbr?: string },
  home: (ClubSaid & { name: string }) | undefined, away: (ClubSaid & { name: string }) | undefined): Bout {
  const live = f.state === 'live', done = f.state === 'final', off = ['postponed', 'cancelled', 'abandoned'].includes(f.state);
  const side = (abbr: string | undefined, c: (ClubSaid & { name: string }) | undefined, score: number | null): Side =>
    ({ abbr: abbr ?? c?.short ?? c?.name ?? 'TBD', score: live || done ? score : null, club: abbr ? undefined : c ?? { name: 'TBD' } });
  const label = live ? f.minute || 'Live' : done ? 'Final' : off ? f.state[0].toUpperCase() + f.state.slice(1) : fmtTime(f.kickoff);
  return { id: f.id, away: side(f.away_abbr, away, f.away_score), home: side(f.home_abbr, home, f.home_score), label, live, done, off, gone: null, homeFirst: !!home && sportOf(home) === 'soccer' };
}

// games under way first, then the ones still to come, then the finals, each in puck-drop order
export const byStage = (sport: SportConfig) => (a: Game, b: Game) => {
  const rank = (g: Game) => (isLive(sport, g.state) ? 0 : isFinal(sport, g.state) || calledOff(sport, g.state) ? 2 : 1);
  return rank(a) - rank(b) || a.start_utc.localeCompare(b.start_utc);
};
