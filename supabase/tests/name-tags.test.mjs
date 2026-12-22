// Players named in the chat (src/lib/nameTags.ts, docs/DEVELOPMENT.md §9.113): what is a name and what is left alone.
import assert from 'node:assert/strict';
import { foldSame, nameIndex, tagNames } from '../../src/lib/nameTags.ts';

assert.equal(foldSame('Tim Stützle’s'), "tim stutzle's");
assert.equal(foldSame('Stützle').length, 'Stützle'.length);

const P = (id, name, rostered = true, rank = id) => ({ id, name, last: name.split(' ').slice(1).join(' '), rostered, rank });
const ix = nameIndex([
  P(1, 'Connor McDavid'), P(2, 'Tim Stützle'), P(3, 'Brayden Point'), P(4, 'Troy Terry'), P(5, 'Jack Hughes'), P(6, 'Quinn Hughes'),
  P(7, 'James van Riemsdyk'), P(8, 'Elias Pettersson'), P(9, 'Elias Pettersson', false, 380), P(10, 'J.T. Miller'), P(11, 'Ryan O’Reilly'),
  P(12, 'Sebastian Aho', false, 20), P(13, 'Sebastian Aho', false, 390), P(14, 'Owen Power'), P(15, 'Nick Paul'), P(16, 'Leon Draisaitl'),
  P(17, 'Cale Makar'), P(18, 'Mo'), P(19, 'Artem Zub'), P(20, 'Kyle Connor'),
], ['Terry', 'Sam Jones', 'The Hip Czechs']);
const tags = (t) => tagNames(t, ix).filter((p) => p.id != null).map((p) => [p.text, p.id]);
const whole = (t) => tagNames(t, ix).map((p) => p.text).join('');

// a last name with its capital, a full name in any case, and the sentence comes back whole
assert.deepEqual(tags('McDavid is carrying that team'), [['McDavid', 1]]);
assert.deepEqual(tags('connor mcdavid is carrying that team'), [['connor mcdavid', 1]]);
assert.deepEqual(tags('Trade you Draisaitl for Makar and a first?'), [['Draisaitl', 16], ['Makar', 17]]);
for (const t of ['McDavid is carrying that team', 'x Connor McDavid, y', 'Stützle’s night. Makar.', '🏒 Makar 🏒']) assert.equal(whole(t), t);
// without the capital a last name is just a word
assert.deepEqual(tags('mcdavid is carrying that team'), []);
// accents don't matter, and a possessive or a full stop stays outside the name
assert.deepEqual(tags('Stutzle had three'), [['Stutzle', 2]]);
assert.deepEqual(tags('That was Stützle’s night.'), [['Stützle', 2]]);
assert.deepEqual(tags("McDavid's line. Then Makar."), [['McDavid', 1], ['Makar', 17]]);
// a last name that is also a word needs the first name
assert.deepEqual(tags('Point taken. Power play goal.'), []);
assert.deepEqual(tags('Brayden Point had two points'), [['Brayden Point', 3]]);
assert.deepEqual(tags('Owen Power on the power play'), [['Owen Power', 14]]);
// a GM called Terry is not Troy Terry, and Paul is somebody's first name
assert.deepEqual(tags('Terry fleeced me again'), []);
assert.deepEqual(tags('Troy Terry is hot'), [['Troy Terry', 4]]);
assert.deepEqual(tags('Paul said no'), []);
// Connor is Kyle Connor's last name and three other players' first: alone it is nobody
assert.deepEqual(tags('Connor is hot'), []);
assert.deepEqual(tags('Kyle Connor is hot, so is Connor McDavid'), [['Kyle Connor', 20], ['Connor McDavid', 1]]);
// three letters is a name too
assert.deepEqual(tags('Zub again'), [['Zub', 19]]);
// two rostered players by one last name: only the full name says which
assert.deepEqual(tags('Hughes is out'), []);
assert.deepEqual(tags('Quinn Hughes is out'), [['Quinn Hughes', 6]]);
// two by the same full name: the one on a roster; with neither rostered, nobody
assert.deepEqual(tags('Elias Pettersson and Pettersson'), [['Elias Pettersson', 8], ['Pettersson', 8]]);
assert.deepEqual(tags('Sebastian Aho again'), []);
// names with more to them
assert.deepEqual(tags('James van Riemsdyk, then van Riemsdyk again'), [['James van Riemsdyk', 7], ['van Riemsdyk', 7]]);
assert.deepEqual(tags('J.T. Miller. And Miller.'), [['J.T. Miller', 10], ['Miller', 10]]);
assert.deepEqual(tags('Ryan O’Reilly and O\'Reilly'), [['Ryan O’Reilly', 11], ["O'Reilly", 11]]);
// words on two lines aren't one name; a one-word name and a short one are never tagged
assert.deepEqual(tags('Connor\nMcDavid'), [['McDavid', 1]]);
assert.deepEqual(tags('Mo scored'), []);
// no index, or nothing to find: the text as it came
assert.deepEqual(tagNames('McDavid', null), [{ text: 'McDavid' }]);
assert.deepEqual(tagNames('nothing here', ix), [{ text: 'nothing here' }]);
// a wall of names stops at twelve
assert.equal(tags(Array(20).fill('Makar').join(' ')).length, 12);

console.log('name tags: ok');
