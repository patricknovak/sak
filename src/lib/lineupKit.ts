// What My Team's lineup tabs read (the Tonight card, Week, League, Compare, Insights), for any team and any day (docs/DEVELOPMENT.md, the lineup research of 5 October 2026): the
// lineup a team has for a day (today's live one, else its own plan, else the last plan before it, else today's,
// carried forward the way the planner and the morning apply do), who plays that night, how busy the night is, and
// each player's expected points. Shared by the lineup, the week grid, the league board, the comparison and the insights.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLeague, useSport } from './store';
import { calledOff, hasStarted, isLive } from './sport';
import { hub } from './nhlhub';
import { selectAll, supabase } from './supabase';
import { onRefresh, useWhenBack } from './back';
import { dayAhead, laidOver, type SavedDays } from './lineupplan';
import { dated, etToday } from './format';
import { availability, gamesOf, hurt, slotOk } from './lineup';
import { useSchedule } from './projections';
import type { Game, Player, Roster } from './types';

export type Row = { r: Roster; p: Player };
export const START = ['C', 'LW', 'RW', 'D', 'Util', 'G'] as const;
export const ORDER: Record<string, number> = { C: 0, LW: 1, RW: 2, D: 3, Util: 4, G: 5, BN: 6, IR: 7 };
export const isStart = (s: string | undefined) => !!s && (START as readonly string[]).includes(s);
export const addDays = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const noon = (d: string) => new Date(d + 'T12:00:00Z');
const short = dated({ weekday: 'short', timeZone: 'UTC' }, 'en-CA'), month = dated({ month: 'short', day: 'numeric', timeZone: 'UTC' }, 'en-CA');
const long = dated({ weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }, 'en-CA');
export const weekday = (d: string) => short(noon(d));
export const monthDay = (d: string) => month(noon(d));
export const longDay = (d: string) => long(noon(d));
export { hurt };
// a light night: five games or fewer on the NHL slate, when a starter is likelier to be the one playing (Dobber's rule)
export const LIGHT = 5;

// A team's saved lineups after a day, every row of them (a copy to sixty days ahead is more than one answer holds). It
// throws when they can't be read: a day drawn without its own lineup looks like today's, and one move saved on that would
// write over the real one (§9.156).
async function savedDays(teamId: number, after: string): Promise<SavedDays> {
  const rows = await selectAll<{ date: string; player_id: number; slot: string }>('lineup_plans', 'date,player_id,slot', 1000, ['date', 'player_id'],
    (q) => q.eq('team_id', teamId).gt('date', after));
  const out: SavedDays = new Map();
  for (const r of rows) { const day = out.get(r.date) ?? new Map<number, string>(); day.set(r.player_id, r.slot); out.set(r.date, day); }
  return out;
}

