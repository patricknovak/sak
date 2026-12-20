// The game night on an iPhone's Lock Screen, kept moving while the app is closed (docs/DEVELOPMENT.md §9.74). The
// app starts the card and leaves its token (migration 399, live_activities); nhl-sync's scores run calls `lockNights`
// after the box scores are in, and every card whose night moved gets its new numbers through Apple. The numbers are
// the app's own rule (nightState.ts), so a card never says one thing open and another closed. The keys of the state
// sent are the Swift ContentState's fields (ios/App/Shared/NightActivity.swift).
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { apnsReady, sendApnsActivity } from './nativePush.ts';
import { nightState, type NightState } from './nightState.ts';
import { loudChange, sameNight } from './liveActivityRules.ts';
import { poolNightState, type PoolGame, type PoolRow } from './poolNightState.ts';

const LIVE = new Set(['LIVE', 'CRIT']);
const FINAL = new Set(['OFF', 'FINAL']);
const states = { live: (s: string) => LIVE.has(s), final: (s: string) => FINAL.has(s) };

interface Card { team_id: number; league_id: number; token: string; day: string; last: NightState | null }

// `only: 'predict'` is the pools' feeds (soccer-sync, mlb-sync), which have no fantasy night to work out; nhl-sync
// moves both kinds, since a pool's games can be the NHL's own.
export async function lockNights(db: SupabaseClient, dbFor: (league: number) => SupabaseClient, days: string[], only?: 'predict') {
  if (!apnsReady()) return { cards: 0, sent: 0 };
  // until migration 399 is applied there is no table: nothing to do, and the scores run carries on
  const open = await db.from('live_activities').select('team_id,league_id,token,day,last').is('ended_at', null).in('day', days);
  const cards = (open.data ?? []) as Card[];
  if (open.error || !cards.length) return { cards: 0, sent: 0 };
  let sent = 0;
  const nights = new Map<string, Card[]>();
  for (const c of cards) nights.set(`${c.league_id}|${c.day}`, [...(nights.get(`${c.league_id}|${c.day}`) ?? []), c]);
  // a prediction pool's card is its own rule (poolNightState.ts): its table and today's games on its events
  const kinds = await db.from('leagues').select('id,kind').in('id', [...new Set(cards.map((c) => c.league_id))]);
  if (kinds.error) return { cards: cards.length, sent: 0 };
  const pool = new Set((kinds.data ?? []).filter((l) => l.kind === 'predict').map((l) => l.id as number));
  // new numbers through Apple, and the row keeps what was sent; the token goes with the row, so a card started again
  // since this run read it is left alone
  const push = async (c: Card, now: NightState) => {
    if (sameNight(c.last, now)) return;
    const r = await sendApnsActivity(c.token, now, { end: now.final, loud: loudChange(c.last, now), staleIn: now.final ? 3600 : 15 * 60 });
    if (r === 'failed' || r === 'off') return;
    if (r === 'sent') sent++;
    const at = new Date().toISOString();
    await db.from('live_activities').update({ last: now, sent_at: at, ...(now.final || r === 'gone' ? { ended_at: at } : {}) })
      .eq('team_id', c.team_id).eq('token', c.token);
  };
  for (const [key, list] of nights) {
    const [league, day] = [Number(key.split('|')[0]), key.split('|')[1]];
    if (pool.has(league)) {
      try {
        const { games, rows, name } = await poolDay(db, dbFor(league), league, day);
        for (const c of list) { const now = poolNightState(games, rows, c.team_id, name); if (now) await push(c, now); }
      } catch (e) { console.error('lock pool', key, (e as Error).message); }
      continue;
    }
    if (only) continue;
    try {
      // the league's own points for the night (league_games scores with that league's profile through x-league)
      const ldb = dbFor(league);
      const [g, s, p, t] = await Promise.all([
        db.from('games').select('id,state').eq('date', day),
        db.from('lineup_snapshots').select('team_id,player_id,slot,game_id').eq('league_id', league).eq('date', day),
        ldb.from('league_games').select('player_id,game_id,fpts').eq('date', day),
        db.from('teams').select('id,name,role').eq('league_id', league),
      ]);
      if (g.error || s.error || p.error || t.error) throw new Error((g.error ?? s.error ?? p.error ?? t.error)!.message);
      const night = { games: g.data ?? [], snaps: s.data ?? [], pgs: (p.data ?? []).map((x) => ({ ...x, fpts: Number(x.fpts) })) };
      const teams = (t.data ?? []).filter((x) => x.role !== 'spectator');
      const tname = new Map(teams.map((x) => [x.id, x.name as string]));
      // names only for the players a card could name: the members' own starters
      const mine = new Set(list.map((c) => c.team_id));
      const ids = [...new Set(night.snaps.filter((x) => mine.has(x.team_id)).map((x) => x.player_id))];
      const pl = ids.length ? await db.from('players').select('id,name').in('id', ids) : { data: [] as { id: number; name: string }[] };
      const pname = new Map((pl.data ?? []).map((x) => [x.id, x.name]));
      const names = { team: (id: number) => tname.get(id) ?? '', player: (id: number) => pname.get(id) ?? 'Your player', did: () => '' };
      for (const c of list) {
        const now = nightState(night, c.team_id, teams.map((x) => x.id), names, states);
        if (now) await push(c, now);
      }
    } catch (e) {
      // one league's trouble never stops another's cards, or the scores
      console.error('lock night', key, (e as Error).message);
    }
  }
  return { cards: cards.length, sent };
}

