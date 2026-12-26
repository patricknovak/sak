// Game night, live: every NHL game on the slate, and every team's points as they come in, starter by starter.
// Step back a day (or any number of days) to review a night that is already in the books.
// The bench is tracked too: what each GM left on the bench and IR that night and over the season so far.
// Bench points are shown and never counted; they come from the same puck-drop freeze-frames as the starters.
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLeague, useNow, useSport } from '../lib/store';
import { calledOff, extraTime, hasStarted, isFinal, isLive, periodShort, type SportConfig } from '../lib/sport';
import { selectAll, supabase } from '../lib/supabase';
import { fmtDate, fmtDateTime, fmtPts, fmtTime, NHL_COLORS, ordinal, readable, teamLogo } from '../lib/format';
import { clubLogosShown } from '../lib/features';
import { NhlLogo, PageHeader, Pos, Section, TeamBadge } from '../components/ui';
import { PlayerTag } from '../components/PlayerCard';
import { usePlayerInfo } from '../lib/playerInfo';
import type { Game } from '../lib/types';
import { ChevronDown, ChevronLeft, ChevronRight, Radio } from 'lucide-react';
import { scoringLine, useGameSheet } from '../components/GameSheet';
import { categoryOf, fmtCat } from '../lib/categories';
import { useRoto } from '../components/RotoStandings';
import { useLiveRoom } from '../lib/liveRoom';
import { LiveRoomCard } from '../components/LiveRoomCard';
import { liveRoomOn } from '../lib/features';
import { threadOf, useThreadCounts } from '../components/GameThread';
import { useUnread } from '../components/Layout';
import { HornToggle, LiveRace, NightGoals, NightStars, NightTicker, YourNight, goalHorn, useHorn, useNightFeed, useNightGoals, type NightEvent } from '../components/LiveNight';
import { useToast } from '../components/ui';
import { ROOMY, useMedia } from '../lib/useMedia';

// the chat beside the night, on a screen with room for it; a phone never loads it
const SideChat = lazy(() => import('../components/SideChat'));
const SIDE_KEY = 'sak-score-chat';

type Snap = { team_id: number; player_id: number; slot: string; game_id: number };
type PG = { player_id: number; game_id: number; fpts: number; stats: Record<string, number>; nhl_team: string | null; updated_at?: string | null };
type BenchDay = { team_id: number; date: string; points: number; game_type: number };

function gameLabel(sport: SportConfig, g: Game) {
  if (sport.states.postponed.includes(g.state)) return 'Postponed';
  if (sport.states.cancelled.includes(g.state)) return 'Cancelled';
  if (isFinal(sport, g.state)) return 'Final';
  if (isLive(sport, g.state)) return `${periodShort(sport, g.period)} ${g.clock ?? ''}`.trim() || 'Live';
  return fmtTime(g.start_utc);
}
const BENCH = ['BN', 'IR'];
// the NHL game id carries its kind: 2026020123 is a regular-season game, 2026030111 a playoff game
const isPlayoffGame = (g: Game) => String(g.id).slice(4, 6) === '03';
// a category from a night's summed stats: a rate from its totals (no starts behind it: none)
const nightCat = (o: Record<string, number>, k: string) =>
  k === 'gaa' ? (o.gs ? (o.ga ?? 0) / o.gs : NaN) : k === 'svp' ? (o.sa ? (o.sv ?? 0) / o.sa : NaN) : k === 'pts' && o.pts == null ? (o.g ?? 0) + (o.a ?? 0) : o[k] ?? 0;
