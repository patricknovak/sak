// The made-up world in the App Store's pictures (scripts/store-screenshots.mjs, docs/APP-STORE.md §5): two pools and a
// hockey league, with their people, clubs, films and players, all invented. A real league's name, a real event's or a real
// player's in a store picture invites a question about who allowed it. The clubs wear emblems of ours in other colours
// (src/data/crests). Everything is answered in the shapes the database sends.
import { emblem } from '../../src/lib/crestKit.ts';
import { MLB } from '../../src/data/crests/mlb.ts';
import { NBA } from '../../src/data/crests/nba.ts';
import { NFL } from '../../src/data/crests/nfl.ts';
import { NHL } from '../../src/data/crests/nhl.ts';

// a Sunday night in the East, at the time on the clock in Apple's own pictures
export const NOW = new Date('2027-01-18T02:41:00Z');
const MIN = 60e3, H = 60 * MIN, D = 24 * H;
const iso = (ms) => new Date(NOW.getTime() + ms).toISOString();
// a time on the clock in the East, so many days on from that night: games start and questions close on the hour or near it
const on = (day, hour, min = 0) => (day * 24 + hour - 21) * H + (min - 41) * MIN;

// ---- the clubs: letters, name, colour, an emblem of ours and what it is repainted in ----
const CLUBS = [
  ['HAR', 'Harbour Lights', '#0E7C9B', NHL.CAR, { r: '#0E7C9B' }],
  ['VAL', 'Valley Foxes', '#E8641B', NFL.KC, { r: '#E8641B' }],
  ['BAY', 'Bay Orcas', '#1F5FD0', NHL.VAN],
  ['RID', 'Ridge Moose', '#1E7A4C', NHL.MIN],
  ['OLD', 'Old Town Knights', '#B4975A', NHL.VGK],
  ['IRO', 'Iron Works', '#F2A900', NFL.PIT],
  ['SUM', 'Summit Peaks', '#7A2E43', NHL.COL],
  ['RAV', 'Raven Hill', '#5B34B8', NFL.BAL],
  ['PRA', 'Prairie Armadillos', '#2463B8', MLB.TEX],
  ['PIN', 'Pine Stags', '#1F7A3D', NBA.MIL],
  ['TWI', 'Twin Loons', '#0F6E84', NBA.MIN, { n: '#0A2B33', b: '#1C93AD', g: '#F2B134' }],
  ['NOR', 'Northern Bisons', '#1B4FA0', NFL.BUF],
  ['KIN', 'Kingsway Lions', '#C8102E', NFL.DET, { b: '#C8102E', s: '#F1C75B', k: '#2A0409' }],
  ['COA', 'Coast Schooners', '#1F6FB5', NBA.LAC, { r: '#1F6FB5', b: '#3FA7D6' }],
].map(([short, name, color, art, paint], i) => ({ id: i + 1, short, name, color, art: { ...art, pal: { ...art.pal, ...paint } } }));
const byCode = new Map(CLUBS.map((c) => [c.short, c]));
export const clubArt = (short) => { const c = byCode.get(short); return c ? emblem(c.art) : null; };
const club = (short) => { const { id, name, color } = byCode.get(short); return { id, short, name, color, logo: `https://app.superpoolsai.com/made-up/${short}.svg` }; };

