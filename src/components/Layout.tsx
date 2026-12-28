import { ConsentSlot } from './ConsentBanner';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useTabsInView } from '../lib/tabsInView';
import { useUsage } from '../lib/usage';
import { useSeenStamp } from '../lib/away';
import { setIconBadge } from '../lib/webBadge';
import { usePlayerInfo } from '../lib/playerInfo';
import { useAppUpdate } from '../lib/appUpdate';
import { LeagueMark, Wordmark, WordmarkStack } from './Brand';
import { signOut } from '../lib/guest';
import { useLeague, useNow } from '../lib/store';
import { showsFeature } from '../lib/features';
import { noteMarks, noteSince } from '../lib/chatSince';
import { realtimeChannel, supabase } from '../lib/supabase';
import { ago, countdown, NHL_TEAMS, seatLine } from '../lib/format';
import { currentSubscription } from '../lib/push';
import { Dock } from './Dock';
import { PageSaid } from './PageSaid';
import { dockLit, onPage } from '../lib/dockLit';
import { Sheet, TeamBadge } from './ui';
import { centreName } from '../lib/poolGames';
import { InstallPrompt } from './InstallPrompt';
import { PullToRefresh, SyncChip } from './SyncChip';
import { useRinkOn } from '../lib/rink/net';
import { PRODUCT } from '../lib/brand';
import {
  Bell, ClipboardList, Dices, Home, Landmark, Lightbulb, LogOut, MessageCircle, Radio, Repeat2, Search, Shield, Target,
  Trophy, Tv, UserRound, Wrench, Wallet, Flame, type LucideIcon, BarChart3, Sparkles, Crown, Wand2, Layers, ChevronDown, Swords, Gamepad2, Joystick, Globe2 } from 'lucide-react';
import { Ico, lead } from './Ico';

// short: the phone dock's label, one line; group: the heading it sits under in More and the sidebar
// Find anything (⌘K, docs/DEVELOPMENT.md §9.111), loaded the first time it is opened
const QuickFind = lazy(() => import('./QuickFind'));

type Item = { to: string; label: string; icon: LucideIcon; commish?: boolean; short?: string; group?: Group };
type Group = 'Tonight' | 'Your team' | 'The league' | 'Play' | 'Sport centres' | 'You';
const GROUPS: Group[] = ['Tonight', 'Play', 'Your team', 'Sport centres', 'The league', 'You'];

export function useUnread() {
  const { me, league } = useLeague();
  const lid = league?.league_id ?? null;
  const [latest, setLatest] = useState<Record<string, number>>({});
  const [reads, setReads] = useState<Record<string, number>>({});
  const [recent, setRecent] = useState<{ id: number; channel: string; team_id: number | null }[]>([]);   // the last 200 messages, for the count
  // the marks are handed to the chat (its "New" line) only once they have been read: the empty start isn't "nothing read"
  const marked = useRef<number | null>(null);
  useEffect(() => { if (lid != null && marked.current === lid) noteMarks(lid, reads); }, [lid, reads]);
  useEffect(() => {
    if (!me) return;
    const load = async () => {
      const [{ data: r }, { data: m }] = await Promise.all([
        supabase.from('chat_reads').select('channel,last_read_id'),
        supabase.from('messages').select('id,channel,team_id').order('id', { ascending: false }).limit(200),
      ]);
      if (r) marked.current = lid;
      setReads(Object.fromEntries((r ?? []).map((x) => [x.channel, x.last_read_id])));
      setRecent((m ?? []) as { id: number; channel: string; team_id: number | null }[]);
      // where the member had read to as the app opened, for the chat's "What did I miss?"
      if (lid != null) noteSince(lid, me.id, Object.fromEntries((r ?? []).map((x) => [x.channel, x.last_read_id])), (m ?? []) as { id: number; channel: string; team_id: number | null }[]);
      const l: Record<string, number> = {};
      for (const x of m ?? []) l[x.channel] = Math.max(l[x.channel] ?? 0, x.id);
      setLatest(l);
    };
    load();
    const ch = realtimeChannel('unread')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (p) => {
        const m = p.new as { id: number; channel: string; team_id: number | null; league_id?: number | null };
        // another pool's message, open in another tab, isn't this pool's news (realtime doesn't know the tab's league)
        if (lid != null && m.league_id != null && m.league_id !== lid) return;
        setLatest((l) => ({ ...l, [m.channel]: Math.max(l[m.channel] ?? 0, m.id) }));
        setRecent((r) => (r.some((x) => x.id === m.id) ? r : [m, ...r].slice(0, 300)));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_reads' }, (p) => {
        const r = p.new as { channel: string; last_read_id: number; league_id?: number | null };
        if (lid != null && r?.league_id != null && r.league_id !== lid) return;
        if (r?.channel) setReads((x) => ({ ...x, [r.channel]: r.last_read_id }));
      })
      .subscribe();
    // the chat panel announces what it just marked read, so the badge clears without waiting on the server
    const onRead = (e: Event) => { const { channel, id } = (e as CustomEvent<{ channel: string; id: number }>).detail; setReads((r) => ({ ...r, [channel]: Math.max(r[channel] ?? 0, id) })); };
    window.addEventListener('sak:read', onRead);
    // and when the app comes back to the front, re-check (reads made on another device, missed events)
    const onWake = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onWake);
    return () => { supabase.removeChannel(ch); window.removeEventListener('sak:read', onRead); document.removeEventListener('visibilitychange', onWake); };
  }, [me?.id, lid]);
  const unread = (c: string) => (latest[c] ?? 0) > (reads[c] ?? 0);
  // the chat tab's badge leaves out the draft room and the game threads, which show their own on the scoreboard
  const own = (c: string) => c === 'draft' || c.startsWith('game:');
  const any = Object.keys(latest).some((c) => !own(c) && unread(c));
  // how many messages you haven't seen (everything but the draft room, the game threads and your own posts; 200+ shows as 99+)
  const count = recent.filter((m) => !own(m.channel) && m.team_id !== me?.id && m.id > (reads[m.channel] ?? 0)).length;
  return { unread, any, count, markRead: (c: string, id: number) => setReads((r) => ({ ...r, [c]: Math.max(r[c] ?? 0, id) })) };
}

