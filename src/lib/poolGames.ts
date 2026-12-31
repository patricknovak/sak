import { ordinal } from './format.ts';
import { said } from './plainWords.ts';
// The kinds of sports pool a host can start (docs/POOL-TYPES.md §2, migrations 165, 167 and 170), in words: what each is,
// how long it takes, and the scoring presets. The start page and the Host page read the same list.

// 'survivor' is last one standing (its own tables, migration 157): the start page and the host offer it like the rest
export type GameKind = 'series' | 'rank' | 'squares' | 'pickem' | 'survivor' | 'score' | 'bracket' | 'players' | 'props' | 'streak' | 'sweep' | 'wins';
export type PickemPreset = 'classic' | 'confidence';
export type SeriesPreset = 'classic' | 'flat' | 'exact';

export interface PoolEvent {
  competition: string; sport: string; name: string; pack: string | null; stage: string | null;
  open_round: number; open_label: string; next_lock: string | null; final_round: number; final_label: string; final_starts: string | null;
  kinds: GameKind[];
  // win totals' lock, the season's first game (migration 297)
  wins_lock?: string | null;
  // what the sport calls a round ('Matchweek') and a side ('club', 'team'), on an event that comes in rounds of matches
  word?: string;
  club_word?: string;
  // the series a grid of squares can still go on, last round first
  grids?: Grid[];
  // the games a prop sheet can still go on, soonest first (migration 208)
  sheets?: SheetGame[];
  // an NFL week's games a grid of squares can go on (migration 217), apart from the series grids
  game_grids?: SheetGame[];
}
export interface SheetGame { id: number; kickoff: string; game_no: number | null; label: string; home: string; away: string }
export const sheetLabel = (g: SheetGame) => `${g.label}${g.game_no ? ` Game ${g.game_no}` : ''}: ${g.away} at ${g.home}`;
export interface Grid { id: number; round: number; label: string; short: string | null; best_of: number; starts_at: string | null; tbd: boolean; high: string | null; low: string | null;
  // a grid on one week's game: its fixture (the grid's id is the fixture's, negated, so it never meets a series' id)
  fixture?: number }

// a grid's knobs, as the host chooses them
export type SquaresPays = 'innings' | 'quarters' | 'periods' | 'final';
export interface SquaresRules { series: number; size: 5 | 10; cost: number; cap: number; pays: SquaresPays; digits: 'once' | 'each' }
export const SQUARES_DEFAULT: Omit<SquaresRules, 'series'> = { size: 10, cost: 10, cap: 0, pays: 'innings', digits: 'once' };
export const SIZES: { key: 5 | 10; label: string; line: string }[] = [
  { key: 10, label: '10 × 10', line: '100 squares, one digit a side: the classic, for a big group.' },
  { key: 5, label: '5 × 5', line: said('25 squares, two digits a side: better odds each, made for a small group.') },
];
// what a grid can pay on, by sport (migration 200): its periods, or the final score only; the first is the default
export const PAYS: { key: SquaresPays; label: string; line: string; sports: string[] }[] = [
  { key: 'innings', label: '3rd, 6th, final', line: 'Each game pays three times: 25% after the 3rd, 25% after the 6th, 50% on the final score.', sports: ['mlb'] },
  { key: 'quarters', label: 'Every quarter', line: 'Pays four times a game: 20% after the 1st quarter, 20% at the half, 20% after the 3rd quarter and 40% on the final score.', sports: ['nfl', 'nba'] },
  { key: 'periods', label: 'Every period', line: 'Each game pays three times: 25% after the 1st period, 25% after the 2nd, 50% on the final score.', sports: ['nhl'] },
  { key: 'final', label: 'Final score', line: 'Each game pays once, on its final score.', sports: [] },
];
export const paysFor = (sport: string | null | undefined) => PAYS.filter((p) => !p.sports.length || p.sports.includes(sport ?? ''));
// what starts a game, by sport, for the grid's lock line
export const START_WORD: Record<string, string> = { mlb: 'first pitch', nfl: 'kickoff', nhl: 'puck drop', nba: 'tip-off', ncaab: 'tip-off' };

// every grid an event offers: its series, then an NFL week's games, each a series of one
export const eventGrids = (e: PoolEvent): Grid[] => [...(e.grids ?? []), ...(e.game_grids ?? []).map((g) => ({
  id: -g.id, fixture: g.id, round: 0, label: g.label, short: `${g.away} at ${g.home}`, best_of: 1, starts_at: g.kickoff, tbd: false, high: g.home, low: g.away }))];
