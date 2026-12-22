// The filter in front of a post (src/lib/postGuard.ts, §9.130): slurs and threats are refused however they are spelt,
// and a league's ordinary trash talk, names and places go through.
import assert from 'node:assert/strict';
import { mayPost } from '../../src/lib/postGuard.ts';

const turn = (s) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));
const slur = turn('avttre'), other = turn('snttbg'), line = turn('xvyy lbhefrys');

for (const bad of [slur, `you ${slur}`, `${slur}s`, slur.toUpperCase(), slur.replace('i', '1'), slur.split('').join('.'), slur.split('').join(' '), slur.replace('e', 'é'),
  slur.replace('i', 'iiii'), `what a ${other}!`, `${other}s`, `go ${line}`, line.replace(' ', '  '), turn('xlf'), `I’ll ${turn('encr')} you`]) {
  assert.equal(mayPost(bad), false, `refused: ${turn(bad.toLowerCase())}`);
}
for (const good of ['Your goalie is a pylon and your trades are worse', 'What the hell was that, you absolute clown', 'Holy shit, five goals', 'I’m going to destroy you this week',
  'Niger won 2-1 in Niamey', 'a chink in the armour', 'Despicable me', 'my transmission died', 'Raccoon night in Raleigh', 'He kills penalties', 'Kiké Hernández homered', 'Scunthorpe United',
  'He had 15 shots on 5 on 3', 'I C E  C O L D', 'the grapes are ripe', 'Hakeem skyscraper', '', '   ', '👍👍', 'suspicious', 'spicy wings', 'herbs and spices']) {
  assert.equal(mayPost(good), true, `goes through: ${good}`);
}
// a title and a body are read apart, and nothing at all is fine
assert.equal(mayPost('A fine title', `and ${slur}`), false);
assert.equal(mayPost(null, undefined, 'hello'), true);
console.log('post guard tests passed');
