// A past season of another league, put right before anybody reads it (28 December 2026, docs/DEVELOPMENT.md §9.151). ESPN's
// old tables carry a club's record truly and three other things loosely, and the fan zones' history drew them as they came:
// the Chiefs were fourth in their division at 14-2, "lost the Super Bowl" in a spring they went out in the conference
// championship, and won one in a season they missed the playoffs.
//   the place in the division   the clubs come in no fixed order (the NBA's never, the NFL's with the best club last), so
//                               the place is worked out: the better record, then the seed, then the order they came in
//   the seed                    before 2014 the NFL's number isn't one: a season keeps its seeds only when every
//                               conference's run 1, 2, 3... with nobody missing
//   the spring                  a club's postseason record is kept only when a club can have it (the NFL's is over at one
//                               loss and four wins), and only the two that played the final reach it
// The NFL's round is its wins, one round later for a club that had the bye: the first seeds where the seeds are true, and
// the settled list below for the seasons before (supabase/tests/sport-seasons.test.mjs). Pure.

export interface Spring { w: number; l: number; round: number; won: boolean }
export interface SeasonRow {
  team: string; w: number; l: number; d: number; pf: number; pa: number;
  seed: number | null; div: string | null; divRank: number | null; conf: string | null; po: Spring | null;
}

// who sat out the first round, two clubs a conference, in the seasons whose seeds ESPN doesn't have
const BYES: Record<number, string> = {
  2002: 'LV TEN PHI TB', 2003: 'NE KC PHI LAR', 2004: 'PIT NE PHI ATL', 2005: 'IND DEN SEA CHI', 2006: 'LAC BAL CHI NO', 2007: 'NE IND DAL GB',
  2008: 'TEN PIT NYG CAR', 2009: 'IND LAC NO MIN', 2010: 'NE PIT ATL CHI', 2011: 'NE BAL GB SF', 2012: 'DEN NE ATL SF', 2013: 'DEN NE SEA CAR',
};

const share = (r: SeasonRow) => (r.w + r.d / 2) / Math.max(1, r.w + r.l + r.d);
const groups = <T extends SeasonRow>(rows: T[], key: 'conf' | 'div') => {
  const m = new Map<string | null, T[]>();
  for (const r of rows) m.set(r[key], [...(m.get(r[key]) ?? []), r]);
  return [...m];
};
// a record a club can bring out of one spring: the NBA's rounds are all best of seven
const couldBe = (sport: string, po: { w: number; l: number }) =>
  sport === 'football' ? po.w <= 4 && po.l <= 1 : po.w <= 16 && po.l <= 13 && po.w + po.l >= 4;

// the season's rows, each with a place, a seed and a spring that are true, or none; `code` is a club's own (KC) from ESPN's id
export function rightSeason<T extends SeasonRow>(sport: string, year: number, rows: T[], champ: string | null, runner: string | null, code: (team: string) => string | undefined): T[] {
  if (sport === 'soccer') return rows;   // the table's own places are the season
  const seeded = groups(rows, 'conf').every(([, c]) => c.map((r) => r.seed ?? 0).sort((a, b) => a - b).every((s, i) => s === i + 1));
  const place = new Map<T, number>();
  for (const [div, d] of groups(rows, 'div')) {
    if (div != null) [...d].sort((a, b) => share(b) - share(a) || (seeded ? a.seed! - b.seed! : (a.divRank ?? 99) - (b.divRank ?? 99))).forEach((r, i) => place.set(r, i + 1));
  }
  const settled = BYES[year]?.split(' ');
  const bye = (r: T) => (seeded ? r.seed! <= (year >= 2020 ? 1 : 2) : !!settled?.includes(code(r.team) ?? ''));
  const spring = (r: T): Spring | null => {
    if (!r.po || !couldBe(sport, r.po)) return null;
    if (sport !== 'football') return r.po;
    const won = r.team === champ;
    return { ...r.po, won, round: won ? 5 : r.team === runner ? 4 : Math.min(3, (bye(r) ? 2 : 1) + r.po.w) };
  };
  return rows.map((r) => ({ ...r, seed: seeded ? r.seed : null, divRank: place.get(r) ?? null, po: spring(r) }));
}
