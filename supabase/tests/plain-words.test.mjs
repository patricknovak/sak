// The store app's own words (docs/DEVELOPMENT.md §9.174): no page may show a betting word that doesn't go through `said`, and
// none is left in what `said` gives the app. Reads every file under src with the compiler's own parser.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'rolldown/utils';
import { plain, plainLine } from '../functions/_shared/plainWords.ts';

const SRC = fileURLToPath(new URL('../../src/', import.meta.url));
const BETTING = /\b(bets?|betting|bettors?|wager(s|ed|ing)?|bookies?|bookmakers?|sportsbooks?|the book|book’s|odds|parlays?|moneylines?|stakes?|staked|pots?|payouts?|winnings|gambl(e|ed|es|ing)|casino|jackpot|over\/under|against the spread|prop (sheet|bet|call)s?|buy-ins?|buys? in)\b|[’']s Book\b|🎰/iu;
// what the app never shows, and what isn't a word of ours on a page
const NOT_SHOWN = [
  /^pages\/(Money|Costs|Platform)\.tsx$/, /^components\/MoneySettings\.tsx$/,   // dollars stay on the site (moneyShown); the platform's own pages are its keeper's
  /^data\/(features|changelog)\.ts$/,                                            // Features.tsx puts both through `said` as it draws them
  /^data\/(clubHistory|leagueTitles)\.ts$/, /^lib\/nameTags\.ts$/,
  /^components\/PoolGamesPlatform\.tsx$/,
];
// a name in the code: a key, a path, a column, a class
const NAME = /^[a-z0-9_:/.?=&#$-]*$/;
let bad = 0, read = 0, words = 0;
const fail = (what) => { bad++; console.error(`✗ ${what}`); };

for (const f of readdirSync(SRC, { recursive: true }).map(String).filter((x) => /\.tsx?$/.test(x)).sort()) {
  if (NOT_SHOWN.some((x) => x.test(f))) continue;
  const text = readFileSync(SRC + f, 'utf8'), { program, errors } = parseSync(f, text);
  if (errors?.length) { fail(`${f} would not parse`); continue; }
  read++;
  const line = (at) => text.slice(0, at).split('\n').length;
  const see = (n, up) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach((x) => see(x, up)); return; }
    if (n.type?.startsWith('TS') && !['TSAsExpression', 'TSNonNullExpression', 'TSSatisfiesExpression'].includes(n.type)) return;
    if (n.type === 'ImportDeclaration') return;
    const callee = n.type === 'CallExpression' ? n.callee : n.type === 'TaggedTemplateExpression' ? n.tag : null;
    if (callee?.type === 'Identifier' && ['said', 'ours'].includes(callee.name)) {
      for (const a of n.arguments ?? [n.quasi]) for (const s of a.type === 'Literal' ? [a.value] : (a.quasis ?? []).map((q) => q.value.cooked)) {
        words++;
        if (BETTING.test(plain(String(s)))) fail(`${f}:${line(n.start)} still says it in the app: ${plain(String(s)).slice(0, 120)}`);
      }
      return;
    }
    const said = n.type === 'JSXText' ? n.value : n.type === 'Literal' && typeof n.value === 'string' ? n.value : n.type === 'TemplateElement' ? n.value.cooked : null;
    if (said != null) {
      const key = up?.type === 'Property' && up.key === n, compared = up?.type === 'BinaryExpression';
      const attr = up?.type === 'JSXAttribute' && ['className', 'to', 'href', 'id'].includes(up.name.name);
      if (BETTING.test(said) && !key && !compared && !attr && (n.type === 'JSXText' || !NAME.test(said.trim())) && !/^(#?\/|\.\.?\/)|\bselect\b|=eq\./.test(said)) fail(`${f}:${line(n.start)} is not put through said(): ${said.trim().replace(/\s+/g, ' ').slice(0, 120)}`);
      return;
    }
    for (const [k, v] of Object.entries(n)) if (k !== 'type' && v && typeof v === 'object') see(v, n);
  };
  see(program, null);
}
for (const f of ['features', 'changelog']) {
  // read as text: each quoted line, as Features.tsx draws it
  for (const [, s] of readFileSync(`${SRC}data/${f}.ts`, 'utf8').matchAll(/(?:title|blurb|body): '((?:[^'\\]|\\.)*)'/g)) if (BETTING.test(plain(s))) fail(`data/${f}.ts still says it in the app: ${plain(s).slice(0, 140)}`);
}

// a member's own words, inside a line the league wrote, stay as they were
const is = (got, want) => { if (got !== want) fail(`got ${got}\n  wanted ${want}`); };
is(plainLine('🏆 Sam wins the bet "I bet the Leafs lose" (4-2)'), '🏆 Sam wins the challenge "I bet the Leafs lose" (4-2)');
is(plain('Bet this game'), 'Call this game');
is(plain('Side Bets'), 'Challenges');
is(plain('Betty is in the lead'), 'Betty is in the lead');
is(plain('A notebook, the Facebook page and the spot'), 'A notebook, the Facebook page and the spot');
if (read < 200 || words < 200) fail(`only ${read} files and ${words} phrases were read`);
if (bad) { console.error(`${bad} problem${bad === 1 ? '' : 's'}`); process.exit(1); }
console.log(`✓ the app's own words: ${read} files, ${words} phrases`);
