// A fantasy league's week (docs/DEVELOPMENT.md §9.98), the pool's week card (src/lib/poolWeek.ts) for a league played
// for the season's points: who leads, who climbed, the team of the week, the night of the week, the player of the
// week, the most points left on the bench and the chirp of the week. Everything is read from what the league already
// keeps (the standings' last seven days, the Performance page's two reads, the chat), so it needs no SQL of its own,
// and one rule (`leagueWeekStory`) writes the lines the home's card and the shared picture both draw.
import { useEffect } from 'react';
import { useKept } from './keepState';
import { rpc, supabase } from './supabase';
import { fmtPts, ordinal } from './format';
import { addDays, type Day, type PP } from './perf';
import { quote, type WeekLine } from './poolWeek';
import type { Standing } from './types';

export interface LeagueWeek {
  to: string;
  days: Pick<Day, 'team_id' | 'date' | 'points' | 'bench'>[];
  players: Pick<PP, 'team_id' | 'player_id' | 'started' | 'points'>[];
  chirp: { id: number; team_id: number | null; body: string; reactions: number } | null;
}

// the main room's most-reacted post of the last seven days: a member's own words, two reactions at least (the chat's
// own chirp of the week, and the pool card's)
async function chirpOf(sinceIso: string): Promise<LeagueWeek['chirp']> {
  const { data: posts } = await supabase.from('messages').select('id,team_id,body,meta').eq('channel', 'general').eq('kind', 'user').eq('deleted', false)
    .gte('created_at', sinceIso).order('id', { ascending: false }).limit(300);
  const mine = ((posts ?? []) as { id: number; team_id: number | null; body: string; meta: Record<string, unknown> | null }[]).filter((m) => !m.meta?.image && !m.meta?.pool_card);
  if (!mine.length) return null;
  const { data: rs } = await supabase.from('reactions').select('message_id').in('message_id', mine.map((m) => m.id));
  const n = new Map<number, number>();
  for (const r of (rs ?? []) as { message_id: number }[]) n.set(r.message_id, (n.get(r.message_id) ?? 0) + 1);
  const top = mine.filter((m) => (n.get(m.id) ?? 0) >= 2).sort((a, b) => (n.get(b.id) ?? 0) - (n.get(a.id) ?? 0) || b.id - a.id)[0];
  return top ? { id: top.id, team_id: top.team_id, body: top.body.slice(0, 240), reactions: n.get(top.id) ?? 0 } : null;
}

// read once a visit (a week moves slowly), shown from what the phone last kept until it lands
export function useLeagueWeek(on: boolean, leagueDay: string | null | undefined) {
  const [week, setWeek] = useKept<LeagueWeek | null>('league.week', null);
  useEffect(() => {
    if (!on || !leagueDay) return;
    let live = true;
    const from = addDays(leagueDay, -6);
    Promise.all([
      rpc<Day[]>('performance_days', { p_from: from, p_to: leagueDay }),
      rpc<PP[]>('performance_players', { p_from: from, p_to: leagueDay }),
      chirpOf(new Date(Date.now() - 7 * 864e5).toISOString()).catch(() => null),
    ]).then(([days, players, chirp]) => {
      if (!live) return;
      setWeek({ to: leagueDay,
        days: (days ?? []).filter((d) => d.game_type === 2).map((d) => ({ team_id: d.team_id, date: d.date, points: Number(d.points), bench: Number(d.bench) })),
        players: (players ?? []).map((p) => ({ team_id: p.team_id, player_id: p.player_id, started: Number(p.started), points: Number(p.points) })),
        chirp });
    }, () => undefined);
    return () => { live = false; };
  }, [on, leagueDay, setWeek]);
  return on ? week : null;
}

type Seat = { id: number; name: string; gm_name?: string | null; color?: string | null };
const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });

