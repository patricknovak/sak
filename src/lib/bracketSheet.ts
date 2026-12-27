// The sheet a host prints for the wall: their pool's NFL playoff bracket with its name, a code to scan and the short join
// link (27 December 2026, docs/DEVELOPMENT.md §9.140). The rules, kept free of the page and the server so the node tests
// can load them: which pool has one to print, and the teams to put on it. Only the NFL's bracket from wild card weekend
// is drawn; it is the one whose shape the paper has.
import { COMING } from './comingEvents.ts';

export const SHEET_EVENT = 'nfl-post-2026';
type Game = { kind?: string; status?: string; locked?: boolean; competition: string; from_round?: number | null; next_lock: string | null };

// the pool's bracket while it can still be filled in, or 'coming' in the weeks before it opens. Nothing after the lock
// (there is nothing left to hand out), and nothing between the morning after the field is set and the host adding the
// bracket: the home already asks for that (PlayoffsOpen), and a sheet saying "opens Sunday" would be out of date.
export function sheetFor<G extends Game>(games: G[] | null | undefined, coming: string | null | undefined, now = Date.now()): G | 'coming' | null {
  const g = (games ?? []).find((x) => (x.kind ?? 'bracket') === 'bracket' && (x.status ?? 'open') === 'open' && !x.locked && x.competition === SHEET_EVENT
    && (x.from_round ?? 1) === 1 && !!x.next_lock && Date.parse(x.next_lock) > now);
  if (g) return g;
  return coming === SHEET_EVENT && now < Date.parse(COMING[SHEET_EVENT].remind) ? 'coming' : null;
}

type Side = { id: number; name: string } | null;
type Bracket = { series: { round: number; conf?: string | null; high: Side; low: Side }[]; reseed?: { seeds: Record<string, number>; byes: { conf: string; club: NonNullable<Side> }[] } | null };
export type SheetTeams = Record<'AFC' | 'NFC', string[]>;
// "Washington Commanders" is wider than its line; every NFL team is known by its last word
const nick = (name: string) => name.trim().split(/\s+/).pop() ?? name;

// the fourteen teams by seed, from the pool's own bracket; null (the lines are left to write on) unless every one is there
export function sheetTeams(b: Bracket | null | undefined): SheetTeams | null {
  if (!b?.reseed) return null;
  const { seeds, byes } = b.reseed;
  const one = (conf: 'AFC' | 'NFC') => {
    const out: string[] = [];
    const put = (c: Side) => { const s = c ? seeds[String(c.id)] : 0; if (c && s >= 1 && s <= 7 && !out[s - 1]) out[s - 1] = nick(c.name); };
    byes.filter((x) => x.conf === conf).forEach((x) => put(x.club));
    b.series.filter((x) => x.round === 1 && x.conf === conf).forEach((x) => { put(x.high); put(x.low); });
    return out;
  };
  const t = { AFC: one('AFC'), NFC: one('NFC') };
  return [t.AFC, t.NFC].every((l) => l.filter(Boolean).length === 7) ? t : null;
}
