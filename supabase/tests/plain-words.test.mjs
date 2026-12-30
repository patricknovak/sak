// The store app's own words (docs/DEVELOPMENT.md §9.174): no page may show a betting word that doesn't go through `said`, and
// none is left in what `said` gives the app. Reads every file under src with the compiler's own parser.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'rolldown/utils';
import { BETTING, plain, plainLine } from '../functions/_shared/plainWords.ts';

const SRC = fileURLToPath(new URL('../../src/', import.meta.url));
// what the coins a game holds are never called in the app: the App Store page says "Super Pools gives no prizes"
const GIVEN = /\b(prizes?|rewards?|jackpots?)\b/i;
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
        // nor a word the App Store page says we have none of (§9.187): the list never puts one in, and takes out a page's own
        if (GIVEN.test(plain(String(s)))) fail(`${f}:${line(n.start)} says there is a prize: ${plain(String(s)).slice(0, 120)}`);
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
  for (const [, s] of readFileSync(`${SRC}data/${f}.ts`, 'utf8').matchAll(/(?:title|blurb|body): '((?:[^'\\]|\\.)*)'/g)) {
    if (BETTING.test(plain(s))) fail(`data/${f}.ts still says it in the app: ${plain(s).slice(0, 140)}`);
    if (GIVEN.test(plain(s)) && !GIVEN.test(s)) fail(`data/${f}.ts is given a prize by the list: ${plain(s).slice(0, 140)}`);
  }
}

// a member's own words, inside a line the league wrote, stay as they were
const is = (got, want) => { if (got !== want) fail(`got ${got}\n  wanted ${want}`); };
is(plainLine('🏆 Sam wins the bet "I bet the Leafs lose" (4-2)'), '🏆 Sam wins the challenge "I bet the Leafs lose" (4-2)');
is(plain('Bet this game'), 'Call this game');
is(plain('Side Bets'), 'Challenges');
is(plain('Book Brier'), 'Board Brier');
is(plain('Betty is in the lead'), 'Betty is in the lead');
is(plain('A notebook, the Facebook page and the spot'), 'A notebook, the Facebook page and the spot');