// The lines worth telling, in the order they're told; under two and the week has no story. `standings` is the table
// as the league counts it (its `last7` is the week's points, so where each team stood a week ago is today's total
// less that); `playerName` names a player from the store.
export function leagueWeekStory(w: LeagueWeek | null | undefined, standings: Standing[], teams: Seat[], playerName: (id: number) => string | null,
  fallback: string, blocked: ReadonlySet<number> = new Set()): WeekLine[] {
  if (!w || standings.length < 2) return [];
  const seat = (id: number | null) => { const t = id == null ? undefined : teams.find((x) => x.id === id); return { name: t?.name || t?.gm_name || 'Former member', color: t?.color ?? fallback }; };
  const pts = (x: number) => `${fmtPts(x)} pts`;
  const out: WeekLine[] = [];
  const now = [...standings].sort((a, b) => a.rank - b.rank);
  // a week ago: today's total less the last seven days, ranked the same way
  const then = [...standings].map((s) => ({ id: s.team_id, was: Number(s.points) - Number(s.last7) })).sort((a, b) => b.was - a.was);
  const thenRank = new Map(then.map((t) => [t.id, 1 + then.findIndex((x) => x.was === t.was)]));
  const played = now.some((s) => Number(s.last7) !== 0);
  const top = now[0];
  if (Number(top.points) > 0) {
    const from = thenRank.get(top.team_id) ?? 1;
    const took = played && from > 1;
    out.push({ key: 'lead', icon: '👑', label: took ? 'New leader' : 'Leads the league', team_id: top.team_id, ...seat(top.team_id), link: '/standings',
      text: `${took ? `Took first place from ${ordinal(from)}` : 'Top of the standings'}, on ${pts(Number(top.points))}.` });
    if (played) {
      const up = now.map((s) => ({ s, by: (thenRank.get(s.team_id) ?? s.rank) - s.rank })).filter((x) => x.by >= 1 && !(took && x.s.team_id === top.team_id))
        .sort((a, b) => b.by - a.by || a.s.rank - b.s.rank)[0];
      if (up) out.push({ key: 'climb', icon: '📈', label: 'Climber of the week', team_id: up.s.team_id, ...seat(up.s.team_id), link: '/standings',
        text: `Up ${up.by} place${up.by === 1 ? '' : 's'} to ${ordinal(up.s.rank)}.` });
      // alone at the top of the week, or it's nobody's
      const [hot, next] = [...now].sort((a, b) => Number(b.last7) - Number(a.last7));
      if (Number(hot.last7) > 0 && Number(hot.last7) > Number(next.last7)) out.push({ key: 'team', icon: '🔥', label: 'Team of the week', team_id: hot.team_id, ...seat(hot.team_id), link: `/team/${hot.team_id}`,
        text: `${pts(Number(hot.last7))} in the last seven days, the most in the league.` });
    }
  }
  const night = [...w.days].sort((a, b) => b.points - a.points)[0];
  if (night && night.points > 0) out.push({ key: 'night', icon: '🌙', label: 'Night of the week', team_id: night.team_id, ...seat(night.team_id), link: '/performance',
    text: `${pts(night.points)} on ${weekday(night.date)}, the best night anyone had.` });
  const star = [...w.players].filter((p) => p.started > 0).sort((a, b) => b.points - a.points)[0];
  const starName = star ? playerName(star.player_id) : null;
  if (star && starName && star.points > 0) out.push({ key: 'player', icon: '⭐', label: 'Player of the week', team_id: star.team_id, ...seat(star.team_id), link: '/performance',
    text: `${starName}: ${pts(star.points)} in ${star.started} start${star.started === 1 ? '' : 's'}.` });
  const bench = new Map<number, number>();
  for (const d of w.days) bench.set(d.team_id, (bench.get(d.team_id) ?? 0) + d.bench);
  const sat = [...bench].sort((a, b) => b[1] - a[1])[0];
  if (sat && sat[1] >= 10) out.push({ key: 'bench', icon: '🫣', label: 'Left on the bench', team_id: sat[0], ...seat(sat[0]), link: `/team/${sat[0]}`,
    text: `${pts(sat[1])} sat on the bench this week, the most in the league.` });
  if (w.chirp && !(w.chirp.team_id != null && blocked.has(w.chirp.team_id))) {
    const t = w.chirp.team_id == null ? undefined : teams.find((x) => x.id === w.chirp!.team_id);
    out.push({ key: 'chirp', icon: '💬', label: 'Chirp of the week', team_id: w.chirp.team_id, name: t?.gm_name || t?.name || 'Former member', color: t?.color ?? fallback, link: `/chat?m=${w.chirp.id}`,
      text: `“${quote(w.chirp.body.replace(/\s+/g, ' ').trim(), 110)}” Got ${w.chirp.reactions} reactions.` });
  }
  return out.length >= 2 ? out : [];
}

