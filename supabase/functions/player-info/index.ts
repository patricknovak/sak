// player-info?id=NHL_ID: season-by-season NHL regular-season stats for one player plus an NHL bio
// (birthplace, size, draft, awards, playoffs, junior history), cached for a day. Seasons carry every
// stat the SaK scoring editor can weight, so the site can price each season under current scoring.
//
// The seasons come from the NHL's page for the player, the ones saved here before its statistics reports closed
// (December 2026, _shared/nhlSeasons.ts), last season's full line and our own box scores. A season without hits and
// blocks is answered apart, as `partial`: its points can't be totalled, and an app from before this would show the
// missing figures as zeros.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { addGames, cardSeasons, wholeSeason, type CardSeason } from '../_shared/nhlSeasons.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// bio, awards, playoff totals and pre-NHL history from the NHL's player landing page
async function landing(id: number) {
  const r = await fetch(`https://api-web.nhle.com/v1/player/${id}/landing`);
  if (!r.ok) throw new Error(`player page: ${r.status}`);
  return r.json();
}
function bioOf(d: any) {
  const txt = (x: any) => (x && typeof x === 'object' ? x.default : x) ?? null;
  return {
    number: d.sweaterNumber ?? null, position: d.position ?? null, team: d.fullTeamName ? txt(d.fullTeamName) : null,
    birthDate: d.birthDate ?? null, birthCity: txt(d.birthCity), birthState: txt(d.birthStateProvince), birthCountry: d.birthCountry ?? null,
    heightIn: d.heightInInches ?? null, heightCm: d.heightInCentimeters ?? null, weightLb: d.weightInPounds ?? null, weightKg: d.weightInKilograms ?? null,
    shoots: d.shootsCatches ?? null, draft: d.draftDetails ?? null, hero: d.heroImage ?? null, slug: d.playerSlug ?? null,
    hhof: !!d.inHHOF, top100: !!d.inTop100AllTime,
    awards: (d.awards ?? []).map((a: any) => ({ trophy: txt(a.trophy), seasons: (a.seasons ?? []).map((x: any) => x.seasonId) })),
    playoffs: d.careerTotals?.playoffs ?? null, career: d.careerTotals?.regularSeason ?? null,
    // junior, college, European and minor-league seasons before (or alongside) the NHL
    other: (d.seasonTotals ?? []).filter((s: any) => s.leagueAbbrev !== 'NHL' && s.gameTypeId === 2).map((s: any) => ({
      season: s.season, league: s.leagueAbbrev, team: txt(s.teamName), gp: s.gamesPlayed ?? 0, g: s.goals ?? null, a: s.assists ?? null,
      pts: s.points ?? null, w: s.wins ?? null, gaa: s.goalsAgainstAvg ?? null, svp: s.savePctg ?? null,
    })),
    playoffSeasons: (d.seasonTotals ?? []).filter((s: any) => s.leagueAbbrev === 'NHL' && s.gameTypeId === 3).map((s: any) => ({
      season: s.season, team: txt(s.teamName), gp: s.gamesPlayed ?? 0, g: s.goals ?? null, a: s.assists ?? null, pts: s.points ?? null,
      w: s.wins ?? null, gaa: s.goalsAgainstAvg ?? null, svp: s.savePctg ?? null,
    })),
  };
}

// the season under way, by its id (20262027): the NHL's year turns over in the summer
const seasonNow = () => { const d = new Date(), y = d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; return y * 10000 + y + 1; };
// whole seasons as every version of the site and the apps reads them. No box score carries faceoffs unless a league
// scores them: a dash, since an older app prints a missing figure as 0
const answer = (rows: CardSeason[], goalie: boolean, rest: object) => {
  const whole = rows.filter((r) => wholeSeason(r, goalie)), partial = rows.filter((r) => !wholeSeason(r, goalie));
  return Response.json({ seasons: goalie ? whole : whole.map((r) => ({ ...r, fow: r.fow ?? '–', fol: r.fol ?? '–' })), partial, ...rest }, { headers: cors });
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const id = Number(new URL(req.url).searchParams.get('id'));
    if (!id) return Response.json({ error: 'id required' }, { status: 400, headers: cors });
    const [{ data: cached }, { data: p }] = await Promise.all([
      db.from('player_history').select('seasons,bio,fetched_at').eq('player_id', id).maybeSingle(),
      db.from('players').select('pos,last_stats').eq('id', id).maybeSingle(),
    ]);
    // only players the site knows: anyone can call this, and a made-up id would otherwise cost a call to the NHL and leave
    // a row behind each time
    if (!p) return Response.json({ error: 'unknown player' }, { status: 404, headers: cors });
    const goalie = p.pos === 'G';
    if (cached?.bio && Date.now() - new Date(cached.fetched_at).getTime() < 86400000) return answer(cached.seasons ?? [], goalie, { bio: cached.bio, cached: true });
    const season = seasonNow(), year = Math.floor(season / 10000);
    const [page, games] = await Promise.all([
      landing(id).catch((e) => { console.error('player-info', id, e); return null; }),
      db.from('player_games').select('player_id,nhl_team,stats').eq('player_id', id).gte('game_id', year * 1_000_000 + 20_000).lte('game_id', year * 1_000_000 + 29_999).order('game_id'),
    ]);
    const now = games.error ? null : addGames(games.data ?? []).get(id) ?? null;
    if (games.error) console.error('player-info', id, games.error);
    const seasons = cardSeasons({ goalie, season, landing: page, saved: (cached?.seasons ?? []) as CardSeason[], last: p.last_stats, now });
    // nothing to go on is a failure to say so about, not a man with no NHL seasons
    if (!page && !seasons.length) throw new Error('the NHL is not answering');
    const bio = page ? bioOf(page) : cached?.bio ?? null;
    // kept for a day only when both halves were read
    if (page && !games.error) await db.from('player_history').upsert({ player_id: id, seasons, bio, fetched_at: new Date().toISOString() });
    return answer(seasons, goalie, { bio, cached: false });
  } catch (e) {
    console.error('player-info', e);
    return Response.json({ error: String((e as Error)?.message ?? e) }, { status: 500, headers: cors });
  }
});
