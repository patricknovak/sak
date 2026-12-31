// Words the database (or the voice) wrote that a page draws, in the store app's words (docs/DEVELOPMENT.md §9.185). The
// chat, the bell and a refusal in a toast already went through the list (§9.174); these come another way: a pool game's
// own title ("Props · Week 15: BUF at KC" is a question sheet there), the rule of a question the product asked itself,
// what the Board would put up for a request, the voice's advice on the Board, and a line of the coin history.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { plain, plainLine, BETTING } from '../functions/_shared/plainWords.ts';
import { titled, ruleSaid, reasonSaid, said } from '../../src/lib/plainWords.ts';
import { inLine } from '../../src/lib/format.ts';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const migrations = readdirSync(new URL('supabase/migrations/', root)).filter((f) => f.endsWith('.sql')).sort();
// the newest body of a database function, and the sentences in it
const body = (fn) => {
  let out = '';
  for (const f of migrations) {
    const sql = read(`supabase/migrations/${f}`);
    for (const m of sql.matchAll(new RegExp(`create or replace function (?:public\\.)?${fn}\\(`, 'g'))) {
      const rest = sql.slice(m.index), end = rest.search(/\n(?:end;? ?)?\$\$;/);
      out = rest.slice(0, end < 0 ? rest.length : end);
    }
  }
  assert.ok(out, `${fn} is in the migrations`);
  return out;
};
const sentences = (sql) => [...sql.replace(/--[^\n]*/g, '').matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1].replaceAll("''", "'")).filter((s) => /[A-Za-z]{3}/.test(s));
const app = (on) => { if (on) globalThis.Capacitor = { isNativePlatform: () => true }; else delete globalThis.Capacitor; };

// 1. a question sheet's title: the database's lead is the one the list knows, and it is a sheet of questions, never the
// player lines the word alone stands for
assert.match(body('_pool_game_create'), /ttl := 'Props · ' \|\| ttl;/, 'a question sheet is still titled "Props · <its game>" by the database');
for (const [from, to] of [
  ['Props · Week 15: BUF at KC', 'Question sheet · Week 15: BUF at KC'],
  ['Props · E R1 Game 2: ORL at DET', 'Question sheet · E R1 Game 2: ORL at DET'],
  ['Every prop sheet · NFL', 'Every question sheet · NFL'],
]) {
  assert.equal(plain(from), to);
  assert.equal(plainLine(from), to);
}
// the word alone keeps its meaning (the Board's player lines), and every other kind's title is left as it is (but one: section 11)
assert.equal(plain('Props'), 'Player lines');
for (const t of ['Win totals', 'Last one standing', 'The daily streak', 'Week 18: DET at GB squares', 'East 1st Round squares', 'NFL pick’em',
  "NFL pick'em", 'Call the score', 'Pick the series', 'Rank the teams', 'The bracket', 'Second-chance bracket', 'The box pool', 'The questions']) assert.equal(plainLine(t), t, t);

// 2. nothing the two functions that name a game and a table write is left with a word the app doesn't say
for (const fn of ['_pool_game_create', '_pool_rows', '_pool_fixture_market']) {
  for (const s of sentences(body(fn))) assert.ok(!BETTING.test(plainLine(s)), `${fn} writes ${JSON.stringify(s)}, which the app would show as ${JSON.stringify(plainLine(s))}`);
}

// 3. a voided question: the pool's chat line and a match's rule read as a sentence
assert.equal(plainLine('Postponed or abandoned: voided, every stake refunded.'), 'Postponed or abandoned: voided, all the coins handed back.');
assert.equal(plainLine('🔮 Voided: "Who wins the Cup?"; every stake refunded.'), '🔮 Voided: "Who wins the Cup?"; all the coins handed back.');
assert.ok(sentences(body('_pool_fixture_market')).some((s) => s.includes('every stake refunded')), 'a match question’s rule still ends on that sentence');