// ── a head-to-head league's week (docs/DEVELOPMENT.md §9.101) ──────────────────────────────────────────────────────
// Its week is its matchups, so the story is the last week that finished: who leads the table, the biggest win, the
// closest one, the week's top score, the loss that would have won elsewhere, the player of the week and the chirp.
// Read from what the league already works out (h2h_scores, h2h_standings, the Performance page's players), no SQL.
type H2HGame = { week: number; starts: string; ends: string; home_team: number; away_team: number | null; home_pts: number; away_pts: number | null; status: string };
type H2HTable = { team_id: number; w: number; l: number; t: number; pf: number; rank: number; seed?: number };
export interface H2HWeek {
  week: number; from: string; to: string;
  games: { a: number; b: number; a_pts: number; b_pts: number }[];
  table: Pick<H2HTable, 'team_id' | 'w' | 'l' | 't' | 'pf'>[];   // best first
  players: LeagueWeek['players'];
  chirp: LeagueWeek['chirp'];
}

export function useH2HWeek(on: boolean, leagueDay: string | null | undefined) {
  const [week, setWeek] = useKept<H2HWeek | null>('league.h2hweek', null);
  useEffect(() => {
    if (!on || !leagueDay) return;
    let live = true;
    Promise.all([rpc<H2HGame[]>('h2h_scores'), rpc<H2HTable[]>('h2h_standings')]).then(async ([all, table]) => {
      const done = (all ?? []).filter((m) => m.status === 'final' && m.away_team != null);
      const last = done.reduce((n, m) => Math.max(n, m.week), 0);
      const games = done.filter((m) => m.week === last);
      // nothing finished yet, or the last week is long over (the playoffs are on): no week to tell
      if (!games.length || games[0].ends < addDays(leagueDay, -8)) { if (live) setWeek(null); return; }
      const [players, chirp] = await Promise.all([
        rpc<PP[]>('performance_players', { p_from: games[0].starts, p_to: games[0].ends }).catch(() => [] as PP[]),
        chirpOf(new Date(Date.now() - 7 * 864e5).toISOString()).catch(() => null),
      ]);
      if (!live) return;
      setWeek({ week: last, from: games[0].starts, to: games[0].ends,
        games: games.map((m) => ({ a: m.home_team, b: m.away_team!, a_pts: Number(m.home_pts), b_pts: Number(m.away_pts ?? 0) })),
        table: [...(table ?? [])].sort((x, y) => (x.seed ?? x.rank) - (y.seed ?? y.rank)).map((r) => ({ team_id: r.team_id, w: r.w, l: r.l, t: r.t, pf: Number(r.pf) })),
        players: (players ?? []).map((p) => ({ team_id: p.team_id, player_id: p.player_id, started: Number(p.started), points: Number(p.points) })),
        chirp });
    }, () => undefined);
    return () => { live = false; };
  }, [on, leagueDay, setWeek]);
  return on ? week : null;
}