// a player's game from his side: his club (the one he played for that night), the opponent home or away, the score
// with his club's goals first, where the game stands, and once it is final whether his club won
function matchup(sport: SportConfig, g: Game, club: string | null | undefined) {
  const home = club ? club === g.home : true;
  const opp = home ? g.away : g.home;
  const my = home ? g.home_score : g.away_score, their = home ? g.away_score : g.home_score;
  const live = isLive(sport, g.state), final = isFinal(sport, g.state);
  const off = sport.states.postponed.includes(g.state) || sport.states.cancelled.includes(g.state);
  const extra = final && extraTime(g.period) ? `/${g.period}` : '';
  const scored = (live || final) && my != null && their != null;
  return {
    home, opp, live, final, off,
    score: scored ? `${my}–${their}` : null,
    tone: !scored || my === their ? 'text-slate-200' : my! > their! ? 'text-emerald-300' : 'text-red-300',
    result: final && scored && my !== their ? (my! > their! ? 'W' : 'L') : null,
    status: final ? `Final${extra}` : gameLabel(sport, g),
  };
}
// a club's crest in a small tile (its letters in the store app); without the logo (offline, a new club) its abbreviation in its colour
function ClubTile({ abbr, size = 30, dim }: { abbr?: string | null; size?: number; dim?: boolean }) {
  const [err, setErr] = useState(false);
  const c = (abbr && NHL_COLORS[abbr]) || '#243152';
  return (
    <span className={`grid shrink-0 place-items-center rounded-xl ring-1 ring-inset ring-white/[.07] ${dim ? 'opacity-60' : ''}`} title={abbr ?? undefined}
      style={{ width: size + 6, height: size + 6, background: `radial-gradient(circle at 50% 35%, color-mix(in oklab, ${c} 28%, transparent), rgba(255,255,255,.02) 75%)` }}>
      {abbr && !clubLogosShown() ? <NhlLogo abbr={abbr} size={size} /> : abbr && !err ? <img src={teamLogo(abbr)} alt={abbr} width={size} height={size} loading="lazy" onError={() => setErr(true)} />
        : <span className="text-[9px] font-extrabold tracking-wide text-slate-200">{abbr ?? '–'}</span>}
    </span>
  );
}
// how long ago, in plain words, for the "updated" line
const sinceWords = (ms: number) => {
  const m = Math.floor(Math.max(0, ms) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h ${m % 60 ? `${m % 60} min ` : ''}ago` : `${Math.floor(h / 24)} d ago`;
};
// how long before tonight's first puck drop the scoreboard leaves last night for tonight's slate
const HOLD_MS = 2 * 3_600_000;
const addDays = (d: string, n: number) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + n)).toISOString().slice(0, 10);

export default function Scoreboard() {
  const { me, teams, players, rosters, games, league, standings: regular, playoffs, leagueDay, dayPoints, pointsDay, team, sync, refreshAll } = useLeague();
  const toast = useToast();
  const [horn, setHorn] = useHorn();
  const sport = useSport();
  const now = useNow(30_000);
  // tonight's talk beside tonight's scores where the screen has room (an iPad on its side, a laptop); a member can
  // put it away, and that is remembered on this device
  const roomy = useMedia(ROOMY);
  const [sideOff, setSideOff] = useState(() => { try { return localStorage.getItem(SIDE_KEY) === 'off'; } catch { return false; } });
  const setSide = (off: boolean) => { setSideOff(off); try { if (off) localStorage.setItem(SIDE_KEY, 'off'); else localStorage.removeItem(SIDE_KEY); } catch { /* private mode */ } };
  const seasonStart = league?.season_start ?? null;
  // last night stays up until two hours before tonight's first puck drop (13 November 2026, Patrick): the league day
  // turns over once the last game is final, which left a morning of empty boxes for a slate hours away. On a day with
  // no games, last night's finals stay up all day. Only this page holds: lineups and everything else follow the league day.
  const lastNight = addDays(leagueDay, -1);
  const hold = useMemo(() => {
    if (seasonStart && lastNight < seasonStart) return null;
    if (!games.some((g) => g.date === lastNight)) return null;
    const drops = games.filter((g) => g.date === leagueDay && !calledOff(sport, g.state)).map((g) => Date.parse(g.start_utc)).filter(Number.isFinite);
    if (!drops.length) return { until: null as number | null };
    const until = Math.min(...drops) - HOLD_MS;
    return now < until ? { until } : null;
  }, [games, leagueDay, lastNight, seasonStart, sport, now]);
  const home = hold ? lastNight : leagueDay;
  // ?day=YYYY-MM-DD opens any night up to tonight; without it the page shows home (last night while it's held, tonight after)
  const [params, setParams] = useSearchParams();
  const asked = params.get('day');
  const today = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && asked <= leagueDay ? asked : home;
  const past = today !== leagueDay;
  const held = !!hold && today === lastNight;
  // beside tonight (or last night's finals while they are held), not beside a night someone stepped back to
  const sideRoom = roomy && !!me && (!past || held);
  const chatBeside = sideRoom && !sideOff;
  const goTo = (d: string) => { const day = d > leagueDay ? leagueDay : d; if (day === home) params.delete('day'); else params.set('day', day); setParams(params, { replace: true }); };
  // the store holds games from yesterday on; an older night reads its own slate once
  const [oldGames, setOldGames] = useState<Game[]>([]);
  const stored = games.some((g) => g.date === today);
  useEffect(() => {
    if (stored) return;
    let alive = true;
    supabase.from('games').select('*').eq('date', today).then(({ data }) => { if (alive) setOldGames(((data ?? []) as Game[]).filter((g) => g.date === today)); });
    return () => { alive = false; };
  }, [today, stored]);
  // the league's live room (lib/liveRoom): on a game night it pushes the slate, the frozen lineups and every box-score
  // line the moment they move, and this page reads them from there instead of asking the database each minute
  const room = useLiveRoom();
  const roomNight = !past && room.status === 'live' && room.day === today ? room.night : null;
  const slate = useMemo(() => {
    const fresh = new Map((roomNight?.games ?? []).map((g) => [g.id, g]));
    return (stored ? games : oldGames).filter((g) => g.date === today).map((g) => (fresh.has(g.id) ? { ...g, ...fresh.get(g.id) } : g))
      .sort((a, b) => a.start_utc.localeCompare(b.start_utc));
  }, [games, oldGames, stored, today, roomNight]);
  // a night of NHL playoff games (the 03 in the NHL's game id) counts in the playoff table, so the race and the ranks
  // read that table; a regular-season night reads the season's
  const poNight = slate.some((g) => Math.floor(Number(g.id) / 10000) % 100 === 3);
  const standings = poNight ? playoffs : regular;
  // the scores strip leads with what's on (24 October 2026, Patrick): games under way, then the ones still to come, then
  // the finals, each in puck-drop order, so late in the evening the night's live games are first; an earlier night reads
  // in order
  const strip = useMemo(() => {
    if (past) return slate;
    const rank = (g: (typeof slate)[number]) => (isLive(sport, g.state) ? 0 : isFinal(sport, g.state) || calledOff(sport, g.state) ? 2 : 1);
    return [...slate].sort((a, b) => rank(a) - rank(b) || a.start_utc.localeCompare(b.start_utc));
  }, [slate, past, sport]);
  const [polledSnaps, setSnaps] = useState<Snap[]>([]);
  const [pastPgs, setPastPgs] = useState<PG[]>([]);
  const snaps: Snap[] = roomNight?.snaps ?? polledSnaps;
  // tonight's points are the store's (read once each time a box score moves, the same numbers every page shows); an
  // earlier night reads its own once
  const pgs: PG[] = useMemo(() => (past ? pastPgs : pointsDay === today ? [...dayPoints].map(([player_id, x]) => ({ player_id, ...x })) : []), [past, pastPgs, dayPoints, pointsDay, today]);
  const inRoom = !!roomNight;
  // each game's thread: how much talk it has, and whether any of it is new to you
  const threads = useThreadCounts(slate.map((g) => g.id));
  const { unread } = useUnread();
  const [checked, setChecked] = useState<number | null>(null);
  // every team's starters show; a tap on a team folds them away, and its bench opens on request
  const [shut, setShut] = useState<Set<number>>(new Set());
  const [benchOn, setBenchOn] = useState<Set<number>>(new Set());
  const flip = (set: Set<number>, id: number, on?: boolean) => { const n = new Set(set); if (on ?? !n.has(id)) n.add(id); else n.delete(id); return n; };
  const sheet = useGameSheet();
  // a live game opens on the game and its box score (13 November 2026, Patrick); a finished one with talk in its
  // thread opens on the thread, the rest on the game
  const openGame = (g: Game) => sheet.open(g.id, { tab: !isLive(sport, g.state) && (threads.get(g.id) ?? 0) > 0 ? 'thread' : 'game' });
  const [benchDays, setBenchDays] = useState<BenchDay[]>([]);
  const openInfo = usePlayerInfo();
  const navigate = useNavigate();

  // freeze-frames are taken at puck drop: read them again as each game starts (the room carries them when it's live)
  const started = slate.filter((g) => hasStarted(sport, g.state)).length;
  useEffect(() => {
    let alive = true;
    if (inRoom) return () => { alive = false; };
    supabase.from('lineup_snapshots').select('team_id,player_id,slot,game_id').eq('date', today)
      .then(({ data }) => { if (!alive) return; setChecked(Date.now()); setSnaps((data ?? []) as Snap[]); });
    if (past) supabase.from('league_games').select('player_id,game_id,fpts,stats,nhl_team,updated_at').eq('date', today)
      .then(({ data }) => { if (alive) setPastPgs(((data ?? []) as PG[]).map((x) => ({ ...x, fpts: Number(x.fpts) }))); });
    return () => { alive = false; };
  }, [today, started, past, inRoom]);

  // every earlier night's bench, for the season tally (tonight's comes from the box scores below)
  useEffect(() => {
    selectAll<BenchDay>('team_bench_daily', 'team_id,date,points,game_type', 1000, ['date', 'team_id', 'game_type'])
      .then((r) => setBenchDays(r.map((x) => ({ ...x, points: Number(x.points) }))), () => setBenchDays([]));
  }, [today]);

  const gameOf = (nhl: string | null) => slate.find((g) => g.home === nhl || g.away === nhl);
  const pgBy = useMemo(() => new Map(pgs.map((p) => [`${p.game_id}:${p.player_id}`, p])), [pgs]);
  // starters tonight: the frozen lineup once a game has started, the current lineup before that
  // one side of a team's night: the frozen lineup once a game has started, the current lineup before that
  const side = (teamId: number, bench: boolean) => {
    const mine = (slot: string) => BENCH.includes(slot) === bench;
    const live = snaps.filter((s) => s.team_id === teamId && mine(s.slot));
    const frozen = new Set(snaps.filter((s) => s.team_id === teamId).map((s) => s.player_id));
    const pending = (past ? [] : rosters).filter((r) => r.team_id === teamId && mine(r.slot) && !frozen.has(r.player_id))
      .map((r) => ({ team_id: teamId, player_id: r.player_id, slot: r.slot, game: gameOf(players.get(r.player_id)?.nhl_team ?? null) }))
      .filter((r) => r.game && !isFinal(sport, r.game.state) && !isLive(sport, r.game.state));
    return [
      ...live.map((s) => { const g = slate.find((x) => x.id === s.game_id); const pg = pgBy.get(`${s.game_id}:${s.player_id}`); return { ...s, game: g, pg, pts: pg?.fpts ?? 0 }; }),
      ...pending.map((s) => ({ ...s, game_id: s.game!.id, pg: undefined as PG | undefined, pts: 0 })),
    ].sort((a, b) => b.pts - a.pts || (a.game?.start_utc ?? '').localeCompare(b.game?.start_utc ?? ''));
  };
  // the season tally follows the table the night belongs to: playoff nights add up the playoff bench
  const playoffNight = slate.some(isPlayoffGame);
  const rows = useMemo(() => teams.map((t) => {
    const lines = side(t.id, false);
    const benchLines = side(t.id, true);
    const pts = lines.reduce((n, l) => n + l.pts, 0);
    const bench = benchLines.reduce((n, l) => n + l.pts, 0);
    const before = benchDays.filter((b) => b.team_id === t.id && b.date < today && b.game_type === (playoffNight ? 3 : 2)).reduce((n, b) => n + b.points, 0);
    const doneIds = new Set(lines.filter((l) => l.game && isFinal(sport, l.game.state)).map((l) => l.player_id));
    const playingIds = new Set(lines.filter((l) => l.game && isLive(sport, l.game.state)).map((l) => l.player_id));
    const done = doneIds.size, playing = playingIds.size;
    return { t, lines, pts, done, playing, doneIds, playingIds, left: lines.length - done - playing, benchLines, bench, benchScored: benchLines.some((l) => l.pg), benchSeason: before + bench };
  }).sort((a, b) => b.pts - a.pts || a.t.id - b.t.id), [teams, snaps, rosters, players, slate, pgBy, benchDays, today, playoffNight, sport]); // eslint-disable-line react-hooks/exhaustive-deps
  // a category league plays the night for its categories: each team's starters' totals, and the night ranked team
  // against team in each (first earns as many points as there are teams, ties share), the way its table ranks the season
  const cats = league?.categories ?? [];
  const catMode = cats.length > 0;
  const night = useMemo(() => {
    if (!catMode) return null;
    const tot = new Map(rows.map((r) => {
      const o: Record<string, number> = {};
      for (const l of r.lines) for (const [k, v] of Object.entries(l.pg?.stats ?? {})) o[k] = (o[k] ?? 0) + Number(v);
      return [r.t.id, o] as const;
    }));
    const roto = new Map<number, number>(rows.map((r) => [r.t.id, 0]));
    for (const k of cats) {
      const low = !!categoryOf(k)?.low;
      const vals = rows.map((r) => ({ id: r.t.id, v: nightCat(tot.get(r.t.id)!, k) }));
      const better = (x: number, y: number) => (!Number.isFinite(y) ? Number.isFinite(x) : Number.isFinite(x) && (low ? x < y : x > y));
      for (const me of vals) {
        const ahead = vals.filter((o) => better(o.v, me.v)).length;
        const tied = vals.filter((o) => o.v === me.v || (!Number.isFinite(o.v) && !Number.isFinite(me.v))).length;
        roto.set(me.id, roto.get(me.id)! + rows.length + 1 - (ahead + 1 + (tied - 1) / 2));
      }
    }
    return { tot, roto };
  }, [catMode, rows, cats]);
  const ordered = useMemo(() => (night ? [...rows].sort((a, b) => night.roto.get(b.t.id)! - night.roto.get(a.t.id)! || a.t.id - b.t.id) : rows), [rows, night]);
  const rotoTable = useRoto();
  // who each player belongs to tonight (his puck-drop lineup, or the roster before his game), for the ticker
  const ownerOf = useMemo(() => {
    const m = new Map<number, { team_id: number; bench: boolean }>();
    for (const r of past ? [] : rosters) m.set(r.player_id, { team_id: r.team_id, bench: BENCH.includes(r.slot) });
    for (const s of snaps) m.set(s.player_id, { team_id: s.team_id, bench: BENCH.includes(s.slot) });
    return m;
  }, [snaps, rosters, past]);
  // your own starters' big moments ring out: a toast, and the horn if you've turned it on
  const onMoment = (e: NightEvent) => {
    if (!me || e.team_id !== me.id || e.bench || e.delta <= 0) return;
    const p = players.get(e.player_id);
    toast(`${e.icon} ${e.what}: ${p?.last_name ?? p?.name ?? 'your player'}, +${fmtPts(e.delta)} for you`);
    if (horn && e.big) goalHorn();
  };
  const feed = useNightFeed(`${league?.league_id ?? 0}:${today}`, !past, pgs, (id) => ownerOf.get(id) ?? null, onMoment);
  // the night's goals by rostered players, from the NHL's scores feed: full the moment the page opens
  const ownerFn = useCallback((id: number) => ownerOf.get(id) ?? null, [ownerOf]);
  const isGoalie = useCallback((id: number) => players.get(id)?.pos === 'G', [players]);
  const nightGoals = useNightGoals(today, !past && slate.some((g) => isLive(sport, g.state)), ownerFn, league?.scoring, isGoalie);
  const jumpTo = (id: number) => { setShut(flip(shut, id, false)); document.getElementById(`sb-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  // how many of the league's starters (and yours) each game carries tonight
  const stake = useMemo(() => {
    const m = new Map<number, { all: number; mine: number }>();
    for (const r of rows) for (const l of r.lines) {
      const id = l.game?.id; if (id == null) continue;
      const x = m.get(id) ?? { all: 0, mine: 0 };
      x.all++; if (r.t.id === me?.id) x.mine++;
      m.set(id, x);
    }
    return m;
  }, [rows, me?.id]);
  const raceOn = !catMode && !past && league?.format !== 'h2h' && (league?.features as Record<string, unknown> | null | undefined)?.guillotine !== true && standings.length > 0;
  // one player's line on a team card: his club's crest, his name (a tap opens his card where you are), the slot he
  // fills, who his club plays (vs at home, @ away) and where that game stands, his scoring and his points.
  // Bench lines are dimmed and their points shown in amber.
  const renderLine = (l: ReturnType<typeof side>[number], bench = false) => {
    const p = players.get(l.player_id);
    const st = l.pg?.stats ?? {};
    const g = l.game;
    const goalie = p?.pos === 'G';
    const club = l.pg?.nhl_team ?? p?.nhl_team ?? null;
    const line = l.pg ? scoringLine(st, (goalie ? league?.scoring.goalie : league?.scoring.skater) ?? {}, goalie) : '';
    const mu = g ? matchup(sport, g, club) : null;
    const card = () => (openInfo ? openInfo(l.player_id) : navigate(`/player/${l.player_id}`));
    return (
      <div key={l.player_id} role="button" tabIndex={0} onClick={card} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); card(); } }}
        className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 transition hover:bg-white/[.03] focus-visible:bg-white/[.05] focus-visible:outline-none ${bench ? 'bg-amber-500/[.02]' : ''}`}>
        <ClubTile abbr={club} size={26} dim={bench} />
        {/* stacked on a phone; on a wide screen the name, the game and the scoring sit in columns */}
        <div className="min-w-0 flex-1 md:grid md:grid-cols-[minmax(0,15rem)_minmax(0,14rem)_minmax(0,1fr)] md:items-center md:gap-4">
          <div className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm leading-tight ${bench ? 'opacity-80' : ''}`}>
            {p ? <PlayerTag p={p} className="break-words" /> : <span className="font-semibold text-mute">Player {l.player_id}</span>}
            <Pos p={l.slot} className={`px-1 py-0 ${bench ? 'opacity-70' : ''}`} />
            {p?.pos && p.pos !== l.slot && <span className="text-[10px] font-bold text-mute">{p.pos}</span>}
          </div>
          {mu && (
            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-tight md:mt-0 md:text-xs">
              <span className="inline-flex items-center gap-1 font-semibold text-slate-200">
                <span className="text-mute">{mu.home ? 'vs' : '@'}</span><NhlLogo abbr={mu.opp} size={14} />{mu.opp}
              </span>
              <span className="text-white/20">·</span>
              {mu.live ? (
                <span className="inline-flex items-center gap-1 font-bold text-goal"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-goal" />{mu.status}</span>
              ) : mu.final ? <span className="font-semibold text-slate-400">{mu.status}</span>
                : mu.off ? <span className="font-semibold text-amber-200">{mu.status}</span>
                  : <span className="text-slate-300">{sport.words.start ? `${sport.words.start[0].toUpperCase()}${sport.words.start.slice(1)} ` : ''}{fmtTime(g!.start_utc)}</span>}
              {mu.score && <span className={`num font-bold ${mu.tone}`}>{mu.score}</span>}
              {mu.result && <span className={`rounded px-1 text-[9px] font-extrabold leading-[14px] ${mu.result === 'W' ? 'bg-emerald-400/15 text-emerald-300' : 'bg-red-400/15 text-red-300'}`}>{mu.result}</span>}
            </div>
          )}
          {(line || mu?.live || mu?.final) && <div className="mt-0.5 text-[11px] leading-tight text-mute md:mt-0 md:text-xs">{line || (mu?.final ? 'no scoring' : 'no scoring yet')}</div>}
        </div>
        {/* a line that just moved glows for a couple of minutes with what it gained */}
        {(() => { const f = feed.flash.get(l.player_id); return f && now - f.at < 120_000 && f.d !== 0 ? <span className={`num shrink-0 animate-pop rounded-md px-1.5 py-px text-[11px] font-extrabold ${f.d > 0 ? 'bg-emerald-400/20 text-emerald-200 ring-1 ring-emerald-400/40' : 'bg-red-400/15 text-red-200'}`}>{f.d > 0 ? '+' : ''}{fmtPts(f.d)}</span> : null; })()}
        {!catMode && <span className={`num w-11 shrink-0 text-right text-[15px] font-bold ${l.pts < 0 ? 'text-red-300' : bench ? 'text-amber-200/90' : l.pg ? 'text-slate-100' : 'text-mute'}`}>{l.pg ? fmtPts(l.pts) : '–'}</span>}
      </div>
    );
  };
  const benchTable = useMemo(() => [...rows].sort((a, b) => b.bench - a.bench || b.benchSeason - a.benchSeason || a.t.id - b.t.id), [rows]);
  const benchAny = !catMode && rows.some((r) => r.benchScored || r.benchSeason !== 0);
  const scored = standings.some((s) => Number(s.points) !== 0);
  const rankOf = (id: number) => (catMode ? (league?.format === 'h2h' ? undefined : rotoTable?.find((r) => r.team_id === id)?.rank)
    : scored ? standings.find((s) => s.team_id === id)?.rank : undefined);
  const anyLive = slate.some((g) => isLive(sport, g.state));
  // when the night's numbers last moved: the newest box-score line the NHL feed wrote for the day (each write stamps
  // it), or before any game has a line, when this page last asked
  const lastLine = useMemo(() => pgs.reduce((m, p) => Math.max(m, p.updated_at ? Date.parse(p.updated_at) || 0 : 0), 0), [pgs]);
  const fresh = past
    ? (lastLine ? { head: 'Box scores final', sub: `last update ${fmtDateTime(new Date(lastLine).toISOString())}` } : null)
    : {
      head: lastLine ? `Updated ${fmtTime(new Date(lastLine).toISOString())}` : checked ? `Checked ${fmtTime(new Date(checked).toISOString())}` : 'Checking…',
      sub: lastLine ? sinceWords(now - lastLine) : 'no box scores yet tonight',
    };
  const liveDot = !past && anyLive && <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-goal" />;
  // beside the title on a wide screen; on a phone a line of its own under it, so the title keeps its width
  const updated = fresh && (
    <span className="hidden shrink-0 whitespace-nowrap text-right text-[11px] leading-tight sm:block">
      <span className="inline-flex items-center gap-1 font-semibold text-slate-200">{liveDot}{fresh.head}</span>
      <span className="block text-mute">{fresh.sub}</span>
    </span>
  );
  // "updated" above says when the NHL last moved a box score; this says whether this phone is hearing it as it happens.
  // A game on and the live line down (asleep, a bad connection): the numbers can be behind, said plainly with a way out
  const behind = !past && anyLive && (sync.rt !== 'live' || !sync.online || sync.failed);
  const updatedLine = fresh && (
    <div className={`-mt-1 mb-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 px-1 text-[11px] leading-tight ${behind ? '' : 'sm:hidden'}`}>
      <span className="contents sm:hidden">{liveDot}<span className="font-semibold text-slate-200">{fresh.head}</span><span className="text-mute">· {fresh.sub}</span></span>
      {behind && (
        <button type="button" onClick={() => { refreshAll(); }} disabled={sync.busy}
          className="inline-flex items-center gap-1 rounded-full bg-amber-400/10 px-2 py-0.5 font-bold text-amber-200 ring-1 ring-amber-300/30 sm:ml-auto">
          {sync.busy ? 'Updating…' : !sync.online ? 'Offline · try again' : 'Not live on this phone · Update now'}
        </button>
      )}
    </div>
  );

  return (
    <div className={chatBeside ? 'flex items-start gap-5' : undefined}>
    <div className="min-w-0 flex-1 space-y-4">
      <PageHeader icon={<Radio size={22} className={anyLive ? 'animate-pulse text-goal' : past ? 'text-mute' : 'text-goal'} />} title={past ? 'Scoreboard' : 'Live scoreboard'}
        sub={past ? `${held ? 'Last night, ' : ''}${fmtDate(today)} · ${slate.length ? `${slate.length} NHL game${slate.length > 1 ? 's' : ''}, final` : 'no NHL games'}` : slate.length ? `${slate.length} NHL game${slate.length > 1 ? 's' : ''} tonight · live, as it happens` : 'No NHL games today.'}
        right={<div className="flex items-center gap-1">
          {!past && <HornToggle on={horn} set={setHorn} />}
          <button className="btn-ghost btn-sm px-2" aria-label="Previous day" disabled={!!seasonStart && addDays(today, -1) < seasonStart} onClick={() => goTo(addDays(today, -1))}><ChevronLeft size={16} /></button>
          <button className="btn-ghost btn-sm px-2" aria-label="Next day" disabled={today >= leagueDay} onClick={() => goTo(addDays(today, 1))}><ChevronRight size={16} /></button>
          {past && !held && <button className="btn-ghost btn-sm" onClick={() => goTo(leagueDay)}>Tonight</button>}
          {sideRoom && sideOff && <button className="btn-ghost btn-sm" onClick={() => setSide(false)}>💬 Chat</button>}
        </div>} />
      {held && <HeldNote until={hold?.until ?? null} tonight={games.filter((g) => g.date === leagueDay && !calledOff(sport, g.state)).length} onTonight={() => goTo(leagueDay)} />}
      {past && !held && <div className="rounded-xl border border-white/[.08] bg-white/[.03] p-3 text-sm text-slate-300">A night that is in the books: the lineups as they were locked at each puck drop and every point that counted. Step back further with the arrows, or review any stretch on the <Link to="/performance" className="text-sky-300">Performance page</Link>.</div>}
      {!past && league?.phase !== 'season' && <div className="rounded-xl border border-amber-400/20 bg-amber-500/10 p-3 text-sm text-amber-100">The season hasn’t started. Once it does, this page follows every game night live: NHL scores up top, your starters’ points below.</div>}

      {strip.length > 0 && (
        <div className="scroll-x flex gap-2">
          {strip.map((g) => {
            const live = isLive(sport, g.state);
            return (
              <button type="button" key={g.id} onClick={() => openGame(g)} title="Open the game: its thread, box score and where to watch"
                className={`w-40 shrink-0 rounded-2xl border p-2.5 text-left transition hover:border-sky-400/50 ${live ? 'border-goal/40 bg-goal/[.07]' : 'border-white/[.07] bg-white/[.03]'}`}>
                <div className={`mb-1.5 text-[10px] font-bold uppercase tracking-wider ${live ? 'text-goal' : 'text-mute'}`}>{live && <span className="mr-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-goal align-middle" />}{gameLabel(sport, g)}</div>
                {[[g.away, g.away_score], [g.home, g.home_score]].map(([abbr, score]) => (
                  <div key={String(abbr)} className="flex items-center gap-1.5 py-0.5 text-sm"><NhlLogo abbr={String(abbr)} size={18} /><span className="flex-1 font-semibold">{abbr}</span><span className="num font-bold">{score ?? ''}</span></div>
                ))}
                {live && (() => {
                  // how far through regulation the game is: three 20-minute periods, the clock counting down
                  const per = Number(g.period) || 3, [mm, ss] = (g.clock ?? '20:00').split(':').map(Number);
                  const gone = Math.min(60, (per - 1) * 20 + (20 - (mm || 0) - (ss || 0) / 60));
                  return <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-goal" style={{ width: `${(gone / 60) * 100}%` }} /></div>;
                })()}
                {(stake.get(g.id)?.all ?? 0) > 0 && (
                  <div className="mt-1.5 flex items-center gap-1 text-[10px] font-semibold">
                    <span className="rounded-full bg-white/[.06] px-1.5 text-slate-300" title="League starters in this game">👥 {stake.get(g.id)!.all}</span>
                    {(stake.get(g.id)?.mine ?? 0) > 0 && <span className="rounded-full bg-sky-400/20 px-1.5 text-sky-100" title="Your starters in this game">you {stake.get(g.id)!.mine}</span>}
                  </div>
                )}
                <div className="mt-1 flex items-center justify-between gap-1 text-[10px]">
                  <span className="text-sky-300">{live || isFinal(sport, g.state) ? 'Box score ›' : 'Preview ›'}</span>
                  {(threads.get(g.id) ?? 0) > 0 && (
                    <span className={`relative inline-flex items-center gap-0.5 rounded-full px-1.5 font-semibold ${unread(threadOf(g.id)) ? 'bg-goal/20 text-white' : 'bg-white/[.06] text-slate-300'}`} title="Messages in this game's thread">
                      💬 <span className="num">{threads.get(g.id)}</span>
                      {unread(threadOf(g.id)) && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-goal" />}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* the season race as the night stands, right under the scores (24 October 2026, Patrick) */}
      {raceOn && <Section title="🏁 The race, live"><LiveRace rows={rows} standings={standings} me={me} onTeam={jumpTo} playoffs={poNight} /></Section>}

      {/* the night at a glance: yours, the ticker and the stars side by side on a wide screen */}
      {rows.some((r) => r.lines.length) && (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-3">
            <YourNight rows={rows} me={me && me.role !== 'spectator' ? me : null} players={players} past={past} />
            <NightStars rows={rows} players={players} past={past} />
          </div>
          {/* the night's goals when the feed has them; the moments seen on this page otherwise (the feed out, or a quiet night) */}
          {nightGoals && (nightGoals.length > 0 || past) ? <NightGoals goals={nightGoals} players={players} team={team} me={me} live={!past && anyLive} past={past} />
            : !past && <NightTicker events={feed.events} players={players} team={team} me={me} live={anyLive} />}
        </div>
      )}
      {!past && liveRoomOn(league) && <LiveRoomCard slate={slate} onGame={(id) => { const g = slate.find((x) => x.id === id); if (g) openGame(g); }} />}

      <Section title={catMode ? (past ? `Categories on ${fmtDate(today)}` : 'Tonight’s categories') : past ? `Points on ${fmtDate(today)}` : 'Tonight’s points'} right={updated}>
        {updatedLine}
        <div className="space-y-2.5">
          {ordered.map(({ t, lines, pts, done, playing, left, benchLines, bench, benchScored, benchSeason }, i) => {
            const isOpen = !shut.has(t.id);
            const benchOpen = benchOn.has(t.id);
            const top = lines.filter((l) => l.pg).slice(0, 3);
            const rank = rankOf(t.id);
            const n = Math.max(1, lines.length);
            return (
              <div key={t.id} id={`sb-${t.id}`} className={`card scroll-mt-20 overflow-hidden ${t.id === me?.id ? 'ring-1 ring-sky-400/40' : ''}`}>
                <button className="relative flex w-full items-center gap-2.5 p-3 text-left" aria-expanded={isOpen} onClick={() => setShut(flip(shut, t.id))}>
                  <span className="num w-5 shrink-0 text-center text-sm font-bold text-mute">{i + 1}</span>
                  <TeamBadge team={t} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="break-words font-bold leading-tight">{t.name}</div>
                    <div className="mt-0.5 text-xs text-mute">{t.gm_name}{rank ? ` · ${ordinal(rank)} overall` : ''}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-1 text-xs text-mute">
                      {lines.length === 0 ? <span>{past ? 'No starters with a game' : 'No starters with a game tonight'}</span> : <>
                        {playing > 0 && <span className="whitespace-nowrap font-semibold text-goal">{playing} playing ·</span>}
                        <span className="whitespace-nowrap">{done} done ·</span>
                        <span className="whitespace-nowrap">{left} to come</span>
                      </>}
                      {!catMode && benchScored && <span className="num whitespace-nowrap rounded-md border border-amber-400/25 bg-amber-500/10 px-1.5 text-[10px] font-semibold leading-[18px] text-amber-200" title="Points on the bench and IR: shown, never counted">🪑 {fmtPts(bench)} benched</span>}
                      {!catMode && !isOpen && top.length > 0 && <span>· {top.map((l) => `${players.get(l.player_id)?.last_name} ${fmtPts(l.pts)}`).join(', ')}</span>}
                    </div>
                    {night && lines.some((l) => l.pg) && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {cats.map((k) => (
                          <span key={k} className="inline-flex items-baseline gap-1 rounded-md border border-white/10 bg-white/[.04] px-1.5 py-px text-[10px]">
                            <span className="font-semibold text-mute">{categoryOf(k)?.short ?? k}</span><span className="num font-bold text-slate-100">{fmtCat(k, Number.isFinite(nightCat(night.tot.get(t.id)!, k)) ? nightCat(night.tot.get(t.id)!, k) : null)}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 text-right"><div className="num font-display text-2xl font-extrabold leading-none" style={{ color: readable(t.color) }}>{night ? fmtPts(night.roto.get(t.id) ?? 0) : fmtPts(pts)}</div><div className="mt-1 text-[10px] text-mute">{night ? (league?.format === 'h2h' ? 'category pts ' : 'roto ') : ''}{past ? 'that night' : 'tonight'}</div></div>
                  <ChevronDown size={16} className={`-ml-1 shrink-0 text-mute transition ${isOpen ? 'rotate-180' : ''}`} />
                  {lines.length > 0 && (
                    // the night's progress: done, on the ice, still to come
                    <span className="absolute inset-x-3 bottom-0 flex h-[3px] overflow-hidden rounded-full bg-white/[.06]" aria-hidden>
                      <span className="bg-slate-400/60" style={{ width: `${(done / n) * 100}%` }} />
                      <span className="animate-pulse bg-goal" style={{ width: `${(playing / n) * 100}%` }} />
                    </span>
                  )}
                </button>
                {isOpen && (
                  <div className="divide-y divide-white/[.05] border-t border-white/[.06]">
                    {lines.map((l) => renderLine(l))}
                    {lines.length === 0 && <div className="p-3 text-xs text-mute">Nobody in {t.gm_name}’s starting lineup {past ? 'played that night' : 'plays tonight'}.</div>}
                    {!catMode && benchLines.length > 0 && (
                      <>
                        <button type="button" aria-expanded={benchOpen} onClick={() => setBenchOn(flip(benchOn, t.id))}
                          className="flex w-full items-center gap-2 bg-amber-500/[.06] px-3 py-2 text-left text-[11px] transition hover:bg-amber-500/[.09]">
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold uppercase tracking-wider text-amber-200">🪑 Bench & IR · {benchLines.length}</span>
                            <span className="block text-mute"><span className="num text-amber-200/90">{fmtPts(bench)} {past ? 'that night' : 'tonight'} · {fmtPts(benchSeason)} {playoffNight ? 'playoffs' : 'season'}</span> · shown, never counted</span>
                          </span>
                          <span className="shrink-0 text-[10px] font-semibold text-amber-200/80">{benchOpen ? 'Hide' : 'Show'}</span>
                          <ChevronDown size={14} className={`shrink-0 text-amber-200/70 transition ${benchOpen ? 'rotate-180' : ''}`} />
                        </button>
                        {benchOpen && benchLines.map((l) => renderLine(l, true))}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Section>


      {benchAny && (
        <Section title="🪑 Left on the bench" right={<span className="text-xs text-mute">shown, never counted</span>}>
          <div className="card overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-white/[.04] text-left text-[11px] uppercase tracking-wider text-mute">
                <tr><th className="px-3 py-2">Team</th><th className="px-2 text-right">{past ? 'That night' : 'Tonight'}</th><th className="px-3 text-right" title={`Bench and IR points ${playoffNight ? 'in the playoffs' : 'this regular season'}${past ? ', through that night' : ', tonight included'}`}>{playoffNight ? 'Playoffs' : 'Season'}</th></tr>
              </thead>
              <tbody className="divide-y divide-white/[.06]">
                {benchTable.map(({ t, bench, benchScored, benchSeason, benchLines }) => {
                  const top = benchLines.find((l) => l.pg && l.pts > 0 && players.get(l.player_id));
                  return (
                    <tr key={t.id} className={t.id === me?.id ? 'bg-white/[.05]' : ''}>
                      <td className="px-3 py-2">
                        <button className="flex min-w-0 items-center gap-2 text-left" onClick={() => { setShut(flip(shut, t.id, false)); setBenchOn(flip(benchOn, t.id, true)); document.getElementById(`sb-${t.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
                          <TeamBadge team={t} size={26} />
                          <span className="min-w-0"><span className="block truncate font-semibold">{t.gm_name}</span>
                            <span className="block truncate text-[11px] text-mute">{top ? `${players.get(top.player_id)?.last_name ?? players.get(top.player_id)?.name} ${fmtPts(top.pts)} on the bench` : t.name}</span></span>
                        </button>
                      </td>
                      <td className={`num px-2 text-right font-semibold ${bench > 0 ? 'text-amber-200' : 'text-mute'}`}>{benchScored ? fmtPts(bench) : '–'}</td>
                      <td className="num px-3 text-right text-slate-300">{benchSeason ? fmtPts(benchSeason) : '–'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="border-t border-white/[.06] px-3 py-2 text-[11px] text-mute">Points the bench and IR scored{past ? ' that night' : ' tonight'}, and the {playoffNight ? 'playoff' : 'season'} total{past ? ' through that night' : ' so far'}. Every day of it, team by team, is on the <Link to="/performance" className="text-sky-300">Performance page</Link>.</div>
          </div>
        </Section>
      )}
      <Link to="/nhl" className="card flex items-center gap-3 p-3 text-sm transition active:scale-[.99]"><span className="text-2xl">🏒</span><span className="flex-1"><span className="font-semibold">Every NHL game, live</span><span className="block text-xs text-mute">Scores, goals with highlight clips, box scores, standings, schedule and team radio.</span></span><span className="text-mute">›</span></Link>
      {past ? <p className="px-1 text-center text-[11px] text-mute">Final box scores. Stat corrections from the NHL can still move a line for up to a month.</p>
        : <p className="px-1 text-center text-[11px] text-mute">Scores and clocks follow the NHL within seconds; points follow its box scores, about once a minute, and every page here shows each change the moment it lands.</p>}
    </div>
      {chatBeside && <Suspense fallback={null}><SideChat onHide={() => setSide(true)} /></Suspense>}
    </div>
  );
}

// last night's finals on a game day morning: when the page turns to tonight, and a way there now
function HeldNote({ until, tonight, onTonight }: { until: number | null; tonight: number; onTonight: () => void }) {
  const drop = until != null ? until + HOLD_MS : null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-sky-400/20 bg-gradient-to-r from-sky-500/[.10] to-white/[.02] p-3 text-sm">
      <div className="min-w-0 flex-1 basis-56 leading-snug text-slate-200">
        {drop != null
          ? <>Last night’s finals stay up until <b className="text-white">{fmtTime(new Date(until!).toISOString())}</b>, two hours before tonight’s first puck drop at {fmtTime(new Date(drop).toISOString())}.</>
          : <>No NHL games tonight, so last night’s finals stay up all day.</>}
      </div>
      {tonight > 0 && <button type="button" className="btn-ghost btn-sm shrink-0 whitespace-nowrap ring-1 ring-sky-400/30" onClick={onTonight}>Tonight’s {tonight} game{tonight > 1 ? 's' : ''} ›</button>}
    </div>
  );
}
