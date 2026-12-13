// Garry answering a GM (11 December 2026): Craig's goalie swap of 10 December replayed, and the 4 December wrap that
// gave Terry's lead to Jason.
import assert from 'node:assert/strict';
import { intentOf, isPushback, FED_UP, repeatCheck, stayOnTopic, doctor, forbidCheck, moveLine, needleFor } from '../functions/garry/talk.ts';
import { beatsCheck, fractionUnder } from '../functions/garry/beats.ts';

// what Craig asked, in order, and what Garry said back
const asked = [
  'Garry why can I not start Greaves and sit Dobes who is not playing today?',
  'Garry I make the swap but cannot save and have a prompt that my bench is full?',
  'Garry but I have 24 active players with two on IR, should not be a problem?',
  'Garry but I can save changes for other days of the week without dropping anyone?',
  'Garry fuck off you are not helpful',
];
const said = [
  'You can start Greaves and sit Dobes tonight, the swap is worth 1.8 points on the night. Terry has bet a hundred bucks that Patrick finishes no better than fourth. @Craig',
  "Bench is full means you hit 24 off IR, so the swap you want won't save until you drop or deal someone first. Terry's already bet Patrick won't crack top four, and your IR logjam is exactly why a late trade would cash for you right now.",
  "Twenty-four off IR fills the bench, so swapping goalies won't save until you drop or deal someone first. Terry's bet that Patrick finishes no better than fourth still sits at a hundred bucks, and your IR logjam keeps you from cashing the 1.8-point move tonight.",
  '24 off IR plus two on IR means your active bench is full, so the swap button stays locked until you drop someone or clear IR first. That 1.8-point Greaves-over-Dobes move stays on the table if the roster frees up, and Terry’s $100 that Patrick stays out of the top four still rides on the exact logjam you’re staring at.',
];

// every one of them is a help question, and from the second on, a push back
assert.deepEqual(asked.slice(0, 4).map((q) => intentOf(q)), ['help', 'help', 'help', 'help']);
assert.deepEqual(asked.slice(1).map((q) => isPushback(q)), [true, true, true, true]);
assert.ok(FED_UP.test(asked[4]) && !FED_UP.test(asked[0]));
// and the rest of the chat isn't
assert.equal(intentOf('Garry roast Terry'), 'roast');
assert.equal(intentOf('Garry should I pick up Fowler or Levi?'), 'advice');
assert.equal(intentOf('Garry what a night for Jason'), 'banter');
assert.equal(isPushback('Garry nice call on Greaves'), false);

// the same point again is caught: each answer after the first said what the one before had
for (let i = 2; i < said.length; i++) assert.match(repeatCheck(said.slice(0, i))(said[i]) ?? '', /says again/, `answer ${i + 1}`);
assert.equal(repeatCheck(said.slice(0, 1))("Your D spot is empty and the bench has 13: put Romanov in at D and the swap saves."), null);

// a help answer keeps to the GM asking: the bet line goes, the answer stays
const people = ['Patrick', 'Terry', 'Jason', 'Craig', 'Trystan', 'Panagiotis', 'Todd', 'Darin'];
assert.equal(stayOnTopic(said[0], ['Craig'], people), 'You can start Greaves and sit Dobes tonight, the swap is worth 1.8 points on the night. @Craig');

// Craig's lineup that afternoon: the plan left D at 2 of 3 and 13 on the 12-man bench, 24 off IR, 2 on IR, auto-pilot off
const caps = { C: 2, LW: 2, RW: 2, D: 3, Util: 1, G: 2, BN: 12, IR: 2 };
const slots = { C: 2, LW: 2, RW: 2, D: 2, Util: 1, G: 2, BN: 13, IR: 2 };
const rows = Object.entries(slots).flatMap(([slot, n]) => Array.from({ length: n }, (_, i) => ({ name: `${slot} ${i + 1}`, slot, injury: slot === 'IR' ? 'IR' : null })));
const doc = doctor(rows, caps, [{ date: '2026-12-13', slots: { ...slots, RW: 1, BN: 14 } }], false);
const facts = doc.facts.join('\n');
assert.match(facts, /Players off IR: 24 of 24/);
assert.match(facts, /Empty starting spot now: D \(1 empty\)/);
assert.match(facts, /13, 1 over its 12, because a starting spot is empty/);
assert.match(facts, /saved plan for 2026-12-13 leaves RW at 1 of 2, D at 2 of 3 with 14 on the bench/);
assert.match(facts, /Auto-pilot: off/);
assert.deepEqual(doc.empty, ['D']);
// every one of the wrong answers is ruled out by the lineup
const ruled = forbidCheck(doc.forbid);
for (const s of said.slice(1)) assert.ok(ruled(s), s);
assert.match(ruled('No worries, the site will swap Greaves in for you before puck drop.') ?? '', /auto-pilot is off/);
assert.equal(ruled('Your D spot is empty, so the bench is one over: put a bench D in it and the goalie swap saves.'), null);
// over the limit, a drop is the answer, so it isn't ruled out
assert.equal(doctor([...rows, { name: 'extra', slot: 'BN' }], caps, [], true).forbid.length, 0);