// ---- the people ----
export const USER = { id: 'you', aud: 'authenticated', role: 'authenticated', email: 'alex@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };
const seat = (league_id, host = 0) => ([name, color, emoji, gm = name], i) => ({ id: i + 1, league_id, name, abbrev: name.slice(0, 3).toUpperCase(), gm_name: gm, login_email: i ? null : USER.email, user_id: i ? `u${i + 1}` : USER.id, color, emoji, is_commish: i === host, auto_lineup: false, autodraft: false, keepers_submitted: true, auto_mode: 'off', auto_basis: 'proj', role: 'gm', perms: {}, tv: {}, motto: null });
const CREW = [['Alex', '#38bdf8', '🦊'], ['Dana', '#f472b6', '🍿'], ['Maya', '#a78bfa', '🎧'], ['Sam', '#34d399', '🌮'], ['Priya', '#fbbf24', '🌟'], ['Leo', '#f97316', '🎸'], ['Jo', '#22d3ee', '🦉'], ['Uncle Rob', '#94a3b8', '😴']].map(seat(5, 1));
const FAMILY = [['Alex', '#fb7185', '🎬'], ['Dana', '#38bdf8', '🍿'], ['Maya', '#fbbf24', '🎭'], ['Sam', '#34d399', '🍷'], ['Priya', '#a78bfa', '🌟'], ['Leo', '#f97316', '🎟️']].map(seat(6));

// ---- questions with prices, and how each got there ----
const KEYS = 'abcdef';
const ask = (id, league_id, title, category, answers, closes, rule) => ({ id, league_id, title, rule, category, outcomes: answers.map(([label], i) => ({ key: KEYS[i], label })), q: Object.fromEntries(answers.map(([, q], i) => [KEYS[i], q])), b: 50, max_stake: 100, status: 'open', closes_at: iso(closes), winner_key: null, note: null, created_by: 1, pack: null, sort: id, created_at: iso(-12 * D), resolved_at: null });
const priced = (q, b) => { const ks = Object.keys(q), w = ks.map((k) => Math.exp(q[k] / b)), all = w.reduce((a, x) => a + x, 0); return Object.fromEntries(ks.map((k, i) => [k, w[i] / all])); };
// the calls that moved a question from even to where it stands now: the same wander every time the pictures are made
function calls(m, n, seats) {
  let s = m.id * 7919; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  const ks = Object.keys(m.q), sway = Object.fromEntries(ks.map((k) => [k, rnd() * 6.28]));
  return Array.from({ length: n }, (_, i) => {
    const f = (i + 1) / n, q = Object.fromEntries(ks.map((k, j) => [k, m.q[k] * f ** 1.4 + Math.sin(sway[k] + f * (7 + j * 2.3)) * 24 * (1 - f) ** 0.8 + (rnd() - 0.5) * 9 * (1 - f)]));
    const k = ks[Math.floor(rnd() * ks.length)], coins = 10 + Math.floor(rnd() * 9) * 5;
    return { id: m.id * 1000 + i, league_id: m.league_id, market_id: m.id, team_id: 1 + Math.floor(rnd() * seats), outcome: k, shares: coins * 1.9, coins, prices: priced(q, m.b), created_at: iso(-11.6 * D * (1 - f) ** 1.15 - (n - i) * 3 * MIN) };
  }).reverse();
}
const hold = (market_id, team_id, outcome, shares, cost) => ({ market_id, team_id, outcome, shares, cost, paid: 0 });

// ---- messages ----
const chat = (league_id, lines) => lines.map(([team_id, body, ago, more], i) => ({ id: i + 1, league_id, channel: 'general', team_id, body, kind: 'user', meta: null, reply_to: null, deleted: false, edited_at: null, created_at: iso(-ago * MIN), ...more }));

// ---- Sunday Crew: the bracket, the squares, the questions, the table and the talk ----
const LATE = { id: 901, competition: 'made-up', kickoff: iso(on(0, 18, 30)), home_club: club('VAL').id, away_club: club('HAR').id, state: 'live', minute: '4th 6:42', home_score: 20, away_score: 24 };
const FIXTURES = [LATE,
  { id: 902, competition: 'made-up', kickoff: iso(on(0, 19, 30)), home_club: club('RID').id, away_club: club('BAY').id, state: 'live', minute: '3rd 1:15', home_score: 17, away_score: 16 },
  { id: 903, competition: 'made-up', kickoff: iso(on(0, 17, 30)), home_club: club('OLD').id, away_club: club('IRO').id, state: 'final', minute: null, home_score: 13, away_score: 27 }];
const ROOM = { fixtures: FIXTURES, clubs: ['HAR', 'VAL', 'BAY', 'RID', 'OLD', 'IRO'].map(club), table: null, swings: [
  { id: 1, at: iso(-64 * MIN), kind: 'g', fixture: 903, score: [27, 13], state: 'final', minute: null },
  { id: 2, at: iso(-26 * MIN), kind: 't', team: 3, from: 5, to: 4, title: 'Sunday Crew questions' },
  { id: 3, at: iso(-9 * MIN), kind: 'g', fixture: 902, score: [16, 17], state: 'live', minute: '3rd' },
  { id: 4, at: iso(-2 * MIN), kind: 't', team: 1, from: 3, to: 2, title: 'Sunday Crew questions' }] };
const place = (rows, unit) => rows.map(([team_id, score, move, possible = null], i) => ({ team_id, rank: i + 1, score, possible, alive: null, line: unit?.[i] ?? null, move }));
const table = (key, kind, title, link, crown, rows) => { const all = place(rows), mine = all.find((r) => r.team_id === 1); return { key, kind, title, status: 'open', link, members: all.length, crown, mine: { ...mine, behind: all[0].score - mine.score }, rows: all }; };
const SUNDAY_BOARD = { crown: '61', games: [
  table('questions', 'questions', 'Sunday Crew questions', '/questions', true, [[2, 1284, 0], [1, 1251, 1], [5, 1197, -1], [3, 1160, 1], [4, 1112, -1], [6, 1038, 0], [7, 964, 0], [8, 905, 0]]),
  table('62', 'squares', 'Sunday squares', '/picks?g=62', false, [[4, 60, 0], [1, 40, 0], [8, 20, 0], [2, 0, 0], [3, 0, 0], [5, 0, 0], [6, 0, 0], [7, 0, 0]])] };
const SUNDAY_ASKS = [
  ask(1, 5, 'Is Uncle Rob asleep before the final whistle?', 'The couch', [['Yes', 58], ['No', 6]], on(0, 18, 30), 'The host calls it. Eyes closed for a full minute counts.'),
  ask(2, 5, 'Who wins it all?', 'The big one', [['Harbour Lights', 52], ['Iron Works', 40], ['Valley Foxes', 24], ['Bay Orcas', 6]], on(0, 18, 30), 'Settled by the final.'),
  ask(3, 5, 'Which snack runs out first?', 'The couch', [['Wings', 44], ['Nachos', 30], ['The veggie tray', -30]], on(0, 18, 30), 'The host calls it.')];

// eight clubs down to one, each pick on the card
const STARTS = [[6, 16, 30], [6, 20, 15], [7, 15], [7, 18, 30], [14, 15], [14, 18, 30], [21, 18, 30]].map((t) => on(...t)), LOCK = STARTS[0];
const game = (id, round, pos, label, short, points, next, high, low) => ({ id, round, pos, label, short, best_of: 1, points, next, high: high && club(high), low: low && club(low), high_wins: 0, low_wins: 0, winner: null, state: 'scheduled', starts_at: iso(STARTS[pos]) });
const BRACKET = { id: 61, me: 1, kind: 'bracket', title: 'The bracket', status: 'open', winners: null, competition: 'made-up', competition_name: 'The playoffs', words: { cap: 150, score: 'points', start: 'kickoff' },
  rules: { points: { 1: 1, 2: 2, 3: 4 }, preset: 'classic', tiebreak: true, from_round: 1, games_bonus: 0 },
  rounds: [{ label: 'Quarter-finals', round: 1, best_of: 1 }, { label: 'Semi-finals', round: 2, best_of: 1 }, { label: 'Final', round: 3, best_of: 1 }],
  table: CREW.map((t) => ({ team_id: t.id, points: 0, possible: 12, right: 0, exact: 0, picked: 7, tiebreak: null })),
  bracket: { locks_at: iso(LOCK), locked: false, picked: 7, lengths: null, games_bonus: 0, champions: null, tiebreak: { locks_at: iso(LOCK), locked: false, mine: 45, label: 'final' },
    series: [game(1, 1, 0, 'Quarter-finals', 'Quarter-final 1', 1, 5, 'HAR', 'PRA'), game(2, 1, 1, 'Quarter-finals', 'Quarter-final 2', 1, 5, 'VAL', 'RID'), game(3, 1, 2, 'Quarter-finals', 'Quarter-final 3', 1, 6, 'IRO', 'OLD'), game(4, 1, 3, 'Quarter-finals', 'Quarter-final 4', 1, 6, 'SUM', 'BAY'),
      game(5, 2, 4, 'Semi-finals', 'Semi-final 1', 2, 7), game(6, 2, 5, 'Semi-finals', 'Semi-final 2', 2, 7), game(7, 3, 6, 'Final', 'Final', 4, null)],
    mine: { 1: club('HAR').id, 2: club('VAL').id, 3: club('IRO').id, 4: club('BAY').id, 5: club('HAR').id, 6: club('BAY').id, 7: club('HAR').id } } };

// a hundred squares among eight people, the late game on them
const DIGITS = { top: [3, 7, 0, 4, 1, 9, 5, 8, 2, 6], side: [0, 4, 7, 1, 3, 8, 2, 6, 9, 5] };
const at = (top, side) => `sq:${DIGITS.side.indexOf(side % 10)}:${DIGITS.top.indexOf(top % 10)}`;
const OWN = { [at(27, 20)]: 1, [at(24, 20)]: 4, [at(7, 0)]: 4, [at(14, 10)]: 1, [at(17, 20)]: 8, [at(31, 20)]: 5, [at(24, 27)]: 1, [at(24, 23)]: 2 };
const claims = Array.from({ length: 100 }, (_, i) => { const cell = `sq:${Math.floor(i / 10)}:${i % 10}`; return { cell, team_id: OWN[cell] ?? 1 + ((i * 3 + Math.floor(i / 10) * 5) % 8) }; });
const paid = (point, top, side, team_id, coins, ago) => ({ game_no: 1, point, top_runs: top, side_runs: side, cell: at(top, side), paid_cell: at(top, side), team_id, coins, at: iso(-ago * MIN) });
const SQUARES = { id: 62, me: 1, kind: 'squares', title: 'Sunday squares', status: 'open', winners: null, competition: 'made-up', competition_name: 'The big game', words: { cap: 150, score: 'points', start: 'kickoff' }, rules: { from_round: 1 }, rounds: [],
  table: [1, 4, 8, 2, 3, 5, 6, 7].map((team_id, i) => ({ team_id, points: i < 3 ? 20 : 0, possible: 0, right: i < 3 ? 1 : 0, exact: 0, picked: 12, tiebreak: null })),
  squares: { series: { id: 1, label: 'The big game', short: 'The big game', best_of: 1, state: 'live', starts_at: LATE.kickoff, tbd: false, winner: null, top_wins: 0, side_wins: 0 }, top: club('HAR'), side: club('VAL'),
    size: 10, cost: 1, cap: 0, pay_when: 'quarters', digits: 'once', points: [1, 2, 3, 0], weights: [20, 20, 20, 40], words: { start: 'kickoff', score: 'points', period: 'quarter' }, locks_at: LATE.kickoff, locked: true, claimed: 100, pot: 100, claims,
    draw: { seed: 'made-up', at: LATE.kickoff, why: 'full', sets: [DIGITS] },
    games: [{ fixture: LATE.id, game_no: 1, state: 'live', kickoff: LATE.kickoff, top_home: false, top_runs: 24, side_runs: 20, detail: null, innings: [{ n: 1, top: 7, side: 0 }, { n: 2, top: 7, side: 10 }, { n: 3, top: 3, side: 10 }, { n: 4, top: 7, side: 0 }], now: { cell: at(24, 20), to: at(24, 20), team_id: 4 } }],
    pays: [paid(1, 7, 0, 4, 20, 140), paid(2, 14, 10, 1, 20, 95), paid(3, 17, 20, 8, 20, 30)], paid: 60 } };

const SUNDAY_CHAT = chat(5, [
  [2, 'Doors at my place are open. Bring something that isn’t chips.', 214], [4, 'So, chips.', 211], [6, 'I have the Foxes going all the way and I will not be taking questions.', 150],
  [5, 'Leo you had them going all the way last year', 148], [6, 'And I will be right eventually', 147], [8, 'Just resting my eyes', 74],
  [3, 'It is the SECOND quarter', 73], [1, 'My square just hit at the half. Twenty coins, thank you, thank you.', 58], [2, 'Enjoy second place, Alex. The view is good from up here.', 6], [1, 'One field goal and I’m in front again. Not that I’m counting.', 4], [4, 'My square is in front RIGHT NOW', 2]]);
const SUNDAY_LAUGHS = [[8, 8, 1], [8, 8, 2], [8, 8, 5], [7, 7, 1], [7, 7, 4], [7, 7, 6]];

export const SUNDAY = { id: 5, seats: CREW, room: ROOM, watching: [1, 2, 4, 5, 6],
  league: { league_id: 5, id: 5, name: 'Sunday Crew', season: '2026', phase: 'season', format: 'season', features: {} },
  row: { brand: { wordmark: { a: 'SUNDAY', b: 'CREW' }, colors: { gold: '#f7c548' }, coin: { name: 'Supercoins', emoji: '🪙' }, tagline: 'Eight friends, one couch', trophy: 'The Crown', booby: 'The Wooden Spoon', bot: { name: 'Super Pools', emoji: '✨' } }, short_name: 'Sunday Crew', sport: 'nfl', kind: 'predict', slug: 'sunday-crew' },
  tables: { pool_markets: SUNDAY_ASKS, pool_trades: SUNDAY_ASKS.flatMap((m) => calls(m, 24, 8)), pool_positions: [hold(1, 1, 'a', 90, 48), hold(2, 1, 'a', 84, 40), hold(1, 2, 'b', 60, 30), hold(2, 4, 'b', 70, 36), hold(3, 1, 'a', 50, 22)],
    messages: SUNDAY_CHAT, reactions: SUNDAY_LAUGHS.map(([message_id, , team_id]) => ({ message_id, team_id, emoji: message_id === 8 ? '🔥' : '😂' })) },
  rpc: { pool_scoreboard: SUNDAY_BOARD, pool_ahead: { games: [], locks: [], members: 8 },
    pool_leaders: SUNDAY_BOARD.games[0].rows.map((r, i) => ({ team_id: r.team_id, coins: r.score - 260 + i * 18, holdings: 260 - i * 18, worth: r.score, calls: 11 - i, hits: 6 - Math.floor(i / 2), trades: 12 - i })),
    pool_games_list: [{ id: 61, kind: 'bracket', title: 'The bracket', status: 'open', locked: false, to_pick: 0, next_lock: iso(LOCK), from_round: 1, competition: 'made-up', series: null, fixture: null, drawn: null }, { id: 62, kind: 'squares', title: 'Sunday squares', status: 'open', locked: true, to_pick: 0, next_lock: null, competition: 'made-up', series: null, fixture: LATE.id, drawn: true }],
    pool_game_board: (body) => (body?.p_game === 62 ? SQUARES : BRACKET) } };

// the same pool with two of its questions still open, for the screen tall enough to show them under tonight's games
export const SUNDAY_OPEN = { ...SUNDAY, tables: { ...SUNDAY.tables, pool_markets: SUNDAY_ASKS.map((m) => (m.id === 1 ? m : { ...m, closes_at: iso(LOCK) })) } };

// ---- Awards Night: questions about anything, and the ones written for the host ----
const AWARDS_ASKS = [
  ask(11, 6, 'Which film wins the big one?', 'Awards night', [['Paper Lanterns', 66], ['The Long Winter', 44], ['Northbound', 20], ['Salt and Sky', -16]], on(1, 20), 'Settled by the winner read out on the night.'),
  ask(12, 6, 'Does the show run past three hours?', 'The night', [['Yes', 55], ['No', 20]], on(1, 20), 'Timed from the opening to the last speech.')];
const DRAFT = { ok: true, result: { name: 'Awards Night', note: null, questions: [
  { title: 'Which film wins the big one?', outcomes: ['Paper Lanterns', 'The Long Winter', 'Northbound', 'Salt and Sky'], rule: 'Settled by the winner read out on the night.', category: 'The big one', closes_at: iso(on(1, 20)) },
  { title: 'Who falls asleep on the couch first?', outcomes: ['Dad', 'Uncle Rob', 'Grandma', 'Nobody'], rule: 'The host calls it. Eyes closed for a full minute counts.', category: 'The family', closes_at: iso(on(1, 22)) },
  { title: 'Does the show run past three hours?', outcomes: ['Yes', 'No'], rule: 'Timed from the opening to the last speech.', category: 'The night', closes_at: iso(on(1, 20)) },
  { title: 'Does a winner thank their dog?', outcomes: ['Yes', 'No'], rule: 'Any winner, by name.', category: 'The night', closes_at: iso(on(1, 20)) }] } };
export const AWARDS = { id: 6, seats: FAMILY,
  league: { league_id: 6, id: 6, name: 'Awards Night', season: '2026', phase: 'season', format: 'season', features: {} },
  row: { brand: { wordmark: { a: 'AWARDS', b: 'NIGHT' }, colors: { gold: '#fb7185' }, coin: { name: 'Supercoins', emoji: '🪙' }, tagline: 'Awards night with the family', trophy: 'The Crown', booby: 'The Wooden Spoon', bot: { name: 'Super Pools', emoji: '✨' } }, short_name: 'Awards Night', sport: 'nhl', kind: 'predict', slug: 'awards-night' },
  tables: { pool_markets: AWARDS_ASKS, pool_trades: AWARDS_ASKS.flatMap((m) => calls(m, 34, 6)), pool_positions: [hold(11, 1, 'a', 96, 51), hold(11, 2, 'a', 80, 44), hold(11, 3, 'b', 110, 47), hold(11, 5, 'b', 60, 24), hold(11, 4, 'c', 75, 18), hold(11, 6, 'd', 40, 6)] },
  rpc: { pool_scoreboard: { crown: 'questions', games: [table('questions', 'questions', 'Awards Night questions', '/questions', true, [[2, 1284, 2], [1, 1231, 1], [5, 1167, -1], [4, 1090, 0], [3, 1012, -2], [6, 955, 0]])] }, pool_ahead: { games: [], locks: [], members: 6 } },
  fn: { garry: DRAFT } };

// ---- the Pond League: fantasy hockey, a Sunday night with two games on ----
const DAY = '2027-01-17';
const NIGHT = [['HAR', 'RID', on(0, 17), 'OFF', 2, 4, '3', '00:00'], ['TWI', 'KIN', on(0, 19, 30), 'LIVE', 3, 3, '3', '08:14'], ['BAY', 'PIN', on(0, 20), 'LIVE', 1, 4, '2', '02:10'], ['SUM', 'NOR', on(0, 22), 'FUT', null, null, null, null]];
const RINKS = ['HAR', 'RID', 'TWI', 'KIN', 'BAY', 'PIN', 'SUM', 'NOR', 'RAV', 'COA'];
const slate = NIGHT.map(([away, home, at_, state, away_score, home_score, period, clock], i) => ({ id: 2026020701 + i, date: DAY, start_utc: iso(at_), away, home, state, away_score, home_score, period, clock }));
const ahead = Array.from({ length: 14 }, (_, d) => Array.from({ length: [2, 5, 3, 4, 2, 5, 3][d % 7] }, (_, i) => ({ id: 2026020710 + d * 5 + i, date: new Date(Date.parse(`${DAY}T12:00Z`) + (d + 1) * D).toISOString().slice(0, 10),
  start_utc: iso(on(d + 1, 19, (i % 3) * 30)), away: RINKS[(i * 2 + d * 3) % 10], home: RINKS[(i * 2 + d * 3 + 1) % 10], state: 'FUT', away_score: null, home_score: null, period: null, clock: null }))).flat();
const GMS = [['Barn Owls', '#0ea5e9', '🦉', 'Alex'], ['Top Shelf', '#e11d48', '🥅', 'Dana'], ['Lake Effect', '#8b5cf6', '🌨️', 'Maya'], ['Rink Rats', '#059669', '🐀', 'Sam'], ['Morning Skate', '#d97706', '⛸️', 'Priya'], ['Overtime Heroes', '#ea580c', '⏱️', 'Leo'], ['Blue Liners', '#0d9488', '🏒', 'Jo'], ['Snow Angels', '#64748b', '❄️', 'Rob']].map(seat(7));
const FIRST = ['Casey', 'Rowan', 'Quinn', 'Emery', 'Micah', 'Noel', 'Remy', 'Ollie', 'Finn', 'Otis', 'Arlo', 'Hugo', 'Milo', 'Ezra', 'Theo', 'Jules', 'Kit'];
const A = ['North', 'Winter', 'Ash', 'Fair', 'Birch', 'Stone', 'Lark', 'Raven', 'Frost', 'Elm', 'Hazel', 'Thorn', 'Wind', 'Clear'], B = ['wood', 'ridge', 'field', 'brook', 'mere', 'ley', 'ham', 'croft'];
const SPOTS = [['C', 'C', 4.4], ['C', 'C', 3.7], ['LW', 'LW', 3.6], ['LW', 'LW', 3.1], ['RW', 'RW', 3.9], ['RW', 'RW', 3], ['D', 'D', 3.3], ['D', 'D', 2.8], ['D', 'D', 2.5], ['Util', 'C', 2.9], ['G', 'G', 5.6], ['G', 'G', 4.7], ['BN', 'C', 2.2], ['BN', 'D', 1.9]];
let roll = 41; const rnd = () => ((roll = (roll * 48271) % 2147483647) / 2147483647);
const men = GMS.flatMap((t, ti) => SPOTS.map(([slot, pos, rate], i) => {
  const n = ti * 14 + i, name = [FIRST[(n * 5) % 17], A[(i + ti * 3) % 14] + B[(ti + i * 3) % 8]], per = rate * (ti ? 0.88 + rnd() * 0.24 : 1.14), gp = pos === 'G' ? 52 : 80;
  // your own starters all play tonight, and your bench sits: the picture is of a night going well
  const club_ = ti ? (i * 3 + ti * 7) % 10 : slot === 'BN' ? 8 + (i % 2) : (i * 3 + 2) % 8;
  return { slot, team: t.id, p: { id: 100 + n, name: name.join(' '), first: name[0], last_name: name[1], pos, elig: [pos], nhl_team: RINKS[club_], num: 4 + ((n * 7) % 90), headshot: null, last_fp: per * 74, proj: per * gp, proj_gp: gp, rank: n + 1, status: 'active', last_stats: null, injury_note: null, injury_status: null, injury_date: null } };
}));
const round = (x) => Math.round(x * 10) / 10;
const played = men.flatMap(({ p, team }) => { const g = slate.find((x) => (x.home === p.nhl_team || x.away === p.nhl_team) && x.state !== 'FUT'); if (!g) return []; const goal = rnd() < (team === 1 ? 0.55 : 0.3) || p.id < 102, help = rnd() < 0.45, sog = Math.floor(rnd() * 5), keeper = p.pos === 'G';
  return [{ player_id: p.id, game_id: g.id, date: DAY, nhl_team: p.nhl_team, fpts: keeper ? round(2 + rnd() * 6) : round((goal ? 3 : 0) + (help ? 2 : 0) + sog * 0.3), stats: keeper ? { gs: 1, sv: 18 + Math.floor(rnd() * 14), ga: 2, sa: 24 } : { g: goal ? 1 : 0, a: help ? 1 : 0, pts: (goal ? 1 : 0) + (help ? 1 : 0), sog }, updated_at: iso(-MIN) }]; });
const pointsOf = new Map(played.map((x) => [x.player_id, x.fpts]));
const tonight = (id, bench) => round(men.filter((m) => m.team === id && (m.slot === 'BN') === bench).reduce((a, m) => a + (pointsOf.get(m.p.id) ?? 0), 0));
export const POND = { id: 7, seats: GMS,
  league: { league_id: 7, id: 7, name: 'Pond League', season: '2026-27', phase: 'season', format: 'season', features: { live_room: false }, info: {}, season_start: '2026-10-06', season_end: '2027-04-10', max_acquisitions: 30,
    roster: { C: 2, LW: 2, RW: 2, D: 3, Util: 1, G: 2, BN: 4, IR: 2 }, scoring: { skater: { g: 3, a: 2, sog: 0.3 }, goalie: { w: 4, sv: 0.2, ga: -1 } } },
  row: { brand: { wordmark: { a: 'POND', b: 'LEAGUE' }, colors: { gold: '#38bdf8' }, coin: { name: 'Supercoins', emoji: '🪙' }, bot: { name: 'Super Pools', emoji: '✨' } }, short_name: 'Pond', sport: 'pond', kind: 'fantasy', slug: 'pond-league' },
  tables: { sports: { config: { words: { centre: 'Game centre', league: 'Pond' } } }, games: [...slate, ...ahead], league_players: men.map((m) => m.p), league_games: played,
    rosters: men.map((m) => ({ player_id: m.p.id, team_id: m.team, slot: m.slot, acquired: 'draft', acquired_at: '2026-10-01T00:00:00Z', keeper: false, prev_fp: null, pin: null, league_id: 7 })),
    lineup_snapshots: men.filter((m) => pointsOf.has(m.p.id)).map((m) => ({ team_id: m.team, player_id: m.p.id, slot: m.slot, game_id: played.find((x) => x.player_id === m.p.id).game_id })),
    player_season: men.map((m) => ({ player_id: m.p.id, gp: 44, fpts: round((m.p.proj / m.p.proj_gp) * 44), fpts14: round((m.p.proj / m.p.proj_gp) * 7 * (0.7 + rnd() * 0.7)), gp14: 7, totals: {} })),
    pickup_status: { used: 6, allowed: 30 },
    standings: [[1, 1306.3], [3, 1313.4], [6, 1293.1], [2, 1274.4], [5, 1251.2], [4, 1240.3], [7, 1198.4], [8, 1162.2]].map(([team_id, before]) => [team_id, round(before + tonight(team_id, false))]).sort((a, b) => b[1] - a[1]).map(([team_id, points], i) => ({ team_id, points, today: tonight(team_id, false), yesterday: round(14 + rnd() * 16), last7: round(120 + rnd() * 50), games: 430, rank: i + 1, moves: 4 + i, bench: 200 + i * 11, bench_today: tonight(team_id, true), league_id: 7 })) },
  rpc: {},
  // the night's goals, as many a side as its score and none ahead of its clock, each by a man with one on his sheet while there are any
  hub: { scores: { date: DAY, games: slate.map((g) => {
    const count = { away: g.away_score ?? 0, home: g.home_score ?? 0 }, all = count.away + count.home, so = { away: 0, home: 0 };
    const [left, secs] = (g.clock ?? '20:00').split(':').map(Number), gone = (Number(g.period ?? 1) * 20 - left) * 60 - secs;
    const goals = Array.from({ length: all }, (_, i) => {
      const side = so.away / count.away <= so.home / count.home || so.home === count.home ? 'away' : 'home', club_ = g[side];
      const scored = played.filter((x) => x.game_id === g.id && x.nhl_team === club_ && x.stats.g)[so[side]++]; if (!scored) return null;
      const helped = played.filter((x) => x.nhl_team === club_ && x.stats.a && x !== scored), at_ = Math.floor((gone * (i + 1)) / (all + 1)) + ((i * 37) % 60);
      const who = (x) => men.find((m) => m.p.id === x.player_id).p;
      return { period: 1 + Math.floor(at_ / 1200), time: `${String(Math.floor(at_ / 60) % 20).padStart(2, '0')}:${String(at_ % 60).padStart(2, '0')}`, playerId: scored.player_id, name: who(scored).name, team: club_,
        strength: i % 4 === 1 ? 'pp' : 'ev', ...so, assists: helped.slice(i % 2, (i % 2) + 1).map((x) => ({ playerId: x.player_id, name: who(x).name })) };
    });
    return { id: g.id, start: g.start_utc, state: g.state, home: { abbrev: g.home }, away: { abbrev: g.away }, tv: [], goals: goals.filter(Boolean) }; }) } } };
