// The words the App Store searches by: the app's name, its subtitle and its keywords (docs/DEVELOPMENT.md §9.183). Apple reads the three
// together and locks them when a version goes to review, so a slip costs a whole version. The two docs that carry them say the same, each
// fits Apple's box, none says a word of another twice, and none names a league, a show or a rival. And nothing the docs give to paste on the
// store's page says a betting word: each goes through the store app's own list (`plain`, §9.174) and must come back as it went in. The
// description, which locks with them, is one text in both docs and says what the keywords name.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BETTING, plain } from '../functions/_shared/plainWords.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const listing = readFileSync(join(root, 'docs/APP-STORE.md'), 'utf8');
const steps = readFileSync(join(root, 'docs/SUBMIT.md'), 'utf8');
const one = (text, re, what) => { const m = text.match(re); assert.ok(m, `${what} is in the doc`); return m; };

// docs/APP-STORE.md §1 is the listing; docs/SUBMIT.md is what is pasted, with the count beside each
const name = one(listing, /\*\*Name\*\* \(30\): `([^`]+)`/, 'the name')[1];
const sub = one(listing, /\*\*Subtitle\*\* \(30, (\d+) used\): `([^`]+)`/, 'the subtitle');
const keys = one(listing, /\*\*Keywords\*\* \(100, exactly (\d+) used\): `([^`]+)`/, 'the keywords');
const subtitle = sub[2], keywords = keys[2];
const pasted = {
  name: one(steps, /\*\*Name\*\* \((\d+) of 30\): `([^`]+)`/, 'the name to paste'),
  subtitle: one(steps, /\*\*Subtitle\*\* \((\d+) of 30\): `([^`]+)`/, 'the subtitle to paste'),
  keywords: one(steps, /\*\*Keywords\*\* \((\d+) of 100[^)]*\)\n\n```\n([^\n]+)\n```/, 'the keywords to paste'),
};
assert.equal(pasted.name[2], name, 'both docs give one name');
assert.equal(pasted.subtitle[2], subtitle, 'both docs give one subtitle');
assert.equal(pasted.keywords[2], keywords, 'both docs give one line of keywords');

// each fits its box, and the count written beside it is the real one
assert.ok(name.length <= 30 && subtitle.length <= 30 && keywords.length <= 100, 'each fits Apple\'s box');
assert.equal(+pasted.name[1], name.length, 'the name\'s count');
assert.equal(+sub[1], subtitle.length, 'the subtitle\'s count');
assert.equal(+pasted.subtitle[1], subtitle.length, 'the subtitle\'s count where it is pasted');
assert.equal(+keys[1], keywords.length, 'the keywords\' count');
assert.equal(+pasted.keywords[1], keywords.length, 'the keywords\' count where they are pasted');

// the keywords: small letters and commas, nothing else, no word twice
const list = keywords.split(',');
assert.ok(/^[a-z]+(,[a-z]+)*$/.test(keywords), 'small letters and commas only: a space or a capital wastes a place');
const stem = (w) => w.toLowerCase().replace(/[^a-z]/g, '').replace(/s$/, '');
assert.equal(new Set(list.map(stem)).size, list.length, 'no keyword twice, a plural counted as its singular');

// no word of the name or the subtitle again: Apple reads all three together. One is kept on purpose.
const SPELLED = new Set(['pickem']);          // Pick'em is typed without its mark more often than with it
const said = new Set(`${name} ${subtitle}`.split(/[^A-Za-z']+/).filter(Boolean).map(stem));
for (const w of list) assert.ok(SPELLED.has(w) || !said.has(stem(w)), `"${w}" is already in the name or the subtitle`);
for (const w of SPELLED) assert.ok(list.includes(w) && said.has(stem(w)), `"${w}" is still the one word kept twice`);

// never a league's, a show's or a rival's name, and never a wagering word (docs/APP-STORE.md §1, docs/BRAND.md)
const all = `${name} ${subtitle} ${list.join(' ')}`.toLowerCase();
const NOT_OURS = ['nfl', 'nhl', 'nba', 'mlb', 'ncaa', 'mls', 'fifa', 'ufc', 'espn', 'yahoo', 'fantrax', 'sleeper', 'draftkings', 'fanduel',
  'polymarket', 'kalshi', 'superbowl', 'super bowl', 'stanley', 'madness', 'world cup', 'world series', 'premier league', 'oscar', 'globes',
  'emmy', 'grammy', 'traitors', 'love is blind'];
for (const w of NOT_OURS) assert.ok(!all.includes(w), `"${w}" is somebody else's name`);