// the nudge's move, word for word from the optimizer
assert.equal(moveLine({ start: 'Samuel Greaves', start_pos: 'G', start_game: 'vs MIN', sit: 'Dobes', sit_why: 'backup goalie tonight', gain: 2.8 }),
  'Start Samuel Greaves (vs MIN), bench Dobes (backup goalie tonight): +2.8.');

// the 4 December wrap: Terry led all night long, Jason scored 17.5
const table = [['Terry', 1], ['Jason', 2], ['Todd', 3], ['Patrick', 4], ['Craig', 5], ['Darin', 6], ['Panagiotis', 7], ['Trystan', 8]].map(([gm, now]) => ({ gm, now }));
const beats = [
  { kind: 'best_night', weight: 7, text: 'Todd had the best night in the league, 20 points', gms: ['Todd'], players: [], nums: ['20'] },
  { kind: 'gap', weight: 6, text: "Jason (2nd) cut Terry's lead at the top from 24.7 to 7.6, by 17.1; Terry has been first for 48 straight nights", gms: ['Jason', 'Terry'], players: [], nums: ['24.7', '7.6', '17.1', '48'] },
];
const wrap = beatsCheck(beats, table.map((r) => ({ gm: r.gm, team: `${r.gm} FC` })), [], table);
assert.match(wrap('Jason slept on the lead for 48 nights straight then watched it shrink by 17 while he banked another nothing.') ?? '', /gives Jason the lead/);
assert.match(wrap('Jason grabs the Dangler with a big night.') ?? '', /best score/);
assert.match(wrap('Todd stays parked in last.') ?? '', /in last/);
assert.equal(wrap('Terry slept on the lead for 48 nights straight and watched Jason cut 17 off it.'), null);
assert.equal(wrap('Todd posts the league-high 20 and grabs the Dangler.'), null);
assert.equal(wrap('Trystan stays parked in last.'), null);
// the 10 December wrap: the night's best score, told as a nap
assert.match(wrap('Todd naps his way to 20 and still climbs past Patrick.') ?? '', /coasted/);
assert.equal(wrap('Terry naps through another night on top.'), null);
// unless the stories say the best night was still a quiet one for them
assert.equal(beatsCheck([...beats, { kind: 'gap', weight: 5, text: 'on a below-average night for Todd (20 against a usual 25)', gms: ['Todd'], players: [], nums: ['20', '25'] }], table.map((r) => ({ gm: r.gm, team: `${r.gm} FC` })), [], table)('Todd naps his way to 20 and still climbs past Patrick.'), null);
assert.equal(wrap('Trystan posted the second-highest total of the night and remains last.'), null);

// the 11 December wrap: 0.8 against a usual 15.9 is under a tenth, told as "barely a third"
assert.equal(fractionUnder(0.8 / 15.9), 'a tenth');
assert.equal(fractionUnder(4 / 15), 'a third');
const low = [...beats, { kind: 'worst_night', weight: 4, text: "Terry had the quietest night: 0.8 points, the fewest in the league; under a tenth of Terry's usual night (15.9)", gms: ['Terry'], players: [], nums: ['0.8', '15.9'] }];
const lowWrap = beatsCheck(low, table.map((r) => ({ gm: r.gm, team: `${r.gm} FC` })), [], table);
assert.match(lowWrap('Terry bottoms the room at 0.8, barely a third of his average.') ?? '', /none of the stories/);
assert.match(lowWrap('Terry bottoms the room at 0.8, barely a tenth of his average.') ?? '', /under a tenth/);
assert.equal(lowWrap('Terry bottoms the room at 0.8, under a tenth of his usual night.'), null);
assert.equal(lowWrap('Terry bottoms the room at 0.8, not even a tenth of his usual 15.9.'), null);

// the 12 December nudge: "@Craig, Craig, plugging Seider in for Walker is like giving a life preserver to a fish"
const seider = 'Start Moritz Seider (vs FLA), bench Sean Walker (no game tonight): +1.3.';
assert.equal(needleFor('Craig, plugging Seider in for Walker is like giving a life preserver to a fish.', 'Craig', seider), null);
assert.equal(needleFor('Craig, your blue line is a parking lot tonight.', 'Craig', seider), 'Your blue line is a parking lot tonight.');
assert.equal(needleFor('Your blue line is a parking lot tonight.', 'Craig', seider), 'Your blue line is a parking lot tonight.');
assert.equal(needleFor('Two of your guys have the night off.', 'Craig', seider), 'Two of your guys have the night off.');
assert.equal(needleFor('Starting 2 ghosts again.', 'Craig', seider), null);

console.log('garry talk tests passed');
