// The Sports centre's leagues (#/sports, 6 December 2026): every league it carries, where ESPN's public feeds keep it
// (nhl-hub's sport-* tasks read them; the same feeds the pools engine and the fan zones already use), and which ones a
// member follows. The followed list is kept on the phone, so it needs no account and no database; it decides what
// the "My sports" page puts together (today's games and the headlines of every league followed).
import { useCallback, useEffect, useRef, useState } from 'react';
import { hub } from './nhlhub';
import { onRefresh } from './store';
import { clubGlow } from './format';
import { hueOf } from './clubOf';
import type { ClubGame, ClubRow, Moment, RosterMan, SportEvent, Week } from '../../supabase/functions/_shared/sportsDesk';
export type * from '../../supabase/functions/_shared/sportsDesk';
export * from './sportsBoard';

export interface SportsLeague {
  key: string; // the page's own name for it: #/sports/<key>
  name: string; // in full
  short: string; // on a chip
  path: string; // ESPN's sport/league
  mark: string; // one emoji for the chip
  group: 'North America' | 'Soccer' | 'College' | 'Golf, racing, tennis and fights';
  standings?: boolean; // false where there is no one table (college, golf, tennis, fights)
  rankings?: string; // what its polls or world rankings tab is called, where it has them
  moves?: boolean; // the league files its trades and signings
  event?: string; // not two teams and a score: a leaderboard, a race weekend, a draw or a card, and what its tab is called
  fans?: string; // its fan zones' own key (src/lib/fanVoice.ts)
}

export const SPORTS_LEAGUES: SportsLeague[] = [
  { key: 'nhl', name: 'NHL', short: 'NHL', path: 'hockey/nhl', mark: '🏒', group: 'North America', moves: true, fans: 'nhl' },
  { key: 'nfl', name: 'NFL', short: 'NFL', path: 'football/nfl', mark: '🏈', group: 'North America', moves: true, fans: 'nfl' },
  { key: 'nba', name: 'NBA', short: 'NBA', path: 'basketball/nba', mark: '🏀', group: 'North America', moves: true, fans: 'nba' },
  { key: 'mlb', name: 'MLB', short: 'MLB', path: 'baseball/mlb', mark: '⚾', group: 'North America', moves: true },
  { key: 'wnba', name: 'WNBA', short: 'WNBA', path: 'basketball/wnba', mark: '🏀', group: 'North America' },
  { key: 'epl', name: 'Premier League', short: 'Premier League', path: 'soccer/eng.1', mark: '⚽', group: 'Soccer', fans: 'epl' },
  { key: 'mls', name: 'MLS', short: 'MLS', path: 'soccer/usa.1', mark: '⚽', group: 'Soccer' },
  { key: 'ucl', name: 'Champions League', short: 'Champions League', path: 'soccer/uefa.champions', mark: '⭐', group: 'Soccer' },
  { key: 'uel', name: 'Europa League', short: 'Europa League', path: 'soccer/uefa.europa', mark: '⚽', group: 'Soccer' },
  { key: 'laliga', name: 'LaLiga', short: 'LaLiga', path: 'soccer/esp.1', mark: '⚽', group: 'Soccer' },
  { key: 'seriea', name: 'Serie A', short: 'Serie A', path: 'soccer/ita.1', mark: '⚽', group: 'Soccer' },
  { key: 'bundesliga', name: 'Bundesliga', short: 'Bundesliga', path: 'soccer/ger.1', mark: '⚽', group: 'Soccer' },
  { key: 'ligue1', name: 'Ligue 1', short: 'Ligue 1', path: 'soccer/fra.1', mark: '⚽', group: 'Soccer' },
  { key: 'efl', name: 'Championship', short: 'Championship', path: 'soccer/eng.2', mark: '⚽', group: 'Soccer' },
  { key: 'facup', name: 'FA Cup', short: 'FA Cup', path: 'soccer/eng.fa', mark: '🏆', group: 'Soccer', standings: false },
  { key: 'ligamx', name: 'Liga MX', short: 'Liga MX', path: 'soccer/mex.1', mark: '⚽', group: 'Soccer' },
  { key: 'nwsl', name: 'NWSL', short: 'NWSL', path: 'soccer/usa.nwsl', mark: '⚽', group: 'Soccer' },
  { key: 'pga', name: 'PGA Tour', short: 'PGA Tour', path: 'golf/pga', mark: '⛳', group: 'Golf, racing, tennis and fights', standings: false, event: 'Leaderboard' },
  { key: 'lpga', name: 'LPGA Tour', short: 'LPGA', path: 'golf/lpga', mark: '⛳', group: 'Golf, racing, tennis and fights', standings: false, event: 'Leaderboard' },
  { key: 'f1', name: 'Formula 1', short: 'F1', path: 'racing/f1', mark: '🏎️', group: 'Golf, racing, tennis and fights', event: 'Race weekend' },
  { key: 'atp', name: 'Men’s tennis', short: 'ATP', path: 'tennis/atp', mark: '🎾', group: 'Golf, racing, tennis and fights', standings: false, event: 'Matches', rankings: 'Rankings' },
  { key: 'wta', name: 'Women’s tennis', short: 'WTA', path: 'tennis/wta', mark: '🎾', group: 'Golf, racing, tennis and fights', standings: false, event: 'Matches', rankings: 'Rankings' },
  { key: 'ufc', name: 'UFC', short: 'UFC', path: 'mma/ufc', mark: '🥊', group: 'Golf, racing, tennis and fights', standings: false, event: 'Fight card' },
  { key: 'cfb', name: 'College football', short: 'NCAA football', path: 'football/college-football', mark: '🏈', group: 'College', standings: false, rankings: 'Top 25' },
  { key: 'cbb', name: 'College basketball', short: 'NCAA hoops', path: 'basketball/mens-college-basketball', mark: '🏀', group: 'College', standings: false, rankings: 'Top 25' },
  { key: 'wcbb', name: 'Women’s college basketball', short: 'NCAA women', path: 'basketball/womens-college-basketball', mark: '🏀', group: 'College', standings: false, rankings: 'Top 25' },
];
export const leagueByKey = (k: string | undefined) => SPORTS_LEAGUES.find((l) => l.key === k) ?? null;

