// Where the season figures come from since the NHL closed its statistics reports (December 2026).
//
// api.nhle.com/stats/rest/en now answers every skater, goalie and team report with
//   400 {"message":"Unsupported request (SEASON)"}      (or TEAM, or GAME_OR_PLAYER_ID)
// and in the weeks before that it sent back lists that were cut short, which was worse: the projections took a missing
// row for a season he never played. So nothing here asks for them. The figures come from:
//   this season    our own box scores (player_games): everything the leagues score, hits, blocks and power-play points
//                  included
//   last season    the full line saved on every player before the season (players.last_stats)
//   before that    the seasons saved with the player cards (player_history), and for everyone else the clubs' season
//                  pages on api-web.nhle.com, read once, a few at a time, and kept for good: a season that is over
//                  doesn't change
// The clubs' pages carry no hits, blocks, power-play points, shorthanded points or faceoff counts. Those are `null`
// here, never 0: a reader leaves an unknown figure out rather than counting it as none.
//
// Pure functions first (tested in supabase/tests/nhl-reports-closed.test.mjs), the reads at the end.

type Num = number | null;
export interface SkaterLine {
  season: number; gp: number; g: number; a: number; pm: number; pim: number; ppg: Num; ppp: Num; shp: Num; shg: Num;
  gwg: Num; sog: number; hit: Num; blk: Num; fow: Num; fol: Num; toi: Num; pptoi: Num; team: string;
}
export interface GoalieLine { season: number; gp: number; gs: number; w: number; l: number; otl: number; ga: number; sa: number; sv: number; sho: number; toi: Num; team: string }

// ── the statistics reports, for the pages that still ask in case they come back
export class ReportsClosed extends Error {}
export const isRefusal = (status: number, body: string) => status === 400 && /unsupported request/i.test(body);
// Asks for a report, and remembers a refusal for an hour: a page that wants thirty reports asks once and builds with
// what it can get elsewhere, rather than sending the NHL thirty requests it has said no to. A list shorter than the
// total it names was cut off on the way and is no better than a refusal.
export function reportReader(send: (path: string) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>, now = () => Date.now()) {
  let closedUntil = 0;
  return async (path: string): Promise<any[]> => {
    const what = path.split('?')[0], report = what.includes('/');
    if (report && now() < closedUntil) throw new ReportsClosed(`stats ${what}: closed by the NHL`);
    const r = await send(path);
    const body = await r.text();
    if (!r.ok) {
      if (isRefusal(r.status, body)) {
        closedUntil = now() + 3_600_000;
        throw new ReportsClosed(`stats ${what}: closed by the NHL (${r.status})`);
      }
      throw new Error(`stats ${what}: ${r.status}`);
    }
    const j = JSON.parse(body), data = (j.data ?? []) as any[];
    if (/limit=-1(&|$)/.test(path) && Number(j.total) > data.length) throw new Error(`stats ${what}: cut short, ${data.length} of ${j.total}`);
    return data;
  };
}