// short beep + buzz when it's your turn
function alertMe() {
  try {
    navigator.vibrate?.([200, 100, 200]);
    const ctx = new AudioContext();
    [0, 0.18].forEach((t) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.2, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.15);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.16);
    });
  } catch { /* no audio */ }
}

export function Layout({ children }: { children: ReactNode }) {
  const { me, league, brand, draft, picks, notifications, refresh, sport, kind, gamesLive } = useLeague();
  // the shell re-draws every page when it ticks: by the second only while the draft clock is running
  const now = useNow(draft?.status === 'live' || draft?.status === 'paused' ? 1000 : 30000);
  const loc = useLocation();
  useTabsInView(loc.pathname + loc.search);
  const nav = useNavigate();
  useUsage(!!me, league?.league_id);
  useSeenStamp();   // when this member was last here, kept on the device for "While you were away" (§9.103)
  const updateReady = useAppUpdate();
  // a full update asked for by hand (the chip, a pull): the page is drawn again so its own reads run again too, unless
  // something is typed on it that would be lost
  const [pageGen, setPageGen] = useState(0);
  useEffect(() => {
    const again = () => {
      const typed = [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('main input, main textarea')]
        .some((el) => !['checkbox', 'radio', 'hidden', 'range', 'button', 'submit'].includes(el.type) && el.value.trim() !== '');
      if (!typed) setPageGen((n) => n + 1);
    };
    window.addEventListener('sak:remount', again);
    return () => window.removeEventListener('sak:remount', again);
  }, []);
  const [more, setMore] = useState(false);
  const [bell, setBell] = useState(false);
  // Find anything: ⌘K or Ctrl K from anywhere, "/" when nothing is being typed, the sidebar's box, the top of More
  const [find, setFind] = useState(false);
  const [findUsed, setFindUsed] = useState(false);
  const openFind = useCallback(() => { setMore(false); setFindUsed(true); setFind(true); }, []);
  const closeFind = useCallback(() => setFind(false), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // a browser filling in a saved sign-in sends a key press with no key at all
      const k = (e.key ?? '').toLowerCase();
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && k === 'k') { e.preventDefault(); openFind(); return; }
      if (k !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (document.querySelector('[data-sheet]')) return;
      e.preventDefault(); openFind();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openFind]);
  // the ones that were new when the bell was opened: opening it marks them read, so the sheet keeps which they were
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const playerInfo = usePlayerInfo();
  const { any: chatUnread, count: chatCount } = useUnread();
  const unreadN = notifications.filter((n) => !n.read).length;
  const bellSays = unreadN > 0 ? `Notifications, ${unreadN} new` : 'Notifications';
  // the same number on the installed web app's icon, while the app is open (src/lib/webBadge.ts)
  useEffect(() => { if (me) setIconBadge(unreadN); }, [me?.id, unreadN]); // eslint-disable-line react-hooks/exhaustive-deps
  // Rink Duel, thumb air hockey (7 November 2026), and Rod Hockey, table hockey (8 November 2026): every hockey league
  // and every pool with a game on the NHL
  const rinkOn = useRinkOn();

  // if this device already has alerts on, make sure the server knows it belongs to this team
  useEffect(() => {
    if (!me || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    currentSubscription().then((sub) => {
      const j = sub?.toJSON();
      if (j?.endpoint) supabase.rpc('push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth, p_ua: navigator.userAgent }).then(() => {}, () => {});
    }).catch(() => {});
  }, [me?.id]);

  // what this league or pool actually runs, so nothing shows that belongs to another: questions (a fantasy league has
  // the board only once it asks one), and the soccer games (only in a pool that has started one). Row-level security
  // keeps each count to this league.
  const [runs, setRuns] = useState({ questions: false, predictor: false, survivor: false, games: false, mlb: false });
  // the competition played in rounds the pool's games are on (a pick'em, last one standing, Call the score), for its centre
  const [rounds, setRounds] = useState<{ id: string; sport: string } | null>(null);
  const [nflPost, setNflPost] = useState(false);
  // March Madness (migration 201) has the series centre too
  const [ncaa, setNcaa] = useState(false);
  // and the NBA's playoffs (migration 220)
  const [nbaPost, setNbaPost] = useState(false);
  // a box pool on the NHL season (migration 188) has the NHL centre: tonight's games and who scored
  const [nhl, setNhl] = useState(false);
  // a game on the Stanley Cup playoffs (nhl-post-*) has the bracket centre too
  const [nhlPost, setNhlPost] = useState(false);
  const onHost = loc.pathname === '/host';
  useEffect(() => {
    if (!me) return;
    let live = true;
    const has = (t: string) => supabase.from(t).select('id', { count: 'exact', head: true }).then(({ count }) => (count ?? 0) > 0, () => false);
    // last one standing and Call the score are pool games since migrations 203 and 204, with pages of their own
    const hasKind = (kinds: string[], not = false) => {
      const q = supabase.from('pool_games').select('id', { count: 'exact', head: true });
      return (not ? q.not('kind', 'in', `(${kinds.join(',')})`) : q.in('kind', kinds)).then(({ count }) => (count ?? 0) > 0, () => false);
    };
    // the baseball centre only for a pool with a game on the MLB postseason (a soccer pick'em has no use for it)
    const mlb = supabase.from('pool_games').select('id', { count: 'exact', head: true }).like('competition', 'mlb%').then(({ count }) => (count ?? 0) > 0, () => false);
    // the NFL's playoffs played as series (a bracket, migration 187) have the series centre too
    supabase.from('pool_games').select('id', { count: 'exact', head: true }).like('competition', 'nfl-post%')
      .then(({ count }) => { if (live) setNflPost((count ?? 0) > 0); }, () => {});
    supabase.from('pool_games').select('id', { count: 'exact', head: true }).like('competition', 'ncaam%')
      .then(({ count }) => { if (live) setNcaa((count ?? 0) > 0); }, () => {});
    supabase.from('pool_games').select('id', { count: 'exact', head: true }).like('competition', 'nba-post%')
      .then(({ count }) => { if (live) setNbaPost((count ?? 0) > 0); }, () => {});
    supabase.from('pool_games').select('id', { count: 'exact', head: true }).like('competition', 'nhl%')
      .then(({ count }) => { if (live) setNhl((count ?? 0) > 0); }, () => {});
    supabase.from('pool_games').select('id', { count: 'exact', head: true }).like('competition', 'nhl-post%')
      .then(({ count }) => { if (live) setNhlPost((count ?? 0) > 0); }, () => {});
    Promise.all([has('pool_markets'), hasKind(['score']), hasKind(['survivor']), hasKind(['survivor', 'score'], true), mlb]).then(([questions, predictor, survivor, games, mlbOn]) => { if (live) setRuns({ questions, predictor, survivor, games, mlb: mlbOn }); });
    const first = (t: string, kind?: string) => {
      let q = supabase.from(t).select('competition').order('id', { ascending: false }).limit(1);
      if (kind) q = q.eq('kind', kind);
      return q.then(({ data }) => (data?.[0] as { competition: string } | undefined)?.competition ?? null, () => null);
    };
    Promise.all([first('pool_games', 'pickem'), first('pool_games', 'survivor'), first('pool_games', 'score')]).then(async (cs) => {
      const id = cs.find(Boolean) ?? null;
      const c = id ? (await supabase.from('competitions').select('sport,format').eq('id', id).maybeSingle()).data as { sport: string; format: string | null } | null : null;
      // a tournament played in series (the Eliminator) has its own centre; this one is for rounds of matches
      if (live) setRounds(id && c && c.format !== 'series' ? { id, sport: c.sport } : null);
    });
    return () => { live = false; };
  }, [me?.id, league?.league_id, onHost]);

  const phase = league?.phase;
  const draftish = phase === 'keepers' || phase === 'predraft' || phase === 'draft';
  const spectator = me?.role === 'spectator';
  // a prediction pool (migration 145) is questions, the table, chat: none of the sport's pages
  const pool = kind === 'predict';
  // a sports pool's games (migration 165) take the second place; its questions show once it has any
  const poolQuestions = runs.questions || !runs.games;
  const items: Item[] = pool ? [
    { to: '/', label: 'Home', icon: Home },
    ...(runs.games ? [{ to: '/picks', label: 'Picks', icon: Swords }] : []),
    // the questions keep their place unless the pool also runs sports games: then the Table (every game) takes it
    ...(poolQuestions && !runs.games ? [{ to: '/questions', label: 'Questions', icon: Sparkles }] : []),
    { to: '/chat', label: 'Chat', icon: MessageCircle },
    { to: '/leaders', label: 'Table', icon: Crown },
  ] : [
    { to: '/', label: 'Home', icon: Home },
    draftish ? { to: '/draft', label: 'Draft Centre', short: 'Draft', icon: ClipboardList } : spectator ? { to: '/standings', label: 'Standings', icon: Trophy } : { to: '/team', label: 'Lineup', icon: Shield },
    // game night in the middle of the dock (16 October 2026, Patrick): the live scoreboard, a red dot while a game is on
    ...(draftish ? [] : [{ to: '/scoreboard', label: 'Live scoreboard', short: 'Live', icon: Radio }]),
    { to: '/chat', label: 'Chat', icon: MessageCircle },
    // the sport's centre (24 October 2026, Patrick: NHL centre back in the dock); Players is in More, under Your team
    { to: '/nhl', label: sport.words.centre ?? 'NHL centre', short: sport.words.centre ?? 'NHL centre', icon: Tv },
  ];
  const fanClub = (league?.info as { fan_club?: string } | undefined)?.fan_club ?? null;
  const moreItems: Item[] = (pool ? [
    ...(runs.games && poolQuestions ? [{ to: '/questions', label: 'Questions', icon: Sparkles, group: 'Play' }] : []),
    ...(runs.predictor ? [{ to: '/predictor', label: 'Call the score', icon: Target, group: 'Play' }] : []),
    ...(runs.survivor ? [{ to: '/survivor', label: 'Last one standing', icon: Shield, group: 'Play' }] : []),
    ...(rinkOn ? [{ to: '/rink', label: 'Rink Duel', icon: Gamepad2, group: 'Play' }, { to: '/rod', label: 'Rod Hockey', icon: Joystick, group: 'Play' }] : []),
    // the sport centre for the pool's games (baseball's postseason first)
    ...(runs.mlb ? [{ to: '/sport/mlb', label: 'MLB centre', icon: Tv, group: 'Sport centres' }] : []),
    ...(nflPost ? [{ to: '/sport/nfl', label: 'NFL playoffs', icon: Tv, group: 'Sport centres' }] : []),
    ...(ncaa ? [{ to: '/sport/ncaab', label: 'March Madness', icon: Tv, group: 'Sport centres' }] : []),
    ...(nbaPost ? [{ to: '/sport/nba', label: 'NBA playoffs', icon: Tv, group: 'Sport centres' }] : []),
    ...(nhl ? [{ to: '/nhl', label: 'NHL centre', icon: Tv, group: 'Sport centres' }] : []),
    ...(nhlPost ? [{ to: '/sport/nhl', label: 'Stanley Cup playoffs', icon: Tv, group: 'Sport centres' }] : []),
    ...(rounds ? [{ to: `/centre/${rounds.id}`, label: centreName(rounds.sport), icon: Tv, group: 'Sport centres' }] : []),
    // every league's scores, news and tables in one place (6 December 2026)
    { to: '/sports', label: 'Sports centre', icon: Globe2, group: 'Sport centres' },
    { to: '/host', label: 'Host', icon: Wand2, commish: true, group: 'You' },
    { to: '/pools', label: 'My pools', icon: Layers, group: 'You' },
    { to: '/profile', label: 'My Profile', icon: UserRound, group: 'You' },
    { to: '/features', label: 'Ideas', icon: Lightbulb, group: 'You' },
  ] as Item[] : [
    // game night: the league's live scoreboard (every page's scores agree, so this is where the night is told)
    ...(draftish ? [] : [{ to: '/scoreboard', label: 'Live scoreboard', icon: Radio, group: 'Tonight' }]),
    // the sport's own centre ("NHL centre" for hockey), from the sports row
    { to: '/nhl', label: sport.words.centre ?? 'NHL centre', icon: Tv, group: 'Tonight' },
    // every other sport too, so nobody leaves the app for a score or a headline (6 December 2026)
    { to: '/sports', label: 'Sports centre', icon: Globe2, group: 'Tonight' },
    ...(runs.questions ? [{ to: '/questions', label: 'Questions', icon: Sparkles, group: 'Tonight' }] : []),
    ...(rinkOn ? [{ to: '/rink', label: 'Rink Duel', icon: Gamepad2, group: 'Play' }, { to: '/rod', label: 'Rod Hockey', icon: Joystick, group: 'Play' }] : []),
    // the league's own club's fan zone (league_rules.info.fan_club; SaK's is Edmonton), or any club's
    { to: fanClub ? `/fans/${fanClub}` : '/fans', label: fanClub ? `${NHL_TEAMS[fanClub] ?? fanClub} fan zone` : `${sport.words.league ?? 'NHL'} fan zones`, icon: Flame, group: 'The league' },
    ...(draftish ? [{ to: '/team', label: 'My Team', icon: Shield, group: 'Your team' }] : []),
    { to: '/players', label: 'Players', icon: Search, group: 'Your team' },
    { to: '/trades', label: 'Trades', icon: Repeat2, group: 'Your team' },
    ...(draftish ? [] : [{ to: '/performance', label: 'Performance', icon: BarChart3, group: 'Your team' }]),
    // in season the draft room is history: last in the group
    ...(draftish ? [] : [{ to: '/draft', label: 'Draft Centre', icon: ClipboardList, group: 'Your team' }]),
    { to: '/standings', label: 'Standings', icon: Trophy, group: 'The league' },
    { to: '/bets', label: 'Side Bets', icon: Dices, group: 'The league' },
    ...(showsFeature(league, 'money') || showsFeature(league, 'fund') ? [{ to: '/money', label: 'Money', icon: Wallet, group: 'The league' }] : []),
    { to: '/league', label: 'League & History', icon: Landmark, group: 'The league' },
    { to: '/commish', label: 'Commish', icon: Wrench, commish: true, group: 'You' },
    { to: '/pools', label: 'My pools', icon: Layers, group: 'You' },
    { to: '/profile', label: 'My Profile', icon: UserRound, group: 'You' },
    { to: '/features', label: 'League Features', icon: Lightbulb, group: 'You' },
  ] as Item[]).filter((i) => (!i.commish || me?.is_commish) && !(spectator && i.to === '/team') && !items.some((x) => x.to === i.to));
  // More and the sidebar, in their groups
  const grouped = GROUPS.map((g) => ({ g, items: moreItems.filter((i) => (i.group ?? 'You') === g) })).filter((x) => x.items.length);
  // every page this member has, for Find anything: the dock's first, then More's with the group each is under
  const findPages = useMemo(() => [...items.map((i) => ({ to: i.to, label: i.label, icon: i.icon })), ...moreItems.map((i) => ({ to: i.to, label: i.label, icon: i.icon, group: i.group ?? 'You' }))],
    [items.map((i) => i.to + i.label).join('|'), moreItems.map((i) => i.to + i.label).join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  // the place in the dock this page belongs to; one that is on neither list keeps the light where the member came from
  const lastLit = useRef('/');
  const lit = dockLit(loc.pathname, items.map((i) => i.to), moreItems.map((i) => i.to), lastLit.current);
  useEffect(() => { lastLit.current = lit; }, [lit]);

  // who's on the clock?
  const current = useMemo(() => picks.find((p) => p.overall === draft?.current_overall && draft?.season === p.season), [picks, draft]);
  const myTurn = draft?.status === 'live' && current && me && current.team_id === me.id;
  const remaining = draft?.deadline ? new Date(draft.deadline).getTime() - now : 0;

  // alert once per pick
  const alerted = useRef<number | null>(null);
  useEffect(() => {
    if (myTurn && current && alerted.current !== current.overall) {
      alerted.current = current.overall;
      alertMe();
    }
  }, [myTurn, current]);
  useEffect(() => {
    // SaK keeps its own title; every other pool uses its name; the product app with no league yet is Super Pools
    document.title = myTurn ? `⏰ YOUR PICK · ${countdown(remaining)}`
      : league?.league_id === 1 ? 'SAK Superleague'
      : league?.name ? league.name
      : PRODUCT.name;
  }, [myTurn, Math.floor(remaining / 1000), league?.league_id, league?.name]);

  // any open client keeps the draft clock honest (the server double-checks the deadline)
  const ticking = useRef(false);
  useEffect(() => {
    if (draft?.status !== 'live' || !draft.deadline || remaining > -500 || ticking.current) return;
    ticking.current = true;
    supabase.rpc('draft_tick').then(() => { ticking.current = false; refresh(['draft', 'picks', 'rosters']); });
  }, [draft?.status, draft?.deadline, remaining < -500]);

  const openNotif = async () => {
    setBell(true);
    const ids = notifications.filter((n) => !n.read).map((n) => n.id);
    setFresh(new Set(ids));
    if (ids.length) {
      await supabase.from('notifications').update({ read: true }).in('id', ids);
      refresh(['notifications']);
    }
  };

  const isActive = (to: string) => onPage(loc.pathname, to);
  if (loc.pathname === '/draft/tv') return <>{children}</>;

  const banner = draft?.status === 'live' && !!current && !loc.pathname.startsWith('/draft');
  const nKind: Record<string, string> = { trade: '🔄', bet: '🎲', mention: '💬', draft: '📋', injury: '🚑', big_night: '🔥', weekly: '🏆', health: '🩺', idea: '💡', matchup: '⚔️', watch: '⭐', pool_invite: '✉️', lineup: '🔁' };
  return (
    <div className="lg:flex" style={{ '--banner': banner ? '2.25rem' : '0px' } as React.CSSProperties}>
      <PageSaid path={loc.pathname} />
      {/* a keyboard's way past the sidebar, seen only when it is reached */}
      <button type="button" onClick={() => document.querySelector('main')?.focus()} className="sr-only max-lg:hidden focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ice">Go to the page</button>
      {/* desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-white/[.06] bg-[#091020]/70 p-4 pt-[max(1rem,calc(env(safe-area-inset-top)+.5rem))] backdrop-blur-xl lg:flex">
        <button onClick={() => nav('/')} className="mb-7 flex items-center gap-3 px-1">
          <span className="sr-only">Home: </span>
          <LeagueMark size={44} className="drop-shadow-[0_6px_16px_rgb(var(--gold-rgb)/.45)]" />
          <Wordmark size="sm" tagline={[brand.tagline, kind === 'predict' ? '' : league?.season].filter(Boolean).join(" · ")} className="text-left" />
        </button>
        <button type="button" onClick={openFind} className="mb-3 flex w-full items-center gap-2.5 rounded-xl bg-white/[.05] px-3 py-2 text-left text-sm text-mute ring-1 ring-white/10 transition hover:bg-white/[.08] hover:text-white">
          <Search size={16} className="shrink-0" /><span className="min-w-0 flex-1 truncate">Find anything</span>
          <kbd className="shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 font-sans text-[10px] font-bold text-white/70">{/Mac|iP(hone|ad|od)/.test(navigator.userAgent) ? '⌘K' : 'Ctrl K'}</kbd>
        </button>
        <nav aria-label="Pages" className="-mx-1 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-1">
          {[{ g: null as Group | null, items }, ...grouped].map(({ g, items: list }) => (
            <div key={g ?? 'main'} className={g ? 'mt-3' : ''}>
              {g && <div className="mb-1 px-3 text-[10px] font-black uppercase tracking-[.18em] text-mute/80">{g}</div>}
              {list.map((i) => {
                const a = isActive(i.to);
                return (
                  <NavLink key={i.to} to={i.to} end={i.to === '/'} className={`relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition ${a ? 'bg-gradient-to-r from-white/[.14] to-white/[.03] text-white shadow-[inset_0_1px_0_rgba(255,255,255,.08)]' : 'text-slate-400 hover:bg-white/[.05] hover:text-slate-100'}`}>
                    {a && <span className="accent-bar absolute bottom-2 left-0 top-2 w-1 rounded-r-full" />}
                    <i.icon size={18} strokeWidth={a ? 2.4 : 2} className={a ? 'text-gold' : ''} />{i.label}
                    {i.to === '/chat' && chatUnread && <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-badge px-1.5 text-[11px] font-bold text-white shadow-[0_0_8px_rgba(239,42,79,.9)]"><span>{chatCount > 99 ? '99+' : chatCount || ''}<span className="sr-only"> new messages</span></span></span>}
                    {i.to === '/draft' && draft?.status === 'live' && <span className="ml-auto h-2 w-2 animate-pulse rounded-full bg-emerald-400"><span className="sr-only">on now</span></span>}
                    {i.to === '/scoreboard' && gamesLive && <span className="ml-auto h-2 w-2 animate-pulse rounded-full bg-goal"><span className="sr-only">games on now</span></span>}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>
        <SyncChip wide className="mt-3 self-start" />
        <div className="mt-3 flex shrink-0 items-center gap-2 rounded-2xl border border-white/[.07] bg-white/[.03] p-2.5">
          <TeamBadge team={me ?? undefined} size={36} />
          <div className="min-w-0 flex-1"><div className="line-clamp-2 break-words text-[13px] font-bold leading-tight">{me?.name}</div><div className="truncate text-xs text-mute">{me && (kind === 'predict' ? seatLine(me, true) : me.gm_name)}</div></div>
          <button className="btn-ghost btn-sm relative" onClick={openNotif} aria-label={bellSays}><Bell size={16} />{unreadN > 0 && <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-badge px-1 text-[10px] font-bold text-white">{unreadN}</span>}</button>
          <button className="btn-ghost btn-sm" onClick={() => signOut()} aria-label="Sign out" title="Sign out"><LogOut size={16} /></button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* mobile top bar */}
        <header className="top-bar pt-safe bleed-x-0 sticky top-0 z-[36] border-b border-white/[.06] bg-[#05080f]/75 backdrop-blur-xl lg:hidden">
          {/* the row goes by its own width, not the screen's: a folding phone keeps a strip of its screen for itself */}
          <div className="@container"><div className="flex h-12 items-center gap-1.5 px-3 @min-[430px]:gap-2">
            <button onClick={() => nav('/')} className="relative flex shrink-0 items-center gap-2 after:absolute after:-inset-1.5 after:content-['']">
              <span className="sr-only">Home</span>
              <LeagueMark size={32} className="drop-shadow-[0_4px_10px_rgb(var(--gold-rgb)/.5)]" />
              {/* on the smallest phones the mark alone carries the name, so the live chip, the bell and you all fit */}
              <WordmarkStack className="@max-[374px]:hidden" />
            </button>
            {/* every pool on this account, one tap away */}
            <button onClick={() => nav('/pools')} aria-label="My pools: switch league or pool" title="My pools" className="relative flex h-7 items-center gap-1 rounded-full bg-white/[.06] pl-2 pr-1.5 text-[11px] font-semibold text-white/80 ring-1 ring-white/10 after:absolute after:-inset-2 after:content-[''] hover:text-white">
              {/* the word on the widest phones; on the rest it gives its room to the live chip (the label says what it is) */}
              <Layers size={13} /><span className="hidden @min-[430px]:inline">Switch</span><ChevronDown size={13} />
            </button>
            <div className="flex-1" />
            <SyncChip />
            <button className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/[.05] ring-1 ring-white/10" onClick={openNotif} aria-label={bellSays}>
              <Bell size={18} />
              {unreadN > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-badge px-1 text-[10px] font-bold text-white shadow-[0_0_10px_rgba(239,42,79,.8)]">{unreadN}</span>}
            </button>
            <button className="relative shrink-0 after:absolute after:-inset-1.5 after:content-['']" onClick={() => nav('/profile')} aria-label="My profile"><TeamBadge team={me ?? undefined} size={32} /></button>
          </div></div>
        </header>

        {/* you're on the clock */}
        {banner && current && (
          <button onClick={() => nav('/draft')} className={`bleed-x-3 sticky top-[var(--bar)] z-20 flex h-9 items-center justify-center gap-2 truncate text-sm font-bold shadow-lg ${myTurn ? 'bg-gradient-to-r from-rose-600 via-goal to-rose-600 text-white' : 'bg-gradient-to-r from-sky-500 to-cyan-400 text-ice'}`}>
            {myTurn ? <><Ico e="⏰" /> You’re on the clock!</> : <><Ico e="🟢" /> Draft is live</>} · Pick #{current.overall} · <span className="num">{countdown(remaining)}</span> → Draft room
          </button>
        )}

        {updateReady && (
          <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center px-3" style={{ paddingTop: 'max(env(safe-area-inset-top), 10px)' }}>
            <div className="pointer-events-auto flex items-center gap-3 rounded-full border border-gold/40 bg-[#0e1626]/95 py-1.5 pl-4 pr-1.5 shadow-[0_10px_30px_rgba(0,0,0,.45)] backdrop-blur">
              <span className="text-sm text-white">A new version is ready</span>
              <button type="button" className="btn-gold !rounded-full !px-3.5 !py-1.5 text-sm" onClick={() => window.location.reload()}>Reload</button>
            </div>
          </div>
        )}
        <main key={`${loc.pathname}#${pageGen}`} tabIndex={-1} className="page-in outline-none mb-nav mx-auto w-full max-w-5xl px-3 py-3 sm:px-5 lg:mb-0 lg:px-8 lg:pb-6 lg:pt-[max(1.5rem,calc(env(safe-area-inset-top)+.75rem))] xl:max-w-[92rem] 2xl:max-w-[110rem] 2xl:px-10"><ConsentSlot /><HostNotice />{children}</main>
        {/* on Home, a phone browser's member is asked once to add the app to the Home Screen (full screen, alerts) */}
        {loc.pathname === '/' && <InstallPrompt />}
        {/* pull down at the top of a page to update it (not over the table games, where a thumb drags the whole screen) */}
        <PullToRefresh off={loc.pathname.startsWith('/rink') || loc.pathname.startsWith('/rod')} />
      </div>

      <Dock onMore={() => setMore(true)} more={more || lit === 'more'}
        items={items.map((i) => ({
          to: i.to, label: i.short ?? i.label, icon: i.icon, active: lit === i.to, live: i.to === '/scoreboard' && gamesLive,
          badge: i.to === '/chat' && chatUnread ? (chatCount > 0
            ? <span className="absolute left-[calc(50%+4px)] top-[7px] grid h-[17px] min-w-[17px] place-items-center rounded-full border-2 border-[#101a31] bg-badge px-1 text-[9px] font-bold leading-none text-white"><span>{chatCount > 99 ? '99+' : chatCount}<span className="sr-only"> new messages</span></span></span>
            : <span className="absolute left-[calc(50%+7px)] top-[9px] h-2.5 w-2.5 rounded-full border-2 border-[#101a31] bg-goal"><span className="sr-only">new messages</span></span>)
            : i.to === '/draft' && draft?.status === 'live' ? <span className="absolute left-[calc(50%+7px)] top-[9px] h-2.5 w-2.5 animate-pulse rounded-full border-2 border-[#101a31] bg-emerald-400"><span className="sr-only">on now</span></span>
              : i.to === '/scoreboard' && gamesLive ? <span className="absolute left-[calc(50%+7px)] top-[9px] h-2.5 w-2.5 animate-pulse rounded-full border-2 border-[#101a31] bg-goal shadow-[0_0_8px_rgba(239,42,79,.9)]"><span className="sr-only">games on now</span></span> : null,
        }))} />

      <Sheet open={more} onClose={() => setMore(false)} title="More">
        <div className="space-y-4">
          <button type="button" onClick={openFind} className="flex w-full items-center gap-2.5 rounded-2xl bg-white/[.05] px-3.5 py-3 text-left text-sm text-mute ring-1 ring-white/10 transition active:scale-[.99]">
            <Search size={17} className="shrink-0 text-gold" /><span className="min-w-0 flex-1">{pool ? 'Find a question, a page, a pool' : 'Find a player, a GM, a page'}</span>
          </button>
          {grouped.map(({ g, items: list }) => (
            <div key={g}>
              <div className="mb-1.5 px-1 text-[10px] font-black uppercase tracking-[.18em] text-mute">{g}</div>
              <div className="stagger grid grid-cols-2 gap-2">
                {list.map((i) => (
                  <button key={i.to} onClick={() => { setMore(false); nav(i.to); }} className={`card relative flex items-center gap-2 px-2.5 py-3 text-left text-[13px] font-semibold transition active:scale-[.97] min-[380px]:gap-2.5 min-[380px]:px-3 min-[380px]:text-sm ${isActive(i.to) ? 'border-gold/40' : ''}`}>
                    {/* a little tighter on the smallest phones, so a long word like "Performance" fits whole */}
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-white/15 to-white/[.03] ring-1 ring-white/10 min-[380px]:h-9 min-[380px]:w-9"><i.icon size={18} /></span><span className="min-w-0 break-words leading-tight">{i.label}</span>
                    {i.to === '/scoreboard' && gamesLive && <span className="absolute right-2 top-2 h-2 w-2 animate-pulse rounded-full bg-goal"><span className="sr-only">games on now</span></span>}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <button className="btn-ghost mt-4 w-full" onClick={() => { setMore(false); signOut(); }}><LogOut size={16} /> Sign out</button>
      </Sheet>

      {findUsed && <Suspense fallback={null}><QuickFind open={find} onClose={closeFind} pages={findPages} clubs={pool ? nhl : true} questions={pool || runs.questions} /></Suspense>}

      <Sheet open={bell} onClose={() => setBell(false)} title="Notifications">
        {notifications.length === 0 ? <div className="py-8 text-center text-sm text-mute">Nothing yet. Go start something in the chat.</div> : (
          <div className="divide-y divide-white/[.06]">
            {notifications.map((n) => {
              // a line that opens with its own mark (🚑, 🔥, 🩺) wears it as the icon once, rather than beside a second one
              const mark = n.body.match(/^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*/u);
              const isNew = fresh.has(n.id);
              // a player's alert opens his card over the page, like everywhere else; the rest go to their page
              const player = n.link?.match(/^\/player\/(\d+)$/);
              const go = () => { setBell(false); if (player && playerInfo) playerInfo(Number(player[1])); else if (n.link) nav(n.link); };
              return (
                <button key={n.id} className={`-mx-2 flex w-[calc(100%+1rem)] items-start gap-3 rounded-xl px-2 py-2.5 text-left ${isNew ? 'bg-gold/[.07]' : ''}`} onClick={go}>
                  <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/[.06] text-base">{lead(mark?.[1] ?? nKind[n.kind] ?? '🔔')}
                    {isNew && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-gold ring-2 ring-[#0f1729]"><span className="sr-only">New</span></span>}
                  </span>
                  <span className={`min-w-0 flex-1 break-words text-sm ${isNew ? 'font-semibold text-white' : 'text-slate-300'}`}>{mark ? n.body.slice(mark[0].length) : n.body}</span>
                  <span className="shrink-0 whitespace-nowrap text-xs text-mute">{ago(n.created_at, now)}{n.link ? ' ›' : ''}</span>
                </button>
              );
            })}
          </div>
        )}
      </Sheet>
    </div>
  );
}

// signed in on another league's address: say so, and that the page is the GM's own league
function HostNotice() {
  const { host, hostElsewhere, league } = useLeague();
  if (!hostElsewhere || !host) return null;
  return (
    <div className="mb-3 flex items-start gap-2.5 rounded-2xl border border-sky-300/20 bg-sky-400/10 px-3 py-2.5 text-sm text-sky-100">
      <span className="text-lg leading-none"><Ico e="🧭" /></span>
      <span className="min-w-0 flex-1">This is <b>{host.name}</b>’s address, and you’re not in that {host.kind === 'predict' ? 'pool' : 'league'}, so you’re seeing your own{league?.name ? <>: <b>{league.name}</b></> : ''}. To join it, open the invite link {host.kind === 'predict' ? 'the host' : 'its commissioner'} sent you. <Link to="/pools" className="font-semibold underline">My pools</Link></span>
    </div>
  );
}