// 4. the two readers: the app's words in the app, the database's on the site, and a host's own words in neither
const sheet = { id: 43, kind: 'props', title: 'Props · Week 15: BUF at KC', rows: [] };
const rule = 'The result after ninety minutes and stoppage time (Premier League, matchweek 10). Postponed or abandoned: voided, every stake refunded.';
app(false);
assert.equal(titled(sheet), sheet, 'the site keeps the database’s title');
assert.equal(ruleSaid({ rule, source: { kind: 'result', fixture: 1 } }), rule, 'the site keeps the rule');
app(true);
assert.deepEqual(titled(sheet), { ...sheet, title: 'Question sheet · Week 15: BUF at KC' });
assert.equal(sheet.title, 'Props · Week 15: BUF at KC', 'what was read is not changed in place');
for (const none of [{}, { title: null }, { title: '' }]) assert.equal(titled(none), none);
assert.equal(titled({ title: 'The bracket' }).title, 'The bracket');
const ours = 'The result after ninety minutes and stoppage time (Premier League, matchweek 10). Postponed or abandoned: voided, all the coins handed back.';
assert.equal(ruleSaid({ rule, source: { kind: 'result', fixture: 1 } }), ours, 'a match that settles itself');
assert.equal(ruleSaid({ rule, pack: 'nhl-2026' }), ours, 'a pack’s question');
assert.ok(!BETTING.test(ours));
// a host's own question, one whose closing time they set by hand included (its source says only that)
for (const host of [{ rule }, { rule, pack: null, source: null }, { rule, source: { host_closes: true } }]) assert.equal(ruleSaid(host), rule, 'a host’s own rule stays as written');
app(false);

