// What a player's card and his page read about him, each once for the visit (useForVisit in keepState.ts, 28 December 2026,
// docs/DEVELOPMENT.md §9.152): opened again, or his page opened from his card, he is there at once and read again behind it.
// Each answers [what was read, whether it didn't come back and there is nothing to show].
import { careerRows, type CareerRow } from './career';
import { useForVisit } from './keepState';
import { supabase } from './supabase';
import type { NewsItem, Player, PlayerEvent, Transaction } from './types';
import { etToday } from './format';
import { withoutPhotos } from './features';

export interface GameLine { game_id: number; date: string; nhl_team: string; stats: Record<string, number>; fpts: number }
export interface Bio {
  number: number | null; birthDate: string | null; birthCity: string | null; birthState: string | null; birthCountry: string | null;
  heightIn: number | null; heightCm: number | null; weightLb: number | null; weightKg: number | null; shoots: string | null;
  draft: { year: number; teamAbbrev: string; round: number; pickInRound: number; overallPick: number } | null; hero: string | null;
  hhof: boolean; top100: boolean; awards: { trophy: string; seasons: number[] }[];
  playoffs: Record<string, number> | null; career: Record<string, number> | null;
  other: { season: number; league: string; team: string; gp: number; g: number | null; a: number | null; pts: number | null; w: number | null; gaa: number | null; svp: number | null }[];
  playoffSeasons: { season: number; team: string; gp: number; g: number | null; a: number | null; pts: number | null; w: number | null; gaa: number | null; svp: number | null }[];
}
// one line of a player's news: a headline that names him, or something that happened to him (a new club, an injury, a line)
export type NewsEntry = { kind: 'headline'; at: string; item: NewsItem } | { kind: PlayerEvent['kind']; at: string; item: PlayerEvent };

type Who = number | null | undefined;
// his games this season, the newest first, each with its points under this league's scoring
export const usePlayerGames = (id: Who) => useForVisit<GameLine[]>(id ? `games:${id}` : null, async () =>
  (await supabase.from('league_games').select('game_id,date,nhl_team,stats,fpts').eq('player_id', id!).order('date', { ascending: false }).limit(120)).data);
// every move this league has made with him
export const usePlayerMoves = (id: Who) => useForVisit<Transaction[]>(id ? `moves:${id}` : null, async () =>
  (await supabase.from('transactions').select('*').eq('player_id', id!).order('id', { ascending: false }).limit(30)).data);
// the write-up of his injury, and how many games his club has before he is due back (a count only, no rows)
export const useInjury = (p: Player) => useForVisit<{ detail: string | null; missed: number | null }>(p.injury_status ? `injury:${p.id}:${p.injury_status}:${p.injury_return ?? ''}:${p.nhl_team ?? ''}` : null, async () => {
  const [w, g] = await Promise.all([
    supabase.from('league_players').select('injury_detail').eq('id', p.id).maybeSingle(),
    p.injury_return && p.nhl_team && p.injury_return > etToday()
      ? supabase.from('games').select('id', { count: 'exact', head: true }).gte('date', etToday()).lt('date', p.injury_return).or(`home.eq.${p.nhl_team},away.eq.${p.nhl_team}`)
      : null,
  ]);
  if (w.error && (!g || g.error)) return null;
  return { detail: (w.data as { injury_detail: string | null } | null)?.injury_detail ?? null, missed: g?.count ?? null };
});
// his seasons in the NHL and who he is, from the NHL's own page
export const useCareer = (id: Who) => useForVisit<{ rows: CareerRow[]; bio: Bio | null }>(id ? `career:${id}` : null, async () => {
  const { data, error } = await supabase.functions.invoke(`player-info?id=${id}`, { method: 'GET' });
  return error ? null : { rows: careerRows(data), bio: withoutPhotos((data?.bio ?? null) as Bio | null) };
});
// his news, the newest first; a list that didn't come back leaves the other's
export const usePlayerNews = (id: Who) => useForVisit<NewsEntry[]>(id ? `news:${id}` : null, async () => {
  const [n, e] = await Promise.all([
    supabase.from('news').select('*').contains('player_ids', [id]).order('published', { ascending: false }).limit(15),
    supabase.from('player_events').select('*').eq('player_id', id!).order('at', { ascending: false }).limit(15),
  ]);
  if (n.error && e.error) return null;
  return [
    ...(withoutPhotos(n.data ?? []) as NewsItem[]).map((item) => ({ kind: 'headline' as const, at: item.published ?? '', item })),
    ...((e.data ?? []) as PlayerEvent[]).map((item) => ({ kind: item.kind, at: item.at, item })),
  ].sort((a, b) => b.at.localeCompare(a.at));
});
