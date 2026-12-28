// What this league or pool runs, so nothing shows that belongs to another: its games (each kind, and the event it is on),
// whether it has asked a question, and the competition its rounds are on, for that centre. One small read between everyone
// who wants to know (28 December 2026, docs/DEVELOPMENT.md §9.153): the frame used to ask the server a dozen counts each time
// a pool opened, and since none of it was kept, a pool's dock said Questions for a moment before it said Picks.
// Row-level security keeps it to the league that is open.
import { useCallback, useEffect } from 'react';
import { useKept } from './keepState';
import { useLeague } from './store';
import { supabase } from './supabase';

export interface PoolRuns { questions: boolean; games: { kind: string; competition: string }[]; rounds: { id: string; sport: string } | null }

async function read(): Promise<PoolRuns | null> {
  const [m, g] = await Promise.all([
    supabase.from('pool_markets').select('id', { count: 'exact', head: true }),
    supabase.from('pool_games').select('kind,competition').order('id', { ascending: false }),
  ]);
  if (m.error || g.error) return null;
  const all = (g.data ?? []) as { kind: string; competition: string }[];
  const games = [...new Map(all.map((x) => [`${x.kind} ${x.competition}`, { kind: x.kind, competition: x.competition }])).values()];
  // the event the pool plays in rounds: its newest pick'em's, else its last one standing's, else its Call the score's
  const id = ['pickem', 'survivor', 'score'].map((k) => games.find((x) => x.kind === k)?.competition).find(Boolean) ?? null;
  const c = id ? (await supabase.from('competitions').select('sport,format').eq('id', id).maybeSingle()).data as { sport: string; format: string | null } | null : null;
  // a tournament played in series (the Eliminator) has its own centre; this one is for rounds of matches
  return { questions: (m.count ?? 0) > 0, games, rounds: id && c && c.format !== 'series' ? { id, sport: c.sport } : null };
}

let asked: { league: number; at: number; got: Promise<PoolRuns | null> } | null = null;

// null until it is known; `again` changing asks once more (the host's desk opens and closes games)
export function usePoolRuns(on = true, again?: unknown): PoolRuns | null {
  const { me, league } = useLeague();
  const [runs, setRuns] = useKept<PoolRuns | null>('runs', null);
  const lid = league?.league_id ?? 0;
  const ask = useCallback(() => {
    if (!asked || asked.league !== lid || Date.now() - asked.at > 2000) asked = { league: lid, at: Date.now(), got: read().catch(() => null) };
    return asked.got;
  }, [lid]);
  useEffect(() => {
    if (!on || !me) return;
    let live = true;
    void ask().then((r) => { if (live && r) setRuns(r); });
    return () => { live = false; };
  }, [on, me?.id, ask, again]); // eslint-disable-line react-hooks/exhaustive-deps
  return runs;
}

// a game of the pool's on this event, or on one of its kind ('nfl-post' for the NFL's playoffs of any year)
export const runsOn = (runs: PoolRuns | null, event: string) => !!runs?.games.some((g) => g.competition.startsWith(event));
