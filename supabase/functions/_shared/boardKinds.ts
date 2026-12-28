// How each kind of game in a pool reads on its table. Plain, and shared, so the Table page, the widget's words
// (glanceCalc.ts, which the app's Worker runs too) and the pool's voice without its model (garry/standin.ts) count a game
// in the same words: weeks survived, calls right, coins won.
export type BoardKind = 'questions' | 'series' | 'rank' | 'squares' | 'pickem' | 'survivor' | 'score' | 'bracket' | 'players' | 'props' | 'props_all' | 'streak' | 'sweep' | 'wins';

// how each kind reads: an icon, what its score counts, and whether the score is coins
export const BOARD_KIND: Record<BoardKind, { icon: string; unit: (n: number) => string; coins?: boolean; blurb: string }> = {
  questions: { icon: '🔮', unit: () => '', coins: true, blurb: 'Net worth: coins in hand plus every call at today’s price.' },
  series: { icon: '⚔️', unit: (n) => (n === 1 ? 'pt' : 'pts'), blurb: 'Points for each series called, more for the length.' },
  rank: { icon: '📊', unit: (n) => (n === 1 ? 'pt' : 'pts'), blurb: 'Every win pays the rank you gave that club.' },
  squares: { icon: '🔲', unit: () => '', coins: true, blurb: 'Coins won by your squares.' },
  pickem: { icon: '✅', unit: (n) => (n === 1 ? 'pt' : 'pts'), blurb: 'Points for every right pick, round by round.' },
  bracket: { icon: '🏆', unit: (n) => (n === 1 ? 'pt' : 'pts'), blurb: 'Points for each right winner, more each round.' },
  props: { icon: '📋', unit: (n) => (n === 1 ? 'call' : 'calls'), blurb: 'Calls right on the game; the closest total breaks a tie.' },
  // every sheet on an event added up (migration 226)
  props_all: { icon: '📋', unit: (n) => (n === 1 ? 'call' : 'calls'), blurb: 'Calls right across every prop sheet on the event; the most sheets won breaks a tie.' },
  players: { icon: '🏒', unit: (n) => (n === 1 ? 'pt' : 'pts'), blurb: 'Goals, assists and goalie wins from one player in each box.' },
  sweep: { icon: '🎩', unit: (n) => (n === 1 ? 'round' : 'rounds'), blurb: 'How far your best club from the hat has gone; the champion\'s holder wins.' },
  wins: { icon: '📈', unit: (n) => (n === 1 ? 'call' : 'calls'), blurb: 'Right calls on the teams’ season wins, over or under their lines.' },
  streak: { icon: '🔥', unit: (n) => (n === 1 ? 'in a row' : 'in a row'), blurb: 'The longest run of right picks, one a day; the run going now breaks a tie.' },
  survivor: { icon: '🛡️', unit: (n) => (n === 1 ? 'week' : 'weeks'), blurb: 'Still in first, then the matchweeks survived.' },
  score: { icon: '🎯', unit: (n) => (n === 1 ? 'pt' : 'pts'), blurb: 'Points for every result and exact score called.' },
};

// a kind this copy of the site doesn't know yet (the database learns kinds before every phone reloads) reads plainly
// instead of breaking the page
export const kindOf = (k: string) => BOARD_KIND[k as BoardKind] ?? { icon: '🏆', unit: (n: number) => (n === 1 ? 'pt' : 'pts'), blurb: 'Ranked by points.' };