export function useLineupKit() {
  const { league, players, rosters, serverOffset, teams, me, games: live } = useLeague();
  const sport = useSport();
  const schedule = useSchedule(), season = schedule.is;
  // the season's schedule, with the store's games laid over it: their scores, states and clocks move by realtime, so a
  // lock or a live game shows here the moment it does everywhere else
  const games = useMemo(() => {
    if (!live.length) return season;
    const fresh = new Map(live.map((g) => [g.id, g]));
    const out = (season ?? []).map((g) => fresh.get(g.id) ?? g);
    const have = new Set(out.map((g) => g.id));
    return [...out, ...live.filter((g) => !have.has(g.id))];
  }, [season, live]);
  const today = etToday();
  const caps = (league?.roster ?? {}) as Record<string, number>;

  const gamesOn = useMemo(() => {
    const m = new Map<string, Game[]>();
    for (const g of games ?? []) { if (calledOff(sport, g.state)) continue; m.set(g.date, [...(m.get(g.date) ?? []), g]); }
    return m;
  }, [games, sport]);
  const gameFor = useCallback((team: string | null | undefined, d: string) => (team ? (gamesOn.get(d) ?? []).find((g) => g.home === team || g.away === team) : undefined), [gamesOn]);
  const nightSize = (d: string) => gamesOn.get(d)?.length ?? 0;
  const light = (d: string) => { const n = nightSize(d); return n > 0 && n <= LIGHT; };

  const avail = useMemo(() => availability(players.values()), [players]);
  const chance = (p: Player) => avail.get(p.id) ?? 0;
  const perGame = (p: Player) => p.proj / gamesOf(p);
  const expPts = (p: Player) => (hurt(p) ? 0 : perGame(p) * chance(p));

  const rosterOf = useCallback((teamId: number): Row[] =>
    rosters.filter((r) => r.team_id === teamId).map((r) => ({ r, p: players.get(r.player_id)! })).filter((x) => x.p), [rosters, players]);

  // The lineups saved for the days ahead, team by team (every GM can read them), one copy for every view of the page. A team
  // that isn't here hasn't been read yet, and nobody knows its days ahead (nor without the schedule): `knows` says so, and `missed` names the teams
  // whose last reading failed, read again by itself once there is a way through.
  const [plans, setPlans] = useState<Map<number, SavedDays>>(new Map());
  const [missed, setMissed] = useState<number[]>([]);
  // each team is asked once at a time. A save lets go of an answer still on its way: it is from before it
  const asking = useRef(new Map<number, Promise<SavedDays | null>>());
  const loadPlans = useCallback(async (ids: number[]) => {
    const asked = [...new Set(ids.filter(Boolean))].map((id) => {
      const p = asking.current.get(id) ?? savedDays(id, today).catch((e) => { console.warn('saved lineups', e); return null; });
      asking.current.set(id, p);
      return { id, p };
    });
    const came = await Promise.all(asked.map(async ({ id, p }) => ({ id, p, days: await p })));
    const now = came.filter((x) => asking.current.get(x.id) === x.p);
    if (!now.length) return;
    for (const x of now) asking.current.delete(x.id);
    const read = now.filter((x): x is typeof x & { days: SavedDays } => !!x.days);
    if (read.length) setPlans((was) => { const next = new Map(was); for (const x of read) next.set(x.id, x.days); return next; });
    setMissed((was) => [...was.filter((id) => !now.some((x) => x.id === id)), ...now.filter((x) => !x.days).map((x) => x.id)]);
  }, [today]);
  useWhenBack(missed.length > 0, () => loadPlans(missed));
  // and with everything else when it is all read again: a week set on another device last night is on this one when it wakes,
  // instead of the days it went to sleep with, which a single move here would have been saved over
  const held = useRef(plans);
  held.current = plans;
  useEffect(() => onRefresh(() => { void loadPlans([...held.current.keys()]); }), [loadPlans]);
  // what has just been saved is on the page at once, and asked for again behind it
  const layPlans = useCallback((teamId: number, days: Map<string, Map<number, string> | null>) => {
    asking.current.delete(teamId);
    setPlans((was) => { const have = was.get(teamId); return have ? new Map(was).set(teamId, laidOver(have, days)) : was; });
    void loadPlans([teamId]);
  }, [loadPlans]);
  const knows = useCallback((teamId: number, d: string) => d <= today || (!!season && plans.has(teamId)), [plans, season, today]);

  // a team's lineup for a day: today's live one, or a day ahead's (dayAhead). `unknown`: what was saved for it hasn't been
  // read, and the places are only today's
  const lineupOf = useCallback((teamId: number, d: string): { slots: Map<number, string>; source: 'live' | 'own' | 'carried' | 'today' | 'unknown' } => {
    const rows = rosterOf(teamId).map((x) => ({ player_id: x.p.id, slot: x.r.slot as string }));
    if (d <= today) return { slots: new Map(rows.map((r) => [r.player_id, r.slot])), source: 'live' };
    const saved = plans.get(teamId);
    const { slots, from } = dayAhead(rows, saved ?? new Map(), d);
    return { slots, source: !saved ? 'unknown' : from === d ? 'own' : from ? 'carried' : 'today' };
  }, [rosterOf, plans, today]);

  const nowMs = Date.now() + serverOffset;
  const lockedOn = (p: Player, d: string) => {
    if (d !== today) return d < today;
    const g = gameFor(p.nhl_team, d);
    return !!g && (new Date(g.start_utc).getTime() <= nowMs || hasStarted(sport, g.state));
  };

  // a day's numbers for a team: starters with a game, expected points, healthy players with a game left on the bench,
  // empty starting slots
  const dayStats = (teamId: number, d: string, slotsIn?: Map<number, string>) => {
    const slots = slotsIn ?? lineupOf(teamId, d).slots;
    let playing = 0, pts = 0, benched = 0, filled = 0;
    const count: Record<string, number> = {};
    for (const x of rosterOf(teamId)) {
      const s = slots.get(x.p.id) ?? 'BN';
      count[s] = (count[s] ?? 0) + 1;
      const g = gameFor(x.p.nhl_team, d);
      if (isStart(s)) { filled++; if (g) { playing++; pts += expPts(x.p); } } else if (s === 'BN' && g && !hurt(x.p)) benched++;
    }
    const slotsTotal = START.reduce((t, s) => t + (caps[s] ?? 0), 0);
    const empty = START.reduce((t, s) => t + Math.max(0, (caps[s] ?? 0) - (count[s] ?? 0)), 0);
    return { playing, pts, benched, filled, empty, slotsTotal };
  };

  const canPlay = (p: Player, slot: string) => slotOk(p, slot);

  return { today, caps, games, schedule, gamesOn, gameFor, nightSize, light, expPts, perGame, chance, avail, rosterOf, plans, missed, loadPlans, layPlans, knows, lineupOf,
    lockedOn, dayStats, canPlay, teams, me, players, sport, nowMs };
}
export type Kit = ReturnType<typeof useLineupKit>;

