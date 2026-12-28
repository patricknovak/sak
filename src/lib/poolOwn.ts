// The events a prediction pool plays on (migration 242: pool_competitions): its games, its automatic prop sheets, the
// event its question pack rides with. A pool's pages keep to them: the centres' switcher, the host's desk, the sport
// centre a link opens. A pool that follows nothing yet sees every event, to choose from; outside a pool, nothing to
// keep to (null); undefined while the list loads.
import { useRead } from './back';
import { useKept } from './keepState';
import type { PoolEvent } from './poolGames';
import { rpc } from './supabase';
import { useLeague } from './store';

export interface OwnComp { id: string; name: string; short: string | null; sport: string; format: string; ext_id: string | null }

const NOTHING: OwnComp[] = [];
export function usePoolCompetitions(): OwnComp[] | null | undefined {
  const { kind, league } = useLeague();
  const [rows, setRows] = useKept<OwnComp[] | undefined>('pool.own', undefined);
  // one that can't be read leaves every event to choose from, as in a pool that follows nothing yet, until it can be
  const [lost] = useRead(() => kind === 'predict' && rpc<OwnComp[]>('pool_competitions'), (r) => setRows(r ?? []), [kind, league?.league_id]);
  return kind === 'predict' ? rows ?? (lost ? NOTHING : undefined) : null;
}

// every event a pool can be played on, as pool_event_list has them; null until it is in. Several cards on a page want it:
// they ask once between them (28 December 2026)
let asked: { league: number; at: number; list: Promise<PoolEvent[]> } | null = null;
export function usePoolEvents(on = true): PoolEvent[] | null {
  const { league } = useLeague();
  const [events, setEvents] = useKept<PoolEvent[] | null>('pool.events', null);
  useRead(() => {
    if (!on) return null;
    const lid = league?.league_id ?? 0;
    if (!asked || asked.league !== lid || Date.now() - asked.at > 10_000) {
      asked = { league: lid, at: Date.now(), list: Promise.resolve(rpc<PoolEvent[]>('pool_event_list')).then((e) => e ?? []) };
      asked.list.catch(() => { asked = null; });
    }
    return asked.list;
  }, setEvents, [on, league?.league_id]);
  return events;
}
// whether a pool's page shows this event: always outside a pool, and in a pool following nothing yet; not while the
// pool's list is still loading, so another sport's event never flashes up first
export const follows = (own: OwnComp[] | null | undefined, id: string) => own === null || (own !== undefined && (!own.length || own.some((c) => c.id === id)));

// A sport's postseason belongs to a pool that follows the sport (24 November 2026): a pool started on the NFL's weeks
// follows 'nfl', and the playoffs are another event ('nfl-post-2026') that joins the list the night the field is set.
// The host's desk used to keep it behind "A game on another event"; it is the pool's own next thing, so Add a game
// leads with it and the pool's home tells the host the night it opens (PlayoffsOpen). An event played in series has
// no word for its rounds ("Week", "Matchweek"), which is how the start page tells a postseason too.
// College basketball counts as basketball here (1 December 2026): a March Madness pool started weeks ahead from a landing
// page plays the NBA as it stands (src/lib/comingEvents.ts), so the tournament is that pool's next thing too.
const FAMILY: Record<string, string> = { ncaab: 'nba' };
const family = (sport: string) => FAMILY[sport] ?? sport;
export const playoffOf = (own: OwnComp[] | null | undefined, e: { competition: string; sport: string; word?: string | null }) =>
  Array.isArray(own) && own.length > 0 && !e.word && !own.some((c) => c.id === e.competition) && own.some((c) => family(c.sport) === family(e.sport));