// ── this season, from our own box scores
export interface GameLine { game_id?: number; player_id: number; nhl_team: string | null; stats: Record<string, number | null> }
export interface Totals { gp: number; teams: string[]; sums: Record<string, number>; seen: Record<string, number> }
export function addGames(rows: GameLine[]): Map<number, Totals> {
  const out = new Map<number, Totals>();
  for (const r of rows) {
    let t = out.get(r.player_id);
    if (!t) out.set(r.player_id, t = { gp: 0, teams: [], sums: {}, seen: {} });
    t.gp++;
    // the clubs in the order he played for them, the latest last
    if (r.nhl_team && t.teams[t.teams.length - 1] !== r.nhl_team) t.teams = [...t.teams.filter((x) => x !== r.nhl_team), r.nhl_team];
    for (const [k, v] of Object.entries(r.stats ?? {})) if (typeof v === 'number') { t.sums[k] = (t.sums[k] ?? 0) + v; t.seen[k] = (t.seen[k] ?? 0) + 1; }
  }
  return out;
}
// a figure counts only when every one of his box scores carries it: a sum over some of the games isn't his season
const full = (t: Totals, k: string): Num => (t.seen[k] === t.gp ? t.sums[k] : null);
export function skaterOf(season: number, t: Totals): SkaterLine {
  const f = (k: string) => full(t, k);
  return { season, gp: t.gp, g: f('g') ?? 0, a: f('a') ?? 0, pm: f('pm') ?? 0, pim: f('pim') ?? 0, ppg: f('ppg'), ppp: f('ppp'), shp: f('shp'), shg: f('shg'), gwg: f('gwg'),
    sog: f('sog') ?? 0, hit: f('hit'), blk: f('blk'), fow: f('fow'), fol: f('fol'), toi: null, pptoi: null, team: t.teams.join(',') };
}
export function goalieOf(season: number, t: Totals): GoalieLine {
  const f = (k: string) => full(t, k) ?? 0;
  return { season, gp: t.gp, gs: f('gs'), w: f('w'), l: f('l'), otl: f('otl'), ga: f('ga'), sa: f('sa'), sv: f('sv'), sho: f('sho'), toi: null, team: t.teams.join(',') };
}
// every club's shots a game, for and against, from both sides of each box score
export interface TeamShots { gp: number; sf: number; sa: number }
export function teamShots(rows: GameLine[]): Record<string, TeamShots> {
  const games = new Map<number, Map<string, number>>();
  for (const r of rows) {
    if (!r.nhl_team || r.game_id == null) continue;
    let g = games.get(r.game_id);
    if (!g) games.set(r.game_id, g = new Map());
    g.set(r.nhl_team, (g.get(r.nhl_team) ?? 0) + Number(r.stats?.sog ?? 0));
  }
  const t: Record<string, { gp: number; f: number; a: number }> = {};
  for (const g of games.values()) {
    if (g.size !== 2) continue;   // half a box score says nothing about the other side
    const [[a, x], [b, y]] = [...g];
    for (const [c, f, ag] of [[a, x, y], [b, y, x]] as const) { const o = (t[c] ??= { gp: 0, f: 0, a: 0 }); o.gp++; o.f += f; o.a += ag; }
  }
  return Object.fromEntries(Object.entries(t).map(([c, o]) => [c, { gp: o.gp, sf: o.f / o.gp, sa: o.a / o.gp }]));
}

// ── a season that is over
// a saved line (players.last_stats, a player_history season): the figures it has, and null for any it doesn't
export function skaterSaved(season: number, s: Record<string, any>, team = ''): SkaterLine {
  const n = (k: string): Num => (s[k] == null ? null : Number(s[k]));
  return { season, gp: n('gp') ?? 0, g: n('g') ?? 0, a: n('a') ?? 0, pm: n('pm') ?? 0, pim: n('pim') ?? 0, ppg: n('ppg'), ppp: n('ppp'), shp: n('shp'), shg: n('shg'), gwg: n('gwg'),
    sog: n('sog') ?? 0, hit: n('hit'), blk: n('blk'), fow: n('fow'), fol: n('fol'), toi: n('toi'), pptoi: null, team: String(s.team ?? team) };
}
export function goalieSaved(season: number, s: Record<string, any>, team = ''): GoalieLine {
  const n = (k: string) => Number(s[k] ?? 0);
  return { season, gp: n('gp'), gs: n('gs'), w: n('w'), l: n('l'), otl: n('otl'), ga: n('ga'), sa: n('sa'), sv: n('sv'), sho: n('sho'), toi: s.toi == null ? null : Number(s.toi), team: String(s.team ?? team) };
}

