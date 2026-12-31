import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { configured, got, selectAll, realtimeChannel, RT_PRIVATE, signInHeld, signInStored, supabase } from './supabase';
import { busy, cutOff } from './line';
import { MISSED } from './lineRow';
import { isBack, REFRESH_EVENT, whenBack } from './back';
import type {
  DraftPick, DraftState, Game, League, Notification, Player, PlayerSeason, PlayerStatus, PlayerWindow, Roster, Standing, Team,
} from './types';
import { etCalendarToday, etToday, setLeagueDayHold } from './format';
import { applyBrandColors, brandOf, SAK_BRAND, type Brand } from './brand';
import { applyHomeIcon } from './homeIcon';
import { calledOff, isFinal, NHL, type SportConfig } from './sport';
import { hostLeague, tabLeague, type HostLeague } from './host';
import { keepClear, keepRead, keepWrite, type Kept } from './keep';
import { setIconBadge } from './webBadge';
import { useDraftRoom } from './draftRoom';

interface Store {
  ready: boolean;
  // the first load after sign-in didn't all come back, for want of a way through ('line') or because the server had trouble
  // of its own ('busy'); retryLoad reads it again behind the opening screen
  loadFailed: false | 'line' | 'busy';
  retryLoad: () => void;
  session: Session | null;
  me: Team | null;
  league: League | null;
  host: HostLeague | null;      // the league this address belongs to (league by host), if any
  hostElsewhere: boolean;       // signed in on a league's address the GM isn't in: the page shows their own league
  brand: Brand;                // names, wordmark, trophies for the league on screen (SaK defaults)
  sport: SportConfig;          // the sport the league plays (sports row, migration 135; the NHL until it loads)
  kind: 'fantasy' | 'predict'; // a fantasy league, or a prediction pool (questions only, migration 145)
  teams: Team[];               // GMs only
  spectators: Team[];          // spectator passes (chat, bets, no roster)
  can: (what: string) => boolean;
  team: (id: number | null | undefined) => Team | undefined;
  players: Map<number, Player>;
  rosters: Roster[];
  owner: Map<number, Roster>;
  picks: DraftPick[];
  draft: DraftState | null;
  standings: Standing[];
  playoffs: Standing[];         // NHL-playoff games only, a separate table and prize pot
  cup: Standing[];              // the SAK Cup: the whole year, regular season plus playoffs
  season: Map<number, PlayerSeason>;
  windows: Map<number, Record<string, PlayerWindow>>;   // per-player stats by timeframe (season / 30 / 14 / 7 days)
  games: Game[];               // today + upcoming week
  gamesByTeam: (nhl: string | null | undefined, date?: string) => Game | undefined;
  notifications: Notification[];
  gameStatus: (id: number, date?: string) => PlayerStatus | undefined;   // will he play? (today, or a given day)
  freshNews: Map<number, number>;   // players with headlines, trades, injury or lineup news in the last 48 hours
  online: Set<number>;
  draftRoom: boolean;           // the draft room at the edge is live: the clock and the picks come from it
  refresh: (what?: Table[]) => Promise<boolean>;
  serverOffset: number;        // ms to add to Date.now() to match the database clock
  leagueDay: string;           // today for the league: last night until its final game ends
  gamesLive: boolean;          // a game is on, or drops the puck within half an hour: what live polls key on
  // tonight's fantasy points, player by player, for the league day: read once each time a box score moves (stats_gen by
  // realtime, migration 248) and shared by every page, so every page shows the same number at the same moment
  dayPoints: Map<number, DayPoint>;
  pointsDay: string;           // the day dayPoints holds (the league day when it was read)
  // the league's live room hands over tonight's points (all of them on joining, then what moved): while it does, the
  // store reads none of its own (E5's edge half: one read a league, not one a phone)
  roomPoints: (day: string, rows: ({ player_id: number } & DayPoint)[], full: boolean) => void;
  // how fresh what's on screen is (6 December 2026, Patrick: "you can tell if you have live data or old data"): whether
  // the realtime line is open, whether the phone is online, and when the app last read the server without an error
  sync: Sync;
  // read everything again now (pull to refresh, the header's chip): every table this sign-in has loaded, and the pages'
  // own data through the 'sak:refresh' event (onRefresh in back.ts). Resolves true when every read came back
  refreshAll: () => Promise<boolean>;
}

export interface Sync {
  rt: 'connecting' | 'live' | 'down';   // the realtime line that pushes scores, rosters and standings as they move
  online: boolean;                     // the phone says it has a connection
  at: number;                          // when the last read came back clean (ms; 0 before the first)
  busy: boolean;                       // a full refresh is on its way
  failed: boolean;                     // the last full refresh had a read that failed
}

export interface DayPoint { fpts: number; stats: Record<string, number>; game_id: number; nhl_team: string | null; updated_at: string | null }

type Table = 'league' | 'teams' | 'rosters' | 'picks' | 'draft' | 'standings' | 'season' | 'windows' | 'games' | 'notifications' | 'players' | 'gameday' | 'points';

