// A prediction pool's live room for the day (worker/pool.ts, docs/DEVELOPMENT.md §8.3 E4). While a member has the
// pool's home open, the app joins the pool's room at the edge: the room reads the pool's table and today's games on its
// events once for everyone and pushes what moves (a game starting, a score, a final, a member climbing the table), and
// who's watching. Only on the product's own addresses, where the Worker runs; elsewhere the page keeps its own reads.
import { liveOrigin, siteHostname } from './platform';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLeague } from './store';
import { supabase } from './supabase';
import { etToday } from './format';
import { titled } from './plainWords';
import { useKept } from './keepState';

export type PoolFixture = { id: number; competition: string; kickoff: string; home_club: number | null; away_club: number | null; home_abbr?: string; away_abbr?: string; state: string; minute: string | null; home_score: number | null; away_score: number | null };
export type PoolClub = { id: number; short: string | null; name: string; color: string | null; logo?: string | null };
export type PoolTable = { key: string; title: string; kind: string; rows: { team_id: number; rank: number; score: number }[] } | null;
export type PoolSwing = {
  id: number; at: string; kind: 'g' | 't';
  fixture?: number; score?: [number | null, number | null]; state?: string; minute?: string | null;
  team?: number; from?: number; to?: number; title?: string;
};
// the table's name is its game's, as the database wrote it: in the app's words where the room's news lands
const named = (t: unknown) => (t ? titled(t as NonNullable<PoolTable>) : null);
const news = (s: unknown) => ((s as PoolSwing[] | undefined) ?? []).map(titled);
// cheer: the side you picked just scored (your pick'em pick, your last-one-standing club), for the banner
export type Cheer = { id: number; fixture: number; side: 'H' | 'A' };
// `live`: the line is up; until it is, the day's games are the ones this phone last had. `joining`: nothing has come over it yet
export type PoolRoom = { live: boolean; joining?: boolean; watching: number[]; fixtures: PoolFixture[]; clubs: Map<number, PoolClub>; table: PoolTable; swings: PoolSwing[]; cheer?: Cheer | null; clearCheer?: () => void };
const EMPTY: PoolRoom = { live: false, watching: [], fixtures: [], clubs: new Map(), table: null, swings: [] };
// the product's own addresses, and the store app, which acts as the one app's (platform.ts): where the Worker's rooms are
const EDGE = typeof location !== 'undefined' && /(^|\.)superpools?ai\.com$/.test(siteHostname());

