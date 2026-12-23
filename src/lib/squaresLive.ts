// A squares grid while its game is on (docs/POOL-TYPES.md §2.6): who takes the square a score names, what the next
// score would do to it, and the moments worth telling the member about. The rules are the database's own (_squares_cell
// and _squares_owner, migration 167), read here only to look one score ahead; what a square is paid is never worked
// out on the phone. e2e/app-squares-live.spec.ts holds it.
export interface DigitSet { top: number[]; side: number[] }
export interface Claim { cell: string; team_id: number }

// the square a score names: the row from the side club's last digit, the column from the top club's
export function cellFor(set: DigitSet, size: number, top: number, side: number): string {
  const k = 10 / size;
  return `sq:${Math.floor(set.side.indexOf(side % 10) / k)}:${Math.floor(set.top.indexOf(top % 10) / k)}`;
}

// who takes it: its owner, or the next claimed square along the rows, round to the top
export function takerOf(claims: Claim[], size: number, cell: string): Claim | null {
  const at = (c: string) => { const [, r, k] = c.split(':').map(Number); return r * size + k; };
  const from = at(cell), all = size * size;
  let best: Claim | null = null, gap = all;
  for (const c of claims) { const d = (at(c.cell) - from + all) % all; if (d < gap) { gap = d; best = c; } }
  return best;
}

// the scores a sport's next play brings, in its own words. Basketball has none: a basket every half a minute is no news
// by the time a phone shows it.
export function scoreSteps(w: { start: string; score: string; period: string }): { what: string; add: number }[] {
  if (w.score === 'goals') return [{ what: 'goal', add: 1 }];
  if (w.score === 'runs') return [{ what: 'run', add: 1 }, { what: 'two runs', add: 2 }];
  if (w.score === 'points' && w.start === 'kickoff') return [{ what: 'field goal', add: 3 }, { what: 'touchdown + kick', add: 7 }];
  return [];
}

export interface NextScore { club: 'top' | 'side'; what: string; top: number; side: number; cell: string; to: string; team_id: number }
export function nextScores(set: DigitSet, size: number, claims: Claim[], words: { start: string; score: string; period: string }, top: number, side: number): NextScore[] {
  const out: NextScore[] = [];
  for (const club of ['top', 'side'] as const) for (const s of scoreSteps(words)) {
    const t = top + (club === 'top' ? s.add : 0), d = side + (club === 'side' ? s.add : 0);
    const cell = cellFor(set, size, t, d), o = takerOf(claims, size, cell);
    if (o) out.push({ club, what: s.what, top: t, side: d, cell, to: o.cell, team_id: o.team_id });
  }
  return out;
}

// What this phone last saw of a grid, and what has happened since that is worth a moment. A first look tells only of the
// last day, so an old grid opened again after an update doesn't throw a party.
export interface Seen { drawn: boolean; paid: string[]; lead: boolean }
export interface GridNow { drawnAt: string | null; pays: { key: string; coins: number; mine: boolean; at: string }[]; lead: boolean }
export type Moment = { kind: 'won'; coins: number; keys: string[] } | { kind: 'lead' } | { kind: 'draw' };
const DAY = 864e5;
export const seenOf = (g: GridNow): Seen => ({ drawn: !!g.drawnAt, paid: g.pays.map((p) => p.key), lead: g.lead });
// `watching`: the grid was on screen for the read before this one, so taking the lead is news and not the state of play
export function momentOf(was: Seen | null, g: GridNow, watching: boolean, now = Date.now()): Moment | null {
  const fresh = (at: string) => now - Date.parse(at) < DAY;
  const won = g.pays.filter((p) => p.mine && p.coins > 0 && (was ? !was.paid.includes(p.key) : true) && fresh(p.at));
  if (won.length) return { kind: 'won', coins: won.reduce((s, p) => s + p.coins, 0), keys: won.map((p) => p.key) };
  if (g.drawnAt && !(was?.drawn) && fresh(g.drawnAt) && !g.pays.length) return { kind: 'draw' };
  if (watching && was && g.lead && !was.lead) return { kind: 'lead' };
  return null;
}