// what a grid's rules name: its series, or its week's game
export const gridRules = (g: Grid) => (g.fixture ? { fixture: g.fixture } : { series: g.id });
// a week's game as the game picker draws it
export const gridGame = (g: Grid): SheetGame => ({ id: g.id, kickoff: g.starts_at ?? '', game_no: null, label: g.label, home: g.high ?? '', away: g.low ?? '' });
// the grid on an event's last series when it has one, else the first still to come
// an event reaching its final within two weeks (the World Series in its week, a Super Bowl, a Cup final): the pool that
// can't wait, which the start page, the sign-in and a league's home lead with
export const finalSoon = (e: PoolEvent) => !!e.final_starts && Date.parse(e.final_starts) - Date.now() < 14 * 864e5;
// a postseason whose next pick is its final round goes by that round's name ("The World Series" in its week)
export const inFinal = (e: PoolEvent) => !!e.open_round && e.open_round === e.final_round && !!e.grids?.length;
export const finalName = (e: PoolEvent) => `The ${e.final_label.replace(/^The /, '')}`;
export const gridFor = (e: PoolEvent) => { const gs = eventGrids(e); return gs.find((g) => !g.fixture && g.round === e.final_round) ?? gs[0] ?? null; };
export const gridLabel = (g: Grid) => (g.fixture ? `${g.label}: ${g.low} at ${g.high}` : g.high && g.low ? `${g.label}: ${g.high} v ${g.low}` : `${g.label}, matchup to be set`);

export const KINDS: Record<GameKind, { title: string; badge: string; line: string; time: string; emoji: string }> = {
  series: {
    title: 'Pick the series', badge: 'Most popular', emoji: '⚔️',
    line: 'Call each series and how many games it goes, round by round. Later rounds open as their matchups are set.',
    time: 'A minute a round',
  },
  rank: {
    title: 'Rank the teams', badge: 'Easiest', emoji: '📊',
    line: 'Put the clubs in order once. Your top club is worth the most for every game it wins, all the way to the trophy.',
    time: 'One minute, once',
  },
  pickem: {
    title: 'Pick\'em', badge: 'Every week', emoji: '✅',
    line: 'Pick the winner of every match, round by round, or a draw where the sport has them. Each pick locks at its own kick-off, so you can join any week.',
    time: 'Two minutes a round',
  },
  bracket: {
    title: 'The bracket', badge: 'All the way', emoji: '🏆',
    line: 'Pick the winner of every series through to the final, all before the first game. Later rounds are worth more, and a broken bracket can still climb.',
    time: 'Three minutes, once',
  },
  players: {
    title: 'The box pool', badge: 'The hockey pool', emoji: '🏒',
    line: 'Take one player from each box of evenly matched NHL players. Goals and assists count, and a goalie’s wins and shutouts, every night until the pool ends. No draft night needed.',
    time: 'Five minutes, once',
  },
  props: {
    title: said('The prop sheet'), badge: 'One game', emoji: '📋',
    line: 'Eight calls on one game: who wins, the total, the margin, who leads early and at the halfway mark, and more. A point each, settled from the score, no host needed.',
    time: 'One minute, once',
  },
  sweep: {
    title: said('The sweepstake'), badge: 'Pure luck', emoji: '🎩',
    line: 'Everyone in the pool is dealt clubs from the hat at the first game. Nothing to pick: hold the champion and you win it.',
    time: 'No time at all',
  },
  wins: {
    title: 'Win totals', badge: 'The whole season', emoji: '📈',
    line: 'Over or under on every team’s wins this season, called once before the opener. A point for each right call, and they land all season as teams pass their lines or fall short.',
    time: 'Two minutes, once',
  },
  streak: {
    title: 'The daily streak', badge: 'Every day', emoji: '🔥',
    line: 'Pick one winner a day from that day’s games. A right pick adds one to your run, a wrong one starts it again, and a day off breaks nothing. The longest run wins.',
    time: 'Ten seconds a day',
  },
  survivor: {
    title: 'Last one standing', badge: 'Lose once, out', emoji: '🛡️',
    line: 'Pick one winner every round, never the same side twice. Lose once and you’re out; the last one in wins it.',
    time: 'Ten seconds a round',
  },
  score: {
    title: 'Call the score', badge: 'Every match', emoji: '🎯',
    line: said('Call the score of every match, round by round. The exact score is 3 points, the right result 1, and the banker you pick each round counts double.'),
    time: 'Three minutes a round',
  },
  squares: {
    title: 'Squares', badge: 'Pure luck', emoji: '🔲',
    line: 'Claim squares on a grid with coins. The digits are drawn when it fills; the last digit of each side’s score names the winning square at each checkpoint: innings in baseball, quarters in football.',
    time: 'Ten seconds',
  },
};

