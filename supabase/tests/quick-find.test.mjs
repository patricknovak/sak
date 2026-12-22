// Find anything (src/lib/quickFind.ts, docs/DEVELOPMENT.md §9.111): the matching, held here.
import assert from 'node:assert/strict';
import { asksVoice, fold, indexFind, quickFind, withRecent, ASK_MAX, FIND_MAX } from '../../src/lib/quickFind.ts';

assert.equal(fold('Tim Stützle'), 'tim stutzle');
assert.equal(fold("  K'Andre  Miller-Smith "), 'k andre miller smith');

const items = [
  { kind: 'page', key: '/standings', label: 'Standings', words: 'The league' },
  { kind: 'page', key: '/team', label: 'Lineup', words: 'Your team' },
  { kind: 'page', key: '/trades', label: 'Trades', words: 'Your team' },
  { kind: 'page', key: '/league', label: 'League & History', words: 'The league' },
  { kind: 'team', key: '2', label: 'Terry’s Titans', sub: 'GM Terry', words: 'TER' },
  { kind: 'team', key: '1', label: 'The Hip Czechs', sub: 'GM Patrick', words: 'HIP' },
  { kind: 'player', key: '11', label: 'Connor McDavid', sub: 'C · EDM · The Hip Czechs', words: 'Edmonton Oilers', weight: 10 },
  { kind: 'player', key: '12', label: 'Connor Bedard', sub: 'C · CHI · Free agent', words: 'Chicago Blackhawks', weight: 3 },
  { kind: 'player', key: '13', label: 'Tim Stützle', sub: 'C · OTT · Terry’s Titans', words: 'Ottawa Senators', weight: 5 },
  { kind: 'player', key: '14', label: 'Trevor Zegras', sub: 'C · PHI · Free agent', words: 'Philadelphia Flyers', weight: 1 },
  { kind: 'pool', key: 'awards', label: 'Awards Night Crew', sub: 'Questions pool' },
  { kind: 'club', key: 'EDM', label: 'Edmonton Oilers fan zone', words: 'EDM' },
];
const ix = indexFind(items);
const find = (q, max) => quickFind(ix, q, max);
const flat = (q) => find(q).flatMap((g) => g.items.map((i) => i.key));

// nothing typed, nothing found; a word nobody has, nothing found
assert.deepEqual(find(''), []);
assert.deepEqual(find('   '), []);
assert.deepEqual(find('zzzz'), []);

// the start of a name beats the start of a later word, and a GM's own player comes before a free agent
assert.deepEqual(flat('con'), ['11', '12']);
assert.deepEqual(find('con')[0].kind, 'player');
// every word typed has to be there
assert.deepEqual(flat('con mc'), ['11']);
assert.deepEqual(flat('con zeg'), []);
// accents don't matter
assert.deepEqual(flat('stutzle'), ['13']);
// a page by its name first; a team by its GM; a player by his club
assert.equal(find('stand')[0].items[0].key, '/standings');
assert.deepEqual(find('terry').map((g) => g.kind), ['team', 'player']);
assert.deepEqual(flat('ottawa'), ['13']);
// "tr" starts Trades and Trevor: the page's group comes first on a tie, and "tr" inside "Patrick" or "Stützle" doesn't count
assert.deepEqual(find('tr').map((g) => [g.kind, g.items.map((i) => i.key)]), [['page', ['/trades']], ['player', ['14']]]);
// a club by its short name; "edm" finds the fan zone ahead of the player it's only a club for
assert.deepEqual(find('edm').map((g) => g.kind), ['club', 'player']);
// a pool by any word of its name
assert.deepEqual(flat('night'), ['awards']);
// "league" is a page by name and two more by the group they're under: the named one first
assert.equal(find('league')[0].items[0].key, '/league');

// a pool's question by any word in it, the open one ahead of the settled one
const qs = indexFind([
  { kind: 'page', key: '/questions', label: 'Questions' },
  { kind: 'question', key: '7', label: 'Who wins Best Actor?', sub: 'Film · Settled', weight: 1 },
  { kind: 'question', key: '8', label: 'Who wins Best Actress?', sub: 'Film · Open', weight: 8 },
  { kind: 'question', key: '9', label: 'Does the show run past three hours?', sub: 'The night · Open', weight: 8 },
]);
assert.deepEqual(quickFind(qs, 'best act').flatMap((g) => g.items.map((i) => i.key)), ['8', '7']);
assert.deepEqual(quickFind(qs, 'three hours').flatMap((g) => g.items.map((i) => i.key)), ['9']);
assert.deepEqual(quickFind(qs, 'quest').map((g) => g.kind), ['page']);
// "open" is found in what a question is, not its name: every open one, none of the settled
assert.deepEqual(quickFind(qs, 'open').flatMap((g) => g.items.map((i) => i.key)).sort(), ['8', '9']);

// each kind keeps to its few
const many = indexFind(Array.from({ length: 40 }, (_, i) => ({ kind: 'player', key: String(i), label: `Alex Player${i}`, weight: i % 10 })));
assert.equal(quickFind(many, 'alex')[0].items.length, FIND_MAX.player);
assert.equal(quickFind(many, 'alex', { player: 3 })[0].items.length, 3);
// and the better ones are the ones kept
assert.ok(quickFind(many, 'alex')[0].items.every((i) => i.weight >= 8));

// the last few picks: newest first, never twice, never more than five
let r = [];
for (const k of ['a', 'b', 'c', 'a', 'd', 'e', 'f']) r = withRecent(r, { kind: 'page', key: k, label: k });
assert.deepEqual(r.map((x) => x.key), ['f', 'e', 'd', 'a', 'c']);

// a question for the voice, or the name of something
assert.equal(asksVoice('who should I start tonight?'), 'who should I start tonight?');
assert.equal(asksVoice('  should   I trade McDavid  '), 'should I trade McDavid');
assert.equal(asksVoice('trade McDavid?'), 'trade McDavid?');
assert.equal(asksVoice('best pickup this week'), 'best pickup this week');
assert.equal(asksVoice('is McDavid hurt'), 'is McDavid hurt');
for (const name of ['connor mcdavid', 'mcdavid', 'trade finder', 'the hip czechs', 'james van riemsdyk', 'a b c', 'standings', 'who', 'is mcdavid', '?', 'why?', '', '   ']) assert.equal(asksVoice(name), null, name);
assert.equal(asksVoice(`is ${'x'.repeat(400)} any good?`).length, ASK_MAX);

console.log('quick find: ok');