// a club as its crest and its colour want it (src/lib/clubOf.ts). The league says which sport it plays: who a club plays
// comes with no logo and no colour, so the letters are all there is to go by
type AnyClub = { name: string; abbrev?: string | null; logo?: string | null; color?: string | null };
const crestSport = (l: SportsLeague) => (l.path.startsWith('soccer/') ? 'soccer' : l.path.endsWith('college-basketball') ? 'ncaab' : l.key);
export const clubIn = (l: SportsLeague, c: AnyClub) => ({ sport: crestSport(l), name: c.name, short: c.abbrev ?? null, logo: c.logo ?? null, color: c.color ?? null });
export const glowIn = (l: SportsLeague, c: AnyClub | null | undefined) => clubGlow(null, (c && hueOf(clubIn(l, c))) ?? undefined);
// soccer names the home side first, everyone else the visitors
export const homeFirst = (l: SportsLeague) => l.path.startsWith('soccer/');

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

// The clubs a member follows, kept on the phone beside the leagues. Every reader on the page hears a change at once.
export interface FollowedClub { league: string; id: string; name: string; short: string | null; abbrev: string | null; logo: string | null; color: string | null }
export const MAX_CLUBS = 10;
const CLUBS = 'sp_sports_clubs';
const readClubs = (): FollowedClub[] => {
  try {
    const v = JSON.parse(localStorage.getItem(CLUBS) ?? '[]');
    return Array.isArray(v) ? v.filter((c) => c && typeof c.name === 'string' && /^\d+$/.test(String(c.id)) && leagueByKey(c.league)).slice(0, MAX_CLUBS) : [];
  } catch { return []; }
};
const hears = new Set<(c: FollowedClub[]) => void>();
export function useClubs() {
  const [clubs, setClubs] = useState<FollowedClub[]>(readClubs);
  useEffect(() => { hears.add(setClubs); return () => { hears.delete(setClubs); }; }, []);
  const follows = useCallback((league: string, id: string | null | undefined) => clubs.some((c) => c.league === league && c.id === id), [clubs]);
  const toggle = useCallback((c: FollowedClub) => {
    const now = readClubs();
    const on = now.some((x) => x.league === c.league && x.id === c.id);
    const next = on ? now.filter((x) => !(x.league === c.league && x.id === c.id)) : [...now, c].slice(0, MAX_CLUBS);
    try { localStorage.setItem(CLUBS, JSON.stringify(next)); } catch { /* private mode: for this visit only */ }
    hears.forEach((f) => f(next));
  }, []);
  return { clubs, follows, toggle, full: clubs.length >= MAX_CLUBS };
}

