// The Sports centre's leagues (#/sports, 6 December 2026): every league it carries, where ESPN's public feeds keep it
// (nhl-hub's sport-* tasks read them; the same feeds the pools engine and the fan zones already use), and which ones a
// member follows. The followed list is kept on the phone, so it needs no account and no database; it decides what
// the "My sports" page puts together (today's games and the headlines of every league followed).
import { useCallback, useEffect, useState } from 'react';
import { hub } from './nhlhub';
import { onRefresh } from './store';

export interface SportsLeague {
  key: string; // the page's own name for it: #/sports/<key>
  name: string; // in full
  short: string; // on a chip
  path: string; // ESPN's sport/league
  mark: string; // one emoji for the chip
  group: 'North America' | 'Soccer' | 'College';
  // what the desk has for it: soccer has no injury report and calls its leaders scorers (SportDesk works it out from the path)
  standings?: boolean;
}

export const SPORTS_LEAGUES: SportsLeague[] = [
  { key: 'nhl', name: 'NHL', short: 'NHL', path: 'hockey/nhl', mark: '🏒', group: 'North America' },
  { key: 'nfl', name: 'NFL', short: 'NFL', path: 'football/nfl', mark: '🏈', group: 'North America' },
  { key: 'nba', name: 'NBA', short: 'NBA', path: 'basketball/nba', mark: '🏀', group: 'North America' },
  { key: 'mlb', name: 'MLB', short: 'MLB', path: 'baseball/mlb', mark: '⚾', group: 'North America' },
  { key: 'wnba', name: 'WNBA', short: 'WNBA', path: 'basketball/wnba', mark: '🏀', group: 'North America' },
  { key: 'epl', name: 'Premier League', short: 'Premier League', path: 'soccer/eng.1', mark: '⚽', group: 'Soccer' },
  { key: 'mls', name: 'MLS', short: 'MLS', path: 'soccer/usa.1', mark: '⚽', group: 'Soccer' },
  { key: 'ucl', name: 'Champions League', short: 'Champions League', path: 'soccer/uefa.champions', mark: '⭐', group: 'Soccer' },
  { key: 'laliga', name: 'LaLiga', short: 'LaLiga', path: 'soccer/esp.1', mark: '⚽', group: 'Soccer' },
  { key: 'seriea', name: 'Serie A', short: 'Serie A', path: 'soccer/ita.1', mark: '⚽', group: 'Soccer' },
  { key: 'bundesliga', name: 'Bundesliga', short: 'Bundesliga', path: 'soccer/ger.1', mark: '⚽', group: 'Soccer' },
  { key: 'ligue1', name: 'Ligue 1', short: 'Ligue 1', path: 'soccer/fra.1', mark: '⚽', group: 'Soccer' },
  { key: 'cfb', name: 'College football', short: 'NCAA football', path: 'football/college-football', mark: '🏈', group: 'College', standings: false },
  { key: 'cbb', name: 'College basketball', short: 'NCAA hoops', path: 'basketball/mens-college-basketball', mark: '🏀', group: 'College', standings: false },
];
export const leagueByKey = (k: string | undefined) => SPORTS_LEAGUES.find((l) => l.key === k) ?? null;

// a hockey pool's crowd, in Canada: the big four, then the Premier League and MLS
const DEFAULT_FOLLOW = ['nhl', 'nfl', 'nba', 'mlb', 'epl', 'mls'];
const KEY = 'sp_sports_follow';
const read = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (Array.isArray(v)) return v.filter((k) => leagueByKey(k));
  } catch { /* nothing kept, or not ours */ }
  return DEFAULT_FOLLOW;
};
export function useFollowed() {
  const [list, setList] = useState<string[]>(read);
  const save = useCallback((next: string[]) => { setList(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ } }, []);
  const toggle = useCallback((k: string) => save(list.includes(k) ? list.filter((x) => x !== k) : [...list, k]), [list, save]);
  return { list, toggle, save };
}

// ── One league's games on one day
export interface Side {
  abbrev: string | null; name: string; short: string | null; logo: string | null; color: string | null;
  score: string | null; winner: boolean; record: string | null; rank: number | null; lines: string[];
  star: { name: string; line: string } | null;
}
export interface ScoreGame {
  id: string; at: string | null; state: 'pre' | 'in' | 'post'; detail: string | null; clock: string | null; period: number | null; postponed: boolean;
  home: Side | null; away: Side | null; venue: string | null; city: string | null; tv: string[]; note: string | null;
  odds: { line: string | null; total: number | null } | null; situation: string | null; link: string | null;
}
export interface ScoreDay { league: string | null; day: string | null; calendar: string[]; games: ScoreGame[]; at?: string; stale?: boolean; ttl?: number }

// A feed read with its age: `at` is when the server last read the source (the function says so), else when this phone got
// it. `refresh` asks the function itself, past the edge's copy, so a tap always brings the newest there is. `every` polls.
export function useFeed<T extends { at?: string; stale?: boolean }>(task: string, q: Record<string, string> | null, every?: number) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [got, setGot] = useState<number | null>(null);
  const qs = q ? JSON.stringify(q) : null;
  const load = useCallback(async (direct = false) => {
    if (!qs) return;
    setBusy(true);
    try { const d = await hub<T>(task, JSON.parse(qs), { direct }); setData(d); setErr(null); setGot(Date.now()); }
    catch (e) { setErr((e as Error).message ?? 'failed'); }
    finally { setBusy(false); }
  }, [task, qs]);
  useEffect(() => { setData(null); setErr(null); load(); }, [load]);
  useEffect(() => {
    if (!every) return;
    const i = setInterval(() => { if (document.visibilityState === 'visible') load(); }, every);
    return () => clearInterval(i);
  }, [every, load]);
  // pull to update (and the header's chip) reads the source again too, past the edge's copy
  useEffect(() => onRefresh(() => { load(true); }), [load]);
  // back to the app after a while away: read again rather than show what was there when it was left
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'visible' && got && Date.now() - got > 60_000) load(); };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [got, load]);
  const at = data?.at ? new Date(data.at).getTime() : got;
  return { data, err, busy, at, stale: !!data?.stale, refresh: () => load(true) };
}

// the date the way ESPN and the page's date strip both write it, in Eastern time like the rest of the league
export const etDate = (t: number) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
export const shiftDate = (d: string, n: number) => {
  const x = new Date(d + 'T12:00:00Z');
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