// 5. every place a game's title comes in puts it through `titled`, and the question's page draws its rule through `ruleSaid`
const files = (dir) => readdirSync(new URL(dir, root), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}${e.name}/`) : /\.tsx?$/.test(e.name) ? [`${dir}${e.name}`] : []));
const src = files('src/').map((f) => [f, read(f)]);
const readers = (fn) => src.filter(([, t]) => new RegExp(`rpc(?:<[^(]*>)?\\('${fn}'`).test(t)).map(([f]) => f).sort();
for (const fn of ['pool_games_list', 'pool_scoreboard', 'pool_ahead', 'pool_week']) {
  const who = readers(fn);
  assert.ok(who.length, `${fn} is read somewhere`);
  for (const f of who) assert.match(read(f), /\btitled\b/, `${f} reads ${fn}, whose games carry the database's titles: put them through titled()`);
}
// a game's board: the Picks page draws its title; the three others take one part of it and draw no title
assert.deepEqual(readers('pool_game_board'), ['src/components/Squares.tsx', 'src/pages/BracketSheet.tsx', 'src/pages/Picks.tsx', 'src/pages/SportCentre.tsx'],
  'a new reader of pool_game_board: put its title through titled() if it draws one, then add it here');
assert.match(read('src/pages/Picks.tsx'), /setBoard\(b && titled\(b\)\)/);
assert.match(read('src/pages/Picks.tsx'), /setGames\(\(g \?\? \[\]\)\.map\(titled\)\)/);
// My pools names each pool's main game, and the pool's live room names the table that moved
assert.match(read('src/pages/Pools.tsx'), /summary: titled\(p\.summary\)/);
assert.match(read('src/lib/poolRoom.ts'), /titled\(t as NonNullable<PoolTable>\)/);
assert.match(read('src/lib/poolRoom.ts'), /\.map\(titled\)/);
// the question's page
const pool = read('src/pages/Pool.tsx');
assert.match(pool, /\{ruleSaid\(m\) \|\| /);
assert.ok(!/\{m\.rule\b/.test(pool), 'a question’s rule is drawn through ruleSaid()');

// 6. a line of the coin history: the database's lead in the app's words, the title after it as its member wrote it
app(true);
for (const [from, to] of [
  ['Won bet: Oilers bet of the year', 'Won challenge: Oilers bet of the year'],
  ['Lost bet: first to 50 goals', 'Lost challenge: first to 50 goals'],
  ['Pool buy-in: Friday pot', 'Pool entry: Friday pot'],
  ['Book: EDM @ TBL: who wins? · EDM @ 1.76', 'Board: EDM @ TBL: who wins? · EDM @ 1.76'],
  ['Book win: EDM @ TBL: who wins? (20 ☘️ @ 1.76)', 'Board win: EDM @ TBL: who wins? (20 ☘️ @ 1.76)'],
  ['Book refund (void): Stanley Cup winner', 'Board refund (void): Stanley Cup winner'],
  // nothing of ours to change, and a commissioner's own note
  ['Opening balance: 1,000 St. Patrick coins', 'Opening balance: 1,000 St. Patrick coins'],
  ['Trade #12 to Jays', 'Trade #12 to Jays'],
  ['Lost a bet with Terry', 'Lost a bet with Terry'],
]) assert.equal(reasonSaid(from), to);
// every lead the database writes on a line, read the way the app reads it, has no word the app doesn't say
const everySql = migrations.map((f) => read(`supabase/migrations/${f}`)).join('\n');
const leads = [...new Set([...everySql.matchAll(/insert into coin_ledger[^;]*/g)].flatMap((m) => sentences(m[0])).filter((s) => /^[A-Z]/.test(s)))];
assert.ok(leads.length > 10 && leads.some((s) => s.startsWith('Won bet: ')) && leads.some((s) => s.startsWith('Book: ')), 'the coin history’s leads are found in the migrations');
for (const s of leads) {
  const shown = reasonSaid(s);
  assert.ok(!BETTING.test(shown) && !/^Book\b/.test(shown), `a coin history line starts ${JSON.stringify(s)}, which the app would show as ${JSON.stringify(shown)}`);
}
app(false);
assert.equal(reasonSaid('Won bet: Oilers by two'), 'Won bet: Oilers by two', 'the site keeps the line');
// the line the chat and the home page's wire get each night the Board settles starts "Book", with no "The" for the list
// to go by; and no string any migration holds is left with the word once the app has read it
app(true);
assert.equal(plainLine('📖 Book settled 3 markets: Hughes Your Daddy +86 · Jays +1 👉 #/bets?t=book'), '📖 The Board settled 3 markets: Hughes Your Daddy +86 · Jays +1 👉 #/challenges?t=book');
for (const f of readdirSync(new URL('supabase/migrations/', root)).filter((x) => x.endsWith('.sql'))) {
  const sql = read(`supabase/migrations/${f}`).replace(/^\s*--[^\n]*$/gm, '').replace(/--[^\n']*$/gm, '');
  for (const m of sql.matchAll(/'((?:[^'\n]|'')*)'/g)) {
    const lit = m[1].replaceAll("''", "'");
    if (lit.length >= 8 && /\bBooks?\b/.test(lit)) assert.ok(!/\bBooks?\b/.test(plainLine(lit)), `${f}: ${plainLine(lit)}`);
  }
}
app(false);
// only a line that starts so: a sentence about the Book is the list's other rules' to read
assert.equal(plain('Book: Stanley Cup winner · EDM @ 2.27'), 'Board: Stanley Cup winner · EDM @ 2.27');
assert.equal(plain('A Book: of things'), 'A Book: of things');

// 7. the Board's two sheets and the coin history draw through them
const book = read('src/lib/book.ts');
assert.match(book, /export const previewSaid = \(p: BookPreview\): BookPreview => \(!isNativeApp\(\) \? p : \{\s*\.\.\.p, title: said\(p\.title\), \.\.\.\(p\.note \? \{ note: said\(p\.note\) \} : \{\}\), options: p\.options\.map\(\(o\) => \(\{ \.\.\.o, label: said\(o\.label\) \}\)\),/,
  'what the Board would put up is read in its own words: its name, its note and its answers');
const ask = read('src/components/AskBook.tsx');
assert.match(ask, /setPreview\(pv && previewSaid\(pv\)\)/);
assert.match(ask, /setErr\(saidLine\(e\.message\)\)/, 'a request the Board refuses says so in the app’s words');
assert.deepEqual(readers('preview_market'), ['src/components/AskBook.tsx'], 'a new reader of preview_market puts it through previewSaid()');
const chat = read('src/components/BookChat.tsx');
assert.match(chat, /\{t\.role === 'assistant' \? saidLine\(t\.content\) : t\.content\}/, 'the voice’s advice is read through the list, and what the member typed is not');
// a suggested call is the Board's own line, read in its words, unless the commissioner wrote it (lib/book's inOurWords says the same)
assert.match(chat, /const ours = p\.kind !== 'custom';/);
for (const drawn of [/\{ours \? said\(p\.title\) : p\.title\}/, /\{ours \? said\(p\.label\) : p\.label\}/, /\{saidLine\(p\.why\)\}/, /\{saidLine\(r\.why\)\}/, /preview: previewSaid\(asked\.preview\)/]) assert.match(chat, drawn);
assert.match(read('src/lib/book.ts'), /m\.kind === 'custom' \? m : \{/, 'the Board leaves a commissioner’s own line as written');
assert.ok(!/\{(t\.content|p\.title|p\.label|p\.why|r\.why)\}/.test(chat), 'nothing of the voice’s answer is drawn as it came');
for (const f of ['src/pages/Bets.tsx', 'src/components/BetMath.tsx']) {
  assert.match(read(f), /\{reasonSaid\(c\.reason\)\}|· \{reasonSaid\(c\.reason\)\}/, `${f} draws a coin history line through reasonSaid()`);
  assert.ok(!/\{c\.reason\}/.test(read(f)), `${f} draws no reason as it came`);
}
// and a challenge's cash side stays out of the app in the sheet that explains it (§9.70)
assert.match(read('src/components/BetMath.tsx'), /\{moneyShown\(\) && !!b\.amount && /);

// 8. the terms of a challenge between two GMs, as the form and the sheet that explains one say them. No word of these is
// on the guard's list, so nothing else asks: the form opens on "Even money", and uneven terms said "You risk".
app(true);
for (const [from, to] of [
  ['Even money: both sides put up the same.', 'Even terms: both sides put up the same.'],
  ['Even money: each side risks', 'Even terms: each side puts up'],
  ['You risk', 'You put up'], ['risks', 'puts up'], ['at risk against', 'put up against'],
  ['. They’re the favourite, you get paid more if you’re right.', '. They’re the favourite, you win more if you’re right.'],
  // the box for a side prize (a two-four, dinner) is not the coins, which "Stakes" reads as everywhere else
  ['Stakes (optional)', 'Anything else on it (optional)'],
  ['Stakes (optional, in coins)', 'Coins (optional, in coins)'],
]) assert.equal(said(from), to);
app(false);
assert.equal(said('Even money: both sides put up the same.'), 'Even money: both sides put up the same.', 'the site keeps its words');
// the words that stand between two names are handed over alone, so a sentence of anybody's that has them stays whole
for (const s of ['You risk it all benching him', 'He risks 3 games if he does that again', 'Edmonton is at risk against the rush', 'each side risks a penalty'])
  assert.equal(plainLine(s), s, `${JSON.stringify(s)} is somebody's sentence`);
// and neither file says them outside said(): comments and what said() is handed are taken out, and nothing is left
for (const f of ['src/pages/Bets.tsx', 'src/components/BetMath.tsx']) {
  const bare = read(f).replace(/\/\/[^\n]*/g, '').replace(/said\((['`])(?:(?!\1)[^\\]|\\.)*\1\)/g, '').replace(/said`[^`]*`/g, '');
  const left = bare.match(/.{0,30}(Even money|\bYou risk\b|\brisks\b|\bat risk\b|get paid more).{0,30}/);
  assert.equal(left, null, `${f} says ${JSON.stringify(left?.[0])} outside said()`);
}
// when a challenge settles is told on the reader's own clock, in the sheet's road as in its sentence
const mathSheet = read('src/components/BetMath.tsx');
assert.ok(!/\d UTC\b/.test(mathSheet.replace(/\/\/[^\n]*/g, '')), 'the bet math sheet writes no time in UTC');
assert.equal((mathSheet.match(/settleTime\(\)/g) ?? []).length, 2);

// 9. A title said inside a sentence. Our own plain titles begin "The" ("The bracket"), so a sentence that carried one
// read "won The bracket" and a share line "The The bracket table". A name a host gave is theirs and stays as written.
for (const [title, mid] of [['The bracket', 'the bracket'], ['The daily streak', 'the daily streak'], ['The box pool', 'the box pool'],
  ['The Office Cup', 'The Office Cup'], ['Second-chance bracket', 'Second-chance bracket'], ['NFL pick\u2019em', 'NFL pick\u2019em'],
  ['Theatre night', 'Theatre night'], ['The 2027 bracket', 'The 2027 bracket']])
  assert.equal(inLine(title), mid, `${title} inside a sentence`);
// every plain title of ours is read the same way wherever a sentence carries it
const picksPage = read('src/pages/Picks.tsx');
assert.ok(picksPage.includes('`won ${inLine(board.title)}`') && picksPage.includes('in ${inLine(board.title)}`'), 'the winner\u2019s card');
assert.ok(picksPage.includes('`My calls in ${inLine(board.title)}.`'), 'the share line of a member\u2019s calls');
assert.ok(read('src/lib/poolWeek.ts').includes('`Top of ${inLine(g.title)}`'), 'the week card');
assert.ok(!/`The \$\{g\.title\} /.test(read('src/pages/Pool.tsx')), 'no share line says "The The bracket table"');
for (const f of ['src/pages/Picks.tsx', 'src/pages/Pool.tsx', 'src/lib/poolWeek.ts', 'src/components/PoolTable.tsx']) {
  const bare = read(f).replace(/\/\/[^\n]*/g, '').match(/.{0,20}\b(won|in|of|from) \$\{(board|g)\.title\}.{0,20}/);
  assert.equal(bare, null, `${f} carries a bare title in a sentence: ${JSON.stringify(bare?.[0])}`);
}
// a finished game whose score has not come says Final in the bet math sheet, never "null\u2013null"
assert.ok(/us == null \|\| them == null \? 'Final'/.test(mathSheet), 'a final with no score says Final');
assert.ok(!/\$\{home \? g\.home_score : g\.away_score\}/.test(mathSheet), 'no score is written without asking whether it is there');

// 10. A tie. A challenge that ends dead even, or a pick that lands right on its line, is a push in the trade's words. The
// app says what happened: a tie, or a pick that counts for nobody. And conceding a challenge is coins, with no banknote.
app(true);
for (const [from, to] of [
  ['Push', 'Tie'], ['Push (tie)', 'Tie'], ['Push, coins returned', 'A tie, coins returned'], ['Push: stakes returned', 'A tie: coins returned'],
  ['a push', 'a tie'], ['Dead even is a push.', 'Dead even is a tie.'], ['A push moves nothing.', 'A tie moves nothing.'],
  ['Landing exactly on the line is a push.', 'Landing exactly on the line counts for nobody.'],
  ['A push: it landed right on the line', 'No point either way: it landed right on the line'],
  ['A line hit exactly is a push, for nobody.', 'A line hit exactly counts for nobody.'],
  ['Tracked from the box scores and settled automatically. Ties push.', 'Tracked from the box scores and settled automatically. A tie returns the coins.'],
  ['Conceded. Pay up. 💸', 'Conceded. The coins are theirs.'],
]) assert.equal(said(from), to);
assert.ok(said('Your side has to cover; landing right on the line is a push. ').endsWith('landing right on the line counts for nobody. '));
assert.ok(said('Pools show each entrant\'s share of the pot minus their buy-in. Pushes return every stake.').endsWith('A tie returns the coins.'));
assert.ok(said('the underdog can lose by less. Landing right on the number is a push, worth nothing.').endsWith('Landing right on the number is worth nothing.'));
// the three lines the database writes about one, a member's own title left as it was given
for (const [from, to] of [
  ['🤝 Push: "Push it to Friday" ended dead even. Coins back to both.', '🤝 A tie: "Push it to Friday" ended dead even. Coins back to both.'],
  ['⚖️ Commissioner ruling: "Late pool" is a push, coins back to everyone. Both were hurt.', '⚖️ Commissioner ruling: "Late pool" is a tie, coins back to everyone. Both were hurt.'],
  ['Kansas City right on 10.5, a push', 'Kansas City right on 10.5, which counts for nobody'],
]) { assert.equal(plainLine(from), to); assert.equal(plainLine(to), to, 'a second reading changes nothing'); }
// the database still writes them the way these rules read them
const sqlNow = readdirSync(new URL('supabase/migrations/', root)).filter((f) => f.endsWith('.sql')).map((f) => read(`supabase/migrations/${f}`)).join('\n');
assert.ok(sqlNow.includes(`'🤝 Push: "%s" ended dead even. Coins back to both.'`) && sqlNow.includes(`"%s" is a push, coins back to everyone%s'`) && sqlNow.includes(`'%s right on %s, a push'`));
// an ordinary sentence with the word in it is somebody's, and stays whole
for (const s of ['That goal gave the Oilers a push in the third.', 'Push the pace, Todd.', 'A push from the bench got them going', 'Send yourself a test push from your profile', 'Push: the new alert is on', 'Pay up, Darin.'])
  assert.equal(plainLine(s), s, `${JSON.stringify(s)} is somebody's sentence`);
app(false);
assert.equal(said('Push, coins returned'), 'Push, coins returned', 'the site keeps its words');
// and no page says it outside said(): comments, what said() is handed, the bets column and code's own push() are taken out
for (const f of ['src/pages/Bets.tsx', 'src/components/BetMath.tsx', 'src/components/HomeCards.tsx', 'src/components/WinTotals.tsx', 'src/components/Pickem.tsx', 'src/lib/poolGames.ts']) {
  const bare = read(f).replace(/\/\/[^\n]*/g, '').replace(/said\((['`])(?:(?!\1)[^\\]|\\.)*\1\)/g, '').replace(/said`[^`]*`/g, '')
    .replace(/\.push\b|'push'|\bpush[:,)]|\bpush =|\bpush\?/g, '');
  const left = bare.match(/.{0,30}(\b[Pp]ush(es)?\b|Pay up).{0,30}/);
  assert.equal(left, null, `${f} says ${JSON.stringify(left?.[0])} outside said()`);
}

// 11. The game where clubs are dealt from a hat. Apple's rule 5.3 has rules of its own for anything called a sweepstake,
// so the store app calls the game by the hat it was always drawn from. Every sentence the database writes about one
// reads as a sentence, a second reading changes nothing, and none is left with the word.
for (const [from, to] of [
  ['The sweepstake', 'The hat'],
  ['🎩 You drew Buffalo and Detroit in the sweepstake.', '🎩 You drew Buffalo and Detroit from the hat.'],
  ['🎩 The sweepstake is drawn: 12 clubs dealt to 6 players. Hold the champion and you win it.', '🎩 The hat is drawn: 12 clubs dealt to 6 players. Hold the champion and you win it.'],
  ['🎩 The sweepstake is over: Dallas won it, and nobody held them.', '🎩 The hat is over: Dallas won it, and nobody held them.'],
  ['🏆 The sweepstake is won: Sam held Kansas City.', '🏆 The hat is won: Sam held Kansas City.'],
  ['No sweepstake to draw here', 'No hat to draw from here'],
  ['The sweepstake needs a round whose matchups are all set and not started', 'The hat needs a round whose matchups are all set and not started'],
  ['the daily streak or the sweepstake, from the Host page.', 'the daily streak or the hat, from the Host page.'],
]) { assert.equal(plainLine(from), to); assert.equal(plainLine(to), to, 'a second reading changes nothing'); assert.ok(!BETTING.test(to), to); }
// every sentence any migration writes with the word, read the way the app reads it
const hatLines = [...sqlNow.matchAll(/'((?:[^'\n]|'')*sweepstake(?:[^'\n]|'')*)'/gi)].map((m) => m[1].replaceAll("''", "'"));
assert.ok(hatLines.length >= 10, `${hatLines.length} sentences about it in the migrations`);
for (const s of hatLines) { const a = plainLine(s); assert.ok(!/sweepstake/i.test(a) && plainLine(a) === a, a); }
// the page's own words: the kind's name, the events it is offered on, the share card and its line
app(true);
assert.equal(said('The sweepstake'), 'The hat');
assert.equal(said('The playoff sweepstake'), 'The playoff hat');
assert.equal(said('My sweepstake'), 'My draw');
assert.equal(said('in the sweepstake.'), 'from the hat.');
assert.equal(inLine(said('The sweepstake')), 'the hat', 'inside a sentence: "won the hat"');
app(false);
assert.equal(said('The sweepstake'), 'The sweepstake', 'the site keeps the name');
// and no file of the site says the word outside said(): the what's-new list is read through said() where it is drawn
for (const f of ['src/lib/poolGames.ts', 'src/lib/comingEvents.ts', 'src/components/Sweep.tsx', 'src/pages/Picks.tsx', 'src/pages/Pool.tsx', 'src/pages/NewPool.tsx', 'src/lib/poolHero.ts']) {
  const bare = read(f).replace(/\/\/[^\n]*/g, '').replace(/said\((['`])(?:(?!\1)[^\\]|\\.)*\1\)/g, '').replace(/said`[^`]*`/g, '');
  assert.ok(!/sweepstake/i.test(bare), `${f} says it outside said()`);
}
assert.ok(BETTING.test('a sweepstake') && BETTING.test('Sweepstakes'), 'the guard knows the word');

// 12. The one call a round that counts double in Call the score. The site calls it the banker, as the football pools
// did, and that is a bettor's word for a sure thing: in the app it is the star pick, after the star it is marked with.
for (const [from, to] of [
  ['Call the score of every match, round by round. The exact score is 3 points, the right result 1, and the banker you pick each round counts double.',
    'Call the score of every match, round by round. The exact score is 3 points, the right result 1, and the star pick you choose each round counts double.'],
  ['Everyone calls the score of every match. The exact score is 3 points, the right result 1, and a banker each week counts double. No coins, just bragging rights.',
    'Everyone calls the score of every match. The exact score is 3 points, the right result 1, and a star pick each week counts double. No coins, just bragging rights.'],
  ['exact score 3, result 1, banker ×2', 'exact score 3, result 1, star pick ×2'],
  ['Banker ×2', 'Star pick ×2'], ['Make it my banker', 'Make it my star pick'],
  ['🎯 Spot on: Northgate 2-1 Harbour City. +6 with your banker', '🎯 Spot on: Northgate 2-1 Harbour City. +6 with your star pick'],
  ['Your banker has kicked off; it stands', 'Your star pick has kicked off; it stands'],
  ["Pick a banker that hasn't kicked off", "Choose a star pick that hasn't kicked off"],
]) { assert.equal(plainLine(from), to); assert.equal(plainLine(to), to, 'a second reading changes nothing'); assert.ok(BETTING.test(from) && !BETTING.test(to), to); }
// every sentence any migration writes with the word: a column, an argument and a piece of JSON are names, not sentences
const starLines = [...sqlNow.matchAll(/'((?:[^'\n]|'')*\bbanker\b(?:[^'\n]|'')*)'/gi)].map((m) => m[1].replaceAll("''", "'")).filter((s) => /[A-Za-z]{3} [a-z]{2}/.test(s) && !/^\s*[{[]/.test(s));
assert.ok(starLines.length >= 4, `${starLines.length} sentences about it in the migrations`);
for (const s of starLines) { const a = plainLine(s); assert.ok(!/banker/i.test(a) && plainLine(a) === a, a); }
// the page's own words, and the site's, which keep the name
app(true);
assert.equal(said('Make it my banker'), 'Make it my star pick');
app(false);
assert.equal(said('Make it my banker'), 'Make it my banker', 'the site keeps the name');
// and neither file says it outside said(): comments, what said() is handed and the code's own names are taken out
for (const f of ['src/lib/poolGames.ts', 'src/pages/Predictor.tsx']) {
  const bare = read(f).replace(/\/\/[^\n]*/g, '').replace(/said\((?:[^()]|\([^()]*\))*\)/g, '')
    .replace(/\b(?:set|saved|p_)[Bb]anker\b|\bbanker(?:Now|Locked)\b|\.banker\b|\bbanker[:,;)\]? ]|\[banker\b/g, '');
  const left = bare.match(/.{0,30}banker.{0,30}/i);
  assert.equal(left, null, `${f} says ${JSON.stringify(left?.[0])} outside said()`);
}

console.log('drawn words ok');
