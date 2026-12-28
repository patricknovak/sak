// The Sports centre's readers (docs/DEVELOPMENT.md §9.143): ESPN's public answers trimmed to what #/sports draws. Pure
// functions, one per kind of answer, so sports-desk.test.mjs can hold them to real answers; nhl-hub does the fetching and
// the site takes its types from here. ESPN's feeds have no contract, so every reader treats every field as maybe missing:
// a section with nothing in it is left out, and nothing is ever filled in with a guess or a 0.

// deno-lint-ignore no-explicit-any
type Any = any;
const arr = (x: Any): Any[] => (Array.isArray(x) ? x : []);
const str = (x: Any): string | null => (x == null || x === '' ? null : String(x));
const hex = (c: Any): string | null => (/^[0-9a-f]{6}$/i.test(String(c ?? '')) ? `#${c}` : null);
const logoOf = (t: Any): string | null => t?.logo ?? arr(t?.logos)[0]?.href ?? null;
const STATE: Record<string, 'pre' | 'in' | 'post'> = { pre: 'pre', in: 'in', post: 'post' };
export type GameState = 'pre' | 'in' | 'post';
const stateOf = (st: Any): GameState => STATE[st?.type?.state] ?? 'pre';
// a game on the calendar with no hour set yet: the feed fills in midnight, which nobody should turn up for
export const noTime = (c: Any, st: Any): boolean => stateOf(st) === 'pre' && (c?.timeValid === false || /\bTBD\b/i.test(String(st?.type?.shortDetail ?? '')));
// only a web address ever reaches a link on the page
export const webLink = (u: Any): string | null => (/^https?:\/\//.test(String(u ?? '')) ? String(u).replace(/^http:/, 'https:') : null);
// a story's picture, unless it's ESPN's stitched scoreline: two club logos on a grey card, no picture at all
export const newsImage = (u: Any): string | null => (/\/stitcher\//.test(String(u ?? '')) ? null : webLink(u));
export const gameOf = (u: Any): string | null => /[?&/]gameId[=/](\d{4,12})/.exec(String(u ?? ''))?.[1] ?? null;

// ── What the centre can ask for. Team sports have two sides and a score; the rest are events (a tournament, a race
// weekend, a fight card), read by readEvents.
const TEAM_SPORT = /^(hockey\/(nhl|mens-college-hockey)|football\/(nfl|college-football|cfl)|baseball\/mlb|basketball\/(nba|wnba|mens-college-basketball|womens-college-basketball)|soccer\/[a-z0-9.]{3,20})$/;
const EVENT_SPORT = /^(golf\/(pga|lpga)|racing\/(f1|nascar-premier)|tennis\/(atp|wta)|mma\/ufc)$/;
export const sportOk = (s: string) => TEAM_SPORT.test(s) || EVENT_SPORT.test(s);
export const isEventSport = (s: string) => EVENT_SPORT.test(s);

// ── Football's weeks: its calendar is a season's parts, each a list of weeks, where every other sport lists its days
// (`key` is the week as the feed asks for it, season-part-week: it refuses a range of days for football)
export interface Week { key: string; label: string; from: string; to: string }
export function readWeeks(d: Any): Week[] {
  // a week runs from the small hours of one day to the small hours of the same weekday after, Eastern time
  const day = (iso: string, back: number) => new Date(new Date(iso).getTime() - back * 3_600_000).toISOString().slice(0, 10);
  const year = d?.leagues?.[0]?.season?.year ?? d?.season?.year;
  if (!year) return [];
  return arr(d?.leagues?.[0]?.calendar).filter((p) => p && typeof p === 'object' && !/off ?season/i.test(p.label ?? '')).flatMap((p) => arr(p.entries).filter((e) => e.startDate && e.endDate && p.value && e.value).map((e) => ({
    key: `${year}-${p.value}-${e.value}`, label: /pre ?season/i.test(p.label ?? '') ? `Pre ${e.label}` : String(e.label ?? ''), from: day(e.startDate, 5), to: day(e.endDate, 24),
  })));
}

// ── Soccer's match on the card itself: who scored and when, and who was sent off
export interface Moment { clock: string; who: string; home: boolean; kind: 'goal' | 'own' | 'pen' | 'red' }
export function readMoments(c: Any): Moment[] {
  const homeId = String(arr(c?.competitors).find((x) => x.homeAway === 'home')?.id ?? '');
  return arr(c?.details).filter((x) => (x.scoringPlay || x.redCard) && !x.shootout).map((x) => ({
    clock: str(x.clock?.displayValue) ?? '', who: str(arr(x.athletesInvolved)[0]?.shortName ?? arr(x.athletesInvolved)[0]?.displayName) ?? '',
    home: String(x.team?.id ?? '') === homeId, kind: x.redCard ? 'red' : x.ownGoal ? 'own' : x.penaltyKick ? 'pen' : 'goal',
  } as Moment)).filter((m) => m.who);
}

// ── One game, whole
export interface GameSide {
  id: string | null; abbrev: string | null; name: string; short: string | null; logo: string | null; color: string | null;
  score: string | null; winner: boolean; record: string | null; rank: number | null; lines: string[]; shootout: string | null;
}
export interface BoxGroup { name: string; cols: string[]; rows: { name: string; pos: string | null; cells: string[]; bench: boolean }[]; totals: string[] }
export interface GamePage {
  id: string; state: GameState; detail: string | null; clock: string | null; period: number | null; start: string | null; tbd: boolean; at?: string; stale?: boolean;
  home: GameSide | null; away: GameSide | null;
  venue: string | null; city: string | null; attendance: number | null; weather: string | null; tv: string[]; note: string | null;
  recap: { headline: string; text: string | null; image: string | null; link: string | null } | null;
  clips: { headline: string; image: string | null; secs: number | null; link: string }[];
  stats: { label: string; away: string; home: string }[];
  leaders: { cat: string; away: Star | null; home: Star | null }[];
  scoring: { when: string; text: string; home: boolean | null; score: string | null; tag: string | null }[];
  recent: { when: string; text: string }[];
  box: { home: boolean; groups: BoxGroup[] }[];
  lineups: { home: boolean; formation: string | null; starters: LineupMan[]; subs: LineupMan[] }[];
  chance: { home: number; line: number[] } | null;
  form: { home: boolean; games: { won: 'W' | 'L' | 'D'; opp: string; score: string; at: string | null; away: boolean }[] }[];
  meetings: string | null;
  out: { home: boolean; rows: { name: string; pos: string | null; status: string; part: string | null }[] }[];
  odds: { line: string | null; total: number | null } | null;
  link: string | null;
}
export interface Star { name: string; line: string; headshot: string | null }
export interface LineupMan { num: string | null; name: string; pos: string | null; off: boolean; on: boolean }

// the team stats a fan reads first, by sport; anything else ESPN sends is left out rather than listed as a wall
const STATS: Record<string, [string, string][]> = {
  basketball: [['fieldGoalsMade-fieldGoalsAttempted', 'Field goals'], ['fieldGoalPct', 'Field goal %'], ['threePointFieldGoalsMade-threePointFieldGoalsAttempted', 'Threes'], ['threePointFieldGoalPct', 'Three point %'],
    ['freeThrowsMade-freeThrowsAttempted', 'Free throws'], ['totalRebounds', 'Rebounds'], ['offensiveRebounds', 'Offensive boards'], ['assists', 'Assists'], ['steals', 'Steals'], ['blocks', 'Blocks'],
    ['totalTurnovers', 'Turnovers'], ['turnovers', 'Turnovers'], ['pointsInPaint', 'Points in the paint'], ['fastBreakPoints', 'Fast break points'], ['largestLead', 'Largest lead']],
  football: [['totalYards', 'Total yards'], ['netPassingYards', 'Passing yards'], ['rushingYards', 'Rushing yards'], ['firstDowns', 'First downs'], ['thirdDownEff', 'Third downs'], ['fourthDownEff', 'Fourth downs'],
    ['redZoneAttempts', 'Red zone'], ['turnovers', 'Turnovers'], ['sacksYardsLost', 'Sacked, yards lost'], ['totalPenaltiesYards', 'Penalties, yards'], ['possessionTime', 'Possession']],
  hockey: [['shotsTotal', 'Shots'], ['shots', 'Shots'], ['powerPlayGoals', 'Power play goals'], ['powerPlayOpportunities', 'Power plays'], ['faceoffPercent', 'Faceoff %'], ['hits', 'Hits'], ['blockedShots', 'Blocked shots'],
    ['takeaways', 'Takeaways'], ['giveaways', 'Giveaways'], ['penaltyMinutes', 'Penalty minutes']],
  baseball: [['hits', 'Hits'], ['homeRuns', 'Home runs'], ['strikeouts', 'Struck out'], ['walks', 'Walks'], ['stolenBases', 'Stolen bases'], ['runnersLeftOnBase', 'Left on base'], ['errors', 'Errors']],
  soccer: [['possessionPct', 'Possession %'], ['totalShots', 'Shots'], ['shotsOnTarget', 'On target'], ['wonCorners', 'Corners'], ['foulsCommitted', 'Fouls'], ['offsides', 'Offsides'], ['yellowCards', 'Yellow cards'],
    ['redCards', 'Red cards'], ['saves', 'Saves'], ['accuratePasses', 'Accurate passes']],
};
// the box score's columns, a fan's order: hockey's arrive with blocked shots first and the goals tenth, baseball's say the
// same thing twice. A sport not here keeps the feed's own
const BOX: Record<string, string[]> = {
  forwards: ['G', 'A', 'S', '+/-', 'TOI', 'HT', 'BS', 'PIM', 'TK', 'GV', 'FO%'], goalies: ['SV', 'SA', 'GA', 'SV%', 'TOI'],
  batting: ['AB', 'R', 'H', 'RBI', 'HR', 'BB', 'K', 'AVG', 'OBP', 'SLG'], pitching: ['IP', 'H', 'R', 'ER', 'BB', 'K', 'HR', 'PC-ST', 'ERA'],
};
BOX.defenses = BOX.forwards.filter((c) => c !== 'FO%');
const GROUP: Record<string, string> = { defenses: 'Defence', defensive: 'Defence' };
// 'kickReturns' reads Kick returns
export const plain = (k: string) => { const s = k.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
// the wire's own paragraph opens on the dash its dateline left behind, and a preview is cut mid-sentence
export const blurb = (x: Any): string | null => { const s = String(x ?? '').replace(/^\s*[—–-]+\s*/, '').trim(); return !s ? null : /[.!?…"”’)]$/.test(s) ? s : `${s}…`; };
const periodName = (sport: string, n: number, type?: string | null) => {
  if (sport === 'baseball') return `${/^bot/i.test(type ?? '') ? 'Bottom' : 'Top'} ${n}`;
  const reg = sport === 'hockey' ? 3 : 4;
  return n > reg ? (n - reg > 1 ? `OT${n - reg}` : 'OT') : sport === 'hockey' ? `P${n}` : `Q${n}`;
};

export function readGame(d: Any, path: string): GamePage {
  const sport = path.split('/')[0];
  const c = d?.header?.competitions?.[0] ?? {};
  const st = c.status ?? {};
  const state = stateOf(st);
  const raw = (home: boolean) => arr(c.competitors).find((x) => x.homeAway === (home ? 'home' : 'away'));
  const ids = { home: String(raw(true)?.team?.id ?? raw(true)?.id ?? ''), away: String(raw(false)?.team?.id ?? raw(false)?.id ?? '') };
  const isHome = (id: Any): boolean | null => (String(id ?? '') === '' ? null : String(id) === ids.home ? true : String(id) === ids.away ? false : null);
  const side = (home: boolean): GameSide | null => {
    const t = raw(home);
    if (!t) return null;
    const rank = Number(t.rank);
    return {
      id: str(t.team?.id ?? t.id), abbrev: str(t.team?.abbreviation), name: str(t.team?.displayName ?? t.team?.name) ?? '', short: str(t.team?.shortDisplayName ?? t.team?.name),
      logo: logoOf(t.team), color: hex(t.team?.color), score: state === 'pre' ? null : str(t.score), winner: t.winner === true,
      record: str((arr(t.record).find((r) => r.type === 'total') ?? arr(t.record)[0])?.summary ?? arr(t.record)[0]?.displayValue), rank: rank > 0 && rank < 99 ? rank : null,
      lines: arr(t.linescores).map((l) => str(l.displayValue ?? l.value) ?? ''), shootout: str(t.shootoutScore),
    };
  };
  const two = <T>(list: Any[], pick: (t: Any) => T | null): { home: boolean; v: T }[] => list.flatMap((t) => {
    const home = isHome(t.team?.id);
    const v = home == null ? null : pick(t);
    return home == null || v == null ? [] : [{ home, v }];
  }).sort((a, b) => Number(a.home) - Number(b.home));

  // team stats: baseball's come as groups (batting, pitching, fielding), everyone else's as one list
  const flat = (t: Any) => {
    const m = new Map<string, string>();
    for (const s of arr(t?.statistics)) for (const x of (Array.isArray(s.stats) ? s.stats : [s])) if (x?.name && x.displayValue != null && !m.has(x.name)) m.set(x.name, String(x.displayValue));
    return m;
  };
  const byTeam = { home: flat(arr(d.boxscore?.teams).find((t) => isHome(t.team?.id) === true)), away: flat(arr(d.boxscore?.teams).find((t) => isHome(t.team?.id) === false)) };
  const seen = new Set<string>();
  const stats = state === 'pre' ? [] : (STATS[sport] ?? []).flatMap(([k, label]) => {
    const a = byTeam.away.get(k), h = byTeam.home.get(k);
    if (a == null || h == null || seen.has(label)) return [];
    seen.add(label);
    return [{ label, away: a, home: h }];
  });

  // the leaders in each category, side against side
  const star = (l: Any): Star | null => l?.athlete ? { name: str(l.athlete.shortName ?? l.athlete.displayName) ?? '', line: str(l.displayValue) ?? '', headshot: l.athlete.headshot?.href ?? null } : null;
  const cats = new Map<string, { cat: string; away: Star | null; home: Star | null }>();
  for (const t of arr(d.leaders)) {
    const home = isHome(t.team?.id);
    if (home == null) continue;
    for (const k of arr(t.leaders)) {
      const s = star(arr(k.leaders)[0]);
      if (!s) continue;
      const cat = str(k.displayName ?? k.name) ?? '';
      const row = cats.get(cat) ?? { cat, away: null, home: null };
      row[home ? 'home' : 'away'] = s;
      cats.set(cat, row);
    }
  }

  // how the scoring went. Basketball scores every half minute, so it has no list; soccer's comes from its key events
  const both = (p: Any) => (p.awayScore != null && p.homeScore != null ? `${p.awayScore}-${p.homeScore}` : null);
  const when = (p: Any) => [p.period?.number ? periodName(sport, p.period.number, p.period.type) : null, sport === 'baseball' ? null : p.clock?.displayValue].filter(Boolean).join(' ');
  const scoring = sport === 'basketball' ? [] : sport === 'soccer'
    ? arr(d.keyEvents).filter((e) => (e.scoringPlay || /red card/i.test(e.type?.text ?? '')) && !e.shootout).map((e) => ({
      when: str(e.clock?.displayValue) ?? '', text: [arr(e.participants)[0]?.athlete?.displayName, e.scoringPlay && arr(e.participants)[1]?.athlete?.displayName ? `from ${arr(e.participants)[1].athlete.displayName}` : null].filter(Boolean).join(', ') || (str(e.shortText ?? e.text) ?? ''),
      home: isHome(e.team?.id), score: null, tag: str(e.type?.text),
    })).filter((e) => e.text)
    : (arr(d.scoringPlays).length ? arr(d.scoringPlays) : arr(d.plays).filter((p) => p.scoringPlay)).map((p) => ({
      when: when(p), text: str(p.text) ?? '', home: isHome(p.team?.id), score: both(p), tag: str(p.scoringType?.abbreviation ?? (p.strength?.text && !/even/i.test(p.strength.text) ? p.strength.text : null)),
    })).filter((p) => p.text);
  // the last few plays while it's on
  const drive = arr(d.drives?.current?.plays);
  const recent = state !== 'in' ? [] : (sport === 'soccer' ? arr(d.commentary).map((x) => ({ when: str(x.time?.displayValue) ?? '', text: str(x.text) ?? '', seq: Number(x.sequence ?? 0) })).sort((a, b) => a.seq - b.seq)
    : (drive.length ? drive : arr(d.plays)).map((p) => ({ when: when(p), text: str(p.text) ?? '' })))
    .filter((p) => p.text.trim()).slice(-6).reverse().map((p) => ({ when: p.when, text: p.text.trim() }));

  const box = two(arr(d.boxscore?.players), (t) => {
    const groups = arr(t.statistics).map((g): BoxGroup => {
      const all = (arr(g.labels).length ? arr(g.labels) : arr(g.names)).map(String), key = String(g.name ?? g.type ?? '');
      const want = (BOX[key] ?? []).filter((k) => all.includes(k));
      const at = want.length ? want.map((k) => all.indexOf(k)) : all.map((_, i) => i);
      const cells = (xs: Any): string[] => arr(xs).length ? at.map((i) => str(arr(xs)[i]) ?? '') : [];
      return {
        name: GROUP[key] ?? plain(key), cols: at.map((i) => all[i]),
        rows: arr(g.athletes).filter((a) => arr(a.stats).length && !a.didNotPlay).map((a) => ({
          name: str(a.athlete?.shortName ?? a.athlete?.displayName) ?? '', pos: str(a.athlete?.position?.abbreviation ?? a.position?.abbreviation),
          cells: cells(a.stats), bench: a.starter === false,
        })),
        totals: cells(g.totals),
      };
    }).filter((g) => g.rows.length && g.cols.length);
    return groups.length ? groups : null;
  }).map(({ home, v }) => ({ home, groups: v }));

  const man = (r: Any): LineupMan => ({ num: str(r.jersey), name: str(r.athlete?.displayName) ?? '', pos: str(r.position?.abbreviation), off: r.subbedOut === true, on: r.subbedIn === true });
  const lineups = sport !== 'soccer' ? [] : two(arr(d.rosters), (t) => (arr(t.roster).some((r) => r.starter) ? t : null)).map(({ home, v }) => ({
    home, formation: str(v.formation), starters: arr(v.roster).filter((r) => r.starter).map(man), subs: arr(v.roster).filter((r) => !r.starter).map(man),
  }));

  // each side's chance: ESPN's own, play by play once it's on, its forecast before
  const wp = arr(d.winprobability).map((p) => Number(p.homeWinPercentage)).filter((x) => Number.isFinite(x));
  const fore = Number(d.predictor?.homeTeam?.gameProjection);
  const thin = (xs: number[], n: number) => xs.length <= n ? xs : Array.from({ length: n }, (_, i) => xs[Math.round((i * (xs.length - 1)) / (n - 1))]);
  const chance = wp.length > 1 ? { home: Math.round(wp[wp.length - 1] * 100), line: thin(wp, 80).map((x) => Math.round(x * 100)) } : state === 'pre' && fore > 0 && fore < 100 ? { home: Math.round(fore), line: [] } : null;

  const formOf = arr(d.lastFiveGames).length ? arr(d.lastFiveGames) : arr(d.boxscore?.form);
  const form = two(formOf, (t) => {
    const games = arr(t.events).slice(0, 5).filter((e) => /^[WLDT]/.test(e.gameResult ?? '')).map((e) => ({
      won: (/^[DT]/.test(e.gameResult) ? 'D' : e.gameResult[0]) as 'W' | 'L' | 'D', opp: str(e.opponent?.abbreviation) ?? '', score: str(e.score) ?? '', at: str(e.gameDate), away: e.atVs === '@',
    }));
    return games.length ? games : null;
  }).map(({ home, v }) => ({ home, games: v }));

  const out = two(arr(d.injuries), (t) => {
    const rows = arr(t.injuries).filter((j) => j.status && j.status !== 'Active').slice(0, 12).map((j) => ({
      name: str(j.athlete?.displayName) ?? '', pos: str(j.athlete?.position?.abbreviation), status: String(j.status), part: j.details?.type && j.details.type !== 'Not Specified' ? String(j.details.type) : null,
    })).filter((j) => j.name);
    return rows.length ? rows : null;
  }).map(({ home, v }) => ({ home, rows: v }));

  const a = d.article;
  const odds = arr(d.pickcenter)[0] ?? arr(d.odds)[0];
  const series = arr(d.seasonseries).find((s) => s.type === 'playoff') ?? arr(d.seasonseries)[0];
  const w = d.gameInfo?.weather;
  return {
    id: String(d.header?.id ?? c.id ?? ''), state, detail: str(st.type?.shortDetail ?? st.type?.detail), clock: str(st.displayClock), period: Number(st.period) || null, start: str(c.date), tbd: noTime(c, st),
    home: side(true), away: side(false),
    venue: str(d.gameInfo?.venue?.fullName), city: str(d.gameInfo?.venue?.address?.city), attendance: Number(d.gameInfo?.attendance) || null,
    weather: w?.temperature != null ? [w.displayValue, `${w.temperature}°F`].filter(Boolean).join(', ') : null,
    tv: [...new Set(arr(c.broadcasts).map((b) => str(b.media?.shortName ?? arr(b.names)[0])).filter((x): x is string => !!x))].slice(0, 4),
    note: str(arr(c.notes)[0]?.headline ?? d.header?.gameNote),
    recap: a?.headline ? { headline: String(a.headline), text: blurb(a.description), image: webLink(arr(a.images)[0]?.url), link: webLink(a.links?.web?.href) } : null,
    clips: arr(d.videos).flatMap((v) => { const link = webLink(v.links?.web?.href); return link && v.headline ? [{ headline: String(v.headline), image: webLink(v.thumbnail), secs: Number(v.duration) || null, link }] : []; }).slice(0, 6),
    stats, leaders: [...cats.values()].slice(0, 6), scoring, recent, box, lineups, chance, form,
    meetings: str(series?.summary && !/^series starts/i.test(series.summary) ? series.summary : null), out,
    odds: state === 'pre' && (odds?.details || odds?.overUnder) ? { line: str(odds.details), total: Number(odds.overUnder) || null } : null,
    link: webLink(arr(d.header?.links).find((l) => arr(l.rel).includes('summary'))?.href),
  };
}

// ── The clubs of a league, for choosing the ones a member follows
export interface ClubRow { id: string; abbrev: string | null; name: string; short: string | null; logo: string | null; color: string | null }
export const readTeams = (d: Any): ClubRow[] => arr(d?.sports?.[0]?.leagues?.[0]?.teams).map((x) => x.team).filter((t) => t?.id && t.displayName && t.isActive !== false)
  .map((t) => ({ id: String(t.id), abbrev: str(t.abbreviation), name: String(t.displayName), short: str(t.shortDisplayName ?? t.name), logo: logoOf(t), color: hex(t.color) }))
  .sort((a, b) => a.name.localeCompare(b.name));

// ── One club: where it stands, its season game by game, its roster
export interface ClubGame { id: string; at: string | null; tbd: boolean; state: GameState; detail: string | null; home: boolean; opp: { id: string | null; abbrev: string | null; name: string; logo: string | null; color: string | null }; us: string | null; them: string | null; won: 'W' | 'L' | 'D' | null; tv: string[] }
export function readSchedule(d: Any, id: string): ClubGame[] {
  // a score comes as words, or as a figure with its words beside it
  const score = (x: Any) => str(x && typeof x === 'object' ? x.displayValue ?? x.value : x);
  return arr(d?.events).flatMap((e): ClubGame[] => {
    const c = arr(e.competitions)[0];
    const me = arr(c?.competitors).find((x) => String(x.team?.id ?? x.id) === id), them = arr(c?.competitors).find((x) => String(x.team?.id ?? x.id) !== id);
    if (!me || !them) return [];
    const st = c.status ?? e.status, state = stateOf(st);
    const mine = state === 'pre' ? null : score(me.score), theirs = state === 'pre' ? null : score(them.score);
    const called = state === 'post' && mine != null && theirs != null && !/postponed|cancel/i.test(st?.type?.description ?? '');
    return [{
      id: String(e.id), at: str(e.date ?? c.date), tbd: noTime(c, st) || e.timeValid === false, state, detail: str(st?.type?.shortDetail), home: me.homeAway === 'home',
      opp: { id: str(them.team?.id), abbrev: str(them.team?.abbreviation), name: str(them.team?.shortDisplayName ?? them.team?.displayName) ?? '', logo: logoOf(them.team), color: hex(them.team?.color) },
      us: mine, them: theirs, won: !called ? null : me.winner === true ? 'W' : them.winner === true ? 'L' : Number(mine) === Number(theirs) ? 'D' : Number(mine) > Number(theirs) ? 'W' : 'L',
      tv: [...new Set(arr(c.broadcasts).map((b) => str(b.media?.shortName ?? arr(b.names)[0])).filter((x): x is string => !!x))].slice(0, 3),
    }];
  }).sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
}
export interface RosterMan { id: string; name: string; num: string | null; pos: string | null; age: number | null; headshot: string | null; hurt: string | null }
export function readRoster(d: Any): { name: string; rows: RosterMan[] }[] {
  const man = (a: Any): RosterMan => ({ id: String(a.id ?? ''), name: str(a.displayName ?? a.fullName) ?? '', num: str(a.jersey), pos: str(a.position?.abbreviation), age: Number(a.age) || null, headshot: a.headshot?.href ?? null, hurt: str(arr(a.injuries)[0]?.status) });
  const list = arr(d?.athletes);
  // grouped by position (football, hockey, baseball) or one flat list (basketball, soccer)
  const groups = list.some((g) => Array.isArray(g.items)) ? list.map((g) => ({ name: str(g.position) ?? '', rows: arr(g.items).map(man) })) : [{ name: '', rows: list.map(man) }];
  return groups.map((g) => ({ name: g.name, rows: g.rows.filter((r) => r.name) })).filter((g) => g.rows.length);
}
export interface ClubPage extends ClubRow { record: string | null; standing: string | null; venue: string | null; games: ClubGame[]; roster: { name: string; rows: RosterMan[] }[]; coach: string | null }
// hockey's club record comes as 28-8 with four overtime losses left out: added when the games played say they're missing
function fullRecord(r: Any): string | null {
  const n = (k: string) => Number(arr(r?.stats).find((s) => s.name === k)?.value ?? 0) || 0;
  const said = str(r?.summary), otl = n('otLosses');
  return said && /^\d+-\d+$/.test(said) && otl > 0 && n('gamesPlayed') === n('wins') + n('losses') + otl ? `${said}-${otl}` : said;
}
export function readClub(d: Any): (ClubRow & { record: string | null; standing: string | null; venue: string | null }) | null {
  const t = d?.team;
  if (!t?.id) return null;
  return { id: String(t.id), abbrev: str(t.abbreviation), name: str(t.displayName) ?? '', short: str(t.shortDisplayName ?? t.name), logo: logoOf(t), color: hex(t.color),
    record: fullRecord(arr(t.record?.items).find((r) => r.type === 'total') ?? arr(t.record?.items)[0]), standing: str(t.standingSummary), venue: str(t.franchise?.venue?.fullName) };
}

// ── The polls and the world rankings: college's top 25 and tennis (the UFC's on this feed are years old, so the page has none)
export interface RankRow { pos: number; was: number | null; id: string | null; name: string; abbrev: string | null; logo: string | null; color: string | null; record: string | null; points: string | null }
export function readRankings(d: Any): { name: string; rows: RankRow[] }[] {
  return arr(d?.rankings).map((r) => ({
    name: str(r.shortName ?? r.name) ?? '',
    rows: arr(r.ranks).slice(0, 50).map((x): RankRow => {
      const t = x.team, a = x.athlete;
      return { pos: Number(x.current) || 0, was: Number(x.previous) || null, id: t ? str(t.id) : null, name: str(t ? [t.location, t.name].filter(Boolean).join(' ') || t.displayName : a?.displayName) ?? '', abbrev: str(t?.abbreviation), logo: t ? logoOf(t) : null,
        color: hex(t?.color), record: str(x.recordSummary), points: Number(x.points) > 0 ? Number(x.points).toLocaleString('en-US') : null };
    }).filter((x) => x.name),
  })).filter((r) => r.rows.length);
}

// ── The moves: signings, trades, call-ups, as the league files them
export interface Move { at: string | null; text: string; team: string | null; abbrev: string | null; logo: string | null; color: string | null }
export const readMoves = (d: Any): Move[] => arr(d?.transactions).filter((t) => t.description)
  .map((t) => ({ at: str(t.date), text: String(t.description), team: str(t.team?.displayName), abbrev: str(t.team?.abbreviation), logo: logoOf(t.team), color: hex(t.team?.color) })).slice(0, 80);

// ── Tournaments, race weekends and fight cards: an event, its parts, and in each part a board (golf, a race) or matches
// (tennis, fights)
export interface BoardRow { pos: string | null; name: string; flag: string | null; sub: string | null; value: string | null; cells: string[]; winner: boolean }
export interface MatchSide { name: string; flag: string | null; winner: boolean; record: string | null; lines: string[] }
export interface Match { id: string; at: string | null; state: GameState; detail: string | null; title: string | null; a: MatchSide; b: MatchSide }
export interface EventPart { title: string; at: string | null; state: GameState; detail: string | null; cols: string[]; rows: BoardRow[]; matches: Match[] }
export interface SportEvent { id: string; name: string; at: string | null; end: string | null; state: GameState; detail: string | null; venue: string | null; city: string | null; tv: string[]; link: string | null; parts: EventPart[] }
const SESSIONS: Record<string, string> = { FP1: 'Practice 1', FP2: 'Practice 2', FP3: 'Practice 3', Qual: 'Qualifying', Race: 'Race', SS: 'Sprint qualifying', SR: 'Sprint', Sprint: 'Sprint' };
export function readEvents(d: Any, path: string): SportEvent[] {
  const sport = path.split('/')[0];
  const flagOf = (x: Any) => x?.athlete?.flag?.href ?? x?.team?.flag?.href ?? null;
  const nameOf = (x: Any) => str(x?.athlete?.displayName ?? x?.roster?.shortDisplayName ?? x?.roster?.displayName ?? x?.team?.displayName) ?? '';
  const match = (c: Any, title: string | null): Match | null => {
    const [p, q] = [...arr(c.competitors)].sort((x, y) => (x.order ?? 0) - (y.order ?? 0));
    if (!nameOf(p) || !nameOf(q)) return null;
    const s = (x: Any): MatchSide => ({ name: nameOf(x), flag: flagOf(x), winner: x.winner === true, record: str(arr(x.records)[0]?.summary), lines: arr(x.linescores).map((l) => str(l.displayValue ?? l.value) ?? '') });
    return { id: String(c.id), at: str(c.date ?? c.startDate), state: stateOf(c.status), detail: str(c.status?.type?.shortDetail ?? c.status?.type?.detail), title, a: s(p), b: s(q) };
  };
  return arr(d?.events).map((e): SportEvent => {
    const comps = arr(e.competitions);
    const st = e.status ?? comps[0]?.status;
    let parts: EventPart[] = [];
    if (sport === 'golf') {
      const c = comps[0] ?? {};
      const field = [...arr(c.competitors)].sort((x, y) => (x.order ?? 999) - (y.order ?? 999));
      const toPar = (x: Any) => str(typeof x.score === 'object' ? x.score?.displayValue : x.score);
      const rounds = Math.max(0, ...field.slice(0, 20).map((x) => arr(x.linescores).filter((l) => l.value != null || l.displayValue != null).length));
      const at = field.map(toPar);
      parts = [{ title: 'Leaderboard', at: str(e.date), state: stateOf(st), detail: str(st?.type?.shortDetail ?? st?.type?.detail), cols: Array.from({ length: Math.min(rounds, 5) }, (_, i) => `R${i + 1}`), matches: [],
        rows: field.slice(0, 80).map((x, i) => {
          // everyone level on a score shares the first of their places: T4
          const first = at.indexOf(at[i]), tied = at.filter((v) => v === at[i]).length > 1;
          return { pos: str(x.status?.position?.displayName) ?? (at[i] == null ? null : `${tied ? 'T' : ''}${first + 1}`), name: nameOf(x), flag: flagOf(x), sub: null, value: at[i],
            // a round in play has only its score to par, a finished one its strokes
            cells: arr(x.linescores).slice(0, 5).map((l) => str(l.value != null && Number(l.value) > 50 ? Math.round(l.value) : l.displayValue) ?? ''), winner: x.winner === true || (stateOf(st) === 'post' && first === 0 && !tied && at[i] != null) };
        }).filter((r) => r.name) }];
    } else if (sport === 'racing') {
      parts = comps.map((c): EventPart => ({ title: SESSIONS[c.type?.abbreviation] ?? str(c.type?.text ?? c.type?.abbreviation) ?? 'Race', at: str(c.date), state: stateOf(c.status), detail: str(c.status?.type?.shortDetail ?? c.status?.type?.detail), cols: [], matches: [],
        // the order means a result only once the session is under way; before it, it's the entry list
        rows: stateOf(c.status) === 'pre' ? [] : [...arr(c.competitors)].sort((x, y) => (x.order ?? 99) - (y.order ?? 99)).map((x) => ({ pos: str(x.order), name: nameOf(x), flag: flagOf(x), sub: str(x.vehicle?.manufacturer ?? (x.athlete ? x.team?.displayName : null)), value: null, cells: [], winner: x.winner === true })).filter((r) => r.name) }));
    } else if (sport === 'tennis') {
      const groups = arr(e.groupings).length ? arr(e.groupings).map((g) => ({ name: str(g.grouping?.displayName) ?? '', comps: arr(g.competitions) })) : [{ name: '', comps }];
      // the singles draw first, then the rest
      parts = groups.map((g): EventPart => {
        const matches = g.comps.map((c) => match(c, str(c.round?.displayName ?? arr(c.notes)[0]?.text))).filter((m): m is Match => !!m);
        const rank = (m: Match) => (m.state === 'in' ? 0 : m.state === 'pre' ? 1 : 2);
        matches.sort((x, y) => rank(x) - rank(y) || (rank(x) === 2 ? (y.at ?? '').localeCompare(x.at ?? '') : (x.at ?? '').localeCompare(y.at ?? '')));
        return { title: g.name, at: matches[0]?.at ?? null, state: matches.some((m) => m.state === 'in') ? 'in' : matches.some((m) => m.state === 'pre') ? 'pre' : 'post', detail: null, cols: [], rows: [], matches: matches.slice(0, 40) };
      }).filter((p) => p.matches.length).sort((x, y) => Number(/double/i.test(x.title)) - Number(/double/i.test(y.title)));
    } else {
      // a fight card: the main event is last on ESPN's list and first on ours
      const fights = comps.map((c) => match(c, str(c.type?.text ?? c.type?.abbreviation))).filter((m): m is Match => !!m).reverse();
      parts = fights.length ? [{ title: 'Fight card', at: str(e.date), state: stateOf(st), detail: str(st?.type?.shortDetail), cols: [], rows: [], matches: fights }] : [];
    }
    const venue = arr(comps)[0]?.venue ?? arr(e.venues)[0] ?? e.circuit;
    const states = parts.map((p) => p.state);
    const own = stateOf(st);
    return { id: String(e.id), name: str(e.name ?? e.shortName) ?? '', at: str(e.date), end: str(e.endDate),
      // a race weekend is under way from its first session to its last
      state: sport === 'racing' ? (states.every((s) => s === 'post') && states.length ? 'post' : states.some((s) => s !== 'pre') ? 'in' : 'pre') : own, detail: str(st?.type?.shortDetail ?? st?.type?.detail),
      venue: str(venue?.fullName ?? venue?.displayName), city: str(venue?.address?.city), tv: [...new Set(comps.flatMap((c) => arr(c.broadcasts).flatMap((b) => arr(b.names).map(String))))].slice(0, 3),
      link: webLink(arr(e.links).map((l) => l?.href).find((u) => /^https?:\/\/([a-z0-9-]+\.)*espn\.com\//i.test(String(u ?? '')))), parts };
  });
}

// ── The table: the sport's own columns (hockey had basketball's until 28 December 2026, so no overtime losses and no
// points), by conference as ESPN gives it and by division when it knows them
export interface TableRow { id: string | null; abbrev: string | null; name: string; short: string | null; logo: string | null; color?: string | null; seed: number | null; cells: string[]; note: { text: string; color: string | null } | null }
export interface TableGroup { name: string; rows: TableRow[] }
export interface Table { season: string | null; cols: string[]; groups: TableGroup[]; divisions?: TableGroup[]; overall?: TableGroup[] }
const COLS: Record<string, [string, string][]> = {
  soccer: [['gamesPlayed', 'P'], ['wins', 'W'], ['ties', 'D'], ['losses', 'L'], ['pointsFor', 'GF'], ['pointsAgainst', 'GA'], ['pointDifferential', 'GD'], ['points', 'Pts']],
  football: [['wins', 'W'], ['losses', 'L'], ['ties', 'T'], ['winPercent', 'Pct'], ['pointsFor', 'PF'], ['pointsAgainst', 'PA'], ['pointDifferential', 'Diff'], ['streak', 'Strk'], ['Home', 'Home'], ['Road', 'Away'], ['vs. Div.', 'Div']],
  baseball: [['wins', 'W'], ['losses', 'L'], ['winPercent', 'Pct'], ['gamesBehind', 'GB'], ['pointDifferential', 'Diff'], ['streak', 'Strk'], ['Last Ten Games', 'L10'], ['Home', 'Home'], ['Road', 'Away']],
  basketball: [['wins', 'W'], ['losses', 'L'], ['winPercent', 'Pct'], ['gamesBehind', 'GB'], ['streak', 'Strk'], ['Last Ten Games', 'L10'], ['Home', 'Home'], ['Road', 'Away']],
  hockey: [['gamesPlayed', 'GP'], ['wins', 'W'], ['losses', 'L'], ['otLosses', 'OTL'], ['points', 'Pts'], ['pointDifferential', 'Diff'], ['streak', 'Strk'], ['Last Ten Games', 'L10'], ['Home', 'Home'], ['Road', 'Away']],
  racing: [['championshipPts', 'Pts']],
};
// ESPN has spelled the same number more than one way
const ALSO: Record<string, string[]> = { pointDifferential: ['pointsDiff', 'differential'], otLosses: ['overtimeLosses', 'OTLosses'], 'Last Ten Games': ['lasttengames', 'L10'], Home: ['home'], Road: ['road', 'away'], 'vs. Div.': ['divisionRecord', 'vsdiv'], championshipPts: ['points'] };
// (in that order: hockey carries `differential`, a game's average, beside the season's total)
const stat = (e: Any, k: string) => {
  for (const n of [k, ...(ALSO[k] ?? [])]) { const s = arr(e?.stats).find((x) => x.name === n || x.type === n || x.type === n.toLowerCase()); if (s) return s; }
  return undefined;
};
// hockey's last ten reads "7-3-0, 0 PTS": the points in it are never filled in
const said = (s: Any): string | null => str(s?.displayValue ?? s?.summary)?.replace(/,\s*\d+ PTS$/i, '') ?? null;
export function readTable(d: Any, path: string): Table {
  const sport = path.split('/')[0], soccer = sport === 'soccer';
  // the smallest groups that hold a table, each with the group it sits in (AFC East in the AFC)
  const leaves: { name: string; over: string; season: string | null; entries: Any[] }[] = [];
  const walk = (g: Any, over: string) => {
    const name = str(g.name ?? g.abbreviation) ?? '';
    if (arr(g.standings?.entries).length) leaves.push({ name, over, season: str(g.standings.seasonDisplayName), entries: arr(g.standings.entries) });
    for (const k of arr(g.children)) walk(k, name);
  };
  if (arr(d?.children).length) for (const g of d.children) walk(g, ''); else walk(d ?? {}, '');
  const all = leaves.flatMap((l) => l.entries);
  // a column nobody has a number in isn't drawn
  const cols = (COLS[sport] ?? COLS.basketball).filter(([k]) => all.some((e) => said(stat(e, k))));
  type Rough = TableRow & { pct: number; pts: number; gd: number };
  const num = (e: Any, k: string) => Number(stat(e, k)?.value ?? 0) || 0;
  const row = (e: Any): Rough => {
    const who = e.team ?? e.athlete;
    return { id: str(e.team?.id), abbrev: str(who?.abbreviation), name: str(who?.displayName ?? who?.name) ?? '', short: str(who?.shortDisplayName ?? (e.team ? null : who?.shortName)), logo: e.team ? logoOf(who) : who?.flag?.href ?? null, color: hex(who?.color),
      seed: num(e, soccer || sport === 'racing' ? 'rank' : 'playoffSeed') || null, cells: cols.map(([k]) => said(stat(e, k)) ?? '–'),
      note: e.note?.description ? { text: String(e.note.description), color: str(e.note.color) } : null, pct: num(e, 'winPercent'), pts: num(e, sport === 'racing' ? 'championshipPts' : 'points'), gd: num(e, 'pointDifferential') };
  };
  const byRecord = (a: Rough, b: Rough) => soccer || sport === 'hockey' || sport === 'racing' ? b.pts - a.pts || b.pct - a.pct || b.gd - a.gd : b.pct - a.pct || b.gd - a.gd;
  const clean = (rows: Rough[]): TableRow[] => rows.map(({ pct: _p, pts: _q, gd: _g, ...r }) => r);
  // the season the table itself is from: in winter the feed calls baseball by the season to come
  const season = leaves[0]?.season ?? str(d?.season?.displayName ?? d?.seasons?.[0]?.displayName);
  const labels = cols.map(([, l]) => l);
  const divided = leaves.length > 2 && leaves.every((l) => l.over);
  const rough = leaves.map((l) => ({ ...l, rows: l.entries.map(row) }));
  if (!divided) return { season, cols: labels, groups: rough.map((l) => ({ name: l.name, rows: clean(l.rows.sort((a, b) => (!soccer && a.seed && b.seed ? a.seed - b.seed : byRecord(a, b)))) })) };
  const overs = [...new Set(rough.map((l) => l.over))];
  return { season, cols: labels,
    groups: overs.map((o) => ({ name: o, rows: clean(rough.filter((l) => l.over === o).flatMap((l) => l.rows).sort((a, b) => (a.seed && b.seed ? a.seed - b.seed : byRecord(a, b)))) })),
    divisions: rough.map((l) => ({ name: l.name, rows: clean([...l.rows].sort((a, b) => (a.seed && b.seed && sport !== 'hockey' ? a.seed - b.seed : byRecord(a, b)))).map((r) => ({ ...r, seed: null })) })),
    overall: [{ name: 'Whole league', rows: clean(rough.flatMap((l) => l.rows).sort(byRecord)).map((r) => ({ ...r, seed: null })) }],
  };
}

// ── The leaders worth a page: ESPN lists kickoff yards third for football, and a passer rating off a handful of throws
const SKIP = /kickoff|punt|fumble|quarterback rating|passer rating/i;
export const leaderCat = (name: string) => !SKIP.test(name);