export function h2hWeekStory(w: H2HWeek | null | undefined, teams: Seat[], playerName: (id: number) => string | null,
  fallback: string, blocked: ReadonlySet<number> = new Set()): WeekLine[] {
  if (!w || !w.games.length) return [];
  const seat = (id: number | null) => { const t = id == null ? undefined : teams.find((x) => x.id === id); return { name: t?.name || t?.gm_name || 'Former member', color: t?.color ?? fallback }; };
  const pts = (x: number) => `${fmtPts(x)} pts`;
  const out: WeekLine[] = [];
  const top = w.table[0];
  if (top && top.w + top.l + top.t > 0) out.push({ key: 'lead', icon: '👑', label: 'Leads the league', team_id: top.team_id, ...seat(top.team_id), link: '/standings',
    text: `Top of the table at ${top.w}-${top.l}-${top.t}, with ${pts(top.pf)} scored.` });
  // each matchup from the winner's side; a tie has no winner
  const sides = w.games.map((g) => (g.a_pts >= g.b_pts ? { win: g.a, lose: g.b, hi: g.a_pts, lo: g.b_pts } : { win: g.b, lose: g.a, hi: g.b_pts, lo: g.a_pts }));
  const decided = sides.filter((x) => x.hi > x.lo).sort((x, y) => (y.hi - y.lo) - (x.hi - x.lo));
  const big = decided[0];
  if (big) out.push({ key: 'win', icon: '💪', label: 'Win of the week', team_id: big.win, ...seat(big.win), link: '/standings',
    text: `Beat ${seat(big.lose).name} ${fmtPts(big.hi)} to ${fmtPts(big.lo)}${decided.length > 1 ? `, the biggest win of week ${w.week}` : ` in week ${w.week}`}.` });
  const tight = decided.length > 1 ? decided[decided.length - 1] : null;
  if (tight) out.push({ key: 'close', icon: '😅', label: 'Closest matchup', team_id: tight.win, ...seat(tight.win), link: '/standings',
    text: `Edged ${seat(tight.lose).name} by ${pts(tight.hi - tight.lo)}, ${fmtPts(tight.hi)} to ${fmtPts(tight.lo)}.` });
  // the week's top score, when it is one team's alone and isn't the win already told
  const scores = sides.flatMap((x) => [{ id: x.win, v: x.hi }, { id: x.lose, v: x.lo }]).sort((x, y) => y.v - x.v);
  if (scores.length > 1 && scores[0].v > scores[1].v && scores[0].id !== big?.win) out.push({ key: 'team', icon: '🔥', label: 'Team of the week', team_id: scores[0].id, ...seat(scores[0].id), link: `/team/${scores[0].id}`,
    text: `${pts(scores[0].v)} in week ${w.week}, the most in the league.` });
  // a loss that would have beaten somebody else's winner
  const unlucky = [...decided].sort((x, y) => y.lo - x.lo)[0];
  const beaten = unlucky ? decided.filter((x) => x.hi < unlucky.lo).length : 0;
  if (unlucky && beaten > 0) out.push({ key: 'luck', icon: '🥲', label: 'Tough luck', team_id: unlucky.lose, ...seat(unlucky.lose), link: `/team/${unlucky.lose}`,
    text: `Lost with ${pts(unlucky.lo)}, more than ${beaten === 1 ? 'one of the week’s winners' : `${beaten} of the week’s winners`} scored.` });
  const star = [...w.players].filter((p) => p.started > 0).sort((a, b) => b.points - a.points)[0];
  const starName = star ? playerName(star.player_id) : null;
  if (star && starName && star.points > 0) out.push({ key: 'player', icon: '⭐', label: 'Player of the week', team_id: star.team_id, ...seat(star.team_id), link: '/performance',
    text: `${starName}: ${pts(star.points)} in ${star.started} start${star.started === 1 ? '' : 's'}.` });
  if (w.chirp && !(w.chirp.team_id != null && blocked.has(w.chirp.team_id))) {
    const t = w.chirp.team_id == null ? undefined : teams.find((x) => x.id === w.chirp!.team_id);
    out.push({ key: 'chirp', icon: '💬', label: 'Chirp of the week', team_id: w.chirp.team_id, name: t?.gm_name || t?.name || 'Former member', color: t?.color ?? fallback, link: `/chat?m=${w.chirp.id}`,
      text: `“${quote(w.chirp.body.replace(/\s+/g, ' ').trim(), 110)}” Got ${w.chirp.reactions} reactions.` });
  }
  return out.length >= 2 ? out : [];
}

// the picture holds five lines: these, in this order of worth, drawn in the order they're told
const CARD_ORDER = ['lead', 'climb', 'win', 'team', 'player', 'chirp', 'luck', 'close', 'night', 'bench', 'best', 'miss', 'busy'];
export function forCard(story: WeekLine[]): WeekLine[] {
  if (story.length <= 5) return story;
  const keep = new Set([...story].sort((a, b) => CARD_ORDER.indexOf(a.key) - CARD_ORDER.indexOf(b.key)).slice(0, 5).map((l) => l.key));
  return story.filter((l) => keep.has(l.key));
}