export type Named = { id: number; name: string; pos: string };
export interface ClubLine { abbrev: string; name: string; gp: number; w: number; l: number; otl: number; pts: number; ptsPct: number; gf: number; ga: number; rw: Num; shw: Num; sf?: number }
export interface PastSeason { season: number; clubs: ClubLine[]; skaters: (SkaterLine & Named)[]; goalies: (GoalieLine & Named)[] }
const txt = (x: any) => (x && typeof x === 'object' ? x.default : x) ?? '';
// one line a player from the clubs' season pages: a player with two clubs is on both, and his figures are added up
export function fromClubPages(season: number, pages: { abbrev: string; body: any }[]): Pick<PastSeason, 'skaters' | 'goalies'> {
  const sk = new Map<number, SkaterLine & Named>(), go = new Map<number, GoalieLine & Named>();
  for (const { abbrev, body } of pages) {
    for (const p of (body?.skaters ?? []) as any[]) {
      if (!p.gamesPlayed) continue;
      const toi = p.avgTimeOnIcePerGame == null ? null : Number(p.avgTimeOnIcePerGame);
      const n: SkaterLine & Named = {
        id: p.playerId, name: `${txt(p.firstName)} ${txt(p.lastName)}`, pos: p.positionCode, season, gp: p.gamesPlayed, g: p.goals ?? 0, a: p.assists ?? 0, pm: p.plusMinus ?? 0,
        pim: p.penaltyMinutes ?? 0, ppg: p.powerPlayGoals ?? null, ppp: null, shp: null, shg: p.shorthandedGoals ?? null, gwg: p.gameWinningGoals ?? null, sog: p.shots ?? 0,
        hit: null, blk: null, fow: null, fol: null, toi, pptoi: null, team: abbrev,
      };
      const o = sk.get(n.id);
      if (!o) { sk.set(n.id, n); continue; }
      const add = (a: Num, b: Num) => (a == null || b == null ? null : a + b);
      sk.set(n.id, { ...o, toi: o.toi == null || toi == null ? null : (o.toi * o.gp + toi * n.gp) / (o.gp + n.gp), gp: o.gp + n.gp, g: o.g + n.g, a: o.a + n.a, pm: o.pm + n.pm, pim: o.pim + n.pim,
        ppg: add(o.ppg, n.ppg), shg: add(o.shg, n.shg), gwg: add(o.gwg, n.gwg), sog: o.sog + n.sog, team: `${o.team},${abbrev}` });
    }
    for (const p of (body?.goalies ?? []) as any[]) {
      if (!p.gamesPlayed) continue;
      const n: GoalieLine & Named = { id: p.playerId, name: `${txt(p.firstName)} ${txt(p.lastName)}`, pos: 'G', season, gp: p.gamesPlayed, gs: p.gamesStarted ?? 0, w: p.wins ?? 0, l: p.losses ?? 0,
        otl: p.overtimeLosses ?? 0, ga: p.goalsAgainst ?? 0, sa: p.shotsAgainst ?? 0, sv: p.saves ?? 0, sho: p.shutouts ?? 0, toi: p.timeOnIce ?? null, team: abbrev };
      const o = go.get(n.id);
      if (!o) { go.set(n.id, n); continue; }
      for (const k of ['gp', 'gs', 'w', 'l', 'otl', 'ga', 'sa', 'sv', 'sho'] as const) o[k] += n[k];
      o.toi = o.toi == null || n.toi == null ? null : o.toi + n.toi;
      o.team = `${o.team},${abbrev}`;
    }
  }
  return { skaters: [...sk.values()], goalies: [...go.values()] };
}
// every club's line in a standings answer, in the fan zones' own terms
export const clubLines = (standings: any): ClubLine[] => ((standings?.standings ?? []) as any[]).filter((t) => t.gamesPlayed > 0).map((t) => ({
  abbrev: txt(t.teamAbbrev), name: txt(t.teamName), gp: t.gamesPlayed, w: t.wins, l: t.losses, otl: t.otLosses, pts: t.points, ptsPct: t.pointPctg,
  gf: t.goalFor / t.gamesPlayed, ga: t.goalAgainst / t.gamesPlayed, rw: t.regulationWins ?? null, shw: t.shootoutWins ?? null,
}));

// ── which of two projections to keep
// The saved one stands when it was worked out from a season the new one couldn't read: losing a season is how the cut
// lists turned a career into nothing. One that has him at no games says only that he was off the rosters, so anything
// that knows better replaces it.
export function poorer(saved: { gp: number | null; hist: { s: string }[] | null }, seasons: number[]): boolean {
  if (!saved.gp || !saved.hist?.length) return false;
  const has = new Set(seasons.map((s) => `${String(s).slice(0, 4)}-${String(s).slice(6, 8)}`));
  return saved.hist.some((h) => !has.has(h.s));
}

