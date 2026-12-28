// "While you were away" (src/lib/awayCalc.ts): the lines a returning GM is told, from numbers the league keeps
import assert from 'node:assert/strict';
import { awaySpan, awayStory, poolAwayStory } from '../../src/lib/awayCalc.ts';

const now = Date.UTC(2026, 11, 21, 20);
const ago = (h) => new Date(now - h * 3.6e6).toISOString();
assert.deepEqual([36, 60, 24 * 13, 24 * 14, 24 * 30, 24 * 60].map(awaySpan), ['2 days', '3 days', '13 days', '2 weeks', '4 weeks', 'over a month']);
const name = (id) => ({ 1: 'Hip Czechs', 2: 'Blue Liners', 3: 'Net Minders' })[id];
const base = { now, me: 1, teamName: name, days: [], standings: [], moves: [], hurt: [], unread: 0 };
assert.equal(awayStory({ ...base, since: ago(35), unread: 40, hurt: [{ name: 'A' }] }), null, 'a day and a half is not away');
assert.equal(awayStory({ ...base, since: ago(80), unread: 40 }), null, 'one line is not a card');
assert.equal(awayStory({ ...base, since: 'nonsense', unread: 40, hurt: [{ name: 'A' }] }), null);

const days = [
  { team_id: 1, date: '2026-12-18', points: 20 }, { team_id: 1, date: '2026-12-19', points: 31.5 }, { team_id: 1, date: '2026-12-20', points: 8 },
  { team_id: 2, date: '2026-12-18', points: 30 }, { team_id: 2, date: '2026-12-19', points: 30 }, { team_id: 2, date: '2026-12-20', points: 30 },
  { team_id: 3, date: '2026-12-19', points: 12 }];
// a week ago: 1 had 440.5, 2 had 408, 3 had 430: the member led, and Blue Liners went past
const standings = [{ team_id: 2, points: 498, rank: 2 }, { team_id: 1, points: 500, rank: 1 }, { team_id: 3, points: 442, rank: 3 }];
const full = awayStory({ ...base, since: ago(74), days, standings,
  moves: [{ type: 'trade', team_id: 2, note: 'T1' }, { type: 'trade', team_id: 3, note: 'T1' }, { type: 'add', team_id: 2, note: null }, { type: 'drop', team_id: 2, note: null }, { type: 'add', team_id: 1, note: null }, { type: 'draft', team_id: 2, note: null }],
  hurt: [{ name: 'Casey Northwind', part: 'Upper body' }], unread: 23 });
assert.equal(full.span, '3 days');
assert.deepEqual(full.lines.map((l) => l.key), ['nights', 'place', 'hurt', 'moves', 'chat']);
assert.equal(full.lines[0].text, '3 nights went by: 59.5 pts, the 2nd most in the league. Your best was 31.5 pts on Saturday.');
assert.equal(full.lines[1].text, 'You’re still 1st, 2.0 pts clear of Blue Liners.');
assert.equal(full.lines[2].text, 'Casey Northwind went on the injury report (upper body).');
assert.equal(full.lines[3].text, 'A trade and 2 roster moves around the league.', 'one trade however many players, the member’s own moves left out, the draft not a move');
assert.equal(full.lines[3].link, '/trades');
assert.equal(full.lines[4].text, '23 new messages in the chat.');

// a slip, told with who leads; two hurt; moves with no trade have nowhere of their own to open
const slipped = awayStory({ ...base, since: ago(100), days: [{ team_id: 1, date: '2026-12-20', points: 10 }, { team_id: 2, date: '2026-12-20', points: 80 }, { team_id: 3, date: '2026-12-20', points: 70 }], standings: [{ team_id: 2, points: 520, rank: 1 }, { team_id: 1, points: 470, rank: 3 }, { team_id: 3, points: 480, rank: 2 }],
  hurt: [{ name: 'A' }, { name: 'B' }], moves: [{ type: 'add', team_id: 3, note: null }], unread: 1 });
assert.equal(slipped.lines[1].text, 'You slipped 2 places to 3rd, 50.0 pts back of Blue Liners.');
assert.equal(slipped.lines[2].text, '2 of your players went on the injury report: A, B.');
assert.equal(slipped.lines[3].text, 'A roster move around the league.');
assert.equal('link' in slipped.lines[3], false);
assert.equal(slipped.lines[4].text, '1 new message in the chat.');
const climbed = awayStory({ ...base, since: ago(100), days: [{ team_id: 1, date: '2026-12-20', points: 40 }, { team_id: 2, date: '2026-12-20', points: 5 }],
  standings: [{ team_id: 1, points: 300, rank: 1 }, { team_id: 2, points: 290, rank: 2 }], unread: 0 });
assert.equal(climbed.lines[0].text, 'One night went by: 40.0 pts, the most in the league.');
assert.equal(climbed.lines[1].text, 'You climbed a place to 1st, 10.0 pts clear of Blue Liners.');
// a league with no one table says nothing about a place
assert.deepEqual(awayStory({ ...base, since: ago(100), days, unread: 3 }).lines.map((l) => l.key), ['nights', 'chat']);