// ───────────── a day's points ─────────────
// Every player's league points for a day. Tonight's are the store's (read once each time a box score moves, the same
// numbers every page shows); an earlier day is read once.
export function useDayPoints(kit: Kit, day: string) {
  const { dayPoints, pointsDay } = useLeague();
  const [old, setOld] = useState<Map<number, number>>(new Map());
  const live = (kit.gamesOn.get(day) ?? []).some((g) => isLive(kit.sport, g.state));
  const tonight = day === pointsDay;
  useEffect(() => {
    if (tonight || day >= kit.today) { setOld(new Map()); return; }
    let alive = true;
    supabase.from('league_games').select('player_id,fpts').eq('date', day).limit(2000)
      .then(({ data }) => { if (alive && data) setOld(new Map(data.map((r) => [r.player_id, Number(r.fpts)]))); });
    return () => { alive = false; };
  }, [day, kit.today, tonight]);
  const pts = useMemo(() => (tonight ? new Map([...dayPoints].map(([id, x]) => [id, x.fpts])) : old), [tonight, dayPoints, old]);
  return { pts, live };
}

// ───────────── each player's line in a game ─────────────
// From the NHL centre's lines (worked out from the shift charts; a game not yet started shows each club's lines from
// its last game): 'L1' to 'L4' for forward lines, 'D1' to 'D3' for pairs, 'G' for the goalie who started. Read for
// today and tomorrow only, for the games the team's players are in.
type LP = { id: number } | null;
interface ClubLines { forwards: LP[][]; defense: LP[][]; goalies: { id: number; starter?: boolean }[] }
export function useLines(kit: Kit, teamIds: number[], day: string) {
  const [lines, setLines] = useState<Map<number, string>>(new Map());
  const gameIds = useMemo(() => {
    if (day < kit.today || day > addDays(kit.today, 1)) return [];
    const ids = new Set<number>();
    for (const tid of teamIds) for (const x of kit.rosterOf(tid)) { const g = kit.gameFor(x.p.nhl_team, day); if (g) ids.add(g.id); }
    return [...ids].sort();
  }, [teamIds.join(','), day, kit.today, kit.gamesOn]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!gameIds.length) { setLines(new Map()); return; }
    let alive = true;
    Promise.all(gameIds.map((id) => hub<{ away: ClubLines | null; home: ClubLines | null }>('lines', { id: String(id) }).catch(() => null))).then((all) => {
      if (!alive) return;
      const m = new Map<number, string>();
      for (const g of all) for (const side of [g?.away, g?.home]) {
        side?.forwards.forEach((l, i) => l.forEach((p) => p && m.set(p.id, `L${i + 1}`)));
        side?.defense.forEach((l, i) => l.forEach((p) => p && m.set(p.id, `D${i + 1}`)));
        side?.goalies.forEach((p, i) => { if (i === 0) m.set(p.id, 'G1'); });
      }
      setLines(m);
    });
    return () => { alive = false; };
  }, [gameIds.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  return lines;
}

// ───────────── form: who is running hot or cold ─────────────
// A player's last two weeks against what he was expected to score, per game. The yardstick is his own season before
// those two weeks once he has eight games of it; until then (the first weeks of a season, a call-up) it's his projection
// per game, the number the lineup tools start him on. Three games in the window at least, so one big night isn't a
// streak. Over by a fifth or more is hot, under by a fifth or more cold; per game, so a club's schedule doesn't count.
export const FORM_GAMES = 3;
export const FORM_EDGE = 0.2;
export type Form = { recent: number; base: number; gp: number; fp: number; pct: number; tone: 'hot' | 'cold' | 'steady'; vs: 'season' | 'proj' };
export function formOf(p: Player, w14: { gp: number; fpts: number } | null | undefined, season: { gp: number; fpts: number } | null | undefined): Form | null {
  const gp = w14?.gp ?? 0, fp = Number(w14?.fpts ?? 0);
  if (gp < FORM_GAMES) return null;
  const before = season ? season.gp - gp : 0;
  const vs: Form['vs'] = season && before >= 8 ? 'season' : 'proj';
  const base = vs === 'season' ? (Number(season!.fpts) - fp) / before : p.proj / gamesOf(p);
  if (!(base > 0.05)) return null;
  const recent = fp / gp, pct = (recent - base) / base;
  return { recent, base, gp, fp, pct, vs, tone: pct >= FORM_EDGE ? 'hot' : pct <= -FORM_EDGE ? 'cold' : 'steady' };
}
// every player's form, from the store's 14-day window (the season table's own 14 days when the window hasn't loaded)
export function useForm() {
  const { windows, season } = useLeague();
  return useCallback((p: Player) => {
    const s = season.get(p.id);
    const w = windows.get(p.id)?.['14'] ?? (s?.gp14 != null ? { gp: s.gp14, fpts: s.fpts14 ?? 0 } : null);
    return formOf(p, w, s);
  }, [windows, season]);
}
