// The voice without its model (28 December 2026, docs/DEVELOPMENT.md §9.160): the account behind it ran out of credits, and
// a prediction pool would have been answered with goalies, keepers and trade deadlines. A pool answers from its own board
// now, and a fantasy league's stock answers go by its own voice's name and its own rules.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { howTo, scoredBy, standIn, whenWords } from '../functions/garry/standin.ts';
import { answer } from '../functions/garry/answer.ts';

const now = Date.parse('2026-12-30T01:10:00Z');   // Tuesday 29 December, 8:10 in the evening, Eastern
const names = new Map([[1, 'Priya'], [2, 'Sam'], [3, 'Jo'], [4, 'Will'], [5, 'Ana']]);
const board = {
  open_questions: [
    { question: 'Who wins the Winter Classic?', closes_at_utc: '2027-01-01T18:00:00Z', prices: { Boston: '55%', 'New York': '45%' }, callers: 2, askers_call: [] },
    { question: 'Do Taylor and Jordan say yes at the altar?', closes_at_utc: '2026-12-30T02:00:00Z', prices: { Yes: '62%', No: '38%' }, callers: 3, askers_call: ['Yes'] },
    { question: 'How many couples make it to the reunion?', closes_at_utc: '2027-01-14T01:00:00Z', prices: { None: '5%', One: '20%', Two: '45%', Three: '20%', 'Four or more': '10%' }, callers: 1, askers_call: [] },
  ],
  closed_waiting_on_the_host: [{ question: 'Does Alex meet the parents?', askers_call: ['No'] }],
  settled_lately: [
    { question: 'Who gets the first proposal?', answer: 'Taylor', called_it: ['Sam', 'Ana'], askers_call: ['Taylor'] },
    { question: 'Is there a walk out?', answer: 'No', called_it: [], askers_call: ['Yes'] },
  ],
  picks_that_lock_next_3_days: [{ game: 'Weekly pick’em', round: 'Week 17', locks_at_utc: '2027-01-01T01:15:00Z', still_to_pick: ['Ana', 'Jo'], of: 5 }],
  games_on_the_pools_events_next_3_days: [{ match: 'Boston at New York', event: 'NFL', at_utc: '2027-01-01T01:15:00Z' }],
};
const games = [
  { kind: 'pickem', title: 'Weekly pick’em', status: 'open', link: '/picks?g=4', rows: [{ team_id: 3, rank: 1, score: 34, line: '34 right from 51 picked' }, { team_id: 1, rank: 2, score: 30, line: '30 right from 51 picked' },
    { team_id: 2, rank: 2, score: 30, line: '30 right from 50 picked' }, { team_id: 4, rank: 4, score: 12, line: '12 right from 20 picked' }, { team_id: 5, rank: 5, score: 1, line: '1 right from 3 picked' }] },
  { kind: 'questions', title: 'The questions', status: 'open', link: '/questions', crown: true, rows: [{ team_id: 1, rank: 1, score: 1240.4, line: '3 of 5 called right' }, { team_id: 2, rank: 2, score: 1180, line: '2 of 5 called right' },
    { team_id: 4, rank: 3, score: 1000, line: 'No settled calls yet' }, { team_id: 5, rank: 4, score: 905, line: '1 of 2 called right' }, { team_id: 3, rank: 5, score: 820, line: '1 of 4 called right' }] },
  { kind: 'survivor', title: 'Last one standing', status: 'open', link: '/survivor', rows: [{ team_id: 3, rank: 1, score: 3, alive: true, line: 'Still in' }, { team_id: 1, rank: 1, score: 3, alive: true, line: 'Still in' },
    { team_id: 2, rank: 3, score: 2, alive: false, line: 'Out in week 3' }] },
];
const said = [];
const ask = (text, asker = 5, over = {}) => { const r = standIn({ text, bot: 'Vee', coin: 'Supercoins', asker, names, board, games, now, choose: (x) => x[0], ...over }); said.push(r.text); return r; };

