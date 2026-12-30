// What the app says to someone who has just arrived (docs/DEVELOPMENT.md §9.147): what is still to pick and when it locks,
// no place, lead or chance before there is one, which tab a page belongs to, where a reader is on a long page, and a
// league's own colour kept readable.
import assert from 'node:assert/strict';
import { allLevel, chancesTell, firstJob, myChanceTells, nextLock, picksTile, placesIn, waitingOn } from '../../src/lib/poolHero.ts';
import { dockLit, onPage } from '../../src/lib/dockLit.ts';
import { bright, brandShades, contrast } from '../../src/lib/shades.ts';
import { placeAt } from '../../src/lib/places.ts';
import { agoSaid, draftOf } from '../../src/lib/format.ts';
import { draftRounds, rosterOpen, rosterSize } from '../../src/lib/draftRounds.ts';

// ---- a pool's games
const game = (id, kind, to_pick, next_lock, more = {}) => ({ id, kind, title: `Game ${id}`, status: 'open', to_pick, next_lock, ...more });
const pickem = game(1, 'pickem', 16, '2027-01-03T18:00:00Z'), survivor = game(2, 'survivor', 1, '2027-01-02T21:00:00Z');
assert.deepEqual(waitingOn([pickem, survivor]).map((g) => g.id), [2, 1], 'the soonest lock first');
assert.equal(picksTile([pickem, survivor]).text, '17 to go', 'every match of a pick’em, and one for a game picked once a round');
assert.equal(picksTile([game(1, 'pickem', 0, null)]).text, 'All in');
assert.equal(picksTile([game(1, 'pickem', 0, null, { status: 'done' })]).text, 'Done', 'a pool whose games are over has nothing to be in');
assert.deepEqual(waitingOn([game(3, 'bracket', 1, null, { locked: true }), game(4, 'sweep', 1, null), game(5, 'pickem', 3, null, { status: 'done' })]), [], 'a locked bracket, a sweepstake and a finished game ask for nothing');
assert.equal(waitingOn([game(6, 'pickem', 2, null, { locked: true })]).length, 1, 'a pick’em with one round locked still has the rest of it');
assert.deepEqual(waitingOn(null), []);
const now = Date.parse('2027-01-02T22:00:00Z');
assert.equal(nextLock([pickem, survivor], now), Date.parse(pickem.next_lock), 'a lock that has gone by is not the next one');
assert.equal(nextLock([survivor], now), null);
assert.deepEqual(firstJob(pickem), { title: 'Make your picks', left: '16 to pick' });
assert.deepEqual(firstJob(game(7, 'bracket', 1, null)), { title: 'Fill in your bracket', left: '' });

// ---- a place, a lead and a chance to win only once there is one
const row = (rank, score, line = 'Nothing picked yet') => ({ rank, score, line });
const table = (rows, mine = rows[0]) => ({ rows, mine });
assert.ok(allLevel(table([row(1, 0), row(1, 0)])), 'nobody is ahead of anybody');
assert.ok(!allLevel(table([row(1, 2), row(2, 0)])));
assert.ok(!allLevel(table([row(1, 5), row(1, 5)])), 'level on points earned is a tie for first, and says so');
assert.ok(allLevel(table([row(1, 1300), row(1, 1300)]), true), 'coins nobody has spent are no lead');
assert.ok(!allLevel(table([row(1, 1300), row(2, 1000)]), true));
assert.ok(!chancesTell(table([row(1, 0)])), 'a pool of one has no odds');
assert.ok(!chancesTell(table([row(1, 0), row(1, 0, 'No bracket yet')])), 'nor does one where nobody has picked');
assert.ok(chancesTell(table([row(1, 0, '4 of 16 picked'), row(1, 0)])));
assert.ok(!myChanceTells(table([row(1, 0), row(1, 0, '4 of 16 picked')])), 'the member who has picked nothing is told no chance of their own');
assert.ok(myChanceTells(table([row(1, 0, '4 of 16 picked'), row(1, 0)])));
assert.ok(chancesTell(table([row(1, 3), row(2, 0)])), 'points count as playing whatever the line says');