// ── the player card's seasons, newest first
const NHL_CLUB: Record<string, string> = { Ducks: 'ANA', Coyotes: 'ARI', Bruins: 'BOS', Sabres: 'BUF', Hurricanes: 'CAR', 'Blue Jackets': 'CBJ', Flames: 'CGY', Blackhawks: 'CHI', Avalanche: 'COL', Stars: 'DAL', 'Red Wings': 'DET',
  Oilers: 'EDM', Panthers: 'FLA', Kings: 'LAK', Wild: 'MIN', Canadiens: 'MTL', Devils: 'NJD', Predators: 'NSH', Islanders: 'NYI', Rangers: 'NYR', Senators: 'OTT', Flyers: 'PHI', Penguins: 'PIT', Kraken: 'SEA',
  Sharks: 'SJS', Blues: 'STL', Lightning: 'TBL', 'Maple Leafs': 'TOR', Mammoth: 'UTA', 'Utah Hockey Club': 'UTA', Canucks: 'VAN', 'Golden Knights': 'VGK', Jets: 'WPG', Capitals: 'WSH' };
export type CardSeason = Record<string, number | string | null>;
export const wholeSeason = (r: CardSeason, goalie: boolean) => goalie || (r.hit != null && r.blk != null);
// `landing` is his page on api-web (every season, without hits, blocks and faceoff counts), `saved` the seasons kept
// from before, `last` last season's full line, `now` his box scores this season. A saved season stands while it covers
// every game he played in it; this season is always the box scores.
export function cardSeasons(o: { goalie: boolean; season: number; landing: any | null; saved: CardSeason[]; last: Record<string, any> | null; now: Totals | null }): CardSeason[] {
  const by = new Map<number, CardSeason>();
  const rows = ((o.landing?.seasonTotals ?? []) as any[]).filter((s) => s.leagueAbbrev === 'NHL' && s.gameTypeId === 2);
  for (const s of rows) {
    const club = txt(s.teamCommonName), team = NHL_CLUB[club] ?? (club || txt(s.teamName));
    const n = (v: any): Num => (v == null ? null : Number(v));
    const line: CardSeason = o.goalie
      ? { season: s.season, team, gp: n(s.gamesPlayed), gs: n(s.gamesStarted), w: n(s.wins), l: n(s.losses), otl: n(s.otLosses), ga: n(s.goalsAgainst), sa: n(s.shotsAgainst), sv: s.shotsAgainst == null || s.goalsAgainst == null ? null : s.shotsAgainst - s.goalsAgainst, sho: n(s.shutouts), svp: n(s.savePctg) }
      : { season: s.season, team, gp: n(s.gamesPlayed), g: n(s.goals), a: n(s.assists), pts: n(s.points), pm: n(s.plusMinus), pim: n(s.pim), ppg: n(s.powerPlayGoals),
        ppa: s.powerPlayPoints == null || s.powerPlayGoals == null ? null : s.powerPlayPoints - s.powerPlayGoals, ppp: n(s.powerPlayPoints), shg: n(s.shorthandedGoals),
        sha: s.shorthandedPoints == null || s.shorthandedGoals == null ? null : s.shorthandedPoints - s.shorthandedGoals, shp: n(s.shorthandedPoints), gwg: n(s.gameWinningGoals), sog: n(s.shots), fow: null, fol: null, hit: null, blk: null };
    const had = by.get(s.season);
    if (!had) { by.set(s.season, line); continue; }
    // two clubs in one season: one line, his figures added up
    for (const [k, v] of Object.entries(line)) if (typeof v === 'number' && k !== 'season' && k !== 'svp') had[k] = had[k] == null ? null : Number(had[k]) + v;
    had.team = `${had.team},${team}`;
    if (o.goalie) had.svp = Number(had.sa) ? Number(had.sv) / Number(had.sa) : null;
  }
  const covers = (r: CardSeason, season: number) => { const l = by.get(season); return !l || Number(r.gp ?? 0) >= Number(l.gp ?? 0); };
  const latest = o.season - 10001;
  for (const r of o.saved) if (Number(r.season) < o.season && covers(r, Number(r.season)) && (wholeSeason(r, o.goalie) || !by.has(Number(r.season)))) by.set(Number(r.season), r);
  if (o.last?.gp && !(by.has(latest) && wholeSeason(by.get(latest)!, o.goalie) && o.saved.some((r) => Number(r.season) === latest)) && covers(o.last, latest)) {
    const { fp: _fp, ...line } = o.last;
    by.set(latest, { ...line, season: latest, team: by.get(latest)?.team ?? null });
  }
  if (o.now?.gp) {
    const f = (k: string) => full(o.now!, k), team = o.now.teams.join(',');
    const sa = f('sa'), sv = f('sv');
    by.set(o.season, o.goalie
      ? { season: o.season, team, gp: o.now.gp, gs: f('gs'), w: f('w'), l: f('l'), otl: f('otl'), ga: f('ga'), sa, sv, sho: f('sho'), svp: sa && sv != null ? sv / sa : null }
      : { season: o.season, team, gp: o.now.gp, ...Object.fromEntries(['g', 'a', 'pts', 'pm', 'pim', 'ppg', 'ppa', 'ppp', 'shg', 'sha', 'shp', 'gwg', 'sog', 'fow', 'fol', 'hit', 'blk'].map((k) => [k, f(k)])) });
  }
  return [...by.values()].sort((a, b) => Number(b.season) - Number(a.season));
}

