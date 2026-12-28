// Loaders for the heavier projection data, fetched only on the pages that need it and cached for the visit:
// every player's projected stat line, range and factors, and the rest of the season's NHL schedule.
import { useEffect, useState } from 'react';
import { selectAll } from './supabase';
import type { Game, NhlTeam, ProjDetail } from './types';
import { supabase } from './supabase';
import { etToday } from './format';

// One read, shared by every part of the site that asks and good for half an hour. A part drawn again (its page gone back to)
// starts from what was read last, so nothing it works out comes in late a second time; a read that fails leaves that standing.
function shared<T>(read: () => PromiseLike<T>, none: T) {
  let asked: Promise<T> | null = null, at = 0, last: T | null = null;
  const load = () => {
    if (!asked || Date.now() - at > 30 * 60_000) {
      at = Date.now();
      asked = Promise.resolve(read()).then((x) => (last = x), (e) => { asked = null; throw e; });
    }
    return asked;
  };
  return function useShared(): T | null {
    const [v, set] = useState(last);
    useEffect(() => {
      let on = true;
      load().then((x) => { if (on) set(() => x); }, () => { if (on) set((was) => was ?? none); });
      return () => { on = false; };
    }, []);
    return v;
  };
}

export const useProjDetails = shared<Map<number, ProjDetail>>(() => selectAll<ProjDetail>('players', 'id,proj_stats,proj_gp,proj_meta', 1000, ['id'])
  .then((rows) => new Map(rows.filter((r) => r.proj_stats || r.proj_meta).map((r) => [r.id, r]))), new Map());

export const useSeasonGames = shared<Game[]>(() => {
  const today = etToday();
  return selectAll<Game>('games', 'id,date,start_utc,home,away,state,home_score,away_score,period,clock', 1000, ['id'])
    .then((rows) => rows.filter((g) => g.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.start_utc.localeCompare(b.start_utc)));
}, []);

// NHL playoff odds and expected playoff games per NHL team (nhl-sync?task=standings keeps them fresh)
export const useNhlOdds = shared<Map<string, NhlTeam>>(() => supabase.from('nhl_teams').select('*')
  .then(({ data }) => new Map(((data ?? []) as NhlTeam[]).map((t) => [t.abbrev, { ...t, playoff_odds: Number(t.playoff_odds), exp_po_games: Number(t.exp_po_games) }]))), new Map());

// the stats worth projecting, by position group
export const PROJ_SK = ['g', 'a', 'pts', 'pm', 'ppp', 'sog', 'hit', 'blk', 'pim', 'gwg'];
export const PROJ_G = ['gs', 'w', 'l', 'otl', 'sv', 'ga', 'sho', 'svp'];
export const toneCls = { good: 'text-emerald-300', bad: 'text-red-300', info: 'text-sky-200' } as const;
export const toneIcon = { good: '▲', bad: '▼', info: '•' } as const;
