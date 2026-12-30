// A team's page (#/team, #/team/:id): the hero, tonight's card and every lineup view in one place. Since 11 October
// 2026 it holds what Lineup New tried beside it: the lineup with an undo after every move, What if, the best lineup as
// a list of changes, warnings that fix in a tap and each player's line; the week grid; Daily lineups; the whole league
// on one board; any two lineups side by side; the insights; and the stats. Another team's page opens on scouting, with
// the same views read only.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, FlaskConical } from 'lucide-react';
import { useSticky } from '../lib/sticky';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useLeague, useNow, useSport } from '../lib/store';
import { bestBall } from '../lib/features';
import { calledOff, hasStarted, isFinal, isLive } from '../lib/sport';
import { got, rpc, supabase } from '../lib/supabase';
import { useRead } from '../lib/back';
import type { Player, Roster, Slot, Transaction } from '../lib/types';
import { ago, etToday, fmtDateTime, fmtPts, fmtTime, ordinal, signed, stop } from '../lib/format';
import { moveMark, moveWords } from '../lib/moves';
import { PlayerRow, PlayerSheet } from '../components/PlayerCard';
import { TeamScout } from '../components/TeamScout';
import { TIMEFRAMES, lineFor, type Timeframe } from '../lib/playerstats';
import { LineupTools } from '../components/LineupTools';
import { Headshot, LiveDot, Score, Section, TeamBadge, TeamName, useAction } from '../components/ui';
import { irOk } from '../lib/lineup';
import { useLineupKit, useDayPoints, useLines, useForm, addDays, hurt, longDay, monthDay, weekday, type Kit } from '../lib/lineupKit';
import { FormCard, FormChip } from '../components/lineup/FormCard';
import { GameLine, SaveProvider, SlotPill, daysAheadWait, diffMoves, fmt1, useSave } from '../components/lineup/bits';
import { OptimizeSheet } from '../components/lineup/OptimizeSheet';
import { MoveSheet, type MoveGroup, type MoveOption } from '../components/lineup/MoveSheet';
import { SitStart, useSitStart, type Swap } from '../components/SitStart';
import { Ico, lead } from '../components/Ico';
import { part, useAhead } from '../lib/part';
import { said } from '../lib/plainWords';

// the lineup (the page's first view) comes with the page; every other view, and the full-year forecast at the foot of
// it, is a file of its own, so a GM checking tonight's lineup doesn't wait for the stats and the planner; they are fetched
// once the lineup has settled, ready before their tabs are tapped
// what shows while one of them loads: a card the shape of a view, in the page's own colours
function ViewLoading({ tall = true }: { tall?: boolean }) {
  return <div className={`card animate-pulse ${tall ? 'h-72' : 'h-32'}`} />;
}
const TeamStats = part(async () => ({ default: (await import('../components/TeamStats')).TeamStats }), <ViewLoading />, 'the stats');
const LineupPlanner = part(async () => ({ default: (await import('../components/LineupPlanner')).LineupPlanner }), <ViewLoading />, 'the daily lineups');
const TeamForecastCard = part(async () => ({ default: (await import('../components/TeamForecast')).TeamForecastCard }), <ViewLoading tall={false} />, 'the forecast');
const WeekView = part(async () => ({ default: (await import('../components/lineup/WeekView')).WeekView }), <ViewLoading />, 'the week');
const LeagueView = part(async () => ({ default: (await import('../components/lineup/LeagueView')).LeagueView }), <ViewLoading />, 'the league');
const CompareView = part(async () => ({ default: (await import('../components/lineup/CompareView')).CompareView }), <ViewLoading />, 'the comparison');
const InsightsView = part(async () => ({ default: (await import('../components/lineup/InsightsView')).InsightsView }), <ViewLoading />, 'the insights');
const VIEWS = [WeekView, LineupPlanner, LeagueView, CompareView, InsightsView, TeamStats].map((v) => v.fetch);
// at the foot of the lineup, so it comes with the page when the page is fetched ahead (part.tsx)
export const opensWith = [TeamForecastCard.fetch];

const STARTERS: Slot[] = ['C', 'LW', 'RW', 'D', 'Util', 'G'];

const slotOk = (p: Player, s: Slot) =>
  s === 'BN' ? true : s === 'IR' ? irOk(p.injury_status) : s === 'Util' ? p.pos !== 'G' : s === 'G' ? p.pos === 'G' : p.pos !== 'G' && p.elig.includes(s);   // IR: injury report only, not suspensions

type View = 'scout' | 'lineup' | 'week' | 'plan' | 'league' | 'compare' | 'insights' | 'stats';
// the views that stay open while a GM flicks from team to team (the lineup and scouting follow whose page it is)
const KEEP: View[] = ['plan', 'stats', 'week', 'league', 'compare', 'insights'];
type Row = { r: Roster; p: Player };

// the lineup kit (tonight's games, expected points, every team's lineups a month ahead) and saving with an undo wrap
// the whole page, so every view saves the same way
export default function MyTeam() {
  const kit = useLineupKit();
  useAhead(VIEWS);
  return <SaveProvider kit={kit}><TeamPage kit={kit} /></SaveProvider>;
}