const places = placesIn([{ team_id: 1, points: 9, tiebreak: 4 }, { team_id: 2, points: 9, tiebreak: 2 }, { team_id: 3, points: 9, tiebreak: 2 }, { team_id: 4, points: 1, tiebreak: null }, { team_id: 5, points: 9, tiebreak: null }]);
assert.deepEqual([...places], [[1, 3], [2, 1], [3, 1], [4, 5], [5, 4]], 'the closest tiebreaker first, level on both share a place, no tiebreaker is last of the level ones');
assert.deepEqual([...placesIn([{ team_id: 1, points: 0, tiebreak: null }, { team_id: 2, points: 0, tiebreak: 3 }])], [[1, null], [2, null]], 'no place while nobody has a point');

// ---- which tab a page belongs to
const dock = ['/', '/questions', '/chat', '/table'], more = ['/picks', '/pools', '/fans', '/profile'];
assert.ok(onPage('/', '/') && !onPage('/table', '/'), 'Home is only Home');
assert.equal(dockLit('/table', dock, more, '/'), '/table');
assert.equal(dockLit('/pools', dock, more, '/'), 'more');
assert.equal(dockLit('/q/44', dock, more, '/table'), '/questions', 'a question belongs with the questions');
assert.equal(dockLit('/player/8478402', ['/', '/team', '/chat', '/nhl'], ['/players'], '/'), 'more', 'a player with the players, wherever they are listed');
assert.equal(dockLit('/fans/EDM', dock, more, '/'), 'more');
assert.equal(dockLit('/yahoo', dock, more, '/chat'), '/chat', 'a page no list names stays with the place you came from');
assert.equal(dockLit('/yahoo', dock, more, '/gone'), '/', 'and with Home when that place isn’t in this league’s dock');

// ---- where a reader is on a long page
assert.equal(placeAt([200, 900, 2000], 160), 0, 'the first before any has come up');
assert.equal(placeAt([-900, 150, 1200], 160), 1);
assert.equal(placeAt([-2000, -1100, 400], 160, true), 2, 'the last at the foot of the page, however short it is');
assert.equal(placeAt([-10, Infinity, 90, Infinity], 160), 2, 'a part that isn’t on the page is passed over');
assert.equal(placeAt([Infinity], 160, true), -1);

// ---- a league's colour: SaK's gold and every colour the picker offers stay as they are, one too dark to read is lifted
const GOLD = '#f7c548', night = '#0b1220';
assert.equal(brandShades(GOLD)['--color-gold'], GOLD);
assert.equal(brandShades(GOLD)['--gold-rgb'], '247 197 72');
for (const c of ['#f7c548', '#4cc3ff', '#ff5a6e', '#34d399', '#a78bfa', '#fb923c', '#f472b6', '#e2e8f0']) assert.equal(bright(c), c, `${c} reads as it is`);
for (const c of ['#000000', '#0b1220', '#1e3a8a', '#7f1d1d', '#14532d']) {
  const b = bright(c);
  assert.ok(contrast(b, night) >= 4.5, `${c} is lifted until it reads: ${b} at ${contrast(b, night).toFixed(1)}`);
  assert.ok(contrast(b, night) < 6, 'and no further than it needs');
}
assert.ok(Math.abs(contrast('#ffffff', '#000000') - 21) < 0.01 && contrast('#777777', '#777777') === 1);

// ---- a draft and a time, as someone says them
const noon = new Date(2026, 11, 28, 12).getTime(), on = (d, h) => new Date(2026, 11, d, h).toISOString();
assert.equal(draftOf(null, noon), 'the draft', 'no date: never tonight’s');
assert.equal(draftOf(on(28, 21), noon), 'tonight’s draft');
assert.equal(draftOf(on(29, 0), noon), 'tomorrow’s draft', 'the day it is on, not how many hours away');
assert.equal(draftOf(on(31, 20), noon), 'the draft');
assert.equal(draftOf(on(20, 20), noon), 'the draft', 'one that has gone by');
assert.equal(agoSaid(new Date(noon - 20_000).toISOString(), noon), 'just now');
assert.equal(agoSaid(new Date(noon - 4 * 60_000).toISOString(), noon), '4m ago');
assert.match(agoSaid(new Date(noon - 20 * 86_400_000).toISOString(), noon), /^on /, 'a date is "on" its day, never "Dec 8 ago"');