// the app's own words: what the store app would not say, its page in the store does not say either. "props" was a keyword for a few
// minutes on 30 December 2026, the day the app stopped saying it.
const ours = (text, what) => {
  assert.equal(plain(text), text, `${what} says a word the store app has taken out`);
  assert.ok(!BETTING.test(text), `${what} says a betting word: ${text.match(BETTING)?.[0]}`);   // a heading in capitals too
};
ours(name, 'the name'); ours(subtitle, 'the subtitle');
for (const w of list) { ours(w, `the keyword "${w}"`); ours(w[0].toUpperCase() + w.slice(1), `the keyword "${w}"`); }
assert.notEqual(plain('props'), 'props', 'the list still knows a betting word when it sees one');
assert.ok(BETTING.test('FREE BETS') && !BETTING.test('FREE, AND NEVER MONEY'), 'and in capitals');
// every text the two docs give to paste: the description, the promotional text, what's new
let pasteable = 0;
for (const [doc, text] of [['docs/APP-STORE.md', listing], ['docs/SUBMIT.md', steps]]) {
  for (const [, block] of text.matchAll(/```\n([\s\S]*?)\n```/g)) { pasteable++; ours(block, `a text to paste in ${doc} (${block.slice(0, 40)}...)`); }
  for (const [, line] of text.matchAll(/\*\*Promotional text\*\*[^`]*`([^`]+)`/g)) { pasteable++; ours(line, `the promotional text in ${doc}`); }
}
assert.ok(pasteable >= 6, 'the texts to paste were found');

// The description: one text in both docs, wrapped as each wraps it, with the real count beside it. And it says what the keywords name. Apple's
// search doesn't read it, but a person does: someone who searched for a survivor pool and reads "Last one standing" has not found the
// word they typed (30 December 2026). Two keywords are not there on purpose.
// as the box keeps it: a paragraph is one line, a heading in capitals has its own, and each doc wraps the lines its own way
const HEADING = /^[A-Z0-9 ,'&-]+$/;
const kept = (block) => block.split('\n\n').map((p) => p.split('\n').reduce((out, l) => {
  if (out.length && !HEADING.test(out[out.length - 1])) out[out.length - 1] += ` ${l}`; else out.push(l);
  return out;
}, []).join('\n')).join('\n\n');
const described = (text, what) => kept(one(text, /```\n(Super Pools is where your group runs its pools[\s\S]*?)\n```/, `the description in ${what}`)[1]);
const description = described(listing, 'docs/APP-STORE.md');
assert.equal(described(steps, 'docs/SUBMIT.md'), description, 'both docs give one description');
assert.ok(description.length <= 4000, 'it fits Apple\'s box');
const count = (text, re, what) => +one(text, re, what)[1].replace(',', '');
assert.equal(count(listing, /\*\*Description\*\* \(4,000, ([\d,]+) used/, 'the description\'s count'), description.length, 'the description\'s count');
assert.equal(count(steps, /\*\*Description\*\* \(([\d,]+) of 4,000/, 'the description\'s count where it is pasted'), description.length, 'the description\'s count where it is pasted');
const NOT_SAID = new Set(['pickem', 'bowl']);   // it says pick'em with its mark, and "the big game" for the one whose name isn't ours
for (const w of list) assert.ok(NOT_SAID.has(w) || new RegExp(`\\b${w}`, 'i').test(description), `the description never says "${w}"`);
for (const w of NOT_SAID) assert.ok(list.includes(w) && !new RegExp(`\\b${w}\\b`, 'i').test(description), `"${w}" is still a keyword the description leaves out`);

console.log('store words: ok');