// a prediction pool: the questions settled and asked, the place against where the phone last saw it, who joined
const pool = { now, since: ago(80), then: null, place: null, settled: [], asked: [], unread: 0 };
const S = (called, right = false) => ({ called, right });
assert.equal(poolAwayStory({ ...pool, since: ago(30), unread: 4, asked: [{ called: false }] }), null);
assert.equal(poolAwayStory({ ...pool, unread: 4 }), null, 'one line is not a card');
const p1 = poolAwayStory({ ...pool, settled: [S(true, true), S(true, false), S(false)], then: { game: 'q', rank: 5, members: 9 }, place: { game: 'q', rank: 3, members: 12 },
  asked: [{ called: false }, { called: true }, { called: false }, { called: false }], unread: 12 });
assert.deepEqual(p1.lines.map((l) => l.key), ['settled', 'place', 'joined', 'asked', 'chat']);
assert.equal(p1.lines[0].text, '3 questions were settled: you called 2 of them and got 1 right.');
assert.equal(p1.lines[0].link, '/questions?tab=settled');
assert.equal(p1.lines[1].text, 'You climbed 2 places to 3rd of 12.');
assert.equal(p1.lines[2].text, '3 more people joined: 12 in the pool now.');
assert.equal(p1.lines[3].text, '4 new questions were asked; 3 still wait for your call.');
const settledText = (rows) => poolAwayStory({ ...pool, settled: rows, unread: 1 }).lines[0].text;
assert.equal(settledText([S(true, true)]), 'One question was settled, and you called it right.');
assert.equal(settledText([S(true, false)]), 'One question was settled, and you called it wrong.');
assert.equal(settledText([S(false)]), 'One question was settled. You hadn’t called it.');
assert.equal(settledText([S(false), S(false)]), '2 questions were settled. You hadn’t called any of them.');
assert.equal(settledText([S(true, true), S(true, true)]), '2 questions were settled: you called every one right.');
assert.equal(settledText([S(true, true), S(true, true), S(true, false)]), '3 questions were settled: you called 2 of 3 right.');
assert.equal(settledText([S(true), S(true)]), '2 questions were settled: you called none of them right.');
assert.equal(settledText([S(true, true), S(false), S(false)]), '3 questions were settled: you called 1 of them and got it right.');
assert.equal(settledText([S(true, true), S(true, true), S(false)]), '3 questions were settled: you called 2 of them and got both right.');
assert.equal(settledText([S(true), S(true), S(false)]), '3 questions were settled: you called 2 of them and got none right.');
const askedText = (rows) => poolAwayStory({ ...pool, asked: rows, unread: 1 }).lines[0].text;
assert.equal(askedText([{ called: false }]), 'One new question was asked, and it’s waiting for your call.');
assert.equal(askedText([{ called: true }]), 'One new question was asked, and you have called it.');
assert.equal(askedText([{ called: true }, { called: true }]), '2 new questions were asked, and you have called them all.');
assert.equal(askedText([{ called: false }, { called: false }]), '2 new questions were asked, and they’re all waiting for your call.');
assert.equal(askedText([{ called: false }, { called: true }]), '2 new questions were asked; 1 still waits for your call.');
// a slip; the same place; another main game or a first visit on this phone says nothing about a place
assert.equal(poolAwayStory({ ...pool, then: { game: 'q', rank: 2, members: 8 }, place: { game: 'q', rank: 3, members: 8 }, unread: 2 }).lines[0].text, 'You slipped a place to 3rd of 8.');
assert.equal(poolAwayStory({ ...pool, then: { game: 'q', rank: 3, members: 8 }, place: { game: 'q', rank: 3, members: 8 }, unread: 2 }).lines[0].text, 'You’re still 3rd of 8.');
// everyone level is not a place: nothing to be still in, and the first real one is neither a climb nor a slip
const LV = { game: 'q', rank: 1, members: 4, level: true };
assert.deepEqual(poolAwayStory({ ...pool, then: LV, place: { ...LV, members: 6 }, unread: 2 }).lines.map((l) => l.key), ['joined', 'chat']);
assert.equal(poolAwayStory({ ...pool, then: LV, place: { game: 'q', rank: 3, members: 4 }, unread: 2 }).lines[0].text, 'You’re 3rd of 4.');
assert.deepEqual(poolAwayStory({ ...pool, then: { game: 'pickem:1', rank: 2, members: 8 }, place: { game: 'q', rank: 3, members: 9 }, unread: 2, asked: [{ called: false }] }).lines.map((l) => l.key), ['asked', 'chat']);
assert.deepEqual(poolAwayStory({ ...pool, place: { game: 'q', rank: 3, members: 9 }, unread: 2, asked: [{ called: false }] }).lines.map((l) => l.key), ['asked', 'chat']);
console.log('away: ok');