// ── the reads
type Db = { from(table: string): any };
type Get = (path: string) => Promise<any>;
// a few at a time with a breath between, so a season's 32 pages are never a burst
export async function gently<T, R>(list: T[], f: (x: T) => Promise<R>, size = 4, pause = 150): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < list.length; i += size) {
    if (i && pause) await new Promise((r) => setTimeout(r, pause));
    out.push(...await Promise.all(list.slice(i, i + size).map(f)));
  }
  return out;
}
// a season that is over: from our own copy, or built once from the clubs' pages and kept. All 32 clubs or nothing.
export async function pastSeason(db: Db, season: number, get: Get, pause = 150): Promise<PastSeason> {
  const key = `nhl-season:${season}`;
  const { data } = await db.from('hub_cache').select('body').eq('key', key).maybeSingle();
  if (data?.body?.clubs?.length) return data.body as PastSeason;
  const end = ((await get('/standings-season')).seasons ?? []).find((s: any) => s.id === season)?.standingsEnd;
  if (!end || end >= new Date().toISOString().slice(0, 10)) throw new Error(`season ${season} isn't over`);
  const clubs = clubLines(await get(`/standings/${end}`));
  if (clubs.length < 30) throw new Error(`season ${season}: ${clubs.length} clubs in the standings`);
  const pages = await gently(clubs, async (c) => ({ abbrev: c.abbrev, body: await get(`/club-stats/${c.abbrev}/${season}/2`) }), 4, pause);
  const empty = pages.filter((p) => !p.body?.skaters?.length);
  if (empty.length) throw new Error(`season ${season}: no players for ${empty.map((p) => p.abbrev).join(', ')}`);
  for (const c of clubs) c.sf = (pages.find((p) => p.abbrev === c.abbrev)!.body.skaters as any[]).reduce((t, p) => t + Number(p.shots ?? 0), 0) / c.gp;
  const body: PastSeason = { season, clubs, ...fromClubPages(season, pages) };
  await db.from('hub_cache').upsert({ key, body, at: new Date().toISOString() });
  return body;
}
// every line of our box scores this season (regular season: the 02 in a game's id), in the order played
export async function seasonGames(db: Db, season: number): Promise<GameLine[]> {
  const year = Math.floor(season / 10000), from = year * 1_000_000 + 20_000, to = from + 9_999;
  const out: GameLine[] = [];
  for (let at = 0; ; at += 4000) {
    const pages = await Promise.all([0, 1000, 2000, 3000].map((n) => db.from('player_games').select('game_id,player_id,nhl_team,stats')
      .gte('game_id', from).lte('game_id', to).order('game_id').order('player_id').range(at + n, at + n + 999)));
    for (const p of pages) { if (p.error) throw p.error; out.push(...((p.data ?? []) as GameLine[])); }
    if ((pages[3].data ?? []).length < 1000) return out;
  }
}