// ---- how long a league's first draft is (the database's `_draft_rounds`, migration 415)
const ROSTER = { C: 2, D: 3, G: 2, BN: 12, IR: 2, LW: 2, RW: 2, Util: 1 };
assert.equal(rosterSize(ROSTER), 24, 'IR is no place to draft for');
assert.deepEqual([draftRounds(ROSTER, 0, false), draftRounds(ROSTER, 6, false), draftRounds(ROSTER, 6, true)], [24, 24, 18], 'nobody is kept until somebody is on a team');
const D = (status, order_set = false) => ({ status, order_set });
assert.deepEqual([rosterOpen('predraft', D('scheduled')), rosterOpen('predraft', null), rosterOpen('predraft', D('scheduled', true)), rosterOpen('draft', D('live')), rosterOpen('season', D('done'))], [true, true, false, false, false]);

// the chips over a pool's Table: every game until more than two are finished, then the open ones and the one being read
{
  const { FOLD_PAST, shownChips } = await import('../../src/lib/poolGames.ts');
  const G = (key, status = 'open') => ({ key, status });
  const few = [G('a'), G('b', 'done'), G('c', 'done')];
  assert.equal(FOLD_PAST, 2);
  assert.deepEqual(shownChips(few, 'a', false), few, 'two finished games are just shown');
  const many = [G('a'), G('b'), G('c', 'done'), G('d', 'done'), G('e', 'done')];
  assert.deepEqual(shownChips(many, 'a', false).map((g) => g.key), ['a', 'b'], 'past two, the finished ones fold away');
  assert.deepEqual(shownChips(many, 'd', false).map((g) => g.key), ['a', 'b', 'd'], 'the one being read always shows');
  assert.deepEqual(shownChips(many, 'a', true), many, 'and one tap brings them all back');
  const over = [G('c', 'done'), G('d', 'done'), G('e', 'done')];
  assert.deepEqual(shownChips(over, 'e', false).map((g) => g.key), ['e'], 'a pool whose games are all over shows the one it is on');
}

// what a page says about a member is true where it stands, and a card doesn't repeat the heading over it (§9.186)
{
  const { scoreTiles } = await import('../../src/lib/poolGames.ts');
  const { readFileSync } = await import('node:fs');
  // Call the score: three points all season from one exact score, nothing this matchweek
  const tiles = scoreTiles({ points: 3, week: 0, exact: 1 }, 1, 3, 2);
  assert.deepEqual(tiles, [['Rank', '1st', 'of 3'], ['Season', '3', '1 spot on'], ['MW2', '0', 'points']]);
  assert.ok(!/spot on/.test(tiles[2].join(' ')), 'the season\u2019s exact scores are never said under one week');
  assert.equal(scoreTiles({ points: 7, week: 1, exact: 0 }, 12, 40, 31)[2][2], 'point', 'one is one');
  assert.equal(scoreTiles({ points: 7, week: 1, exact: 0 }, 12, 40, 31)[0][1], '12th');
  // the Questions page sorts its cards under their group's heading, so a card there leaves the group out
  const card = readFileSync(new URL('../../src/components/Pool.tsx', import.meta.url), 'utf8');
  const page = readFileSync(new URL('../../src/pages/Pool.tsx', import.meta.url), 'utf8');
  assert.match(card, /\{m\.category && m\.category !== under && /, 'a card under its own heading doesn\u2019t say it again');
  assert.match(page, /<Section key=\{g\} title=\{g\}>[^]{0,220}<MarketCard [^>]*under=\{g\}/, 'and the Questions page tells its cards the heading');
  assert.equal((page.match(/<MarketCard /g) ?? []).length, 3, 'the home\u2019s two lists are not under a group, and keep it');
  assert.equal((page.match(/<MarketCard [^>]*under=/g) ?? []).length, 1);
}

console.log('new person: what the first screens say, places, tabs and a league’s colour all hold');
