// The game night on an iPhone's Lock Screen, kept moving while the app is closed (docs/DEVELOPMENT.md §9.74). The
// app starts the card and leaves its token (migration 399, live_activities); nhl-sync's scores run calls `lockNights`
// after the box scores are in, and every card whose night moved gets its new numbers through Apple. The numbers are
// the app's own rule (nightState.ts), so a card never says one thing open and another closed. The keys of the state
// sent are the Swift ContentState's fields (ios/App/Shared/NightActivity.swift).
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { apnsReady, sendApnsActivity } from './nativePush.ts';
import { nightState, type NightState } from './nightState.ts';

const LIVE = new Set(['LIVE', 'CRIT']);
const FINAL = new Set(['OFF', 'FINAL']);
const states = { live: (s: string) => LIVE.has(s), final: (s: string) => FINAL.has(s) };

interface Card { team_id: number; league_id: number; token: string; day: string; last: NightState | null }

// what makes an update worth waking the phone for at once: the number, the place, or the night ending
export const loudChange = (was: NightState | null, now: NightState) =>
  !was || was.points !== now.points || was.rank !== now.rank || was.final !== now.final;

export async function lockNights(db: SupabaseClient, dbFor: (league: number) => SupabaseClient, days: string[]) {
  if (!apnsReady()) return { cards: 0, sent: 0 };
  // until migration 399 is applied there is no table: nothing to do, and the scores run carries on
  const open = await db.from('live_activities').select('team_id,league_id,token,day,last').is('ended_at', null).in('day', days);
  const cards = (open.data ?? []) as Card[];
  if (open.error || !cards.length) return { cards: 0, sent: 0 };
  let sent = 0;
  const nights = new Map<string, Card[]>();
  for (const c of cards) nights.set(`${c.league_id}|${c.day}`, [...(nights.get(`${c.league_id}|${c.day}`) ?? []), c]);
  for (const [key, list] of nights) {
    const [league, day] = [Number(key.split('|')[0]), key.split('|')[1]];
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
        if (!now || JSON.stringify(now) === JSON.stringify(c.last)) continue;
        const r = await sendApnsActivity(c.token, now, { end: now.final, loud: loudChange(c.last, now), staleIn: now.final ? 3600 : 15 * 60 });
        if (r === 'failed' || r === 'off') continue;
        if (r === 'sent') sent++;
        const at = new Date().toISOString();
        // the token goes with the row, so a card started again since this run read it is left alone
        await db.from('live_activities').update({ last: now, sent_at: at, ...(now.final || r === 'gone' ? { ended_at: at } : {}) })
          .eq('team_id', c.team_id).eq('token', c.token);
      }
    } catch (e) {
      // one league's trouble never stops another's cards, or the scores
      console.error('lock night', key, (e as Error).message);
    }
  }
  return { cards: cards.length, sent };
}
