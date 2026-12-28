// Loaders for the heavier projection data, fetched only on the pages that need it and cached for the visit:
// every player's projected stat line, range and factors, and the rest of the season's NHL schedule.
import { useEffect, useSyncExternalStore } from 'react';
import { onRefresh, useWhenBack } from './back';
import { got, selectAll, supabase } from './supabase';
import type { Game, NhlTeam, ProjDetail } from './types';
import { etToday } from './format';

// One read, shared by every part of the site that asks and good for half an hour. A part drawn again (its page gone back to)
// starts from what was read last, so nothing it works out comes in late a second time; a read that fails leaves that
// standing. `is` is null until it has been read: a schedule that couldn't be read is not a season without games, and it is
// asked for again by itself once there is a way through (`lost` meanwhile).
interface Shared<T> { is: T | null; lost: boolean }
function shared<T>(read: () => PromiseLike<T>) {
  let asked: Promise<void> | null = null, at = 0, now: Shared<T> = { is: null, lost: false };
  const drawn = new Set<() => void>();
  const say = (next: Shared<T>) => { now = next; for (const draw of [...drawn]) draw(); };
  const again = () => {
    if (!asked || Date.now() - at > 30 * 60_000) {
      at = Date.now();
      asked = Promise.resolve(read()).then((is) => say({ is, lost: false }), (e) => { console.warn('shared', e); asked = null; say({ is: now.is, lost: true }); });
    }
    return asked;
  };
  const watch = (draw: () => void) => { drawn.add(draw); return () => { drawn.delete(draw); }; };
  return function useShared(): Shared<T> & { again: () => Promise<void> } {
    const { is, lost } = useSyncExternalStore(watch, () => now);
    useEffect(() => { void again(); }, []);
    useEffect(() => onRefresh(() => { void again(); }), []);   // an app left open overnight: the schedule it holds is yesterday's
    useWhenBack(lost, again);
    return { is, lost, again };
  };
}

export const useProjections = shared<Map<number, ProjDetail>>(() => selectAll<ProjDetail>('players', 'id,proj_stats,proj_gp,proj_meta', 1000, ['id'])
  .then((rows) => new Map(rows.filter((r) => r.proj_stats || r.proj_meta).map((r) => [r.id, r]))));
export const useProjDetails = () => useProjections().is;

export const useSchedule = shared<Game[]>(() => {
  const today = etToday();
  return selectAll<Game>('games', 'id,date,start_utc,home,away,state,home_score,away_score,period,clock', 1000, ['id'])
    .then((rows) => rows.filter((g) => g.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.start_utc.localeCompare(b.start_utc)));
});
export const useSeasonGames = () => useSchedule().is;

// NHL playoff odds and expected playoff games per NHL team (nhl-sync?task=standings keeps them fresh)
export const usePlayoffOdds = shared<Map<string, NhlTeam>>(async () => {
  const rows = (got(await supabase.from('nhl_teams').select('*')) ?? []) as NhlTeam[];
  return new Map(rows.map((t) => [t.abbrev, { ...t, playoff_odds: Number(t.playoff_odds), exp_po_games: Number(t.exp_po_games) }]));
});
export const useNhlOdds = () => usePlayoffOdds().is;

// the stats worth projecting, by position group
export const PROJ_SK = ['g', 'a', 'pts', 'pm', 'ppp', 'sog', 'hit', 'blk', 'pim', 'gwg'];
export const PROJ_G = ['gs', 'w', 'l', 'otl', 'sv', 'ga', 'sho', 'svp'];
export const toneCls = { good: 'text-emerald-300', bad: 'text-red-300', info: 'text-sky-200' } as const;
export const toneIcon = { good: '▲', bad: '▼', info: '•' } as const;
