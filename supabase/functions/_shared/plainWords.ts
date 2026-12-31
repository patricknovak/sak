// The store app's own words for a fantasy league's coin games (30 December 2026, Patrick: "Take them out"). The coins are
// play money and never leave the game, but "Side Bets", "the Book" and "odds" read like a betting app to a person who
// meets this one for the first time, Apple's reviewer included. Inside the app the same screens say Challenges, the
// Board, prices and calls; the site says what it always has. docs/DEVELOPMENT.md §9.174.
//
// One list for the pages (src/lib/plainWords.ts) and for the alerts a phone's app is sent (push/index.ts).
type Swap = readonly [RegExp, string];

// whole sentences first, where a word for a word would read badly; then the words, longest first
const SWAPS: readonly Swap[] = [
  [/What are we betting on\?/g, 'What is the question?'],
  [/Options and decimal odds \(2\.00 = double your stake\)/g, 'Options and prices (2.00 = double your coins)'],
  [/\bYour stake leaves your bank now and opens\b/g, 'Your coins leave your bank now and open'],
  [/\bthe odds (each one lasts|a player is)\b/g, 'the chance $1'],
  [/\bthe odds pull\b/g, 'the forecasts pull'],
  [/\blong odds this year\b/g, 'a long road this year'],
  [/\bkeeper bets on the future\b/g, 'keepers for the future'],
  [/\bCareer winnings\b/g, 'Career results'],
  [/\bthe prize pots, payouts and\b/g, 'the totals and'],
  [/Betting closes/g, 'Calls close'],
  [/Betting is over for this one/g, 'Calls are closed for this one'],
  [/Betting is off for your pass/g, 'Challenges are off for your pass'],
  [/what to bet on/g, 'what to call'],
  [/how you bet\b/g, 'how you call'],
  [/how everyone bet\b/g, 'how everyone called it'],
  [/\bno more bets\b/g, 'no more calls'],
  [/\b([Nn])o bets in\b/g, '$1o calls in'],
  [/\bBet this game\b/g, 'Call this game'],
  [/\bBet on anything\b/g, 'A challenge on anything'],
  [/\bBet (St\. Patrick )?coins on\b/g, 'Put $1coins on'],
  [/\bTake the bet\b/g, 'Take it on'],
  [/\bchat, DM and bet\b/g, 'chat, DM and take on challenges'],
  [/\bfor a bet\b/g, 'for a call'],
  [/\bplace a bet\b/g, 'start a challenge'],
  [/\bPlace a bet\b/g, 'Start a challenge'],
  [/\bLay odds, track it live\b/g, 'Set the terms, track it live'],
  [/\bOdds on any bet: lay\b/g, 'Uneven terms on any challenge: give'],
  [/\bOdds: what you risk\b/g, 'Terms: what you put up'],
  [/\bgave odds:/g, 'gave uneven terms:'],
  // the terms of a challenge, as the form and the sheet that explains one say them. The words that stand between two
  // GMs' names are handed over by themselves, so a name is never read through the list
  [/\bEven money: each side risks\b/g, 'Even terms: each side puts up'], [/\bEven money: /g, 'Even terms: '],
  [/\bthe favourite, you get paid more\b/g, 'the favourite, you win more'],
  [/^You risk$/, 'You put up'], [/^risks$/, 'puts up'], [/^at risk against$/, 'put up against'],
  // the box for what else two GMs play for (a two-four, dinner): it is not their coins
  [/^Stakes \(optional\)$/, 'Anything else on it (optional)'],
  // dead even, or right on a line: the trade calls it a push. The app says what happened, a tie, or that the pick counts
  // for nobody. Whole phrases only, since "a push" is an ordinary thing for the voice or a member to say
  [/^🤝 Push: /u, '🤝 A tie: '], [/\bis a push, coins back\b/g, 'is a tie, coins back'],
  [/^Push(?: \(tie\))?$/, 'Tie'], [/^Push, coins returned$/, 'A tie, coins returned'], [/^Push: (?:stakes|coins) returned$/, 'A tie: coins returned'],
  [/^a push$/, 'a tie'], [/\bDead even is a push\b/g, 'Dead even is a tie'], [/^A push moves nothing\.$/, 'A tie moves nothing.'],
  [/\bTies push\./g, 'A tie returns the coins.'], [/\bPushes return (?:every stake|all the coins)\./g, 'A tie returns the coins.'],
  [/\b([Ll])anding (right|exactly) on the line is a push\b/g, '$1anding $2 on the line counts for nobody'],
  [/^A push: it landed right on the line$/, 'No point either way: it landed right on the line'],
  [/\bLanding right on the number is a push, worth nothing\b/g, 'Landing right on the number is worth nothing'],
  [/\bA line hit exactly is a push, for nobody\b/g, 'A line hit exactly counts for nobody'],
  [/\b(right on [\d.]+), a push\b/g, '$1, which counts for nobody'],
  // what the page says to the GM who concedes a challenge: it is coins, and no banknote
  [/^Conceded\. Pay up\. 💸$/u, 'Conceded. The coins are theirs.'],
  [/\brisks what\b/g, 'puts up what'],
  [/\bthe coin sportsbook\b/g, 'coins on tonight’s games'],
  [/\bNet = what a ticket paid minus its stake\b/g, 'Net = what a call paid minus the coins put on it'],
  [/\bhands every stake back\b/g, 'hands all the coins back'],
  [/\breturn every stake\b/g, 'return all the coins'],
  [/\bEvery stake goes back\b/g, 'All the coins go back'],
  // a coin history line for a call on the Board, as the database starts it ("Book: EDM @ TBL: who wins? · EDM @ 1.76")
  [/^Book( win| refund \(void\))?: /, 'Board$1: '],
  // a question that is voided, in the pool's chat line and in the rule of a match that settles itself
  [/\bevery stake refunded\b/g, 'all the coins handed back'],
  [/\bthe house keeps (\d+%)/g, '$1 is kept back'],
  [/\bThe house keeps an? (\d+%) edge\b/g, 'The Board keeps $1'],
  [/\(10% edge in play/g, '(10% kept in play'],
  [/\bhigh ROI\b/g, 'high return'],
  [/\bMoneyline odds\b/g, 'Winner prices'],
  [/\bAt the Book\b/g, 'On the Board'],
  [/\bat the Book\b/g, 'on the Board'],
  [/\bat the odds shown\b/g, 'at the price shown'],
  [/\bat real odds\b/g, 'at prices worked out from the season'],
  [/\bOdds move with\b/g, 'Prices move with'],
  [/\bkeeps the odds\b/g, 'keeps the price'],
  [/\bsee the odds, and\b/g, 'see the price, and'],
  [/\bcustom odds\b/g, 'custom prices'],
  [/\bOdds for option\b/g, 'Price for option'],
  [/\bDecimal and American odds\b/g, 'Two ways of writing the price'],
  [/\bstake × odds\b/g, 'their coins × the price'],
  [/\bits odds gave it\b/g, 'its price gave it'],
  [/\bodds said\b/g, 'prices said'],
  [/\bmoneyline \(odds from\b/g, 'the winner (prices from'],
  [/\bAgainst the spread\b/g, 'With a head start'],
  [/\bagainst the spread\b/g, 'with a head start'],
  [/\bcover its line\b/g, 'beat its line'],
  [/\bwhat the bookmakers gave the same side\b/g, 'the forecast for the same side'],
  [/\bbookmakers?\b/g, 'forecasters'],
  [/\bmakes back its stake\b/g, 'makes back its coins'],
  [/🎯 Sharp\b/gu, '🎯 Best eye'],
  [/\bSharp: best return per coin staked \(3\+ tickets\)/g, 'Best eye: best return per coin (3+ calls)'],
  [/🐳 Whale\b/gu, '🐳 All over it'],
  [/\bWhale: most coins\b/g, 'All over it: most coins'],
  [/\bROI\b/g, 'return'],
  [/\bin the money\b/g, 'in the top places'],
  [/\beven money\b/g, 'even'], [/\bcoins riding\b/g, 'coins in play'], [/\briding\b/g, 'in play'],
  [/\bover ?\/ ?under\b/g, 'over or under'], [/\bOver ?\/ ?under\b/g, 'Over or under'],

  // the Book
  [/\bBook tickets\b/g, 'Board calls'], [/\bBook ticket\b/g, 'Board call'],
  // the night's line in the chat and on the home page's wire, which starts with the word and no "The"
  [/^📖 Book settled /u, '📖 The Board settled '],
  [/\b([Tt])he Book\b/g, '$1he Board'], [/([’'])s Book\b/g, '$1s Board'], [/\bBook (market|leaderboard|Brier)\b/g, 'Board $1'],
  [/\bsportsbooks?\b/gi, 'board'],
  // tickets
  [/\b(P|p)lace a ticket\b/g, (m: string) => (m[0] === 'P' ? 'Make a call' : 'make a call')] as unknown as Swap,
  [/\bplaced a ticket\b/g, 'made a call'], [/\bTicket placed\b/g, 'Call made'], [/\bfirst ticket\b/g, 'first call'],
  [/\bTickets until\b/g, 'Calls until'], [/\bTickets\b/g, 'Calls'], [/\btickets\b/g, 'calls'], [/\bTicket\b/g, 'Call'], [/\bticket\b/g, 'call'],
  // the ways to call a game
  [/\bMoneylines\b/g, 'Winners'], [/\bmoneylines\b/g, 'winners'], [/\bMoneyline\b/g, 'Winner'], [/\bmoneyline\b/g, 'winner'],
  [/\b(Player|player|Season|season) prop(s?)\b/g, '$1 line$2'], [/\bNHL futures\b/g, 'NHL season'], [/\bSeason futures & props\b/g, 'Season & player lines'],
  [/\bfutures\b/g, 'season calls'], [/\bFutures\b/g, 'Season calls'],
  [/\b([Pp])rop sheet(s?)\b/g, (_: string, p: string, s: string) => `${p === 'P' ? 'Q' : 'q'}uestion sheet${s}`] as unknown as Swap,
  // a question sheet's own title, as the database writes it for its game ("Props · Week 15: BUF at KC"): it is a sheet of
  // questions on one game, which the player lines below are not
  [/\bProps · /g, 'Question sheet · '],
  [/\bprop call\b/g, 'question'], [/\bProps\b/g, 'Player lines'], [/\bprops\b/g, 'player lines'], [/\bprop\b/g, 'question'],
  // the game where everyone in a pool is dealt clubs from a hat. Apple's rule 5.3 has rules of its own for anything
  // called a sweepstake (who sponsors it, its official rules), and this is a pool's own game with no prize: in the app
  // it is the hat it was always drawn from
  [/\bMy sweepstake\b/g, 'My draw'], [/\bin the sweepstake\./g, 'from the hat.'],
  [/\bNo sweepstake to draw here\b/g, 'No hat to draw from here'],
  [/\bsweepstakes?\b/g, 'hat'], [/\bSweepstakes?\b/g, 'Hat'],
  // the one call a round that counts double in Call the score. The site calls it the banker, as the football pools
  // did: a bettor's word for a sure thing. In the app it is the star it was always marked with
  [/\bthe banker you pick each round\b/g, 'the star pick you choose each round'], [/\bPick a banker that\b/g, 'Choose a star pick that'],
  [/\bBanker(s?)\b/g, 'Star pick$1'], [/\bbanker(s?)\b/g, 'star pick$1'],
  // side bets
  [/\bbet challenge\b/g, 'challenge'], [/\b([Ss])ide[- ][Bb]et(s?)\b/g, (_: string, c: string, s: string) => `${c === 'S' ? 'C' : 'c'}hallenge${s}`] as unknown as Swap,
  [/\bbets settled\b/g, 'challenges settled'],
  [/\bBets\b/g, 'Challenges'], [/\bbets\b/g, 'challenges'], [/\bBet\b/g, 'Challenge'], [/\bbet\b/g, 'challenge'],
  [/\bBetting\b/g, 'Calling'], [/\bbetting\b/g, 'calling'],
  // what is put in and what comes out
  [/\bBoth stakes\b/g, 'Both sides’ coins'], [/\bthe two stakes\b/g, 'the two sides'], [/\bYour stake leaves\b/g, 'Your coins leave'], [/\b([Yy])our stake\b/g, '$1our coins'],
  [/\bdouble your stake\b/g, 'double your coins'], [/\bstaked\b/g, 'put in'], [/\bStakes?\b/g, 'Coins'], [/\bstakes?\b/g, 'coins'],
  // the coins a game holds are a total, never a prize: the App Store page says Super Pools gives none, and a squares
  // grid's first tile said PRIZE (docs/DEVELOPMENT.md §9.187). Whole phrases first, so a sentence still reads like one
  [/\btook the pot\b/g, 'took it all'], [/\b(takes?|taking) the pot\b/g, '$1 it all'], [/\bPot to the winner\b/g, 'Winner takes it all'], [/\bpot to the winner\b/g, 'winner takes it all'],
  [/\bsplits the whole pot\b/g, 'splits it'], [/\bThe whole pot was paid out\b/g, 'Every coin was paid out'], [/\bthe whole pot goes\b/g, 'all of it goes'],
  [/\bsplit the pot\b/g, 'split it'], [/\b(the [\d,]+ \S+) pot\b/gu, '$1'], [/\band the pot pays\b/g, 'and the grid pays'],
  [/\bprize pots\b/g, 'totals'], [/\bpots\b/g, 'totals'], [/\bPot\b/g, 'Total'], [/\bpot\b/g, 'total'],
  [/\b([Aa]) buy-in\b/g, '$1n entry'], [/\bbuy-ins\b/g, 'entries'], [/\bbuy-in\b/g, 'entry'], [/\bBuy in\b/g, 'Join in'], [/\bbuys in(to)?\b/g, (_: string, to?: string) => (to ? 'joins' : 'joins in')] as unknown as Swap, [/\bto buy in\b/g, 'to join in'],
  // what a league plays for has a name, and is a trophy: the commissioner's own pages said "Prizes" over the boxes for them
  [/^Prizes$/, 'Trophies'], [/\bthe colour, the prizes and the coins\b/g, 'the colour, the trophies and the coins'], [/\bcolour, prize names and the coins\b/g, 'colour, trophy names and the coins'],
  [/^no payout$/, 'no coins'], [/\bany payouts are taken back\b/g, 'any coins paid are taken back'],
  [/\bpayouts\b/g, 'shares'], [/\bpayout\b/g, 'share'], [/\bPayout\b/g, 'Share'], [/\bWinnings\b/g, 'Coins won'], [/\bwinnings\b/g, 'coins won'],
  [/\bOdds\b/g, 'Chances'], [/\bodds\b/g, 'chances'],
  // the pictures that go with them
  [/🎰/gu, '🏆'], [/🎲/gu, '🎯'], [/🎟️?/gu, '✅'],
];

export const plain = (text: string): string => SWAPS.reduce((t, [from, to]) => t.replace(from, to as string), text);

// What a betting word looks like, in capitals too: the tests ask it of every page (plain-words) and of every text that goes on the app's
// page in the store (store-words). `plain` above rewrites; this only finds.
export const BETTING = /\b(bets?|betting|bettors?|wager(s|ed|ing)?|bookies?|bookmakers?|sportsbooks?|the book|book’s|odds|parlays?|moneylines?|stakes?|staked|pots?|payouts?|winnings|gambl(e|ed|es|ing)|casino|jackpot|over ?\/ ?under|against the spread|prop (sheet|bet|call)s?|buy-ins?|buys? in|sweepstakes?|bankers?)\b|[’']s Book\b|🎰/iu;

// a line the league's own voice wrote around what a member called something ('Sam wins the bet "I bet the Leafs lose"'):
// what stands in quotation marks is the member's, and is left as it was written
export const plainLine = (text: string): string => text.split(/("[^"\n]*"|“[^”\n]*”)/).map((x, i) => (i % 2 ? x : plain(x))).join('');