// every kind in the order the start page lists them, and when one isn't open on an event, why: so a host sees the whole
// menu, not just what today's events happen to offer
export const KIND_ORDER: GameKind[] = ['pickem', 'series', 'bracket', 'survivor', 'score', 'players', 'props', 'squares', 'rank', 'streak', 'wins', 'sweep'];
export const KIND_WHEN: Record<GameKind, string> = {
  pickem: 'On a league played in weeks or matchweeks: the NFL, the Premier League, MLS.',
  series: 'On a postseason played in series: the World Series, the Stanley Cup, the NBA playoffs.',
  bracket: 'Before a postseason’s first round: the NFL playoffs, March Madness, the Stanley Cup.',
  survivor: 'On a league played in rounds, or a tournament of single games.',
  score: 'On a soccer league: the Premier League, MLS.',
  players: 'On the NHL: the regular season, or the playoffs before the first round.',
  props: 'On a single game still to come: a postseason game or an NFL week.',
  squares: 'On a series or a big game still to come: the World Series, the Super Bowl.',
  rank: 'On a postseason before it starts.',
  streak: 'On any event with games still to come.',
  sweep: 'On a postseason, until its round starts.',
  wins: 'On a regular season before its first game: the NBA, until opening night.',
};

export const PRESETS: { key: SeriesPreset; label: string; line: string; points: number[]; length: number[] }[] = [
  { key: 'classic', label: 'Classic', line: 'Later rounds are worth more: 1, 2, 4 and 8 for the winner, plus 1, 1, 2 and 3 for the right length.', points: [1, 2, 4, 8], length: [1, 1, 2, 3] },
  { key: 'flat', label: 'Flat', line: 'Every series counts the same: a point for the winner and a point for the length.', points: [1, 1, 1, 1], length: [1, 1, 1, 1] },
  { key: 'exact', label: 'All or nothing', line: 'MLB.com’s rule: a point only when the winner and the number of games are both right.', points: [1, 1, 1, 1], length: [0, 0, 0, 0] },
];

// a worked example for a preset, from the event's last round: "Your club in 6, and they win in 6: 8 + 3 = 11 points"
// single games (the NFL's playoffs): there is no length to call, so a right winner takes both parts
export function presetExample(p: SeriesPreset, finalLabel: string, finalRound: number, single = false): string {
  const pr = PRESETS.find((x) => x.key === p)!;
  const w = pr.points[finalRound - 1] ?? 1, l = pr.length[finalRound - 1] ?? 0;
  const label = finalLabel.replace(/^(AL|NL) /, '');
  if (single) return `Pick the winner of the ${label}: right, ${p === 'exact' ? w : w + l} ${(p === 'exact' ? w : w + l) === 1 ? 'point' : 'points'}. Later rounds are worth more.`;
  if (p === 'exact') return `Pick a club in 6 in the ${label}: they win in 6, 1 point; they win in 5, nothing.`;
  return `Pick a club in 6 in the ${label}: they win in 6, ${w} + ${l} = ${w + l} points; they win in 7, ${w}.`;
}

export const PICKEM_PRESETS: { key: PickemPreset; label: string; line: string; example: string }[] = [
  { key: 'classic', label: 'Classic', line: 'A point for every right pick. The most points wins.', example: 'Ten games in a round: get seven right, 7 points.' },
  { key: 'confidence', label: 'Confidence', line: 'Number each round\'s picks from 1 up to its number of games, your surest highest. A right pick earns its number.', example: 'Ten games: your surest pick is ×10. Right, 10 points; wrong, nothing, so a long shot goes low.' },
];

// against the spread (migration 283): sports without draws, each pick on the market's line of the moment it is made
export const atsFits = (sport: string | null | undefined) => !!sport && sport !== 'soccer';
export const MISSED_LINE = 'Someone always forgets: a game nobody picked takes the market\u2019s favourite when it starts, with the lowest number still free in Confidence, instead of scoring nothing.';
export const ATS_LINE = said('Each pick takes the market\u2019s line when you make it: the favourite has to win by more than the line, the underdog can lose by less. Landing right on the number is a push, worth nothing.');

// the centre for a competition played in rounds (#/centre/<competition>), by its sport
export const centreName = (sport: string | null | undefined) =>
  ({ nfl: 'NFL centre', nba: 'NBA centre', nhl: 'NHL weeks' } as Record<string, string>)[sport ?? ''] ?? 'Match centre';

// A pool that has played for months has more finished games than open ones (a sheet on every game of a series adds
// up). Wherever a member chooses among a pool's games, the finished ones fold away once there are more than this many:
// the cards on the pool's home, the chips over its Table. The one being read always shows.
export const FOLD_PAST = 2;
export function shownChips<G extends { key: string; status: string }>(games: G[], sel: string, all: boolean): G[] {
  return all || games.filter((g) => g.status === 'done').length <= FOLD_PAST ? games : games.filter((g) => g.status !== 'done' || g.key === sel);
}

// Call the score's three tiles for the member: their place, the season, the matchweek on the page. The exact scores are the
// season's count (the table's second key), so they stand under the season: under the week they read as that week's,
// beside a week worth nothing.
export const scoreTiles = (me: { points: number; week: number; exact: number }, place: number, of: number, gameweek: number): [string, string, string][] => [
  ['Rank', ordinal(place), `of ${of}`],
  ['Season', String(me.points), `${me.exact} spot on`],
  [`MW${gameweek}`, String(me.week), me.week === 1 ? 'point' : 'points'],
];
