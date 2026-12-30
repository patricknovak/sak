import { said } from './plainWords.ts';
// What a pool says about the games before anything has happened in them (28 December 2026, docs/DEVELOPMENT.md §9.147).
// The top of the pool's home used to read the games' table, where everyone has a row from the minute they join: a friend
// who had picked nothing was told "Picks: In" and "53% chance to win", and the one thing to do sat five cards down. The
// games' own list (`pool_games_list`) knows what waits on the member and when it locks, so the top of the page, the card
// at its foot and the menu all read that.

export interface HeroGame { id: number; kind: string; title: string; status: string; locked?: boolean; to_pick: number; next_lock: string | null }
interface Row { rank: number; score: number; line: string | null }
interface Game { rows: Row[]; mine: { rank: number; score: number; line: string | null } | null }

const at = (g: { next_lock: string | null }) => (g.next_lock ? Date.parse(g.next_lock) : Infinity);
// one sheet, one order, one box of players: these are made once, before the first game. The rest are picked round by round
const ONCE = ['wins', 'bracket', 'rank', 'players', 'props'];
// a sweepstake deals its own clubs from the hat and asks nothing of anyone
const asks = (g: HeroGame) => g.status === 'open' && g.kind !== 'sweep' && !(g.locked && ONCE.includes(g.kind));

/** The games still waiting on the member, the soonest lock first. */
export const waitingOn = <G extends HeroGame>(games: readonly G[] | null | undefined): G[] =>
  (games ?? []).filter((g) => asks(g) && g.to_pick > 0).sort((a, b) => at(a) - at(b) || a.id - b.id);

/** The "Picks" tile: how many are still to make, or that they are all in. */
export function picksTile(games: readonly HeroGame[]): { text: string; left: number } {
  const left = waitingOn(games).reduce((n, g) => n + (g.kind === 'pickem' || g.kind === 'series' ? g.to_pick : 1), 0);
  return { left, text: left ? `${left} to go` : games.some((g) => g.status === 'open') ? 'All in' : 'Done' };
}

/** The soonest lock on any game still going. */
export function nextLock(games: readonly HeroGame[] | null | undefined, now: number): number | null {
  const t = (games ?? []).filter((g) => g.status === 'open').map(at).filter((x) => Number.isFinite(x) && x > now);
  return t.length ? Math.min(...t) : null;
}

/** The one thing to do next, in the words of the game it is in. */
export function firstJob(g: HeroGame): { title: string; left: string } {
  const title = { pickem: 'Make your picks', series: 'Make your picks', bracket: 'Fill in your bracket', rank: 'Rank the teams', players: 'Pick your players',
    props: said('Fill in the prop sheet'), squares: 'Claim your squares', streak: 'Make your pick for the day', wins: 'Call the season’s wins' }[g.kind] ?? 'Make your picks';
  return { title, left: g.kind === 'pickem' || g.kind === 'series' ? `${g.to_pick} to pick` : '' };
}

/** Nobody is ahead of anybody yet: a points game with no points in it, or coins nobody has spent. A place would be a guess. */
export const allLevel = (g: Pick<Game, 'rows'>, coins = false) => g.rows.every((r) => r.rank === 1) && (coins || g.rows.every((r) => r.score === 0));

// the database's own words for a row with nothing in it ("Nothing picked yet", "No bracket yet", "Not ranked yet")
const nothingIn = (line: string | null | undefined) => /^(Nothing|No|Not)\b.*\byet$/.test(line ?? '');
const played = (r: { score: number; line: string | null }) => r.score > 0 || !nothingIn(r.line);
/** A chance to win says something once two people are in the game and one of them has picked. */
export const chancesTell = (g: Game) => g.rows.length > 1 && g.rows.some(played);
/** And the member's own, once they have. */
export const myChanceTells = (g: Game) => chancesTell(g) && !!g.mine && played(g.mine);

/** Places in a game's own table, as the pool's Table ranks them (`_pool_ranked`): points, then the closest tiebreaker,
 *  level on both share a place; none at all while nobody has a point. */
export function placesIn(rows: readonly { team_id: number; points: number; tiebreak: number | null }[]): Map<number, number | null> {
  const ahead = (a: typeof rows[number], b: typeof rows[number]) => a.points > b.points || (a.points === b.points && (a.tiebreak ?? Infinity) < (b.tiebreak ?? Infinity));
  const begun = rows.some((r) => r.points > 0);
  return new Map(rows.map((r) => [r.team_id, begun ? 1 + rows.filter((x) => ahead(x, r)).length : null]));
}