// A pool's day as its room reads it (worker/pool.ts): the main game's table, and today's games on the pool's own
// events, a box pool's being the NHL's. Read with the service key for that league.
const NHL_LIVE = new Set(['LIVE', 'CRIT']), NHL_DONE = new Set(['OFF', 'FINAL']);
async function poolDay(db: SupabaseClient, ldb: SupabaseClient, league: number, day: string) {
  const [b, c, t] = await Promise.all([ldb.rpc('pool_scoreboard'), ldb.rpc('pool_competitions'), db.from('teams').select('id,name').eq('league_id', league)]);
  if (b.error || c.error || t.error) throw new Error((b.error ?? c.error ?? t.error)!.message);
  const main = (b.data as { games?: { rows: PoolRow[] }[] } | null)?.games?.[0];
  const rows: PoolRow[] = (main?.rows ?? []).map((r) => ({ team_id: r.team_id, rank: Number(r.rank), score: Number(r.score) }));
  const own = (c.data ?? []) as { id: string; format: string | null }[];
  const comps = own.filter((x) => x.format !== 'players').map((x) => x.id);
  let games: PoolGame[] = [];
  if (comps.length) {
    const f = await db.from('fixtures').select('id,kickoff,home_club,away_club,state,home_score,away_score').in('competition', comps).eq('date', day);
    if (f.error) throw new Error(f.error.message);
    const ids = [...new Set((f.data ?? []).flatMap((x) => [x.home_club, x.away_club]).filter((x) => x != null))];
    const k = ids.length ? await db.from('clubs').select('id,short,name').in('id', ids) : { data: [] as { id: number; short: string | null; name: string }[] };
    const club = new Map((k.data ?? []).map((x) => [x.id, x.short || x.name]));
    games = (f.data ?? []).map((x) => ({ id: x.id, kickoff: x.kickoff, state: x.state, home: club.get(x.home_club) ?? 'Home', away: club.get(x.away_club) ?? 'Away', home_score: x.home_score, away_score: x.away_score }));
  }
  if (own.some((x) => x.format === 'players')) {
    const n = await db.from('games').select('id,start_utc,home,away,state,home_score,away_score').eq('date', day);
    if (n.error) throw new Error(n.error.message);
    games = [...games, ...(n.data ?? []).map((g) => ({ id: g.id, kickoff: g.start_utc, home: g.home, away: g.away, home_score: g.home_score, away_score: g.away_score,
      state: NHL_LIVE.has(g.state) ? 'live' : NHL_DONE.has(g.state) ? 'final' : g.state === 'PPD' ? 'postponed' : g.state === 'CNCL' ? 'cancelled' : 'scheduled' }))];
  }
  const names = new Map((t.data ?? []).map((x) => [x.id as number, x.name as string]));
  return { games, rows, name: (id: number) => names.get(id) ?? '' };
}

// the calendar day in Eastern time, today and yesterday: the days a pool's card can be for (the app starts it for
// the pool room's day, src/lib/format.ts etToday)
export function etDays(now = new Date()): string[] {
  const d = (x: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(x);
  return [d(now), d(new Date(now.getTime() - 86_400_000))];
}
