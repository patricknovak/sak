// The game night on an iPhone's Lock Screen, kept moving while the app is closed (docs/DEVELOPMENT.md §9.74). The
// app starts the card and leaves its token (migration 399, live_activities); nhl-sync's scores run calls `lockNights`
// after the box scores are in, and every card whose night moved gets its new numbers through Apple. The numbers are
// the app's own rule (nightState.ts), so a card never says one thing open and another closed. The keys of the state
// sent are the Swift ContentState's fields (ios/App/Shared/NightActivity.swift).
//
// It also starts a card on a phone whose app is closed (§9.174, migration 417): `live_starts` has the phones a card may
// come up on, and the first of the member's own to be on brings it up. A card started this way listens to its seat's
// channel (a `live_activities` row with `via` 'channel', made once and kept), and its new numbers are broadcast there.
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { apnsChannel, apnsReady, sendApnsActivity, sendApnsBroadcast, sendApnsStart } from './nativePush.ts';
import { nightState, type NightState } from './nightState.ts';
import { hourIn, loudChange, sameNight, startSaid, startsNow } from './liveActivityRules.ts';
import { poolNightState, type PoolGame, type PoolRow } from './poolNightState.ts';

const LIVE = new Set(['LIVE', 'CRIT']);
const FINAL = new Set(['OFF', 'FINAL']);
const states = { live: (s: string) => LIVE.has(s), final: (s: string) => FINAL.has(s) };

interface Card { team_id: number; league_id: number; token: string; via: 'token' | 'channel'; day: string; last: NightState | null }
type CardWords = { league: string; liveWord: string; leftWord: string } & Record<string, string>;
interface Phone { token: string; kind: 'fantasy' | 'predict'; team_id: number; league_id: number; card: CardWords; tz: string | null; day: string | null }
type Own = { id: string; format: string | null }[];

