// The Lock Screen card's numbers (docs/DEVELOPMENT.md §9.74), worked out of a night's frozen lineups, box-score lines
// and games. One rule for the app, which reads them from the league's live room (src/lib/liveNight.ts), and for
// nhl-sync, which reads them from the database to update a card whose app is closed. No imports, so the test can run
// it (supabase/tests/lock-night.test.mjs).
type NightIn = {
  games: { id: number; state: string }[];
  snaps: { team_id: number; player_id: number; slot: string; game_id: number }[];
  pgs: { player_id: number; game_id: number; fpts: number }[];
};
type SwingIn = { kind: string; team?: number; player?: number; d?: number; what?: Record<string, number> };

// the card's numbers; the names are the Swift ContentState's (ios/App/Shared/NightActivity.swift)
export type NightState = { points: number; rank: number; of: number; live: number; left: number; line: string; lead: string; final: boolean };

const BENCH = new Set(['BN', 'IR', 'IR+', 'NA']);
const round1 = (n: number) => Math.round(n * 10) / 10;
const pts = (n: number) => (Number.isInteger(round1(n)) ? String(round1(n)) : round1(n).toFixed(1));
// "Connor McDavid" on a strip an inch wide is "McDavid"
export const lastName = (name: string) => name.trim().split(/\s+/).slice(1).join(' ') || name.trim();

type Names = { team: (id: number) => string; player: (id: number) => string; did: (what?: Record<string, number>) => string };
type States = { live: (state: string) => boolean; final: (state: string) => boolean };

// One member's night from what the live room holds: the frozen lineups (`snaps`), every player's line (`pgs`) and
// the games. Starters only, the way the scoreboard counts; a team with nobody dressed still ranks, on zero.
export function nightState(night: NightIn, me: number, teams: number[], names: Names, states: States, swings: SwingIn[] = []): NightState | null {
  const game = new Map(night.games.map((g) => [g.id, g]));
  const line = new Map(night.pgs.map((p) => [`${p.game_id}:${p.player_id}`, p.fpts]));
  const total = new Map<number, number>(teams.map((t) => [t, 0]));
  let live = 0, left = 0, mine = 0, best = 0, bestPts = 0;
  for (const s of night.snaps) {
    if (BENCH.has(s.slot)) continue;
    total.set(s.team_id, (total.get(s.team_id) ?? 0) + Number(line.get(`${s.game_id}:${s.player_id}`) ?? 0));
    if (s.team_id !== me) continue;
    mine++;
    const got = Number(line.get(`${s.game_id}:${s.player_id}`) ?? 0);
    if (got > bestPts) { bestPts = got; best = s.player_id; }
    const g = game.get(s.game_id);
    if (g && states.live(g.state)) live++;
    else if (g && !states.final(g.state)) left++;
  }
  if (!total.has(me)) return null;
  const final = night.games.length > 0 && night.games.every((g) => states.final(g.state));
  const table = [...total.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const my = total.get(me) ?? 0;
  // tied teams share the better place, the way the scoreboard ranks the night; while everyone is level nobody is first,
  // and 0 is the card's word for no place yet
  const [topTeam, topPts] = table[0];
  const rank = table.every(([, p]) => p === topPts) ? 0 : table.findIndex(([, p]) => p === my) + 1;
  const lead = topTeam === me || topPts <= 0 ? '' : `${names.team(topTeam)} ${pts(topPts)}`;
  // the last thing one of the member's own starters did, else what the night still holds
  const last = [...swings].reverse().find((x) => x.kind === 'p' && x.team === me && (x.d ?? 0) > 0 && x.player != null);
  let words = '';
  if (last) {
    words = `${lastName(names.player(last.player!))}: ${names.did(last.what).toLowerCase()}, +${pts(last.d ?? 0)}`;
  } else if (best && bestPts > 0) words = `${lastName(names.player(best))} leads your night, ${pts(bestPts)}`;
  else if (!mine) words = 'Nobody in your lineup yet';
  else if (!final && !live && !left) words = 'Your night is in';
  // otherwise the card's own counts say it (two on the ice, three to play, Final)
  return { points: round1(my), rank, of: table.length, live, left, line: words, lead, final };
}

