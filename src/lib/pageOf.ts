// Which of a member's leagues a page belongs to (docs/DEVELOPMENT.md §9.149). The lineup, the scoreboard, the trades and
// the rest are a fantasy league's; the picks are a prediction pool's. The phone's own doors lead straight to them ("My
// lineup" and "Live scores" on the app's icon, "make my picks" said to Siri, a bookmark), whichever league is open, and
// with the other kind open they drew a hockey page inside a pool about a TV show. PageOf (src/components/PageOf.tsx)
// asks here which league the member means.
export type LeagueKind = 'fantasy' | 'predict';
export interface MyLeague {
  league_id: number; slug: string; name: string; short?: string | null; kind: LeagueKind; status?: string; role?: string;
  brand?: { colors?: { gold?: string } } | null; summary?: { rank?: number; of?: number } | null;
}

// the member's leagues that have the page: their own of that kind, one being played ahead of one still being set up.
// A page about their own team (`own`) leaves out a league they only watch.
export function withPage(mine: MyLeague[], kind: LeagueKind, own = false): MyLeague[] {
  const has = mine.filter((l) => l.kind === kind && !(own && l.role === 'spectator'));
  const on = has.filter((l) => l.status !== 'setup');
  return on.length ? on : has;
}

// A league opens by loading the app again on it. If it wouldn't open (a seat just given up, a stale list), the page would
// ask for it again on every load, round and round; one try, and a second within a few seconds goes home instead.
const TRIED = 'sp-page-of', FOR = 20_000;
export function mayTry(id: number, now = Date.now()): boolean {
  try {
    const [was, at] = (sessionStorage.getItem(TRIED) ?? '').split(':').map(Number);
    if (was === id && now - at < FOR) return false;
    sessionStorage.setItem(TRIED, `${id}:${now}`);
  } catch { /* no storage: one try is all there is to lose */ }
  return true;
}
export const opened = () => { try { sessionStorage.removeItem(TRIED); } catch { /* no storage */ } };