// The hockey tables: every NHL player, his season and his recent form, and the game-day news about them. A fantasy
// league reads them on nearly every page, so they load before its first page shows. A prediction pool's own pages never
// read them, so in a pool they wait until something does (a player's card from a box pool, NHL centre): reading
// `players`, `season`, `windows`, `gameStatus` or `freshNews` from the store loads them then.
const ON_DEMAND: Table[] = ['players', 'season', 'windows', 'gameday'];
// and tonight's fantasy points, which a pool doesn't have: these wait until the league says what kind it is
const HOCKEY: Table[] = [...ON_DEMAND, 'points'];
// what kind of league this sign-in opened last time on this address, so a fantasy league's hockey tables can start
// loading before the league row has said so (a guess for speed only: the league row decides)
type Kind = 'fantasy' | 'predict';
const kindKey = (uid: string, league: number | string) => `sak-kind:${uid}:${league}`;
const readKind = (k: string): Kind | null => { try { const v = localStorage.getItem(k); return v === 'fantasy' || v === 'predict' ? v : null; } catch { return null; } };
const writeKind = (k: string, v: Kind) => { try { localStorage.setItem(k, v); } catch { /* private window: no guess next time */ } };

const Ctx = createContext<Store | null>(null);

// what the phone keeps of a league between visits (src/lib/keep.ts)
interface KeptLeague {
  league: League; brand: Brand; kind: Kind; sport: SportConfig; allTeams: Team[]; players: Map<number, Player>; rosters: Roster[];
  picks: DraftPick[]; draft: DraftState | null; standings: Standing[]; playoffs: Standing[]; cup: Standing[];
  season: Map<number, PlayerSeason>; windows: Map<number, Record<string, PlayerWindow>>; games: Game[]; notifications: Notification[];
  dayPoints?: { day: string; pts: Map<number, DayPoint> };
}