// ── One league's games on one day
export interface Side {
  id?: string | null; abbrev: string | null; name: string; short: string | null; logo: string | null; color: string | null;
  score: string | null; winner: boolean; record: string | null; rank: number | null; lines: string[];
  star: { name: string; line: string } | null; shootout?: string | null; starter?: string | null;
}
export interface ScoreGame {
  id: string; at: string | null; state: 'pre' | 'in' | 'post'; detail: string | null; clock: string | null; period: number | null; postponed: boolean; tbd?: boolean;
  home: Side | null; away: Side | null; venue: string | null; city: string | null; tv: string[]; note: string | null;
  odds: { line: string | null; total: number | null } | null; situation: string | null; link: string | null;
  moments?: Moment[]; recap?: string | null;
}
export interface ScoreDay { league: string | null; day: string | null; calendar: string[]; weeks?: Week[]; games: ScoreGame[]; at?: string; stale?: boolean; ttl?: number }
export interface Story { id: string; headline: string; blurb: string | null; image: string | null; link: string | null; at: string | null; premium: boolean; tags: string[]; video?: boolean; game?: string | null }
export interface EventDay { events: SportEvent[]; calendar: { name: string; at: string; end: string | null }[]; at?: string; stale?: boolean }
export interface ClubDay {
  club: ClubRow & { record: string | null; standing: string | null; venue: string | null }; games: ClubGame[]; roster: { name: string; rows: RosterMan[] }[]; news: Story[];
  injuries: { name: string; pos: string | null; status: string; part: string | null; back: string | null; note: string | null }[]; at?: string; stale?: boolean;
}

// The last answer to each question this visit (28 December 2026, docs/DEVELOPMENT.md §9.153): going back to a board, a game or
// a club shows it at once, its age on it, while it is asked for again. One half an hour old is another board and isn't shown.
const ANSWERS = 60, OLD = 30 * 60_000;
const answers = new Map<string, { d: unknown; got: number }>();
export function lastAnswer<T>(task: string, q: Record<string, string>): { d: T; got: number } | null {
  const had = answers.get(`${task} ${JSON.stringify(q)}`);
  return had && Date.now() - had.got < OLD ? had as { d: T; got: number } : null;
}
export function keepAnswer(task: string, q: Record<string, string>, d: unknown) {
  const k = `${task} ${JSON.stringify(q)}`;
  answers.delete(k);   // the newest last, so the oldest is the one let go
  answers.set(k, { d, got: Date.now() });
  if (answers.size > ANSWERS) answers.delete(answers.keys().next().value!);
}

// A feed read with its age: `at` is when the server last read the source (the function says so), else when this phone got
// it. `refresh` asks the function itself, past the edge's copy, so a tap always brings the newest there is. `every` polls.
export function useFeed<T extends { at?: string; stale?: boolean }>(task: string, q: Record<string, string> | null, every?: number, good?: (d: T) => boolean) {
  const [had] = useState(() => (q ? lastAnswer<T>(task, q) : null));
  const [data, setData] = useState<T | null>(had?.d ?? null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [got, setGot] = useState<number | null>(had?.got ?? null);
  const qs = q ? JSON.stringify(q) : null;
  // `good` is whether an answer is the one asked for; and an answer to a question the page has moved on from is dropped
  const check = useRef(good);
  check.current = good;
  const asked = useRef(0);
  const load = useCallback(async (direct = false) => {
    if (!qs) return;
    const mine = ++asked.current, now = JSON.parse(qs) as Record<string, string>;
    setBusy(true);
    try {
      const d = await hub<T>(task, now, { direct });
      if (check.current && !check.current(d)) throw new Error('nothing came back');
      keepAnswer(task, now, d);
      if (mine !== asked.current) return;
      setData(d); setErr(null); setGot(Date.now());
    } catch (e) { if (mine === asked.current) setErr((e as Error).message ?? 'failed'); }
    finally { if (mine === asked.current) setBusy(false); }
  }, [task, qs]);
  useEffect(() => {
    const was = qs ? lastAnswer<T>(task, JSON.parse(qs) as Record<string, string>) : null;
    setData(was?.d ?? null); setGot(was?.got ?? null); setErr(null);
    load();
  }, [load]); // eslint-disable-line react-hooks/exhaustive-deps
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