// The coins a game holds are a total, and what comes back a share: never a prize or a reward (§9.187). Whole phrases
// first, so a sentence still reads like one; a line from the database loses the word where the figure says it already.
for (const [from, to] of [
  ['Pot', 'Total'], ['pot', 'total'], ['in so far · pot', 'in so far · total'],
  ['A full grid is a pot of 1,000 coins.', 'A full grid is a total of 1,000 coins.'],
  ['Amounts grow with the pot until the draw.', 'Amounts grow with the total until the draw.'],
  ['Hana & Lou took the pot', 'Hana & Lou took it all'],
  ['Everyone buys in and names a player (no repeats). Most points takes the pot.', 'Everyone joins in and names a player (no repeats). Most points takes it all.'],
  ['Everyone in for 50 coins, pick the team that scores most. Pot to the winner.', 'Everyone in for 50 coins, pick the team that scores most. Winner takes it all.'],
  ['the most goals from Oct 1 to Oct 7 takes the pot. Ties split it.', 'the most goals from Oct 1 to Oct 7 takes it all. Ties split it.'],
  ['Most wins it all. A tie splits the whole pot', 'Most wins it all. A tie splits it'],
  ['✓ The whole pot was paid out.', '✓ Every coin was paid out.'],
  ['3 coin(s) of the pot weren\'t paid out: a tie that didn\'t split evenly.', '3 coin(s) of the total weren\'t paid out: a tie that didn\'t split evenly.'],
  ['pot, held from each bank until it settles.', 'total, held from each bank until it settles.'],
  ['Pick more than one to split the pot.', 'Pick more than one to split it.'],
  ['1. Prices move with every call, so the earlier and bolder, the bigger the payout.', '1. Prices move with every call, so the earlier and bolder, the bigger the share.'],
  ['no payout', 'no coins'],
  ['Void it? Every stake goes back, and any payouts are taken back first.', 'Void it? All the coins go back, and any coins paid are taken back first.'],
]) { is(plain(from), to); is(plain(to), to); }
for (const [from, to] of [
  ['🎰 Pool "Three level at the top" is settled: Jays and Ravens split the 100 ☘️ pot', '🏆 Pool "Three level at the top" is settled: Jays and Ravens split the 100 ☘️'],
  ['🎰 Pool "Top team this week" is settled: Hana takes the 1,250 🪙 pot', '🏆 Pool "Top team this week" is settled: Hana takes the 1,250 🪙'],
  ['🎲 The digits are drawn for Week 18: DET at GB squares: 26 squares, a pot of 260 coins. Find your numbers on the grid.',
    '🎯 The digits are drawn for Week 18: DET at GB squares: 26 squares, a total of 260 coins. Find your numbers on the grid.'],
  ['🔲 Week 18: DET at GB squares are open: 10 coins a square, one to a player. The digits are drawn when the grid fills or at kickoff, and the pot pays every quarter.',
    '🔲 Week 18: DET at GB squares are open: 10 coins a square, one to a player. The digits are drawn when the grid fills or at kickoff, and the grid pays every quarter.'],
]) { is(plainLine(from), to); is(plainLine(to), to); }
// what a league plays for is a trophy with a name: the commissioner's pages said Prizes over the boxes for them
is(plain('Prizes'), 'Trophies');
is(plain('How the league looks and talks to its GMs: the name on every page, the wordmark, the colour, the prizes and the coins.'), 'How the league looks and talks to its GMs: the name on every page, the wordmark, the colour, the trophies and the coins.');
is(plain('Wordmark, colour, prize names and the coins.'), 'Wordmark, colour, trophy names and the coins.');
// "over / under" is written with spaces on two pages, which the rule and its guard didn't know: both forms, and the
// guard catches either, so a label written the spaced way can't go round the list again
for (const [from, to] of [
  ['Player over / under', 'Player over or under'], ['My team over / under', 'My team over or under'], ['Over / under', 'Over or under'],
  ['over/under', 'over or under'], ['Over/under on wins', 'Over or under on wins'],
]) { is(plain(from), to); is(plain(to), to); if (!BETTING.test(from)) fail(`the guard lets "${from}" through`); if (BETTING.test(to)) fail(`the guard stops "${to}"`); }
// two things kept dollars in the app: the box for what a past season paid, and the ready question about prize money
{
  const editor = readFileSync(`${SRC}components/HistoryEditor.tsx`, 'utf8'), chat = readFileSync(`${SRC}components/ChatPanel.tsx`, 'utf8');
  if (!/\{moneyShown\(\) && <input [^>]*placeholder="Prize \$"/.test(editor)) fail('the season editor shows its box for prize money in the app');
  if (!/moneyShown\(\) \? 'Points and prize money are optional\.' : 'Points are optional\.'/.test(editor)) fail('the season editor speaks of prize money in the app');
  if (!/ASK_GARRY\.filter\(\(q\) => q !== ASK_MONEY \|\| showsFeature\(league, 'money'\)\)/.test(chat)) fail('the chat offers the question about prize money where no money is shown');
  if ((chat.match(/prize money\?/g) ?? []).length !== 1) fail('the question about prize money is written in more than one place');
}
// a show's own name for its prize, in a question the pool asks, is a member's or a pack's words and stays
is(plainLine('Who wins "The Prize Pot"?'), 'Who wins "The Prize Pot"?');
// and no sentence any migration writes is given one: every quoted string in every migration, as the app would say it
{
  const SQL = fileURLToPath(new URL('../migrations/', import.meta.url));
  let lines = 0;
  for (const f of readdirSync(SQL).filter((x) => x.endsWith('.sql'))) for (const [, raw] of readFileSync(SQL + f, 'utf8').matchAll(/'((?:[^'\n]|'')*)'/g)) {
    const s = raw.replaceAll("''", "'");
    if (!/\b(pots?|payouts?|winnings)\b/i.test(s) || !/[a-z] [a-z]/.test(s)) continue;
    lines++;
    if (GIVEN.test(plainLine(s)) && !GIVEN.test(s)) fail(`${f} is given a prize by the list: ${plainLine(s).slice(0, 140)}`);
  }
  if (lines < 10) fail(`only ${lines} sentences with a pot or a payout were found in the migrations`);
}
if (read < 200 || words < 200) fail(`only ${read} files and ${words} phrases were read`);
if (bad) { console.error(`${bad} problem${bad === 1 ? '' : 's'}`); process.exit(1); }
console.log(`✓ the app's own words: ${read} files, ${words} phrases`);