export function LeagueProvider({ children }: { children: ReactNode }) {
  // Opened on the sign-in this browser holds, before anyone is asked to renew it (they last an hour, so most visits begin
  // with one that has run out): the league as it was last seen is on screen at once, and with no signal at all
  const [session, setSession] = useState<Session | null>(() => (configured ? signInHeld() : null));
  const [authReady, setAuthReady] = useState(!configured || !!session);
  const [league, setLeague] = useState<League | null>(null);
  const [brand, setBrand] = useState<Brand>(SAK_BRAND);
  const [kind, setKind] = useState<'fantasy' | 'predict'>('fantasy');
  const [sport, setSport] = useState<SportConfig>(NHL);
  // a game that can't change the numbers any more: over, postponed or cancelled (read from loaders and timers)
  const sportRef = useRef(sport);
  sportRef.current = sport;
  const settled = (state: string) => isFinal(sportRef.current, state) || calledOff(sportRef.current, state);
  // league by host: which league this address is, worked out once before anything loads, so the sign-in page wears its
  // brand and every request names it
  const [host, setHost] = useState<HostLeague | null>(null);
  const [hostReady, setHostReady] = useState(!configured);
  useEffect(() => {
    if (!configured) return;
    hostLeague().then((l) => { setHost(l); if (l) setBrand(brandOf(l.brand, l.short_name)); setHostReady(true); });
  }, []);
  const [allTeams, setAllTeams] = useState<Team[]>([]);
  const teams = useMemo(() => allTeams.filter((t) => t.role !== 'spectator'), [allTeams]);      // the eight GMs
  const spectators = useMemo(() => allTeams.filter((t) => t.role === 'spectator'), [allTeams]);
  const [players, setPlayers] = useState<Map<number, Player>>(new Map());
  const [rosters, setRosters] = useState<Roster[]>([]);
  const [picks, setPicks] = useState<DraftPick[]>([]);
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [standings, setStandings] = useState<Standing[]>([]);
  const [playoffs, setPlayoffs] = useState<Standing[]>([]);
  const [cup, setCup] = useState<Standing[]>([]);
  const [season, setSeason] = useState<Map<number, PlayerSeason>>(new Map());
  const [windows, setWindows] = useState<Map<number, Record<string, PlayerWindow>>>(new Map());
  const [games, setGames] = useState<Game[]>([]);
  const [dayPoints, setDayPoints] = useState<{ day: string; pts: Map<number, DayPoint> }>({ day: '', pts: new Map() });
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [statuses, setStatuses] = useState<Map<string, PlayerStatus>>(new Map());
  const [freshNews, setFreshNews] = useState<Map<number, number>>(new Map());
  const [online, setOnline] = useState<Set<number>>(new Set());
  const [loaded, setLoaded] = useState(false);
  // the first load didn't all come back (no connection, most often): the door says so instead of "you're not in a pool",
  // and reads again when asked or when the phone is back online
  const [loadFailed, setLoadFailed] = useState<false | 'line' | 'busy'>(false);
  const [loadTry, setLoadTry] = useState(0);
  const retryLoad = useCallback(() => { setLoaded(false); setLoadTry((n) => n + 1); }, []);
  const [serverOffset, setServerOffset] = useState(0);
  const [sync, setSync] = useState<Sync>(() => ({ rt: 'connecting', online: typeof navigator === 'undefined' || navigator.onLine !== false, at: 0, busy: false, failed: false }));
  const patchSync = useCallback((p: Partial<Sync>) => setSync((s) => {
    for (const k of Object.keys(p) as (keyof Sync)[]) if (s[k] !== p[k]) return { ...s, ...p };
    return s;
  }), []);

  useEffect(() => {
    if (!configured) return;
    // nobody signed in, while this browser still holds a sign-in, is one that couldn't be renewed just now: it stands
    const signedIn = (s: Session | null) => { if (s || !signInStored()) setSession(s); };
    supabase.auth.getSession().then(({ data }) => { signedIn(data.session); setAuthReady(true); });
    // signing out (or a deleted account) takes the copy kept on this phone with it
    const { data } = supabase.auth.onAuthStateChange((e, s) => { if (e === 'SIGNED_OUT') { keepKey.current = null; void keepClear(); setIconBadge(0); setSession(null); } else signedIn(s); });
    return () => data.subscription.unsubscribe();
  }, []);

  const me = useMemo(() => allTeams.find((t) => t.user_id === session?.user.id) ?? null, [allTeams, session]);
  // GMs can do everything; a spectator only what the commissioner left switched on
  const can = useCallback((what: string) => !me || me.role !== 'spectator' || (me.perms?.active !== false && me.perms?.[what] !== false), [me]);
  // you're always online to yourself, even before presence syncs
  useEffect(() => { if (me) setOnline((o) => (o.has(me.id) ? o : new Set([...o, me.id]))); }, [me?.id]);
  // the league's colour themes the page (SaK's gold is the default the stylesheet already draws)
  const markOf = league?.league_id ?? host?.id;
  useEffect(() => { applyBrandColors(brand.colors.gold, markOf === 1); }, [brand.colors.gold, markOf]);
  // and its mark, on the tab and on a phone's Home Screen: the product's, or the founding league's own crest
  useEffect(() => { applyHomeIcon(markOf); }, [markOf]);
  const meRef = useRef(me);
  meRef.current = me;
  const gamesRef = useRef<Game[]>([]);
  gamesRef.current = games;
  // when the live room last handed over points: while it is feeding them, the store leaves its own reads alone
  const roomFedAt = useRef(0);
  const roomFed = () => Date.now() - roomFedAt.current < 90_000;
  const roomPoints = useCallback((day: string, rows: ({ player_id: number } & DayPoint)[], full: boolean) => {
    roomFedAt.current = Date.now();
    if (!rows.length && !full) return;   // the room is still feeding, and nothing moved
    setDayPoints((cur) => {
      if (day !== etToday()) return cur;
      const m = full || cur.day !== day ? new Map<number, DayPoint>() : new Map(cur.pts);
      for (const r of rows) m.set(r.player_id, { fpts: Number(r.fpts), stats: r.stats ?? {}, game_id: r.game_id, nhl_team: r.nhl_team, updated_at: r.updated_at ?? null });
      return { day, pts: m };
    });
  }, []);
  const kindRef = useRef(kind);
  kindRef.current = kind;

  // The league as this phone last saw it (src/lib/keep.ts, docs/DEVELOPMENT.md §9.87): the app opens on it at once and
  // the first read lands behind it. Tonight's points are opened on only while it is still the same league day, and the
  // game-day statuses are left out: they are only ever right now. It is written once a first read has come back
  // whole, and again each time the app is put away.
  const snap = useRef<KeptLeague | null>(null);
  snap.current = league ? { league, brand, kind, sport, allTeams, players, rosters, picks, draft, standings, playoffs, cup, season, windows, games, notifications, dayPoints } : null;
  const keepKey = useRef<string | null>(null);
  const keepOk = useRef(false);
  const keepNow = useCallback(() => { if (keepKey.current && keepOk.current && snap.current) void keepWrite(keepKey.current, snap.current); }, []);
  useEffect(() => {
    const away = () => { if (document.visibilityState === 'hidden') keepNow(); };
    document.addEventListener('visibilitychange', away);
    window.addEventListener('pagehide', keepNow);
    return () => { document.removeEventListener('visibilitychange', away); window.removeEventListener('pagehide', keepNow); };
  }, [keepNow]);

  const loaders: Record<Table, () => Promise<void>> = useMemo(() => ({
    league: async () => {
      const data = got(await supabase.from('league').select('*').maybeSingle());
      const lg = got(await supabase.from('leagues').select('brand,short_name,sport,kind').eq('id', (data as League | null)?.league_id ?? 1).maybeSingle()) as { brand: unknown; short_name: string | null; sport: string | null; kind: string | null } | null;
      // hockey is compiled in; another sport's description comes from its row. Read before anything is set, and a row that
      // couldn't be read is a read that failed: a league drawn in hockey's words, and kept that way on the phone, is not an
      // answer (§9.179). A sport with no row is hockey's, as it always was
      const code = (lg?.sport as string | null) ?? 'nhl';
      const cfg = code === 'nhl' ? null : (got(await supabase.from('sports').select('config').eq('id', code).maybeSingle()) as { config: Partial<SportConfig> | null } | null)?.config ?? null;
      // the league and what kind it is, together: what the live line below asks for hangs on both
      if (data) setLeague(data as League);
      setBrand(brandOf(lg?.brand as Partial<Brand> | null, lg?.short_name as string | null));
      // the ref at once too: the first load reads it the moment this returns, before the next render
      kindRef.current = lg?.kind === 'predict' ? 'predict' : 'fantasy';
      setKind(kindRef.current);
      // words merge key by key: a row that names only some of them keeps hockey's for the rest
      setSport(cfg ? { ...NHL, ...cfg, words: { ...NHL.words, ...(cfg.words ?? {}) } } : NHL);
    },
    teams: async () => { const data = got(await supabase.from('teams').select('*').order('id')); if (data) setAllTeams(data as Team[]); },
    players: async () => {
      const rows = await selectAll<Player>('league_players', 'id,name,first,last_name,pos,elig,nhl_team,num,headshot,last_fp,proj,proj_gp,rank,status,last_stats,injury_note,injury_status,injury_date,injury_return,injury_part,injury_list', 1000, ['id']);
      setPlayers(new Map(rows.map((p) => [p.id, p])));
    },
    rosters: async () => setRosters(await selectAll<Roster>('rosters')),
    picks: async () => setPicks(await selectAll<DraftPick>('draft_picks')),
    draft: async () => { const data = got(await supabase.from('draft_state').select('*').maybeSingle()); if (data) setDraft(data as DraftState); },
    standings: async () => {
      const [data, po, cp] = (await Promise.all([supabase.from('standings').select('*'), supabase.from('playoff_standings').select('*'), supabase.from('sak_cup_standings').select('*')])).map(got);
      if (data) setStandings(data as Standing[]);
      if (po) setPlayoffs((po as Standing[]).map((r) => ({ ...r, moves: 0 })));
      if (cp) setCup((cp as Standing[]).map((r) => ({ ...r, moves: 0 })));
    },
    season: async () => {
      const rows = await selectAll<PlayerSeason>('player_season');
      setSeason(new Map(rows.map((r) => [r.player_id, r])));
    },
    windows: async () => {
      const rows = await selectAll<PlayerWindow>('player_windows', '*', 1000, ['player_id', 'win']);
      const m = new Map<number, Record<string, PlayerWindow>>();
      for (const r of rows) { const w = m.get(r.player_id) ?? {}; w[r.win] = r; m.set(r.player_id, w); }
      setWindows(m);
    },
    games: async () => {
      // from yesterday: last night's games may still be going after midnight
      const today = new Date(new Date(etCalendarToday() + 'T12:00:00Z').getTime() - 86400000).toISOString().slice(0, 10);
      const end = new Date(Date.now() + 8 * 86400000).toISOString().slice(0, 10);
      const data = got(await supabase.from('games').select('*').gte('date', today).lte('date', end).order('start_utc'));
      if (data) {
        // set the league-day hold before anything renders with these games (a late game from last night still on)
        const going = (data as Game[]).some((g) => g.date === today && new Date(g.start_utc).getTime() <= Date.now() && !settled(g.state));
        setLeagueDayHold(going ? today : null);
        setGames(data as Game[]);
      }
    },
    points: async () => {
      const day = etToday();
      // a prediction pool has no lineups: nothing on its pages reads fantasy points
      if (kindRef.current !== 'fantasy') { setDayPoints({ day, pts: new Map() }); return; }
      const rows = await selectAll<{ player_id: number; game_id: number; nhl_team: string | null; fpts: number; stats: Record<string, number>; updated_at: string | null }>('league_games', 'player_id,game_id,nhl_team,fpts,stats,updated_at', 1000, ['player_id', 'game_id'], (q) => q.eq('date', day));
      setDayPoints({ day, pts: new Map(rows.map((r) => [r.player_id, { fpts: Number(r.fpts), stats: r.stats ?? {}, game_id: r.game_id, nhl_team: r.nhl_team, updated_at: r.updated_at }])) });
    },
    notifications: async () => {
      const data = got(await supabase.from('notifications').select('*').order('id', { ascending: false }).limit(50));
      if (data) setNotifications(data as Notification[]);
    },
    gameday: async () => {
      const today = etToday();
      const since = new Date(Date.now() - 48 * 3600000).toISOString();
      const [st, nw, ev] = (await Promise.all([
        supabase.from('player_status').select('*').gte('date', today),
        supabase.from('news').select('player_ids').gte('published', since),
        supabase.from('player_events').select('player_id').gte('at', since),
      ])).map(got);
      if (st) setStatuses(new Map((st as PlayerStatus[]).map((s) => [`${s.player_id}|${s.date}`, s])));
      const fresh = new Map<number, number>();
      for (const n of (nw ?? []) as { player_ids: number[] }[]) for (const id of n.player_ids ?? []) fresh.set(id, (fresh.get(id) ?? 0) + 1);
      for (const e of (ev ?? []) as { player_id: number }[]) fresh.set(e.player_id, (fresh.get(e.player_id) ?? 0) + 1);
      setFreshNews(fresh);
    },
  }), []);

  // the tables loaded at least once since sign-in, and whether the hockey tables wait to be asked for (a pool)
  const requested = useRef(new Set<Table>());
  // A read that never got through, as against one the server refused: everything is read again, by itself, once there is a
  // way (back.ts), until all of it has come back
  const netDown = useRef(false);
  const waiting = useRef<(() => void) | null>(null);
  const catchUp = useRef(() => {});
  // A table the server couldn't answer for just now, with the line to it open (busy, docs/DEVELOPMENT.md §9.179): that table
  // alone is asked for again, less and less often, as a part of a page is. Not everything: a database out of breath is not
  // helped by every phone asking for all of it, and the live line has been bringing the rest all along
  const owed = useRef(new Map<Table, () => void>());
  const behind = useRef(new Set<Table>()); // the tables whose last read failed, whatever the reason
  const askFor = useRef<(t: Table) => void>(() => {});
  const landed = useCallback((t: Table) => { behind.current.delete(t); owed.current.get(t)?.(); owed.current.delete(t); }, []);
  const letGo = useCallback(() => { for (const off of owed.current.values()) off(); owed.current.clear(); behind.current.clear(); }, []);
  const lost = useCallback((e: unknown, t: Table) => {
    behind.current.add(t);
    if (!cutOff(e)) return;
    if (busy(e)) { if (!owed.current.has(t)) owed.current.set(t, whenBack(() => askFor.current(t))); return; }
    netDown.current = true;
    waiting.current ??= whenBack(() => catchUp.current());
  }, []);
  const whole = useCallback(() => { waiting.current?.(); waiting.current = null; }, []);
  useEffect(() => () => { whole(); letGo(); }, [whole, letGo]);
  const onDemand = useRef(false);
  const came = useRef(false); // anything at all has come back since the league was opened
  const answered = useRef(new Set<Table>()); // the tables that have, on this opening
  const firstOver = useRef(false);   // the first load has been through its tables, whether or not they all came back
  const refresh = useCallback(async (what?: Table[]): Promise<boolean> => {
    // in a pool, a hockey table nothing has read yet stays unloaded: the first read loads it fresh (need, below)
    const keys = (what ?? (Object.keys(loaders) as Table[])).filter((k) => !(onDemand.current && ON_DEMAND.includes(k) && !requested.current.has(k)));
    for (const k of keys) requested.current.add(k);
    let ok = true;
    await Promise.all(keys.map((k) => loaders[k]().then(() => { came.current = true; answered.current.add(k); landed(k); }, (e) => { ok = false; lost(e, k); console.warn('load', k, e); })));
    // every read came back: what's on screen matches the server as of now
    if (ok && keys.length) {
      const all = !behind.current.size;
      patchSync(all ? { at: Date.now(), failed: false } : { at: Date.now() });
      // and with no table behind, everything has come back, if a table at a time: worth keeping, as after a whole read
      if (all && firstOver.current && !keepOk.current && !waiting.current) { keepOk.current = true; window.setTimeout(keepNow, 1500); }
    }
    return ok;
  }, [loaders, lost, landed, patchSync, keepNow]);
  askFor.current = (t) => { void refresh([t]); };
  // everything again, now: every table this sign-in has read, then the pages' own data
  const allBusy = useRef<Promise<boolean> | null>(null);
  const refreshAll = useCallback(() => {
    if (allBusy.current) return allBusy.current;
    patchSync({ busy: true });
    const p = refresh([...requested.current]).then((ok) => {
      window.dispatchEvent(new Event(REFRESH_EVENT));
      patchSync({ busy: false, failed: !ok, online: navigator.onLine !== false || ok });
      if (ok) whole();
      // opened with no signal, and whole now: worth keeping
      if (ok && firstOver.current && !keepOk.current) { keepOk.current = true; window.setTimeout(keepNow, 1500); }
      return ok;
    }).finally(() => { allBusy.current = null; });
    allBusy.current = p;
    return p;
  }, [refresh, patchSync, keepNow, whole]);
  // a page read one of the hockey tables in a pool: load it now (once; refreshes keep it current from then on)
  const need = (t: Table) => {
    if (!onDemand.current || requested.current.has(t)) return;
    requested.current.add(t);
    loaders[t]().then(() => landed(t), (e) => { lost(e, t); console.warn('load', t, e); });
  };

  // initial load once signed in. Keyed on who is signed in, not the session object: Supabase hands out a new session
  // on every token refresh and when the app comes back to the foreground, and reloading everything then would
  // rebuild every screen under the GM
  const uid = session?.user.id ?? null;
  useEffect(() => {
    // signed out, or another league: nothing is owed for the one before
    letGo();
    if (!session || !hostReady) { setLoaded(false); return; }
    let alive = true, opened = false;
    onDemand.current = false;
    requested.current.clear();
    answered.current.clear();
    netDown.current = false;
    firstOver.current = false;
    // The first load. Everything but the hockey tables starts at once; they follow the league row, which says whether
    // this is a fantasy league (all of them, before the first page shows, as always) or a pool (none of them until a
    // page reads one). When the address or the last visit says it's a fantasy league, they start at once too.
    (async () => {
      const lid = tabLeague() ?? host?.id ?? 0;
      const key = kindKey(session.user.id, lid);
      const guess = host && lid === host.id && host.kind ? host.kind : readKind(key);
      // Open on what this phone last saw, if it kept a copy. A slow phone's storage is not waited for, and is opened on all
      // the same when it answers before the server has: with no signal it is all there is
      keepKey.current = `${session.user.id}:${lid}`;
      keepOk.current = false;
      came.current = false;
      const openOn = (kept: Kept<KeptLeague> | null) => {
        const old = kept?.data;
        if (!alive || opened || came.current || !old?.league || !Array.isArray(old.allTeams) || (lid && old.league.league_id !== lid)) return;
        setLeague(old.league); setBrand(old.brand); setSport(old.sport); kindRef.current = old.kind; setKind(old.kind);
        setAllTeams(old.allTeams); setPlayers(old.players); setRosters(old.rosters); setPicks(old.picks); setDraft(old.draft);
        setStandings(old.standings); setPlayoffs(old.playoffs); setCup(old.cup); setSeason(old.season); setWindows(old.windows);
        setGames(old.games); setNotifications(old.notifications);
        if (old.dayPoints?.day === etToday()) setDayPoints(old.dayPoints);
        // the chip says how old these are until the fresh read lands
        patchSync({ at: kept!.at });
        setLoaded(true);
        opened = true;
      };
      const kept = keepRead<KeptLeague>(keepKey.current).catch(() => null).then(openOn);
      const within = (ms: number) => Promise.race([kept, new Promise<void>((r) => setTimeout(r, ms))]);
      await within(400);
      if (!alive) return false;
      const rest = (Object.keys(loaders) as Table[]).filter((k) => k !== 'league' && !HOCKEY.includes(k));
      const base = refresh(rest);
      const early = guess === 'fantasy' ? refresh(HOCKEY) : null;
      const first = await refresh(['league']);
      if (!first && !opened) await within(5000);
      const k = kindRef.current;
      writeKind(key, k);
      if (k === 'predict') {
        // a pool: the page shows once its own tables are in (a wrong guess's hockey load finishes behind it)
        onDemand.current = true;
        return first && (await Promise.all([base, refresh(['points'])])).every(Boolean);
      }
      return first && (await Promise.all([base, early ?? refresh(HOCKEY)])).every(Boolean);
    })().then((ok) => {
      if (!alive) return;
      firstOver.current = true;
      // With a copy on screen there is nothing to open: what didn't come back is read again behind it. Without one, a first
      // read that never learned who this is or which league is open has nothing true to draw, whatever stopped it: the door
      // says so, where the page would have said "you're not in a pool" or drawn the founding league (§9.179). With both
      // known the league opens, and what is missing is asked for again behind it
      const shut = !ok && !opened && (!answered.current.has('teams') || !answered.current.has('league'));
      // which it was, for the door's words: nothing to check on the reader's side when the server answered and couldn't
      setLoadFailed(shut && (netDown.current || navigator.onLine === false ? 'line' : 'busy'));
      // the door tries by itself whatever shut it, less and less often, and reads everything when it does: no table is
      // asked for alone behind it. A fault of the database's own would wait for nothing otherwise
      if (shut) { letGo(); waiting.current ??= whenBack(() => catchUp.current()); }
      else if (!netDown.current) whole();
      patchSync({ failed: !ok });
      setLoaded(true);
      // a whole first read: keep it (after the render that holds it)
      if (ok) { whole(); keepOk.current = true; window.setTimeout(keepNow, 1500); }
    });
    // measure clock skew against the database so every phone shows the same pick clock
    const t0 = Date.now();
    fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/team_directory?select=id&limit=1`, { headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY } })
      .then((r) => {
        const d = r.headers.get('date');
        if (d) setServerOffset(new Date(d).getTime() + 500 - (t0 + Date.now()) / 2);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [uid, hostReady, refresh, loadTry]); // eslint-disable-line react-hooks/exhaustive-deps

  // realtime: refetch the affected table (debounced) whenever the database changes. A league's own tables are heard
  // for this league only (inserts and updates carry league_id, so the filter holds them back at the server); deletes
  // can't be filtered by Realtime, so they are still heard from every league and only cost a refetch. Nothing is heard
  // before the league is known, and a pool hears no rosters, draft or box scores: it has none, and a hockey night's are
  // thousands of rows.
  const rtLeague = league?.league_id ?? null, rtFantasy = kind === 'fantasy';
  // the line is opened afresh (a new epoch) when it drops, and when the phone comes back from a long sleep: a socket a
  // phone put to sleep can look open while nothing comes down it, and whatever moved in the meantime was never heard
  const [rtEpoch, setRtEpoch] = useState(0);
  const rtRetry = useRef(0);
  const rtLive = useRef(false);
  const door = useRef(false), drafting = useRef(false);
  door.current = !!loadFailed;
  // There is a way through again: a league on screen is read again, with a fresh live line unless this one is open, and a
  // phone still at the door is let in
  catchUp.current = () => {
    if (door.current) { retryLoad(); return; }
    void refreshAll();
    if (!rtLive.current) setRtEpoch((e) => e + 1);
  };
  useEffect(() => {
    if (!session) return;
    let closing = false, resting = false, retry = 0;
    rtLive.current = false;
    const timers = new Map<Table, number>();
    const bump = (t: Table, delay = 250) => {
      clearTimeout(timers.get(t));
      // through refresh, so a pool's hockey tables nothing has read stay unloaded
      timers.set(t, window.setTimeout(() => refresh([t]), delay));
    };
    const map: Record<string, Table[]> = {
      // The rules row lives in league_rules (the `league` the site reads is a view of the caller's row), so its changes arrive
      // under that name. Never ask for `league` itself: a view can't be listened to, and the one table that can't be takes the
      // whole line down with it (docs/DEVELOPMENT.md §9.168)
      league_rules: ['league'], teams: ['teams'], notifications: ['notifications'], games: ['games'],
      ...(rtFantasy ? { rosters: ['rosters', 'standings'], draft_picks: ['picks'], draft_state: ['draft'], transactions: ['standings'], player_status: ['gameday'] } : {}),
    };
    const perLeague = new Set(['league_rules', 'teams', 'rosters', 'draft_picks', 'draft_state', 'notifications', 'transactions']);
    // The rows of the games that moved are laid over the slate together, a moment after the first of them: every other
    // reader of the slate is drawn again each time, and the hour's schedule comes as a hundred rows at once
    const moved = new Map<number, Game>();
    let laid = 0;
    const lay = () => { laid = 0; const rows = new Map(moved); moved.clear(); setGames((all) => all.map((g) => (rows.has(g.id) ? { ...g, ...rows.get(g.id) } : g))); };
    const from = Date.now();
    const ch = rtLeague == null ? null : realtimeChannel('league-db');
    if (ch) for (const table of Object.keys(map)) {
      const on = (payload: { new: Record<string, unknown> | null }) => {
        // draft state is latency-sensitive: apply it directly
        if (table === 'draft_state' && payload.new && 'status' in payload.new) { setDraft(payload.new as unknown as DraftState); return; }
        // a game's score and clock (the clock job writes them every 20 seconds while a game is on, migration 247): the
        // row is applied as it comes, so every page moves together without reading the slate again
        if (table === 'games' && payload.new && 'id' in payload.new) {
          const row = payload.new as unknown as Game;
          if (gamesRef.current.some((g) => g.id === row.id)) { moved.set(row.id, row); laid ||= window.setTimeout(lay, 60); return; }
        }
        map[table].forEach((t) => bump(t, table === 'games' ? 2000 : 250));
      };
      if (perLeague.has(table)) {
        const filter = `league_id=eq.${rtLeague}`;
        ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter }, on);
        ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table, filter }, on);
        ch.on('postgres_changes', { event: 'DELETE', schema: 'public', table }, on);
      } else {
        ch.on('postgres_changes', { event: '*', schema: 'public', table }, on);
      }
    }
    // the box scores moved (stats_gen, migration 248): tonight's points and the standings read once, for every page
    if (rtFantasy) ch?.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'stats_gen' }, () => { if (!roomFed()) bump('points', 3000); bump('standings', 3000); });
    patchSync({ rt: 'connecting' });
    ch?.subscribe((status) => {
      if (closing || resting) return;
      if (status === 'SUBSCRIBED') {
        patchSync({ rt: 'live' });
        rtLive.current = true;
        clearTimeout(retry);
        retry = 0;
        // back after a drop, or a while in opening: read what moved while nothing was heard (a line reopened after a sleep
        // follows a full read), or everything, when something couldn't be read meanwhile
        if ((rtRetry.current > 0 || (firstOver.current && Date.now() - from > 3000)) && !waiting.current) refresh(['games', 'standings', 'rosters', 'notifications', 'points', 'draft', 'picks']);
        if (rtRetry.current > 0) isBack();
        rtRetry.current = 0;
      } else if ((status as string) === MISSED) {
        // a row moved that this line was not told, having been a stranger's for a moment (§9.190): it is read
        if (firstOver.current && !waiting.current) refresh(['games', 'standings', 'rosters', 'notifications', 'points', 'draft', 'picks']);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        patchSync({ rt: 'down' });
        rtLive.current = false;
        // try again on a widening wait (5 s, 10 s, 20 s... a minute at most); the minute tick keeps the numbers coming meanwhile
        if (!retry) {
          const wait = Math.min(60_000, 5_000 * 2 ** rtRetry.current);
          rtRetry.current++;
          retry = window.setTimeout(() => setRtEpoch((e) => e + 1), wait);
        }
      }
    });
    // live scoring: while a game is on (or about to drop the puck) standings refresh every minute and season stats
    // every 5; with nothing on, the numbers can't move, so every 5 and every 30. Game starts and finals arrive by
    // realtime on `games`, which flips the pace without waiting for a tick.
    let tick = 0;
    const i1 = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      tick++;
      const live = gamesRef.current.some((g) => !settled(g.state) && Date.parse(g.start_utc) - 30 * 60_000 <= Date.now());
      // scores, clocks and points arrive by realtime as they move; this is the backstop for a dropped connection
      if (tick % 5 === 0) refresh(live && !roomFed() ? ['standings', 'games', 'points'] : ['standings', 'games']);
      if (live ? tick % 5 === 0 : tick % 30 === 0) refresh(['season', 'windows', 'gameday']);
      // the players (projections, injuries, who's on a roster) were read once at sign-in; an app left open for days
      // kept the first copy, so they read again every hour
      if (tick % 60 === 0) refresh(['players', 'league', 'teams']);
    }, 60_000);
    // back on screen. A short look away reads what moves on a game night; a long one (the phone slept, the app sat in the
    // background) reads everything again and opens a fresh line, so nothing on screen is older than the moment it came back.
    // So a line nobody is looking at is let go after a minute: a page left open on a desk would hear tens of thousands of
    // rows a day, and each is counted (docs/DEVELOPMENT.md §9.168). A draft keeps it, for the tab that says it's your pick
    let hiddenAt = 0, rest = 0;
    const turnedAway = () => {
      hiddenAt = Date.now();
      rest = window.setTimeout(() => { if (!ch || drafting.current) return; resting = true; rtLive.current = false; clearTimeout(retry); supabase.removeChannel(ch); }, 60_000);
    };
    if (document.visibilityState !== 'visible') turnedAway();
    const onVis = () => {
      clearTimeout(rest);
      if (document.visibilityState !== 'visible') { turnedAway(); return; }
      const away = hiddenAt ? Date.now() - hiddenAt : 0;
      hiddenAt = 0;
      if (resting || away > 60_000) { refreshAll(); setRtEpoch((e) => e + 1); }
      else refresh(['draft', 'picks', 'rosters', 'standings', 'notifications', 'gameday', 'games', 'points']);
    };
    document.addEventListener('visibilitychange', onVis);
    // the connection: gone says so at once; back reads everything and opens a fresh line
    const onOff = () => patchSync({ online: false });
    const onOn = () => { patchSync({ online: true }); if (door.current) return; refreshAll(); setRtEpoch((e) => e + 1); };
    window.addEventListener('offline', onOff);
    window.addEventListener('online', onOn);
    return () => {
      closing = true;
      clearTimeout(retry);
      clearTimeout(rest);
      if (laid) { clearTimeout(laid); lay(); }
      if (ch && !resting) supabase.removeChannel(ch);
      clearInterval(i1);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('offline', onOff);
      window.removeEventListener('online', onOn);
      timers.forEach((t) => clearTimeout(t));
    };
  }, [uid, loaders, refresh, rtLeague, rtFantasy, rtEpoch]); // eslint-disable-line react-hooks/exhaustive-deps

  // presence: who's online right now, GMs and spectators alike. Everyone in a league shares its 'online:<league>'
  // topic, so wait for any previous copy (a quick sign-out/in) to finish leaving before joining again.
  const presenceLeague = league?.league_id ?? 1;
  useEffect(() => {
    if (!me) return;
    let ch: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;
    (async () => {
      try {
        await Promise.all(supabase.getChannels().filter((c) => c.topic.startsWith('realtime:online')).map((c) => supabase.removeChannel(c)));
        if (cancelled) return;
        const c = supabase.channel(`online:${presenceLeague}`, { config: { private: RT_PRIVATE, presence: { key: String(me.id) } } });
        ch = c;
        c.on('presence', { event: 'sync' }, () => {
          setOnline(new Set([me.id, ...Object.keys(c.presenceState()).map(Number)]));
        }).subscribe(async (status) => {
          if (status === 'SUBSCRIBED') await c.track({ at: Date.now() });
        });
      } catch (e) { console.warn('presence unavailable', e); }
    })();
    supabase.rpc('touch_seen').then(() => {}, () => {});
    return () => { cancelled = true; if (ch) supabase.removeChannel(ch); };
  }, [me?.id, presenceLeague]);

  const draftLive = draft?.status === 'live' || draft?.status === 'paused' || (draft?.status === 'scheduled' && draft.order_set);
  drafting.current = draftLive;
  // the draft room at the edge (lib/draftRoom): it keeps the pick clock and pushes every pick the moment it's made.
  // Its word is taken for the draft and the picks it carries, so the board moves the moment a pick is made.
  const roomOverall = useRef<number | null>(null);
  const draftRoom = useDraftRoom(!!session && !!me && draftLive, league?.league_id ?? null, (st, made) => {
    setDraft(st);
    if (made.length) {
      const by = new Map(made.map((p) => [p.id, p]));
      setPicks((all) => all.map((p) => (by.has(p.id) ? { ...p, ...by.get(p.id)! } : p)));
    }
    // the pick on the clock moved (a pick, or an undo): the whole board and the rosters read again behind it
    if (st.current_overall !== roomOverall.current) { roomOverall.current = st.current_overall; refresh(['picks', 'rosters']); }
  });
  // safety net for flaky phone connections: poll the draft while it's live, unless the draft room is doing it for us
  useEffect(() => {
    if (!session || !draftLive || draftRoom) return;
    const i = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh(['draft', 'picks', 'rosters', 'league']);
    }, 4000);
    return () => clearInterval(i);
  }, [uid, draftLive, draftRoom, refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  const owner = useMemo(() => new Map(rosters.map((r) => [r.player_id, r])), [rosters]);
  const teamMap = useMemo(() => new Map(allTeams.map((t) => [t.id, t])), [allTeams]);
  const team = useCallback((id: number | null | undefined) => (id == null ? undefined : teamMap.get(id)), [teamMap]);
  // hold the league day on yesterday while any of yesterday's games is still being played (checked each minute)
  const [leagueDay, setLeagueDay] = useState(etToday());
  useEffect(() => {
    const check = () => {
      const cal = etCalendarToday();
      const y = new Date(new Date(cal + 'T12:00:00Z').getTime() - 86400000).toISOString().slice(0, 10);
      const going = games.some((g) => g.date === y && new Date(g.start_utc).getTime() <= Date.now() && !settled(g.state));
      setLeagueDayHold(going ? y : null);
      setLeagueDay(etToday());
    };
    check();
    const i = window.setInterval(check, 60_000);
    return () => window.clearInterval(i);
  }, [games]);
  // the league day turned over (last night's final game ended, or the morning came): tonight's points start again
  useEffect(() => { if (loaded && dayPoints.day && dayPoints.day !== leagueDay) refresh(['points']); }, [leagueDay, loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  // the same test the minute tick uses; games arrive by realtime as they start and end, and refresh every 5 minutes
  const gamesLive = useMemo(() => games.some((g) => !settled(g.state) && Date.parse(g.start_utc) - 30 * 60_000 <= Date.now()), [games]); // eslint-disable-line react-hooks/exhaustive-deps
  const gamesByTeam = useCallback((nhl: string | null | undefined, date = etToday()) =>
    nhl ? games.find((g) => g.date === date && (g.home === nhl || g.away === nhl)) : undefined, [games, leagueDay]); // eslint-disable-line react-hooks/exhaustive-deps

  const gameStatus = useCallback((id: number, date?: string) => statuses.get(`${id}|${date ?? etToday()}`), [statuses, leagueDay]); // eslint-disable-line react-hooks/exhaustive-deps
  // The season table keeps the eleven figures most leagues score; the rest of a season (penalty minutes, game winners, a
  // goalie's starts and shots against) is with the windows. A player's line carries both, so a figure that is kept
  // somewhere never reads as 0 (docs/DEVELOPMENT.md §9.149)
  const seasons = useMemo(() => (windows.size ? new Map([...season].map(([id, s]) => [id, { ...s, totals: { ...s.totals, ...windows.get(id)?.season?.totals } }])) : season), [season, windows]);

  const value: Store = {
    ready: authReady && hostReady && (!session || loaded), loadFailed, retryLoad, host, hostElsewhere: !!host && !!league && league.league_id !== host.id && tabLeague() !== league.league_id, session, me, league, brand, sport, kind, teams, spectators, can, team, rosters, owner, picks, draft,
    standings, playoffs, cup, games, gamesLive, gamesByTeam, notifications, online, draftRoom, refresh, serverOffset, leagueDay,
    dayPoints: dayPoints.pts, pointsDay: dayPoints.day, roomPoints, sync, refreshAll,
    // the hockey tables, loaded on first read in a pool (ON_DEMAND, above); in a fantasy league they're simply there
    get players() { need('players'); return players; },
    get season() { need('season'); return seasons; },
    get windows() { need('windows'); return windows; },
    get gameStatus() { need('gameday'); return gameStatus; },
    get freshNews() { need('gameday'); return freshNews; },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// the sport the league on screen plays
export function useSport() { return useLeague().sport; }

export function useLeague() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useLeague outside provider');
  return v;
}

// ticking clock (server-corrected)
export function useNow(ms = 1000) {
  const { serverOffset } = useLeague();
  const [now, setNow] = useState(() => Date.now() + serverOffset);
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now() + serverOffset), ms);
    return () => clearInterval(i);
  }, [ms, serverOffset]);
  return now;
}