// onTable: the table moved (a member climbed or fell), so the page can read its own board again
export function usePoolRoom(onTable?: () => void): PoolRoom {
  const { session, me, league, kind } = useLeague();
  const [room, setRoom] = useState<PoolRoom>(EMPTY);
  // the day's games are kept as they were last seen, so the card is there from the page's first drawing and stays while
  // the line reconnects, rather than coming in under a thumb (28 December 2026, docs/DEVELOPMENT.md §9.152)
  const [kept, keep] = useKept<{ day: string; fixtures: PoolFixture[]; clubs: PoolClub[]; swings: PoolSwing[] } | null>('pool.room', null);
  const [heard, setHeard] = useState(false);
  const [cheer, setCheer] = useState<Cheer | null>(null);
  // the side of each of today's games the member is on: a pick'em pick (home or away), a last-one-standing club
  const picks = useRef<Map<number, 'H' | 'A'>>(new Map());
  const scores = useRef<Map<number, [number, number]>>(new Map());
  const cb = useRef(onTable);
  cb.current = onTable;
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState === 'visible');
  useEffect(() => {
    let t: number | undefined;
    const vis = () => { window.clearTimeout(t); if (document.visibilityState === 'visible') setVisible(true); else t = window.setTimeout(() => setVisible(false), 60_000); };
    document.addEventListener('visibilitychange', vis);
    return () => { document.removeEventListener('visibilitychange', vis); window.clearTimeout(t); };
  }, []);
  const lid = league?.league_id ?? null;
  const on = EDGE && !!session && !!me && lid != null && kind === 'predict' && visible;

  useEffect(() => {
    if (!on || lid == null) { setRoom(EMPTY); return; }
    setHeard(false);
    let alive = true, tries = 0, timer: number | undefined, ws: WebSocket | null = null;
    const say = async (s: WebSocket, t: 'hello' | 'auth') => {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token && s.readyState === WebSocket.OPEN) s.send(JSON.stringify({ t, token: data.session.access_token }));
    };
    const clubs = (list: PoolClub[] | undefined, prev: Map<number, PoolClub>) => (list?.length ? new Map(list.map((c) => [c.id, c])) : prev);
    const connect = () => {
      if (!alive) return;
      const s = new WebSocket(`${liveOrigin()}/api/live/${lid}/pool/${etToday()}`);
      ws = s;
      s.onopen = () => say(s, 'hello');
      s.onmessage = (ev) => {
        let m: { t: string } & Record<string, unknown>;
        try { m = JSON.parse(ev.data); } catch { return; }
        if (m.t === 'pool') {
          tries = 0; setHeard(true);
          keep({ day: etToday(), fixtures: m.fixtures as PoolFixture[], clubs: (m.clubs as PoolClub[]) ?? [], swings: news(m.swings) });
          for (const f of m.fixtures as PoolFixture[]) scores.current.set(f.id, [f.home_score ?? 0, f.away_score ?? 0]);
          setRoom((r) => ({ ...r, live: true, fixtures: m.fixtures as PoolFixture[], table: named(m.table), clubs: clubs(m.clubs as PoolClub[], r.clubs), swings: news(m.swings) }));
        } else if (m.t === 'tick') {
          // a score for the side you're on: say so (the room's scores, against the last ones it sent)
          for (const f of m.fixtures as PoolFixture[]) {
            const was = scores.current.get(f.id), side = picks.current.get(f.id);
            if (was && side && (side === 'H' ? (f.home_score ?? 0) > was[0] : (f.away_score ?? 0) > was[1])) setCheer({ id: Date.now(), fixture: f.id, side });
            scores.current.set(f.id, [f.home_score ?? 0, f.away_score ?? 0]);
          }
          setRoom((r) => {
            const fx = new Map(r.fixtures.map((f) => [f.id, f]));
            for (const f of m.fixtures as PoolFixture[]) fx.set(f.id, f);
            return { ...r, fixtures: (m.all as PoolFixture[] | undefined) ?? [...fx.values()], table: named(m.table) ?? r.table, clubs: clubs(m.clubs as PoolClub[], r.clubs), swings: [...r.swings, ...news(m.swings)].slice(-120) };
          });
          if (m.table) cb.current?.();
        } else if (m.t === 'who') setRoom((r) => ({ ...r, watching: m.teams as number[] }));
        else if (m.t === 'auth?') say(s, 'auth');
        else if (m.t === 'denied') { alive = false; setHeard(true); keep(null); setRoom(EMPTY); }
      };
      s.onclose = () => {
        if (ws === s) ws = null;
        setHeard(true);
        setRoom((r) => ({ ...r, live: false }));
        if (alive) timer = window.setTimeout(connect, Math.min(30_000, 1000 * 2 ** tries++));
      };
    };
    connect();
    // a line that neither answers nor closes (some networks let no live line through) isn't waited on for long
    const quiet = window.setTimeout(() => setHeard(true), 4000);
    const { data: sub } = supabase.auth.onAuthStateChange((e) => { if (e === 'TOKEN_REFRESHED' && ws) say(ws, 'auth'); });
    const ping = window.setInterval(() => { if (ws?.readyState === WebSocket.OPEN) ws.send('{"t":"ping"}'); }, 25_000);
    return () => { alive = false; sub.subscription.unsubscribe(); window.clearTimeout(timer); window.clearTimeout(quiet); window.clearInterval(ping); ws?.close(1000); };
  }, [on, lid]);

  // the member's own picks on today's games, read when the day's games are known (picks are theirs to read any time)
  const ids = room.fixtures.filter((f) => !f.home_abbr).map((f) => f.id).sort().join(',');
  useEffect(() => {
    if (!room.live || !me || !ids) return;
    let alive = true;
    supabase.from('pool_picks').select('thing,pick').eq('team_id', me.id).order('id', { ascending: false }).limit(500).then(({ data }) => {
      if (!alive) return;
      const today = new Map(room.fixtures.map((f) => [f.id, f]));
      const m = new Map<number, 'H' | 'A'>();
      for (const r of (data ?? []) as { thing: string; pick: { pick?: string; fixture?: number; club?: number } }[]) {
        if (r.thing.startsWith('f:') && (r.pick?.pick === 'H' || r.pick?.pick === 'A')) m.set(Number(r.thing.slice(2)), r.pick.pick);
        else if (r.thing.startsWith('gw:') && r.pick?.fixture && today.has(r.pick.fixture)) m.set(r.pick.fixture, today.get(r.pick.fixture)!.home_club === r.pick.club ? 'H' : 'A');
      }
      picks.current = m;
    });
    return () => { alive = false; };
  }, [room.live, ids, me?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const clearCheer = useCallback(() => setCheer(null), []);
  const had = useMemo(() => (kept?.day === etToday() ? { ...EMPTY, fixtures: kept.fixtures, clubs: new Map(kept.clubs.map((c) => [c.id, c])), swings: kept.swings } : EMPTY), [kept]);
  return { ...(room.live || room.fixtures.length ? room : had), joining: on && !heard, cheer, clearCheer };
}