// every question the chat hands a pool's member to tap has an answer
const offered = [...readFileSync(new URL('../../src/components/ChatPanel.tsx', import.meta.url), 'utf8').match(/const ASK_POOL = \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
assert.ok(offered.length >= 6, 'the chat still offers a pool its questions');
for (const q of [...offered, 'Roast Sam']) assert.ok(!['unknown', 'hello', 'sorry'].includes(ask(q).topic), `"${q}" has no answer`);

// the table: the main game first, who leads, who is next, and where the one asking stands
assert.equal(ask('Who’s winning?').text, 'Priya leads The questions with 1,240 Supercoins, then Sam with 1,180. You are 4th of 5 with 905 (1 of 2 called right). Jo leads Weekly pick’em with 34 pts; you are 5th with 1. Last one standing: 2 of 3 still in (Jo and Priya). 👉 #/standings');
assert.match(ask('who’s winning?', 1).text, /^You lead The questions with 1,240 Supercoins, and Sam is next with 1,180\./);
assert.match(ask('Vee, where am I in the table?').text, /You are 4th of 5/);
assert.match(ask('where is Sam?').text, /Sam is 2nd of 5 with 1,180 \(2 of 5 called right\)/);
assert.equal(ask('how is the pick’em going for me').text, 'Jo leads Weekly pick’em with 34 pts, then Priya with 30. You are 5th of 5 with 1 (1 right from 3 picked). 👉 #/standings');
assert.equal(ask('who is still in the last one standing?').text, 'Last one standing: 2 of 3 still in (Jo and Priya). 👉 #/standings');
// nobody is ahead before anybody is
assert.match(ask('who’s winning?', 5, { games: [{ ...games[1], rows: games[1].rows.map((r) => ({ ...r, rank: 1, score: 1000 })) }] }).text, /^Nobody is ahead in The questions yet: all 5 of you are level\./);
// two at the top share it
assert.match(ask('who’s winning?', 2, { games: [{ ...games[0], rows: [{ team_id: 1, rank: 1, score: 12 }, { team_id: 2, rank: 1, score: 12 }, { team_id: 3, rank: 3, score: 1 }] }] }).text, /^Priya and you share the lead in Weekly pick’em with 12 pts\./);
// a game that is over has a winner, and is left out of "who's winning?" while another is going
const past = games.map((g) => (g.kind === 'questions' ? g : { ...g, status: 'done' }));
assert.ok(!/pick’em|standing:/.test(ask('Who’s winning?', 5, { games: past }).text));
assert.match(ask('who won the pick’em?', 5, { games: past }).text, /^Jo won Weekly pick’em with 34 pts, then Priya with 30\./);
assert.equal(ask('how did the last one standing go', 5, { games: past }).text, 'Last one standing is over: Jo and Priya won it. 👉 #/standings');

// a question on the board, by the words of it, open or settled
assert.equal(ask('will Taylor say yes?').text, 'The pool has “Do Taylor and Jordan say yes at the altar?” at Yes 62% and No 38%. It closes tonight at 9 pm ET, and you called Yes. 👉 #/questions');
assert.match(ask('what are the chances in the winter classic').text, /Boston 55% and New York 45%\. It closes Friday at 1 pm ET, and you haven’t called it\./);
assert.equal(ask('did I get the walk out one?').text, '“Is there a walk out?” is settled: No, and nobody called it. You said Yes. 👉 #/questions');
assert.equal(ask('does Alex meet the parents').text, '“Does Alex meet the parents?” is closed and waits on the host’s answer. 👉 #/questions');
// "how many coins" is about the coins, not about how many couples
assert.equal(ask('how many coins do I have').topic, 'standings');

// what is next, and whether they are done
assert.match(ask('What closes next?').text, /^“Do Taylor and Jordan say yes at the altar\?” closes tonight at 9 pm ET, and you called Yes\. Weekly pick’em \(Week 17\) locks Thursday at 8:15 pm ET, and you still have picks to make\. You have 2 of 3 open questions still to call\./);
assert.match(ask('am I done for tonight?').text, /^Not quite\. Weekly pick’em \(Week 17\) locks Thursday/);
assert.match(ask('do I still have picks to make?').text, /^Yes\. Weekly pick’em/);
assert.equal(ask('am I done?', 1, { board: { ...board, open_questions: [board.open_questions[1], board.open_questions[2]] } }).text, 'You are all set for the next few days. Still to call after that: “How many couples make it to the reunion?”, which closes January 13 at 8 pm ET. 👉 #/questions');
assert.equal(ask('who hasn’t picked yet?').text, 'Still to pick in Weekly pick’em (Week 17): you and Jo. It locks Thursday at 8:15 pm ET. 👉 #/picks');
assert.equal(ask('what games are on tonight').text, 'Boston at New York, Thursday at 8:15 pm ET. 👉 #/picks');
assert.match(ask('What did I miss?').text, /^“Who gets the first proposal\?” was Taylor \(called by Sam and you\)\. “Is there a walk out\?” was No \(nobody called it\)\. “Do Taylor/);

// their own calls
assert.equal(ask('How are my calls doing?').text, 'You have one call open: Yes at 62% on “Do Taylor and Jordan say yes at the altar?”. Of the last 2 to settle you got 1: Taylor on “Who gets the first proposal?”, but “Is there a walk out?” was No. Weekly pick’em: 1 right from 3 picked. 👉 #/questions');

// a name that is also a word is a member only where it is written as one
assert.equal(ask('will it rain tonight?').topic, 'unknown');
assert.match(ask('is Will ahead of me?').text, /Will is 3rd of 5/);
assert.match(ask('Roast Will').text, /^@Will, 3rd of 5 in The questions with 1,000 Supercoins\./);
assert.match(ask('Trash talk the leader').text, /^@Priya, 1st of 5/);
// the leader is somebody else where the lead is shared
assert.match(ask('Trash talk the leader', 1, { games: [{ ...games[0], rows: [{ team_id: 1, rank: 1, score: 12 }, { team_id: 2, rank: 1, score: 12 }, { team_id: 3, rank: 3, score: 1 }] }] }).text, /^@Sam, 1st of 3/);
assert.match(ask('Roast me').text, /^@Ana, 4th of 5/);

// what it can't answer it says so, and guesses at nothing
for (const q of ['What’s the meaning of life?', 'delete my account', 'what’s the best place to eat', 'I need to go to bed']) assert.equal(ask(q).topic, 'unknown', q);
assert.equal(ask('you are useless').topic, 'sorry');

// a pool on games alone has no coins to spend, and nobody is told its table is net worth
const plainPool = { games: [games[0]], board: { open_questions: [], settled_lately: [], closed_waiting_on_the_host: [] } };
assert.equal(ask('How does the pool score?', 5, plainPool).text, 'Weekly pick’em. Points for every right pick, round by round. 👉 #/standings');
assert.match(ask('how do I make my picks?', 5, plainPool).text, /^Open the game, make your picks and save them\./);
assert.ok(!/coin/i.test(JSON.stringify(howTo(false))) && /coin/i.test(JSON.stringify(howTo(true))));
assert.deepEqual(scoredBy([games[1]]), ['The questions. Net worth: coins in hand plus every call at today’s price.']);
// and one that has only just opened still has something true to say to every one of them
for (const q of offered) assert.ok(ask(q, 1, { names: new Map([[1, 'Priya']]), games: [], board: { open_questions: [], settled_lately: [], closed_waiting_on_the_host: [] } }).text.length > 10, q);

// times as the pool says them
assert.deepEqual(['2026-12-30T02:00:00Z', '2026-12-29T18:00:00Z', '2026-12-30T17:05:00Z', '2027-01-01T18:00:00Z', '2027-01-14T01:00:00Z'].map((t) => whenWords(t, now)),
  ['tonight at 9 pm ET', 'today at 1 pm ET', 'tomorrow at 12:05 pm ET', 'Friday at 1 pm ET', 'January 13 at 8 pm ET']);

// none of it is hockey's, none of it is a wager's word, and every page it points at is one
const pages = readFileSync(new URL('../../src/lib/pages.tsx', import.meta.url), 'utf8');
for (const t of said) {
  assert.ok(!/\b(goalies?|keepers?|lineups?|drafts?|trades?|puck|rosters?|waivers?|NHL|GMs?)\b/i.test(t), t);
  assert.ok(!/\b(bets?|betting|wagers?|gambl\w*|odds|stakes?|jackpot)\b|—|!/i.test(t), t);
  for (const [, to] of t.matchAll(/👉 #(\/[a-z]+)/g)) assert.ok(pages.includes(`page('${to}'`), `${to} is not a page`);
}

// ─────────────── a fantasy league's own answers ───────────────
// a stand-in database: every read answers with the rows named here, whatever is asked of it
const db = (league, bot) => {
  const rows = { league: [league], teams: [{ id: 1, name: 'North Stars', gm_name: 'Kim' }], standings: [], playoff_standings: [] };
  const reads = (d) => new Proxy({}, { get: (_t, k) => (k === 'then' ? (ok) => ok({ data: d }) : k === 'single' || k === 'maybeSingle' ? async () => ({ data: d[0] ?? null }) : () => reads(d)) });
  return { from: (t) => reads(rows[t] ?? []), rpc: async () => ({ data: '2026-12-29' }), brand: { bot: { name: bot }, coin: { name: 'Supercoins' }, booby: 'The Wooden Spoon' }, league: { short_name: 'NSL' } };
};
const fresh = { keepers: 0, top_scorer_rule: false, max_acquisitions: 10, playoff_bonus_acq: 3, format: 'season', features: {}, trade_deadline: '2027-03-05T20:00:00Z', season: '2026-27' };
const rules = (await answer(db(fresh, 'Vee'), 'what are the rules', 1, { plain: true })).text;
assert.ok(!/Keep|three separate races/.test(rules) && /10 free pickups/.test(rules) && /season-long total/.test(rules), rules);
const sak = (await answer(db({ ...fresh, keepers: 6, top_scorer_rule: true, features: { money: true } }, 'Garry'), 'what are the rules', 1, { plain: true })).text;
assert.ok(/^Keep 6 \(not your top scorer\), 10 free pickups \(\+3 in the playoffs, trade for more\)/.test(sak) && /three separate races/.test(sak), sak);
// its voice goes by its own name
for (let i = 0; i < 60; i++) assert.ok(!/Garry/.test((await answer(db(fresh, 'Vee'), 'what are the rules', 1)).text));

console.log('the voice without its model: ok');