// `only: 'predict'` is the pools' feeds (soccer-sync, mlb-sync), which have no fantasy night to work out; nhl-sync
// moves both kinds, since a pool's games can be the NHL's own.
export async function lockNights(db: SupabaseClient, dbFor: (league: number) => SupabaseClient, days: string[], only?: 'predict') {
  const none = { cards: 0, sent: 0, started: 0 };
  if (!apnsReady()) return none;
  const at = new Date();
  const [open, phones] = await Promise.all([
    db.from('live_activities').select('team_id,league_id,token,via,day,last').is('ended_at', null).in('day', days),
    waiting(db, dbFor, days, only, at),
  ]);
  if (open.error) return none;
  const cards = (open.data ?? []) as Card[];
  if (!cards.length && !phones.length) return none;
  let sent = 0, started = 0;
  const nights = new Map<string, { cards: Card[]; phones: Phone[] }>();
  const night = (league: number, day: string) => {
    const key = `${league}|${day}`;
    if (!nights.has(key)) nights.set(key, { cards: [], phones: [] });
    return nights.get(key)!;
  };
  for (const c of cards) night(c.league_id, c.day).cards.push(c);
  for (const p of phones) night(p.phone.league_id, p.day).phones.push(p.phone);
  // a prediction pool's card is its own rule (poolNightState.ts): its table and today's games on its events
  const kinds = await db.from('leagues').select('id,kind').in('id', [...new Set([...nights.keys()].map((k) => Number(k.split('|')[0])))]);
  if (kinds.error) return { ...none, cards: cards.length };
  const pool = new Set((kinds.data ?? []).filter((l) => l.kind === 'predict').map((l) => l.id as number));
  // new numbers through Apple, and the row keeps what was sent; the token goes with the row, so a card started again
  // since this run read it is left alone
  const push = async (c: Card, now: NightState) => {
    if (sameNight(c.last, now)) return;
    const o = { end: now.final, loud: loudChange(c.last, now), staleIn: now.final ? 3600 : 15 * 60 };
    const r = c.via === 'channel' ? await sendApnsBroadcast(c.token, now, o) : await sendApnsActivity(c.token, now, o);
    if (r === 'failed' || r === 'off') return;
    // Apple doesn't know the channel any more: the next card to start makes another
    if (r === 'gone' && c.via === 'channel') { await db.from('live_activities').delete().eq('team_id', c.team_id).eq('token', c.token); return; }
    if (r === 'sent') sent++;
    const when = new Date().toISOString();
    await db.from('live_activities').update({ last: now, sent_at: when, ...(now.final || r === 'gone' ? { ended_at: when } : {}) })
      .eq('team_id', c.team_id).eq('token', c.token);
  };
  // a phone's card comes up: claimed first, so two runs side by side never start two, and handed back if Apple didn't take it
  const start = async (p: Phone, day: string, now: NightState) => {
    if (!startsNow(now, day, p.day, hourIn(p.tz, at))) return;
    const channel = await channelOf(db, p);
    if (!channel) return;
    const row = () => db.from('live_starts');
    const mine = await row().update({ day }).eq('token', p.token).eq('kind', p.kind).eq('team_id', p.team_id).or(`day.is.null,day.lt.${day}`).select('token');
    if (mine.error || !mine.data?.length) return;
    // the channel's row is on the night before the push goes out, so the next run already knows whom to tell
    const last = { day, last: now, ended_at: null, sent_at: new Date().toISOString() };
    const lit = await db.from('live_activities').update(last).eq('team_id', p.team_id).eq('token', channel).or(`day.lt.${day},ended_at.not.is.null`);
    const r = lit.error ? 'failed' : await sendApnsStart(p.token, channel, { ...p.card, kind: p.kind, day }, now, startSaid(p.card, now));
    if (r === 'sent') started++;
    else if (r === 'gone') await row().delete().eq('token', p.token);
    else await row().update({ day: p.day }).eq('token', p.token).eq('kind', p.kind).eq('team_id', p.team_id);
  };
  for (const [key, list] of nights) {
    const [league, day] = [Number(key.split('|')[0]), key.split('|')[1]];
    if (only && !pool.has(league)) continue;
    try {
      const mine = [...new Set([...list.cards, ...list.phones].map((c) => c.team_id))];
      const state = pool.has(league) ? await poolNight(db, dbFor(league), league, day) : await fantasyNight(db, dbFor(league), league, day, mine);
      for (const c of list.cards) { const now = state(c.team_id); if (now) await push(c, now); }
      for (const p of list.phones) { const now = state(p.team_id); if (now) await start(p, day, now); }
    } catch (e) {
      // one league's trouble never stops another's cards, or the scores
      console.error('lock night', key, (e as Error).message);
    }
  }
  return { cards: cards.length, sent, started };
}

// The phones a card could come up on this minute, each with the night it would be for. Nothing is read for a league
// until a game of its own is on, and a phone nobody has opened the app on for a month is left in peace.
async function waiting(db: SupabaseClient, dbFor: (league: number) => SupabaseClient, days: string[], only: 'predict' | undefined, at: Date): Promise<{ phone: Phone; day: string }[]> {
  let q = db.from('live_starts').select('token,kind,team_id,league_id,card,tz,day').gte('seen_at', new Date(at.getTime() - 30 * 86_400_000).toISOString());
  if (only) q = q.eq('kind', only);
  const w = await q.limit(1000);
  const latest = days.slice().sort().at(-1)!;
  const phones = ((w.data ?? []) as Phone[]).filter((p) => (!p.day || p.day < latest) && hourIn(p.tz, at) >= 8);
  if (w.error || !phones.length) return [];
  const [n, f, l] = await Promise.all([
    db.from('games').select('date').in('date', days).in('state', [...LIVE]),
    phones.some((p) => p.kind === 'predict') ? db.from('fixtures').select('competition,date').in('date', days).eq('state', 'live') : { data: [], error: null },
    db.from('leagues').select('id').in('id', [...new Set(phones.map((p) => p.league_id))]).neq('status', 'archived'),
  ]);
  if (n.error || f.error || l.error) return [];
  const nhl = new Set((n.data ?? []).map((g) => g.date as string));
  const fx = (f.data ?? []) as { competition: string; date: string }[];
  const active = new Set((l.data ?? []).map((x) => x.id as number));
  const out: { phone: Phone; day: string }[] = [];
  for (const phone of phones) {
    if (!active.has(phone.league_id) || (!nhl.size && !fx.length)) continue;
    const own = phone.kind === 'predict' ? await eventsOf(dbFor(phone.league_id), phone.league_id).catch(() => [] as Own) : [];
    const on = days.filter((d) => (!phone.day || phone.day < d) && (phone.kind === 'fantasy' ? nhl.has(d)
      : (nhl.has(d) && own.some((c) => c.format === 'players')) || fx.some((x) => x.date === d && own.some((c) => c.id === x.competition))));
    // a late game of last night's and an early one of today's: the newer day's card
    if (on.length) out.push({ phone, day: on.sort().at(-1)! });
  }
  return out;
}