function TeamPage({ kit }: { kit: Kit }) {
  const { id } = useParams();
  const { me, league, teams, team, rosters, players, standings, season, windows, games, gamesByTeam, gameStatus, refresh } = useLeague();
  const sport = useSport();
  const now = useNow(15_000);
  const nav = useNavigate();
  const { busy, run } = useAction();
  const teamId = id ? Number(id) : me?.id;
  const t = team(teamId);
  const mine = teamId === me?.id;
  const [sel, setSel] = useState<number | null>(null);
  // an empty starting slot tapped: the sheet lists who can fill it
  const [fill, setFill] = useState<Slot | null>(null);
  const [info, setInfo] = useState<number | null>(null);
  // what if: trial moves kept on this phone, slot by player, until the GM saves or throws them away
  const [trial, setTrial] = useState<Map<number, string> | null>(null);
  const [opt, setOpt] = useState(false);
  // the day the lineup is set for: tonight, or a day ahead picked on the strip in the Tonight card, saved as that day's
  // lineup (a plan) that becomes the live one that morning, the way Daily lineups saves it
  const [lday, setLday] = useState(kit.today);
  const ahead = lday > kit.today && league?.phase === 'season';
  useEffect(() => { setLday(kit.today); }, [teamId, kit.today]);
  // the day Daily lineups opens on when the week grid or the insights send a GM there
  const [planDay, setPlanDay] = useState<string | undefined>(undefined);
  // your own team remembers which tab you were on (another team's page always opens on the scouting view)
  const [view, setView] = useSticky<View>(id ? null : 'myteam:view', id ? 'scout' : 'lineup');
  // moving from team to team keeps the daily lineups, the stats, the week, the league, the comparison or the insights
  // open, so a GM can flick through every team's; a jump from the league board asks for a view of its own
  const nextView = useRef<View | null>(null);
  useEffect(() => {
    const n = nextView.current;
    nextView.current = null;
    setView((v) => n ?? (KEEP.includes(v) ? v : teamId === me?.id ? 'lineup' : 'scout'));
    setSel(null); setFill(null); setTrial(null);
  }, [teamId]); // eslint-disable-line react-hooks/exhaustive-deps
  const goTeam = (tid: number, v: View) => {
    if (tid === teamId) { setView(v); return; }
    nextView.current = v;
    nav(tid === me?.id ? '/team' : `/team/${tid}`);
  };
  const [tx, setTx] = useState<Transaction[] | null>(null);   // null until they're read
  const [pk, setPk] = useState<{ used: number; allowed: number } | null>(null);
  useEffect(() => { setTx(null); setPk(null); }, [teamId]);
  useRead(() => !!teamId && supabase.from('pickup_status').select('used,allowed').eq('team_id', teamId).maybeSingle().then(got), (d) => setPk(d as { used: number; allowed: number } | null), [teamId, rosters]);
  // the stat line under each player in the lineup
  const liveOk = windows.size > 0;
  const [tf, setTf] = useSticky<Timeframe>('myteam:tf', league?.phase === 'season' ? 'season' : 'last');
  const tfOk: Timeframe = !liveOk && TIMEFRAMES.find((x) => x.k === tf)?.live ? 'last' : tf;
  // the stat line under each player, as pieces that wrap on a narrow phone rather than being cut off; fantasy points
  // first, the number that counts
  const statLine = (p: Player): string[] | null => {
    const l = lineFor(p, tfOk, windows.get(p.id), season.get(p.id));
    if (!l || tfOk === 'proj' || tfOk === 'ros') return null;
    const t = l.totals;
    if (!l.gp) return ['no games'];
    const fp = `${fmtPts(l.fp, 1)} FP`;
    return p.pos === 'G'
      ? [fp, `${l.gp} GP`, `${t.w ?? 0}-${t.l ?? 0}-${t.otl ?? 0}`, `${t.sa ? ((t.sv ?? 0) / t.sa).toFixed(3).replace(/^0/, '') : '–'} SV%`, `${((t.ga ?? 0) / l.gp).toFixed(2)} GAA`]
      : [fp, `${l.gp} GP`, `${t.g ?? 0} G ${t.a ?? 0} A`, `${t.pm != null && t.pm > 0 ? '+' : ''}${t.pm ?? 0} +/-`, `${t.sog ?? 0} SOG`, `${t.hit ?? 0} H ${t.blk ?? 0} B`];
  };
  const [tools, setTools] = useState(false);
  // compact rows: the player, his game and his points, without the stat line and the season and week counts, so the
  // whole roster fits in a couple of thumb-flicks on a phone. Kept on this phone; a phone starts compact, a wide screen full.
  const [compact, setCompact0] = useState(() => { try { const v = localStorage.getItem('sak-lineup-compact'); return v == null ? window.innerWidth < 640 : v === '1'; } catch { return false; } });
  const setCompact = (on: boolean) => { setCompact0(on); try { localStorage.setItem('sak-lineup-compact', on ? '1' : '0'); } catch { /* storage off */ } };

  // the roster as saved, and as the page draws it: in What if, each player in his trial slot
  const saved0 = useMemo(() => rosters.filter((r) => r.team_id === teamId).map((r) => ({ r, p: players.get(r.player_id)! })).filter((x) => x.p), [rosters, players, teamId]);
  // on a day ahead, the lineup saved for it: its own plan, else the last plan before it, else today's (IR stays as it is)
  const savedNow = useMemo(() => new Map(saved0.map((x) => [x.p.id, x.r.slot as string])), [saved0]);
  const savedAhead = useMemo(() => (ahead && teamId ? kit.lineupOf(teamId, lday) : null), [ahead, teamId, lday, kit.lineupOf]); // eslint-disable-line react-hooks/exhaustive-deps
  // a day ahead isn't drawn, and nothing on it moves, until what was saved for it has been read (null once it has)
  const aheadWait = ahead && teamId ? daysAheadWait(kit, [teamId], 'the lineups you saved') : null;
  const saved = savedAhead?.slots ?? savedNow;
  const shown = trial ?? (savedAhead ? saved : null);
  const roster = useMemo(() => (shown ? saved0.map((x) => ({ r: { ...x.r, slot: (shown.get(x.p.id) ?? x.r.slot) as Slot }, p: x.p })) : saved0), [saved0, shown]);
  const slots = trial ?? saved;
  const { save, saveDays, busy: saving } = useSave();

  const PIN_NEXT: Record<string, 'start' | 'bench' | null> = { none: 'start', start: 'bench', bench: null };
  const cyclePin = (x: Row) => {
    const next = PIN_NEXT[x.r.pin ?? 'none'];
    run(async () => { await rpc('set_pin', { p_player: x.p.id, p_pin: next }); await refresh(['rosters']); },
      next === 'start' ? `📌 ${x.p.name} always starts when he plays` : next === 'bench' ? `🚫 ${x.p.name} stays on the bench` : `${x.p.name} unpinned`);
  };

  // tonight's points so far, read again every minute while a game is on, and each player's line from the shift charts
  const { pts: todayPts } = useDayPoints(kit, kit.today);
  const today = ahead ? new Map<number, number>() : todayPts;
  // who is running hot or cold over the last two weeks
  const formOf = useForm();
  const lines = useLines(kit, teamId ? [teamId] : [], lday);

  // the views a GM can open here: Week, League, Compare and Insights are about the season's games
  const inSeason = league?.phase === 'season';
  // an alert's "Set my lineup" button and the widget's warning land on the fix itself (`#/team?best=1`): the Best lineup
  // sheet opens with the changes listed, and nothing is saved until the GM presses its button. The mark comes off the
  // address so going back, or a refresh, doesn't open it again.
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (params.get('best') !== '1' || !league) return;
    if (mine && inSeason) setOpt(true);
    const next = new URLSearchParams(params); next.delete('best');
    setParams(next, { replace: true });
  }, [params, mine, inSeason, league?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const tabs: { k: View; label: string }[] = [
    ...(!mine ? [{ k: 'scout' as View, label: me?.role === 'spectator' ? '🔍 Scout' : '🔍 Scout & trade' }] : []),
    { k: 'lineup', label: '🏒 Lineup' },
    ...(inSeason ? [{ k: 'week' as View, label: '🗓️ Week' }] : []),
    ...(league?.phase !== 'keepers' ? [{ k: 'plan' as View, label: '📅 Daily lineups' }] : []),
    ...(inSeason ? [{ k: 'league' as View, label: '🏆 League' }, { k: 'compare' as View, label: '⚖️ Compare' }, { k: 'insights' as View, label: '💡 Insights' }] : []),
    { k: 'stats', label: '📊 Stats' },
  ];
  const cur: View = tabs.some((x) => x.k === view) ? view : mine ? 'lineup' : 'scout';
  // trial moves belong to the lineup: leaving it throws them away
  useEffect(() => { if (cur !== 'lineup') setTrial(null); }, [cur]);
  // the open tab scrolled into the row, so a remembered Insights isn't hidden off the right edge of a phone
  const tabRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = tabRow.current, b = el?.querySelector<HTMLElement>('[data-on="1"]');
    if (el && b && (b.offsetLeft - el.offsetLeft < el.scrollLeft || b.offsetLeft - el.offsetLeft + b.offsetWidth > el.scrollLeft + el.clientWidth)) el.scrollLeft = b.offsetLeft - el.offsetLeft - 16;
  }, [cur]);
  // the lineups ahead: the team on screen always, every team's once the league board or a comparison is open
  const gmIds = teams.filter((x) => x.role !== 'spectator').map((x) => x.id);
  useEffect(() => { if (teamId) kit.loadPlans([teamId]); }, [teamId, kit.today]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (cur === 'league' || cur === 'compare' || ahead) kit.loadPlans(gmIds); }, [cur, gmIds.length, ahead, kit.today]); // eslint-disable-line react-hooks/exhaustive-deps
  // trial moves belong to the day they were tried on
  useEffect(() => { setTrial(null); setSel(null); setFill(null); }, [lday]);
  // the comparison opens against the team just above in the standings (the one to catch), else the next one down
  const [other, setOther] = useState<number | null>(null);
  useEffect(() => {
    if (!teamId || (other && other !== teamId)) return;
    const order = [...standings].sort((a, b) => a.rank - b.rank).map((x) => x.team_id);
    const i = order.indexOf(teamId);
    setOther((i >= 0 ? order[i - 1] ?? order[i + 1] : undefined) ?? gmIds.find((x) => x !== teamId) ?? null);
  }, [teamId, other, standings]); // eslint-disable-line react-hooks/exhaustive-deps
  // a day picked on the week grid or in the insights: today is the lineup, a day ahead its daily lineup
  const openDay = (d: string) => { if (d <= kit.today) setView('lineup'); else { setPlanDay(d); setView('plan'); } };

  const [txLost] = useRead(() => !!teamId && supabase.from('transactions').select('*').eq('team_id', teamId).order('id', { ascending: false }).limit(15).then(got),
    (rows) => setTx((rows ?? []) as Transaction[]), [teamId, rosters.length]);

  // games left this week (through Sunday, Eastern) for position planning
  const weekEnd = (() => { const d = new Date(etToday() + 'T12:00:00'); d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); return d.toISOString().slice(0, 10); })();
  const weekGames = (nhl: string | null) => games.filter((g) => g.date >= etToday() && g.date <= weekEnd && (g.home === nhl || g.away === nhl)).length;

  // his game on the day being set: tonight's from the store, a day ahead's from the schedule
  const gameOf = (p: Player) => (ahead ? kit.gameFor(p.nhl_team, lday) : gamesByTeam(p.nhl_team));
  // nothing locks on a day ahead
  const locked = (p: Player) => {
    if (ahead) return false;
    const g = gamesByTeam(p.nhl_team);
    return !!g && !calledOff(sport, g.state) && (new Date(g.start_utc).getTime() <= now || hasStarted(sport, g.state));
  };

  // lay out slot instances
  const cap = (league?.roster ?? {}) as Record<Slot, number>;
  const bySlot = (s: Slot) => roster.filter((x) => x.r.slot === s).sort((a, b) => b.p.proj - a.p.proj);
  const rows: { slot: Slot; x?: Row }[] = [];
  for (const s of STARTERS) {
    const occ = bySlot(s);
    for (let i = 0; i < Math.max(cap[s] ?? 0, occ.length); i++) rows.push({ slot: s, x: occ[i] });
  }
  const bench = bySlot('BN');
  const ir = bySlot('IR');
  const selected = roster.find((x) => x.p.id === sel);

  // coming off IR is free at any time, his game started or not (migration 309): tonight still counts him as he was at
  // puck drop. Every other move waits, and nobody goes onto IR once his game has started.
  const offIr = (x: Row, slot: Slot) => x.r.slot === 'IR' && slot !== 'IR';
  const canMove = (who: Row, slot: Slot, occupant?: Row) => {
    if (!mine) return false;
    if (occupant?.p.id === who.p.id) return false;
    if (!slotOk(who.p, slot)) return false;
    if (locked(who.p) && !offIr(who, slot)) return false;
    if (occupant && locked(occupant.p) && !offIr(occupant, who.r.slot as Slot)) return false;
    if (!occupant && slot === who.r.slot) return false;
    if (!occupant && slot !== 'BN' && slot !== 'IR' && bySlot(slot).length >= (cap[slot] ?? 0)) return false;
    // a full bench takes a starter only in a swap with someone on it (the server said "Too many players at BN" to a
    // GM four times in a row on 23 November); coming off IR keeps its own answer from the server
    if (!occupant && slot === 'BN' && who.r.slot !== 'IR' && bench.length >= (cap.BN ?? 12)) return false;
    // IR is set for real or not at all: What if and a day ahead leave it as it is
    if ((trial || ahead) && (slot === 'IR' || who.r.slot === 'IR')) return false;
    // a swap sends the other player to the selected one's place, or to the bench when he can't play it
    if (occupant && !slotOk(occupant.p, who.r.slot) && who.r.slot !== 'BN' && bench.length >= (cap.BN ?? 12)) return false;
    return true;
  };
  const canTarget = (slot: Slot, occupant?: Row) => !!selected && canMove(selected, slot, occupant);

  // a move as the lineup it makes: the player into the slot, and whoever was there into his old place (or the bench
  // when he can't play it), the way the server's single move has always worked
  const short = (p: Player) => p.last_name ?? p.name;
  const moved = (who: Row, slot: Slot, occ?: Row) => {
    const from = who.r.slot as Slot;
    const next = new Map(slots);
    next.set(who.p.id, slot);
    if (!occ) return { next, label: `${short(who.p)} to ${slot === 'BN' ? 'the bench' : slot}` };
    const back: Slot = slotOk(occ.p, from) ? from : 'BN';
    next.set(occ.p.id, back);
    return { next, label: back === from ? `${short(who.p)} ⇄ ${short(occ.p)}` : `${short(who.p)} to ${slot}, ${short(occ.p)} to the bench` };
  };
  const working = busy || saving;
  // one move, from a row, the move sheet or a slot being filled: on and off IR stays the single move it was (the lineup
  // save leaves IR alone); everything else saves the whole lineup, with an undo, or joins What if's trial
  const doMove = (who: Row, slot: Slot, x?: Row) => {
    setSel(null); setFill(null);
    if (slot === 'IR' || who.r.slot === 'IR') {
      run(async () => { await rpc('move_player', { p_player: who.p.id, p_slot: slot, p_swap: x?.p.id ?? null }); await refresh(['rosters']); });
      return;
    }
    const m = moved(who, slot, x);
    if (trial) setTrial(m.next);
    else save(lday, m.next, saved, ahead ? `${m.label} · ${weekday(lday)} ${monthDay(lday)}` : m.label);
  };
  const tap = (slot: Slot, x?: Row) => {
    if (!mine || league?.phase === 'keepers') { if (x) setInfo(x.p.id); return; }
    if (working || aheadWait) return;
    if (selected) {
      if (x?.p.id === selected.p.id) { setSel(null); return; }
      if (canTarget(slot, x)) { doMove(selected, slot, x); return; }
      if (x && (!locked(x.p) || x.r.slot === 'IR') && !((trial || ahead) && x.r.slot === 'IR')) { setSel(x.p.id); return; }
      setSel(null);
      return;
    }
    if (x) {
      // a player whose game has started can't move: his card says how his night is going instead
      if (locked(x.p) && x.r.slot !== 'IR') { setInfo(x.p.id); return; }
      if ((trial || ahead) && x.r.slot === 'IR') return;
      setSel(x.p.id);
      return;
    }
    // an empty starting slot: who can fill it
    if (slot !== 'BN' && slot !== 'IR' && !offseason) setFill(slot);
  };

  const st = standings.find((s) => s.team_id === teamId);
  const night = ahead ? `on ${weekday(lday)}` : 'tonight';
  // before the season there's no lineup to set: show the roster with last season's numbers
  const offseason = league?.phase !== 'season';
  const anyStarter = rows.some((r) => r.x);
  const todayTotal = rows.filter((r) => r.x).reduce((tot, r) => tot + (today.get(r.x!.p.id) ?? 0), 0);
  const benchTotal = [...bench, ...ir].reduce((tot, x) => tot + (today.get(x.p.id) ?? 0), 0);   // shown, never counted
  const emptyStarters = rows.filter((r) => !r.x).length;
  // who's actually on the ice tonight: starters whose club plays, out of the slots the league gives
  const playsToday = (p: Player) => { const g = gameOf(p); return !!g && !calledOff(sport, g.state); };
  const starterSlots = rows.length;
  const playingStarters = rows.filter((r) => r.x && playsToday(r.x.p)).length;
  const gameDayStarters = roster.filter((x) => x.r.slot !== 'IR' && playsToday(x.p)).length;
  const benchPlaying = bench.filter((x) => playsToday(x.p));
  const benchIdle = bench.filter((x) => !playsToday(x.p));
  // starters who may not play tonight (a backup goalie, out, scratched, or a game-time call), while there's time
  const doubtful = ahead ? [] : rows.filter((r) => r.x && !locked(r.x.p) && ['backup', 'out', 'scratched', 'gtd'].includes(gameStatus(r.x.p.id)?.status ?? ''))
    .map((r) => ({ p: r.x!.p, s: gameStatus(r.x!.p.id)! }));
  // the next lineup lock: the earliest of my players' games today that hasn't started
  const nextLock = ahead ? undefined : roster.map((x) => gamesByTeam(x.p.nhl_team)).filter((g): g is NonNullable<typeof g> => !!g && new Date(g.start_utc).getTime() > now && !calledOff(sport, g.state))
    .sort((a, b) => a.start_utc.localeCompare(b.start_utc))[0];
  // tonight at a glance: expected points, the league's rank on them, and who of mine is on the ice
  const expTonight = rows.reduce((tot, r) => tot + (r.x && playsToday(r.x.p) ? kit.expPts(r.x.p) : 0), 0);
  const anyStarted = rows.some((r) => r.x && locked(r.x.p));
  const nightRank = (() => {
    const gms = teams.filter((x) => x.role === 'gm');
    // a place for a day ahead stands on what every GM saved for it
    if (!gms.length || !teamId || !gms.every((x) => kit.knows(x.id, lday))) return null;
    const mineExp = kit.dayStats(teamId, lday, slots).pts;
    return { rank: gms.filter((x) => x.id !== teamId && kit.dayStats(x.id, lday).pts > mineExp + 1e-9).length + 1, of: gms.length };
  })();
  const onIce = rows.filter((r) => r.x && playsToday(r.x.p)).map((r) => r.x!);
  const sitStart = useSitStart(kit, roster, (x) => locked(x.p), (x, slot) => slotOk(x.p, slot), rows.filter((r) => !r.x).map((r) => r.slot));
  // a sit or start swap is a move like any other: saved with an undo, or tried in What if
  const doSwap = (sw: Swap) => {
    const m = moved(sw.start, sw.slot, sw.sit ?? undefined);
    if (trial) { setTrial(m.next); return; }
    save(lday, m.next, saved, sw.sit ? `${short(sw.start.p)} starts, ${short(sw.sit.p)} sits` : `${short(sw.start.p)} starts at ${sw.slot}`);
  };

  // what needs fixing tonight, each with a tap to the thing it is about, and Fix for the best lineup
  const benchedPlaying = bench.filter((x) => playsToday(x.p) && !hurt(x.p) && !locked(x.p));
  const idleStarters = rows.filter((r) => r.x && !playsToday(r.x.p) && !locked(r.x.p));
  const hurtStarters = rows.filter((r) => r.x && hurt(r.x.p) && !locked(r.x.p)).map((r) => r.x!);
  const toBench = () => document.getElementById('bench-playing')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const STATUS_WORDS: Record<string, string> = { backup: 'backup goalie tonight', out: 'out tonight', scratched: 'scratched tonight', gtd: 'a game-time call' };
  const warnings: { key: string; text: string; onClick?: () => void }[] = mine && !offseason ? [
    ...(emptyStarters > 0 ? [{ key: 'empty', text: `${emptyStarters} empty starting ${emptyStarters === 1 ? 'slot' : 'slots'}`, onClick: benchedPlaying.length ? toBench : undefined }] : []),
    ...(benchedPlaying.length && idleStarters.length ? [{ key: 'idle', text: `${benchedPlaying.length} on the bench with a game while ${idleStarters.length} ${idleStarters.length === 1 ? 'starter sits' : 'starters sit'} idle`, onClick: toBench }] : []),
    ...hurtStarters.map((x) => ({ key: `h${x.p.id}`, text: `${x.p.name} is ${x.p.injury_status}`, onClick: () => setInfo(x.p.id) })),
    ...doubtful.filter(({ p }) => !hurtStarters.some((h) => h.p.id === p.id))
      .map(({ p, s }) => ({ key: `d${p.id}`, text: `${p.name}: ${STATUS_WORDS[s.status] ?? s.status}`, onClick: () => setInfo(p.id) })),
  ] : [];
  // What if's running sum: the trial lineup's expected points against the saved one's
  const trialMoves = trial ? diffMoves(saved, trial) : [];
  const trialGain = trial && teamId ? kit.dayStats(teamId, lday, trial).pts - kit.dayStats(teamId, lday, saved).pts : 0;

  // every place the picked player can go, for the move sheet: grouped by where he'd go, each with who is there now, what
  // the move does and what it is worth on the day (the lineup's expected points after it, against now), the best first
  const baseExp = teamId && mine && (selected || fill) ? kit.dayStats(teamId, lday, slots).pts : 0;
  const gainOf = (who: Row, slot: Slot, x?: Row) =>
    !teamId || slot === 'IR' || who.r.slot === 'IR' || x?.r.slot === 'IR' ? null : kit.dayStats(teamId, lday, moved(who, slot, x).next).pts - baseExp;
  const oppOf = (p: Player) => { const g = gameOf(p); return g ? (g.home === p.nhl_team ? `vs ${g.away}` : `@ ${g.home}`) + (ahead || hasStarted(sport, g.state) ? '' : ` ${fmtTime(g.start_utc)}`) : null; };
  // a player's night in a few words: hurt, no game, or his game and expected points
  const nightOf = (p: Player): { note: string; tone: 'good' | 'bad' | null } =>
    hurt(p) ? { note: p.injury_status ?? 'hurt', tone: 'bad' } : !playsToday(p) ? { note: `no game ${night}`, tone: 'bad' } : { note: `${oppOf(p)} · ${fmt1(kit.expPts(p))} exp`, tone: 'good' };
  // the most points first; on a tie, an open slot before benching someone for it
  const byGain = (a: MoveOption, b: MoveOption) => Math.abs((b.gain ?? -99) - (a.gain ?? -99)) > 0.05 ? (b.gain ?? -99) - (a.gain ?? -99) : (a.who ? 1 : 0) - (b.who ? 1 : 0);
  const optionFor = (who: Row, slot: Slot, x?: Row): MoveOption => {
    const m = moved(who, slot, x);
    const back = x ? m.next.get(x.p.id) : undefined;
    const n = x ? nightOf(x.p) : null;
    return {
      key: `${slot}:${x?.p.id ?? 'open'}`, slot, who: x?.p,
      title: x ? x.p.name : slot === 'BN' ? 'To the bench' : slot === 'IR' ? 'To IR' : `Open ${slot} slot`,
      note: n?.note ?? (slot === 'IR' ? 'frees a roster spot' : null), tone: n?.tone ?? null,
      result: !x ? null : back === 'BN' ? `${short(x.p)} to the bench` : `${short(x.p)} takes ${back}`,
      gain: gainOf(who, slot, x), pick: () => doMove(who, slot, x),
    };
  };
  const sheet = (() => {
    if (!mine || cur !== 'lineup') return null;
    if (selected) {
      const who = selected;
      const from = who.r.slot as Slot;
      const starting = from !== 'BN' && from !== 'IR';
      // (a swap inside his own slot changes nothing)
      const into = rows.filter((r) => r.slot !== from).filter((r) => canMove(who, r.slot, r.x)).map((r) => optionFor(who, r.slot, r.x))
        .filter((o, i, a) => a.findIndex((y) => y.key === o.key) === i).sort(byGain);   // one row for two open slots alike
      // the bench: an open spot, or a swap with someone who can take his place (one who can't would only send him to
      // the bench, which the open spot already says); those with a game first, the rest folded away
      const swaps = from === 'BN' ? [] : bench.filter((x) => slotOk(x.p, from) && canMove(who, 'BN', x)).map((x) => optionFor(who, 'BN', x)).sort(byGain);
      const benchOpen = from !== 'BN' && canMove(who, 'BN') ? [optionFor(who, 'BN')] : [];
      const playing = swaps.filter((o) => o.tone === 'good'), idle = swaps.filter((o) => o.tone !== 'good');
      const irs = from === 'IR' ? [] : [...(ir.length < (cap.IR ?? 2) && canMove(who, 'IR') ? [optionFor(who, 'IR')] : []), ...ir.filter((x) => canMove(who, 'IR', x)).map((x) => optionFor(who, 'IR', x))];
      // the starting slots he could play but can't take now, because whoever is there has started
      const shut = rows.filter((r) => r.x && slotOk(who.p, r.slot) && r.x.p.id !== who.p.id && locked(r.x.p)).map((r) => `${r.slot} ${short(r.x!.p)}`);
      const groups: MoveGroup[] = starting
        ? [{ title: 'Swap with the bench', options: [...playing, ...(playing.length ? [] : idle), ...benchOpen], more: playing.length ? idle : undefined, moreLabel: `${idle.length} more with no game ${night}` },
           { title: 'Elsewhere in the lineup', options: into }, { title: 'Injured reserve', options: irs }]
        : [{ title: from === 'IR' ? 'Back into the lineup' : 'Start him', options: into }, ...(from === 'IR' ? [{ title: 'Back to the bench', options: [...benchOpen, ...swaps] }] : []), { title: 'Injured reserve', options: irs }];
      const n = nightOf(who.p);
      return {
        title: `Move ${who.p.name}`, groups,
        locked: shut.length ? `Locked, their games have started: ${shut.join(', ')}.` : locked(who.p) ? 'His game has started: only an IR move is open until tomorrow.' : null,
        empty: `No place is open for ${short(who.p)} ${night}.`,
        head: (
          <div className="mb-3.5 flex items-center gap-2.5 rounded-2xl bg-black/25 p-2.5 ring-1 ring-white/10">
            <SlotPill slot={from} />
            <Headshot p={who.p} size={40} />
            <div className="min-w-0 flex-1">
              <div className="break-words text-[15px] font-bold leading-tight text-white">{who.p.name}</div>
              <div className="text-[11px] text-mute">{who.p.elig.filter((e) => e !== 'Util').join(' / ') || who.p.pos} · {from === 'BN' ? 'on the bench' : from === 'IR' ? 'on IR' : `starting at ${from}`}</div>
              <div className={`text-[11px] ${n.tone === 'bad' ? 'text-amber-300' : 'text-emerald-300'}`}>{n.note}</div>
            </div>
            <div className="flex shrink-0 flex-col items-stretch gap-1">
              <button type="button" onClick={() => { setSel(null); setInfo(who.p.id); }} className="rounded-full bg-white/[.06] px-2.5 py-1.5 text-xs font-semibold text-sky-300">ⓘ Card</button>
              {/* the pin rides here too, since compact rows leave it out */}
              <button type="button" disabled={working} onClick={() => cyclePin(who)} title="Tap to always start, never start, or unpin"
                className="rounded-full bg-white/[.06] px-2.5 py-1.5 text-xs font-semibold text-slate-200">{who.r.pin === 'start' ? <><Ico e="📌" /> Starts</> : who.r.pin === 'bench' ? <><Ico e="🚫" /> Sits</> : <><Ico e="📍" /> Pin</>}</button>
            </div>
          </div>
        ),
      };
    }
    if (fill) {
      // an empty slot: everyone who can fill it, from the bench (and IR, which frees a roster spot) and from other slots
      const cands = roster.filter((x) => x.r.slot !== fill && canMove(x, fill)).map((x) => {
        const n = nightOf(x.p);
        return { key: `f${x.p.id}`, slot: x.r.slot, who: x.p, title: x.p.name, note: n.note, tone: n.tone, result: x.r.slot === 'BN' ? null : `from ${x.r.slot}`, gain: gainOf(x, fill), pick: () => doMove(x, fill) } as MoveOption;
      }).sort(byGain);
      const good = cands.filter((o) => o.tone === 'good'), rest = cands.filter((o) => o.tone !== 'good');
      return {
        title: `Fill the open ${fill} slot`, locked: null, head: null, empty: `Nobody who can play ${fill} is free to move in ${night}.`,
        groups: [{ title: `Playing ${night}`, options: good.length ? good : rest, more: good.length ? rest : undefined, moreLabel: `${rest.length} more with no game ${night}` }],
      };
    }
    return null;
  })();
  // the strip of days in the Tonight card: tonight and the two weeks after it, each with what the lineup saved for it
  // is expected to score and whether it has a lineup of its own
  const stripDays = useMemo(() => Array.from({ length: 15 }, (_, i) => addDays(kit.today, i)).filter((d) => !league?.season_end || d <= league.season_end), [kit.today, league?.season_end]);
  const dayStrip = useRef<HTMLDivElement>(null);
  const clearDay = () => { void saveDays([{ d: lday, next: null, cur: saved }], `${weekday(lday)} ${monthDay(lday)} carries forward again`); };

  const Row = ({ slot, x }: { slot: Slot; x?: Row }) => {
    const isSel = x && x.p.id === sel;
    const target = canTarget(slot, x);
    const g = x ? gameOf(x.p) : undefined;
    const tp = x ? today.get(x.p.id) : undefined;
    const lk = x && locked(x.p);
    const playing = !!g && !calledOff(sport, g.state);
    const live = !!g && isLive(sport, g.state);
    const done = !!g && isFinal(sport, g.state);
    const starter = slot !== 'BN' && slot !== 'IR';
    const parts = x && !compact ? statLine(x.p) : null;
    const tried = !!trial && !!x && saved.get(x.p.id) !== slot;
    const ln = x ? lines.get(x.p.id) : undefined;
    return (
      <div onClick={() => tap(slot, x)}
        className={`relative flex cursor-pointer items-center gap-2.5 py-2 pl-3 pr-2.5 transition active:bg-white/[.04] ${isSel ? 'bg-sky-500/20 ring-1 ring-inset ring-sky-400' : target ? 'bg-emerald-500/10 ring-1 ring-inset ring-emerald-500/60' : tried ? 'bg-violet-500/10 ring-1 ring-inset ring-violet-300/40' : ''}`}>
        {/* the bar down his edge: red while his game is on, green when his club plays, grey for a starter with no game */}
        {!offseason && x && (playing || starter) && <span aria-hidden className={`absolute inset-y-2 left-0 w-[3px] rounded-r-full ${live ? 'bg-red-400 shadow-[0_0_10px_rgba(248,113,113,.9)]' : playing ? 'bg-emerald-400' : 'bg-white/15'}`} />}
        <SlotPill slot={slot} />
        {x ? (
          <>
            <div className="min-w-0 flex-1">
              <PlayerRow p={x.p} wrap={!compact} dim={!offseason && starter && !playing ? 'soft' : undefined}
                say={`${x.p.name}, ${slot === 'BN' ? 'on the bench' : slot === 'IR' ? 'on IR' : `starting at ${slot}`}. ${mine && !lk && !offseason ? 'Move him' : 'His card'}`} game={ahead ? g ?? null : undefined} badges={!offseason && <>
                <FormChip f={formOf(x.p)} />
                {/* his forward line or defence pair tonight, from the shift charts; the top line in the league's colour */}
                {ln && /^[LD]/.test(ln) && <span className={`rounded-md px-1.5 py-px text-[9px] font-black ${ln === 'L1' || ln === 'D1' ? 'bg-gold/20 text-gold' : 'bg-white/[.08] text-slate-300'}`} title={ln.startsWith('L') ? `Forward line ${ln.slice(1)}, from the shift charts` : `Defence pair ${ln.slice(1)}, from the shift charts`}>{ln}</span>}
                {!compact && kit.light(lday) && playing && starter && <span className="rounded-full bg-sky-400/15 px-1.5 py-px text-[9px] font-black uppercase tracking-wider text-sky-200" title="A light night: five games or fewer">Light</span>}
              </>} />
              {parts && (
                <div className="num mt-1 flex flex-wrap gap-x-2 gap-y-0.5 pl-12 text-[11px] leading-tight text-slate-400">
                  {parts.map((t, i) => <span key={i} className={`whitespace-nowrap ${i === 0 ? 'font-semibold text-slate-200' : ''}`}>{t}</span>)}
                </div>
              )}
            </div>
            {/* the info and pin buttons stacked in a narrow column, so the player's details keep the width; each one's tap
                area reaches past its edges (about 48 by 36) so a thumb doesn't hit its neighbour */}
            {/* compact rows on your own lineup leave both to the move sheet (a tap on the player), for the name's sake */}
            {!(compact && mine && !offseason) && <div className="-my-0.5 flex shrink-0 flex-col items-center">
              <button aria-label={`About ${x.p.name}`} title="Injury, game-day status, news and stats"
                onClick={(e) => { e.stopPropagation(); setInfo(x.p.id); }}
                className="relative grid h-8 w-8 place-items-center rounded-lg text-sm text-sky-300 transition after:absolute after:-inset-x-2 after:-inset-y-0.5 after:content-[''] hover:bg-white/10">ⓘ</button>
              {mine && !offseason && !compact && (
                <button aria-label={`Pin ${x.p.name}`} title={x.r.pin === 'start' ? 'Pinned: always start' : x.r.pin === 'bench' ? 'Pinned: never start' : 'Pin: tap to always start / never start'}
                  onClick={(e) => { e.stopPropagation(); cyclePin(x); }}
                  className={`relative grid h-8 w-8 place-items-center rounded-lg text-xs transition after:absolute after:-inset-x-2 after:-inset-y-0.5 after:content-[''] hover:bg-white/10 ${x.r.pin ? '' : 'opacity-30'}`}>
                  {x.r.pin === 'start' ? <Ico e="📌" /> : x.r.pin === 'bench' ? <Ico e="🚫" /> : <Ico e="📍" />}
                </button>
              )}
            </div>}
            <div className="flex shrink-0 flex-col items-end gap-0.5">
              {offseason ? <div className="text-sm font-semibold">{fmtPts(x.p.last_fp, 0)}</div>
                : tp != null || done || live ? <Score n={tp ?? 0} tone={tp != null && tp > 0 ? 'text-emerald-300' : tp != null && tp < 0 ? 'text-red-300' : 'text-slate-300'} under={live ? <span className="inline-flex items-center gap-1 text-red-300"><LiveDot />live</span> : 'final'} title={lk ? 'His game has started: lineup changes reopen tomorrow.' : undefined} />
                : playing ? <Score n={kit.expPts(x.p)} tone="text-slate-200" under={lk ? <span className="inline-flex items-center gap-0.5"><Ico e="🔒" size={10} />locked</span> : 'expected'} title="Expected points: his projection times the chance he plays" />
                : <div className="whitespace-nowrap rounded-md bg-white/[.05] px-1.5 py-0.5 text-[11px] text-mute">No game</div>}
              {offseason
                ? <div className="whitespace-nowrap text-[10px] text-mute">’25-26</div>
                : !compact && <div className="text-right text-[10px] leading-tight text-mute"><div className="whitespace-nowrap">{fmtPts(season.get(x.p.id)?.fpts ?? 0, 0)} szn</div><div className="whitespace-nowrap">{weekGames(x.p.nhl_team)}g this wk</div></div>}
            </div>
          </>
        ) : (
          target || (mine && !offseason && starter)
            ? <button type="button" aria-label={target ? `Move here: ${slot}` : `Empty. Tap to fill ${slot}`} className={`flex-1 self-center py-1 text-left text-sm ${target ? 'font-semibold text-emerald-300' : 'text-mute'}`}>{target ? 'Move here' : 'Empty · tap to fill'}</button>
            : <div className="flex-1 self-center text-sm text-mute">Empty</div>
        )}
      </div>
    );
  };

  if (!t) return null;
  if (t.role === 'spectator') {
    return (
      <div className="card-hero p-5 text-center" style={{ '--tc': t.color } as React.CSSProperties}>
        <div className="relative mx-auto w-fit"><TeamBadge team={t} size={64} ring /></div>
        <h1 className="h-display text-shine relative mt-3 text-3xl">{t.name}</h1>
        <p className="relative mt-1 text-sm text-white/70"><Ico e="🍿" /> Spectator pass: no roster, no lineup, just a great seat.{mine ? said(' Head to the standings, the chat or the side bets.') : ''}</p>
        <div className="relative mt-4 flex justify-center gap-2"><Link to="/standings" className="btn-primary">Standings</Link><Link to="/chat" className="btn-ghost">Chat</Link></div>
      </div>
    );
  }
  return (
    <div className={`space-y-4 ${trial ? 'pb-36' : ''}`}>
      <PlayerSheet id={info} onClose={() => setInfo(null)} />
      <div className="card-hero flex flex-wrap items-center gap-3 p-4" style={{ '--tc': t.color } as React.CSSProperties}>
        <div className="pointer-events-none absolute -right-4 -top-6 select-none text-[120px] leading-none opacity-[.08]">{t.emoji}</div>
        <TeamBadge team={t} size={56} ring />
        <div className="relative min-w-0 flex-1">
          <h1 className="h-display text-shine break-words text-[clamp(21px,calc(7.4*var(--vw)),28px)] leading-[1.05]">{t.name}</h1>
          <div className="dots text-xs text-white/70">
            <span>GM {t.gm_name}</span>
            {st && league?.phase === 'season' && <><span>{ordinal(st.rank)}</span><span>{fmtPts(st.points)} pts</span><span>{pk ? pk.used : st.moves}/{pk?.allowed ?? league?.max_acquisitions} pickups</span></>}
          </div>
          {t.motto && <div className="line-clamp-2 pr-1 text-xs italic text-white/60">“{t.motto}”</div>}
        </div>
        <select aria-label="View team" className="relative w-full rounded-xl border border-white/15 bg-black/30 px-2 py-1.5 text-sm backdrop-blur sm:w-auto" value={teamId} onChange={(e) => nav(Number(e.target.value) === me?.id ? '/team' : `/team/${e.target.value}`)}>
          {teams.map((x) => <option key={x.id} value={x.id}>{x.id === me?.id ? 'My team' : `${x.emoji} ${x.name}`}</option>)}
        </select>
      </div>

      {mine && league?.phase === 'season' && (
        <div className="card-hero relative overflow-hidden p-4 sm:p-5">
          <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-gold/10 blur-3xl" />
          <div className="relative flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-black uppercase tracking-[.2em] text-[var(--gold-hi)]">{ahead ? 'Setting a day ahead' : 'Tonight'}</div>
              <div className="h-display text-[clamp(17px,calc(5.2*var(--vw)),26px)] uppercase leading-tight text-white"><span className="sm:hidden">{weekday(lday)}, {monthDay(lday)}</span><span className="hidden sm:inline">{longDay(lday)}</span></div>
              <div className="text-xs text-white/85">{trial ? 'What if: trying moves, nothing saved yet' : !ahead ? 'The live lineup' : aheadWait ? 'Waiting for what you saved for it' : savedAhead?.source === 'own' ? 'Its own lineup, saved' : savedAhead?.source === 'carried' ? 'Carried from your last saved day' : 'Carried from today'} · {kit.nightSize(lday)} {sport.words.league ?? 'NHL'} {kit.nightSize(lday) === 1 ? 'game' : 'games'}{kit.light(lday) ? ' · a light night' : ''}</div>
            </div>
            <div className="shrink-0 text-right">
              <div className="num font-display text-4xl font-extrabold leading-none text-white">{aheadWait ? '–' : anyStarted ? fmtPts(todayTotal) : fmt1(expTonight)}</div>
              <div className="text-[11px] text-white/60">{anyStarted ? 'points tonight' : 'expected pts'}</div>
            </div>
          </div>
          {/* the days ahead: tap one to set its lineup right here, two taps a move as tonight; each saves as that day's
              lineup and becomes the live one that morning. A dot marks a day with a lineup of its own. */}
          <div ref={dayStrip} className="scroll-x relative -mx-1 mt-3 flex gap-1.5 px-1 pb-0.5">
            {stripDays.map((d) => {
              const on = d === lday;
              const st0 = teamId && kit.knows(teamId, d) ? kit.dayStats(teamId, d, d === lday ? slots : undefined) : null;
              const own = d > kit.today && !!teamId && kit.plans.get(teamId)?.has(d);
              const n = kit.nightSize(d);
              return (
                <button key={d} type="button" onClick={() => setLday(d)} aria-pressed={on}
                  className={`relative flex w-[54px] shrink-0 flex-col items-center rounded-xl px-1 py-1.5 ring-1 transition ${on ? 'bg-gold text-[#0b1220] ring-gold shadow-[0_6px_18px_rgba(var(--gold-rgb)/.35)]' : n ? 'bg-black/25 text-white ring-white/10 hover:ring-gold/40' : 'bg-black/15 text-white/40 ring-white/[.06]'}`}>
                  {own && <span className={`absolute right-1 top-1 h-1.5 w-1.5 rounded-full ${on ? 'bg-[#0b1220]' : 'bg-gold'}`} title="Has a lineup of its own" />}
                  <span className={`text-[9px] font-black uppercase tracking-wider ${on ? 'text-[#0b1220]/70' : 'text-mute'}`}>{d === kit.today ? 'Today' : weekday(d)}</span>
                  <span className="text-sm font-black leading-tight">{monthDay(d).split(' ')[1]}</span>
                  <span className={`num text-[10px] font-bold leading-tight ${on ? 'text-[#0b1220]/80' : st0 && st0.playing ? 'text-emerald-200' : 'text-white/55'}`}>{n ? (st0 ? fmt1(st0.pts) : '–') : 'off'}</span>
                </button>
              );
            })}
          </div>
          {aheadWait && <div className="relative mt-3">{aheadWait}</div>}
          {/* the starting slots, lit for each starter who plays tonight; the chip ranks the night on expected points (the
              League tab's board) and says so, since the number beside it turns into the night's real points */}
          {!aheadWait && <><div className="relative mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-white/80"><b className={`num ${playingStarters < starterSlots && benchPlaying.length ? 'text-amber-300' : 'text-emerald-300'}`}>{playingStarters}</b> of {starterSlots} starters play{gameDayStarters === 0 ? ' · a quiet night for your roster' : ''}</span>
            {nightRank && <button type="button" onClick={() => setView('league')} className="chip border-gold/40 bg-gold/10 text-gold"><Ico e="🏆" /> Projected {ordinal(nightRank.rank)} of {nightRank.of} {ahead ? `on ${weekday(lday)}` : 'tonight'}</button>}
          </div>
          <div className="relative mt-1.5 flex gap-1">
            {rows.map((r, i) => {
              const g = r.x ? gameOf(r.x.p) : undefined;
              const on = !!r.x && playsToday(r.x.p);
              return <span key={i} className={`h-1.5 flex-1 rounded-full ${on && g && isLive(sport, g.state) ? 'animate-pulse bg-red-400' : on ? 'bg-emerald-400' : 'bg-white/15'}`} />;
            })}
          </div>
          {/* who of mine is on the ice tonight */}
          {onIce.length > 0 && (
            <div className="scroll-x relative mt-3 flex gap-1.5 pb-0.5">
              {onIce.map((x) => {
                const g = gameOf(x.p);
                const tp = today.get(x.p.id);
                return (
                  <button key={x.p.id} type="button" onClick={() => setInfo(x.p.id)} className="flex shrink-0 items-center gap-1.5 rounded-xl bg-black/25 px-2 py-1.5 text-left ring-1 ring-white/10 hover:ring-gold/40">
                    <SlotPill slot={x.r.slot} size="sm" />
                    <span className="min-w-0">
                      <span className="block whitespace-nowrap text-xs font-bold text-white">{x.p.last_name ?? x.p.name}{tp != null ? <span className="num ml-1 text-emerald-300">{fmtPts(tp, 1)}</span> : null}</span>
                      <span className="block"><GameLine p={x.p} g={g} /></span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {/* best ball (migration 276): the lineup here scores live; once the night is over it counts the best one */}
          {bestBall(league) && !ahead && (
            <div className="relative mt-3 flex items-start gap-2.5 rounded-2xl border border-sky-400/25 bg-sky-400/[.07] p-3 text-[13px] leading-snug text-sky-100">
              <span className="text-base leading-none"><Ico e="🎯" /></span>
              <span><b className="text-white">Best ball.</b> Your lineup scores live tonight; once the games are over, the night counts the best lineup your players allowed.</span>
            </div>
          )}
          {warnings.length > 0 && (
            <div className="relative mt-3 flex items-start gap-2.5 rounded-2xl border border-amber-400/30 bg-amber-400/[.07] p-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
              <div className="min-w-0 flex-1 space-y-1 text-[13px] leading-snug text-amber-100">
                {warnings.map((w) => w.onClick
                  ? <button key={w.key} type="button" onClick={w.onClick} className="block text-left underline decoration-amber-300/40 underline-offset-2 hover:decoration-amber-300">{w.text}</button>
                  : <span key={w.key} className="block">{w.text}</span>)}
              </div>
              {!trial && <button type="button" onClick={() => setOpt(true)} className="shrink-0 rounded-full bg-amber-300 px-3 py-1 text-xs font-black text-[#0b1220]">Fix</button>}
            </div>
          )}
          </>}
          {/* the two rows share their width by their words, so "Daily lineups" stays on one line on the narrowest phone */}
          <div className="relative mt-3 space-y-2 [&_button]:whitespace-nowrap [&>div]:flex [&>div]:flex-wrap [&>div]:gap-2">
            {!trial && <div>
              <button className="btn-gold flex-[2_1_auto] px-2" disabled={working || !!aheadWait} onClick={() => setOpt(true)}><Ico e="✨" /> Best lineup {ahead ? weekday(lday) : 'tonight'}</button>
              <button className="btn-ghost inline-flex flex-1 items-center justify-center gap-1.5 px-2" disabled={working || !!aheadWait} title="Try moves without saving them" onClick={() => { setTrial(new Map(saved)); setSel(null); }}><FlaskConical className="h-4 w-4 shrink-0" /> What if</button>
            </div>}
            <div>
            {ahead
              ? <button className="btn-ghost flex-auto px-1.5 text-xs" onClick={() => setLday(kit.today)}><Ico e="↩" /> Back to today</button>
              : <button className="btn-ghost flex-auto px-1.5 text-xs" onClick={() => document.getElementById('sit-start')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}><Ico e="⚖️" /> Sit or start{sitStart.swaps.length ? ` (${sitStart.swaps.length})` : ''}</button>}
            <button className="btn-ghost flex-auto px-1.5 text-xs" onClick={() => { setPlanDay(ahead ? lday : undefined); setView('plan'); }}><Ico e="📅" /> Daily lineups</button>
            <button className="btn-ghost flex-auto px-1.5 text-xs" onClick={() => setTools(true)}><Ico e="⚙️" /> Tools</button>
            </div>
          </div>
          {ahead ? (
            <div className="relative mt-2 text-xs text-mute">
              <Ico e="📅" /> Moves save as {weekday(lday)}’s lineup and become the live one that morning; a day without its own carries the last one forward. Auto-pilot leaves a saved day alone.
              {savedAhead?.source === 'own' && <> <button className="font-semibold text-sky-300 hover:underline" disabled={working} onClick={clearDay}>Clear this day</button></>}
            </div>
          ) : <div className="dots relative mt-2 text-xs text-mute">
            <span><Ico e="🔒" /> Players lock at their {sport.words.start}{nextLock ? <>; next lock <span className="text-slate-200">{fmtTime(nextLock.start_utc)}</span> <span className="whitespace-nowrap">({nextLock.away} @ {nextLock.home})</span></> : ''}</span>
            <span>Auto-pilot <button type="button" className="reach font-semibold text-sky-300 hover:underline" onClick={() => setTools(true)}>{me?.auto_mode && me.auto_mode !== 'off' ? `on, by ${{ proj: 'projection', form: 'hot hand', season: 'season average', ros: 'rest of season' }[me.auto_basis ?? 'proj']}` : 'off'}</button></span>
            {roster.some((x) => x.r.pin) && <span>{roster.filter((x) => x.r.pin).length} pinned</span>}
            {!!st?.bench && <span>{fmtPts(st.bench)} benched this season</span>}
          </div>}
          {benchTotal > 0 && <div className="relative mt-1 text-xs text-amber-300" title="Points your bench and IR scored today. They don’t count.">{fmtPts(benchTotal)} left on the bench today</div>}
        </div>
      )}
      {mine && league?.phase !== 'season' && league?.phase !== 'keepers' && (
        <button className="card flex w-full items-center gap-3 p-3 text-left text-sm" onClick={() => setTools(true)}>
          <span className="text-2xl"><Ico e="⚙️" /></span>
          <span className="flex-1"><span className="font-semibold">Lineup tools</span><span className="block text-xs text-mute">Auto-pilot {me?.auto_mode && me.auto_mode !== 'off' ? 'on' : 'off'}: set it now and it takes over on opening night</span></span>
          <span className="text-mute">›</span>
        </button>
      )}
      {mine && <LineupTools kit={kit} open={tools} onClose={() => setTools(false)} roster={saved0} />}
      {mine && inSeason && <OptimizeSheet kit={kit} teamId={t.id} day={lday} open={opt} onClose={() => setOpt(false)} />}
      {/* What if: the trial's moves and what they're worth, then save them all (with an undo) or throw them away */}
      {/* a move in two taps without the scroll between them: the bench is a long way under the starters on a phone, so
          once a player is picked, every place he can go rides along at the foot of the screen (idle starters first) */}
      {/* a move in two taps without the scroll between them: the bench is a long way under the starters on a phone, so a
          picked player opens a sheet with every place he can go, what each does and what it's worth, the best first */}
      <MoveSheet open={!!sheet} onClose={() => { setSel(null); setFill(null); }} title={sheet?.title ?? ''} head={sheet?.head} groups={sheet?.groups ?? []}
        locked={sheet?.locked} empty={sheet?.empty} busy={working} day={ahead ? `on ${weekday(lday)}` : 'tonight'}
        foot={trial ? 'Nothing saves until you tap Save in What if.' : ahead ? `Saves as ${weekday(lday)}’s lineup.` : 'One tap makes the move, with an undo.'} />
      {mine && trial && cur === 'lineup' && (
        <div className="above-dock fixed inset-x-0 z-40 px-4"><div className="mx-auto max-w-md rounded-2xl bg-[#1c1433]/95 p-3 shadow-[0_12px_32px_rgba(0,0,0,.55)] ring-1 ring-violet-300/40 backdrop-blur">
          <div className="flex items-center gap-2 text-sm text-violet-100">
            <FlaskConical className="h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1">{trialMoves.length ? <>Trying {trialMoves.length} {trialMoves.length === 1 ? 'move' : 'moves'}: <b className={trialGain >= 0 ? 'text-emerald-300' : 'text-red-300'}>{signed(trialGain)}</b> expected {ahead ? `on ${weekday(lday)}` : 'tonight'}</> : 'What if: move anyone, nothing saves until you say.'}</span>
          </div>
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn-gold flex-1" disabled={working || !trialMoves.length} onClick={async () => { if (await save(lday, trial, saved, `${trialMoves.length} ${trialMoves.length === 1 ? 'move' : 'moves'} saved`)) { setTrial(null); setSel(null); } }}>Save{trialMoves.length ? ` ${trialMoves.length}` : ''}</button>
            <button type="button" className="btn-ghost" onClick={() => { setTrial(null); setSel(null); }}>Discard</button>
          </div>
        </div></div>
      )}
      {league?.phase === 'keepers' && mine && (
        <Link to="/draft?t=keepers" className="card block bg-amber-500/10 p-3 text-sm text-amber-100"><Ico e="🔒" /> It’s keeper season: this is your 2025-26 roster. Pick who you keep →</Link>
      )}

      {/* the views, in a row that scrolls sideways on a phone */}
      <div ref={tabRow} className="scroll-x -mx-1 flex items-center gap-1 px-1 pb-0.5">
        {tabs.map((x) => (
          <button aria-pressed={cur === x.k} key={x.k} type="button" data-on={cur === x.k ? '1' : undefined} className={`tab whitespace-nowrap ${cur === x.k ? 'tab-on' : 'bg-white/[.05]'}`}
            onClick={() => { if (x.k === 'plan') setPlanDay(undefined); setView(x.k); }}>{lead(x.label)}</button>
        ))}
      </div>
      {cur === 'lineup' && roster.length > 0 && (
        <div className="scroll-x -mt-2 flex items-center gap-1">
          <span className="mr-0.5 shrink-0 text-[10px] uppercase tracking-wider text-mute">Rows</span>
          {([[true, 'Compact'], [false, 'With stats']] as const).map(([on, label]) => (
            <button key={label} type="button" aria-pressed={compact === on} onClick={() => setCompact(on)}
              className={`shrink-0 rounded-full px-2.5 py-1.5 text-[11px] font-semibold ${compact === on ? 'bg-sky-500 text-ice' : 'bg-white/[.05] text-mute'}`}>{lead(label)}</button>
          ))}
          {!compact && <>
            <span className="ml-2 mr-0.5 shrink-0 text-[10px] uppercase tracking-wider text-mute">Stats</span>
            {TIMEFRAMES.filter((x) => x.k !== 'proj' && x.k !== 'ros').map((x) => (
              <button aria-pressed={tfOk === x.k} key={x.k} disabled={x.live && !liveOk} title={x.live && !liveOk ? 'Once the season starts' : x.label} onClick={() => setTf(x.k)}
                className={`shrink-0 rounded-full px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-35 ${tfOk === x.k ? 'bg-sky-500 text-ice' : 'bg-white/[.05] text-mute'}`}>{x.short}</button>
            ))}
          </>}
        </div>
      )}
      {cur === 'stats' ? <TeamStats teamId={t.id} />
        : cur === 'plan' ? <LineupPlanner kit={kit} roster={saved0} teamId={t.id} initialDay={planDay} />
        : cur === 'week' ? <WeekView kit={kit} teamId={t.id} from={kit.today} readOnly={!mine} onDay={openDay} onInfo={setInfo} />
        : cur === 'league' ? <LeagueView kit={kit} day={kit.today} onView={(tid) => goTeam(tid, 'lineup')}
            onCompare={(tid) => { setOther(tid); goTeam(me && me.role !== 'spectator' ? me.id : t.id, 'compare'); }} />
        : cur === 'compare' ? <CompareView kit={kit} teamId={t.id} other={other} setOther={setOther} day={kit.today} onInfo={setInfo} />
        : cur === 'insights' ? <InsightsView kit={kit} teamId={t.id} onDay={openDay} onInfo={setInfo} />
        : cur === 'scout' ? <TeamScout teamId={t.id} />
        : <>
      {!aheadWait && <div className="grid gap-4 lg:grid-cols-2">
        {(!offseason || anyStarter) && (
          <Section title="Starters" className="min-w-0" right={!offseason ? <span className="text-xs text-mute"><span className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-400" />{playingStarters} of {starterSlots} play {night}</span> : undefined}>
            {mine && !offseason && <p className="mb-1.5 px-1 text-[11px] text-mute">{trial ? 'What if: tap a player to see where he can go. Nothing saves until you tap Save.' : ahead ? `Setting ${weekday(lday)}, ${monthDay(lday)}: tap a player to see where he can go. It saves for that day. IR moves are made on today.` : 'Tap any player to see every place he can go, best first. Tap an empty slot to see who can fill it. Green bar: his club plays tonight. Grey: no game.'}</p>}
            <div className="card divide-y divide-white/[.06] overflow-hidden">{rows.map((r, i) => <Fragment key={i}>{Row({ slot: r.slot, x: r.x })}</Fragment>)}</div>
          </Section>
        )}
        <div className="min-w-0 space-y-4">
          {offseason && !anyStarter ? (
            <Section title={`Roster (${bench.length})`}>
              <div className="card divide-y divide-white/[.06] overflow-hidden">
                {bench.map((x) => <Fragment key={x.p.id}>{Row({ slot: 'BN', x })}</Fragment>)}
                {bench.length === 0 && (league?.phase === 'offseason' ? <div className="p-3 text-sm text-mute">No players yet.</div> : (
                  // a new league's team before its draft: where its players will come from, and when
                  <Link to="/draft" className="flex items-center gap-3 p-3.5 transition hover:bg-white/[.03]">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/[.07] text-xl"><Ico e="📋" /></span>
                    <span className="min-w-0 flex-1 leading-snug">
                      <span className="block font-bold text-white">The draft fills this</span>
                      <span className="mt-0.5 block text-xs text-mute">{league?.draft_at ? stop(`${league.draft_rounds} rounds, ${fmtDateTime(league.draft_at)}`) : `${league?.draft_rounds} rounds, the date still to be set.`} Star the players you want and try a mock draft first.</span>
                    </span>
                    <ArrowRight size={16} className="shrink-0 text-mute" />
                  </Link>
                ))}
              </div>
            </Section>
          ) : (
            <>
              <div id="bench-playing" className="scroll-mt-bar" />
              <Section title={`Bench · playing ${night} (${benchPlaying.length})`} right={benchPlaying.length > 0 && (emptyStarters > 0 || rows.some((r) => r.x && !playsToday(r.x.p))) ? <span className="text-xs text-amber-300">could start</span> : undefined}>
                <div className="card divide-y divide-white/[.06] overflow-hidden">
                  {benchPlaying.map((x) => <Fragment key={x.p.id}>{Row({ slot: 'BN', x })}</Fragment>)}
                  {selected && selected.r.slot !== 'BN' && Row({ slot: 'BN' })}
                  {benchPlaying.length === 0 && !selected && <div className="p-3 text-xs text-mute">Nobody on the bench has a game {night}{gameDayStarters > 0 ? ': everyone who plays is in' : ''}.</div>}
                </div>
              </Section>
              <Section title={`Bench · no game ${night} (${benchIdle.length})`} right={<span className="text-xs text-mute">{bench.length}/{cap.BN ?? 12} bench spots</span>}>
                <div className="card divide-y divide-white/[.06] overflow-hidden">
                  {benchIdle.map((x) => <Fragment key={x.p.id}>{Row({ slot: 'BN', x })}</Fragment>)}
                  {benchIdle.length === 0 && <div className="p-3 text-xs text-mute">Everyone on the bench plays {night}.</div>}
                </div>
              </Section>
            </>
          )}
          <Section title={`IR (${ir.length}/${cap.IR ?? 2})`}>
            <div className="card divide-y divide-white/[.06] overflow-hidden">
              {ir.map((x) => <Fragment key={x.p.id}>{Row({ slot: 'IR', x })}</Fragment>)}
              {selected && selected.r.slot !== 'IR' && !trial && ir.length < (cap.IR ?? 2) && Row({ slot: 'IR' })}
              {ir.length === 0 && !selected && <div className="p-3 text-xs text-mute">Injured players only, not suspended ones.</div>}
            </div>
            {mine && !offseason && (() => {
              const active = roster.filter((x) => x.r.slot !== 'IR').length;
              const max = Object.entries(cap).filter(([k]) => k !== 'IR').reduce((a, [, v]) => a + Number(v), 0);
              const healed = ir.filter((x) => !irOk(x.p.injury_status));
              return (
                <div className="mt-1 space-y-1 px-1 text-xs text-mute">
                  {healed.length > 0 && <div className="rounded-lg bg-emerald-500/10 px-2 py-1.5 text-emerald-200"><Ico e="💪" /> {healed.map((x) => x.p.name).join(' and ')} {healed.length > 1 ? 'are' : 'is'} off the injury report. {healed.length > 1 ? 'They can' : 'He can'} stay on IR as long as you like; {active >= max ? `to bring ${healed.length > 1 ? 'them' : 'him'} back, drop or trade someone first` : `tap to bring ${healed.length > 1 ? 'them' : 'him'} back`}.</div>}
                  <div>Each player on IR frees a roster spot ({active}/{max} active). IR moves are yours to make: lineup tools and auto-pilot leave IR alone. Bring a player off IR any time, even once his game has started (tonight counts him as he was at puck drop), as long as there's a free spot or someone to swap him with.</div>
                </div>
              );
            })()}
          </Section>
          {/* the bench comes straight under the starters, so a GM sees his whole roster before the cards about it */}
          {!offseason && roster.length > 1 && <FormCard roster={roster} formOf={formOf} onInfo={setInfo} mine={mine} />}
          {!offseason && !ahead && roster.length > 1 && (
            <div id="sit-start" className="scroll-mt-bar">
              <SitStart kit={kit} roster={roster} swaps={sitStart.swaps} exp={sitStart.exp} weekGames={weekGames} mine={mine} busy={working} onSwap={doSwap} onInfo={setInfo} />
            </div>
          )}
          <Section title="Transactions">
            <div className="card divide-y divide-white/[.06]">
              {tx ? tx.length === 0 && <div className="p-3 text-sm text-mute">None yet.</div> : <div className="p-3 text-sm text-mute">{txLost ? 'Couldn’t load them just now.' : 'Loading…'}</div>}
              {tx?.map((x) => (
                <div key={x.id} className="flex items-start gap-2.5 px-3 py-2 text-sm leading-snug">
                  <span className="w-4 shrink-0 text-center">{lead(moveMark(x.type))}</span>
                  <span className="min-w-0 flex-1"><Link className="font-semibold hover:underline" to={`/player/${x.player_id}`}>{players.get(x.player_id ?? 0)?.name ?? `Player #${x.player_id}`}</Link> <span className="text-mute">{moveWords(x)}{x.other_team ? ` with ${team(x.other_team)?.name}` : ''}</span></span>
                  <span className="shrink-0 text-xs text-mute">{ago(x.created_at, now)}</span>
                </div>
              ))}
            </div>
          </Section>
        </div>
      </div>}
      {(league?.phase === 'season' || league?.phase === 'offseason') && (
        <Section title="The long view" right={<span className="text-xs text-mute">full-year forecast</span>}>
          <TeamForecastCard teamId={t.id} />
        </Section>
      )}
      {mine && <TeamScout teamId={t.id} hideRoster />}
      {!mine && <div className="text-center text-sm"><Link className="text-sky-300" to={`/trades?with=${teamId}`}><Ico e="🔄" /> Propose a trade with <TeamName team={t} /></Link></div>}
      </>}
    </div>
  );
}
