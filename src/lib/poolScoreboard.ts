// The pool scoreboard (migration 169): every game a pool runs, read into one shape. Each game's own engine keeps its
// rules; `pool_scoreboard()` ranks every game, leads with the pool's main game and carries each member's movement since
// the day began, so the Table page, the home's rank and anything built later read one thing whatever the kind.
import { useKept } from './keepState';
import { useRead } from './back';
import { usePoll } from './poll';
import { rpc } from './supabase';
import { lockPath } from './ics';
import { titled } from './plainWords';
import type { BoardKind } from './boardKinds.ts';

export { BOARD_KIND, kindOf, type BoardKind } from './boardKinds.ts';
export interface BoardRow { team_id: number; rank: number; score: number; possible: number | null; alive: boolean | null; line: string | null; move: number | null }
export interface BoardMine { rank: number; score: number; possible: number | null; alive: boolean | null; line: string | null; move: number | null; behind: number }
export interface BoardGame { key: string; kind: BoardKind; title: string; status: 'open' | 'done'; link: string; members: number; crown: boolean; mine: BoardMine | null; rows: BoardRow[] }
export interface Scoreboard { crown: string | null; games: BoardGame[] }

const num = (x: unknown) => (x == null ? null : Number(x));

export function usePoolScoreboard() {
  // undefined until it is known; `lost` says the last look at it didn't come back
  const [board, setBoard] = useKept<Scoreboard | null | undefined>('pool.board', undefined);
  const [lost, reload] = useRead(() => rpc<Scoreboard>('pool_scoreboard'), (b) => setBoard(b ? {
    crown: b.crown,
    games: (b.games ?? []).map((g) => titled({
      ...g,
      mine: g.mine ? { ...g.mine, score: Number(g.mine.score), possible: num(g.mine.possible), behind: Number(g.mine.behind ?? 0) } : null,
      rows: g.rows.map((r) => ({ ...r, score: Number(r.score), possible: num(r.possible) })),
    })),
  } : null));
  // the tables move with results: look again every minute while the page is on screen
  usePoll(reload, 60_000, true, [reload]);
  return { board, lost, reload };
}

// a row can't finish first: the game is on, it says what's still possible, and that's short of the leader
export const outOfIt = (g: BoardGame, r: BoardRow) => g.status === 'open' && r.possible != null && r.possible < (g.rows[0]?.score ?? 0);

// what's ahead on the pool's own events (pool_ahead, migration 264): the games about to be played and every pick that
// locks in the next day, with who still hasn't made it; the home's hero points at the soonest lock
export type AheadLock = { game: number; kind: string; title: string; round: string; at: string; matches?: number; under_way?: boolean; still_to_pick: string[]; of: number };
export type AheadGame = { fixture: number; event: string; home: string; away: string; at: string; series: string | null; game_no: number | null };
export type Ahead = { games: AheadGame[]; locks: AheadLock[]; members: number };
export function usePoolAhead(hours = 30) {
  const [ahead, setAhead] = useKept<Ahead | null | undefined>(`pool.ahead.${hours}`, undefined);
  const [, reload] = useRead(() => rpc<Ahead>('pool_ahead', { p_hours: hours }), (a) => setAhead(a ? { games: a.games ?? [], locks: (a.locks ?? []).map(titled), members: a.members ?? 0 } : null), [hours]);
  // a lock passes and a pick lands: look again every five minutes while the page is on screen
  usePoll(reload, 300_000, true, [reload]);
  return { ahead, reload };
}
// where a game's picks are made
export const lockLink = (l: AheadLock) => lockPath(l);