// The seat's channel, made the first time one of its phones needs it
async function channelOf(db: SupabaseClient, p: Phone): Promise<string | null> {
  const have = () => db.from('live_activities').select('token').eq('team_id', p.team_id).eq('via', 'channel').maybeSingle();
  const h = await have();
  if (h.error) return null;
  if (h.data) return h.data.token as string;
  const made = await apnsChannel();
  if (typeof made === 'string') return null;
  const at = new Date().toISOString();
  // a day long gone and an end: the row stands for the channel until a card is on it
  const { error } = await db.from('live_activities').insert({ team_id: p.team_id, league_id: p.league_id, token: made.id, via: 'channel', day: '2000-01-01', ended_at: at });
  // another run made the seat's channel in the same moment: that one is the seat's
  return error ? ((await have()).data?.token as string | undefined) ?? null : made.id;
}

// the league's own points for the night (league_games scores with that league's profile through x-league)
async function fantasyNight(db: SupabaseClient, ldb: SupabaseClient, league: number, day: string, members: number[]) {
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
  const mine = new Set(members);
  const ids = [...new Set(night.snaps.filter((x) => mine.has(x.team_id)).map((x) => x.player_id))];
  const pl = ids.length ? await db.from('players').select('id,name').in('id', ids) : { data: [] as { id: number; name: string }[] };
  const pname = new Map((pl.data ?? []).map((x) => [x.id, x.name]));
  const names = { team: (id: number) => tname.get(id) ?? '', player: (id: number) => pname.get(id) ?? 'Your player', did: () => '' };
  return (team: number) => nightState(night, team, teams.map((x) => x.id), names, states);
}

async function poolNight(db: SupabaseClient, ldb: SupabaseClient, league: number, day: string) {
  const { games, rows, name } = await poolDay(db, ldb, league, day);
  return (team: number) => poolNightState(games, rows, team, name);
}

// the events a pool plays, asked for once in ten minutes: a host adds one now and then, and this is read every minute
const events = new Map<number, { at: number; own: Own }>();
async function eventsOf(ldb: SupabaseClient, league: number): Promise<Own> {
  const kept = events.get(league);
  if (kept && Date.now() - kept.at < 10 * 60_000) return kept.own;
  const { data, error } = await ldb.rpc('pool_competitions');
  if (error) throw new Error(error.message);
  const own = (data ?? []) as Own;
  events.set(league, { at: Date.now(), own });
  return own;
}

// A pool's day as its room reads it (worker/pool.ts): the main game's table, and today's games on the pool's own
// events, a box pool's being the NHL's. Read with the service key for that league.
const NHL_LIVE = new Set(['LIVE', 'CRIT']), NHL_DONE = new Set(['OFF', 'FINAL']);
async function poolDay(db: SupabaseClient, ldb: SupabaseClient, league: number, day: string) {
  const [b, own, t] = await Promise.all([ldb.rpc('pool_scoreboard'), eventsOf(ldb, league), db.from('teams').select('id,name').eq('league_id', league)]);
  if (b.error || t.error) throw new Error((b.error ?? t.error)!.message);
  const main = (b.data as { games?: { rows: PoolRow[] }[] } | null)?.games?.[0];
  const rows: PoolRow[] = (main?.rows ?? []).map((r) => ({ team_id: r.team_id, rank: Number(r.rank), score: Number(r.score) }));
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
