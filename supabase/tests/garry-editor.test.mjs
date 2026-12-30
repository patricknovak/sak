// Garry's editor (garry/editor.ts): the second read of a column before it goes up
import assert from 'node:assert/strict';
import { readNotes, flagged, reviseAsk, editorPrompt } from '../functions/garry/editor.ts';
import { salvage } from '../functions/garry/salvage.ts';

// the 22 December wrap, as posted
const draft = 'Jason sleeps on the throne for seventeen straight nights while Todd banks the Dangler of the Day and turns the podium into a shoving match.\n\nStill first, though.\n\n@Todd’s 16.3 sliced 1.1 off Patrick’s lead and now sits just 0.8 back of third, all while Logan Thompson posted the shutout.';
const raw = JSON.stringify({ notes: [
  { sentence: 'Still first, though.', why: 'muddled: who is still first?' },
  { sentence: 'a sentence that is not in the draft at all', why: 'untrue: made up' },
  { sentence: 'x', why: 'flat' },
] });
const notes = readNotes(raw, draft);
assert.deepEqual(notes.map((n) => n.sentence), ['Still first, though.'], 'only a sentence that is really there');
assert.deepEqual(readNotes('not json', draft), []);
assert.deepEqual(readNotes(JSON.stringify({ notes: [] }), draft), []);
// a quote mark or an @ the editor dropped still finds its sentence
assert.equal(readNotes(JSON.stringify({ notes: [{ sentence: 'Todd’s 16.3 sliced 1.1 off Patrick’s lead and now sits just 0.8 back of third, all while Logan Thompson posted the shutout', why: 'untrue: x' }] }), draft).length, 1);
// what still doesn't work is cut, and the rest stays
const cut = salvage(draft, flagged(notes), 0.5);
assert.ok(cut && !cut.includes('Still first') && cut.includes('Dangler of the Day'));
assert.match(reviseAsk(notes), /"Still first, though\." \(muddled: who is still first\?\)/);
assert.match(editorPrompt(draft, '{}', ['nights on top']), /"nights on top"/);
console.log('garry editor tests passed');
