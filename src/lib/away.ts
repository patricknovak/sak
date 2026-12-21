// "While you were away" (docs/DEVELOPMENT.md §9.103): when this member was last here in this league on this device,
// kept on the device only, and the few reads the card is told from. The lines themselves are awayCalc.ts.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSince } from './chatSince';
import { addDays } from './perf';
import type { Day } from './perf';
import { useLeague } from './store';
import { rpc, supabase } from './supabase';
import { AWAY_HOURS, awayStory } from './awayCalc';

const seenKey = (user: string, league: number) => `sp-seen:${user}:${league}`;
const heldKey = (user: string, league: number) => `sp-away:${user}:${league}`;
const HOLD = 12 * 3.6e6;   // a card not closed stays for the visit, and no longer than half a day
// once per page load and league: the moment they were last here when that was long enough ago to tell, else null
const checked = new Map<string, string | null>();
const subs = new Set<() => void>();

export function awayCheck(user: string, league: number, now = Date.now()): string | null {
  const k = seenKey(user, league);
  if (checked.has(k)) return checked.get(k) ?? null;
  let since: string | null = null;
  try {
    const held = JSON.parse(sessionStorage.getItem(heldKey(user, league)) ?? 'null') as { since: string | null; at: number } | null;
    const last = localStorage.getItem(k);
    if (held && now - held.at < HOLD) since = held.since;
    else if (last && now - new Date(last).getTime() >= AWAY_HOURS * 3.6e6) {
      since = last;
      sessionStorage.setItem(heldKey(user, league), JSON.stringify({ since, at: now }));
    }
    localStorage.setItem(k, new Date(now).toISOString());
  } catch { /* storage switched off: no card, nothing kept */ }
  checked.set(k, since);
  return since;
}
// the card closed: gone for this visit
export function awayClose(user: string, league: number) {
  checked.set(seenKey(user, league), null);
  try { sessionStorage.setItem(heldKey(user, league), JSON.stringify({ since: null, at: Date.now() })); } catch { /* nothing to keep */ }
  subs.forEach((f) => f());
}

// The layout keeps the stamp while the app is in use: written as the app leaves the front, and looked at again as it
// comes back, so a tab or an app left open for days still tells its member what they missed.
export function useSeenStamp() {
  const { session, league, me } = useLeague();
  const user = session?.user.id, lid = league?.league_id, seat = me?.id;
  useEffect(() => {
    if (!user || lid == null || seat == null) return;
    awayCheck(user, lid);
    const onShow = () => {
      try {
        if (document.visibilityState === 'hidden') { localStorage.setItem(seenKey(user, lid), new Date().toISOString()); return; }
        const last = localStorage.getItem(seenKey(user, lid));
        if (last && Date.now() - new Date(last).getTime() >= AWAY_HOURS * 3.6e6) {
          checked.delete(seenKey(user, lid));
          sessionStorage.removeItem(heldKey(user, lid));
          awayCheck(user, lid);
          subs.forEach((f) => f());
        }
      } catch { /* storage switched off */ }
    };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [user, lid, seat]);
}

const etDate = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
type Read = { since: string; days: { team_id: number; date: string; points: number }[]; moves: { type: string; team_id: number | null; note: string | null }[] };

// The card's story for a fantasy league's GM, or null: not away, closed, or too little to tell.
export function useAway(on: boolean) {
  const { session, league, me, standings, playoffs, rosters, players, team, leagueDay } = useLeague();
  const user = session?.user.id, lid = league?.league_id, seat = me?.id;
  const [n, setN] = useState(0);
  useEffect(() => { const f = () => setN((x) => x + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const since = useMemo(() => (on && user && lid != null && seat != null ? awayCheck(user, lid) : null), [on, user, lid, seat, n]);
  const chat = useSince(lid);
  const [read, setRead] = useState<Read | null>(null);
  const inPlayoffs = playoffs.some((t) => Number(t.points) !== 0);
  const points = !league?.categories?.length;   // a categories league has no night's points to add up
  useEffect(() => {
    if (!since || !leagueDay) return;
    let live = true;
    // the nights from the day they left to last night (tonight isn't over), a month back at most
    const to = addDays(leagueDay, -1);
    const from = [etDate(since), addDays(leagueDay, -30)].sort()[1];
    Promise.all([
      from <= to && points ? rpc<Day[]>('performance_days', { p_from: from, p_to: to }).catch(() => [] as Day[]) : Promise.resolve([] as Day[]),
      supabase.from('transactions').select('type,team_id,note').gt('created_at', since).in('type', ['add', 'drop', 'trade', 'commish']).limit(300)
        .then(({ data }) => (data ?? []) as Read['moves'], () => [] as Read['moves']),
    ]).then(([days, moves]) => {
      if (!live) return;
      const type = inPlayoffs ? 3 : 2;
      setRead({ since, moves, days: (days ?? []).filter((d) => d.game_type === type).map((d) => ({ team_id: d.team_id, date: d.date, points: Number(d.points) })) });
    });
    return () => { live = false; };
  }, [since, leagueDay, inPlayoffs, points]);
  const story = useMemo(() => {
    if (!since || !read || read.since !== since || seat == null) return null;
    const left = etDate(since);
    // one table to move on: a league played for the season's points, before its playoffs
    const table = league?.format !== 'h2h' && !league?.categories?.length && !inPlayoffs && league?.phase === 'season' ? standings : [];
    const hurt = rosters.filter((r) => r.team_id === seat).map((r) => players.get(r.player_id))
      .filter((p) => !!p && !!p.injury_status && !!p.injury_date && p.injury_date.slice(0, 10) >= left)
      .map((p) => ({ name: p!.name, part: p!.injury_part }));
    return awayStory({ since, now: Date.now(), me: seat, days: read.days, moves: read.moves, hurt, unread: chat?.missed ?? 0,
      standings: table.map((s) => ({ team_id: s.team_id, points: Number(s.points), rank: s.rank })), teamName: (id) => team(id)?.name ?? 'the leader' });
  }, [since, read, seat, league, inPlayoffs, standings, rosters, players, chat?.missed, team]);
  const close = useCallback(() => { if (user && lid != null) awayClose(user, lid); }, [user, lid]);
  return { story, close };
}
