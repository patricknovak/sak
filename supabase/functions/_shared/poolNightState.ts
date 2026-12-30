// The Lock Screen card for a prediction pool's game day (docs/DEVELOPMENT.md §9.83): the member's score and place in
// the pool's main game, how many of today's games on the pool's events are live or still to start, and the scores
// that are moving. One rule for the app, which reads them from the pool's room (src/pages/Pool.tsx), and for the
// feeds, which read them from the database to move a card whose app is closed (liveActivity.ts). It keeps no memory
// of what happened before, so both say the same thing. No imports beyond the type, so the test can run it
// (supabase/tests/lock-pool.test.mjs).
import type { NightState } from './nightState.ts';

// a game on the pool's events, the clubs already in the short names a card can hold ("KC", "Arsenal")
export type PoolGame = { id: number; kickoff: string; state: string; home: string; away: string; home_score: number | null; away_score: number | null };
export type PoolRow = { team_id: number; rank: number; score: number };

const DONE = new Set(['final', 'postponed', 'cancelled', 'abandoned']);
export const poolGameLive = (state: string) => state === 'live';
export const poolGameDone = (state: string) => DONE.has(state);

const round1 = (n: number) => Math.round(n * 10) / 10;
const num = (n: number) => (Number.isInteger(round1(n)) ? String(round1(n)) : round1(n).toFixed(1));
const byStart = (a: PoolGame, b: PoolGame) => a.kickoff.localeCompare(b.kickoff) || a.id - b.id;

// Null when there is no card to draw: no games today on the pool's events, or the member isn't on the table yet.
export function poolNightState(games: PoolGame[], rows: PoolRow[], me: number, name: (team: number) => string): NightState | null {
  const mine = rows.find((r) => r.team_id === me);
  if (!mine || !games.length) return null;
  const live = games.filter((g) => poolGameLive(g.state)).sort(byStart);
  const ahead = games.filter((g) => !poolGameLive(g.state) && !poolGameDone(g.state)).sort(byStart);
  const final = games.every((g) => poolGameDone(g.state));
  const top = rows.slice().sort((a, b) => a.rank - b.rank || b.score - a.score || a.team_id - b.team_id)[0];
  const lead = top.team_id === me || mine.rank === 1 || top.score <= 0 ? '' : `${name(top.team_id)} ${num(top.score)}`;
  const score = (g: PoolGame) => `${g.away} ${g.away_score ?? 0}, ${g.home} ${g.home_score ?? 0}`;
  // the scores that are moving (two fit the card), else the next game, else that the day is done
  const line = live.length ? live.slice(0, 2).map(score).join(' · ') + (live.length > 2 ? ` · +${live.length - 2}` : '')
    : ahead.length ? `Next: ${ahead[0].away} at ${ahead[0].home}`
    : 'Today’s games are in';
  // while everyone is level nobody is first, and 0 is the card's word for no place yet
  const level = rows.every((r) => r.score === rows[0].score);
  return { points: round1(mine.score), rank: level ? 0 : mine.rank, of: rows.length, live: live.length, left: ahead.length, line, lead, final };
}
