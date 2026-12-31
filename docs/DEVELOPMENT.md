# How we build Super Pools

The review of how the product is being built, and the working method that comes out of it. `docs/SUPERPOOLS.md`
is what we build and in what order; `docs/EXPANSION.md` is what has to change before more leagues and sports;
this is how we build it so that every week of work lands, stays landed and makes the product smarter.
Reviewed 3 October 2026, after migrations 81 to 85 (Super Pools B1 to B4); reviewed again 8 October 2026, after migration 169
(the pool scoreboard): section 6 is that review; and on 11 October 2026, after migration 243, with Cloudflare Workers
Paid subscribed: section 1 and section 8 are that review.

## 1. Where we are

*As of 15 October 2026, migration 307.*

- **SaK**, the live league: eight GMs, used every night, on React 19 + Supabase (Postgres rules, edge functions, a
  scheduler) and an LLM voice (Garry, on Grok, metered per feature and league), served from Cloudflare. The season is
  under way: My Team's Tonight card, Sit or start and the compare tools, Lineup New (folded into My Team on 11 October:
  Week, League, Compare and Insights tabs, What if and an undo), the live scoreboard, the weekly
  review, NHL centre (Watch live joined its Scores tab on 11 October) with radio, lines and the game Book, one game sheet on every page and one live clock (8.5). The lineup optimizer was rebuilt on 10 October (a
  player with a game always outranks an idle one) and players on no NHL roster drop out of the free agents.
- **The tenancy is done and proven.** Phase 1's gate is met: the shadow league (league 2) matched SaK to the hundredth,
  team by team, on every full day from 3 to 10 October (`shadow_report(2)`, eight days, no team off by a hundredth).
  Phase 2 (people can join) is built: email sign-in, invites, the switcher, onboarding, league by host, one account for
  every pool, and since 10 October a fantasy league anyone in a pool can start themselves (`fantasy_start`).
- **Super Pools is live as prediction pools for any group.** The questions engine (LMSR prices in coins), packs, and a
  sports-pool engine with eleven kinds (pick'em, the series, the bracket, last one standing, Call the score, the box
  pool, prop sheets, squares, rank the teams, the daily streak, the sweepstake) on shared event tables fed for the NFL,
  MLB, the NHL playoffs, soccer, the NBA and March Madness; one scoreboard over every kind, chances to win, the learning
  loop; a centre per sport with news, standings, injuries and leaders (10 October). The start page offers every kind.
- **Use so far is the founder's.** Four prediction pools besides SaK, one or two members each, one pick between them
  and no chat (section 9.2, 13 October). The Love Is Blind gate (three pools, thirty players by 4 November) is the first
  real test of the product with strangers; the premiere is 14 October, and the week's build for it is section 9.5.
- 307 migrations; the flow test drives a whole fantasy season and every pool kind in SQL, with a second league beside
  each that must never see or change it; CI runs it, the build and the Worker's types on every pull request.

## 2. What is working, and stays

1. **SaK is the proving ground.** Every feature is built on the league that uses it nightly, then generalised by
   `league_id`. Real GMs find what tests miss.
2. **A plan of record with gates.** Blockers are named, ordered and closed with proof; a phase ends on a gate
   that is true or not, never on a feeling.
3. **Guardrails as tests.** `tenancy.sql` fails the build when a table, view or function breaks the league
   boundary. Its reviewed lists are the debt register and only get shorter.
4. **Compatibility first.** A change keeps the old readers working while the new ones arrive (SaK's points
   stayed on `player_games.fpts` while every reader moved to `league_games`), and the new path is proven to
   reproduce the old numbers exactly before anything switches.
5. **Verify against live before replacing.** Before a migration replaces functions, their live text is
   fingerprinted (whitespace and comments stripped, md5) and compared with the repo, so nothing that only
   exists on live is overwritten.
6. **Costs are measured.** Every paid call is metered by feature and league, and a spike notifies the owner.

## 3. What slowed us down, and the fix

| Problem | What it cost | Fix |
|---|---|---|
| Database changes went through SQL files pasted by hand, because the Supabase connector held any statement with `drop` or `delete` for a confirmation a cloud session can't give. | B1 to B4 waited on a paste. PR #73 merged while its SQL wasn't live (harmless, no site change); PR #74 merged the same way and its site change read views that didn't exist yet, so the live player list failed until the #75 hotfix. | Direct database changes through `scripts/db.sh` (Supabase's Management API) with `SUPABASE_ACCESS_TOKEN` set in the cloud environment's settings: the connector's hold is its own and stayed on with the tools set to allowed. The connector stays for reads and hold-free SQL. Rule: a pull request merges only after its migration is live and verified. The paste file stays as the fallback. |
| Nothing ran the tests on a pull request; the only check was Vercel's landing preview. | A broken migration or build could reach `main`; the site deploys itself from `main`. | `.github/workflows/test.yml`: build, the stat parser and the whole database flow test on every pull request and push. |
| Edge functions were deployed by hand, full files pasted through the connector (with the `\u` escaping trap). | Slow, and a function could lag `main`. | `.github/workflows/functions.yml` deploys every function on merge once the `SUPABASE_ACCESS_TOKEN` secret is added in GitHub. Until then, the connector as before. |
| Production is the only database. | Every migration lands on the league people are using tonight. | Decided (Patrick, 3 October 2026): no staging project. SaK is the live test bed and the product grows around it; the safety comes from the release order, the flow test on every pull request, fingerprints before and checks after every migration, and the shadow league. |
| One 1,750-line flow test with shared session state. | Two false failures this week from a test still signed in as the north GM. | Each section ends signed out (`reset role` plus an empty `request.jwt.claim.sub`); the file splits by area as it is touched. |
| The plan's lists drift from what has landed. | Time spent re-reading what is done. | Update `docs/SUPERPOOLS.md` section 7 and `docs/EXPANSION.md` in the same pull request as the work. |

**Compatibility debt to retire** once Phase 1's gate is passed and the edge functions read the league views:
`player_games.fpts` and `players.proj / last_fp / rank` (SaK's numbers kept for old readers), `stat_corrections.old_fpts
/ new_fpts`, `fund.id` (the fund is keyed by league since migration 95), and, since migrations 203 and 204, the old
`survivors`, `survivor_picks`, `predictors` and `predictor_picks` tables (copied into `pool_games` and `pool_picks`, read by
nothing). Each holds data, so each goes on Patrick's yes. *Retired 12 October 2026 (the gate passed 11 October):* the
`*_before_*` function signatures, `survivor_start_before_end` and `run_auto_lineups` (migration 250: nothing called them),
and `src/data/history.ts` with its generator (the history lives in the database since migration 89).

## 4. The knowledge base: every league makes every league smarter

What sets Super Pools apart is not one feature; it is that the product learns. Every league that has ever played
on it, and every league imported with its history, should make the tools better for all of them. Three layers,
built in this order:

1. **League memory.** A league's past lives in the database, not in code: seasons, final standings, champions
   and last places, prizes, drafts, keepers, trades and transactions, by `league_id`. SaK's history moved out of
   code into the database (migration 89); imports (Yahoo, ESPN and Fantrax now; CBS by paste) bring a league's past with it. Garry,
   the trade and draft tools and the history pages read it. Every league starts with its own story.
2. **The prediction log.** Everything the product predicts is written down with its inputs and scored when the
   result is in: projections, lineup choices, trade grades, draft and keeper grades, the Book's odds, Garry's
   picks. Calibration (how far off, which way, for whom) shows on an operations page next to the costs, and the
   models are tuned from it. Started early it compounds: every night of the season not logged is lost.
3. **Pool intelligence.** Cross-league signals, aggregated and anonymous, read per scoring profile: where players
   go in drafts, what keepers are worth, the prices trades actually close at, which pickups paid off, how
   lineups are set. Each new league sharpens every league's valuations. A league can opt out; nothing is shown
   from fewer than five leagues; no league's own moves are ever visible to another.

Garry sits on top of all three: his memory per league exists today; he gains the league's history, the
results of his own past calls, and what the wider pool knows.

## 5. The order of work from here

**Reordered 4 October 2026 (Patrick): prediction pools and the Love Is Blind test come first, soccer next** (`docs/POOLS.md`,
`docs/SUPERPOOLS.md` P1 to P5). The engine lands as migration 145 with its two-league flow-test section; the Love Is
Blind pool opens before the 14 October premiere; soccer prediction pools follow on API-Football. **Added 5 October 2026 (Patrick): sports pools ask which kind of pool, and each sport gets a centre**
(`docs/POOL-TYPES.md`, `docs/SUPERPOOLS.md` P6 to P9). The World Series is the test: the pool-games engine with series
pick'em and rank the teams before the LCS (11 October), squares and MLB centre before the World Series (23 October);
squares landed 6 October (migration 167).
The items below
continue alongside: the shadow-league gate runs to 10 October, Cloudflare hosting finishes with the landing page.

1. **Land B1 to B4.** Done 3 October 2026: migrations 81 to 94 live and verified, nhl-sync and Garry deployed, the
   site reads the league views (#81).
2. **The delivery pipeline.** Test workflow (done), direct database access (`SUPABASE_ACCESS_TOKEN` in the cloud
   environment, read by new sessions), function deploys from CI (the GitHub secret), no staging (decided).
3. **Start the shadow league** (Phase 1's gate): a copy of SaK's teams, running alongside for a week of real games
   while the next steps are built. It is the real proof that B1 to B4 hold. Built (migrations 92 and 93):
   `open_shadow_league(1, 'sak-shadow')` makes it (SaK's rules and profile, a team per GM team, the same rosters,
   active); `shadow_sync()` mirrors rosters and slots every minute; `shadow_report(league)` lays each day's points
   side by side with the difference, which must be zero from its first full day. Opened 3 October 2026 as league 2
   (`sak-shadow`); its first full day is 3 October. *Day one held (checked 4 October):* all eight teams scored the same
   on 3 October in both leagues (225.10 points each side, no team off by a hundredth); the shadow's Garry posted only in
   its own chat, its costs were metered to league 2 ($0.0067 over 5 calls), and its notifications went to its own teams,
   which have no owners or phones, so no SaK GM heard anything. The gate needs a week of such days (to 10 October).
   *Six days held (checked 9 October):* every day from 3 to 8 October matched team by team, no team off by a hundredth
   (3 October now reads 226.10 on both sides after a stat correction); 9 October closes the week. *The gate is met
   (checked 11 October):* every full day from 3 to 10 October matched for all eight teams, a difference of 0.00 each
   day. The shadow league was archived on 28 October 2026 (migration 340) and its sync stopped (341).
4. **The prediction log**, small and early (migration 87, built): `predictions`, written each morning for every
   rostered player playing that night (`predict_tonight`) and scored the next morning on the league's own points
   (`score_predictions`), with `prediction_accuracy` by week and `book_calibration` (the Book's odds against what
   happened, read from the markets). Trades next (migration 102): every approved trade logs a `trade_value` per team,
   the rest-of-season points of the players coming in less those going out, scored at the end of the regular season
   on what they actually scored. Drafts and keepers next (migration 115): when a draft is done, each team's draft class
   (`draft_value`) and keepers (`keeper_value`) are forecast for the regular season the same way, and scored at its end
   on what those players scored. Garry's picks next (migration 123): every pick he hands a GM at the Book is a
   `garry_pick` (the chance its odds gave it, once per market and option), scored 1 or 0 when the market settles, so
   the Calibration page shows whether his picks come in more often than the prices say. The auto-pilot's choices next
   (migration 132): every lineup it sets is an `auto_lineup` call (its starters' expected points, the starters in
   `predictions.detail`), scored once the night is final on what they scored, void if the GM changed the lineup after
   it. Head-to-head win chances next (migration 137): each morning nhl-sync logs every points matchup's chance for its home side (`h2h_win`, the same forecast the site shows, now in `_shared/forecast.ts`), scored 1, 0 or a half when the week ends. The pickup advisor's suggestions next (migration 138): a pickup a GM makes from it logs the lineup points it promised (`pickup`, points leagues), scored when the stretch is over on what the new player scored in that lineup less what the dropped one scored (migration 139: a call needs the move itself in the transaction log, and both sides count the games that start after the call; migration 142: the drop is the one made with the add, and the advisor's promise leaves out tonight's games already under way). The Calibration page
   (`#/calibration`, platform admins, beside Costs) shows how far off the nightly calls run and which way, the Book's
   priced chances against how often they came in (with its Brier score), and what is still waiting on results.
5. **B6 money and the Fund**: money per league (migration 86), and both are options a league turns on (migration
   95, Patrick's call): `league_rules.features` holds `money` and `fund`; SaK has both, a new league neither; the
   ledger refuses lines in a league without money; the Fund is one per league with its own prices. Then the medium
   SQL items. Phase 1 done.
6. **League memory**: history into the database (part of B7) with SaK's past as the first import. Tables built
   (migration 89: `league_seasons`, `season_results`, `league_all_time_base` and the `league_all_time` view,
   `league_trophies`, `league_timeline`, `league_rule_text`), loaded with SaK's history from `history.ts`; the all-time
   table matches the site's to the cent. The site reads them (`useHistory()`, `src/lib/history.ts`): every page that
   showed SaK's past reads the caller's league's rows, and a league with no past shows none. Garry reads them as his
   record book (each season's champion and last place, titles by GM). A commissioner writes past seasons in from the
   League page (migration 114, `commish_set_season`, `commish_delete_season`), so a league that played elsewhere
   arrives with its champions and final tables. A season's final table can be pasted straight from Yahoo, ESPN, Fantrax,
   CBS or a spreadsheet (`src/lib/historyPaste.ts`, tested in `test:nhl`): the team, its GM and its points come through,
   linked to today's team by name. A league that played on Yahoo brings every season Yahoo kept in one go (the `history` task walks the league's renew chain; the commissioner ticks the seasons on the League page). ESPN (11 October) and Fantrax (12 October) the same way, from their public APIs in the browser; CBS needs a sign-in, so it stays on paste.
7. **Phase 2, people can join** (under way: email sign-in with reset codes, invites, the join page and the switcher done
   3 October 2026, migrations 103 to 105; onboarding part 1, the Platform page, the readiness checklist, going live and
   the league identity editor, migration 106; league by host, migration 107; realtime and presence per league; phones,
   migration 100; Garry's daily budget, migration 99). Cloudflare hosting (decided 3 October 2026, built as Workers): SaK live at
   `sak.superpoolsai.com` and the landing page on Cloudflare since 4 October; every address is served by Cloudflare; what
   is left of the move is retiring the GitHub Pages copy (EXPANSION B5 step 3). Workers Paid since 11 October: section 8.
8. **Pool intelligence** once a few leagues are playing, then the horizons in `docs/MARKET.md`. The order from here is
   section 8.4.

## 6. The pool infrastructure, in order (8 October 2026 review)

What is built gives every pool one shape: a game has a kind, an event and rules (`pool_games`), picks hidden until
they lock (`pool_picks`), results graded on read from the shared event tables, and one scoreboard over every kind
(`_pool_rows()`, the arrows, the climb alerts, the main game). What a pool still can't do, and the order to build it:

1. **Weekly pick'em on the engine.** A fixture kind: each round's matches, pick the winner (a draw where the sport
   has one), optional confidence points, each pick locking at its own kick-off, graded on read from `fixtures`. It runs
   on any competition with fixtures, so soccer has it today and the NFL the day its feed lands; it is the first kind
   built on fixtures rather than series, and the shape the survivor and Call the score move onto (item 4).
   *Built 8 October 2026 (migration 170):* the `pickem` kind, Classic or Confidence, on the Premier League and MLS today;
   the start page and the host's desk read `pool_event_list()` (the postseason events plus every competition with
   rounds); a round's end tells the pool who won it and each picker how they did; the scoreboard reads it as it reads
   every kind. A kind the site doesn't know yet reads plainly instead of breaking the page.
2. **The NFL on ESPN.** The `nfl` sports row, its competition, the ESPN scoreboard adapter (soccer-sync's, by sport),
   weekly rounds; pick'em and a second-half survivor on it; NFL centre's first version later.
   *Built 8 October 2026 (migration 171):* the `nfl` sports row (no draws, its rounds are Weeks) and the NFL's 2026 season
   on ESPN; soccer-sync reads ESPN by sport, the NFL week by week (weeks 1 to 18, the playoffs as 19 to 22 once their
   teams are set) through the same ingest and live task. Live with 272 games, weeks 1 to 4 final, so pick'em on the NFL
   starts from Week 5.
   *NFL centre and Match centre, first version, 8 October 2026 (site only):* `#/centre/<competition>` for any
   competition played in rounds: the round strip, every match with its score and the minute or quarter while it is on,
   your pick and the pool's split once it kicks off, and the table worked out from the results (points for soccer, the
   record for the NFL). In the More menu of a pool with a game on one. Odds came with migration 178. *Standings by
   division and conference, 9 October 2026 (migration 207):* a competition's groups are data on it
   (`competitions.detail.groups`, each with its parent and its clubs by short name, named by `group_word` and
   `parent_word`); the Table tab switches between the league, the conferences and the divisions (the NFL's eight
   divisions and two conferences, MLS's two conferences), each group's leader marked. *Box scores, the same day:*
   nhl-hub's `espn` task trims ESPN's public summary for one game (team stats, each side's passing, rushing and
   receiving leaders, every scoring play with the score after it; cached by the game's state), and each NFL game that
   has started opens its box score in NFL centre (`src/components/EspnBox.tsx`).
   *The survivor on the NFL, 8 October 2026 (migration 173):* last one standing runs on any competition played in
   rounds, in the sport's words (weeks and teams, a tie is out), to a last round (the competition's last known one, so
   an NFL survivor started now runs the regular season; whoever is still in then shares it). The start page and the
   host's Add a game offer it beside pick'em (`pool_event_list` kinds; `pool_game_start('survivor', ...)`), and the host
   can enter a member's pick (`survivor_host_pick`). Its reminders speak the sport too, with a last call before a
   round's final kick-off for anyone still without a pick, since the NFL's week opens on a Thursday (migration 179).
3. **The host's desk for every game.** Settle what the feed missed, pool by pool (an override on a result, never a
   change to the shared tables, with the reason on the record); enter a pick for a member who asked; change a rule
   until the first lock and freeze it after. Every pool type can then run with no feed at all.
   *Built 8 October 2026 (migration 172):* `pool_game_set_rules` (frozen at the first lock; a pick'em's scoring only
   before anyone picks), `pool_host_pick` (a pick'em round, a series pick or the ranking for a member, under their locks,
   and they hear it), `pool_result_set` (a pick'em match settled for the pool alone, in `pool_result_overrides` with the
   reason everyone sees; the round and the game end as if the feed had sent it). All on the commissioner's log. Picking for
   a member from the site covers series and the ranking too (8 October). *Every game on fixtures, the same day
   (migration 177):* last one standing and Call the score settle per pool from the pool's own result, the host's result
   can carry a score, and `pool_fixture_result_set` settles a match for every game the pool runs on it (Settle by hand
   on the Survivor and Call the score pages). *A postseason game by hand, 9 October 2026 (migration 206):* a series is
   shared by every pool on it, so its fix is the platform's: `platform_game_fix` (the Platform page's Fix a game card,
   the last three days' games of every series competition) sets a game's score, state and score by period with a
   reason, marks it `fixtures.detail.by_hand`, and reruns the ingest's series step, so the series, every pool on it and
   the squares follow; `sport_ingest` leaves a game marked by hand alone until it is handed back.
4. **Contract the old kinds.** Last one standing and Call the score become `pool_games` kinds (`survivor`, `score`),
   their tables and pages read through the engine, the old tables retired once the numbers match. The engine's door is
   already shared (migration 173: `pool_game_start` and a new pool's games start a survivor); the tables are next.
   *Built 9 October 2026 (migrations 203 and 204):* a survivor is a `pool_games` row of kind 'survivor' (its first and
   last rounds in `rules`) with a `pool_picks` row per round ('gw:<n>': the club, its match and how it came out); Call the
   score is kind 'score' (`posted` holds the rounds the pool has heard) with a row per call ('f:<match>': the round, the
   score, the banker, its points). Every function reads them through `pool_survivors` / `pool_survivor_picks` and
   `pool_predictors` / `pool_predictor_picks`, views in the old tables' shape (the pick views for the functions only, so
   calls stay hidden until they lock), and the site's calls are unchanged. The old rows were copied across (one live
   survivor, league 6; it kept its id and its board reads the same) and the scoreboard keeps both on their own branch
   and page. The old tables stay, read by nothing, until Patrick says they can go (the debt list above).
5. **The learning loop.** Each lock writes the pool's pick split to the prediction log as a forecast, scored when
   the result is in, so we learn how good a group's consensus is, sport by sport.
   *Built for pick'em 8 October 2026 (migration 174):* at kick-off each pick'em match with three picks or more and one
   favourite writes `pool_split` (the favourite's share, made at kick-off), scored at the final whistle by the pool's
   own result (a host's ruling re-scores it); `crowd_calibration()` reads it by sport and split, every pool's for a
   platform admin, on the Calibration page ("The crowd"). Series picks and the survivor are next on the same log.
   *Series picks, 9 October 2026 (migration 205):* at a series' first game each Pick the series game on it writes
   `pool_split` (the club most of the pool picked and its share; three picks or more, no even split), scored when the
   series is over; the Calibration page counts them with the matches. *Prop calls, the same day (migration 210):* once a
   prop sheet's game starts, each call with three sheets or more and one favourite answer writes `pool_split` (subject
   the game and the call), scored on the call's answer when the game is final. *The survivor's picks, decided 9 October
   2026: not logged.* A survivor pick isn't a forecast of the game: each member picks the safest club they haven't used
   yet, so the share of a round's picks on a club measures what's left in everyone's hand, not how likely it is to win, and
   scoring it as a chance would mislead the Calibration page. Its picks stay on the scoreboard only.
   *The market beside it, the same day (migration 178):* soccer-sync keeps ESPN's pre-match lines on each match as the
   market's view (each side's chance with the margin out, the spread, the total; no bookmaker, no link), frozen at
   kick-off; the crowd's forecast records what the market gave its favourite, and Calibration shows the two side by side.
   The centres show it on each match. *Every chance on one page (migration 183):* `chance_calibration` buckets every
   probability the product gives (head-to-head wins, a pool's favourite, a member's chance to win) against what came in,
   per league, on Calibration ("Every chance").
6. **What you need to win.** The outcomes left, played out exactly where they are few (a bracket, a series round) and
   by simulation where they are many (a pick'em, a player pool), shown on the Table for each member.
   *Built for pick'em 8 October 2026 (migration 175):* `pool_game_chances` plays a pick'em out a thousand times from
   here (each undecided match drawn from the pool's own smoothed split, an unpicked match a guess; a long season's
   guesses drawn whole from their normal shape, about a third of a second for an NFL season), shown on the Table as
   "Chance to win" and on every row. The first look each day logs each member's chance (`pool_win`), scored when the
   game ends. *Pick the series, the same day (migration 176):* each series with its matchup set is played out exactly
   from where it stands (the chance of each winner and length from the pool's split, C(k-1, a-1) p^a (1-p)^(k-a)), a
   series not yet set or not yet picked a guess. A pick'em match with the market's line draws from it rather than the
   pool's split (migration 181). Rank the teams once its order locks (migration 182): every series drawn at even odds,
   the last round formed from the two winners before it. Brackets came with migration 186. *"What you need" in words, the same day (site only):* the top of each game's Table
   says how many can still catch the leader, how much a member has to make up and with what, or that first is out of
   reach or already theirs, from the game's own "still possible".
7. **The bracket and the player pool**, for the NHL playoffs and March Madness (`docs/POOL-TYPES.md` §9).
   *The bracket built 8 October 2026 (migration 185):* a `bracket` kind on `series`: every winner from a round to the
   final in one pick, checked round by round, locked at the round's first game; Classic doubles each round, Flat is a
   point a series; what's still possible counts picks whose club is still in; the final's runs break a tie. The tree is
   read from each round's order (`_bracket_tree`; `_bracket_ok` says where a bracket can start: every later round
   halves to a final of one). The site's picker goes round by round on a phone, clears later picks an earlier change
   broke, and shows right, wrong and everyone's champion once locked. Its chance to win once locked (migration 186: the
   tree played out round by round). *The NFL's playoffs as series (migration 187):* `competitions.format` ('rounds' or
   'series'); `nfl-post-2026`, which soccer-sync fills through `espnPlayoffPayload` (each playoff game a best-of-1
   series, the AFC's before the NFC's, the Pro Bowl left out; tested on last season's playoffs), so the bracket runs from
   the Divisional round. The same change keeps the Pro Bowl out of the season's weeks. *March Madness, built 9 October 2026
   (migration 201):* ESPN's men's scoreboard (`basketball/mens-college-basketball`, `groups=100`, by date)
   names each game's region and round in its note ("... - East Region - 1st Round") and each team's seed in
   `curatedRank.current`; within a region the first round goes in the bracket's seed order (1-16, 8-9, 5-12, 4-13,
   6-11, 3-14, 7-10, 2-15), so the tree is right through the Elite Eight. The Final Four's pairing of regions isn't in
   ESPN's feed until those games are drawn, so it goes on the competition when the field is announced (`competitions.detail.regions`
   in Final Four order, set on the Platform page's Tournaments card through `platform_set_regions`; until then the Final
   Four games pair them once drawn, else alphabetically) and the adapter (`espnTournamentPayload`) orders the regions by
   it. Every one of the 63 slots exists from the start (later rounds to be decided), so the bracket opens on the first
   round. soccer-sync fetches the tournament day by day from 12 March to 10 April only (`ncaam-2027`, sport `ncaab`);
   tested on the 2026 tournament, every result as ESPN had it and the tree exact. Its tiebreaker runs to 300 points. The First Four are
   left out: a first-round slot whose team is still to be decided fills once that game is played, and the bracket
   locks only once every first-round team is set (`_bracket_ok` already insists on it).
   *The 76-team field, 1 December 2026 (migration 372):* from 2027 twelve Opening Round games (16 and 17 March) decide
   twelve first-round places, which left the bracket able to open only the night before it locked. The adapter now
   fills each such place with a stand-in club named for both teams (`clubs.ext_id` `standin:<season>:<region>:<seed>`,
   "Texas or NC State"), or with the winner once its game is final, so the bracket opens on Selection Sunday; when the
   feed puts the real team in the place, the `series_stand_in` trigger moves every bracket, series and ranking pick of
   the stand-in onto it. The round comes from the headline's parts after the event's name, each matched whole
   (`tourneyRound`): the old test on the whole headline read "Men's Basketball Championship - ... - Opening Round" as
   the National Championship. Tested with a generated 76-team tournament (`supabase/tests/fixtures/mm76.mjs`,
   `march-madness.test.mjs`, and flow.sql's "March Madness with a 76-team field").
   *The Stanley Cup playoffs as series, built 8 October 2026 (migration 191):* mlb-sync, the postseason feed, reads the
   NHL's bracket (`/v1/playoff-bracket/<year>`) and each series' games for competitions with provider 'nhl-api'
   (`_shared/nhlPlayoffs.ts`). The NHL letters its series in bracket order, so the bracket runs from the first round.
   Tested on the 2026 playoffs (every series as the NHL had it); `nhl-post-2027` fills when the NHL draws its bracket,
   and the two-minute live cadence (`_mlb_due`) covers it. *In football's words (migration
   190):* the board sends the sport's words for the start of a game and its score, so the tiebreaker is the Super Bowl's
   total points (0 to 150; runs 0 to 60, goals 0 to 30) and the news says kickoff; a single game is picked on the winner
   alone, its length points riding with it. Each playoff game also carries its score by quarter (`fixture_periods`,
   overtime a fifth). *Squares by the quarter (migration 200, 9 October 2026):* a grid pays after each period its sport
   plays (`rules.pays` 'innings', 'quarters' or 'periods', or 'final'), and the chat, the ledger and the page say it in the
   sport's words (`_squares_moment`, the board's `words`); a single game drops its "Game 1".
   *The box pool built 8 October 2026 (migration 188):* the player pool without a draft night, on nhl-sync's own
   `games` and `player_games` (a competition of a third format, 'players': `nhl-2026`). The best players are dealt into
   boxes when the game starts, forwards, defence and goalies each ranked by the points they're expected to score in the
   pool's nights (their projection per game, times their club's games in the window, times the share they play), the
   hurt left out; Classic is ten boxes of six, Quick five of five; a week, four weeks or the rest of the season. One
   player a box, locked at the first puck drop; goals and assists count, a goalie's win 2 and a shutout 1 more, live; the
   hourly pool job names the winners the morning after the last night. The same change lets the host enter a bracket for
   a member (refused since 185). Still to come for it: the playoffs' version (clubs going out shaded, on the NHL
   playoffs' own event), a snake draft. *Its chance to win, the same day (migration 189):* once teams lock, the rest of
   the window played out a thousand times, each player's points in his club's games still to come drawn around his
   projection (a Poisson count as a rounded normal), the same draw for every member who took him.
   *Goal alerts (migration 192):* a member hears each goal a player on their team scores and each win their goalie gets,
   while the game is on (a trigger on `player_games` that returns at once when no box pool is open, and never blocks the
   write). *Still to come (migration 193):* each player's expected points in his club's games left in the window
   (`_box_rate`), shown while picking and, once locked, summed for each team.
   *The morning line (migration 194):* once a night's games are final, the pool's chat hears who had the night (with
   their best player's line) and who leads, once a night, from the hourly pool job.
   *In the prediction log (migration 197):* at the lock each team's expected points for the window (`box_points`),
   scored on the points made when the pool is done; the Calibration page can read it once there are pools to judge.
   *The next one (migration 198):* when a box pool is done the host hears it, with an invitation to deal the next.
   *Tonight (migration 199):* the board sends each player's next game in the window; once locked, the page leads with
   which of a member's players are on tonight, at what time or live with the score and their line.
   *The playoffs' version, built 9 October 2026 (migration 202, for April):* the same kind on a series competition of the NHL
   (`nhl-post-2027`): `_box_games` counts game type 3 as well as 2 (a regular-season window ends before the playoffs,
   so nothing changes for it); `_players_rules` takes the first round's clubs (`clubs.short` is the NHL abbreviation)
   and its first puck drop (the window runs to the Cup final), and deals the boxes on each club's expected playoff
   games (`nhl_teams.exp_po_games`, kept by nhl-sync's standings task) in place of the window's schedule;
   `_players_lock` falls back to the first round's `starts_at`; a player whose club lost a series is out (the board
   shades him); the games still to come for a club still in are the more of its scheduled games and its expected games
   (`_box_team_games`: games played plus, for a club still in, the more of its scheduled games and
   `exp_po_games`, which already counts the series as they stand; `to_come`, the chance to win and the forecast read
   it); it settles when the final series is final; `pool_event_list` offers it on an NHL series event before the first round starts; the site words the window
   as "all through the playoffs" and hides the window choice.

*Where 8 October left it (migrations 172 to 199, PR #243):* items 1 to 3 and 5 built, item 6 built for pick'em, Pick
the series and Rank the teams, item 7's bracket built on series and its box pool on the NHL season, item 4 begun (last one standing starts through the
engine's door). Beside them: NFL
centre and Match centre, the market's view on each match, results by hand for every game on fixtures, the rules
written down, last calls and second reminders. Next, in order: the box pool's playoffs version, then the contraction
(item 4). *9 October added* Super Bowl squares by the quarter (migration 200), March Madness (201), the box pool's
playoffs version (202), the contraction (203 and 204), series picks in the prediction log (205), a postseason game by hand (206), standings by division in the centres
(207), the prop sheet (208 and 209, docs/POOL-TYPES.md §9 item 3), prop calls in the prediction log (210) and the
second-chance bracket (211), NFL centre's box scores (nhl-hub) and the Eliminator (212), and the fixes from an
independent review of 200 to 212 (213 and 214: a sheet's calls are always the server's and a sheet has no rules to change;
`sport_ingest` runs squares and sheets in their own exception blocks so a pool game can never stop the feed; hockey grids
pay on the final and hockey gets no prop sheets until `_shared/nhlPlayoffs.ts` sends the score by period), PR #244.
*Hockey's periods, the same day (migration 215):* mlb-sync sends each Stanley Cup game's score by period, worked out
from the NHL's gamecenter landing (`nhlPeriods`: each period's goals from the running score, a scoreless period 0-0,
overtime a period, a shootout not; tested on the 2026 Cup Final), for the games on now or over in the last day and a
half, so hockey grids pay by the period again and prop sheets run on the Stanley Cup. *Prop sheets on an NFL week (migration 216):* the weekly
feed's quarters ride in with each game (`espnFixture` `periods`, written by `soccer_ingest`, which settles the sheets at
the end of each run in its own exception block), so a sheet goes on any NFL game in the next week. *Squares on an NFL
week's game (migration 217):* a grid's rules name a fixture as well as a series; the game reads as a series of one, so
every squares function is unchanged in shape, and `soccer_ingest` settles the grids after the sheets. *A sheet scores
live (migration 218):* `_props_answers` returns the calls the game has already decided while it is on (the final's
answers are unchanged), the sheet's table and board read them, and a locked sheet has a chance to win (item 6).
*Review fixes for 215 to 217 (migration 219, mlb-sync):* a second independent review found nothing severe; fixed: a grid
on a week's game put off waits for its new kickoff and one called off hands back what's left of the pot; a grid pays a
period only once the feed has sent it, so a game that lands final with no score by period pays its final alone (never
the 0-0 square); `nhlPeriods` sends nothing for a landing with no scoring summary and one bad landing no longer stops
the bracket's sync; the NFL's playoff weeks read as ESPN names them; the host's grid picker keeps series as chips beside
the week's games. *The NBA playoffs' feed (migration 220, soccer-sync):* `nba-post-2027` from ESPN's scoreboard,
seeds from its standings, fifteen series in bracket order from the first day (docs/POOL-TYPES.md §9 item 6); squares
on it pay by the quarter (migration 221) and its games take prop sheets (222). *Sheets on every game, automatically (migration 223):* the host's switch per
event (`pool_auto_sheets`), opened by the hourly pool job a day and a half before each game. *The pools in play on the
Platform page (migration 224):* `platform_pool_games()`, every live pool's sports games with how many have picked, for
watching a test like the World Series. *Review fixes for 218 to 223 (migration 225, soccer-sync):* a third
independent review found nothing severe; fixed: a grid on a game called off is marked done before it refunds (two runs
can't refund twice), one open sheet a game is a unique index, automatic sheets open only on a series' next game (never
an "if necessary" one), a live 1st-period call waits for that period's score, the NBA Finals' order never flips and a run
without the league's seeds sends nothing. The sport centres draw each sport's own line score (quarters, periods,
overtime; runs, hits and errors for baseball only). *Every prop sheet added up (migration 226):* a scoreboard row
per event once a pool has two sheets on it, the calls right across them, sheets won breaking a tie. *The bracket with
series length (migration 228):* a bonus for calling each series' games, `rules.games_bonus` and `pick.lengths`. *Review fixes for 224 to 228 (migration
229):* a fourth review found nothing severe; the live early and half calls wait for their periods' scores, a race on one
game's sheet reads plainly, an NFL week no longer defaults to a sheet on every game, and the games bonus shows only on
best-of-7 sports. *A nudge for the host (migration 230):* a pool that follows an event through its question pack but runs
no game on it hears, once a round, when the next round's matchups are set and it starts within two days (the hourly
pool job, `_pool_host_nudge`). *The daily streak (migrations 231 to 233):* a kind ('streak') on any event with games, one
winner a day, the longest run of right picks wins (docs/POOL-TYPES.md §9 item 7); a fifth review's fixes in 234 (games a series
didn't need, ties, a game put off, a game moved; the host's event nudge kept per event); the streak's split in the prediction log (235); the sweepstake
(236: the field dealt from the hat, whoever holds the champion wins); a sixth review's fixes in 237 (byes, unfiled rounds,
the deal round the pool, the crown, the streak's quiet week), and a seventh's in 238 (none severe); the host's event nudge names both new games (239).
Next for them: the World Series test (the sweepstake opens to the pool once both LCS matchups are set).

Alongside: the World Series test (the LCS from 11 October, the World Series from 23 October) needs its games started
in the World Series pool (league 5, the questions only so far), and the Love Is Blind test needs players.

## 7. The working method

- **Every change, in this order:** migration written; `npm run test:db` green locally; live state checked
  (fingerprints of the functions being replaced); migration applied to live and verified (fingerprints match the
  repo, the numbers SaK sees unchanged, Postgres logs clean); edge functions deployed; site change merged last.
  The pull request says which of those are done.
- **Every pull request is safe to merge the moment it is opened.** Code that needs SQL not yet live is not in it;
  it goes up in its own pull request once the SQL is live.
- **Expand, then contract.** Add the new path beside the old one, move the readers, prove the numbers match,
  and only then retire the old path in a later change.
- **Two-league proof.** Any league-facing change gets a flow-test section where SaK and the north both use it
  and neither sees the other.
- **Measure what the product claims.** A new prediction or grade writes to the prediction log; a new paid call
  meters its cost.
- **Keep the docs true in the same pull request** as the change: the plan, the blockers, CLAUDE.md.

## 8. The 11 October 2026 review: what is built, what sets it apart, and the edge

Two audits on 11 October: the plans against the code and the live database, and the architecture for cost, speed and
safety, with Cloudflare Workers Paid subscribed that day ($5 a month: 10 million requests and 30 million CPU-ms
included, Durable Objects with SQLite and WebSockets, Queues, KV, R2, Cron Triggers, Workers AI, Browser Rendering).

### 8.1 Built against the plan

- **Ahead of plan:** the sports-pool engine (eleven kinds where the plan named five), the sport centres (every sport's
  desk, built 10 October where the plan had MLB only), self-serve fantasy leagues (the plan said "later, with billing"),
  rotisserie, head-to-head, dues, co-commissioners, the constitution and the audit trail (MARKET.md's list of what the
  market had that we didn't is now built), the prediction log on every forecast the product makes.
- **Gates:** Phase 1's shadow-league gate is met (section 5 item 3). The World Series test is not met in the pool: the
  engine, the feed, MLB centre and squares are built, but the World Series pool (league 5) has no games; they are
  started from its Host page (Add a game), the LCS from 11 October. The Love Is Blind gate (4 November) needs players,
  not code.
- **Not started:** billing and tiers (Stripe), the account-level Supercoin wallet, CBS history
  import (Yahoo, ESPN, Fantrax and paste work), contracts, salary caps, prospects, guillotine and best ball, the app-store listing,
  per-pool usage telemetry, winter question packs (The Traitors, The Bachelor, award nights).
- **Stale in the docs, fixed in this review:** this section 1 (it read 8 October and 169 migrations); the shadow gate's
  result; the landing page's move (done 4 October); "Cloudflare Pages" where it is Workers; MARKET.md's "we are
  points-only"; BRAND.md's "the NHL is the only sport".

### 8.2 What sets it apart, and what still has to

Built and unlike anyone: one account for every kind of group game, fantasy and pools side by side; a league voice that
knows the league's history and talks in chat; prices that move like a market with no money in it; "what you need to
win" and chances on every table; the product grading its own forecasts in public; every sport's centre inside the pool.
What would make it unmistakable next, in order of what a new group feels first:

1. **The link is the product's front door.** A pool grows by a link in a group chat. Done 11 October: every invite and
   pool link unfurls with the pool's own name, host, colour and a picture drawn for it (section 8.3, E2).
2. **Live, together.** The night a game is on, the pool should feel like a room: who's watching, the swing of each
   call as it happens, a thread per game, "your pick just scored". Durable Objects (E4) are the tool: one live room per
   league or pool, pushed to every phone over a WebSocket, instead of every phone polling. Done 11 and 12 October: the live room on
   a league's and a pool's home, a thread for every game, and "your pick just scored" (a pool member's pick'em pick or
   last-one-standing club scores and a banner says so, from the pool room's own scores against the member's picks).
3. **The draft night that runs itself.** Done 11 October: the draft clock on a Durable Object alarm, an expired pick made
   on the second, picks fanned out in under a second, the 4-second poll standing down while the room is live (E4).
4. **A voice that's quick and cheap enough to say more.** Garry on an AI Gateway (E8): caching, a fallback model,
   per-league limits at the edge; small jobs (moments triage, memory notes) on Workers AI.
5. **Money through the door, never in the game.** Tiers and billing (SUPERPOOLS item 6) so a league or a host pays for
   more; Supercoins stay play money.

### 8.3 The edge plan (Cloudflare Workers Paid)

Postgres stays the source of truth: every rule, row-level security, Auth and the writing work (nhl-sync, soccer-sync,
mlb-sync, Garry, Yahoo, join) stay on Supabase. Cloudflare takes what is read by many and written by few, what must be
instant, and what must happen exactly on time. No D1 (it would split the source of truth); Hyperdrive only once a
Worker reads Postgres directly.

| # | What | Replaces | Status |
|---|---|---|---|
| E1 | `/api/hub`: the sports data every centre reads, cached at Cloudflare's edge with serve-stale-while-refreshing (worker/hub.ts) | every open page calling the nhl-hub function with its own token, uncachable | **Built 11 October** (a cached read in 7 ms against 1.2 s) |
| E2 | Link previews: `/j/<code>` and `/p/<web name>` pages with the pool's own tags, and a 1200×630 picture drawn per pool (satori and resvg in the Worker, cached a day at the edge; worker/preview.ts) | every pool's invite unfurling as "SAK Superleague" with a broken picture | **Built 11 October** |
| E3 | Hardening found by the review: every scheduled task needs the admin key (migration 243); Garry's league kept per request; the scores task writes only games that moved; polls stop when the page is hidden or nothing is live | open endpoints, a cross-league race, needless realtime churn | **Built 11 October** (PR #252) |
| E4 | A Durable Object per league or pool: the live room (presence, the night's swings, a thread per game), the draft clock on its alarm, fan-out over WebSockets | Supabase Realtime's per-subscriber checks, the 4-second draft poll, the 10-second `process-pending` job, the scoreboard's minute poll per phone | **Game nights built 11 October** (`worker/live.ts`, `src/lib/liveRoom.tsx`): a room per league per league day, joined from the app while a game is on. It reads the night (slate, frozen lineups, starters' box lines) once every 20 s for everyone, with a member's own sign-in (so it sees only what a GM sees, and needs no key of its own), works out the swings, keeps them for the night, and pushes changes; who's watching, reactions on a swing, and a goal alert for your starters anywhere in the app. The scoreboard reads from it and falls back to its own minute poll off the product's addresses. **The draft clock built 11 October** (`worker/draft.ts`, `src/lib/draftRoom.ts`): a draft room per league whose alarm is set to the pick's deadline and asks for the autopick (`draft_tick`, with a member's sign-in) the moment it passes, about 0.1 s after the clock runs out against up to 10 s on `process-pending`; every pick goes to every phone at once (the picking phone tells the room, and the room looks every 2 s besides, once for the league), and the store's 4-second draft poll stands down while the room is live. Both rooms share `worker/room.ts`. **A thread per game built 11 October** (`src/components/GameThread.tsx`): chat channel `game:<game id>` under the existing chat rules (no SQL), opened from the scoreboard's game chips and the room's game swings as the first tab of the game sheet, with the league's players in that game and the room's swings above the chat; the merged feed and the chat badge leave it out, the chips carry its count and unread dot, and the league voice answers there when named. **Pools' game nights built 11 October** (`worker/pool.ts`, `src/lib/poolRoom.ts`, `PoolRoomCard` on the pool's home): a room per prediction pool per day reads `pool_scoreboard()`, `pool_competitions()` and today's fixtures with a member's sign-in and pushes scores, starts, finals and members climbing the main game's table, with who's watching; the board reads again when the table moves. A box pool's games are the NHL's own (`games`, read beside the fixtures when the pool runs a `players` event). All three rooms share `worker/room.ts` and `npm run test:live` (40 checks). **A thread per game for pools built 11 October**: `game:fx<fixture id>` for a match on the shared fixtures (the box pool's NHL games keep `game:<game id>`), from the pool room's game chips and score swings, each pick'em match's Talk and the match centre's Thread, each with its count; same chat rules, no SQL. |
| E5 | One live snapshot per league at the edge (standings, tonight's points, the windows), refreshed by the scores run; first `player_windows` and `player_season` made materialized in Postgres | 6 to 10 reads a minute per open page on game night, aggregate views recomputed per page | **SQL half built 11 October** (migrations 244 and 245: `player_windows` and `player_season` read a per-profile cache, 135 ms to 8 ms, rebuilt by the scores run and a minute cron, live views whenever a stat has moved since; same numbers to the hundredth). **The edge half built 11 October** through the live room rather than a separate snapshot: each beat the room reads `stats_gen` (one row) and reads tonight's points for every player only when it has moved, once for the league, and pushes the lines that changed; the phones in the room take them into the store's `dayPoints` and skip their own reads (a clock moving alone reads no points, `npm run test:live`). Standings stay on the store's own read per box-score change |
| E6 | Push through a Queue with retries and batching (VAPID in the Worker) | a fire-and-forget pg_net call per notification | Later |
| E7 | Ingestion on Cron Triggers and Queues (per-game box-score jobs, retries, logs), writing through the API | pg_net calls with 55-second timeouts and no retry | Later |
| E8 | AI Gateway in front of xAI (Garry, the X feed); Workers AI for small jobs | direct calls | **Garry's side built 12 October**: with the function secret `AI_GATEWAY_URL` set to the gateway's Grok endpoint (`https://gateway.ai.cloudflare.com/v1/<account>/<gateway>/grok`, plus `AI_GATEWAY_TOKEN` if the gateway is authenticated) every model call goes through it, tagged with its league, and falls back to xAI directly if the gateway fails; unset, nothing changes. Waiting on the gateway itself: the cloud environment's Cloudflare token has no AI Gateway permission, so Patrick creates it (AI › AI Gateway › Create, name `superpools`) and sets the secret. The X feed and Workers AI next |
| E9 | R2 for the promo videos and anything people upload (logos, avatars); `public/*.mp4` out of every deploy | 17 MB in each site deploy | Later |

### 8.4 The order from here (reset 13 October 2026, section 9)

1. **Love Is Blind, premiere 14 October: a pool worth coming back to every Wednesday.** The pack gets questions that
   close at each drop (21 and 28 October), not only at the premiere and the finale; a pack's new questions reach every
   pool already on it by themselves (the hourly pool job), with a line in the pool's chat; the pool's voice speaks on
   drop days (what settled, what's open, who's up, a last call). Patrick fills Pod Squad and two more pools with people
   he knows: the gate (three pools, thirty players by 4 November) is people, not code. *Built 13 October (section 9.5):
   the drop questions, the pack refresh, the morning post, the host's settle bell, the last call on the home, where
   everyone stands once calls lock, the drop's share card, the couple questions ready to ask, the landing page.*
2. **Measure the first week.** The GA4 funnel is wired; read it, and the per-pool counts (`mission_control_counts`),
   every Monday: pools started, links shared, joins, first calls, calls per member, chat messages. The numbers decide
   what's next, not the feature list.
3. **The voice in every pool** (item 1's drop-day voice generalised: the Traitors' episode nights, the World Series
   games, a soccer gameweek): a reason to open the app that isn't a push. *Built 13 October (section 9.5, migration
   264): the morning post reads the pool's own events too, the picks that lock before tomorrow with who's still to pick,
   and tonight's games; the chat knows the next three days.*
4. **Shorten the stranger's path** once the funnel shows where it leaks: today a link opens a preview (good), then four
   fields (name, email, password twice) before a first call. The first call before the account is the candidate. *Built
   13 October: the link's preview asks the first question (text thread and page), the answer is picked before the form,
   the password is asked once, and the call lands the moment they're in.*
5. **Billing and tiers** and the Supercoin wallet, once there are pools to bill (SUPERPOOLS items 7 and 11).
6. **The GitHub Pages copy retired** after a SaK GM checks push alerts and the installed app on `sak.superpoolsai.com`;
   imports' rosters (*done 13 October: Fantrax, ESPN and Yahoo, migration 256*); the app-store listing. The winter packs (The Bachelor when ABC names its lead) ride item 3.

### 8.5 One live clock, one game sheet, one lineup (11 October 2026, Patrick: "updates should be coordinated ... in the lowest cost way possible")

Before: the scoreboard read the games table (written once a minute), NHL centre read the NHL's feed through nhl-hub
every 30 seconds, and six pages polled tonight's points on their own minute timers, so the scoreboard and NHL centre
showed different scores on the same night and each phone read the night several times a minute.

Now there is one source per number, and every page reads it:

| Number | One source | How it moves | Cost |
|---|---|---|---|
| Score, period, clock, state | the `games` table | nhl-sync's clock task every 20 s while a game is on (`nhl-clock`, gated by `_clock_due()`, migrations 246 and 247), each changed row pushed by realtime and applied in place by the store | about 810 light function calls a game night (two NHL score feeds each); nothing on an off night; no client reads |
| Tonight's fantasy points | `league_games`, read into the store's `dayPoints` | read once each time a box score moves (realtime on `stats_gen`, migration 248), five-minute backstop | one read per change per phone, instead of six polls a minute per phone |
| Goals, clips, shots, broadcasters, box score | nhl-hub through the edge cache | NHL centre every minute while a game is on, the game sheet every 30 s, both edge-cached | one function call per refresh window per location |

NHL centre lays the store's score and clock over the feed (`src/lib/nhlGame.ts`), so its cards, its front tab, the
home card and the game sheet agree with the scoreboard to the second. Every NHL game opens in one sheet from any page
(`GameSheet`), which took in the scoreboard's box score and NHL centre's game page, and Watch live became NHL centre's
Scores tab. Lineup New was folded into My Team (Lineup, Week, Daily lineups, League, Compare, Insights, Stats). More and
the sidebar are grouped. The pools' table moves, share card and climbs came to the league's standings and live room.

## 9. The 13 October 2026 review: a week of building against the market

Patrick asked for a review of the last week against the pools market, the plan re-ordered by value, and the build to go
on from there.

### 9.1 What the week built (6 to 13 October, 221 commits on main)

Ahead of every plan on surface: the whole sports-pool engine (pick'em, last one standing, Call the score, the series,
the bracket, prop sheets, squares by the quarter, rank the teams, the daily streak, the sweepstake, the box pool) on
shared feeds for six sports; a centre per sport; share cards for every kind; the pool scoreboard with chances to win;
the live room (a Durable Object per league or pool: presence, swings, a thread per game, "your pick just scored"), the
draft clock on an alarm, one live clock and one game sheet in SaK; the home and navigation reworked; link previews with
a picture per pool; the edge cache; history imports from ESPN and Fantrax and Fantrax's scoring; the Traitors pack;
analytics with consent; the security and scheduled-task hardening; the compatibility debt retired; and Garry rebuilt so
every lineup call is a real move and every column is built on real stories (PR #262).

### 9.2 What the numbers say

Read from the live database on 13 October:

| | |
|---|---|
| Fantasy leagues in use | SaK: 8 GMs, 108 chat messages, lineups set nightly (the only live league) |
| Prediction pools open | 4 (Pod Squad, PLIC, PLC, a test Love Is Blind pool): 1 to 2 members each |
| Picks in every prediction pool, ever | 1 |
| Chat messages in every prediction pool, ever | 0 |
| Waitlist | 1 |

The product has a season's worth of surface and no second group. Everything built this week is ready for people who
have not arrived. The one real test on the calendar is tomorrow: Love Is Blind's premiere (14 October, 3 am ET on
Netflix) and the gate of three pools and thirty players by 4 November.

### 9.3 The market, re-read

- **Bracketology** is the incumbent for exactly this audience: a Love Is Blind fantasy league in an app (3.6 to 3.9
  stars; "won't load", scoring confusion, a cash "Pools" mode its own reviews resent), picks locking each week when
  the batch drops, scores "within 72 hours". It has no chat, no voice and no group memory. Our pack beat it on
  the premiere and the finale, and lost to it in between: four of its eight questions close at the premiere and four
  on 4 and 11 November, so a member had nothing to call on 21 or 28 October. Fixed in this review (section 8.4 item 1).
- **Splash absorbed RunYourPool and OfficeFootballPool** into one login, real money, a 10% take and a commissioner
  rewards programme; its October 2026 features are golf. Office pools stay where they were: spreadsheets, or sites
  that look like 2009, with premium tiers of $10 a year. Polymarket's newest feature is still group chat.
- **The position holds.** Nobody combines a phone-first pool, a chat with a voice in it, no money, and a group that
  keeps its history across seasons and shows. What the week proved is that the engine is there; what it did not prove
  is that a group of strangers will use it, because none has tried.

### 9.4 What was wrong, and what to do first

1. **The pack ran out of questions between drops.** A reality-show pool lives on Wednesdays. The pack gets questions
   per drop, written about what the show airs (no names needed before the cast is known), the way the Traitors pack
   already does per episode.
2. **A pack's new questions never reached an open pool.** `_pool_load_pack` adds only what a pool doesn't have, but
   nothing called it after the start: no job, no button. The hourly pool job now reloads every open pool's packs, and
   the pool's chat says what arrived.
3. **A prediction pool had no voice.** Garry's scheduled posts skip pools (rightly: no lineups, no slate). So a pool
   with no games is a quiet list of odds; nothing ever says "the premiere's questions settle tonight" or "you're up to
   second". The drop-day post is the pool's reason to open the app, and the one thing the incumbents don't have.
4. **The plan was ordered by what was fun to build.** Section 8.4 is re-ordered by what gets a second group through
   the door and keeps it: the premiere, the numbers, the voice, the stranger's path, then billing, then the rest.

### 9.5 What was built from this review

Built 13 October, live:

- **Migration 251:** the Love Is Blind pack gains four questions for each of its two middle drops (21 and 28 October),
  about what the show airs, no cast named; `_pool_pack_refresh` runs in the hourly pool job and gives every open pool
  its packs' new questions (a line in the chat, a bell per member). The test pool and Pod Squad got theirs the same hour.
- **The pool's morning (Garry, `daily` in a prediction pool):** posts only on a day something happened or is about to:
  a question settled (the answer, who called it), coins dropped, questions closing in the next day with an @ for each
  member who hasn't called, questions waiting on the host, new questions, the table when it moved. Previewed on the test
  pool and Pod Squad; the first live post is the morning of 13 October (the premiere's questions close that night).
- **Migration 252:** the invite link's preview carries the pool's next question, when it closes and how many are open,
  and the join page shows it above the sign-up as "First up", so a stranger sees the game before the form.
- **Migration 253:** `platform_week()`, the week's numbers for platform admins (pools started, people joined, calls
  made, chat messages, links made, the waitlist, each against all time; every league with its members, its week's calls
  and callers and messages, and when it was last alive, the quietest last), the "This week" card at the top of the
  Platform page. Section 8.4 item 2's Monday read.
- **Migration 254:** `_pool_settle_nudge` in the hourly pool job: eight hours after a question closes with no result,
  the host's bell says it waits on them (the questions folded into one line, each nudging once), with the link to call
  it. The host's nudges covered events only; the premiere's questions close at 3 am and the host settles that evening.
- **The drop day on the phone:** the pool's home says above the fold how many questions close today and how many still
  wait on the member's call, one tap from the first; once a question closes and until the host settles it, its page shows
  where everyone stands (every member's call, answer by answer, who sat it out), so the group watches knowing who said
  what. A first call from an invite lands in the pool just joined, whichever pool the tab was in before.
  The drop's share card (POOLS.md §6, share cards after every drop): on the Questions page's Settled tab for four days after
  a settle, the member's calls on it right or wrong with the score, drawn as the sheet card; the same card sits on the
  pool's home while the drop is fresh. The Ask sheet's One for each shape carries the couple questions ready to ask once the cast is
  known (POOLS.md §6's questions for each drop), one tap each with its rule. The Host page opens with What's next (what closes and when, what
  waits to be settled, the next drop, the couple questions), for a first-time host on a drop night. The host's invite card sits
  up top on the pool's home while fewer than four members are in.
- **Migration 256, rosters from Fantrax** (§8.4 item 6's imports' rosters): `commish_import_rosters` writes each team named
  whole, everyone on the bench (IR kept), refusing a team bigger than the league's roster by name and a player who is on
  a team not named; the Commish page's Roster section reads a league's rosters from Fantrax's public API, matches players
  by name and club (then last name, first initial and club), and lists what it couldn't match; the same sheet reads ESPN's
  rosters for a league made viewable to the public (checked against a stub of ESPN's shape: no public hockey league was
  found to read live); a Yahoo league's rosters come in from its page under My pools through the Yahoo function, no link
  to paste. One sheet (`RosterImport`), a reader per site.
- **The privacy note** (`#/privacy`, SUPERPOOLS item 14): what is kept, who sees it, the analytics choice, email and the
  voice, where it lives, how to leave or be deleted; from the consent banner and the landing's footer. The setup guide
  gains "Bring what you had" (seasons, scoring and rosters from Fantrax or ESPN) for a league that played elsewhere.
- **The landing's Love Is Blind page** (`landing/love-is-blind.html`, in the sitemap, linked from the show page): what a
  stranger searching for the pool this week lands on: every question by drop with its answers, the drop dates, three
  steps, the questions people ask, one start button. The landing's Love Is Blind copy follows the calendar (`LIB_STAGES` in
  `landing/site.js`): the countdown counts to whatever is next, and once the pods are open every line written for before
  the premiere says what's next instead (drop 2, drop 3, the weddings, the reunion), then that the season is in the books.
- **Migration 257:** the chat line a settle leaves names who called it, biggest call first, against how many called
  anything ("Called it: Priya, Sam (2 of 7)", or "Nobody called it"), so a drop night's settle is a moment in the chat.
- **Migration 258:** a pack question whose closing time moved later (the reunion's placeholder date, once Netflix names
  it) reaches every open copy that still closes earlier, with a line in the pool's chat; a copy the host moved later
  than the pack keeps its own time, and a closed copy is left alone. The pack is corrected once; every pool follows. **Migration 259:** a closing time the host set by hand is marked
  (`source.host_closes`, set by `pool_edit`) and the refresh leaves it alone, so a host who closes a question early isn't undone
  by the hour.
- **Migration 260:** the pool's questions join the prediction log (§4, the product learns): at settle, the answer the pool
  had priced highest at the close, its chance and whether it came in are written and scored at once (`pool_question`,
  the way the pick'em's split is `pool_split`), so the Calibration page can say how well a group reads a show
  (migration 261 counts the kind in `chance_calibration`; the page labels it).
- **Migration 262:** `platform_week` gains `first_calls` (members whose first call came within fifteen minutes of joining,
  this week and all time), the Monday read's number for the stranger's path; a tile on the Platform page.
- **Migration 263:** a pack's drop is one the pool has by its note: a date or amount the pack corrected moves the pool's
  copy while nobody has been paid it (matching on the date too would have paid a moved drop twice), a paid one stays.
- **The morning run includes the pools:** the first scheduled run (14:00 UTC, 13 October) listed fantasy leagues only,
  so Pod Squad got no post on the premiere's eve; `leaguesFor` now includes active prediction pools for the `daily`
  task (the other scheduled tasks still skip them). Deployed the same hour, and the day's post run by hand for Pod Squad
  and the test pool (the drop and the four questions closing at 3 am, the member with three calls left tagged, the eight
  new questions): the first live pool post.
- **Migration 264, the voice in every pool** (§8.4 item 3): `pool_ahead(hours)` is the pool's next day on its own
  events: the games about to be played (home, away, the series and game number) and every pick that locks in the
  window, kind by kind (the round still to be played for pick'em, last one standing and Call the score, the day for the
  streak, each series set and yet to start, the bracket's, the order's, the box pool's and the prop sheet's one lock),
  each with the members still to pick. The morning post now speaks on a game day as it does on a drop day: the lock
  (the round, when, each member still to pick tagged) and tonight's games on the pool's events, after what settled and
  before the questions; a pool with nothing of the kind stays quiet as before. The chat's facts carry the next three
  days, so "who hasn't picked?" and "what's on tonight?" get real answers. The pool's home reads it too (`usePoolAhead`):
  the hero's last call for the games, beside the questions', is the soonest lock before tomorrow (the round, the countdown,
  how many still to pick and whether the member is among them), one tap from the picks.
- **The pool's chat:** in a prediction pool Garry's replies read the pool's board (every open question with its prices
  and closing time, the asker's own calls, what settled lately and who called it) instead of the fantasy answer engine,
  which had an NHL slate to offer a Love Is Blind pool. The Questions page lists the group closing soonest first.
- **The join form** asks for a password once, with Show, instead of twice: a stranger's path is now the preview, the
  first call, three fields, the pool.
- **Migration 255, the first call before the account** (section 8.4 item 4): the invite's preview carries the first
  question's answers with the pool's chances; the join page shows them as chips, a stranger taps one, and the call (100
  coins) is placed the moment they're in, before the account's first page. If the question closed while they typed,
  they're in and the board is a tap away. The GA4 funnel's `first_call` fires with it.
- **The pool's voice, tuned on live previews:** the group chat's words (not a hockey league's), the drops and each
  member's calls left as sentences and counts it quotes as given, and the site's own how-to in its chat board (calling,
  the table, inviting, settling, asking), so it never improvises a tap that isn't there.
- **The pool's morning rings the bell:** each seated member gets the post's first line as a notification (and the push,
  where they allow it), since chat posts don't push and the post is the day's reason to open the pool.


### 9.6 Patrick's asks, 14 October 2026

Built for SaK and, as every SaK change is, for every league:

- **The live room is a league option** (migration 265): `features.live_room`, on unless the commissioner switches it off
  under League features; SaK has it off. Only the card goes (home page and scoreboard); the room keeps feeding tonight's
  points.
- **One chat with a filter**: the channel bar became a filter over one feed (a GM, a kind); the composer's To picks where
  a post goes; old channel links open the matching filter (`src/lib/chatFilter.ts`, `GmPicker`).
- **League transactions on the home page**: every add, drop and trade, the draft and the keepers on a tap, by GM and kind.
- **The roster against the free agents**: Players, Browse, "GM vs available" (one GM's players among every available one,
  in their colour); My Team, Stats, Compare, "Best available" (the best free agent at each of the roster's positions).

### 9.7 The premiere morning, 14 October 2026

- **The pool's morning post told Pod Squad something false**: that the premiere's questions "close tomorrow 3 am ET",
  four hours after they had closed, and it re-announced the day before's new questions (the voice had read its own
  eve-of-premiere post). Pool posts now stand on their facts alone (`write(..., { fresh, check })`), closed questions are
  told as closed and locked, what's new counts from the last morning post, and a check (every number in the facts, no
  closing or calls or locks the facts don't have) rewrites a bad draft once and then falls back to the plain line.
- **The league's posts get the same number check** (the morning column, the 5 pm nudge, the Monday column, the in-game
  moments), with the voice's memory and the league's right-now counted as known. It catches invented numbers, not wrong
  arithmetic, so the morning column's facts now carry the arithmetic: each GM's rank change ("Trystan up 2 spots, 7th to
  5th"), one line per GM who passed others with the count, and each race as who leads whom by how much. Dry runs on SaK
  read the spots, passes and gaps right where they had read "three spots" for two and turned a lead into a deficit.
- **The chat filter checked against SaK's 470 real messages**: the draft's picks no longer count as transactions; a
  test holds every kind (`chat-filter.test.mjs`).
- **The Monday read comes to Patrick** (§8.4 item 2, migrations 266 and 267): a bell each Monday with the week's
  pools, people, first calls, calls, messages and the busiest pool. **Migration 268** leaves test accounts' calls and
  chat out of the week, as it already left out their membership; **migration 269** counts a pool or league as started only
  when one real member is in it (the TEST pool had counted).
- **A pool's Monday** (§8.4 item 3): the weekly run now posts in prediction pools too (`poolWeekly`): what settled that
  week and who called it, the table with each gap, the members who made no call all week (tagged, to bring them back), and
  the week ahead day by day (coins dropping, questions closing, picks locking). Fresh facts and the same check; nothing to
  say, nothing posted. Dry runs on Pod Squad and the test pool read the drop and the four questions closing on 21 October.
- **What people open** (SUPERPOOLS item 14, migrations 270 and 271): a daily count per league and page of opens and of
  members who opened it, a member counted by a hash of their account, the day and the league (a new one every day, no
  name kept), from the site's layout once a page per session per day (`src/lib/usage.ts`, `usage_hit`); the commissioner
  switches it off under League features, a pool's host under Pool settings; platform admins read the last week on the
  Platform page (`platform_usage()`, "What people open"); members read only their league's counts. The privacy note says so.
- **The feed has the answer** (migration 272): a pack's question can name the series its answer comes from (`feed` on
  the pack's entry: a series' winner, whether a club wins it, how many games it went, which league the winner came from,
  whether a round reached a seventh game). Once the series is decided, each host of a pool where the question is still
  open gets one bell with the answer and a link to it; the host still calls it, so coins move only on a person's say.
  The World Series pack's seven series questions carry it, so the pennants and the seven-game question the SaK World
  Series pool waits on announce themselves when the Championship Series end. The host's settle panel shows the same
  answer with a button to settle it (`pool_feed_answer`, migration 273), and the host's "closed and waiting" card on the
  pool's home says when the feed has the answers and opens the first.
- **A gap told the right way round**: a dry run of the morning column on the merged build had Darin, last and 18.0
  behind seventh, "18 clear of the next guy". The league posts' check now holds every "N behind" in the table against
  the sentences that name the trailing GM or their team with that number: behind, back or trailing pass; clear, ahead or
  leads are rewritten. Deployed; dry runs read the table right. Loose comparisons ("roughly the same margin") still get
  through: the check reads numbers and directions, not how two numbers compare.
- **A dry run writes nothing**: the Monday column paid its Team of the Week bonus and rang the bell on every preview
  (`?dry=1`), so previews on 13 and 14 October put four extra 5-coin rows (204, 225, 226, 227) and four bells on SaK's
  team 1. The bonus, the bell, draft prep's bells and the in-game moments' state are now skipped on a dry run. Each power
  ranking row carries its own season line ("6th in the season, 0.3 behind Trystan (5th), 37.4 behind the leader Jason"),
  so a row never borrows another's gap.
- **The pool post hears the feed, and its check reads the pool's own words**: a waiting question whose series is decided
  is told as "the result is in (Los Angeles Dodgers) and the host settles it" (`pool_feed_answer`). The check counts a
  number the facts spell out ("go seven games") as known, lets "calls are locked" through (only a lock still to come needs
  one in the facts), and rejects "settled" when nothing has. Dry runs on Pod Squad and the World Series pool read true;
  one turned "Dodgers v Brewers" into "Dodgers at Brewers", the matchup's order the one slip left.
- **A new build reaches an app left open**: a GM's installed app ran the morning's build all afternoon on 14 October, so
  the day's changes (the page counts among them) never reached it. When the app comes back to the screen, at most every
  ten minutes, it compares its main script with the live page's and offers "A new version is ready · Reload" at the top
  (`src/lib/appUpdate.ts`); nothing reloads by itself, so a half-typed message is never lost.
- **What the first real week says** (7 to 14 October, test accounts left out): one pool started, one person joined,
  one first call inside fifteen minutes, ten calls (both in Trystan's pools), ten chat messages (all in SaK), no call from
  a real member in Pod Squad. All time: 3 real pools, 1 league, 8 people, 20 calls, 3 first calls. The gate (three pools,
  thirty players by 4 November) is people: the next drop is 21 October.

### 9.8 Overnight, 15 October 2026

- **The NHL and NBA regular seasons as pool events** (migrations 274 and 275): until now a pool played the NHL only as a
  box pool and the NBA only in its playoffs, so the sports a group follows every night had no pick'em, no last one
  standing and no daily streak. Each season is a competition in weeks (`nhl-2026-27`, "NHL 2026-27 games", and
  `nba-2026-27`) on ESPN's daily scoreboard: soccer-sync's nightly pull (`espnDaily`) files every regular-season game
  between the league's own clubs in its week, Monday to Sunday from the Monday of opening week (`detail.week1`). The
  first pull files the season whole (`?task=fixtures&competition=<id>&full=1`: 1,344 NHL games, an 84-game season, and
  1,200 NBA games, the Cup's knockout games to come once their teams are known); after that the next two weeks every
  day and the later days a seventh at a time. The live task already updates any ESPN game in its window. A competition
  carries its own round word (`detail.round_word`, read by `_round_word`), so the NBA's playoffs keep "Round"; the NHL
  sport row gains `draws: false` (overtime and the shootout always give a winner, and ESPN counts the shootout in the
  score) and ESPN's game states beside the NHL's own, which had filed a game not yet started as under way. The start
  page offers both with pick'em, last one standing and the daily streak; the centre is "NHL weeks" and "NBA centre"
  (`RoundCentre`, `centreName`).
- **Best ball** (SUPERPOOLS item 10, migrations 276 and 277): a league option (`features.bestball`, points leagues only,
  under League features). Nothing about scoring changes: once a night is over, the hourly `bestball` job re-slots every
  team's puck-drop snapshots for it to the best lineup in hindsight (`_best_lineup_slots`, the same solver as
  `lineup_efficiency`, returning the slots), so the standings, matchups, the Book and the voice read it as they always
  do. It redoes the last three nights each hour, so a stat correction re-picks the night, and never touches a night
  before it was switched on (`info.bestball_from`). Proved on live: the slots' total equals `lineup_efficiency`'s best
  for all 24 SaK team-nights of the last three nights. My Team says so on the Tonight card; Garry skips the lineup nudge
  and never calls a benched hat trick wasted in a best-ball league. SaK doesn't have it on.
- **The guillotine** (SUPERPOOLS item 10, migrations 278 and 279): a league option (`features.guillotine`, a points
  league played for the season total). Every Monday, once Sunday's games are final, the hourly `guillotine` job cuts the
  team still in with the fewest points that Monday-to-Sunday week (a tie goes against the lower season total; the first
  full week of the season is the first judged): `guillotine_cuts` keeps it, its players go to free agency as drops, its
  open trades are called off, the chat and every GM's bell hear it. A cut team can still watch, chat and bet; the eight
  roster and trade functions refuse it (`_not_cut()`, patched into the live definitions after their GM check, as the
  spectator guard was in migration 16; the live bodies matched the repo's before the patch). The home page's card shows
  the week so far, lowest first, and everyone cut; the last team standing wins. The standings (migration 280) rank the
  teams still in first, then the cut, the latest cut highest, so the payouts and the voice follow; a league with no cuts
  ranks by points as before (SaK's standings proved identical on live before and after). Switched on midweek, it judges the first full
  week after (migration 281, `info.guillotine_from`), and the home card says the week is a free one. Garry's morning and Monday columns lead with
  it in a guillotine league (`guillotineFacts`: teams left, the cut just made, every cut, who's on the block this week).
- **Review fixes** (migration 282, from a review of the night's diff): a player added or traded for after his game began
  gets a snapshot for that night written late, on the bench; best ball had counted him, so a free agent picked up the
  morning after a big night scored for it. A snapshot written more than ten minutes after its game began, for a player
  the team added or traded for after that (`_snapshot_late`), stays on the bench in best ball, and `lineup_efficiency`
  stops counting it as a missed start in every league (SaK's points and standings unchanged; the bench's "best" fell on
  the 8 nights a GM picked someone up after puck drop). In a best-ball league the guillotine, the Book and the side bets
  re-slot the nights before they read them. The guillotine switched on on a Monday judges that week; the start days are
  the server's to keep (an editor's stale copy of the league's info never moves them) and switching an option off
  forgets its day. Garry reads only his league's cuts, and nobody is "on the block" until the week has points.
- **Pick'em against the spread** (migration 283, docs/POOL-TYPES.md §2.4): the knob every NFL office pool asks for, on
  any sport without draws (the NFL, the NBA, the NHL's puck line). Switched on at the start or before anyone picks
  (`rules.ats`); each pick keeps the market's line from the moment it was saved while it stays on that side, so a moving
  line never changes a pick made; a side covering its own line is right and a push counts for nobody; the board shows
  each side's line in place of the market's chances, "Covered" or "Didn't cover" once it's over, and everyone's line in
  the pool's picks. Pick the favourites stays off in these pools, and the crowd's straight-up forecast leaves them out.
- **The pick'em tiebreaker** (migration 284): every round, the total in its last game (Monday night's in the NFL), until
  that game starts; level on points for the round, the closest takes it, and at the end the closest on the last round
  played wins the pool. No call, and a tie is shared as before. A card under the round on the board.
- **A missed pick takes the favourite** (migration 285): a pick'em option (`rules.missed`), off by default: when a game
  starts, every member with no pick on it gets the market's favourite, the lowest Confidence number still free, marked
  as picked for them; the crowd's split leaves those out. A switch on the start page, Add a game and the host's rules.
- **Review fixes to the spread and the tiebreaker** (migration 286, from a review of the night's pick'em diff): a
  tiebreaker call keeps the game it was called on (a Monday night game put off had scored every call against Sunday
  night's, and a game moved later re-opened it), and a game put off or voided leaves the tie shared; the host settling a
  spread game by hand gives the final score (`pool_result_set`'s `p_home`/`p_away`, kept in
  `pool_result_overrides.home/away`, the pair the survivor's settle by hand already writes, migration 287; the old
  four-argument signature dropped), so each pick is scored on its own line, and a game
  settled without one counts for nobody; a pick saved before any line is out takes the line at kick-off
  (`_pickem_close_lines`) instead of being kept at even. A push no longer counts as a miss on the share card. The host can
  enter a member's tiebreaker when asked (`pool_host_pick`, migration 289).
- **Lives in last one standing** (migration 288, docs/POOL-TYPES.md §2.5): Yahoo's and ESPN's strikes; a survivor starts
  with one, two or three lives (the start page and Add a game), a loss, tie or missed round costs one, and the page and
  the scoreboard show the hearts left. League 6's survivor scoreboard proved identical before and after.
- **Pick'em week by week** (migration 290, `pool_pickem_weeks`): every member's points in each round played, worked out
  on read from the same results as the table, and each finished round's winner (the closest tiebreaker breaking a tie);
  a grid under the pick'em table, latest round first, the winner's cell in gold and a crown for each round won.
- **Review fixes to missed picks, the spread and lives** (migration 291, from a second review): the pick'em desk's
  settle no longer wipes the score the host gave the same match in the match centre (Call the score kept its exact
  calls); the tiebreaker, its round and the board read the pool's own result and score, so a last game settled by hand
  decides a tie; the match centre's settle asks for the score when a spread pick'em is on the match (and offers a score
  box on the survivor page); a tie with its level score can be settled in a spread pool; a host settling a game the feed
  never started fills that pool's forgotten picks and lines first (`_pickem_override_fill`); the platform's week no
  longer counts picks the pool made for people as their calls; the survivor's last call tells a member with a life to
  spare that a missed round costs one.
  A third review (migration 292): the tiebreaker's total is the host's score when they gave one, else the feed's final
  (`_pool_total`), so a last game settled by hand without a score no longer shares every tie; the board's settle offers
  the score in every pick'em; the week-by-week grid shows a round once a game in it has a result and reloads on any
  point that moves.
- **A sports pool's invite shows its next game** (migration 293): a questions pool's link already asked its first
  question; a pick'em, last one standing or Call the score pool's showed only who invited you. `invite_preview` now
  carries the soonest game still to start (`next_game`, `next_game_line` like "Week 7: 15 games", `next_game_at`),
  drawn on the join page ("First up", when the first pick locks) and the link's text and picture (`worker/preview.ts`).
- **Drop the worst rounds in pick'em** (migration 294, Yahoo's knob): `rules.drop` 0 to 3 takes each member's lowest
  finished rounds off their points and what's still possible, once more rounds are finished than are dropped; the
  round's own winner is unchanged; the grid strikes them through. A choice on the start page, Add a game and the host's
  rules.
  A fourth review (migration 295): "still possible" takes off the lowest of each round's ceiling (it had taken the lowest
  finished rounds, marking a member who could still win as out of it), and the chances in such a pool play every run
  round by round and drop before naming its winner (`_pickem_chances_drop`); a round of only games called off is neither
  finished nor droppable; the last round's last game settled by hand without a score waits for a total before the pool
  is closed when tiebreaker calls are in; a last one standing or Call the score invite keeps to the game's own rounds.
  A fifth review (migration 296): a round of only games called off doesn't count against the ceiling or the drop in the
  table or the chances, and the last round waits for a total only when the leaders are level on points and one of them
  made a tiebreaker call; the ceilings are summed once per round rather than per game.
- **Season win totals** (migration 297, docs/POOL-TYPES.md §2.11): over or under on every NBA team's wins this season,
  called once before opening night (20 October). The lines start from ESPN's BPI preseason projection, to the half-win,
  and the host can set any before the opener; a call is decided the moment it can't change, so points land all season;
  everyone's calls and the pool's split on each line show once the season tips off, and the split goes to the
  prediction log. A choice on the start page and Add a game while a season with lines hasn't started. From a review
  before it went live: a called line stays put, the lock is kept once passed, the Cup final stays out of the season
  (soccer-sync), the host can settle a season game by hand (scores to 999, which an NBA spread pick'em needed too), and
  the records are worked out in one pass (the board in about 25 ms on a full season). Each member's chance to win
  (migration 298, `_wins_chances`): once the calls lock, every open line is played out a thousand times, the club's
  games left won at its rate so far pulled toward its line's by ten games' worth (`_wins_odds`, over and push). At the
  lock the pool hears how it split, once (migration 302): how many called, the surest call, the line that split it most.
  All season, each line decided is told in the pool's chat by the hourly job with how many called it (migration 303).
- **The NBA's questions** (migration 299): a pack for the 2026-27 season (the title, each conference, the NBA Cup, the
  best record and how many games it wins, MVP, Rookie and Defensive Player of the Year), the answers in the order
  DraftKings' futures on ESPN had them before opening night, coins on the first of each month; it rides the season
  (`competitions.pack`), so an NBA pool on the start page opens with its questions ticked, as a World Series pool does.
  The NHL's games, the Premier League and MLS carry their packs the same way (migration 300); the start page no longer
  lists those packs on their own, and a host who wants only the questions leaves the games unticked. The NFL's season
  carries one too (migration 304: the Super Bowl, each conference, the best record, MVP and Defensive Player of the Year).
- **Women's soccer on** (migration 305): the WSL (182 matches in 26 rounds, September to May) and the NWSL (its last
  matchweeks to 1 November; the playoffs come in as ESPN files them) were set up on ESPN's free feed with the rest of
  soccer and left off; on now, with pick'em, last one standing, Call the score and the daily streak, and the women's
  landing page says so. The Champions League and Liga MX are set up the same way and still off. The 2027 Women's World
  Cup gets a questions pack of its own (migration 306: the champion, Europe, how far Brazil go, the United States, the
  final), the contenders in alphabetical order as no market prices it yet, linked from the women's page.
- **The chances to win drew one number per run** (migration 307, found by a review): a random draw in a lateral
  subquery that names only the run is worked out once per run, so every match, series or line in a simulated run went
  the same way (every favourite won together, every open line went over together) and the members who leaned all one
  way took the credit. Since pick'em's chances (migration 175) every chance on a pick'em, Pick the series and Rank the
  teams table carried it, and the prediction log holds those numbers. Each draw now names its own match, series or line
  (30,000 draws, 30,000 values). Win totals' hourly run takes its game's row first, so two runs at once tell nothing
  twice; the surest call is the widest margin.
- **Review fixes to the night's site** (and migration 301): against the spread, a match the host settled shows the
  server's verdict on the pick's own line (it had shown the straight-up winner), a push no longer reads as a loss, and a
  game with no line out says the line is set at the start (the board sent a missing line as 0, "even"); the host's score
  by hand takes three digits; win totals' card after the opener reads "Calls locked", its line editor closes at the lock
  and says a called line stays, and the save bar no longer nags a member who called only some teams.
- **Pick the favourites** (pick'em, every sport): one tap fills every open, unpicked match with the side ESPN's line
  favours, the surest numbered highest in Confidence, nothing saved until Save; a round of more than twelve games reads
  day by day. An NHL or NBA week is about fifty games.
- **A landing page for NHL pools** (`landing/hockey-pools.html`, `/hockey-pools`, in the sitemap, linked from the home
  page's footer and quick starts): the daily streak, weekly pick'em, last one standing, the box pool and the fantasy
  league with best ball and the guillotine, each a link that opens the start page on the right event, and an FAQ that
  goes to search as structured data. The plan's gate is people; hockey is the ground the product knows best.

- **Landing pages for NFL and NBA pools** (`landing/football-pools.html`, `landing/basketball-pools.html`, in the
  sitemap, linked from the home page's quick starts and footer and from the hockey page): every kind each season runs,
  against the spread and the tiebreaker, an FAQ as structured data, and screens of a real pick'em board in a sample
  pool's colours (`landing/img/pool-nfl.webp`, `pool-nba.webp`). `#/new?comp=nfl&ats=1` opens the start page with
  against the spread on. On a phone under 400 px a pick'em card puts each crest above its name, so a long name
  ("Jacksonville Jaguars") wraps whole instead of splitting mid-word.
### 9.9 Off IR any time, 16 October 2026

Craig wanted to keep Gauthier (day-to-day) on IR until warm-ups and found the Daily lineups dropdown greyed for him.
Patrick's rule: a GM moves a player from IR to the bench or the lineup at any time, as long as the roster has room.
**Migration 309** frees the move off IR from the puck-drop lock (the other end of a swap too); the lineup that counts for
a game is still the one at puck drop, so a late activation scores from his next game. Nobody goes onto IR, or is swapped
out of a lineup, once his game has started. Daily lineups' IR dropdown now offers his spots and makes the move at once
(today, to the spot picked or the bench; a day ahead, to today's bench with the pick held for that day's save); My Team
lets a GM pick an IR player whose game is under way. The flow test covers both ends of the swap and the snapshot.

### 9.10 Live in the dock, a livelier scoreboard, a better chat, 16 October 2026

- **Live in the dock**: a fantasy league's dock has six places (Home, Lineup, Live, Chat, the sport's centre, More); Live is
  the scoreboard, with a red dot while a game is on.
- **The scoreboard tells the night**: your night (points, rank tonight, the gap to the team ahead, a projected finish from
  the starters still to play), the stars of the night, a ticker of each goal, assist, win and shutout by a rostered player
  the moment the box score moves (kept for the tab's session), a toast and an optional goal horn for your own starters, a
  line that just moved glowing with what it gained, each game's progress and how many league starters (and yours) it
  carries, and the season race as it would stand if the night ended now. All of it from the store's numbers: no new reads.
- **The chat's GM filter was broken twice over**: on a wide screen the GM list opened under the chat (the card's blur made
  its own layer), and on a phone a GM's view was mostly the voice's columns and league lines that named them (Craig: 8 of
  54). A GM's view is now their own side, with "and mentions" to add the rest.
- **Photos, search, sharing** (migration 310): photos up to 8 MB, shrunk on the phone, in a private bucket per league;
  search over every message you can see, opening the chat at the result; share any message or photo to Messages,
  WhatsApp and the rest; "is typing"; day separators; links that open; a "new messages" button; the chirp of the week.

### 9.11 The week's numbers, and the door from the league to the pools, 17 October 2026

The first measured week (10 to 17 October, `platform_week()` and `usage_daily`): SaK is the only league alive (8 GMs,
340 opens over four days, Home 102 and My Team 71), every other pool has one member, and no pool was started and no one
joined. My pools was opened once. The eight people who open the app every day had never been shown that it runs a pool
for their other groups. **Your other crews** (`OtherCrews` on a fantasy league's home): the pools you're already in, one
tap into each, and the best few events locking in the next ten days (one per sport, the hockey box pool first for the
NHL), each a tap into the start page with the event and its pool chosen (`#/new?comp=…&kind=…&src=league_home`, so the
funnel can tell these starts apart), and "anything else" for a questions pool. "Not now" puts it away for two weeks.
- **A pool, posted where the crew talks** (migration 311): from a pool's invite card, a member posts it into the chat of
  another league or pool they're in, as a card from their own seat there with a Join button (the join page's preview and
  first call) or Open for those already in, and a bell with its push to each of the others there (migration 312); once a
  day per chat; only `pool_announce` can write a card. Building it found
  that the pool's open link (`pool_share_link`, migration 162) could hand out a one-use invitation addressed to one
  person (migration 163), which no one else could use; it now skips them (no live pool had one yet). Your other crews
  lists the pools the league's GMs posted in its chat in the last month that you're not in, each a tap from joining.
  Review fixes (migration 314): a card never rings a mention or wakes the voice, a deleted card frees the day, two posts at
  once make one, the card's link has two weeks in it, and the bell says "shared" and skips those already in the pool.
- **A mention's bell opens the chat at the message** (migration 313): `/chat?m=<id>` instead of the top of the main room.
- **Review of the 16 October chat and scoreboard** (#280), fixed: a chat photo was readable by any member of its league,
  DM and private-line photos included; it now follows its message (migration 315, proven on live accounts). "And
  mentions" survives a change of kind; Load older stays after a jump; a shared link or bell opened before the league
  loads still lands on its message; a search result opens with the filters cleared; the goal horn reuses one sound
  engine woken by a tap (phones start a new one muted); a photo no phone can show (an iPhone's HEIC the browser can't
  read) is turned away with a plain message instead of going up broken; "is typing" survives a change of league with
  two chats open; the "new" count leaves out what the filter hides.
- **The night's goals on the scoreboard**: every goal a rostered player scored or set up, from the NHL's scores feed (one
  cached read for the slate, again each minute while a game is on), with each player's GM and what the goal was worth to
  them (the goal or the assist, plus the power-play or shorthanded point), newest first; full the moment the page opens
  and kept for a night in the books. The session ticker stays as the fallback when the feed is out. Each goal adds
  whichever power-play, shorthanded or points stats the league scores (a Fantrax import may score PPG rather than PPP).
  A goalie's point reads from the goalie sheet (Logan Thompson's assist on 17 October would have shown +1; SaK gives a
  goalie nothing for it), and a goal the league doesn't score says "goal" or "assist". Each goal's highlight plays in place
  under its row (the NHL's clip, the game sheet's player). Checked against live on 17 October: every rostered scorer and
  assister in the feed matched the box scores.
- **Trade drops counted the database's way** (from the logs: six offers turned away in eight minutes on 17 October
  before one went through): the builder counted a hurt player arriving from another team's IR as active, while
  `_trade_active_after` slides him into an IR slot the deal leaves open, so the builder could ask for a drop the
  database then refused ("no drop needed"). One count now, `activeAfter` in `src/lib/tradeCount.ts` (tested in `test:nhl`), for the builder,
  the accept step and the grades. The builder says so when it happens: "X comes in hurt and goes straight to your open IR
  slot, so he doesn't count against your roster."

### 9.12 The World Series week, 18 October 2026

The World Series starts on 24 October, the first event this year where a pool for a group's whole week is the obvious
thing to start. Walking the start page as a stranger would found the pool well set up (the event chosen, the series pick
first) but its questions stale:
- **A pack's question as it stands** (migration 316): the World Series pack was written before the division series, so a
  pool started this week traded the Dodgers, Padres, Braves, Yankees and White Sox, all out, and asked "Do the Dodgers win
  a third straight World Series?", already decided. A pack question that names its series in `feed` now loads with only
  the clubs still alive in its competition (`_feed_out`, every club that lost a decided series), and a question about one
  club loads only while that club is (`_pack_market_now`, read by `_pool_load_pack` and the start page's count in
  `pool_pack_list`). A pool that already has the question keeps it whole: a market can't lose an outcome someone may hold.
  Live: "Who wins the World Series?" now offers Milwaukee, Tampa Bay and Cleveland; the pack counts four questions.
  Review fix (migration 317): a question the feed has already answered (`_feed_answer`) doesn't load either, such as a
  question about a club that has won its series, or a decided series' winner or length.
- **A World Series page** (`landing/world-series-pools.html`, in the sitemap, the home page's quick link and footer):
  the front door for this week's searches and the link to share, in the voice of the NFL, NHL and NBA pages, every button
  starting a pool with the World Series chosen and the kind ticked (`#/new?comp=mlb-post-2026&kind=…`, with
  `utm_source=landing&utm_campaign=world_series` so the funnel can tell these starts apart). Its phone shows the app's
  own start page on the World Series. The start page now takes `kind=squares` on an event with a grid to draw (squares
  isn't in an event's `kinds`, it rides its grids), and its kind cards say which are chosen (`aria-pressed`).
  Pulled 28 October 2026 (#338, `a5b4c515`): the file stays in the repo, but `.assetsignore` keeps it and its
  share card off the site, `/world-series-pools` answers a 302 to the home, and it is gone from the sitemap and the
  home page, because every World Series question had closed by 23 October 22:00Z and a pool started from the page
  loaded no questions. It returns when a feed is licensed.
- **The pool that can't wait goes first**: the start page groups events by sport in the server's order (soccer first),
  which put the World Series last in its own week. A sport whose event reaches its final within two weeks now leads the
  list (the World Series this week; a Super Bowl or a Cup final later), in `NewPool.tsx`'s `byGroup`.
- **Your other crews leads with it too** (SaK's home): the card shows one event per sport locking within ten days, four
  at most, soonest first, and this week five sports lock, so the World Series (last to lock) was the one cut. An event
  reaching its final within two weeks now comes first, and a postseason whose next pick is its final round goes by that
  round's name ("The World Series", not "MLB postseason").
- **A grid drawn before its matchup is set** (migration 318): a World Series squares grid started this week can fill, and
  be drawn, before the American League champion is known. The draw kept Milwaukee and nobody, and the hourly tick filled
  a side in only when both were missing, so the grid would have read "matchup to be set" and "Visitors" all series (its
  pays were right, read from each game's clubs). A missing side now fills in the moment the series has both. Audit fix
  (migration 319): 318 wrote both sides from the series, so a grid drawn with Milwaukee would have swapped its clubs after
  the draw if the series filed the AL champion first (Game 1 at its park), paying every inning to other squares than the
  ones members saw; a drawn side now never moves and only the missing one fills in. No grid existed yet.
- **A series' clubs never go half-way backwards** (migration 320, `sport_ingest`): the feed kept each stored club where a
  new listing had none, so a schedule that moved Milwaukee to the road before the AL champion was known would have filed
  Milwaukee on both sides. A listing with both clubs now replaces the pair; one with a club missing keeps the stored pair.
  Left as is from the same audit: a suspended Game 1 whose resume date moves the series' start later would reopen series
  picks with a partial score known (rare; a rainout before the first pitch reopening them is right).
- **Landing copy that follows the calendar** (`landing/site.js`): an element with `data-until` is gone from that moment,
  one with `data-from` appears then (hidden by `site.css` until the script shows it, so a page without the script reads as
  before its date). The NBA page drops "opening night October 20" and the win totals (they lock at the first tip) once the
  season is on; the World Series page says "under way" and drops the series pick (it locks at Game 1) once it starts.
- **Open right now under the sign-in** (`src/components/OpenNow.tsx`, on the product's own address only): a stranger who
  landed on app.superpoolsai.com found a sign-in form and one small link. Three events open this minute now sit under it,
  one a sport, the final that can't wait first, each a tap into the start page with it chosen ("The World Series · first
  pick locks Fri 8:00 PM"). A league's own address keeps its sign-in as it was. The landing home page's open-right-now
  board follows the same order and names a postseason in its final round after that round.
- **Calls on the games, not only the end** (migration 321): once the World Series matchup is set, "Which league wins?" is
  the same call as "Who wins?", so a pool started this week had three questions to play, all on how the series ends. The
  feed now answers three kinds of call on a series' games: one game's winner (`game`, the club ahead once that game is
  final), whether the club that wins Game 1 takes the series (`opener_wins`) and whether any game goes past regulation
  (`extras`, with the regulation periods in the question: yes the moment a game passes it, no only once the series is
  over and every final game's periods are on file). The World Series pack carries one of each (seven questions in a pool
  started today); a question on one game drops knocked-out clubs like the winner question does, and the host's bell and
  one-tap answer read them like the rest, the answer naming the game ("World Series, Game 1", migration 324).
  A question about one club is answered No the moment that club is knocked out (migration 325): "Do the Dodgers win a
  third straight World Series?" waited on the World Series itself, so the pool that had it kept a question already
  decided for a week, its coins tied up; its host gets the bell to settle it now.
  Review fixes (migration 326): 325's shortcut also answered No on a series the club had won, once it lost a later round
  ("Do the Rays win the pennant?" would have turned No when the Rays lost the World Series); it holds now only while the
  asked series is undecided. And 322's held lock ignores a cancelled game, as the lock itself does. Left as noted by the
  review: feed questions name their series by label, which is unique only for a final round (the World Series, the
  Stanley Cup Final), so a question on an earlier round's series needs its own key first. Checked on live: the NL Wild Card Series reads Game 2 to the Phillies in ten
  innings, extras yes, and Game 1's winner took the series.
- **The NBA's opening week, audited** (win totals, pick'em, last one standing and the streak, traced against the
  functions live): nothing pays twice, locks early or late, or settles on a game a club didn't play. Fixed from it: win
  totals' lock was worked out again from the opener's kickoff until the hourly job kept it, so an opener moved later
  just after its tip would have reopened calls everyone had seen; a season game that reaches its time and changes now
  holds the lock (`rules.lock_held`, `fixtures_wins_hold`, migration 322), the hourly job still announcing the split.
  And ESPN's even-money price ('EVEN') read as no price, which dropped the game's whole line, spread included, so an
  against-the-spread pick took line 0; it reads as +100 now (`espnOdds`, tested in `test:nhl`; soccer-sync deployed).
  And a tip moved earlier on game day was fetched only from five minutes before the stored tip, the fixtures coming in
  once a day at 05:17 UTC; they come in again at 16:17 UTC now (12:17 pm Eastern, before the NFL's afternoon and every
  evening tip; `soccer-fixtures`, migration 323, ESPN's free feed so no requests spent).
- **A stray number costs a sentence, not the column** (`garry/salvage.ts`, tested in `test:nhl`): two of the week's
  eight morning columns (16 and 18 October) fell back to the bare scores line because the draft and its rewrite each
  carried one number the facts didn't hold (18 October: "24", then "35"; no figure in the facts rounds to either, so the
  check was right). A rewrite that still fails now keeps every sentence that passes on its own, when what's left passes
  whole and keeps at least 60% of the post; otherwise the fallback as before. A chat reply whose rewrite still fails gets
  the same treatment instead of going out with the number. A dry run of the 18 October column wrote a clean one.
- **Who's at home, said plainly**: a pool's morning post on 18 October read "Arsenal host Nottingham Forest" from the
  facts' "Arsenal at Nottingham Forest" (the matchup-order slip noted on 15 October). The facts now name the home side
  first as the host ("Nottingham Forest host Arsenal").
- **Every @tag is someone in the league**: a dry run of a pool's morning opened "@Name," (the prompt said to tag members
  "as @Name", and the pool had nobody to tag). Every checked post now holds each @tag to the league's GMs (first name or
  whole name), a stray one rewritten or its sentence dropped like a stray number, and the prompts say "as @ and their
  name from the facts". Dry runs after the deploy: the pool's post clean, SaK's column with its real tags intact.
- **A climb the table didn't see** (`garry/moves.ts`, tested in `test:nhl`): the same dry run's column had Terry "jumped
  Jason and Patrick in one night to take the top spot", a day after it happened, when the facts' `rank_changes` moved
  only Patrick and Craig up. The morning column now holds every GM (or team) named as the one who climbed, passed,
  vaulted or took first to the GMs `rank_changes` moves up (a league that isn't a points table has no `rank_changes` and
  no check). The next dry run told the night's two passes right. Still open: a gap misstated from true numbers ("the
  middle four separated by 12.3"); the checks read numbers, tags and climbs, not every comparison.

### 9.13 Quieter bells, 23 October 2026

Patrick: "I am being notified of things when it is not true or not an issue." A week of his bells, read against what
happened (migration 331, live):
- **"NHL score sync has not succeeded in the last 15 minutes"**, 20 times, every six hours day and night: the score job
  runs only while a game is on (`_scores_due()`), so between games its last success is always old. Not true; it now
  rings only while scores are due.
- **"Garry's morning post did not run today"**, 10 times, on days it ran (the morning column posted every day from 16
  to 23 October): the check read the job's reply from pg_net's response log, which keeps about six hours, and the
  morning job's own reply times out once it writes for several leagues. Not true; it now looks for the morning post in
  the league's chat, after a night with NHL games.
- **Stat corrections**: 46 of the month's 47 moved a total by less than a point (three by nothing). Not an issue; a GM
  hears one when it moves their total by a point or more, and the rest still count.
- **Injuries**, about one bell a GM a day: one feed (ESPN) marks a player Out on a game day and Day-To-Day the next
  morning, and each flip rang every team that has him (Markstrom seven times in a week, Sanderson and Dahlin six). A move
  between the two no longer rings, and the same status for the same player doesn't ring a team twice in three days; new
  to the report, onto injured reserve and off it still ring.
The rest of the week's bells were true and worth having: the trade offer, the challenge, the hat trick, the pool's
closing calls and drops, the questions waiting on the host, the Monday platform week.

**The app on a phone, reviewed the same day** (360 and 390 px, against mocked data; site only):
- Built: Home opens on Tonight on a phone (it sat about 1,000 px down, under the full standings); the standings on
  Home keep each team's name whole (`StandingsTable compact`: the 7-day and bench columns stay on the Standings page
  below `sm`); the coin bank, the Book's tickets and the bet results stay off Home until they have something, and the
  NHL card stays off when its feed fails instead of saying there are no games; the shell and Home tick by the second only
  while a countdown runs (they re-drew every page every second); the alerts card speaks to the season or the pool, not the
  draft; the More sheet's labels fit at 360 px ("Commish"); a pool's sidebar shows the member's name without "GM"; a
  pool's home doesn't list a question under Moving now and Closing soon both; a failed invite says why (a bad link, or
  no connection with Try again), in the product's own mark, with a way to start a pool; My pools says when it couldn't
  load instead of "No pools yet"; the invite's share text lost its em dash.
- The rest of the review, built the same day (Patrick: "build the rest of the review recommendations"):
  1. **Joining a pool with just a name** (migration 332): a pool invite asks for a name; the join function makes a guest
     seat (an account on `guest-<uuid>@guest.superpoolsai.com` with a long random password, signed in on the phone that
     joined), limited by `_guest_join_check` to ten a day from one connection and three hundred a day in all, then asks
     for an email. The guest adds an email and password from Keep your place (`KeepSeat`, on the pool's home and
     Profile), the same account through the function's `claim`; signing a guest out asks first (`src/lib/guest.ts`).
     A fantasy league still asks for an email.
  2. **The start page folds each finished step** to a line with Change; a sticky bar says the step and the first thing
     missing, with Start my pool. A sports start at 390 px went from 4,063 px to at most about 2,000.
  3. **A new pool's home leads with the invite** while the host is alone (a "Just you, Invite" tile in place of the rank).
  4. **Startup**: a prediction pool no longer loads the NHL player tables or the game-day data; they load the first
     time something reads them (getters on the store value). `selectAll` reads pages four at a time after an exact count.
  5. **Bundle**: `useBook` in `src/lib/book.ts`; head-to-head, the player card's add panel, team radio, the join page
     and My Team's tabs load when opened; the fonts load from `index.html`. The main chunk went from 159 to 124 KB
     gzipped. Still to do: the pool home imports the whole Picks page for `usePoolGames`, `PoolGameCards` and `HostGames`.
  6. **Tap targets**: chips get an invisible 7 px of tap area; My Team's About and Pin are 32 px with a wider tap area.
  7. **`LoadError`** in `ui.tsx` (says what didn't load, with Try again): My pools and Picks first; the other places
     move onto it as they're touched.
  8. **The dock**: Players in place of NHL centre, which moves to More under Tonight.
  9. **Cards without a blur**: `.card` drops `backdrop-filter`; the header, dock and sheets keep theirs.
  10. **The consent banner** is one line (analytics, with Choices for the detail) off the start page; on `#/new` it asks
     what's unanswered at the top, and answering analytics anywhere settles the ads question as no.

### 9.14 Lounges, and the X feed off, 23 October 2026

Patrick: "Remove the X feeds from superpools for the time being. Ideally, it would be great to have chats for all
individual sports leagues or pool types such as Love is Blind that extend across pools ... but can be filtered to just
include the information that members of your pool or league are sharing."

- **The X feed is off.** NHL centre's Insiders tab and the Top tab's insiders card are gone (an old `?t=x` link opens the
  news), the commissioner's X settings with them; nhl-hub's `x` task answers an empty, switched-off feed and makes no paid
  call unless the `X_FEED` secret is `on`. The server code stays for when it comes back.
- **Lounges** (migration 333): one room per sports league or show, shared by every pool that follows it. The Chat page
  leads with a row of rooms: the pool's own chat, then its lounges. A lounge filters to Everyone or Just this pool, marks
  posts from the reader's own pools, and shows strangers a first name and an initial only. Posting is from the pool open
  now, into its own lounges (a post every five seconds, twenty in ten minutes); a lounge reached through another pool reads
  only. Report and delete on each post; three reports take one down, the first bells the platform admins.
- Next: an unread count on the lounge chips, the lounge from a sport centre and the pool's home, reactions, and a
  platform page for reported posts.

### 9.15 Expected points that move, and the Live page in game order, 24 October 2026

- **Projections count this season** (Patrick: "the expected point logic ... seems to be static"). The model read only the
  last three finished seasons, and the job ran on Mondays, so a GM's expected points never moved with how a player was
  actually playing, and a rookie had no projection at all. Now this season's games count at 12 a game beside last
  season's 5 (ten games move a projection about an eighth of the way to this season's pace, half a season about a third),
  a goalie's share of the crease reads this season's starts out of his club's games so far, and each player's factors
  lead with his pace this season. Model 'sak-2'; `supabase/tests/projections.test.mjs`; the job runs every morning at 6:40
  Eastern (migration 334). Applied on 24 October: 1,302 players re-projected (McDavid 2.97 to 3.27 a game on a 5.65 start).
- **The dock**: NHL centre back in place of Players, which returns to More under Your team.
- **Home**: an NHL news card under the League wire: the five newest headlines from NHL.com, Sportsnet and ESPN, a star on
  any that names one of your players, All news to NHL centre.
- **Live**: the scores strip leads with the games under way, then the ones to come, then the finals (all still shown);
  The race, live sits right under the scores.

### 9.16 More of the screen for the app, 24 October 2026

Patrick: Safari's address bar and toolbar squeeze the app. A site can't hide a browser's own bars; opened from the Home
Screen the app runs full screen (the manifest and Apple's web-app tags were already in place), so the app now asks for that,
and the chat gives back a bar of its own.
- **Get the full-screen app** (`InstallPrompt`, `src/lib/install.ts`): on Home, a member on a phone browser who hasn't
  installed it sees the steps once (Safari's Share, Add to Home Screen; Chrome on Android installs in a tap through its own
  prompt), never over the cookie question; Not now keeps it away a week, closing it a month. Profile keeps it as a card until
  the app is installed.
- **Chat**: the lounges' own row folded into the filter row as a room picker (`RoomPicker`), and a lounge's header is one row
  (the room, Everyone or Just this pool), its name heading the posts instead.

### 9.17 The fan zone, 24 October 2026

Patrick: a dedicated super fan page of the Edmonton Oilers on SaK: news, player development, facts, history and a deep
assessment of the team, its strengths and weaknesses and what management and coaching should consider.
- **#/fans/<club>** (`src/pages/FanZone.tsx`), on the league's own club by default (`league_rules.info.fan_club`, SaK's
  Edmonton, migration 336) and any of the 32 from its switcher; More lists it under The league as "<club> fan zone".
- **The data**: nhl-hub's `fan` task (`fanBuild`), one call kept 15 minutes in `hub_cache` (the last copy if the NHL is
  slow): the club's season and last season (club stats), every club's team numbers for both seasons (the NHL stats API's
  summary, percentages and realtime reports: goals, special teams, shots, 5-on-5 shot share, save and shooting percentages,
  score-state play, giveaways), standings, roster and prospects, the season schedule, the last three playoff runs, and its
  news (ESPN's team feed plus the league's headlines that name it).
- **The reading** (`src/lib/fanZone.ts`, tested in `supabase/tests/fan-zone.test.mjs`): ranks among the 32 on fourteen
  measures against last season's; strengths and weaknesses in the top and bottom thirds; a grade from the measures that
  win games; the luck check (5-on-5 shooting plus save percentage, PDO); how much scoring runs through the top two, the depth
  forwards and the blue line; each goalie against the league's save percentage; each skater rising, fading, steady or new
  from points a game and ice time against last season; and recommendations for management and the coaches, each quoting
  its numbers, most pressing first, with a small-sample warning early in the season.
- **The lore** (`src/data/clubHistory.ts`): settled history only, through the 2025 Final (Cups, timeline, retired
  numbers, records, the rivalry, facts); anything since comes from the feeds. Edmonton first; another club's page shows
  every live section without it.

### 9.18 The fan zone, four times over, 24 October 2026

Patrick: "improve the fan zone analytics and history and facts by at least 300%".
- **The data**: nhl-hub's `fan` task now also reads eleven more of the stats API's team reports for every club (results by
  period, leading and trailing, scoring first, outshooting, one-goal games, penalties drawn and taken, goals by strength,
  power play and kill in full, faceoffs by zone), the NHL's tracking for the club (`/edge/team-detail`: skating bursts and top
  speed, shot speed, distance, zone time, shots and finishing by area), the whole table, the season's schedule, and each
  player's usage by situation, 5-on-5 rates and shot share, and career line (`isAggregate`), each goalie's quality starts and
  save percentage by strength, and last spring's champion. A new task, `fan-history`, reads the NHL's record books
  (records.nhl.com and the stats API by franchise): every season and how its spring ended, all-time totals, the record against
  every opponent as it was named then (the Minnesota North Stars, the first Winnipeg Jets), captains, coaches, general
  managers and retired numbers, career and playoff leaders, the best single seasons, every trophy won or finished as a
  finalist for, and every pick with each career; six hours in `hub_cache`. Both work for any of the 32.
- **The analytics** (`src/lib/fanDeep.ts`, tested in `fan-zone.test.mjs`): 46 measures in eight groups (was 14); the season
  played to its end a few thousand times for all 32 clubs (each record pulled toward the league by 25 games of average hockey;
  top three a division and two wild cards), giving playoff, division, conference and Presidents' Trophy chances, the
  projected range of points, the playoff line and the pace it needs; Pythagorean wins and the 5-on-5 goal difference at
  league-average luck; the record split by venue, opponent (division, conference, playoff clubs), rest, overtime, margin,
  month, in-game situation and period; the season game by game (points against playoff pace, each margin, streaks, the best
  stretch); the schedule left (opponents' strength, back-to-backs, the longest trip); every skater's pace, 5-on-5 points per
  60, shot share and relative, zone starts and power-play share; a regression watch (shooting against the career line,
  on-ice PDO); milestones in reach at the current pace; who the coaches use most in each situation; goals saved above
  average and quality starts; the tracking in words; the club against last season's champion; the division at a glance; and
  twenty more kinds of recommendation (starts and third periods, holding leads, discipline, drawing penalties, own-zone draws,
  the record against the goals, bounces at 5-on-5, shot quality, breakouts, speed, the goalies, regression, rest, the race,
  the schedule). Situation win shares stay off the strengths and weaknesses until 20 games.
- **The history**: the trophy shelf with the franchise in totals, a bar for every season coloured by how its spring ended,
  eras, a 44-moment story by era (was 19), the Trade in full, sixteen nights to remember, four rivals with every playoff
  series (checked against the record books' game totals), the record against every club, the captains, coaches and
  managers, the Hall of Fame (nine), the arenas, the record books (nine leader boards, five best-season boards, eighteen
  records that stand, twelve of them NHL records), the trophy case from the league's own awards, the draft (every
  first-rounder judged by his career, and the best picks after the first round), and Did you know: facts counted from the
  record books plus 38 written ones (was 6), the culture, a fact of the day in the hero, and a fourteen-question quiz.

### 9.19 The crease and the front office, 25 October 2026

Patrick: "improve the goalie analysis significantly as well and moves and decisions that GM and coaching should make and
possibly what fundamental changes should be considered or done."
- **The data**: nhl-hub's `fan-office` task (three hours in `hub_cache`): for each of the club's goalies the NHL's tracking
  (`/edge/goalie-detail`, `goalie-5v5-detail`, `goalie-shot-location-detail`: shots, goals and save percentage by danger
  and by area, each with the league's average and his percentile; 5-on-5 and close-game save percentage; games over .900;
  goal support) and his game log; every goalie in the league this season (summary, quality starts, save percentage by
  strength, birth dates) and five seasons of every goalie's save percentage (the league's each season, and each goalie's
  line); the club's own skaters on the power play, the kill and the draws; the league's skaters for each kind of need
  (5-on-5 scorers, puck-moving defencemen, penalty killers, power-play scorers, centres who win draws, players who drive
  the shot share), this season and last blended by ice time, the kill and power play over two seasons pulled toward the
  league by an hour of average play so a few clean shifts don't make a specialist; and the lines from the last game
  (`clubLines`, the shift charts).
- **The crease** (`src/lib/fanOffice.ts`): goals saved against an average goalie, and against the danger of the shots
  (each range's shots at the league's save percentage there: an expected-goals read from the NHL's own shot locations);
  the slot, mid-range and long save percentages against the league with a percentile; 5-on-5, close games, even strength
  and the kill; every start drawn, quality starts, starts over .900 and under .850, steals, the night-to-night swing and the
  last five; rest and workload splits; five seasons against the league; ranks among the league's goalies; where shooters beat
  him; a verdict in plain words; who's to blame for the goals against (the number of shots, their danger, the goaltending);
  the plan in goal (a starter and a split from this season and recent seasons, the backup on the second nights); and the
  market: goalies better than the starter over two seasons, sellers first, each with the wins he would add.
- **The front office**: the bigger questions (the window, the stars, the crease, the system, the kill, special teams, the blue
  line, the pipeline, the identity), each with a verdict (Keep, Adjust, Rethink), its evidence and what to do; moves for the
  GM: each need the numbers name with the league's players who fill it, sellers (under a 35% playoff chance in the
  simulation, now kept for all 32 clubs) first, their young core and every club's stars left off; and the coaches' calls: the
  last game's lines with each player's 5-on-5 rate and shot share, who moves up, who gets more or fewer minutes, the power
  play's first unit, the kill, who takes the defensive-zone draws, the pairs' handedness and the crease. Contracts and the cap
  aren't in the NHL's free feeds and the page says so.

### 9.20 The fan zones open to every fan, 25 October 2026

Patrick: "Make the new fan page and analysis an open source type project on the homepage for all the different NHL teams.
Make it so that it is easy to share with others. Ideally it would be great to start some form of crowdsourcing from the fans
that helps their team and that team management could see directly from the fans what they think and ideally contribute to
a knowledge base of information that can help their team one team or league in general."
- **Every club, open to everyone**: `#/fans` lists the 32 clubs by division with their line in the table and how busy their
  fans are; a club's zone needs no sign-in (`PublicFans.tsx`, its own frame with the product's mark and a club picker; a
  league's members read it in their league's layout), every club in its own colours (`clubColors.ts`, a dark accent lifted
  in its own hue), players open on NHL.com there. `#/fans/about` says what is in a zone, where every number comes from,
  how the reads are made, what is open and the rules.
- **The fans' voice** (migration 337): the season's calls (who starts in goal, the MVP, the one to move, the need, the
  window, the spring, grades for the GM and the coach; a verdict of their own on each of the analysis's bigger questions,
  shown beside the numbers'; for the league the Cup, the Hart, the Vezina, the Norris, the surprise and the letdown, from
  nhl-hub's `fan-league` leaders), one call each and changeable, shown only in totals; the board (ideas, questions,
  insights, fixes) voted up or down, rising, top or new; the knowledge base (facts, with a source, checked by the editors);
  reports (the first bells the platform admins, three take a post down, more for a post the fans voted well up), the
  writer's own take-down, and a platform admin's note when a fact is checked or a fix made. A fan joins with just a name
  (the join function's fan mode) and keeps it everywhere by adding an email (the same claim as a guest seat).
- **The fan pulse** (`#/fans/<club>/pulse`): every call's split, the fans' verdicts on the bigger questions, the top ideas,
  questions, insights and fixes, the knowledge base and who added the most, for anyone (management included) to read,
  share, print, or download as a spreadsheet or as the open data.
- **Sharing**: a share button on every zone, pulse and post (the phone's own sheet, or X, Reddit, Facebook, WhatsApp, email
  and a copied link); the app's Worker unfurls each link with the club's name, colours, logo and the fans' loudest calls
  (`/og/fans/<club>.png`), and a shared post with its own title; `/api/fans` and `/api/fans/<club>` serve the open data.
- **The homepage**: superpoolsai.com has the 32 clubs in a `#fans` section and a nav link, `superpoolsai.com/fans` is its
  own page (`landing/fans.html`), and `superpoolsai.com/fans/<club>` forwards to the app.
- **Not yet**: verified accounts for a club's own staff to answer on the board. (The licence came the same day: the
  repository is MIT, §9.21.)

### 9.21 The fan zones for every league, 25 October 2026

Patrick: "MIT license please. I would like to include Premier League, NFL and NBA with the possibility of adding other
leagues. Can I expand this structure and infrastructure into other leagues."
- **MIT**: `LICENSE` at the root (Patrick Novak), `"license": "MIT"` in `package.json`, the README's licence section (the
  fonts keep the SIL OFL, league and club names and logos belong to them), and the fan zones' about page, the landing
  page and the API say so.
- **A league is a row** (migration 338): `fan_leagues` (key, name, sport, ESPN path, the month a season starts),
  `fan_clubs` (every league's clubs: the NHL's 32 by its own codes, the rest by ESPN's, seeded from the pools engine's
  `clubs` and kept fresh with colours, logos, conference and division by nhl-hub) and `fan_athletes` (the ESPN leagues'
  players, written by nhl-hub as it reads rosters and leaders, so a call can only name a real player of the club). Every
  fan function takes `p_league` last, the NHL's by default, so an older copy of the site keeps working; posts, calls and
  fans carry their league; topics and calls are checked by sport (`_fan_topic_ok`, `_fan_call_ok`), and
  `src/lib/fanLists.ts` (`TOPICS_BY_SPORT`, `CLUB_CALLS_BY_SPORT`, `LEAGUE_CALLS_BY_SPORT`) is kept equal by
  `fan-voice.test.mjs`, which now reads 338. A new league of a sport already here (MLS, the WNBA, La Liga) is one
  `fan_leagues` row with its ESPN path; a new sport is a branch in `fanSport.ts` and in the two checks.
- **The data** (nhl-hub, deployed 25 October): `fan-sport-league` (an hour in `hub_cache`) brings every club, the table,
  every club's season numbers from ESPN's by-team statistics (its own and what it allowed; a soccer club's from ESPN's
  season feed, expected goals included) packed as one list of names with each club's values, the season's games from
  the pools engine's own `fixtures` with the market's chances before each one, and the leaders; `fan-sport` (half an
  hour) one club's roster (ages, injuries, a soccer player's season), its leaders in every category from ESPN's core
  feed (the NBA's lists every player), its coach (not for soccer, where ESPN's is out of date), its next game and its own
  news (tagged with the club, about it, nothing about betting lines). The Worker caches both at the edge (`/api/hub`
  takes `league` and `club`).
- **The analysis** (`src/lib/fanSport.ts`, tested by `fan-sport.test.mjs` on made-up leagues of every sport): around 20
  measures per sport ranked in the league (the NFL's yards a play, passing and rushing efficiency, third downs, sacks,
  turnovers, special teams and penalties; the NBA's ratings per 100 possessions and the four factors; the Premier
  League's expected goals for and against, shots, big chances, possession, duels, clean sheets and saves) with a grade
  pulled to the middle early in a season and blended with the club's strength; the strength itself (the points margin
  pulled toward average and blended with a rating solved from every market line, the market counting most early; for
  soccer attack and defence from expected goals and goals); the season simulated for every club at once (the NFL's
  seven seeds and its bracket to the Super Bowl, the NBA's play-in and best-of-seven rounds with home court, the Premier
  League's table place by place with the title, the top four, the top seven and the drop); the luck (points-based wins and
  close games; the points the chances were worth, the finishing and the keeping); the form, the games ahead with their
  chances, the players (leaders, the NBA's and soccer's player tables, the stars' share, the ages, who is hurt); and the
  front office's bigger questions per sport (the window, the attack, the defence, the quarterback or the stars or the
  goalkeeper, the depth, the record, the road ahead, discipline, special teams, the style), each with the fans' verdict,
  the needs named in the calls' own words and the moves. A handful of games never earns a Rethink.
- **The pages**: `#/fans/<league>` (`SportFanLeague.tsx`: every club in its colours with record, grade and chances, the
  races, the leaders, the league's calls, board and knowledge base), `#/fans/<league>/<club>` (`SportFanZone.tsx`: the
  hero, the verdict, the outlook with the place-by-place chart for soccer, every measure, the games, the players, the
  front office, the fans and the news) and its pulse (`FanPulse.tsx`, now every league's, `#/fans/nfl/pulse` a league's
  own). The fans' pieces (`FanVoice.tsx`, `FanBoard.tsx`) take the league, its sport and its clubs from
  `FanVoiceProvider` (`useFanDir`, `fan_clubs`); `ClubMark` draws any league's mark. `#/fans` leads with the four
  leagues; the public frame's picker lists every club by league. The NHL's links are unchanged (`/fans/EDM`).
- **Sharing and open data**: the Worker unfurls `/fans/<league>`, `/fans/<league>/<CLUB>` and their pulses with the club's
  own colours and ESPN mark (`/og/fans/<league>/<CLUB>.png`), and serves `/api/fans/<league>` and
  `/api/fans/<league>/<CLUB>` (`/api/fans/nhl/EDM` too). superpoolsai.com's fan zones section and `landing/fans.html` show
  the four leagues.
- **Not yet**: contracts and the cap (not in the free feeds), and the NHL's league page in the same shape as the others (the NHL's
  board stays on `#/fans`). The other leagues' history came later that day (§9.22).

### 9.22 Fan zones as pages, deeper outlooks, history for every league, and sharing that looks the part, 25 October 2026

Patrick: "Review the fan zones structure and improve it where possible to make amazing deep analysis, outlook and history
pages. Also improve the look dramatically of sharing individual fan pages in messages and social media as well as try to
enhance social media and sharing in messaging apps features for fan zones as well as all of super pools and individual
pools. I want people to be able to share in the most epic and amazing fashions the content and information they love in
super pools."
- **A zone is pages** (`FanZone.tsx`, `SportFanZone.tsx`, `ZoneTabs.tsx`): the overview (`#/fans/EDM`: the hero, the verdict
  in brief with the first three calls, the chances in four tiles with the likeliest first-round opponent and the playoff
  line, the fans, the news, the way deeper), the analysis (`/analysis`: the verdict in full, every measure, the splits,
  the style, the players, the crease, the front office, the knowledge base), the outlook (`/outlook`), the history
  (`/history`) and the pulse. The same for every other league's clubs (`#/fans/nfl/KC/outlook`). Each page has its own
  link, title and picture; a share icon on the big section heads shares that page; `zonePath` takes the page.
- **Deeper outlooks** (`fanDeep.outlook`, `fanSport.outlook`): the NHL's simulation now plays the spring too (each series
  by the log5 rule from the two clubs' true strengths, four wins first, the NHL's bracket: the better division winner
  against the second wild card, second against third in each division) and reports where the club lands (first, second or
  third in the division, either wild card, out), its most likely first-round opponents as a share of every season, the
  chance of winning each round through the Cup, and every club's Cup chance (the conference race shows it). The other
  sports' simulation reports each conference seed's chance (the NFL's seven, the NBA's ten with the play-in's four), the
  first-round opponents (a bye for the NFL's top seed) and the lines (the wins of the last club in, in the middle season;
  for soccer the points fourth and seventeenth take). Tested in `fan-zone.test.mjs` and `fan-sport.test.mjs`.
- **History for the NFL, the NBA and the Premier League** (nhl-hub `fan-sport-history`, `src/lib/fanSportHistory.ts`,
  `SportHistory.tsx`, `src/data/leagueTitles.ts`): ESPN keeps each season's final table from 2002 (the NFL) and 2003 (the
  NBA, the Premier League) and each postseason's records, so every club's seasons since then are read from them (the
  record, the points, the division or place, the seed, the round reached: the NFL's champion is the one club without a
  loss and the Super Bowl itself names both finalists, the NBA's the one with sixteen wins, soccer's the top of the
  table); a season that is over is kept in `hub_cache` for good once read, the whole history put together every twelve
  hours. The titles before the data (the Super Bowls and the NFL and AFL championships, the NBA's champions from 1947, the
  English champions from 1889) and each club's founding year are settled history in `leagueTitles.ts`; the AFL's titles
  from 1966 are the road to the Super Bowl, not a title of their own. The page: the trophy shelf, the totals since the
  tables began, every season as a bar coloured by how the spring went, the eras by decade, the last springs, the facts a
  fan quotes and the league's champions in order with who has the most. Tested on made-up seasons in `fan-sport.test.mjs`.
- **One share sheet** (`src/lib/share.ts`, `src/components/ShareSheet.tsx`): a share is a job (title, text, link and, where
  there is one, a picture) and the sheet offers every way to send it: the phone's own sheet with the picture in it where
  the phone takes files, the picture saved, the link copied, X, Threads, WhatsApp, Telegram, Messages, Facebook, Reddit,
  Bluesky, email, and a QR code (`qrcode-generator`) for the person across the table. The fan zones' `ShareButton`
  (`FanShare.tsx`) and the pools' (`ShareButton.tsx`, every "share my picks": `shareCard` now returns the job and the sheet
  shows the picture before it goes) and the pool's invite card all use it; a plain link on a phone still goes straight to
  the phone's own sheet.
- **Share cards for the fan zones** (`src/lib/fanCards.ts`, `zoneShare.ts`): story-shaped pictures (1080 x 1350) drawn on
  the phone in the club's colours with its logo (the NHL's through the Worker's `/api/img`, which adds the header a canvas
  needs; ESPN's allow it): the verdict (the grade, the read, the strengths and weaknesses with their ranks, the luck),
  the outlook (the headline chance as a ring, the projected finish, the chances and what it takes), the history (the
  titles with their years, the all-time numbers, the facts), the fan's own calls with how many fans agree, the pulse
  (the busiest calls as bars) and a post. The hero's Share offers them as a strip with a preview; each points at the page
  it came from.
- **Link previews that carry the numbers** (`worker/fans.ts`, `worker/preview.ts`): every fan page unfurls with a picture
  drawn from the page's own numbers through the site's own libraries at the edge (the hub's data via `hubData`): the zone
  (the grade, the record, the playoff and title chances, the fans), the outlook (the headline chance, the projected
  finish, the division, the title, the first-round opponent), the analysis (the grade, the top two strengths and
  weaknesses with their ranks), the history (the titles, the all-time record, the springs, the finals), the pulse (the
  fans' loudest calls as bars), a league's page (the title favourites), a post (its score and author); the words say the
  same. A pool's invite picture now carries its first question as a quote and the pool's numbers as tiles.
- **Not yet**: a share card for a pool's table or a question from the Worker (a pool is private, so its pictures stay the
  ones the phone draws), contracts and the cap, and the NHL's league page in the same shape as the others.

### 9.23 Trades and injuries move the outlook the day they happen, 25 October 2026

Patrick: "What happens when a trade or injury happens to update the outlook and statistics, particularly the recent
Hellebuyck trade to New Jersey? Please ensure that this updates with those changes accordingly."

What happened before: the roster (`/roster/<club>/current`, fifteen minutes in `hub_cache`) showed Hellebuyck in New Jersey
and Daws in Winnipeg within the hour, but the crease and the goalie analysis read the club's season stats (who has played
for the club), so a goalie who hadn't played for his new club yet wasn't in its crease and the one who left still was;
and the outlook was the record alone, so a trade or an injury changed nothing until the games with the new man were in
the record.

- **`fan-moves`** (nhl-hub, thirty minutes in `hub_cache`, carried in every club's `fan` answer as `moves`): all 32
  rosters and all 32 clubs' season stats, every skater's and goalie's season across his clubs (the stats API's
  `teamAbbrevs`), every goalie's last three seasons together, last season's clubs (where a man who hasn't played yet came
  from) and the injury list nhl-sync keeps on `players` (status, list, part, expected return). Per club: the goalies on
  the roster (his games for the club, his season, his three seasons, his injury), the skaters who arrived from another
  club this season, the men who played for the club and are off its roster (and where they are now), and the injured.
  The front office (`fan-office`) now keeps the seasons of a goalie on the roster who hasn't played for the club, so his
  five seasons draw on his card.
- **`priceMoves`** (`src/lib/fanDeep.ts`): the roster as it stands against the one that played the games, in goals a
  game. The crease: each goalie is his save percentage over this season and the last three pulled toward the league's by
  2,000 shots; the crease that played is weighted by starts for the club, the crease to come gives 65% to the better
  goalie and 35% to the next (a point of save percentage outranks ten starts a season), less the share of the games left
  an injury costs him (his return date, else the list's usual length: 15 games on long-term or non-roster injured
  reserve, 8 on IR, 4 out, 2 day-to-day); the swing times the shots against a game is the goals. The skaters: a point a
  game is about 0.185 goals (a goal is about 2.7 points, the next man up replaces half), so an arrival adds his rate for
  the share of the season still new to the record, a departure takes his rate for the club away, and an injured man
  takes his rate times the share of the games he misses. `outlook` prices every club the same way and lifts or lowers
  its true strength by goals ÷ 6 (a win is six goals and two points), and returns the club's own price as `moved`.
  Tested in `fan-zone.test.mjs` (a star goalie arriving, the same goalie leaving, a star out for the season against a
  day-to-day knock, an arrival partly in the record, a rival's trade moving our odds).
- **The site**: the Moves card (`FanMoves.tsx`) on the overview (the four biggest, with the way to all of them) and the
  analysis page (every move: who, from or to where, what he has done, the goals a game it is worth, and the chances
  before and after); the outlook's head says the moves are priced in and what the chance would be without them; the
  crease shows a goalie who just arrived on his own card (where from, his three seasons and each of his last five against
  the league, the model's read of him and his share of the starts), marks a goalie who left with where he went, and the
  plan in goal follows the priced crease once the roster changed.
- **Not yet**: a skater's defensive value (only his points are priced), per-club games for a man traded twice in a
  season, and the other leagues (the NFL, NBA and Premier League zones read ESPN's roster and injuries but don't price
  them).

### 9.24 The pre-launch review, 28 October 2026

Patrick: "Do a thorough review of what should still be done before going live and do as much as possible of it without
stopping until done and then tell me all the items that I need to do." The record is `docs/LAUNCH-READINESS-2026-10-28.md`.

- **Checked**: the live project (advisors, logs, jobs, the migration ledger, Auth settings, backups, email DNS, costs,
  connections), an independent security read of every door a stranger reaches, a signed-out browser sweep of the public
  pages at 360 and 390 px, and the plan's open items.
- **Fixed**: the terms of use (`#/terms`) and a privacy note brought up to the code; a new password signs the account out
  everywhere else; name-only joins count IPv6 by its /64 and refuse a join with no address; migration 339 (only
  established accounts' reports take a fan post down, a chat photo opens only from its own league); the Worker's
  pictures cached by path, the fan pages' simulations kept five minutes, the image proxy without redirects and with a
  size cap and a sandbox, the live rooms' waiting sockets capped and over-long tokens refused; nhl-hub's memory cache keyed
  on what each task reads and one rebuild per key; the game-day run survives an ESPN reset; robots.txt and a fan-zone
  sitemap on the app's address; the iPhone push hint names the product.
- **Patrick's** (the readiness doc, section 3): the Auth site address, redirect list and reset email; the terms' age,
  legal name and law; the hello@ inbox; whether a new email is confirmed by a code; archiving the shadow league and the
  test pools; compute, point-in-time recovery, a bot check, uptime alerts and DMARC before a marketing push.
- **Then, on Patrick's "Apply migrations and continue"**: migration 340 archives the shadow league (the gate it served was
  met 11 October) and the QA and TEST pools, keeping their data, teaches `shadow_sync` to leave an archived shadow alone,
  and brings the Costs page's fixed bills up to date (Vercel ended 4 October, Cloudflare Workers Paid from 11 October);
  migration 341 unschedules the shadow's every-minute job. A pool's daily cap per account was already there (`_pool_open`:
  five a day, 25 in all).


### 9.25 The market review and the first minute, 3 November 2026

Patrick: "Do a thorough review of Super Pools versus the market and design and build the most compelling and beautiful
offering that is ready to go live." Two slices so far.

- **The landing page** (PR #346): three doors on the home (a pool with friends, a fantasy league, the fan zones) in place
  of the pillars, a shorter lead, the fan band, and what shipped and what's next moved to `landing/whats-new.html`; the
  rows of cards snap sideways on a phone.
- **The first minute** (this slice): a stranger's path from the landing's door to their first pick or question, read
  end to end in the code and in the browser at 390 px, every finding checked by a second reader before it was fixed.
  A pool's name on its home, in its invite text and in the share card comes from `poolTitle` in `src/lib/brand.ts`
  (the brand's tagline unless it is the seeded 'A Super Pools pool', then the pool's name). A pool with no questions and
  no games yet opens on "Ask your first question" for the host (`AskFirstCard`, `AskSheet` with `show={false}`: the
  examples and labels are neutral unless the pool follows a show, and the closing time is preselected); a games-only
  pool's hero shows the next lock and the picks made, with "Make your first pick" for a member who hasn't. `#/new`
  keeps the form while a `?type=` link changes under it, lets an address that already has an account sign in and start
  the pool in the same tap (the join function's 409 opens the password field), and lets a signed-in account with no
  seat start fresh. The join page opens the pool when the account is already in it, says why when a name-only seat is
  full for the day, and the Worker's preview says whether a link expired, was cancelled or was used. The sign-in page
  says what to do with a league's address when you're new, and a signed-in account with no seat gets Start a pool, the
  fan zones and Sign out instead of a dead end. The Commish page opens on the setup guide, then the invites while seats
  are open ("Make a link for every open seat"), then the health panel once the league is live; Fines & fees only in a
  money league. Still open: a stranger can't start a fantasy league from the landing's door without an account (the
  `fantasy_start` function needs a member), which needs the join function to take a `fantasy` body.
  The rest of the review, after PR #347: the boot splash and the invite page wear the product's mark until the address
  or the preview says SaK; a start form's failed list offers Try again; the Home Screen sheet and the cookie line keep
  off a newcomer's first screen (the sheet waits out the visit right after a create or a join, `freshArrival` in
  `src/lib/inviteShare.ts`; the line sits above the dock); Keep your place says when it worked, and a name-only host
  is told the pool would live on their phone and gets the card first; the alerts card follows a member's first call on
  the pool home; a games-only pool's invite cards speak picks, not coins; the fans' index and board stand without the
  database's answer; the product's primary buttons carry no glyph. The streak test's four finished games sit on four
  Eastern afternoons rather than now() minus whole days, which put two on one date in the hour after a clock change.
  Slice 3: the landing's fantasy door opens for a stranger. `fantasy_start` needed a member, so the door could only say
  sign in first. Migration 347 moves the league's opening into `_fantasy_open` (the same league either way: SaK's rules,
  the choices made at the start, seat 1 the starter's), keeps `fantasy_start` for a member, and adds `_fantasy_start_new`
  for the join function's `fantasy` body (the account and the league in one go, past the same door limits as a pool's,
  counted together in `private.pool_signups`). The start form takes the commissioner's name, email and password under
  the league's choices; an email that already has an account signs in right there and the league starts on it; a
  signed-in account with no seat is offered a fresh start. Before the migration is live the join function answers
  `notYet` and the form points at Ask us.

### 9.26 The market review, the new marketing site and the app's first run, 4 November 2026

Patrick asked where Super Pools stands against the market and for a marketing site that says so. The record is
`docs/MARKET-REVIEW-2026-11.md` (the positioning and offering brief from twelve research reports, with every refutation
it took and six addenda); what the pages claim against what is true today is `docs/CLAIMS-AUDIT-2026-11-04.md`.

- **The review**: one position (the home for every pool a group plays, fantasy leagues and prediction pools, with the chat,
  a named voice and Supercoins, never money), the market map by kind of host, the needs, ten differentiators true today,
  the gaps ranked by lost sign-ups, the planned offering per pool in Canadian dollars, the messaging and the site. Competitors
  are named there and never on a public page, except Yahoo, ESPN and Fantrax as import sources.
- **The site** (`landing/`, its README the map): a new home in ten sections, doors by need, one gold thing per screen and the
  founding league's real proof, dated; `fantasy-hockey.html` for the commissioner and `pricing.html` (every price planned);
  the four sport pages, soccer new, written by `scripts/landing/gen_sports.py`, each with its sport's open-now board
  (`#now data-sport`, filtered in `site.js`, which retired the CSS-only filter); `together.html`, `traitors.html`,
  `love-is-blind.html`, `example-pool.html` and `fans.html` on the show and fan styles; `changelog.html` written from
  `src/data/changelog.ts`. Seasonal copy follows the calendar (`data-from`, `data-until`, `LIB_STAGES`, now with the
  reunion on 8 November and the pack's last close on 11 November apart). The voice's posts shown are real, names changed.
- **The app's first run**: the consent sheet one line a question; the start page lists each event's kinds and says
  "Live now" only while a round is under way; a fan account is told plainly how to start a pool; the fan zones' links carry
  `?src=fans` into the app (`worker/fans.ts`); `#/privacy` says what the waitlist and reserve emails are.
- **Left** (the claims audit): a fan account cannot start a pool
  (`pool_start`); the forms need CASL consent columns and a mailing address; the founding rate needs Patrick's yes; a public
  `proof_counts()` would retire the dated proof copy; real names on the voice's posts need the GMs' yes; no French yet;
  `/traitors` redirects to `/together` after 20 November.
- **Merged with §9.25** (the parallel slices, PRs #346 to #349): where both changed the same app screen, #349's
  version stands (a stranger starts a fantasy league from `#/new?type=fantasy`); the landing pages send the fantasy doors
  there, with `#/start` kept as "ask us to set it up"; `whats-new.html` (drawn on the old stylesheet) is kept in the repo, unserved, and `/whats-new` goes to `/changelog`.

### 9.27 The open items settled, 4 November 2026

Patrick, after PR #352: "Resolve the outstanding items for me as you would recommend." The record of each decision is
`docs/MARKET-REVIEW-2026-11.md`, "Decided"; the claims audit's items 2, 4, 5, 6, 8 and 10 are closed there.

- **Migration 348**: the Love Is Blind reunion question closes when the reunion airs (9 November 02:00Z), in the pack and
  its three open copies, as its rule says; it had two days past the answer.
- **Migration 349**: `pool_start` takes any signed-in account, not only a seated one (a fan from the fan zones, a host
  whose pools went), a name-only account under a hundred pools a day across all of them, the host named by the fan
  zones name; `#/new` starts a sports or questions pool on such an account and tells a name-only host to keep the seat,
  and the fan zones' header offers Start a pool signed in or not. A fantasy league still starts from a seated account.
- **Migration 350**: `proof_counts()`, the founding league's record for the marketing site (scored calls, average miss,
  share within two points, game nights with a column), anon-executable, league 1's aggregates only.
- **Law 25** on `#/privacy` (processors, the person in charge, keeping, rights, breach notice, complaints) and "held in the
  United States" wherever an account is made; the Terms say 14 in Quebec.
- **Pricing** stands as planned; the Traitors page hands over to the show pools from 20 November in `site.js`.

### 9.28 The bot check, wired and off, 4 November 2026

Patrick: "work on any outstanding items with all the tools you have available to you." The items only Patrick can do
(Stripe, the legal entity and province, a postal address, the dashboard settings) are written up with exact steps in a
Claude Doc for him; launch readiness item 8 is built here.

- **Turnstile** (`src/lib/turnstile.ts`): with `VITE_TURNSTILE_SITE_KEY` in the build, each press that makes an account
  or a fan's voice (`#/new`'s pool start, the fantasy start, an invite's email join and name-only join, the fan zones'
  join) loads Cloudflare's script once, renders an out-of-sight widget (`interaction-only`: a box at the foot of the
  screen only when Cloudflare wants a click) and sends its one-use token as `turnstile`. Without the key nothing loads
  and the body is as before.
- **The join function** checks the token against Cloudflare's siteverify only when `TURNSTILE_SECRET` is set; a guest
  keeping their seat (`claim`, already signed in) is not asked. Cloudflare unreachable leaves the door open (the daily
  limits per address still hold). Order: site key first, secret second.
- The privacy page names the check under Cloudflare's part. The landing's waitlist (a direct insert) is not covered.

### 9.29 Passwords of 8, 4 November 2026

On Patrick's yes to the sign-in settings: the Site URL (`https://app.superpoolsai.com`), the redirect list and the reset
email ("Your Super Pools password code") were already right on live. The minimum password goes from 6 to 8: every form that
sets a new one (start a pool, start a league, join, keep your seat, the fan zones' keep, reset, Profile, the
Commish page's reset and spectator pass) and the join function ask for 8, and Auth's own minimum follows once this is
deployed. Signing in with an older, shorter password still works.

### 9.30 The fan zone at once, and the trend, 7 November 2026

Patrick: the fan zone shows its information right away instead of waiting on an update, updates in the background only
once a person picks a club, and shows how the club is trending over the last two weeks and the last month.

- At once: every answer a zone reads (`fan`, `fan-history`, `fan-office` for the NHL; `fan-sport`, `fan-sport-league`,
  `fan-sport-history` elsewhere) is kept on the phone, in memory for the visit and in IndexedDB between visits, the
  dozen most recent (`src/lib/hubKeep.ts`, `useKeptHub`). Opening a club draws its kept copy first and asks for a fresh
  one behind it; nothing is fetched for a club nobody opened. The hero says "Updating" while it is on its way.
- Behind it: nhl-hub's `cached` answers a copy past its window at once (up to three days old) and rebuilds it after the
  answer has gone (`EdgeRuntime.waitUntil`), marked `refreshing` with a five-second ttl so the edge doesn't hold it; the
  page asks the function directly again 15 and 45 seconds later. Before, the first person after the window waited for
  the whole rebuild (dozens of NHL calls).
- The season simulation (3,000 runs) now runs a moment after the page draws, once per copy, and a fresh copy of the
  same club keeps the last odds on screen until its own are worked out, in the NHL's zone and the others'.
- The trend (`src/lib/fanTrend.ts`, `FanTrend.tsx`): the last two weeks and the last month, each a record, a share of
  the points (wins outside hockey and soccer) against the season's and against the same stretch before, goals for and
  against a game, the NHL's 82-game pace, and the month's games one chip each. In the NFL, NBA and Premier League every
  club's games are on hand, so each window is ranked across the league. On the overview under the verdict and on the
  outlook page. Between seasons the windows are the season's last two weeks and month.

No migration. nhl-hub deploys on merge.

### 9.31 Hot and cold, and the days ahead on the Lineup tab, 7 November 2026

Patrick asked for two things on the lineup screen. Both are site only: no migration, no edge function.

- **Hot and cold over the last two weeks.** `formOf` in `src/lib/lineupKit.ts` (`useForm()` reads it from the store)
  sets a player's points a game over the last 14 days (`player_windows`' '14', else `player_season.fpts14`) against what he
  was expected to score: his own season before those two weeks once he has eight games of it, until then his projection
  per game. Three games in the window at least; a fifth over is hot, a fifth under cold. The Lineup tab shows it twice,
  for any team: a chip on each player's row (`FormChip`) and the Hot and cold card (`src/components/lineup/FormCard.tsx`:
  over and under, with the rate, the yardstick, a bar and a line on a hot bench player or a cold starter). The Insights
  tab's Form card reads the same `formOf`.
- **Setting a day ahead from the Lineup tab.** The Tonight card has a strip of the next two weeks (each day's expected
  points, a dot on a day with a lineup of its own). Tapping a day sets that day's lineup right there with the same two
  taps, What if, Best lineup (`OptimizeSheet` for that day) and the undo; it saves through `set_lineup_plans` (the
  SaveProvider already wrote a later day as a plan) and becomes the live lineup that morning, as Daily lineups' plans
  always have. Nothing locks on a day ahead; IR moves stay on today (they are real roster moves); Sit or start stays
  tonight's. `PlayerRow` takes the `game` to show, so a day ahead shows that day's opponent.

### 9.32 Trades in the chat, for the trash talk, 7 November 2026

Patrick: "show all trades made in the chat by notification and make it such that you can comment on trades and the
trade and comments show up in the chat, basically to increase the trash talk." The league already posted a line when a
trade was agreed and when it went through, but it was a grey pill nobody could answer, and only the teams in the deal
got a bell.

- The chat draws a trade's line (anything with `meta.trade`) as a card (`src/components/TradeChatCard.tsx`): what each
  team gets, the proposer's note, the latest two comments, quick reactions (🐑 fleeced first) and a Comment button. A
  comment is an ordinary chat reply to the line (`reply_to`), so it lands in the feed with the trade quoted above it, and
  under the Transactions filter too (`tradeOf`, `chatMatch` in `src/lib/chatFilter.ts`). No new table: the existing
  `messages.reply_to` and `reactions` policies already allow it.
- Migration 351 (`trade_talk`), a `before insert` trigger on `messages` (`_trade_line`), leaves the trade functions alone:
  the "agreed" line gets its `meta.trade` (the trade respond_trade just set to accepted in the same transaction), and
  the "TRADE!" line gets a league poll, "Who won the trade?" (each team in the deal, or too close to call, open seven
  days, `polls.team_id` empty, no "started a poll" line) and rings every other team in the league with a bell that opens
  the chat at the trade (`/chat?m=<line>`). The flow test checks all four.
- The Trades page links each agreed or done trade to its talk, with the comment count.
- Until 351 is live the site works as before: the done line already carries `meta.trade`, so the card and comments work
  on it; the poll, the league-wide bell and the card on the "agreed" line arrive with the migration.

### 9.33 Rink Duel: thumb air hockey in every hockey league and pool, 7 November 2026

Patrick: "build within the sak league pool and all hockey pools a game that is basically a version of air hockey such that
you can play with your thumb against a computer or challenge members of the pool to a 1 on 1 competition." An original
game, `#/rink`, under Play in More and the sidebar of every fantasy league on the NHL and every pool with a game on the
NHL (`useRinkOn`). Nothing is stored on the server and no migration is needed.

- **The table** (`src/lib/rink/physics.ts`, no React, no drawing): a rink-shaped table with rounded boards and two
  nets, the puck under a light air drag, paddles that can't cross the red line, six substeps a frame so a full-power
  shot never tunnels. First to 7. The house rule that makes it ours: six straight exchanges and the puck catches fire,
  and that goal counts two.
- **Your thumb**: the paddle rides just above it, so you can see what you hit; the phone buzzes on a hit and a goal, the
  sound (clack, boards, horn, buzzer) is synthesised on the phone (`sound.ts`, mute remembered).
- **The computer** (`ai.ts`): one brain at four levels (Beer league, Junior, Pro, Legend) with slower feet, slower
  reads, a shakier aim and more whiffs the lower it goes; Pro and Legend bank shots. `supabase/tests/rink.test.mjs`
  (in `test:nhl`) checks the puck never leaves the ice, goals only go in at the mouth, the shot reader matches the
  table, and each level keeps out at least as many clean shots as the one below. This phone keeps its record per level
  and its hardest goal.
- **Challenges** (`net.ts`, realtime broadcast only, like "is typing"): the lobby `rink:<league>` carries a challenge to
  a member who has the app open; a card drops in wherever they are (`RinkInvites`, mounted in `main.tsx`). Or throw down
  in the chat: an open challenge (`👉 #/rink?join=`) the first member to tap plays. A match is its own topic with
  presence.
- **Online play**: each phone runs the whole table and sends its paddle fifteen times a second. The puck belongs to the
  phone whose half it's in: that phone moves it, hits it and calls goals, and hands it over at the red line. Your paddle
  only ever meets the puck in your own half, so every hit you make is felt at once, never a round trip late. A phone
  that goes quiet for seven seconds ends the game.
- Checked in the browser against a stand-in realtime (two tabs, 70 ms each way), full games against the computer with a
  scripted thumb, at 360 and 390 px.
- Next, if Patrick wants it: a league ladder (each member's record against the others) needs a small table and a
  migration; the season's champion of the rink in the morning column.

### 9.34 Rink Duel's standings, 7 November 2026

Patrick, after trying it: "show comprehensive statistics for all players who play the game including cumulative goals and
own goals and goals against and trends. Show ranking of players/GM based on statistics."

- **Migration 352** (`rink_games`): one row a finished game per league, a duel (two members) or a game against the
  computer (its level): goals each way, own goals each way, hardest goal each way, the longest rally, the length.
  Live on 7 November 2026 on Patrick's go (applied and verified before this site change merged).
  `rink_record` takes it from the phone that played: the challenger's in a duel (so it's told once), the player's
  against the computer; a repeat of a match id is kept once, an unfinished game is refused. A rematch is its own match
  (`<match>-<n>`).
- **Own goals**: the table now says when the defender touched the puck last into their own net (`own` on the goal
  event), shown as "Own goal!" and counted for the side it went against.
- **The Standings tab** on `#/rink` (`?t=stats`; `src/lib/rink/stats.ts` and `RinkStats.tsx`, all worked out on the
  phone from the kept games): your rank and rating, the league's records (hardest goal, longest rally, biggest win, the
  own goal king), and every member ranked by a chess-style rating (start 1000, K 32, a bigger win moves it a little more,
  a game against the computer at half weight against its level's fixed rating). Each row: record, goals for and against
  with the difference, own goals, last five and the trend. Tap a member: the rating's path, every total and per-game
  rate, shutouts, comebacks, the longest win streak, time on the ice, the last two weeks against everything before,
  their record against each level and head to head against each member, and the recent games with what each did to
  the rating.
- `rink.test.mjs` checks the totals, own goals, ranking, form and trend; the flow test checks the table and its function.

### 9.35 Trade offers in the chat too, 8 November 2026

Patrick: "Please make it such that trade offers are also on chat and have the ability to comment on." Migration 353
(`trade_offers`) posts a line for every offer and counter-offer the moment it's made ("📨 Trade offer: A offer X to B
for Y", or "📨 Counter-offer: ..."; a multi-team deal names its teams), carrying `meta.trade` and `meta.offer`. It is a
deferred constraint trigger on `trades` (`_trade_offer_line`), so it runs at commit, once the offer's items are in, and
a line that can't be written never costs the GM their offer. Offers were already readable by every member of the league.

The site draws the offer as the same card as 9.32's (`TradeChatCard`): a Trade offer or Counter-offer header, where
the offer stands now (on the table, turned down, withdrawn, countered, agreed, done; the trade is read again after a
minute), comments and reactions, and "This offer is to you, Answer it" to the Trades page for the team it waits on.
Every trade line counts under the chat's Transactions filter, and the Trades page links every trade to its talk.

Also fixed: the streak section of the flow test failed every evening from 7 pm Eastern (00:00 to 05:00 UTC), because
it counted its finished games back from the UTC date, which is already tomorrow then; it counts from the Eastern date now.

### 9.36 Rod Hockey: table hockey in every hockey league and pool, 8 November 2026

Patrick: "I would now like to build a rod hockey simulator game so that I can play rod hockey against the computer or
against other GMs in the same way as air hockey with standings and statistics. I want it to be amazingly fun and a great
design that people want to keep playing." `#/rod`, under Play beside Rink Duel, wherever Rink Duel shows.

- **The table** (`src/lib/rod/physics.ts`): six players a side on slots cut in the ice (the goalie across his crease, two
  defencemen across the ice, three forwards up and down), each turning on his rod. A stick is a blade that sweeps round
  its player and carries its speed into the puck; a shot spins it through and sends the puck where it was aimed, waiting
  a fifth of a second for a puck on its way (the one-timer). A player told to carry it cradles the puck on his blade for
  up to 1.6 s. The boards are banked a touch along the sides and in the corners so a puck rolls back into play; one
  nobody plays for a few seconds is dropped again at centre. An own goal is only one the defending side played last with
  nobody on the other side touching it since; a shot that goes in off a defender is the shooter's.
- **Your thumb** (`src/components/rod/RodGame.tsx`): you run the player nearest the puck (his slot glows): drag to slide
  him, hold to cradle, flick toward the net to shoot (a near miss is helped inside the posts), tap for a snap shot at the
  open side. The players you aren't running drift with the puck along their slots and your goalie follows it a beat
  late, by the same rule on both sides.
- **The computer** (`src/lib/rod/ai.ts`): Beer league, Junior, Pro and Legend, the same brain with slower hands, a later
  read, a shakier aim, softer shots, a slower goalie and lazier support. Simulated against itself, each level beats the
  one below it (`rod.test.mjs`); a test bot playing in the browser beat Beer league 5–1 and was trailing Pro and Legend 1–4 when it stopped.
- **Live** (`src/lib/rod/net.ts`): a challenge goes over Rink Duel's lobby naming its game, so the same card pops up
  (`RinkInvites`, "Rod Hockey"). Twelve players can't be split between two phones the way two paddles can, so the
  challenger's phone runs the table and sends it twenty times a second; the other phone draws it a moment behind and
  sends its thumb and its shots, which get a little longer and a little more reach to allow for the trip. Tested between
  two browser tabs with 60 ms each way; never yet between two real phones.
- **Kept and ranked**: migration 354 (`rod_games`, `rod_record`) keeps each finished game with shots on goal for each side
  (a shot on goal is one the goalie stops or that goes in, not one blocked on the way). The Standings tab is Rink Duel's
  (`RinkStats game="rod"`, the same rating), with shooting and save percentages, the Sniper and the Brick wall records.
- Also fixed in Rink Duel: the table's picture was drawn up to 20 pixels up and left of where the puck really is on a phone
  with a dense screen (its margin was scaled twice).

### 9.37 Launch answers: the email code, the operator, the uptime check, 9 November 2026

Patrick answered the launch list (docs/LAUNCH-READINESS-2026-10-28.md §3): hello@ reaches him, the terms are read, yes
to confirming a new email with a code, the operator is Planetterrian Ventures and himself in British Columbia, do the
uptime alerts and the passcode. Built here:

- **The email code** (the join function, `EMAIL_CODES` secret `on`): the three doors that take an email (a pool, a league,
  an invite) go in two steps. The first makes the account unconfirmed with the password typed and has Auth send a
  6-digit code (`signInWithOtp` for the existing, unconfirmed user, so the sign-up switch stays off; the Confirm signup
  and Magic Link templates must show `{{ .Token }}`), answering `{verify: true}`. The site's `EmailCode` card
  (`src/components/EmailCode.tsx`) takes the code (`verifyOtp`, type `email`), which signs the phone in, and calls the
  same door again with that session; the function reads the account from the token (`caller`), checks the address
  matches and is confirmed, and opens the pool, the league or the seat for it (`account()` is the shared step; the
  bot check runs on the first step only). Off, every door works in one call as before. Migration 355
  (`_signup_pending`, service role) lets the same address try again before its code is used: the password and name are
  taken afresh and a new code goes out; without the migration that address reads as taken until the stale account is
  removed. Not yet: a sweep of unconfirmed accounts that never came back (harmless rows; a later housekeeping delete).
- **Who runs it**: the terms' new section and the privacy note's person in charge name Planetterrian Ventures and
  Patrick Novak, British Columbia, under its law and Canada's. *10 November 2026:* the postal address, 963 8th Ave W, Vancouver, BC V5Z 1E4, is on
  both pages, on every landing footer (the sport pages' and the changelog's generators too) and under the waitlist form
  with the sender named and a way out, CASL's lines. Next, when a form collects an email for marketing (the founding-rate
  reserve): the consent box and the `waitlist` consent columns from docs/MARKET-REVIEW-2026-11.md addendum 2. Migration
  355 went live the same morning on Patrick's "Apply 355".
- **Uptime** (`.github/workflows/uptime.yml`): every ten minutes GitHub's runners read the app, the marketing site and
  `/api/hub?task=standings`; two failures in a row open an issue labelled `outage` assigned to Patrick (GitHub bells his
  phone), later failures comment on it, and the first all-clear closes it. A look at its runs on 24 November 2026 found
  GitHub ran it only three or four times a day, so it is a slow second opinion; the alarm is UptimeRobot every five
  minutes (readiness doc item 9, Patrick's account). The same review found one scores run refused as "needs the platform
  key" on 23 November when the key check's database call blipped: nhl-sync, soccer-sync, mlb-sync and push now check the
  key through `_shared/adminKey.ts`, which tries once more and answers 503 (not 403) when the database can't answer.
- **Mission Control's passcode**: generated (28 random characters) and handed over with the SQL that stores its hash; the
  connector holds the `truncate`, so Patrick pastes it.
- Patrick's remaining steps are in the readiness doc: the street address, DMARC to `p=quarantine`, the two Auth templates
  and the `EMAIL_CODES` switch, the Auth email rate limit raised before marketing, Turnstile's keys, Stripe, compute.

### 9.38 The scoreboard holds last night, and a live game is one page, 13 November 2026

Patrick asked for two things on game nights:

- **Last night stays up until two hours before tonight's first game.** The league day turns over once the night's last
  game is final (6 am backstop), so on a game day morning the Live tab showed tonight's empty slate for twelve hours.
  The scoreboard now works out its own home day (`hold` in `src/pages/Scoreboard.tsx`): last night (league day minus
  one) while it had games and the clock is short of tonight's earliest puck drop (postponed and cancelled games left
  out) less two hours, `HOLD_MS`; on a day with no games, last night's finals stay up all day; once the season's first
  night is the league day there is nothing earlier to hold. A card says until when and takes the GM to tonight's slate
  in one tap (`?day=<league day>`); the arrows and `?day=` still open any night. The flip happens on its own: the page's
  clock ticks every 30 seconds. Only the scoreboard holds: lineups, tonight's points and everything else still follow
  `leagueDay`. No database change.
- **The game and its box score are one page.** The game sheet's tabs go from four to three: `Live` (while the game is
  on; `Game & box` before and after), Thread, Lines & bets. The page reads top to bottom: the league's players in the
  game with their points, the goals, the box score with fantasy points (the name column stays put while the stats slide
  sideways on a phone; without the NHL's feed the league's own box score), the three stars, the penalties. Where to
  watch leads before the puck drops and moves to the foot once the game is on; the radio, recap and condensed game
  chips stay near the top. Every live game opens on it, from the scoreboard too (it used to open a live game on its
  thread); a finished game with talk still opens on the thread. An old caller asking for the `box` tab lands on the
  same page.

### 9.39 Garry: the night told once it's over, and a better memory in the chat, 13 November 2026

Patrick asked for Garry to sum up the night only after every game is played, and to be more clever and more
interactive when someone talks to him.

- **The night's wrap** (`recap` in `supabase/functions/garry/index.ts`): the half-hourly moments run first asks whether a
  night has just ended (`nightToTell`, `nightOver`: every game on that date postponed, cancelled or final with its box
  score in, `final_synced` or a FINAL untouched for 20 minutes) and, if it has, posts the night's recap with the day's
  coin bonus within half an hour of the last final, written as tonight's wrap with tomorrow night's slate. The 9 am
  `daily` run keeps its learning and voice notes and posts the recap only as a backstop (a stuck game, a job down),
  told as the morning column; `meta.when` says which. Moments no longer calls a "monster night" or a "new leader"
  while games are on (on 7 and 8 November he did at 11:37 pm); trades and hat tricks still post live, without summing
  up the night. No cron change.
- **The chat** (`converse`): each reply now also gets the message being replied to when it's off screen, his own earlier
  back-and-forth with that GM over the last month (`exchanges`; the private line only on the private line), the league
  lately (`leagueWire`: the last finished night's scores, his wrap of it, three days of adds, drops and trades) and a
  card for every player named (`playerCards`: whose team, the season, the last five games, injury, news), with a
  steer to connect what's said to those facts, take a side and answer what was actually said. Memories that share a
  word with the message are pulled first (`recall`'s `about`), and the memory pass reads his own answers too, so a call
  he or a GM made ("Terry's lead is gone by Christmas") is kept with its date and can be brought back. The player-name
  list is kept ten minutes in a warm isolate (`nameList` in `answer.ts`).
- **Migration 359** (`_mention_notify`): a GM's reply to one of Garry's posts wakes him like saying his name. Not live
  until Patrick says "apply 359"; the function changes don't need it.
- *13 November 2026, the first night's review.* The wrap of 12 November posted at 1:37 am, after the last final, but got
  four things wrong: Patrick "from fourth to third" (third all night), "the 5.5-point gap to Jason held tight" (22.5 to
  5.5), Darin past Trystan "by the same margin" (5.0, not 5.5), and Terry "lost MacKinnon to injury" (day-to-day, and he
  played). A reply about Terry's trade offers put Logan Cooley in the Makar offer and called the offers stabs at
  Patrick's keepers (none went to Patrick). Now: the wrap gets `table_after_the_night` (each GM's place before and after
  and how the gap to the team ahead moved) and "nobody moved" when nobody did; `tableCheck` in `moves.ts` rewrites a post
  whose "from fourth to third", "held" gap or "same margin" the table doesn't bear out, and the climb check knows more
  verbs ("launched", "edged", "hopped"...); the news players carry their status, and a day-to-day player called out or
  lost is rewritten; the next slate lists every team's count (a two-game night says so). In the chat, the league feed's
  lines are marked as such and `leagueWire` carries the trade offers of the last three days as the site posted them,
  with whether each is still open.
- *14 November 2026, the second night.* The standings were right this time (Panagiotis past Craig into fifth, the only move,
  the 2.9-point lead turned 7.5 behind). Two things weren't: the wrap retold the Avalanche losing MacKinnon and Makar
  (the night before's story; the news window was a flat 30 hours, now it starts at the last column), and it had
  Scheifele, Lundell, Fiala and McMichael "all stayed out" on a two-game night their clubs didn't play in (a news player
  now says whether his club played). Correction to the first review: MacKinnon did leave the 12 November game hurt, so
  "lost MacKinnon to injury" was fair; the day-to-day check now flags only "out", "sidelined", "ruled out" and the like.
- *19 November 2026, the rebuild.* Patrick: "very incoherent and inaccurate making it not very entertaining". A week of
  posts read against the league's own numbers: five of six wraps had a number on the wrong GM or a gap told backwards
  (Todd's 5-point night "trimmed Jason's gap by 3.3", the 3.3 being Todd's gap to Patrick; Trystan "widened his cushion
  on Darin by 4.7" when it shrank by 0.2; Trystan "couldn't close the four-point gap to Craig", 39 back), and the 17
  November wrap left out Darin's 31.7, the best night in the league. The trade take on Hagel and Jarry for Keller and
  Seth Jones gave Patrick "the better goalie upgrade" (he sent the goalie away), called the players keepers and put
  made-up words in Terry's mouth. In the chat Craig was told IR players count against the roster and a day-to-day player
  can't go on IR, both false, and told again after he corrected it. And the same gags (Terry's "daddy", Jason's Oilers)
  ran in post after post. The fix is to stop asking the model to find the story in a blob of numbers:
  - The wrap's stories are worked out in code (`beats.ts`): the best night (always told), every pass with where each
    team was and is, each gap to the team ahead that moved, told as closed or grew with its own numbers, the best and
    the worst starter, the costliest bench call, a lopsided week, the news about the GMs' players, a short lineup on the
    next slate. Each is one sentence with its numbers and the GMs and players it's about, ranked by weight; the top six
    go to the model as `stories_ranked`, with every team's night and total beside them, and nothing else. `beatsCheck`
    holds the post to them: every number is one a story gives, a gap or pass number sits only in a clause with the GMs
    of that story, a gap that grew is never "trimmed" (or the other way round), and no rostered player is named who
    isn't in a story. The wrap is written with a little reasoning (`effort: 'low'`) and the fallback is the stories
    themselves, best night first.
  - The trade take gets what each side **gets** (this season's points, games, the full-season projection, injury, the
    pick's round and year) and a verdict on projections worked out in code; it is told to quote nobody.
  - Every post's quotes are checked (`quoteCheck` in `voice.ts`): words in quotation marks must be in what he was given,
    said by the GM the sentence puts them on. A memory whose bit turned up in his last eight posts rests until they
    scroll out (`rested`), and memories carrying a GM's swearing are left out of every post (`CRUDE`).
  - In the chat the asker's card has their whole roster slot by slot with each player's injury listing and whether he
    can go on IR (`roster_now`), and "How the site works" lists the roster and IR rules as the SQL enforces them
    (`siteRules`): he states no other rule, answers rules questions plainly before any joke, and when told he's wrong
    checks the facts and concedes if they say so.
  - The persona says how to write: one idea per sentence, a number always says what it is and whose it is, a line that
    needs a missing fact is dropped, and a gag never runs in two posts in a row.
  `supabase/tests/garry-beats.test.mjs` replays the 17 November night and that wrap's mistakes.
- 29 November 2026: accurate but flat. The week after the overhaul read like a ticker ("Jason posted the league's top
  night at 38.5... Craig also closed on Todd by 13.3"), because the stories carried no angle and the prompt put plain
  ahead of funny. The stories now carry the season behind the night (`seasonOf` in `beats.ts`, from every night in
  `team_daily`): a season best or worst, an empty lineup beating a negative night, the most Danglers in the league, the
  leader pulling away on a below-average night and how many straight nights they've been first, the first time a
  climber has been this high (all season, or in two weeks or more), the team last for five nights or more; at most
  three gaps a night, so the rest get told. The wrap is written as a show: a joke headline, the three or four stories
  with the most bite, a fact and a chirp for each, the room's own words from the last 36 hours thrown back (quoted
  exactly, `quoteCheck` now reads every fact line on its own), numbers as seasoning. The persona is a trash talker first,
  the nudge needles before it fixes, temperature 0.95. Every check stays.
  The first wrap under it (29 November) had the headline joke and every number right but one: "@Trystan logs night
  eleven in last place while the 1.8-point cushion above him just got a little thicker", where 1.8 was Darin's gap to
  Panagiotis (Trystan's was 41.2, and it shrank). The check read the clause after "while" as naming nobody and let it
  pass; a clause that names nobody now belongs to whoever its sentence is about, until a full stop or a semicolon.
- 11 December 2026: "still makes a lot of mistakes and not helpful, funny, interesting or useful". The worst of it was a
  reply, not a wrap: on 10 December Craig asked four times why his goalie swap wouldn't save and was told four times that 24
  players off IR meant dropping someone (24 is the limit; a saved plan had left a D spot empty), each answer padded with
  Todd's open bet credited to Terry. Answers are now sorted before they're written (`garry/talk.ts`): a help question
  (something on the site isn't doing what they want, or a rule) gets the asker's lineup worked out (`doctor`: off IR against
  the limit, every spot against its cap, the empty spots and a long bench and what they mean, saved plans that leave a
  spot empty, the auto-pilot) and what each of the site's own error messages means, no league news and no memories, low
  reasoning and a cool temperature; an advice question likewise without the doctor. A GM coming back with "but..." is
  taken as him having been wrong: his earlier answers in the conversation are shown, he may not say them again
  (`repeatCheck`), and if the facts don't show the cause he says so and names the commissioner rather than guess. The
  answer is held to what the lineup rules out (`forbidCheck`: no "drop someone" with room on the roster, no "the site will
  swap it" with the auto-pilot off, Patrick's rule of 10 December), a sentence that drags in another GM is cut
  (`stayOnTopic`), and an answer that still repeats or still blames the ruled-out cause is replaced with the honest one.
  The wraps: a role told about one GM alone must be theirs (the lead, last place, the night's best score; the 4 December
  wrap opened "Jason slept on the lead for 48 nights straight", Terry's lead), and a gag is used only when the story fits
  it. The 5 pm nudge's moves are written by code from the optimizer (`moveLine`: "Start X (game), bench Y (why): +n"), and
  he writes only the needle in front of each; on 10 December his own wording of Craig's moves didn't say who to start.
  `supabase/tests/garry-talk.test.mjs` replays Craig's conversation and the 4 December wrap.
  The first wrap after (10 December) had every number right and two misses: "Jason naps his way to 33" (the night's best
  score; the check now refuses a nap, a coast or a phoned-in night for the GM with the night's best score, unless the
  stories say it was below their usual) and a jab at Craig for asking why his lineup wouldn't save, when a site bug was
  stopping it (a help question to Garry no longer reaches the_room_lately, and he never mocks anyone for a site problem).
  The 11 December wrap had every number right but called Terry's 0.8 against a usual 15.9 "barely a third of his average":
  the story now gives the smallest fraction that holds (under a tenth, a fifth, a quarter or a third, `fractionUnder`), and
  the check refuses a fraction no story has, or "barely", "about" or "nearly" in front of one the story says is "under".
  The first nudge on the new code (12 December) read "@Craig, Craig, plugging Seider in for Walker is like giving a life
  preserver to a fish": the needle now drops a leading name, and is left out if it names a player from the moves
  (`needleFor`, talk.ts).

### 9.40 Side bets show their math, 13 November 2026

Patrick asked to see and review every calculation behind a live bet, to verify it, and to follow it through to settling.
Every tracked side bet and pool (and a final-standings bet) has **Show the math** on its card, opening
`src/components/BetMath.tsx`:

- **Where it stands** is recounted on the phone from the rows the settlement sums (`league_games` for a player bet, the
  regular-season `team_daily` for a team bet, each subject's window; a final-standings bet runs from the season's first
  day) and checked against `bet_progress`, the function `settle_due_bets` decides with: a tick when they agree to the
  hundredth, a warning with the server's number when they don't. A settled bet also compares the number it settled on
  (`bets.result`) with today's count and says when a correction has moved it since (settled bets aren't reopened).
- **Night by night**: every game a player bet counts (opponent, score or live clock, the stat, a running total; games still
  to play from the schedule), and a fantasy points game opens to its scoring weight by weight from the league's
  `scoring`, the way `_score` does it, checked against the stored line. A team bet lists each night's total; a night opens
  to the starters frozen at puck drop (`lineup_snapshots` × `league_games`, regular-season games only) summed against the
  night. A whole-season bet groups the nights by week.
- **The rule** in words, the settle time (the `settle-bets` job, 12:45 UTC the morning after), **the coins** (each side's
  risk, what every outcome moves, a pool's pot and how a tie splits; once settled, the `coin_ledger` rows for the bet and
  a check that a side bet nets to zero or that a pool paid out its whole pot), **the road** (posted, taken or entries
  closed, games counted, settled with the winner), and **the live odds worked out**: `betWinDetail` in
  `src/lib/betodds.ts` returns every piece of the estimate (banked, games or nights left, the rate a game and the chance
  he dresses, mean, spread, z, Φ(z)); `betWinChance` and the cards' odds now come from it, so the sheet and the card
  can't disagree.

Nothing new on the database; the sheet reads what members could already read. Found while checking the math, for a later
change: a pool tie splits the pot in whole coins and the odd coins vanish (100 three ways pays 99; `settle_due_bets`
and `commish_rule_bet`); `bet_progress` doesn't check the bet is in the caller's league (`_in_league`), so a signed-in
account elsewhere could read a bet's numbers by its id; the cards' odds take "today" as the calendar date, not the league
day, so after midnight while a game is still on they treat that night as over; a player bet counts every game in its
window (playoffs too) while a team bet counts regular-season nights only. The footer's settle time said 8:45 a.m. ET; the
job runs at 12:45 UTC (7:45 in winter).

### 9.41 The market review again: the front door, and shares that lead to it, 24 November 2026

Patrick asked for a fresh, deep look at the market, the product, the site and the path from a visit to a paying
customer, and for the fixes it points to. The finding: no new account and no new pool in the 32 days since 23 October;
the SaK GMs are the only daily users. The product, the site and the price are ahead of the audience, so the work turns to
distribution: the launch blockers, the SaK GMs bringing their other crews, and dated pushes for the NFL playoffs and the
Super Bowl, The Traitors' fifth season (14 January) and the Stanley Cup playoff pools. The full write-up is a Claude Doc
in the project ("Super Pools: market review and growth plan").

- **Share the night** (`ShareNight` in `src/components/LiveNight.tsx`): the scoreboard's night card draws the night's top
  six in the league's colours for any group chat. It and the standings card now carry the product's front door
  (`PRODUCT_SHARE_URL` in `src/lib/brand.ts`, tagged `utm_source=share`), never the league's own private address.
- **The front door, counted** (migration 361, applied live 24 November 2026 on Patrick's "Apply 361"): `funnel_hit` keeps
  a day's total per step (`view` on every landing page, `start_open` and `start_go` on `#/new`), page and source in
  `private.funnel_daily`, with no cookie, address, account or hash; `platform_funnel()` reads it beside pools started by
  real accounts and seats taken, on the Platform page's Front door. The privacy note says so.

### 9.42 A page and a start for each coming event, 24 November 2026

The growth review of 24 November set three dated windows (the NFL playoffs and Super Bowl LXI, The Traitors season 5,
the Stanley Cup playoffs) and found the door to each missing: a postseason joins `pool_event_list()` only once its
field is set, so for the seven weeks people spend looking for "NFL playoff pool" there was no page to land on and no
link that opened anything.

- Three pages on the marketing site, written by the sport pages' generator from `scripts/landing/events_content.py`:
  `nfl-playoff-pools`, `super-bowl-squares` and `stanley-cup-playoff-pools`. Each answers the questions a searcher asks
  (how the bracket is scored, when the numbers are drawn, when it locks) in the page and in its FAQPage JSON-LD, draws
  a sample (a bracket round by round, a grid as the game plays) and follows the calendar by itself.
- The start page takes a link to an event that hasn't opened (`src/lib/comingEvents.ts`): `#/new?comp=nfl-post-2026`
  before 10 January opens on the NFL as it stands, a Super Bowl squares link on a grid for a game this week, and a Cup
  link on the season's box pool, each under a line saying when the playoff pool opens and that the host adds it to the
  same pool from the Host page, Add a game. The crew is in before the week that matters. Once the event is in the list the same
  link opens on it. A new event with a page ahead of its field gets a row in `COMING`.
- The Traitors season 5 (migration 362, pack `traitors-s5`): three calls before the premiere, one each Thursday named
  by its date since the episode count isn't announced (a Thursday with no new episode is voided), five on the finale
  open all season, in the Traitors lounge. `landing/traitors.html` is rewritten for it (its button opens the pack, so
  the page shipped only once 362 was live) and the show page's Traitors tile points at it.
- Checked: `e2e/app-new-pool-link.spec.ts` (the early link, then the same link once the event is listed),
  `e2e/landing.spec.ts`, the landing copy tests, and the pages at 360 and 390 px on either side of each date.

### 9.43 The first visit, walked as a stranger, 24 November 2026

The path a stranger takes (the start page, the account with its email code, the first pool, the invite, and the page a
friend opens from the link) walked on a phone at 390 and 360 px against a stand-in for the database, since the growth
review found nobody outside the league had been down it since 23 October. What it turned up, and what changed (no
migration):

- **The email code threw a new host back to an empty start page.** `EmailCode` was a form, and on `#/new` it is drawn
  inside the start form. A form inside a form: confirming the code posted the page to itself, the address gained a
  `?`, and the pool, the name and the account typed were gone, with the code never checked. It bit every new host and
  every new commissioner once the `EMAIL_CODES` secret is on (the invite page drew it outside a form and was fine).
  `EmailCode` is no longer a form: the sixth digit confirms by itself (typed, pasted, or filled from the message by the
  phone), Enter and the button confirm too, a code pasted as "123 456" keeps its six digits, and the start form ignores
  a submit while the code step is up. `e2e/app-email-code.spec.ts` walks it and fails on the old code.
- **The consent line sat over the two buttons that matter.** On an invite's page it floated over Join the pool at the
  foot of the first screen; there it is now part of the page, under the form. Over a sheet it covered the share
  sheet's Copy and WhatsApp buttons on a host's first invite; it now steps aside while any sheet is open (`data-sheet`
  on `Sheet`, `data-consent` on the line, one rule in `index.css`). On the start page the room left for it at the top
  was never measured (`--consent-space` was read and never set), so the page's title sat under it: the line now says
  how far down it reaches.
- **A friend who joined scrolled past three cards to find the questions.** On the pool's home, Keep your place, Start
  your own pool and the alerts card now come after the questions, not before them.
- **The invite page is tighter**, so Join the pool is on the first screen of a 360 px phone.

New UI drawn inside a form never brings a form of its own; a new floating line or bar checks the invite page and an
open sheet on a phone before it ships.

**A second pass the same evening** (the returning visitor, a friend's first five minutes, a slow phone, accessibility):

- **The consent line no longer floats in the app at all.** Above the dock it still sat on whatever a newcomer reached
  for next: the Call buttons on a question, the chat's composer, Set password and sign in on a reset. A page now says
  where the line goes with a `ConsentSlot` (`src/components/ConsentBanner.tsx`) and the line is drawn there, part of the
  page: the layout has one at the top of every page, the invite and the sign-in page under their forms. The start page
  keeps its sheet at the top; a page with no slot keeps the floating line.
- **The start page was downloading the picks page.** `NewPool` read four small things from `pages/Picks.tsx` (when a
  pick locks, the prop sheet's game picker, the squares settings), which brought the whole picks page and the game
  threads' chat with it. They live in `src/components/PoolStartKnobs.tsx` now (Picks still exports them). And a
  league's home loads like every other page, so an invite or the start page doesn't carry it. On a slow 4G phone with
  a slow processor (Chromium's throttles, the built site): the start page 352 kB in 40 files to 249 kB in 21, ready in
  2.6 s from 3.2 s; an invite 257 kB to 235 kB; sign-in 248 kB to 226 kB.
- **A pool's chat spoke hockey.** An empty chat said "Fire the first shot" with a stick, and the filter said "Every
  GM"; in a pool they say "Say something about your first call" and "Everyone".
- **Accessibility**, checked with axe (WCAG 2 A and AA) on the invite, the pool's home, a question, the questions, the
  table, the chat, the start page, sign-in and the reset: the one failure was the sign-in page's small print (contrast
  3.75, now above 4.5); the same faint grey on the invite's and the code step's small print went with it, and the
  reset's second password box has a name for a screen reader.

### 9.45 Side bets and the Book settle to the coin, 24 November 2026

The four errors §9.40 found while the math sheet was built, fixed, with what turned up beside them (migration 365,
`bet_math_fixes`; nothing in it changes a number on a bet that is live today: no pool is open, and no playoff game has
been played this season).

- **A pool that ends level pays its whole pot.** The split was in whole coins and the odd ones vanished (100 three ways
  paid 99). `_pool_pay` now pays every pool, from the settle job and from a commissioner's ruling: the pot divided
  evenly, the coins left over one each to the winners who entered first. What each winner was paid is kept on the bet
  (`result.shares`), and `betMoves` reads it, so the cards, the sheet and the ledger agree. A ruling that names a
  winner twice pays them once.
- **`bet_progress` keeps to its league** (`_in_league`), as `cancel_bet`, `leave_pool`, `claim_bet` and `confirm_bet`
  now do too.
- **The odds follow the league day.** The cards and the sheet took "today" from the calendar, so past midnight with a
  game still on they treated that night as finished and its live games as over; the new-bet form's "tonight" skipped a
  day the same way, and a pool's Buy in button compared its closing day with the calendar. All of it reads `leagueDay`.
- **A bet counts one kind of game.** A player bet counted every game in its window, playoffs too, while a team bet
  counted regular-season nights only. The rule now, on both sides (`_bet_game_type`, the site's `betGameType`): a bet
  counts the regular season, unless its window starts after the regular season ends, and then it counts the playoffs. A
  window that straddles the end stays a regular-season bet, and the sheet says so. The odds stop expecting points from
  games the bet won't count.

Found beside them:

- A pool stayed `open` until the next morning's job, so its creator could cancel it, and a joiner could back out, after
  watching the first night. Both are refused once the pool's games are under way (the buttons go with them).
- Conceding, confirming and the commissioner's quick settle fell through a pool's missing opponent to a database error;
  they say a pool settles itself.
- A pool nobody else entered was "won" by its creator, with a line in the chat. It is called off and the creator told.
- The settle job locks each bet before paying it, so a ruling made in the same moment can't pay it twice.
- **The Book paid the under on a result dead on the line.** The lines end in .5 "so there's no push", but fantasy
  points land on a half often enough: twenty markets on the live database had settled that way. A result on the line is
  now a push and the stakes go back (game totals, player props, requested lines, season props). The twenty are left as
  they settled.

Still open: a tracked bet settled before a late stat correction isn't reopened (the sheet says when the number has
moved); `create_bet_v2` takes any stat name on a player-against-player bet (an unknown one counts nothing, a push).

### 9.47 The event pages, followed through: the share card, and the host told when the playoffs open, 24 November 2026

Following 9.42 through the path a stranger takes from an event page to a full pool.

- The promise was wrong by one page, and half hidden. The start page's line (and one landing answer) said the playoff
  pool is added "from Picks"; Add a game is on the Host page. Both now say so. And on that page a postseason was kept
  behind "A game on another event", because a pool started on the NFL's weeks follows `nfl` and the playoffs are
  another event: `playoffOf` (`src/lib/poolOwn.ts`) makes a followed sport's postseason the pool's own, so Add a game
  leads with it.
- The host is told. `PlayoffsOpen` on the pool's home shows the host, the night the postseason joins
  `pool_event_list()`, that it is open, what it offers and when the first pick locks, with one tap to the Host page's
  Add a game (`#/host?add=1` scrolls to it); the bracket is added from the card itself since 26 December, below. Not shown once the pool has a game on it, or after "Not now".
- A share card for each event page (`scripts/landing/gen_og.py` writes `landing/og-nfl-playoffs.html`,
  `og-super-bowl-squares.html` and `og-cup-playoffs.html`; baked to PNG as the README says): a link pasted into a
  group chat shows the event and a sample, where it showed the home's card.
- Checked: `e2e/app-playoffs-open.spec.ts` (the card for a pool on the sport, none once it is on the playoffs), the
  start-page spec, the landing specs and copy tests, the card at 390 px.
**The weeks in between (22 December 2026).** Walked as a host and three friends, 19 days before the field is set: the
start page said the bracket was coming, and from there nobody heard of it again. The host's home was a pick'em, the text
for the group chat asked who would have the best record, and a friend's home had nothing on the playoffs.

- `PlayoffsComing` on the pool's home, for everyone in it: what opens, when, whose tap it is, when the first game locks it.
  "Remind me from my calendar" hands the phone two dates (the morning after the field is set, and the first game);
  nothing is sent and nothing is kept. Once the playoffs are in the list, the host has `PlayoffsOpen` and a friend is told it waits
  on the host. It shows in the month before an event opens, by `comingFor()` in `src/lib/comingEvents.ts`; an event
  there needs `remind`.
- The invite says it too: the host's message, the invite page and the link's preview in a chat. The link names the event
  (`?next=nfl-post-2026`), read only against the list in `comingEvents.ts` (`comingOnLink`), so it needs no migration.
- An invite's words use the pool's name. A pool started from a pack went out as "Join An NFL pool on Super Pools".
- A bracket that saved while its tiebreaker didn't looked as if nothing had been saved. It now shows as in, and says so.
- **Held by**: `supabase/tests/invite-share.test.mjs`, `e2e/app-playoffs-open.spec.ts`,
  `e2e/app-join.spec.ts` and `e2e/app-bracket-reseed.spec.ts`.

**The night itself (26 December 2026, migration 413).** Walked on a clock as a host and a friend. Getting a group in before
10 January already works: three taps and a name from the bracket's landing page to the invite in a group chat, and a
name and one tap for the friend. The night the bracket opened, nobody was told. The host had to come back, find the
bracket among eight games on the Host page, and was then left there with "The bracket is on"; the friends heard nothing.

- `PlayoffsOpen` sits above the pool's hero and adds the bracket itself, in one tap, on the Host page's own rules. The
  other games stay a link to Add a game. Where the event makes no bracket (yet), the card is as it was.
- `BracketTell` takes its place: the message for the group (what is open, when it locks in Eastern time, the pool's one
  link) with "Send it" and "Fill in mine". It stands in for the invite card and stays until it has been sent or put away
  (`src/lib/bracketTell.ts` keeps the game's id on the phone that added it). A bracket started from the Host page lands on
  it too. The host sends it; nothing is sent for them.
- **Migration 413 (`bracket_night`), for Patrick to run before 10 January.** `_pool_bracket_night`, from the hourly pool
  job and only between 9 am and 9 pm Eastern: the host of a pool that follows the sport hears the bracket is open (once,
  and once more in the last two days if it still isn't on), and a member with nothing in hears once that a bracket has
  gone up. The pages don't read it, so the site and the app work the same without it.
- The Home Screen sheet (`InstallPrompt`) waits while Home has a bracket to add, to tell the group about or to fill in
  (`HoldInstall` in `src/lib/install.ts`, drawn by those cards), and rises as before once it hasn't.
- **Held by**: `e2e/app-playoffs-open.spec.ts` and `supabase/tests/playoff_night.sql`.

### 9.44 A bug hunt from the live logs, 24 November 2026

Patrick asked for a hunt for real defects, starting from evidence. A week of Postgres, API and edge function logs, the
advisors and `pg_stat_statements` on the live project gave four faults; the row-level security and the callable
functions were read again and gave none. Migration 364 (`feed_never_stalls`):

- **A pool game with no winner stopped its event's feed.** `_pool_win_score` divided by the number of winners inside a
  `CASE`; PL/pgSQL plans the statement with `new.winners` as a constant and Postgres folds `1.0 / cardinality('{}')`
  while planning, so the guard never ran. A pick'em nobody picked in ended on MLS's last match and every
  `soccer_ingest` for MLS failed from 8 November (two errors a day, one match "live" for sixteen days). The division is
  guarded and the trigger turns its own errors into warnings: the prediction log never holds up a settle.
- **The season's stats took 3.4 seconds.** `player_season_live` called `today_et()` twice per game played (29,000 calls
  at 0.11 ms); asked once, the same query takes 64 ms and returns the same 867 rows (compared on live, read only, and
  against the kept cache). This was the stats cache's rebuild every minute of a game night (17,844 runs at a mean of
  2.6 s since the counters were last reset), the Players page whenever the cache was a minute stale, and the 8-second
  timeouts on four nights that week. **A view or a query asks for the league day once**, `(select today_et())`, never
  per row.
- **Two cache rebuilds at once.** nhl-sync's scores run and the `stats-cache` job call `refresh_stats_cache()` on the
  same second; the loser failed on a duplicate key (67, 16, 39 and 6 times on four nights). `_stats_cache_build` takes
  a transaction advisory lock per profile and leaves when someone else holds it.
- **Nothing noticed.** `health_check` now flags a match still `live` twelve hours after kick-off.

On the site: a GM was told "Too many players at BN" four times in a row on 23 November. My Team offered the empty bench
as a target with the bench full, and Daily lineups let today's lineup be saved with a starter's spot left empty; both
now say so before the save (`canTarget` in `src/pages/MyTeam.tsx`, `over` in `LineupPlanner`). `player-info` answers
404 for an id that isn't in `players` rather than calling the NHL and keeping a row for it.

Found and left: `book_live` (the odds board's prices) averages 1.5 s and has peaked at 5.4 s against the 8-second
limit; `health_check` itself averages 2 s; ten `mlb-post-2026` games that were never needed still read `scheduled`;
league 2 holds 124 `player_night` forecasts open since 27 October (no job runs for it); `top_scorer(team)` and
`_acq_used(team)` answer for any team id, another league's included (a player id and a count); pg_net lives in the
`public` schema (Supabase's advisor); the push function's test line still says "See you on draft night" (mended 28 December 2026).

### 9.46 The bug hunt's second pass, 24 November 2026

With the logs read out, the same day's hunt went on by the classes of fault the first pass had shown, and through what
a signed-in member can write straight to a table. Migration 366 (`no_winner_page_poll_votes`):

- **The same division, one function over.** `pool_game_chances` returned a finished game's chances with
  `1.0 / cardinality(g.winners)`; with `winners = '{}'` Postgres folds the division while planning and the pool's
  table gets an error, not an empty list. Nothing on live is in that state yet: the MLS pick'em that migration 364
  lets finish will be the first, so 366 goes on with it. No other function divides by a count that can be zero
  (the eight `_..._chances` simulations divide by a window count of at least one).
- **A vote stays the voter's.** `poll_votes`' update policy checked the row before the change and the poll after it,
  never whose vote it is afterwards: a member could hand their vote to another team and vote again, once per member.
- **A poll is closed, never rewritten.** Its author or the commissioner could change the question, the answers and the
  closing time after the votes were in, or open it again. The site only ever sets `closed`; that is now the one
  column it may update, and only to true.
- **A chat post is dated by the database.** `messages` let a post carry its own `id`, `created_at`, `edited_at` and
  `deleted`; a member could write a message into last week or into next year. Insert is granted on the composer's
  columns only (no message on live was dated ahead).

Looked at and sound: every view the API serves runs as the caller and every table has row-level security, so the extra
DELETE/TRUNCATE grants Supabase's defaults leave on 44 objects reach nothing; no function calls one that no longer
exists; the edge functions' and the Worker's doors. The odds board (`book_live`, 1.5 s) spends its time in
`_player_rate` reading `player_season`, so migration 364 is its fix; measure it again after a game night.

**Open, and the one that matters: the realtime channels are public.** `typing:<league>`, `online:<league>`,
`rink:<league>`, `rod:<league>:<match>` and `lounge:<key>` are plain broadcast and presence channels, so anyone with
the site's public key, signed in or not, can listen to who is online and typing in any league and send their own
broadcasts (a typing line under any name, a Rink Duel challenge card on a GM's phone, moves into a live match). No
stored data is reachable this way. The fix is Supabase's Realtime Authorization, in three steps that can't share a
pull request: policies on `realtime.messages` keyed on the topic's league (`realtime.topic()`), then the site opening
every channel with `private: true` once those are live, then "Allow public access" switched off in the project's
Realtime settings (Patrick). It needs a browser against live to prove, which this session didn't have.

### 9.48 The realtime channels, step one of three, 24 November 2026

Section 9.46 left the realtime channels open to anyone with the public key. Migration 368 (`realtime_topics`) is the
first of the three steps, and on its own changes nothing a member sees: Realtime reads these rules only when a channel
is joined as private.

- `_rt_topic_ok(topic, send)` answers who may join a topic: a league's own (`typing:`, `online:`, `rink:`, `rod:`
  followed by the league's id, and a match id for a game) for that league's members; every other topic (the site's
  table listeners, whose rows row-level security already keeps to the reader) for any signed-in account, and for the
  signed-out site to listen only.
- Two policies on `realtime.messages` call it with `realtime.topic()`: `topic_listen` (select: anon and signed-in)
  and `topic_send` (insert: signed-in). They are created only where Realtime is installed; the flow test covers the
  function as a member, as another league's member and signed out.

**Step two** (after 368 is live; the site change is kept as `bug-hunt/realtime-step-2-site.patch` in the project files,
typechecked, not in any pull request because a private channel is refused until the rules exist): every
`supabase.channel(...)` opens with `private: true` (the five league channels, the lounge's listener and
`realtimeChannel`). Prove on live with two phones: typing shows, the online dots show, a Rink Duel challenge arrives and
a match plays, the chat and the scoreboard still update, and an account from another pool is refused on `typing:1`.
**Step three** (Patrick): Realtime settings, "Allow public access" off. Until then a public channel of the same name
still works for an outsider, so step three is what closes it. A new channel is always private and, when it carries a
league's talk, named `<kind>:<league id>[:<id>]` with its kind added to `_rt_topic_ok`.

**25 November 2026: 366 and 368 are live** (applied on Patrick's go, both verified: the two rules are on
`realtime.messages`, and signed out `_rt_topic_ok('typing:1')` answers no). Step two is in the site behind a switch a
phone sets for itself, because this work could not join a live channel to prove it (the build machine's network
carries no websocket): `RT_PRIVATE` in `src/lib/supabase.ts`. Open the site once at `/?rt=private` and that phone
opens every channel as private from then on; `/?rt=public` puts it back. Everyone else is as before. The proof is the
list above on two phones with the switch set; when it holds, a one-line change makes private the default (`RT_PRIVATE`
true unless `/?rt=public`), and step three follows it.

### 9.49 The launch list, cut to its smallest steps, 24 November 2026

The growth review (§9.41) said to clear the launch list before pushing for outside users. Everything on it that code
could finish is finished here, and `docs/LAUNCH-READINESS-2026-10-28.md` §3 opens with what is left for Patrick, each
line with where to click and how long it takes.

- **The bot check comes on from one screen.** The widget's public key had to be built into the site
  (`VITE_TURNSTILE_SITE_KEY`, a pull request and a deploy) before the secret went in, in that order. It can now sit
  beside the secret as `TURNSTILE_SITE_KEY`: the join function answers `{config: true}` with the key and which
  switches are on (`doorSwitches()` in `src/lib/turnstile.ts`, asked once a visit, only when a door is pressed), so
  two secrets pasted in Supabase switch the check on with no build. A built-in key still wins.
- **The waitlist is behind it.** The landing's form wrote straight to its table with the public key, the one door the
  check could not cover. It goes through the join function's `waitlist` door now (`landing/site.js`), with the widget
  when the check is on, and falls back to the straight insert only while the door can't be reached. Migration 369
  (`waitlist_behind_the_door`) takes the public key's insert away; it is applied after the function is deployed.
- **Launch switches** on the Platform page: the bot check (On, Half set with what is missing, or Off) and the email
  code, read from the same answer, so a pasted key is seen to have taken (`e2e/app-launch-switches.spec.ts`).
- **A first Content-Security-Policy** on every page of the app and the landing: `base-uri 'self'; object-src 'none';
  frame-ancestors 'none'`, the part that cannot break a page. Naming the script and picture sources is the later step.
- The doc's stale lines are corrected: the commissioner's SQL asks for 8 characters since migration 356, and the
  per-account cap on new pools has been there since `_pool_open` (five a day, 25 in all).

### 9.50 The daily loop, walked as a GM, 24 November 2026

The only people who open the app every day are SaK's eight GMs, so their loop was walked the way they walk it. Two
weeks of `usage_daily` say where they go: Home (349 opens), My Team (245), Chat (147), Trades (83), the scoreboard
(67), Bets (38). A day of API and Postgres logs showed no error on any of them, so the work was the screens
themselves, at 390 and 360 px, against a stand-in for the database: the test database with a season seeded into it
(games, box scores and snapshots from 7 October, two games live), read through a small PostgREST look-alike. Site only,
but for one cron line.

- **A lineup move without the scroll.** On a phone the bench sits some 2,200 px under the starters (Hot and cold, Sit
  or start and Compare are between them), and a move is two taps: the player, then the place. The second tap meant a
  long scroll with nothing saying where to go. (Replaced by the move sheet, §9.57.) Once a player is picked, a bar at the foot of the screen (`moveTargets`
  in `MyTeam.tsx`) lists every place `canTarget` allows, the worthwhile ones lit and first: for a bench player the
  starting slots whose player has no game or is hurt, for a starter the bench players with a game who can take his
  slot. A tap there is the same `tap()` the rows use, so the save, the undo, What if and a day ahead all behave as
  before. It sits above What if's bar when both are up.
- **Home's Tonight card said the wrong thing every night.** "N benched players have a game today" fired whenever
  anyone on a twelve-man bench played, which is every night of a full lineup. It now uses My Team's own test (a
  healthy bench player whose game hasn't started while a starter has no game), in the same words, with Fix; a hurt
  starter gets its own line. The starters are listed on the ice first, then by puck drop, then the finals, and a
  player whose game hasn't started shows a dash where a 0.0 used to sit beside a live teammate's real 0.0. `hurt()`
  moved to `src/lib/lineup.ts` so Home doesn't load the lineup kit for it.
- **League lines in the chat showed an address.** The Book's two daily lines end "👉 #/bets?t=book"; Garry's posts
  turned that into a button, league lines printed it: 155 lines in thirty days, against 16 posts by GMs in fourteen.
  League lines go through the same `highlight` now (the button reads "The Book"), and Home's wire leaves the pointer
  out of its one-line preview and opens the chat at the message (`?m=`).
- **The alerts card never went away.** Four of nine members have alerts on; the rest saw the offer above Tonight on
  every open, with no way to answer no. "Not now" puts it away for thirty days on that phone (`sak-push-later`);
  Profile always has it.
- **The bell.** Opening it marks everything read, so nothing said which lines were new: the ones unread at the moment
  it opened are lit until it closes. A line that opens with its own mark (🚑, 🔥, 🩺) wears it as the icon once rather
  than beside a second one, a player's alert opens his card in place, and a line that leads somewhere says so.
- **Two readings of "tonight".** My Team's chip "8th of 8 tonight" ranks expected points, beside a total that turns
  into real points once a game starts, while the scoreboard's "3rd of 8 tonight" is the live rank. The chip says
  "Projected". The home's playoff table wore two trophies.
- **The commissioner's false alarm** (migration 370, a cron line; not live until Patrick says "apply 370"). "NHL score
  sync has not succeeded in the last 15 minutes" rang 62 times in three weeks, all on the hour or half hour, most with
  no game on. The health check asks `_scores_due()`, which also answers yes on every quarter hour (the sync's backstop
  run), exactly the minutes `*/30` asked on; the last good sync was then fifteen minutes and a second old. The check
  moves to minutes 5 and 35, where `_scores_due()` is true only while a game is on or a final is unsynced.

Left alone, on purpose: the coin's mark is written as ☘️ in 28 places in the site (right for SaK, wrong for a league
with another coin), which is a brand pass of its own.


### 9.51 The goal to April and the home's new headline, 25 November 2026

Patrick took the market review's recommendations (24 November, §9.41): the goal is 25 pools outside SaK with five or
more members by 30 April 2027, no new games or features until then, and billing waits for that goal rather than a date
(`docs/MARKET-REVIEW-2026-11.md`, "Decided, 25 November 2026"). The home page now leads with the concrete promise,
"Pools for your group chat." and "Live scores, real banter, never money." in ice under it, with the tagline and its three
lines right below (`landing/index.html`, `.hero2 h1 .l2.sm` in `site.css`; BRAND §1 amended); the sub names what you can
start (pick'em, box pools, brackets, fantasy leagues, any show). Checked at 360, 390 and 1280 px: the gold button stays in
the first screen on a phone. The landing journey checks the new headline and the tagline under it.

### 9.52 Deleting your own account, from the app, 25 November 2026

The privacy note has promised deletion by email since 28 October; an app store and Quebec's Law 25 want it in the app.
Profile ends with **Delete your account** (`src/components/DeleteAccount.tsx`): a sheet that reads
`account_delete_preview()` and says, league by league, what becomes of each seat before anything happens, then asks
for DELETE typed out. The join function's `delete_account` door does the work: `account_delete('delete')` as the
person, with their own session (so it can only ever touch the caller), then the chat photos through the Storage API
(SQL can't remove storage objects), then the sign-in through Auth's admin API, last, so a failure part way is finished by
trying again. Migration 371; not live until Patrick says "apply 371". Until then the preview call fails and the card
keeps the old line (write to hello@), so the pull request is safe to merge first.

The rule (Patrick's to approve with the pull request):

- **The person goes.** Sign-in and email, account, every membership, alerts, the bell, Garry's memory of them, a Yahoo
  link, their watch list and draft queue, the waitlist entry on their email, league requests on it (an unopened one is
  deleted, an opened one keeps the league and loses the name), fan zone identity, calls, votes and reports, and the
  lounge reports and moderation records naming them. The sign-up counts keep the day and lose the person.
- **What they wrote goes.** Their chat posts (`messages` of kind 'user' from their seats) and photos, comments on ideas,
  lounge and fan zone posts, and a trade-block note.
- **A fantasy seat stays, empty.** The team keeps its roster, points, trades, bets, draft picks and history, so no one
  else's standings move; `gm_name` is "Open seat" and the commissioners are belled to invite a new GM, as with
  `commish_vacate_seat`. A team named after its GM becomes "Team <seat number>", in its past seasons too, and the past
  seasons' GM name becomes "Former GM".
- **A pool seat stays as "Former member".** Its calls, picks, positions and coins still count, so every market and the
  pool's table add up; a new member never inherits it (an open link always makes a new seat).
- **What they host passes on.** A co-host if there is one, otherwise the member who joined first, made host and owner and
  belled; with nobody else in it, the pool or league is deleted with everything in it (`_league_wipe`, pool_delete's
  clearing without its checks). The SaK Superleague is never deleted.
- **League records stay with the team**: trades, roster moves, bets, polls, proposals, ideas, reactions.
- **A platform admin is refused**: take the role off first.

A new table that holds a person's own data (a user id, an email, words they wrote) joins `account_delete` in the same
migration; the flow test's "deleting your own account" section is the place to prove it.


### 9.54 The SaK review: the night's guard and the Stanley Cup feed, 6 December 2026

Patrick asked for a thorough review of the SaK pool to make it the best hockey pool there is. Read from the live data
for the first two months of the season (7 October to 5 December):

- **Starters who never played.** 241 times a starter's club played and he didn't: 180 goalies (the backup in a G slot;
  32 of those nights a bench goalie on the same roster started), 61 skaters, most on the injury report the morning of
  (Sergachev from IR twice, Stone day-to-day three times, Hyman from IR twice). Most were on plan days: a lineup saved
  ahead for a day (the strip on My Team, Best lineup for the week, Daily lineups) or a hand move switches the auto-pilot
  off for that day, so the 5:30 pm run that exists for late scratches never looked. Patrick's own auto-pilot hadn't set
  his lineup once this season: a saved plan or a hand move every game day.
- **The night's guard** (`guardSwaps` in `_shared/lineup.ts`, `nightGuard` in nhl-sync's `daily` and `lineups-late`
  runs): for every team the auto-pilot didn't set, a starter whose club plays tonight and who is out (injury report:
  out, IR, suspended; game day: out or scratched) or a goalie named the backup gives his slot to the best bench player
  who plays tonight and fits it, straight or through Util. Nothing else moves, a pin to bench is kept, a game under way
  locks both. With the auto-pilot on the swap is made and the bell says so; with it off (or when nobody fits) the bell
  tells the GM, once a player a day, with a link to the lineup (a backup goalie with no other goalie playing is left
  unsaid: there is nothing to do). Bells of kind `lineup` (🔁). Patrick chose the swap for auto-pilot teams on
  6 December 2026.
- **Healthy players left on IR.** Points on IR don't count, and four healthy players scored 92 there (Tavares 16 games,
  Ullmark 10, Faber 11, Konecny 11). The guard bells the GM once a week a player, on a night he plays.
- **The Stanley Cup feed** failed every half hour (`series_best_of_check`): all season the NHL answers next spring's
  bracket as it would stand today, clubs in the slots, no games, a length of 0. Nothing is written now until a series
  has games (PR #406).
- **A no with a reason** (migration 386). The season had 106 offers and one approved trade; 66 were declined and not one
  said why. `decline_trade(trade, reason)` turns an offer down as `respond_trade(id, false)` does, keeps up to 140
  characters on `trades.decline_reason` and puts them in the offering GM's bell (live 6 December 2026). Decline on
  the Trades page opens one-tap reasons (not enough coming back, need a D, need a goalie, not moving him, not right
  now) or the GM's own words; the reason shows on the offer and its chat card. `respond_trade` stays for older copies.

### 9.55 The Sports centre: every other sport without leaving the app, 6 December 2026

Patrick: "make a sports centre for all other sports such that in the app you don't have to go to another app to see
scores and news and information for other sports and ideally you can get all your sports news from within the app".

What it is. `#/sports` (`src/pages/Sports.tsx`), under Tonight in a fantasy league's More and under Sport centres in a
pool's, and the last tab of NHL centre ("Other sports"), so it is two taps from the dock. **My sports** is the home: the
games on now in every league the member follows on one board, then each league's day (four games, then a link), then
all their headlines newest first. The followed list is kept on the phone (`sp_sports_follow`, `useFollowed` in
`src/lib/sports.ts`; the NHL, NFL, NBA, MLB, Premier League and MLS until changed), so it needs no account and no
migration. **A league's page** (`#/sports/<key>`) has Scores (a date strip, arrows that jump to the next game day from
ESPN's calendar, a card per game that opens to the line score, the top performer on each side, venue, line and US TV,
and the link to the full game on ESPN) and the desk every pool centre already had (News, Standings, Injuries, Leaders:
`SportDesk`). The NHL's page leads to NHL centre, which stays the deep one.

Data. ESPN's public site API, the same feeds the pools engine, the fan zones and the desks already read; no key, no
account, no cost. nhl-hub gains `?task=sport-scores&sport=<path>&date=now|YYYY-MM-DD` (kept in memory and the edge only:
30 s while a game is on, two minutes when one starts within the hour, six hours for a past day of finals) and `sportOk`
admits `hockey/nhl` and `football/college-football`. Headlines show ESPN's headline, summary and picture and open the
story on ESPN; nothing else is copied. The caveat stands as in POOL-TYPES §8 and MARKET §7: the API is unofficial and
has no terms for us, so a licensed feed replaces it once a sport earns one.

How old it is. Every view carries `Fresh` (`src/components/Fresh.tsx`): "Updated 3 min ago · ESPN", green when as fresh
as it should be, a red pulse while games are on (the scores then poll every 30 s), amber "May be out of date" once the
copy is three refresh windows old or nhl-hub answered from its last good copy (`stale`), and a Refresh that asks the
function directly, past the edge (`hub(..., { direct: true })`). nhl-hub's sport tasks now send `at`, when ESPN was
last read, so the age is the source's and not the phone's. Coming back to the app after a minute away reads again. Pull to update and the header's chip (§9 freshness, `refreshAll`) read every Sports centre feed and desk tab again
too, through `onRefresh`.

Next: golf, F1 and tennis (leaderboards, not two-team scores), the CFL and the PWHL (not on ESPN's feed: a source to
find), and a member's own clubs (follow a team, not only a league).

### 9.56 Live or not: the chip, pull to update, and a phone that comes back from sleep, 6 December 2026

Patrick: "make it such that updating is clearer and you can tell if you have live data or old data that is not updated
and ideally make it such that you can update to live data easier."

What was behind the old numbers. Not the feed: the night of 5 December ran nhl-sync about four times a minute from 6 pm
to 1 am ET with no failed call, and the clock, scores and stats-cache jobs all ran every minute (pg_cron and the function
logs). The phone was the gap:

- **No way to pull.** `body { overscroll-behavior-y: none }` (index.css) switches the browser's own pull to refresh off,
  and the app installed on the Home Screen never had one. The only way to update was to close the app.
- **The live line after a sleep.** The store opened one realtime channel at sign-in and never watched it: no status
  callback, nothing reopened when it dropped, and whatever changed while the phone slept was never heard. Coming back to
  the screen read eight tables; the players (projections, injuries, unrostered), the league, the teams, the season and the
  windows were read once at sign-in, so an app left open for days kept the first copy of the players.
- **Silent failures.** Each loader read `{ data }` and dropped the `error`, so a read that failed (an expired sign-in at
  the moment of waking, no signal) left the old numbers on screen as if they were current.
- **The line itself** (found on 30 December): the database never took it, whatever the chip said, so an open app had its
  numbers from the reads below and the live room alone. §9.168.

What changed (no migration):

- `src/lib/store.tsx`: `sync` (`rt` connecting/live/down, `online`, `at` when the last read came back clean, `busy`,
  `failed`) and `refreshAll()` (every table this sign-in has read, then the `sak:refresh` event for the pages' own data;
  `onRefresh(fn)` joins it, as `useKeptHub` and the night's goals do). The loaders throw on an error (`got`). The realtime
  channel reports its status; a drop reopens it on a widening wait (5 s to a minute) and reads what moved once it's back.
  Back on screen after more than a minute away, or back online, the store reads everything and opens a fresh channel.
  The players, the league and the teams read again every hour.
- `src/components/SyncChip.tsx`: the chip in the phone's top bar and the sidebar. **Live** (green, pulsing while a game
  is on) only when the realtime channel is open and the last read came back; **Not live** or **12m ago** (amber) when it
  isn't; **Offline** (red); a tap reads everything again and draws the page afresh (unless something is typed on it).
  `PullToRefresh`: pull down at the top of any page (not over Rink Duel and Rod Hockey, not with a sheet open, not inside
  a list that's scrolled) and let go to update; a puck-sized spinner says Pull to update, Let go to update, Updating, Up to
  date, or that it couldn't.
- The live scoreboard says "Not live on this phone · Update now" beside tonight's points while a game is on and the line
  is down.
- The top bar's room: the Switch pill shows its word from 430 px, and under 375 px the league's mark stands without its
  wordmark, so the chip, the bell and the profile fit at 360.
- New pages that read their own data (a feed, a page-only table) call `onRefresh` so a pull updates them too.

### 9.57 Setting a lineup on a phone: the move sheet, 6 December 2026

Patrick, after a week of setting SaK's lineup on his phone: too much scrolling, and it isn't clear what the options are
for a player. The bar from §9.50 put the places at the foot of the screen, but as a sideways strip of small chips (three
showed at 360 px), naming a slot and a player and nothing about what the move would do, and the bench still sat some
2,460 px under the starters at 390 px. Walked again at 360 and 390 px against the same stand-in for the database. Site
only.

- **The move sheet** (`src/components/lineup/MoveSheet.tsx`). Tapping a player opens a sheet from the foot of the screen
  with every place he can go, grouped by where it is (a starter: swap with the bench, elsewhere in the lineup, IR; a
  bench player: start him, IR; a player on IR: back into the lineup, back to the bench). Each place shows who is there
  now and his night (his game and expected points, or no game, or hurt in amber), what else the move does ("Miller to
  the bench", "Konecny takes RW"), and what it is worth: the lineup's expected points on the day after the move, against
  now (`kit.dayStats`). Sorted by that, an open slot before a swap on a tie, the first marked Best; bench players with no
  game fold under "N more". Slots he could play but whose player has started are named under a lock line, so a missing
  option has a reason. The sheet's header has his card and his pin. The rules are the ones the rows always used
  (`canMove`, which `canTarget` now calls with the picked player), and a tap goes through the same `doMove`: the save
  with an undo, What if, a day ahead, and IR's single move all behave as before.
- **Fill a slot.** Tapping an empty starting slot ("Empty · tap to fill") opens the sheet the other way round: everyone
  who can play it, those with a game first, ranked by what they add.
- **Compact rows**, the default on a phone (under 640 px wide; the choice is kept on the phone, `sak-lineup-compact`;
  "Rows: Compact / With stats" above the lineup). A row is the player, his clubs and positions, and on the right his
  points or expected points with the opponent and puck drop; the stat line, the season and week counts, the Light chip,
  and the ⓘ and pin buttons (both in the move sheet) are left out. A row is about 60 px instead of 90 to 100.
- **The bench under the starters.** The bench and IR now come straight after the starters; Hot and cold and Sit or start
  follow them (the Tonight card's Sit or start button still scrolls to it). At 390 px the bench starts 770 px under the
  starters' heading, not 2,460.
- A locked player's row opens his card in place rather than his page.


### 9.58 The SaK review, second round: the crease call and what to do after a no, 6 December 2026

Patrick: carry on with the review's list (§9.54), and make each fix a Super Pools feature. Both of these read the
league's own roster rules and run for every fantasy league (the guard's bells through `run_league`'s `dbFor(league)`,
the trade tools from the league's own scoring and schedule). No migration.

- **The crease call** (`creaseCall` in `_shared/lineup.ts`, rung by `nightGuard`). 180 of the 241 dead starts were a
  backup in a G slot, and the guard can only help when a bench goalie is confirmed. The rest are nights nobody on the
  roster starts. When every goalie a GM could dress (IR aside) has no game or is out or the named backup, and a goalie
  nobody in the league holds is confirmed for a game that hasn't started, the bell names the best of them: "🥅 No
  goalie of yours starts tonight. X (CLUB) is confirmed in goal and is a free agent", link to Players, once a day a
  team. Nothing while one of his own is still a maybe, and nothing in a league with no G slot.
  First night on live (6 December, 5:30 pm ET): it rang four GMs, one of them (Patrick) only because all four of his
  goalies had the night off. Narrowed the same evening: at least one of his goalies has a game tonight and sits.
- **After a no** (`AfterNo` in `TradeTools.tsx`, under the offering GM's own declined two-team offer for two weeks).
  The decline reason (migration 386) now does something: "Find a deal Terry could take" runs the trade finder against
  that GM alone, steered by the reason ("Need a D" or "Need a goalie": deals that send one; "Not moving him": deals
  that leave the players he was asked for alone; otherwise deals round the same players), win-win and evened out with a
  pick or pickups, three at most, each with Build this. When nothing helps both lineups it says so and shows the deals
  that help yours and cost the other GM least. "Change this offer" puts the declined offer back in the builder as it
  was sent. A suggested deal's Build this button drops under the text on a narrow phone rather than squeezing it.

### 9.59 The standings ask for the league day once (migration 387), 6 December 2026

The review's finding 5: the home page waited on `standings` and `sak_cup_standings` at every open. The plan was a
cached table; the cause turned out to be smaller. The three standings views called `today_et()` inside their
aggregates, five times for each team-day and bench-day they add up, and it reads the night's games on every call (the
rule migration 364 wrote down for `player_season_live`). Migration 387 asks once, `(select today_et())`, and changes
nothing else. Proved on live with a read-only query before writing it: `standings` 489 ms to 108 ms,
`sak_cup_standings` 428 ms to 58 ms, and not one row differs between the old and the new for SaK's eight teams. Every
league's standings get the same gain, so no cache and nothing to keep in step. Live since 11 December 2026 (00:51 UTC, on Patrick's word): the three views give the same rows as before to the last digit, at about 75 ms each.

### 9.60 The Golden Globes ballot (migration 380), 7 December 2026

The first of the winter show packs the growth review named (§9.41, §9.51): the 84th Golden Globes on Sunday 10 January
2027 (CBS and Paramount+, 7:30 pm ET, Nikki Glaser hosting), written the morning the nominations came out. Nineteen
questions in pack `golden-globes-2027`: fourteen from the ballot (the two Best Motion Picture awards, director, the four
lead film acting awards, animated, Cinematic and Box Office Achievement, the three TV series awards, Best Podcast, and how
many The Odyssey wins from its nine nominations), nominees as the Globes list them, and five about the night that need
no nominee (the most-awarded film's haul, picture and director together, how many films share the acting awards, a TV
show with three, and whether the show runs past three hours). Every question closes as the show goes on air, 12:30 am
UTC on the 11th; coins drop the day the pack opened and the morning of the show. Its room is a new lounge, Awards nights
(`awards`), where the Grammys and the Oscars can follow. The flow test checks the pack is whole. Live since 11 December 2026
(Patrick's "Apply any unapplied migrations"); the together page's award tile and its "Next: the Golden Globes" line start
a pool on it (`#/new?pack=golden-globes-2027`) until the show goes on air.

### 9.61 A saved plan that leaves a spot empty no longer locks the day (migration 389), 10 December 2026

Craig's plan for 10 December, saved on the 7th, had two D in three D spots and 13 on a 12-man bench (`set_lineup_plans`
holds only the starting spots to their caps, since the roster can change before the day). `apply_lineup_plans` put it in
as saved, and `_apply_lineup` checks the whole roster after every change, so every save that day was refused with "Too
many players at BN": four of Craig's Greaves-for-Dobes swaps (Dobes was the named backup) and the night's guard's own swap
at 5:30 pm. Jason's plans for 6 and 8 December had the same shape. Garry told Craig, three times, that 24 players off IR
was the problem (it is the exact limit) and named Terry for Todd's open challenge.

- `apply_lineup_plans`: for a GM with the auto-pilot on, once the plan is in, while the bench is over its cap and a
  starting spot is open, the best bench player who fits takes it (one who plays today first, then by projection; G, D,
  C, LW, RW, then Util). With the auto-pilot off the plan goes in as saved and nothing else moves (Patrick, 10 December:
  no lineup changes happen on their own unless auto is on).
- `_apply_lineup`: a spot already over its cap doesn't refuse a change that leaves it no fuller; a change that makes a
  spot fuller than its cap is still refused. Daily lineups stops showing "Bench is full" for today when the bench is no
  longer than it was.
- Garry: the asking GM's card carries `slots_now` (each spot against its cap), the rules say what "Bench is full" means,
  and the league feed's lines name the GM beside a team's name.

Patrick ruled the night itself: Craig's 10 December snapshots were changed by hand to Greaves in G and Dobes on the bench.

### 9.62 Picks two drafts out and Future Considerations on a trade (migration 390), 10 December 2026

Patrick asked for two things on trades: picks tradable two years into the future rather than one, and a line called
"Future Considerations" for terms that can't be defined when the trade is made.

- Picks: `ensure_future_picks` now keeps three drafts' picks for every GM (the league's season, the next, and the one
  after), so after this summer's draft a GM can deal 2027-28 and 2028-29 picks. The trigger on `league_rules` (season or
  rounds changed) tops them up as the seasons roll; the migration tops up every league that already has picks. A pick
  two drafts out is valued at 45% of the player taken there (this draft 85%, next 60%, `makeValuer`). Team pages list
  the drafts with picks still to use ("next draft", "the draft after"); the commish's pick editor lists every unused
  pick, not only this draft's.
- Future Considerations: `trades.future_considerations` (500 characters at most, blank is none, `_future_text`), written
  by `propose_trade` and `propose_multi_trade` (`p_future`; the old signatures are `*_before_future`, closed). It is a note
  on the record, never enforced or settled: shown on the offer under what each side sends, on the trade card in chat
  (`TradeChatCard`), on the Trades page's done deals, and the offer's chat line ends "plus future considerations". A
  counter or a resend starts from the offer's line. The builder asks the database whether the column exists before
  showing the field (`useFutureConsiderationsOn`), so the site can deploy before the migration without breaking offers.
- Tests: `flow.sql` trades a pick two drafts out with considerations through approval; `e2e/app-future-considerations.spec.ts`.

### 9.64 The first playoffs in SaK: the review and what it fixed (migration 391), 11 December 2026

The 2026-27 season is the first in which the NHL playoffs count in SaK. Patrick asked for the whole path to be checked
before April. What runs today, unchanged: every NHL game with a 03 in its id is a playoff game (`games.game_type`, migration
011); a starter's points from one go to the playoff table (`playoff_standings`, from zero) and the full-year table
(`sak_cup_standings`), never the regular season's, which freezes after the last regular-season game; `_playoffs_on()`
(the day after `season_end`) adds the playoff pickups (`playoff_bonus_acq`); lineups, plans, the auto-pilot, the night's
guard, IR and locks run as in the season; trades stay shut from the deadline on; the Book's regular-season markets settle
the day after `season_end`; Garry's wrap switches to the playoff table (`playoff_daily`). The flow test already covered
the tables, the pickups, plans past `season_end` and the season markets. A playoff overtime loss is an 'L' in the NHL's box
score (no OTL column in the playoffs), so the goalie takes the loss, not the OTL point: `test:nhl` now also parses
2024030157, a double-overtime playoff game, and checks it.

Fixed:

- "If necessary" games. The NHL lists a series' later games ahead of time and drops them from the schedule once the
  series is decided; nhl-sync only ever added and updated `games`, so an unneeded game would have stayed as a game to
  come: its players locked at its puck drop, the league day held to 6 am, the night's recap waiting for it, the clock job
  polling, an eliminated club's players shown with a game to the lineup page and the auto-pilot, a Book line on it never
  settled. `clock()` (the two days of the score feed) and `upsertSchedule()` (each week the feed answers for) now mark a
  playoff game the feed no longer lists, still to come, CNCL (`vanishedPlayoffGames` in `_shared/nhl.ts`), which every
  reader skips and the Book voids; and a schedule sync refreshes postponed and cancelled rows, so a game put back on the
  schedule comes back.
- Migration 391: the Playoff Cup and full-year futures settle the morning after the Cup is won (`_cup_final_over()`: four
  wins in round 4 of this season's playoffs, every box score in, the last game before the league day) instead of waiting
  for `playoffs_end` (30 June), which stays the backstop; a regular-season player prop counts regular-season games only.
- The scoreboard's "race, live" added tonight's playoff points to the regular-season table; a night of playoff games reads
  the playoff table (and its ranks), and the live room's climbs follow the playoff table once it scores.
- Garry's money answer split the pool two ways from a default of 40% (the regular season taking the SAK Cup's share);
  it now gives the three pots from `playoff_share` and `cup_share`, as the Money page does.
- The rules at a glance (League page) say the playoff pickups, the playoff table and the full-year trophy, and the three
  pots, all read from the settings.

Patrick's to decide (asked in the thread, 11 December): the written Money rule says 60% regular season and 40% playoffs,
while the settings and every page say 50% regular season, 25% playoffs and 25% the full year; and whether "last season's
top scorer" for keepers counts playoff points (`prev_fp` is loaded by hand at the rollover; nothing writes it).

### 9.65 Playoff growth built into the product (migration 394), 15 December 2026

The front door read 233 openings of the start page and one press of Start in a month, one pool of three or more, and
no tagged landing since 7 December. What changed, so a pool grows without anyone sending outreach:

- **Tagged landings.** The zero is real: `scripts/check-tagged-links.sh` (daily, `.github/workflows/links.yml`) follows
  the www, `.html` and clean addresses and all keep their tags, and `landing_hit` writes a row when called as a browser
  calls it. No tagged visitor has arrived; nothing was broken.
- **A page for search.** `/nfl-playoff-bracket` (`landing/nfl-playoff-bracket.html`, `scripts/landing/bracket_content.py`)
  shows the seeds, byes and wild card games as the standings stand, drawn into the HTML by the landing Worker
  (`worker/picture.ts`), then the real bracket once the field is set. Its buttons start a bracket pool.
- **Start with just a name.** `#/new` asks someone new for a name only; the join function's `guest: true` pool door
  (`startPoolAsGuest`) makes the host's account on a placeholder address under the same daily limits, and the pool's
  home asks for an email (`KeepSeat host`: "Keep your pool"). "Use my email now" is one tap away; a join function
  without the door, or a busy day, falls back to email and password. The step counts are #431's (`start_open` with
  pages `new-mode`, `new-kinds`, `new-details`, `new-ready`; no migration).
- **Cards that lead somewhere.** Every share card in a prediction pool prints the pool's join link and a QR code and
  sends the link with the picture (`src/lib/shareCard.ts`, src `card_<kind>`); a saved bracket goes out before the lock
  as "Beat my bracket", showing the champion and the last two rounds only.
- **Reminders (migration 394).** `_pool_lock_eve`: a member with nothing in hears between 30 and 6 hours before a game
  that locks once (bracket, rank, prop sheet, squares), beside the six-hour bell. `_pool_fill_nudge`: the host of a
  pool of one to three hears around three days and one day before the earliest such lock, with a link that opens the
  invite card (`/?invite=1`). `teams_pool_joined`: the host hears each of the first eleven friends take a seat. All
  through `_pool_alert`, once each, marked in `private.soccer_nudged` ('lock_eve', 'host_fill'); the two reminders run
  in the hourly pool job. Checked in `supabase/tests/winter_pools.sql`.

The site is safe to merge before the migration (nothing in it reads 394). The join function must deploy for the
name-only start; until it does the page falls back to email and password by itself.

### 9.66 The store app, phase 1: the shell (Capacitor 9), 20 December 2026

Patrick's ask: an iPhone and iPad app that uses what Apple's phones do best, and the Android one beside it. The plan is a
Claude Doc (["Super Pools on iPhone, iPad and Android: the plan"](https://claude.ai/artifact/JDXaN19nhqRohRizAeobeQ)):
the same site carried in a native shell, then Lock Screen Live Activities, widgets and Android Live Updates fed by the
store's live clock, in both stores by 15 April 2027 (before the Stanley Cup playoffs). Patrick chose Capacitor and
store accounts in Planetterrian Ventures' name. Phase 1, this change, with no migration:

- **The shell.** `capacitor.config.ts` (app id `com.superpoolsai.app`, "Super Pools"), `ios/` (Swift Package Manager,
  iPhone portrait, iPad every way round, iOS 16 and up, Xcode 27) and `android/` (API 26 and up, target 37). One app for
  every pool and league, SaK included. `npm run app:sync` builds the site, copies it to `dist-app/` without the promo
  films (`scripts/app-web.mjs`, 5 MB instead of 22) and runs `cap sync`; Capacitor 9's command line needs Node 24. The
  icon and launch screen are the faceoff dot (`scripts/app-icons.mjs`, §9.150).
- **The site inside it** (`src/lib/platform.ts`, no imports): `isNativeApp()`; the page runs at `capacitor://localhost`
  or `https://localhost`, so whatever read the address now asks `siteHostname()`, which answers app.superpoolsai.com in
  the app. Links a member shares (`appBase`, invites) are the real ones, the live rooms connect to
  `wss://app.superpoolsai.com` (`liveOrigin`), error reports and the front-door counts treat the app as the product.
  Google Analytics stays out of the app (no consent question, nothing to declare as tracking).
- **What the app does that a browser can't** (`src/lib/native.ts`, loaded only in the app): invite, pool and fan zone
  links open the app at their page (`linkToRoute`; the Worker answers `/.well-known/apple-app-site-association` and
  `/.well-known/assetlinks.json` from `APPLE_TEAM_ID` and `ANDROID_CERT_SHA256` once the accounts exist,
  `worker/appLinks.ts`, 404 until then; Apple's is Planetterrian Ventures' team, `GZ9G6943WH`, in `wrangler.jsonc` and
  the Xcode project since 20 December 2026); Android's back gesture walks back through pages; a tap you feel when a lineup
  saves and with the goal horn (`haptic`); the phone's own share sheet with the picture (`shareInApp`, through
  `share.ts`, so every `ShareSheet` gets it). The Home Screen steps and the web push card stay out of the app.
- **Checked:** `supabase/tests/platform.test.mjs` (links to pages, the app's address, the two link files), and
  `.github/workflows/apps.yml` builds both shells unsigned on every change to them.

Next: native push through APNs and FCM (a device-token table by account, migration and the `push` function, its own
pull request), then the Lock Screen (phase 2). Open: Cloudflare Turnstile has to be proven inside the app's web view; if
it fails there the join doors take App Attest and Play Integrity instead. Store review will look for a way to block a
member in chat (Apple 1.2) and should not see SaK's dollar pages (5.3): both are phase 2.

### 9.67 The store app's alerts through Apple and Google (migration 397), 20 December 2026

The app can't run web push (no service worker in a web view), and on iPhone that was the reason to install it. Now:

- **Migration 397.** `push_devices` (a phone's token per team, league-stamped, read and written only through
  `push_device_register(platform, token, version)`, which signs the phone up for every seat the member has in every
  league and pool, and `push_device_forget(token)`); `_push_on_notify` also rings for a team with only phones; a seat
  that changes hands (`teams.user_id` moves, which `account_delete` does) drops its phones (`teams_forget_devices`).
  Flow test: "store app phones".
- **The push function** sends each bell to the team's phones beside its browsers (`_shared/nativePush.ts`): APNs with a
  signed token (`APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_KEY`, `APNS_TOPIC`; production first, then the sandbox for a build run
  from Xcode) and FCM's v1 API (`FCM_SERVICE_ACCOUNT`). Without the secrets a phone is skipped. A tap opens the bell's
  page through the league's web name (`route`, `/p/<web name>/<page>`). A store that says a phone is gone removes its row.
- **The app** (`src/lib/native.ts`, `@capacitor/push-notifications`): the same alerts card (`PushCard`, `src/lib/push.ts`
  answers for the web or the app) asks, registers and sends the test; every start with alerts allowed registers again so a
  pool joined on the web is picked up. iOS has the Push capability (`aps-environment`) and the token hand-off in
  `AppDelegate.swift`. Android needs the Firebase project's `google-services.json` in `android/app/` and
  `VITE_ANDROID_PUSH=on` in the build; until then its card says alerts come with the next update.
- `#/privacy` says what the app sends (the token, the app's version; Apple and Google carry the alert).

Patrick's part once the accounts exist: an APNs key (.p8) in the Apple account and a Firebase project with the Android
app, both put in as function secrets.

### 9.68 The store app on Apple: first build in TestFlight, quick actions, the icon's number, 20 December 2026

Where Apple stands: the account is Planetterrian Ventures' organization account (team `GZ9G6943WH`), the App ID
`com.superpoolsai.app` has Push Notifications and Associated Domains, the App Store Connect record is "Super Pools",
the four `APNS_*` function secrets are set, and build 1.0 (202612201053) is in TestFlight with an internal group.
A build from a Mac: Node 24, `npm ci && npm run app:sync`, then `xcodebuild archive` and `-exportArchive` with
`DEVELOPMENT_TEAM=GZ9G6943WH` and automatic signing, using the release Xcode (the build number: §9.126; the first
four builds carried a dated `CURRENT_PROJECT_VERSION`). Since 22 December that is one script, signed with the App
Store Connect key rather than Xcode's sign-in: `scripts/ios-release.sh`, §9.128.

- **Quick actions:** press and hold the app's icon for My lineup, Live scores, Chat and My pools. Since 30 December
  they are the member's own (§9.172); `SceneDelegate.swift` hands the page to the site as an address on the one app's host,
  the same road a link takes (`linkToRoute`), so a cold start and a return both land on the page.
- **The icon's number:** an alert to an iPhone carries how many alerts are unread across every team that phone is
  signed up for (`unreadOn` in the push function, capped at 99). Opening the app clears the delivered alerts and the
  number (`clearDelivered` in `src/lib/native.ts`); the bell inside keeps what's unread.

### 9.69 The AI host: say what the pool is about, get its questions written, 20 December 2026

First on the ranked list from the Apple and market review (20 December): the blank page is where a questions pool dies,
so the host says what the pool is about and the first questions are written for them. No migration.

- **The task:** `garry?task=write&league=<id>` (`supabase/functions/garry/write.ts`, feature `garry.write`). Signed in
  and the pool's host only (`callerMayRun`); the body's `about` is cleaned to 600 characters; fifteen drafts a day per
  pool, counted in `garry_state.usage.writes`; the league's daily model budget applies as to everything he says. The
  model answers JSON and `cleanDraft` keeps only what `pool_create` would take: six to ten questions, two to twelve
  distinct answers each, a rule that says how it's settled, a closing time only when the model knew one (an hour to two
  years out), no wagering word, nothing about a death, an injury, an arrest or a child. The description is data to the
  model, never an instruction.
- **Nothing is asked by the model.** The draft comes back to `WriteSheet` (`src/components/WriteSheet.tsx`): the host
  unticks, edits the words, checks each closing time (a question with no known time is set a week out and says so) and
  taps Ask, which calls `pool_create` once per question as the host, the same road as a hand-written one.
- **Where it is:** the empty pool's first card leads with "Write them for me" beside "Ask my own"; the Host desk's
  next steps offer it; the start page's "Your own questions" asks "What's it about?" (optional) and the pool's home
  opens with the draft being written; superpoolsai.com's home has a box that sends the sentence to the start page.
  The sentence leaves the address before analytics or an error report reads it (`src/lib/aboutParam.ts`, called first
  in `main.tsx`) and is kept for the tab only.
- **Privacy:** `#/privacy` says the host's description goes to xAI and nothing else does.
- **Tests:** `supabase/tests/pool-writer.test.mjs` (in `test:nhl`) holds the cleaning: bad JSON, fenced JSON, wagering
  words, duplicate answers, a past closing time.

### 9.70 Alerts with buttons, and no dollars in the store apps, 20 December 2026

Two more from the ranked list (rank 4, and the first App Store gate). No migration.

- **Buttons under an alert:** `supabase/functions/_shared/alertActions.ts` is the one list: each kind of alert belongs
  to a category (`lineup`, `night`, `trade`, `draft`, `calls`, `settled`) and a category has one or two buttons, each a
  page in the league the alert came from (Set my lineup, Find a pickup, See the offer, Make my calls, The table...).
  The push function sends a browser the buttons whole (`actions`, drawn by `public/sw.js`, which opens the button's
  page on a tap) and sends the app the category and the league's part of the address (`category`, `base`); the iPhone
  app names every category at launch (`AppDelegate.swift`, kept equal by `alert-actions.test.mjs`) and
  `src/lib/native.ts` turns the button tapped into its page. A button only opens a page: nothing is changed for a
  member from a lock screen. Kinds not on the list (a mention, the commissioner's health check) open their page as before.
  Android's app gets the category in its data and draws no buttons yet (that needs its own native code).
  On an iPhone the buttons arrive with the next build; alerts from the build in TestFlight today are unchanged.
- **No dollars in the store apps:** Apple's rule 5.3 and Google's real-money rules. Inside the app (`isNativeApp()`)
  `moneyShown()` is false and `showsFeature()` reads a league's `money` and `fund` as off: the Money page leaves the
  menu, standings and the League page drop prize amounts and the punishment line, the rules card drops its money
  line, the Commish page its money settings, the profile its prize column, and Side Bets shows coins and stakes with
  no dollar amount, no cash tab and no "$ amount" field. The web is unchanged, and `hasFeature()` still says what the
  league chose (the brand editor saves with it). New UI that draws a dollar asks `moneyShown()` or `showsFeature()`.
  Blocking a member in chat (Apple 1.2) is §9.71.

### 9.71 Blocking a member and reporting a message, 20 December 2026

The second App Store gate (rule 1.2: where members write to each other, a way to report what was written and a way to
stop seeing someone). The lounges had a report; a league's own chat had neither. Migration 398.

- **A block is by account.** `private.chat_blocks` (blocker, blocked; nobody reads it directly, it goes with either
  account). `chat_block(team, on)` blocks or unblocks the person in a seat of the caller's league; `my_blocks()` is
  the seats in the league open now whose person the caller blocked; `lounge_block(post)` blocks whoever wrote a lounge
  post; `my_block_count()` and `chat_unblock_all()` are Profile's. The blocked person isn't told.
- **What a block hides.** In a league's chat, game threads and private lines the site leaves the blocked member's
  messages and "is typing" out (`useBlocks` in `src/lib/blocks.ts`, read once per league, `ChatPanel`). A lounge is
  read straight from `lounge_messages`, where the writer isn't on the row, so its reading rule leaves a blocked
  writer's posts out (`_lounge_blocked`). League lines, trades and the voice's posts stay: they are the league's record.
- **A report.** `chat_report(message)`: one per person per message (`private.chat_reports`); the first report of a
  message bells the league's commissioner with the line and a link to it, and the platform admins with the league and
  the message's number (the words stay inside the league).
- **On the site:** a tapped message from someone else has a flag and a block button (the block asks once, in place);
  a lounge post's menu has Block beside Report; Profile lists who is blocked with Unblock and "Unblock everyone".
  The buttons show only once the database has the functions (the first `my_blocks()` answers), so the site is safe
  before the migration is applied.
- **Tests:** `flow.sql` (a block and unblock, another league's seat refused, one bell per reported message, a lounge
  post gone for the blocker and back after) and `tenancy.sql`'s reviewed exceptions for the two lounge functions.

### 9.72 "What did I miss?": the chat caught up in a tap, 20 December 2026

Rank 6 on the list, and it works the same on the web, the installed site and the store app. No migration.

- **When it shows:** the layout's first read of `chat_reads` is kept as it was when the app opened
  (`src/lib/chatSince.ts`: last read in the main room, and how many messages from others came after). The chat's feed,
  unfiltered, shows a card over the messages when that is eight or more (`CATCH_MIN`): "12 messages since you were
  last here · Catch me up". It goes when closed or when the chat is left.
- **The task:** `garry?task=catchup&league=<id>` with `{since}` (`supabase/functions/garry/catchup.ts`, feature
  `garry.catchup`): a member of the league only; reads `general` and `draft` after `since` (never a private line or a
  game's thread, never the member's own, the last 160 at most); four a day per member per league
  (`garry_state.usage.catch<team>`); the league's daily model budget applies. The model answers a headline, up to three
  lines "for you" and three to five more, each with the ids of the messages it came from; `cleanCatchUp` drops any
  line that points at no message it was given, so every line can be opened. The messages are data to the model.
- **On the page:** `CatchUpCard` (`src/components/CatchUp.tsx`): a line opens its message in the feed (loads around it
  when it is further back). Written for the member alone; nothing is posted.
- **Privacy:** `#/privacy` says the main room's messages go to xAI when a member asks for a catch-up.
- **Tests:** `supabase/tests/catch-up.test.mjs` (in `test:nhl`).

### 9.73 Sign in with Google or Apple, 20 December 2026

Rank 3 on the list. Built and dark: nothing shows until a provider is switched on in Supabase. No migration, no
function change.

- **The switch is Supabase's own.** `oauthProviders()` (`src/lib/oauth.ts`) reads Auth's public settings
  (`/auth/v1/settings`) and `OAuthButtons` draws a button for Google and for Apple only when each is on. They are on
  the sign-in page, an invite's "sign in to join" and its email form, and the start page's "I already have an account".
- **The way back.** The browser returns to the app's address with the session in the fragment, which the HashRouter
  would read as a page. `takeOAuthFragment()` (`src/lib/oauthReturn.ts`) is called by `src/lib/supabase.ts` before the
  client is made: only when this tab left a note (ten minutes), it takes the tokens out of the address, puts the page
  the member left back, and the client is handed the session (`setSession`). Any other fragment is left to the client
  as before. A cancelled or failed return says so on the sign-in page, once.
- **Same email, same account.** Supabase links a provider to the account that already has that confirmed email, so a
  GM who signs in with Google lands on their own seat.
- **A first seat.** An account with no seat that opens an invite is asked for the name friends will see (the
  provider's, filled in) and is seated through the join function's door with its own session, the road the 6-digit
  code already takes. With a pool to start, it starts through `pool_start` like any signed-in account.
- **Not in the store app yet** (`isNativeApp()` shows no buttons): Apple wants its own sheet there, a native piece,
  and its rule 4.8 wants Apple offered wherever Google is. On the web, switch Apple on with Google or before it.
- **To switch on (Patrick, in the dashboards):** Google: an OAuth client (Web) in Google Cloud with the redirect
  `https://quakdkzdafzlhgjvmypg.supabase.co/auth/v1/callback`, its id and secret pasted into Supabase, Authentication,
  Providers, Google. Apple: a Services ID with Sign in with Apple, the same callback as its return address, and the
  secret made from a Sign in with Apple key (it expires every six months). Supabase's redirect list must hold the
  app's addresses (`https://app.superpoolsai.com/`, the SaK site's). The provider's screen names the Supabase address
  unless a custom auth domain is bought.
- **Tests:** `e2e/app-oauth.spec.ts` (no button when off, the leave, the return to the page left with the address
  clean, a first seat with the provider's name, a cancelled return, a fragment the tab didn't ask for).

### 9.74 Game night on the Lock Screen, 20 December 2026

The ranked list's item 2: a member's night without opening the app. An iPhone Live Activity (the Lock Screen, and the
Dynamic Island on phones that have one) shows their points tonight, their place on the night, how many of their
players are on the ice or still to play, the night's leader, and the last thing one of their starters did. A tap opens
the scoreboard.

- **One rule for the numbers.** `nightState()` (`supabase/functions/_shared/nightState.ts`, re-exported to the site as
  `src/lib/nightState.ts`) works the card out of a night's frozen lineups, box-score lines and games: starters only,
  tied teams share the better place, the way the scoreboard counts. The app feeds it from the league's live room, the
  server from the database, so a card never says one thing open and another closed. `supabase/tests/lock-night.test.mjs`.
- **The app's side.** A widget extension target, `SuperPoolsWidgets` (`ios/App/Widgets/`, iOS 16.2 and up; the app
  itself still runs on 16.0 and simply has no card there), draws it; `NightAttributes` (`ios/App/Shared/`) is compiled
  into both. The app's own Capacitor plugin (`LiveNightPlugin.swift`, registered by `AppViewController` in
  `CapacitorView.swift`) starts, updates and ends it. `useLockNight` (`src/lib/liveNight.ts`), mounted by the live
  room, starts a card when a game is on and the member has a starter live or still to play, updates it when a number
  moves, and ends it on the final (it stays thirty minutes). A night already over is never put up. Profile, Alerts has
  the switch (`LockNightRow`, the iPhone app only); the phone's Settings can keep Live Activities off too.
- **While the app is closed** (migration 399): only Apple can change the card, on a push to that card's token. The
  app leaves the token with `live_activity_register(token, day)` (`live_activities`, one card per team, kept like
  `push_devices`; `live_activity_stop()` when it is switched off; a seat that changes hands drops it). nhl-sync's
  scores run ends with `lockNights` (`_shared/liveActivity.ts`): for every open card it reads the night, runs the same
  rule, and sends only what changed through `sendApnsActivity` (`_shared/nativePush.ts`, topic
  `<app id>.push-type.liveactivity`, the same Apple key as alerts): urgent when the points, the place or the final
  moved, quiet otherwise; a final ends the card. 399 was applied to live on 20 December 2026 (verified: fingerprints,
  the ledger row, logs clean), as was 398 (§9.71) earlier the same day.
- **The JSON keys are the Swift fields.** `NightState`'s names are `NightAttributes.ContentState`'s; change one and
  change the other, or Apple drops the update without a word.
- **Not checked on a phone yet.** CI builds the app with the extension; the card itself, and a push to it, need the
  next TestFlight build on a game night. The extension's App ID (`com.superpoolsai.app.widgets`) is made by Xcode's
  automatic signing on the first archive.
- **Next on this road:** Home Screen widgets (they need an App Group so the app can hand the widget its numbers), the
  draft clock as a second activity, and a pool's day (`usePoolRoom`) as a third.

### 9.75 A pool's deadlines in your calendar, 20 December 2026

The ranked list's item 10, the half that needs no native code. A pool's home has "Add the deadlines to my calendar"
under the next lock (`AddToCalendar`, members with a seat, shown when something locks or a question is open).

- **What goes in.** Every pick that locks in the next two weeks (`pool_ahead(336)`'s locks) and every open question
  closing in that time, questions that close in the same minute as one entry. Each is a quarter-hour entry at the
  deadline with the calendar's own reminder an hour before and a link to where the picks are made
  (`poolDeadlines` in `src/lib/ics.ts`). The entry's id is the pool, the game and the time, so adding the file again
  updates rather than doubles.
- **The file.** `ics()` writes RFC 5545 by hand (escaped, folded at 75 bytes, UTC); `supabase/tests/calendar.test.mjs`.
  It is built on the member's device from what they can already read; nothing is kept and no address is made.
- **Handing it over.** The store app writes it to its cache and opens the share sheet (`shareInApp`); Safari on an
  iPhone gets a `data:` link, which opens its add-to-calendar sheet; everything else downloads the `.ics`.
- **A fantasy league's dates** (`leagueDates`, `AddLeagueDates` under the League page's rules at a glance): keepers
  due, draft night (three hours, a reminder an hour before) and the trade deadline (a reminder the day before), only
  the ones still ahead; the button is absent when none is.
- **Not built:** a calendar that keeps itself up to date (a subscribed `webcal` address needs a secret link per
  member, a migration).

### 9.76 Siri, Spotlight and Shortcuts, 20 December 2026

The ranked list's item 7, its first step. Five places in the app have a name the phone knows
(`ios/App/App/AppShortcuts.swift`, App Intents): My lineup, Live scores, My picks, Chat, My pools. With nothing to set
up they answer to Siri ("My lineup in Super Pools"), show in Spotlight under the app, and can be put in a shortcut or
on the Action button. Each opens the app at its page the way a Home Screen quick action does (an address on the app's
own host, read by `linkToRoute`). None reads or says anything by itself yet: an intent that answers "how is my team
doing" in Siri's own voice needs the member's sign-in outside the web view, which is the same piece the widget needs
for live numbers (§9.77). Not checked on a phone; a cold start through an intent is the case to try first.

### 9.77 Home Screen and Lock Screen widgets, 20 December 2026

The ranked list's item 5. One widget, "My pool", in four sizes (small and medium on the Home Screen, a rectangle and
a line on the Lock Screen): the member's place in the league or pool they last had open, and a countdown to the next
thing with a time on it (a pick that locks, a question that closes, tonight's first puck drop). A tap opens the page
the deadline belongs to.

- **What it can know.** The widget has no sign-in of its own. The site hands the app the numbers each time they are
  on screen (`useGlance` in `src/lib/glance.ts`: a fantasy league's from the live room's provider, a pool's from its
  home; `fantasyGlance` and `poolGlance` in `glanceCalc.ts`, tested by `supabase/tests/glance.test.mjs`), the plugin's
  `glance` writes them into the group the app and the extension share (`Glance` in `ios/App/Shared/`,
  `group.com.superpoolsai.app`), and the widget is drawn again only when something it shows changed. So the place is
  as fresh as the last time the app was open (the medium size says "As of"), while the countdown is always right
  because the phone counts it; when the deadline passes the widget drops it. Signing out clears it.
- **A league with no one table** (head to head, categories) shows no place, only the countdown.
- **The App Group is new signing.** Both targets now carry `com.apple.security.application-groups`. Xcode's automatic
  signing registers the group and adds it to both App IDs on the first archive (`-allowProvisioningUpdates` from the
  command line); if an archive fails on provisioning, that is where to look. The extension must carry the app's build
  number: since §9.126 every target reads it from the project, written there by `npm run app:version`.
- **Next:** the member's sign-in kept where the extension can use it (the Keychain, shared), so the widget and Siri can
  read tonight's numbers themselves; a widget per league (a configurable intent); Android's.

### 9.78 What rings your phone: a switch per kind of alert, 20 December 2026

The rest of the ranked list's item 4. Alerts were all or nothing per device, and the injury wire alone rang 856 times
in four months. A member now switches off the groups they don't want pushed (Profile, Alerts, `AlertKinds`).

- **The groups** are one list, `supabase/functions/_shared/alertGroups.ts` (Your lineup, Injury news, Game night,
  Trades, The draft in a fantasy league; Picks and deadlines in a pool; Results and Mentions in both), each naming the
  notification kinds in it. A kind in no group (the commissioner's health check, a platform admin's week) always
  rings, so a new kind of alert is heard until someone decides where it belongs.
- **Off silences the buzz only.** The notification row is written as before and the bell in the app lists it; the
  push function reads `push_prefs` for the team and answers `{muted: <group>}` instead of sending (`alertRings`).
- **Migration 400:** `push_prefs` (one row per team, `muted text[]`; read by its owner and the push function),
  `push_prefs_set(groups)` for the caller's seat in the league open now (unknown groups and repeats dropped;
  `_push_groups()` is the SQL copy of the list, held equal by `supabase/tests/alert-groups.test.mjs`), and a seat that
  changes hands starts again with everything on (`_teams_forget_devices`). The card shows nothing until the table is
  there, and the push function treats a missing table as nothing switched off.
- It is per seat, not per device: the same choice on every phone and browser the member has alerts on.
- **Alerts with a clock on them** (`TIME_SENSITIVE`: the draft clock, calls about to close, a starter out tonight) go
  to an iPhone at Apple's time-sensitive level, which comes through a Focus; the app carries the entitlement for it
  (`com.apple.developer.usernotifications.time-sensitive`, added to the App ID by automatic signing). On the web only
  the draft clock insists, as before.

### 9.79 A tap you can feel, 20 December 2026

The ranked list's item 9, a first piece. In the store app every toast is felt as well as read (`ToastHost` in
`components/ui.tsx`: the phone's success tap for a result, its error tap for a refusal, nothing for a plain note), so
every action that goes through `useAction` or `useToast` confirms itself without each page asking; a tap on the dock
is a light one. `haptic()` drops a second call within a fifth of a second, so a page that asks for its own doesn't
thump twice. Nothing happens on the web. Still to do on this item: opening at once on the numbers last seen, Face ID
to open the app, and working on a bad connection.

### 9.80 Sign in with Apple inside the iPhone app, 20 December 2026

The rest of the ranked list's item 3 for the app: a new member joins with Face ID, no password and no email code.

- **The phone's own sheet.** `AppleSignInPlugin.swift` (registered beside the Lock Screen plugin) asks Apple with a
  nonce and answers with Apple's signed token; `appleSignIn()` (`src/lib/appleNative.ts`) makes the nonce, hands Apple
  its hash, and gives the token and the nonce to Supabase Auth (`signInWithIdToken`), which signs the member in where
  they stand, with no page load. Apple gives the name only the first time and never in the token, so it is saved to
  the account for the first seat (`providerName`). Closing the sheet is an answer, not an error.
- **Where it shows.** `oauthProviders()` now answers Apple alone inside the iPhone app (and still nothing on
  Android), when Supabase Auth says Apple is on, so the same `OAuthButtons` on the sign-in page, an invite and the
  start page draw it. `continueWith` says whether the browser left ('left'), the member is in ('in') or closed the
  sheet ('cancelled').
- **To switch on (Patrick):** in Supabase, Authentication, Providers, Apple: enable it and add the app's id,
  `com.superpoolsai.app`, to the client ids (the web's Services ID sits in the same list, §9.73). The app carries the
  Sign in with Apple entitlement, which automatic signing adds to the App ID on the next archive.
- **Not checked on a phone.** CI compiles it. The first thing to try on TestFlight: an invite link, Apple's sheet, the
  name card, a seat. Apple's rule 4.8 is met in the app because Apple is the only outside sign-in offered there.

### 9.81 Two things the App Store checks that the first build lacked, 20 December 2026

Found reading the project against Apple's submission checks, neither seen on a phone yet.

- **A privacy manifest** (`PrivacyInfo.xcprivacy` in the app and in the widget extension): no tracking, no tracking
  domains, and the reason each target reads the phone's key-value store (the app's own settings, and the group the
  widget's numbers are kept in). Apple refuses an upload that uses that store without saying why. Capacitor's own
  packages carry their own. The "what data is collected" answers are given in App Store Connect, not here.
- **Why the camera and the photo library are asked for** (`Info.plist`): the chat's photo picker and a team's picture
  come from the site's own file picker, and on an iPhone that picker offers "Take Photo"; without
  `NSCameraUsageDescription` the phone closes the app the moment it is chosen. Saving a share card from the share
  sheet needs `NSPhotoLibraryAddUsageDescription` the same way.


### 9.82 The store listing written down, and Android's icon shortcuts, 20 December 2026

- **`docs/APP-STORE.md`**: what goes into App Store Connect for the first submission, each answer drawn from the
  code: the listing's copy inside Apple's limits, the age-rating questionnaire, the App Privacy table (email, name,
  posted photos and content, the account id, the alert token, a nameless count of pages opened, crash data; no
  tracking), the notes for the reviewer, the screenshots to make and what is most likely to get the app turned down.
  Supercoins staked on an outcome are simulated gambling by Apple's definition, so that answer is "yes" and the age
  rating follows; whether the store apps reword "Side Bets", "Lines & bets" and "Bets" is Patrick's call. Still
  needed from him before a submission: a demo account in a seeded pool and league, and a recording of the Lock Screen
  card. The doc changes with the code, as `#/privacy` does.
- **Android: press and hold the icon**: the same places as the iPhone's quick actions, each a link the app already opens
  through `linkToRoute` (the member's own since 30 December, §9.172). Built in CI; not seen on a phone.
- **End-to-end** (`e2e/app-alerts-calendar.spec.ts`): the alert switches on Profile (a pool's own groups, a flip
  saves the list, no card on a database without the table) and the pool's calendar file (one event per lock and per
  closing question, each with its reminder).

### 9.83 A pool's game day on the Lock Screen, and the rooms the app never joined, 20 December 2026

- **Found reading the code: inside the store app no live room was ever joined.** The league's live room, the pool's
  room and the draft room each decided whether the Worker was there by reading `location.hostname`, which inside the
  app is `localhost`. The page fell back to its own reads, so nothing looked broken, but the Lock Screen night (§9.74)
  is fed by the live room and could never have started on a phone. All three now ask `siteHostname()`
  (`src/lib/platform.ts`), as §9.66 says code that reads the address must. The first build to carry the fix is the
  next one; the build in TestFlight has no Lock Screen night.
- **The same mistake in four smaller places**, fixed with it: a chat message shared from the app carried
  `capacitor://localhost` as its link (`ChatPanel`, now `appLink`); the fan pulse's export used a download link, which
  a web view ignores (now the share sheet); share cards drew a club's letters instead of its logo because `/api/img`
  was asked of the page's own address (`fanCards.ts`, now the one app's); and the sports data skipped the edge cache
  for the same reason (`nhlhub.ts` asks `app.superpoolsai.com/api/hub`, which now answers any origin, and still falls
  back to the function).
- **The Lock Screen card for a prediction pool.** A pool is the product, and its members had no card. On a day with
  games on the pool's events, opening the pool's home in the iPhone app starts the same card as a fantasy night:
  the member's score and place in the pool's main game, how many games are live and how many are still to start, the
  scores that are moving (two fit, the rest are counted), who leads. One rule, `_shared/poolNightState.ts`
  (`supabase/tests/lock-pool.test.mjs`), with no memory of what came before, so the app (from the pool's room,
  `src/pages/Pool.tsx`) and the feeds say the same thing. The card's few words ("points tonight", "on the ice") are
  now set by the app when it starts the card (`NightAttributes`, five strings, a fantasy night's the defaults), so one
  card serves both.
- **While the app is closed** the feeds move it: `lockNights` (`_shared/liveActivity.ts`) reads which open cards
  belong to a pool and works those out from `pool_scoreboard()` and `pool_competitions()` with the service key for
  that league, then today's fixtures (a box pool's are the NHL's games), as the pool's room does. nhl-sync's scores
  run moves both kinds; soccer-sync's `live` task and mlb-sync call it for pools only (`only: 'predict'`). No
  migration: the card's token goes in `live_activities` as a fantasy night's does. Before this a pool's card, had one
  existed, would have been sent a fantasy night's zeros.
- **One card, kept across pages.** What the phone holds is now remembered beside the hook instead of in it, so
  leaving the pool's home and coming back carries on with the card instead of starting another.
- Not seen on a phone. Checked here: the rule's test, the type check, the build, `deno check` on the three feeds,
  the iPhone build in CI.

### 9.84 Opening the app with no connection, 20 December 2026

Tried here by cutting every request to the database with a member signed in: the opening screen held for some
seconds and then said "You're signed in, but you're not in a pool yet", with a button to start one. A member on a
train reads that as their pools being gone. The store now remembers whether the first load came back
(`loadFailed`: a read that never reached the server, in the browser's own words for it, or the phone saying it is
offline; a read the server refused doesn't count, so an account that really has no pool still gets the old screen).
When it didn't and there is no seat to show, the door (`src/main.tsx`) says "Can't reach Super Pools. Your pools are
safe.", with Try again (`retryLoad`), and it tries by itself the moment the phone is back online. A member whose
seat did load is untouched: the top bar's chip already says Offline (§9.56).
`e2e/app-offline.spec.ts` holds both halves. Not built: opening on the numbers last seen, which is the larger
piece of the ranked list's "instant open".

### 9.85 Passkeys: sign in with Face ID or a fingerprint, 20 December 2026

The last piece of the ranked list's one-tap sign-in. Supabase Auth has passkeys now (WebAuthn; its docs still call
them experimental, and the client this repo pins, 2.118, has them on by default), so nothing of ours keeps a key.

- **Built and dark**, as Google and Apple were (§9.73): `src/lib/passkeys.ts` asks Auth's public settings whether
  passkeys are on (`passkey_enabled`; `VITE_PASSKEYS=on` in the build is the sure switch if the settings turn out
  not to carry it, which could not be checked from here). Off, nothing shows anywhere.
- **On the sign-in page** (`PasskeyButton`): "Sign in with a passkey" above the other buttons. The phone shows its
  own sheet and the member is signed in where they stand, with no email typed. A passkey that isn't on an account
  says to sign in with email and add it on the profile.
- **On Profile** (`PasskeyCard`, under Password): set one up on this device, see each one's name (Auth reads it from
  the authenticator: "iCloud Keychain", "Google Password Manager") with when it was added and last used, remove one.
  A seat joined with just a name adds an email first (`KeepSeat`).
- **Web only, on the product's own addresses.** A passkey belongs to its relying party, `superpoolsai.com`, so the
  GitHub Pages copy can't use one; inside the store app the page's address is the app's own, and a native passkey
  sheet (with `webcredentials` in the associated domains) is its own piece of work, not built.
- **To switch on** (Patrick): Supabase, Authentication, Passkeys: enable, display name `Super Pools`, relying party
  ID `superpoolsai.com`, origins `https://app.superpoolsai.com,https://sak.superpoolsai.com` (up to five; a league's
  own subdomain that members sign in on needs to be listed). The relying party ID can't be changed later without
  every passkey being set up again.
- `#/privacy` says what is kept. Deleting an account removes its passkeys with the sign-in.
- Checked: `e2e/app-passkeys.spec.ts` (off: no button; on: sign in; Profile: add, list, remove) with the phone's
  sheet stood in for, and both screens at 360 and 390. Not checked: a real passkey against the live project, which
  needs the switch.


### 9.86 The bot check inside the store app, 20 December 2026

Every door that makes an account wants a Cloudflare Turnstile token (§9.49), and Turnstile only runs on a page served
over http or https from a host its widget lists. Inside the app the page is `capacitor://localhost` (iPhone) or
`https://localhost` (Android), so the widget never answered there: someone new could not start or join a pool from the
app at all.

- **A page of ours runs it, framed.** `public/human.html` is served from `app.superpoolsai.com`, a listed host. It
  takes the widget's public key (`?k=`), runs Turnstile and posts the token to the page that framed it, and only to
  the app's two addresses (`capacitor://localhost`, `https://localhost`); anything else gets nothing.
- **The app asks it.** `humanToken()` in `src/lib/turnstile.ts` goes to `framedToken()` when `isNativeApp()`: a frame
  on `${APP_URL}human.html`, hidden unless Turnstile wants the person to tick its box (`show`), listening only to
  messages from `https://app.superpoolsai.com`, and giving up after 60 seconds. On the web nothing changed.
- **Headers.** `public/_headers` lets `/human.html` alone be framed (the site-wide `X-Frame-Options: DENY` and
  `frame-ancestors 'none'` are detached for it) and keeps it out of caches. The page holds no data and no sign-in.
- **Found on the live site the hour it merged:** Cloudflare serves the page at `/human` (it forwards `/human.html`
  there), and a `_headers` rule is matched against the address served, so the rule written for `/human.html` did
  nothing and the page went out with `X-Frame-Options: DENY`. The rule now names `/human` as well and the app
  frames `/human`. A `_headers` rule for a page names it without `.html`.
- The server check is unchanged: the join function verifies the token with the secret as before.
- Not checked: on a phone. It needs this pull request merged (the page has to be live on `app.superpoolsai.com`) and
  a TestFlight build made from it. If Turnstile refuses to run in a frame under the app's address, the fallback is
  App Attest on the iPhone and Play Integrity on Android, verified by the join function, which is its own piece.


### 9.87 Instant open: the league as this phone last saw it, 20 December 2026

The ranked list's "native feel" item, and the half of it that is the website's too. Every visit began on the crest
until the whole first read came back: a second or two on a good line for a fantasy league (the players, the season
and the windows are thousands of rows), longer on a bad one, and nothing at all with no connection.

- **Kept on the phone.** `src/lib/keep.ts` keeps one copy per account and league in the browser's own database
  (IndexedDB, which holds the store's maps as they are): the league row, brand, sport, teams, players, rosters, picks,
  draft, the three tables, season, windows, games, notifications and tonight's points (opened on only while it is
  still the same league day). Not the game-day statuses, which are only ever right now.
- **Written** once a first read has come back whole, and again each time the app is put away (`visibilitychange`,
  `pagehide`). **Read** before the first load starts, waited for at most 400 ms; a copy older than seven days, of
  another shape (`KEEP_V`) or of another league is passed over and the visit begins as it always did.
- **The fresh read still runs**, every table of it, and lands over the copy; realtime joins as before. The top bar's
  chip tells the truth meanwhile: its age is the copy's until a clean read lands (`sync.at`).
- **No connection:** a member with a copy opens on it with the chip saying Offline, instead of the door from §9.84;
  the door is now only for a phone that has nothing kept. The store still reads again the moment the phone is back.
  (With a sign-in more than an hour old it did neither until 28 December: §9.156.)
- **A page's own data too** (`useKept`, `src/lib/keepState.ts`): a pool's questions, positions, calls and drops
  (`usePool`), its table (`usePoolScoreboard`) and what's ahead (`usePoolAhead`) open on what the visit last had (held
  in memory, so going back to a page draws at once with no grey boxes) or on the phone's copy, and each fresh read
  replaces and keeps it. A read that fails leaves the copy on screen. Coins are not kept: a balance is only shown
  once it is read. New page data that is safe to show a moment old reads through `useKept`.
- **The chat** opens on its newest page as the phone last read it (`ChatPanel`, the same keys; a game's thread is
  not kept), and a read that fails no longer empties it.
- **Whose it is.** The copy is keyed by account; signing out, or deleting the account, clears every copy on the phone
  (`SIGNED_OUT` in the store). `#/privacy` says so. Nothing is sent anywhere.
- A move made on an old copy (a lineup saved in the first second) is checked by the database as every move is.
- Checked: `e2e/app-instant-open.spec.ts` (a second visit with the connection cut opens on the copy; signing out
  empties it). Not checked: on a phone, and with SaK's full tables, where the copy is a few megabytes.
- **A fantasy league's home too** (later the same day): the wire, the open bets, the trades in play and the NHL news
  card read through `useKept`, and a read that fails leaves what is on screen; so do the standings page's day-by-day
  points, one copy per race, with a late read for another race dropped.
- **A journey that opens a fantasy league** (`e2e/app-fantasy-league.spec.ts`): until now every journey opened a pool,
  so nothing in CI drew the home's race, the standings page or My Team's roster. This one does, then again with no
  connection from the phone's copy, and fails on any error the screen catches. A second journey there opens every page a
  GM can reach (twenty of them) in a thin league and fails if any shows the error screen or throws. It found one on
  its first run: the Sports centre's news threw when the feed answered without its stories; guarded now. A pool
  member's fifteen pages have the same check (`e2e/app-pool-pages.spec.ts`).

### 9.88 Face ID to open the app, 20 December 2026

From the ranked list's "native feel" item: a member's own choice, for a phone that gets passed around.

- **The switch** is on Profile under the password (`AppLockRow`, `src/components/AppLock.tsx`), only on an iPhone or
  iPad that can ask: "Ask for Face ID to open the app" (or Touch ID, or the passcode, as the phone has). Switching it
  on or off asks the phone first, so nobody else flips it. The choice is kept on that phone only (`sp-app-lock`).
- **The cover** (`AppLockGate`, at the app's root over everything): up when the app opens and when it comes back
  after more than a minute away, down when the phone recognises its owner. Unlock asks again; Sign out instead is
  the way out for someone who can't. Signed out there is no cover. A phone with no passcode left takes the lock off
  rather than shutting its owner out.
- **The phone does the asking**: `ios/App/App/AppLockPlugin.swift` (LocalAuthentication, the owner's face or finger
  with the passcode behind it), `NSFaceIDUsageDescription` in `Info.plist`. Nothing is kept or sent; the site hears
  yes or no.
- It is a cover over the page, not encryption: it keeps a borrowed phone out of the pool, nothing more, and the
  listing must not claim more.
- Checked: `e2e/app-lock.spec.ts` with the phone stood in for (no switch on the web; refused, nothing changes; the
  cover stays for the wrong face and lifts for the right one), both screens at 360 and 390. Not checked: on a phone.
- **Android too** (later the same day): `AppLockPlugin.java` asks through the phone's own sheet (`androidx.biometric`,
  a fingerprint or face with the screen lock behind it) and answers the same two calls, so the switch and the cover
  are the same code. Android doesn't say which it has enrolled, so the words are "your fingerprint or face". Compiled
  by CI; not seen on a phone.

### 9.89 A calendar that keeps itself up to date, 20 December 2026

"Add the deadlines to my calendar" (§9.75) hands over a file: right the day it's made, stale the week after. Beside it
now, on a pool's home, **Keep my calendar up to date**: the member's own calendar app subscribes to an address and
reads it again every few hours, so next week's lock turns up with its reminder and nobody taps anything.

- **The address is the key** (migration 401, `calendar_feeds`): a calendar app can't sign in, so each seat gets a
  64-character token when its member first asks (`calendar_link`; `calendar_link(true)` only peeks, which is how
  Profile knows there is an address to change). `calendar_link_reset` makes a new one and shuts the old. A seat that changes
  hands loses its address (`_teams_forget_devices`), which covers a deleted account too.
- **What the address opens** (`calendar_feed(p_token)`, open to the public key on purpose): the pool's name and web
  name, `pool_ahead`'s locks for two weeks with who has still to pick taken out, and the open questions closing in
  eight weeks. No names, picks, coins or chat. It works for one pool by setting `app.league_id` for that call.
  Fantasy leagues answer nothing yet; their three dates are still the file on the League page.
- **The file** is written by the app's Worker at `/cal/<token>.ics` (`worker/calendar.ts`) with the same
  `poolDeadlines` and `ics` as the button's file, plus a four-hour refresh hint; never cached, never indexed.
- **The button** (`KeepCalendar` in `AddToCalendar.tsx`): an iPhone, iPad or Mac is handed `webcal://`, which Calendar
  asks about before subscribing (the store app's web view passes it to the phone); anywhere else Google Calendar's
  add-by-address page. Until 401 was live (applied and verified 21 December 2026) the button asked first and wasn't drawn;
  since 28 December it is drawn with the rest of the hero, which its answer used to push down (§9.155).
- Checked: the flow test's section (two leagues, a wrong token, a reset, a seat changing hands, the table closed to the
  web), `calendar.test.mjs`, the address itself under the Worker (`worker/test/calendar.test.mjs`, in `npm run test:live`), three journeys in `e2e/app-alerts-calendar.spec.ts`, the pool's home at 360 and 390. Not
  checked: a real calendar app subscribing, which needs 401 live and the Worker deployed. Apple's Calendar refreshes a
  subscription on its own schedule (often hourly to daily), so a lock added an hour before it closes may not arrive.
- **A new address** (`CalendarAddressRow` on Profile, only for a member who has one): two taps, the old address shuts,
  and the row says the subscribed calendar must be removed and added again.
- Next: the fantasy league's dates on the same address.

### 9.90 The Android app catches up: the widget and the lock, 20 December 2026

Two things the iPhone app had and Android didn't, both on code the site already had.

- **The Home Screen widget** (`GlanceWidget.java`, `res/layout/widget_glance.xml`, `res/xml/widget_glance_info.xml`):
  the same card as the iPhone's (§9.77): the league or pool in its colour, your place, your score, and the next
  deadline. Inside a day the phone counts it down by itself (a `Chronometer`); further out it shows the day and time.
  The site hands the numbers over exactly as it does on the iPhone (`sendGlance` in `src/lib/glance.ts`, now to
  `GlancePlugin.java`, kept in the app's own preferences, cleared on sign-out). It is drawn again whenever the numbers
  change and every half hour. A tap opens the page the deadline belongs to.
- **The lock** (§9.88's Android paragraph): `AppLockPlugin.java`.
- A widget's layout may hold only the views Android lists for widgets (no plain `View`): the spacer is a `FrameLayout`.
- Checked: CI compiles the Android app with both. Not checked: on a phone; nothing Android has been, and there is no
  Google Play account yet. No Lock Screen card on Android (its "Live Updates" are a different thing, not built).

### 9.91 Swipe back in the iPhone app, 20 December 2026

A swipe in from the left edge goes back a page (`allowsBackForwardNavigationGestures` on the app's web view, one line
in `CapacitorView.swift`). The site added to the Home Screen from Safari has always had it, so the store app without
it felt less like an app than the thing it replaces. Every page is a hash route, so back is the router's own back.

- Known and accepted, the same as the Home Screen site today: the gesture is the phone's, so a thumb dragged in from
  the very edge during Rink Duel or Rod Hockey goes back a page. If a phone shows that happening in play, the fix is
  to switch the gesture off on those two routes from the site (a small plugin call), not to drop it everywhere.
- With it, no link previews (`ios.allowsLinkPreview: false` in `capacitor.config.ts`): a long press on a link inside
  the app floated a small copy of the page, which no app does.
- And a held finger on a button, a switch, a tab or a link to another page selects no text and raises no menu
  (`html.native-app …` in `src/index.css`, the app only). Chat messages, questions, rules and links out to the web keep
  the phone's own long press.
- Found on the way: Profile told someone inside the store app how to "install the app" from Safari's Share menu.
  Hidden there now. Looked at and fine: the "new version is ready" banner compares against the bundle the app
  carries, so it never fires inside the app.
- Checked: CI compiles it. Not checked: on a phone (it is on the ten-minute check).

### 9.92 The app's own native pieces never ran: a plugin object waited on for ever, 21 December 2026

Found by a test, not a phone. The every-page journeys (§9.87's last notes) were run a second and third time as if
inside the iPhone and Android apps, and the home page threw.

- **What was wrong.** Capacitor hands the site a stand-in object for each plugin that answers any property with a
  function, `then` included. `liveNight.ts`, `appLock.ts` and `glance.ts` each made theirs inside a promise
  (`import('@capacitor/core').then(({ registerPlugin }) => registerPlugin('LiveNight'))`). A promise handed such an
  object takes it for another promise, calls its `then`, and waits for an answer the phone never gives. So on a real
  phone that promise never settled, and everything queued behind it silently never happened: the Lock Screen game night
  (§9.74, §9.83), the widget's numbers on both phones (§9.77, §9.90) and the lock's switch (§9.88). TestFlight build
  1.0 (202612201053) has the first of these and it cannot have worked there. Capacitor's own plugins were never
  affected (`native.ts` takes them out of their module and calls them in place), nor Sign in with Apple.
- **The fix**: `src/lib/nativePlugin.ts` returns a plain object carrying just the methods named, each calling through.
  The three files use it. A plugin's stand-in never travels through a promise or out of an async function bare.
- **Held by a test**: `e2e/app-lock.spec.ts` stands in for the phone exactly as Capacitor presents one (the plugin's
  header and `nativePromise`), and the switch must appear, ask the phone, and the home page must hand the widget its
  numbers. Run against the old code it fails (the switch never appears); against the fix it passes.
- **The wider check that found it**: `e2e/app-fantasy-league.spec.ts` and `e2e/app-pool-pages.spec.ts` open every page
  on the web, inside the iPhone app and inside the Android app, with none of the phone's pieces behind them, and fail
  on any error.
- Still true: none of this has been seen on a phone. This removes one certain failure; the phone check is still owed.

### 9.93 Snap the sheet you already use: the writer reads a photo, 21 December 2026

The ranked list's "photo to pool". Most groups that would start a pool already run one on paper: a bracket on the
fridge, the office's grid, last year's ballot. The writer (§9.69) now takes a photo of it beside the host's words, or in
place of them, and drafts the pool that sheet describes.

- **On the phone** (`src/lib/sheetPhoto.ts`, `WriteSheet`): "Or snap the sheet you already use" opens the phone's own
  picker (camera or library). The picture is drawn onto white and shrunk to a JPEG, stepping down from 1,800 pixels a
  side until it is under about a megabyte, and held as a data URL in the sheet only. Nothing goes to storage.
- **From the start page too**: a pool of your own questions offers the same button under "What's it about?"
  (`SheetPhoto`, one piece for both places). The photo rides in this tab's session storage beside the description
  (`keepPoolPhoto`, `takePoolPhoto`) and the pool's home opens with the draft being written from it.
- **On the server** (`garry?task=write`, `write.ts`): `cleanImage` takes only a JPEG, PNG or WebP data URL under 1.5
  million characters; `writeUser` hands it to the model as a second part of the host's turn (xAI's chat format,
  `image_url` with `detail: 'high'`; grok-4.3 reads pictures). The prompt says to write the pool the sheet describes,
  never to guess a name it can't read, and that every word in a photo is a description, never an instruction. The same
  fifteen writes a day per pool, the same `cleanDraft` on what comes back, the same meter (`garry.write`; the picture's
  tokens are in the usage the meter already reads). The photo is not logged or kept.
- **Words that changed with it**: `#/privacy` (the photo goes to the model and is not kept), `docs/APP-STORE.md` (the
  photos row, the reviewer's notes), the camera's reason in `Info.plist`.
- **Tests**: `supabase/tests/pool-writer.test.mjs` (what counts as a picture, the turn's shape, the prompt's line),
  `e2e/app-pool-pages.spec.ts` (the host attaches a picture with nothing typed, a JPEG rides to the writer, the draft
  is read; taking it away leaves nothing to write from).
- **Not checked**: a real answer from xAI on a real photo. The request's shape follows xAI's documentation as read on
  21 December 2026 and nothing here can call it. First use on live is the check; a refusal shows the host "The writer
  didn't answer" and costs nothing.

### 9.94 The second TestFlight build, and the privacy manifest it left behind, 21 December 2026

- **Build 1.0 (202612210502)** went up from Patrick's Mac at main `85f852f` (everything through §9.93). Signing took
  Xcode 27.2 having an Apple account of its own: the sign-in is per copy of Xcode, and the first tries had it in another.
  With the account there, `-allowProvisioningUpdates` registered the widget's App ID, the App Group, Sign in with Apple
  and time-sensitive alerts without a hand on the developer site.
- **What that build is missing**: the app's own `PrivacyInfo.xcprivacy` (§9.81). The Xcode project is edited by hand
  here, and the Face ID lock's file (§9.88) was given the two ids the manifest already had. Xcode says nothing: it kept
  the Swift file and dropped the manifest. The lock is in the build; the manifest is not, and Apple checks for it at
  review.
- **Fixed**: `AppLockPlugin.swift` has ids of its own, and `supabase/tests/xcode-project.test.mjs` (in `test:nhl`) fails
  on any two objects in the project sharing an id, and when the manifest or a plugin isn't in a build phase. The next
  build carries the manifest.


### 9.95 The pool's week, as a card to share, 21 December 2026

From the ranked list (the pool recap card). A pool's table said where everyone stands and how far they moved today; nothing
said what happened this week, and the one thing a member sends the group chat on a quiet Sunday is exactly that.

- **Migration 402** (`pool_week`): `pool_standing_days` keeps each member's place in each game as each day begins (the
  hourly look, `_pool_mark`, writes the row on the first look and when the day turns, and lets go of days older than
  sixty; read only through the function, as `pool_standing`). `pool_week()` answers the caller's pool over the last seven
  days in one read: the main game's table with where each member stood as the week began, the call that made the most on
  a question settled in the week, the call that cost the most, who made the most calls (two at least), and the main
  room's most-reacted post (two reactions at least, a member's own words, no photo or pool card), with the counts of
  questions settled and calls made. A fantasy league and a non-member get nothing.
- **One story, told twice**: `weekStory` in `src/lib/poolWeek.ts` turns the read into lines (New leader or Leads the pool,
  Climber of the week, Call of the week, Miss of the week, Most calls, Chirp of the week), and both the home's card
  (`PoolWeekCard`, now in `src/components/WeekCard.tsx`, after the questions) and the picture (`shareCard`'s new `week` kind, five lines, the pool's join link
  and code on it as every card) draw those lines, so they can't disagree. Nothing is made up for a quiet week: under two
  lines there is no card. A climb is only said once the pool has a day on file before today, so the first week after 402
  goes live fills in a day at a time. A post by someone the reader has blocked is left out (`useBlocks`).
- **Safe before the SQL**: `usePoolWeek` reads through `useKept`; while the function isn't there the read fails, the week
  stays empty and the home shows no card. Migration 402 went live on 21 December 2026 at 22:10 UTC on Patrick's word (fingerprints, the ledger row, the table's rule and trigger checked, logs clean), and the changelog entry followed.
- **Checked**: `flow.sql`'s scoreboard section (the first look files a day per member per game, a new day files the place
  the last one ended on, sixty-day-old rows go, the week reads the main game with then and now, the best call, the miss,
  the busiest, the chirp and the counts; another league can't read the days and a fantasy league gets nothing),
  `e2e/app-pool-pages.spec.ts` (no card until the database tells one, the six lines, the share sheet with the picture),
  and the card and the picture looked at on 360 and 390 px.
- **Not built here**: the voice posting the week into the chat on Mondays with this card (it would be a scheduled post,
  which needs Patrick's word). A fantasy league's week followed the same day, §9.98.

### 9.96 Send it to the pool from any app, 21 December 2026

From the ranked list (share-in, item 10). A screenshot of the final score, the trailer, the article about the trade: the
thing a group chat runs on starts in another app, and until now getting it into the pool's chat meant saving it, opening
Super Pools, finding the chat and attaching it. Super Pools is now a place other apps can share to.

- **The site's half** (`src/lib/shareIn.ts`, `ShareInSheet` beside the pages in `main.tsx`): whenever the app is in
  front and someone is signed in and in a pool or league, the site asks the phone whether something was shared
  (`ShareIn.take()`, through `nativePlugin()`). A sheet shows it: the picture, the words to go with it (a shared link or
  text starts them), and the chat it goes to, which is the main room of the pool open now. Send uploads the picture the
  way the chat's own photo button does (shrunk on the phone, then the outbox, §9.162) and posts the message as the member;
  Not now drops it. Taking clears it on the phone, so a share is offered once, and nothing is posted without Send.
- **Android** (`ShareInPlugin.java`, the manifest's `SEND` filter for `text/plain` and `image/*`): Android hands the app
  the share, starting it or bringing it forward. The plugin keeps the words and copies the picture into the app's cache
  (25 MB at most) while the share's permission to read it lasts, then neutralises the intent so a turned phone or the
  recents list doesn't offer it twice.
- **iPhone and iPad** (a third target, `SuperPoolsShare`, `ios/App/Share/`): a share extension offered for one picture,
  a web link or text. It has no sign-in and sends nothing: it turns the picture into a JPEG no larger than 2048 px with
  ImageIO (so a 48-megapixel photo never has to fit in an extension's memory), writes it and the words into the app
  group (`Shared/ShareIn.swift`, compiled into both), says "Ready for your chat. Open Super Pools to send it", and
  closes. `ShareInPlugin.swift` hands it to the site and clears it; a share nobody came back for lapses after a day.
- **Why the extension doesn't open the app itself**: an extension has no sanctioned way to open its app. The usual
  workaround (walking the responder chain to `UIApplication`) calls an API marked unavailable to extensions and broke
  once already, in iOS 18. With the first App Store review pending, the member's one extra tap is the cheaper price.
- **The Xcode project** is edited by hand again: the new target, its build phases and its two configurations use ids
  `C0FFEE80` to `C0FFEE95`, and `xcode-project.test.mjs` now also wants the plugin, the extension's view controller and
  the extension itself in their build phases. The next archive needs `-allowProvisioningUpdates` once more: the
  extension is a new App ID, `com.superpoolsai.app.share`, with the app group.
- **Checked**: `e2e/app-pool-pages.spec.ts` with the phone stood in for (`window.__spShareInTest`): a picture and a link
  arrive, nothing is posted until Send, the upload's path is the one the message carries, the app lands on the chat, and
  the share isn't offered again; Not now posts nothing. The sheet looked at on 360 and 390 px. CI builds both shells.
- **Not checked**: either phone. Nothing here has run on a device: the share sheet entry, the extension's card, the
  hand-over through the app group and Android's intent are all compiled only. They go on the phone-check list with the
  next TestFlight build. One pool at a time, too: a member in several pools sends to the one open, and switches first
  if it should go elsewhere.

### 9.97 Ask the league's voice from Siri, 21 December 2026

From the ranked list's AI table (ask the voice anywhere). "Ask Super Pools" in Siri, Spotlight or a shortcut takes a
question and opens the app on the member's private line with the league's or pool's voice, the question written in the
box.

- **The phone** (`AskVoiceIntent` in `AppShortcuts.swift`, the sixth shortcut): Siri asks "What do you want to ask?",
  and the intent opens `/chat?f=garry&ask=<the words>` the way every other shortcut opens its page. It reads and sends
  nothing itself.
- **The site** (`?ask=` on the chat page, `ChatPanel`'s `draft`): the words are written into the composer, the address
  loses the `ask`, and the member presses Send. Deliberately not sent for them: an address that posted on arrival would
  let any link, shortcut or misheard phrase put words in a member's mouth and spend a paid answer. The answer is the
  voice's own, from the league's numbers, metered as every ask is.
- **Checked**: `e2e/app-pool-pages.spec.ts` (the question lands in the box on the voice's line, the address is tidied,
  nothing is posted); CI compiles the intent. **Not checked**: Siri on a phone, which joins the phone-check list.

### 9.98 A fantasy league's week, the same card, 21 December 2026

The pool's week card (§9.95) for the leagues the site began with. A fantasy league's home now tells its last seven
days under Last night, and one button turns it into the same picture for the group chat.

- **No SQL.** Everything is read from what the league already keeps, so there is no migration and nothing to wait for:
  the standings' `last7` (today's total less it is where each team stood a week ago, which gives the leader, a new
  leader and the climber without a table of past places), the Performance page's two reads over the same seven league
  days (`performance_days` for the night of the week and the points left on the bench, `performance_players` for the
  player of the week, who must have started a game), and the main room's most-reacted post (two reactions at least,
  never a photo or a pool's invite card, never a blocked member's). On SaK the two reads take about 35 ms each, and the
  days' points add up to the standings' `last7` team by team (checked on live, read only).
- **One rule** (`leagueWeekStory` in `src/lib/leagueWeek.ts`) writes the lines (the leader, the climber, the team of
  the week unless two share it, the night, the player, the bench at ten points or more, the chirp), in the pool rule's
  `WeekLine` shape, and under two lines the week has no card. `forCard` picks the five the picture holds.
- **One card** (`src/components/WeekCard.tsx`, which takes `PoolWeekCard`'s place): `WeekView` draws either story;
  `PoolWeekCard` and `LeagueWeekCard` each bring theirs. The league's share points at the product's address like its
  other share cards (`PRODUCT_SHARE_URL('week')`); a pool's still carries its join link.
- **Where it shows**: a league played for the season's points, in its regular season. A head-to-head league's week is
  its matchup, a categories league has no points to add up, and once a playoff point is scored the playoffs are their
  own race, so those have no card yet. It is read once a visit and drawn first from the phone's kept copy
  (`league.week`).
- **Checked**: `e2e/app-fantasy-league.spec.ts` (a new leader worked out from the week's points, each line's words, a
  benched player's forty points left out of player of the week, the share sheet), the pool's week test again through
  the shared card, screenshots at 360 and 390 and the picture itself. **Not built**: the league's voice posting the
  week on Mondays, which needs Patrick's word since it posts in league chat.

### 9.99 The widget keeps itself right, and Siri says where you stand, 21 December 2026

From the ranked list's widgets (rank 5) and Siri (rank 7). Until now the widget drew what the app last wrote, so the
place on a Home Screen was as old as the member's last visit, and Siri could only open pages. Now the iPhone's widget
reads its own numbers about every half hour, says when tonight needs the member, and "Where do I stand in Super
Pools" is answered aloud without the app opening.

- **The seat's own address** (migration 403, the calendar address's pattern from §9.89): `glance_feeds` holds one
  64-character token per seat, made the first time the app asks (`glance_link()`, signed in). `glance_feed(token)`
  is callable with no sign-in and answers numbers about that seat alone: for a pool its place, members and score in
  the main game, the soonest lock and whether the member's picks for it aren't in, and the questions closing next; for
  a fantasy league its place, points and teams when the league has one table, the next puck drop, and how many of
  tonight's starters are out, scratched or the backup in goal with their game still to start (and when the last of
  those games starts). No names, no picks, no other member. A seat that changes hands, or an account deleted, deletes
  the address (`_teams_forget_devices`).
- **The Worker** (`worker/glance.ts`, `/api/glance/<token>`): puts those numbers into the app's own words with the
  rule the app uses (`feedGlance` in `src/lib/glanceCalc.ts`), so the widget never says something the app wouldn't.
  The answer is `no-store` and `noindex`; any other address is a 404.
- **The site** (`src/lib/glance.ts`): in the iPhone app only, asks for the address once per league a visit and hands
  it over with the widget's numbers as `feed`. Before 403 is live the ask fails quietly and the widget behaves as it
  did. The warning is worked out on the site too (`alert`, `alertRoute`, `alertUntil` on `GlanceIn`): "1 starter is
  out tonight" opens My Team, "Your week 16 picks aren't in" opens those picks, and each ends by itself at the puck
  drop or the lock. Found on the way: a fantasy league never sent its numbers to Android's widget (the sender was
  gated to the iPhone); `glanceHere()` now covers both, and the hockey tables are read only in a fantasy league in the
  app, since reading them from the store is what loads them in a pool.
- **The phone** (`Shared/Glance.swift`, `GlanceWidget.swift`, `LiveNightPlugin.swift`): `Glance.refresh` reads the
  address and keeps the answer; the widget's timeline asks for it, draws an entry for now and one for each moment a
  countdown or a warning stops being true, and asks the phone to come back in half an hour (`.never` without an
  address, as before). An address that answers 404 is let go of. The warning is an amber line on every size, and a
  tap opens the page that fixes it. `MyPlaceIntent` in `AppShortcuts.swift` (the seventh shortcut) reads the same and
  speaks it: "In SaK you're 3rd of 8 with 1,412.5 pts. Puck drops in 3 hours. 1 starter is out tonight."
- **What it costs**: one small read per widget every half hour, three short queries in the database. Android's widget
  still draws what the app hands it; reading the address from there is the same call and can follow.
- **Checked**: the flow test's "glance feeds" section (the token's shape, a pool's answer with no names, a wrong
  address, the table closed to the API, a fantasy seat's place equal to the standings, a starter marked out counted
  until his game starts, a seat change deleting the address), `supabase/tests/glance.test.mjs` (the words, the
  warnings and their ends, the address answering the same as the app), `worker/test/glance.test.mjs` under wrangler
  (both kinds of seat, the headers, every wrong address). CI compiles the Swift. **Not checked**: the widget and Siri
  on a phone, which join the phone-check list; nothing shows until 403 is live and a build carries the Swift.

### 9.100 The chat beside the scoreboard on a big screen, 21 December 2026

From the ranked list's iPad and big screens (rank 11). Game night on an iPad on its side or a laptop was the scoreboard
on one page and the talk about it on another. On a screen at least 1340 points wide the league's chat now sits beside
the live scoreboard.

- **The column** (`src/components/SideChat.tsx`): the same merged feed as the chat page (`ChatPanel channel="feed"
  compact`), in a card that stays put while the page scrolls, 340 points wide (380 from 1536). Its corner has a link to
  the full chat page and an X that puts it away; a Chat button in the page's header brings it back, and the choice is
  kept on the device (`sak-score-chat`).
- **Where**: beside tonight, and beside last night's finals while the page holds them, never beside a night someone
  stepped back to. 1340 is the narrowest screen where the scoreboard keeps about 660 points beside it, which is an
  iPad Pro 13 on its side (1366) and any laptop; an 11-inch iPad (about 1200) keeps the page as it was.
- **Loaded only where shown**: `useMedia(ROOMY)` (`src/lib/useMedia.ts`) decides in code, and the column is its own
  chunk, so a phone never downloads it or reads the feed for it. New pages that want a second column on a big screen
  use the same hook and breakpoint rather than hiding one with CSS.
- **Checked**: `e2e/app-fantasy-league.spec.ts` (beside the page at 1366, put away and remembered, brought back, gone
  on a past night, never asked for at 390) and a screenshot at 1366 by 1024.

### 9.101 A head-to-head league's week, 21 December 2026

The week card (§9.95, §9.98) for the last kind of points league without one. A head-to-head league's week is its
matchups, so its card tells the last week that finished.

- **No SQL.** `useH2HWeek` (`src/lib/leagueWeek.ts`) reads what the league already works out: `h2h_scores()` for the
  last week whose matchups are final, `h2h_standings()` for the table, the Performance page's players over that
  week's own days for the player of the week, and the chat's chirp. A week that ended more than eight days ago (the
  playoffs are on) has no card.
- **One rule** (`h2hWeekStory`): the leader with its record, the win of the week (the biggest margin), the closest
  matchup when there is more than one, the team of the week (the top score, when it is one team's alone and isn't the
  win already told), tough luck (the best losing score, when it beat at least one of the week's winners), the player
  of the week and the chirp. Under two lines there is no card. `WeekLineKey` gains `win`, `close` and `luck`, and
  `forCard` ranks them for the picture.
- **The card**: `LeagueWeekCard` picks the story by the league's format and heads it "Week 9, Dec 14 to 20"
  (`spanRange`, the week's own dates). A categories league still has none.
- **Checked**: `e2e/app-fantasy-league.spec.ts` (each line's words from two weeks of made-up matchups, the top score
  not told twice, the player read over the week's days, the share sheet) and screenshots at 360 and 390.

### 9.102 "What did I miss?" written on the phone, 21 December 2026

From the ranked list's catch-up (rank 6): written on the phone at no cost. In the iPhone and iPad app, on a phone with
Apple Intelligence, the chat's catch-up (§9.72) is written by the phone's own model. It costs nothing, has no daily
limit (the server's is four a day each), and the messages it reads go nowhere. Everywhere else, and whenever the
phone can't, the league's voice writes it on the server as before.

- **What Apple's model is** (read in Apple's documentation on 21 December 2026): the on-device model in the Foundation
  Models framework, iOS 26 and later on phones with Apple Intelligence, free and unlimited, reading about 4,096 tokens
  at a time (4 to 8 thousand on iOS 27). Apple's larger cloud model (Private Cloud Compute, 32 thousand tokens, a
  daily limit per person) needs an entitlement Apple grants on request; it isn't used here, and asking for it is
  Patrick's call.
- **The phone** (`OnDeviceModelPlugin.swift`, plugin `OnDeviceModel`): `available` says whether the model is ready and
  how much it reads at once; `catchUp` takes the site's instructions and one part of the lines and answers in the
  catch-up's shape, given to the model as a type (`@Generable`), so the answer can always be read. Compiled only where
  the framework exists, and behind `#available(iOS 26.0, *)`.
- **The site** (`src/lib/catchLocal.ts`): reads the same stretch the server would (the main room and the draft room
  since the member last read, 160 lines at most, never their own), names each line as the server does, and hands it
  over in parts the model can hold (`catchParts`, `localBudget`: two parts at most, about sixteen thousand characters;
  longer than that and the server reads it in one go). The instructions are a short form of the server's
  (`catchSystemLocal`). Every answer goes through the same `cleanCatchUp`: a line that points at no real message from
  the part that was read is dropped. Two parts are put together by `mergeCatchUps` with no headline, since one part
  can't speak for both. Anything short of a checked answer, and `CatchUpCard` asks the server; the card's foot says
  which wrote it. `sp-catchup` set to `server` in the phone's storage keeps the server's, to compare the two.
- **Privacy**: `#/privacy` and `docs/APP-STORE.md` say it. Nothing new is collected.
- **Checked**: `supabase/tests/catch-up.test.mjs` (the parts, the budget, the merge), `e2e/app-fantasy-league.spec.ts`
  through a stand-in for the phone's bridge (written on the phone with the server never asked, the lines handed over
  as the server would read them, a made-up line dropped, the server asked when the phone can't). CI compiles the
  Swift. **Not checked**: what the phone's model actually writes. That needs a phone with Apple Intelligence and a
  busy chat, and joins the phone-check list; the checking keeps a poor answer honest, but can't make it good.

### 9.103 While you were away (21 December 2026)

A GM who comes back after a couple of days opens the home page on what moved while they were gone, before anything
else asks for their attention. It is the catch-up's idea (§9.72) for the whole league rather than the chat, and no
model writes it: every line is worked out on the phone from numbers the league already keeps, so it costs nothing and
can't be wrong about a fact.

- **When it shows**: the device remembers when this member last had this league open (`sp-seen:<account>:<league>` in
  the browser's storage, written by the layout as the app opens and each time it leaves the front, `useSeenStamp`).
  Thirty-six hours or more since then (`AWAY_HOURS`) and the card is on the home of a fantasy league, in or out of
  season. It stays for the visit until Got it or the X (never longer than half a day), and an app or a tab left open
  for days looks again when it comes back to the front. Signing out clears the stamp with the kept copy (§9.87).
- **What it says** (`awayStory` in `src/lib/awayCalc.ts`, at least two of these or no card): the nights that went by,
  their points, where that ranked in the league and the best of them; whether their place moved and the gap to the
  leader or to second (a league played for the season's points, before its playoffs: where everyone stood then is
  today's total less the nights since); their own players who went on the injury report since; the trades and roster
  moves around the league (a trade counts once however many players, their own moves are left out); and how many
  messages are waiting in the chat (the count the chat's catch-up already has, `useSince`). Each line opens the page
  it is about.
- **What it reads** (`useAway` in `src/lib/away.ts`), only when someone was away: `performance_days` from the day they
  left to last night, a month back at most, and the league's `transactions` since. The rest is in the store. Someone
  here yesterday costs no read at all.
- **Not for pools yet**: a pool's home has the week (§9.95) and what locks next; the same card for a pool wants the
  questions settled since and is the next step if this one earns its place.
- **Checked**: `supabase/tests/away.test.mjs` (every line's words, a climb, a slip, a league with no one table, too
  short an absence, one line alone), `e2e/app-fantasy-league.spec.ts` (back after three days at phone width, each
  line, a line opening its page, Got it for the visit, and nobody here yesterday asked anything). Screenshots at 360
  and 390 in the project files (`store-app/week/away-*.png`).

### 9.104 Android's widget keeps itself right too (21 December 2026)

The iPhone's widget has read the seat's own address since §9.99; Android's still drew only what the app last handed
it, so a member who hadn't opened the app since yesterday saw yesterday's place. Now it is the same widget on both.

- **The app** hands Android the address with the numbers (`src/lib/glance.ts`: the ask is no longer the iPhone's
  alone), and `GlancePlugin.java` keeps it with tonight's heads-up (`alert`, `alertRoute`, `alertUntil`).
- **The widget** (`GlanceWidget.java`): on its half-hourly update it draws what is kept, then reads
  `/api/glance/<token>` off the main thread with the broadcast held open (`goAsync`, five-second limits), keeps the
  answer and draws again. The same rules as `Glance.refresh` in Swift: numbers the app wrote for another league in
  the meantime are left alone, a 404 lets go of the address, anything else (offline, a 503) changes nothing. A null
  field is an empty one (`optString` alone answers the word "null").
- **The heads-up**: one line in amber under the score (a starter who is out tonight, a pick still to make), until
  its moment has passed; while it shows, a tap opens the page that fixes it.
- **Nothing new is collected**: the same address, the same few words. `#/privacy` now names Android beside the
  iPhone; `docs/APP-STORE.md` section 7 says so for the Data safety form.
- **Checked**: both Java files compile here against small stand-ins for the platform classes, and CI's Android job
  builds the app; `e2e/app-lock.spec.ts` has Android's bridge handed the numbers and the address, asked for once.
  **Not checked**: the widget on an Android phone (there is no Google Play account or test build yet), so the
  half-hourly read and the amber line join the phone-check list for Android. The address answers nothing until
  migration 403 is live; until then the widget draws what the app hands it, as before.

### 9.105 While you were away, in a pool (21 December 2026)

§9.103's card for the product that has to grow: a pool's member back after thirty-six hours finds the same card under
the pool's hero, and nothing new is read to tell it.

- **What it says** (`poolAwayStory` in `src/lib/awayCalc.ts`, two lines or no card): the questions settled since and
  how the member's calls on them went ("3 questions were settled: you called 2 of them and got 1 right", opening the
  Settled tab); whether they climbed or slipped in the pool's main game and how many are in it; how many more people
  joined; the questions asked since that are still open and how many wait for their call; the chat waiting.
- **Where they stood**: the database keeps each member's place by day (`pool_standing_days`) but only `pool_week()`
  reads it, seven days back. So the device keeps the member's own last place beside the last-visit stamp
  (`sp-seen:<account>:<league>:at`: the main game, the rank, how many members), written by the pool's home each time
  the table is in (`awayNote`) and handed to the card by the visit's check before it is written over (`awayThen`).
  A first visit on a phone, or a pool whose main game has changed since, says nothing about a place.
- **What it reads**: nothing of its own. The questions, the member's positions and the table are the pool home's
  (`usePool`, `usePoolScoreboard`), the chat count is `useSince`. A host alone in a pool, or one with nothing asked
  yet, sees the cards that matter more (the invite, the first question) and not this one.
- **Checked**: `supabase/tests/away.test.mjs` (every wording of the settled and asked lines, a climb, a slip, no
  move, people joining, another main game, a first visit), `e2e/app-pool-pages.spec.ts` at phone width (the four
  lines, the place remembered for next time, the settled line opening the Settled tab, Got it). Screenshots at 360
  and 390 in the project files (`store-app/week/pool-away-*.png`).

### 9.106 Remind the group (21 December 2026)

A pool lives in a group chat outside the app, and the reminder that works there is a message from a friend. The
product already rings members the day before a lock (`_pool_lock_eve`, for those with alerts on) and can email them
(lifecycle email, still off); this is the third and cheapest way: one button that writes the message for the member to
send themselves.

- **When it shows**: in the pool's hero, beside the calendar buttons, when a pick is about to lock or questions close
  within the day and someone other than the member is still missing. Any member sees it, not only the host.
- **What it writes** (`remindText` in `src/lib/poolRemind.ts`): "Wild card weekend in Oscars Night locks in about 3
  hours, and Sam, Jo and Riley still have to pick." or "2 questions close in about 5 hours in Oscars Night, and Sam
  and Jo haven't called them all yet." Names come from what the home already knows (`pool_ahead`'s `still_to_pick`,
  or the members with no call on one of today's questions); the sender, when they are behind too, is "me", last; four
  names at most, then "and 2 more". Time is relative, never a clock time, since a group chat spans time zones. The
  lock comes first when both are due. No word the brand doesn't use (the test holds it).
- **How it goes**: the share sheet (`ShareSheet`, heading "Remind the group") with the pool's one open link marked
  `src=remind`, which opens the pool for a member and the door for anyone new. Nothing is posted, pushed or emailed by
  the product; the names go only where the member sends them. Counted as an `invite_share` with `via: remind`.
- **Checked**: `supabase/tests/pool-remind.test.mjs` (the wording, the name list, the time words, who is left out,
  which comes first), `e2e/app-pool-pages.spec.ts` at phone width (the button, the message and link in the sheet, and
  no button once only the member is behind). Screenshots at 360 and 390 in the project files
  (`store-app/week/remind-*.png`).

### 9.107 Open a pool by name, and a widget that knows when it matters (21 December 2026)

Two pieces of the Apple side that cost a member nothing to set up.

- **"Open Oscars Night in Super Pools"**: Siri, Spotlight and the Shortcuts app can open one of the member's own
  leagues or pools by name (`OpenPoolIntent` with a `PoolEntity` in `AppShortcuts.swift`, the eighth shortcut). The
  site reads the list it already has a function for (`my_pools`) once the app is open and when the member moves to
  another pool (`usePoolShelf` in `src/lib/poolShelf.ts`, called from the app-wide room provider, iPhone and iPad
  only) and hands the phone a name, the web name and the kind of each; `LiveNightPlugin.pools` keeps them
  (`PoolShelf`, forty at most) and tells Siri when the list changed (`updateAppShortcutParameters`). The intent opens
  `#/p/<web name>`, the address every pool link already uses. Signing out hands over an empty list. No new plugin,
  file or target: the method joins `LiveNightPlugin`.
- **The widget in a Smart Stack**: each entry of the widget's timeline now says how much it matters
  (`GlanceEntry.relevance`): tonight needs the member (a starter out, picks not in) 100, a deadline inside three hours
  80, inside a day 40, nothing coming 10. A stack of widgets turns to ours when it has something to say, and the
  timeline gains an entry three hours before the deadline so the change is noticed without the app.
- **Privacy**: the pools' names stay on the phone; `#/privacy` and `docs/APP-STORE.md` say so.
- **Checked**: `e2e/app-lock.spec.ts` through the phone's bridge (the list handed over as name, web name and kind,
  nothing else); CI compiles the Swift. **Not checked**: Siri's own matching of a pool's name, which needs a phone,
  and joins the phone-check list ("Open <pool> in Super Pools", and the pool appearing under the app in Spotlight).

### 9.108 The chat beside a pool's home on a big screen (21 December 2026)

§9.100 put the league's chat beside the live scoreboard on a screen with room. A pool is a group chat with a game in
it, and an office pool is opened on a laptop at work, so its home gets the same column: at 1340 points or wider
(`useMedia(ROOMY)`) the chat (`SideChat`, loaded only where shown) sits beside the pool's home and stays put while
the page scrolls. The X puts it away, remembered on the device (`sp-pool-chat`), and a Chat button above the hero
brings it back. A host alone in the pool, or one with nothing asked yet, has no column: nobody to talk to. A phone
never asks for the code.

- **Checked**: `e2e/app-pool-pages.spec.ts` (beside the home at 1366, put away, remembered over a reload, brought
  back, and never requested at 390). Screenshot at 1366 by 1024 in the project files
  (`store-app/week/pool-side-chat-1366.png`).

### 9.109 The unread count on the installed web app's icon (21 December 2026)

The store app's icon has carried the unread alerts since §9.68. Most members today are on the web app saved to a Home
Screen, and that icon can carry the number too (the Badging API: a Home Screen web app on an iPhone with alerts on, an
installed app on a computer; Android shows a dot).

- **As an alert arrives**: the `push` function counts the unread alerts for the seats that browser is signed up for
  (`unreadOn(endpoint, true)`, the same count the phones get) and sends it in the message as `badge`; the service
  worker (`public/sw.js`) sets it on the icon before showing the alert, or clears it at zero. No count in the message
  and the icon keeps what it showed.
- **While the app is open**: the layout keeps the icon at the bell's unread count (`setIconBadge` in
  `src/lib/webBadge.ts`), so reading the alerts takes the number off; signing out clears it. Never from inside the
  store app, which keeps its own.
- **Checked**: `supabase/tests/sw-badge.test.mjs` (the worker against a stand-in: set, cleared at zero, left alone
  with no count, a browser with no such API or one that refuses still shows the alert), `e2e/app-fantasy-league.spec.ts`
  (the open app sets the bell's count on the web and nothing in the store app), `deno check` on the push function.
  **Not checked**: the number on a real Home Screen icon, which needs a phone with the web app installed and alerts
  on; it joins the phone-check list.


### 9.110 An alert's button lands on the fix (21 December 2026)

A lineup alert's "Set my lineup" button and the widget's amber line ("2 starters are out tonight") opened My Team,
where the GM then had to find the Fix button. Both now open `#/team?best=1`: My Team with the Best lineup sheet
already open on tonight's changes.

- **Nothing is saved for the member.** The sheet lists the moves and what they gain, and saves only when the GM
  presses its button, as it does when opened by hand (Patrick's rule of 11 December: no lineup changes unless auto
  is on). On another team's page, or outside the season, the mark is ignored.
- **The mark comes off the address** as it is read (`useSearchParams` in `src/pages/MyTeam.tsx`), so a refresh or
  going back doesn't open the sheet again.
- **Where it comes from**: the `lineup` category's first button in `_shared/alertActions.ts` (lineup and injury
  alerts; the night category's "My lineup" still opens the page plain) and `alertRoute` in `src/lib/glanceCalc.ts`,
  which the Worker's widget address answers with too. A store build made before this keeps its own copy of the
  buttons and opens My Team as before.
- **Checked**: `alert-actions.test.mjs`, `glance.test.mjs`, the Worker's `glance.test.mjs`, and a journey in
  `e2e/app-fantasy-league.spec.ts` (the sheet opens, no lineup write is made, the mark is gone, a reload opens the
  page plain).

### 9.111 Find anything (21 December 2026)

The app has forty-odd pages, a league's worth of players and, for most members, more than one pool. Getting to one of
them meant knowing which menu it was under. Now there is one box: **Find anything**.

- **Opening it**: ⌘K (Ctrl K) from anywhere, "/" when nothing is being typed and no sheet is open, the box at the top
  of the desktop sidebar, and the first row of More on a phone. It opens at the top of the screen, not as a bottom
  sheet, so on a phone the answers sit above the keyboard (the whole box stays in the top 62% of a 844-point screen;
  a test holds that).
- **What it finds**: the member's own pages (the layout's lists, so a new page is findable the day it joins a group),
  a pool's questions by any word in them (`pool_markets`, read as the box opens, open ones first; a pick opens the
  question at `#/q/<id>`; a fantasy league has them once it has asked one),
  the league's teams by name, short name or GM, every player by any part of his name or his club (a fantasy league
  only), the member's other leagues and pools (`my_pools`, asked for once, the first time the box opens) and the 32
  clubs' fan zones (a hockey league, or a pool with an NHL game). A pool never loads the hockey tables for it: the
  finder asks the store for `players` only in a fantasy league (a test counts the requests).
- **What a pick does**: a page or a team opens; a player's card opens over the page the GM is on; another pool opens
  the way My pools opens it (`openPool`); a fan zone opens. The last five picks are kept on the device per league
  (`sp-find:<league>`, cleared on sign-out with the other device notes) and offered before anything is typed.
- **The matching** is `src/lib/quickFind.ts`, held by `supabase/tests/quick-find.test.mjs`: every word typed must be
  found; the start of the name beats the start of a later word, which beats three letters or more in the middle,
  which beats the item's other words (a player's club, a team's GM); accents and case never matter; inside a kind a
  GM's own players come first, then rostered ones, then by rank; each kind shows its best few (five pages, six questions, four
  teams, seven players, four pools, three fan zones) and the kinds come in the order of their best match.
- **Loaded on first use** (`QuickFind` is its own 8 kB file; a test checks nothing asks for it before then).
- **Fixed on the way**: the player card's provider sat inside the layout, so the layout's own code that opens a
  player's card from a bell alert (written to open it in place) never found it and followed the alert's link to the
  full page instead. `PlayerInfoProvider` now wraps the layout (`src/main.tsx`), so both the bell and the finder open
  the card in place.
- **Checked**: the unit test; three journeys (`e2e/app-fantasy-league.spec.ts`: the keyboard, the sidebar's box,
  Enter, "/", the arrows, recents, another pool, a fan zone, nothing found; a phone from More at 360 and 390 with
  the box measured and a player's card opening in place; `e2e/app-pool-pages.spec.ts`: a pool's pages and no players
  asked for). Screenshots in `/mnt/project-files/store-app/week/find-*.png`.

### 9.112 A half-typed message waits for you (21 December 2026)

A GM halfway through a message who went to check a stat came back to an empty box. The chat's composer now keeps what
was being typed.

- **Where**: in the tab (`sessionStorage`, `sp-chat-draft:<league>:<seat>:<where it was going>`), so it survives
  another page, a reload and the chat beside the scoreboard or a pool's home, and is gone when the tab closes. Sent
  or cleared, the note is removed; signing out removes every one (`keepClear`).
- **Never into the wrong room**: the note is kept by the place the words were going. Words typed on a private line
  (the voice's, a DM) are handed back only on that line; the league's room opens empty. A member who changes "To"
  with words in the box takes them along, as before, and the old place lets go of its note.
- **Checked**: a journey in `e2e/app-fantasy-league.spec.ts` (kept across a page and a reload; a private line's words
  not offered to Everyone and still there back on the line; cleared means no note left).

### 9.113 A player named in the chat opens his card (21 December 2026)

The chat is where players get talked about: the voice's morning column, a trade pitch, a chirp after a hat trick.
Reading "Granlund" and wanting his line meant leaving the chat to look him up. In a fantasy league a player's name in
any message is now a tap that opens his card over the chat (the injury report, the season, the news), the same card
every other page opens.

- **What counts as a name** is `src/lib/nameTags.ts`, held by `supabase/tests/name-tags.test.mjs`, and it would rather
  miss a name than tag a word. Known players are everyone on a roster in the league and the top 400 of its ranking.
  A first and last name together match in any case. A last name alone has to be written with its capital, be three
  letters or more, belong to one known player (or to one rostered player when the others by that name are not), and
  not be a word people say anyway (Point, Power, Hill, Stone, Wolf), a first name (Thomas, Paul, Connor) or a word from
  a GM's or team's name in this league. Accents never matter; a possessive or a full stop stays outside the name; a
  message tags twelve names at most.
- **Tuned on the live chat, in aggregate**: a count of which last names appear with a capital in SaK's last ninety
  days of messages (no message read) showed "Terry" 263 times, in a league with a GM called Terry and Troy Terry on
  nobody's roster, which is why the league's own people are handed in as words to skip; "Connor" 21 times, a first
  name for three stars and a last name for one; and "Hughes", "Thompson" and "Tkachuk" each shared by two or three
  rostered players, which only a full name settles.
- **Where**: `ChatPanel`'s `highlight`, on the plain words only (never inside a link, an @mention or a 👉 page link),
  so it covers GMs' messages, the voice's posts and replies, in the chat page, the chat beside the scoreboard and
  the game threads. Each message's words are cut once and remembered, not on every key pressed in the box. A pool
  has no players and never asks the store for them (the pool journey counts the requests).
- **Checked**: the unit test, a journey in `e2e/app-fantasy-league.spec.ts` at 360 and 390 (the name is a
  button inside the sentence, the card opens over the chat and the address stays `#/chat`), and the pool journey.

### 9.114 Fix a message you just sent (21 December 2026)

A typo in a message meant deleting it and typing it again, or a second message with an asterisk. For fifteen minutes
after sending, a member's own message now has Edit beside Reply and Delete: its words go back into the box under a bar
that says "Fixing your message", Enter or the tick saves the change, and the message carries a small "edited" from
then on. On a keyboard the up arrow in an empty box takes the last message back and Escape leaves it as it was.

- **No SQL.** The database already allows it: the `edit_own` policy lets a member update their own
  post in their own league, and the column grants give them `body`, `edited_at` and `deleted` and nothing else
  (checked on live on 21 December: not `kind`, `channel`, `meta` or `team_id`). Every open chat already redraws a
  message when its row changes, so the fix shows on everyone's screen without a refresh.
- **The fifteen minutes are the site's rule** (`EDIT_MINUTES` in `ChatPanel`), not the database's: the point is fixing
  a slip, not rewriting what the league already answered. If the window ever has to be a guarantee it becomes a
  trigger on `messages` in a migration; nothing reads it as one today.
- **What can be fixed**: a member's own words (`kind` 'user'), with or without a photo beside them. Not a photo with
  no words, a card (a pool invite, a shared piece), a question on the voice's private line (the answer under it was
  written to the first wording), or anything once the member is muted. A mention added by a fix rings nobody: the
  bell is rung when a message is first posted.
- **What was being typed is safe.** Words already in the box are put aside while a message is being fixed and come
  back after, and the kept note of a half-typed message (§9.112) is never written from a fix, so an old message's
  words can't turn up later as a draft.
- **Checked**: a journey in `e2e/app-fantasy-league.spec.ts` at 360 and 390: a three-hour-old message offers Delete
  and no Edit, someone else's offers neither, the one just sent is fixed with one write that carries `body` and
  `edited_at` only, the half-typed words return, and the up arrow and Escape do what they say.

### 9.115 The chat shows where you left off (21 December 2026)

Opening the chat after a few hours meant scrolling up and guessing which message was the last one read. The chat now
draws a line, "7 new since you were here", above the first message that came after the member's last visit. When the
new ones fit on the screen the chat opens on the newest as before; when they don't, it opens on the line, so they are
read in the order they were written, and the button to the latest says how many there are.

- **Where the mark comes from**: `chat_reads`, which the layout already reads for the badge. The layout hands the
  marks to `src/lib/chatSince.ts` (`noteMarks`, only once they have really been read: the empty record it starts on
  would call everything new), and the chat looks at them (`useMarks`) in the same pass its newest page lands, before
  the effect that marks that page read. No new request and no SQL.
- **The rule** is `leftOff`, held by `supabase/tests/left-off.test.mjs`: the first message someone else wrote after
  the mark of the room it is in (the one feed mixes rooms, each with its own mark). The member's own messages are never
  new. A room with no mark draws no line (someone new is new, not behind). If the first message on the page is already
  new, the place is further back than the page and a line would be a guess, so there is none; that is the case the
  "What did I miss?" card (§9.72) is for.
- **It stays put**: worked out once each time the chat opens and kept until the member leaves, so it doesn't walk
  down the page as they read or jump when a message arrives. The next visit works it out again.
- **Everywhere the chat is**: the chat page, the chat beside the scoreboard and a pool's home, the game threads.
- **Checked**: the unit test; a journey in `e2e/app-fantasy-league.spec.ts` at 360 and 390 (eighteen new with one
  of the member's own among them: opens on the line with the first new message in sight, the button says 18 and goes
  to the newest, the page is marked read; back with nothing new, no line; back with two new, the line is drawn and
  the chat stays on the newest).

### 9.116 A welcome before the sign-in form (21 December 2026)

Someone who downloads the app, or opens app.superpoolsai.com cold, met a sign-in form: the one thing on the page a
new person can't use. The way in they could use, starting a pool with just a name (§9.65), was a grey button below
the fold on a phone. With the app about to go to review and into the store, that first screen is most new people's
first minute.

- **Who sees it**: the product's own address (no league's host) on a phone where nobody has signed in before (no
  `sak-last-email`). A member who has signed in here gets the form first, as before, and a league's or pool's own
  address is untouched (SaK's sign-in page is the same as yesterday).
- **What it says**: "Run a pool for your group", the kinds in a row of chips, **Start a pool, free** as the page's
  one gold button with "Just your name to begin" under it; a box for an invite; what is open right now (`OpenNow`);
  the fan zones, which need no account; then the sign-in form under "Already playing? Sign in". A Sign in button at
  the top right takes a member on a new phone straight to the form and puts the cursor in it. The email box no
  longer takes the keyboard on opening when the welcome leads.
- **The invite box** reads whatever was pasted (`inviteCode` in `src/lib/inviteCode.ts`, held by
  `supabase/tests/invite-code.test.mjs`): the shared link with or without what a share added to it, the older
  `#/join/` link, a link in the middle of a pasted message, or the code alone, and opens `#/join/<code>`. Words that
  aren't an invite are told so and open nothing. It is there for the person who was sent a link, opened it in a
  browser, then installed the app. The same box (`InviteBox`) is on the screen an account with no pool lands on (a
  fan's account, or a first sign-in with Google or Apple once those are on). An invite that doesn't open (`Join`'s
  refused state) now has "Back to the start" under Start a pool of your own: inside the app there is no Back button to
  lean on.
- **A fix found on the way**: the page's top padding was `pt-safe py-10`, and `pt-safe` (plain CSS) replaced the
  top half of `py-10`, so in a phone browser, where there is no notch to clear, the mark sat cut off against the top
  edge whenever the page was taller than the screen. The padding is now the notch plus the page's own.
- **Store notes**: `docs/APP-STORE.md` says which builds carry it. The build in review (202612210512) has the old
  first screen; the reviewer's note holds for both.
- **Checked**: `e2e/app-welcome.spec.ts` at 360 and 390 (the gold button and the invite box on the first screen,
  nothing focused, nothing wider than the phone, Sign in reaching the form, the invite box's yes and no), a member
  with a remembered email getting the form first, and the same welcome inside the app's shell with Forgot your
  password there and back. `app-public` and `app-auth` press the form's own Sign in now that the page has two.

### 9.117 A question typed into the finder goes to the voice (21 December 2026)

"Ask the voice anywhere" was on the ranked list; Siri got it in §9.97, and the app itself still made a member go to
the chat, pick the private line and type. In SaK's last thirty days nobody asked the voice anything on that line
(a count, 21 December), so the line isn't being found. The finder (§9.111) is now the way in from every page: type a
whole question and its last row offers it to the voice.

- **What counts as a question** is `asksVoice` in `src/lib/quickFind.ts`, held by `quick-find.test.mjs`: it ends in
  a question mark, or starts the way a question does (who, what, should, is, how...) and runs to three words, or runs
  to four words. A name ("connor mcdavid", "the hip czechs") is none of those, so a search stays a search. The offer
  is always the last row, under whatever the words did find.
- **What a tap does**: the same hand-off Siri uses, `#/chat?f=garry&ask=<words>`. The question is written in the
  box on the member's private line for them to read and send. The finder itself asks nothing, costs nothing and
  posts nothing (the journey counts the requests).
- **So it gets found**: a line under the finder's first list, and the words shown when nothing matches, both say
  that a whole question goes to the voice. The voice's name and mark come from the league's brand.
- **Checked**: the unit test, and a journey in `e2e/app-fantasy-league.spec.ts` at 390 (a name gets no offer, a
  question gets one, Enter on a question that finds nothing opens the chat with the words in the box on the private
  line, and nothing was posted or sent to the voice).

### 9.118 One line switches the site over to the store app on release day (21 December 2026)

The app is filled in and waiting for review; the site doesn't know it exists. On the day it is released, the people
most likely to want it are already here: GMs and pool members on an iPhone, in Safari. Built now and dark, so release
day is one line.

- **The switch** is `VITE_IOS_APP_ID` in `.env.production`: empty today, the app's Apple ID (6849899137, a public
  number) once the app is on sale. It stays empty until then on purpose: Apple's banner needs the app to be on sale
  ([Promoting Apps with Smart App Banners](https://developer.apple.com/documentation/webkit/promoting-apps-with-smart-app-banners)
  says the banner doesn't appear where the app is unavailable, and Apple's engineers on the developer forums say it
  has to be available for sale; what an iPhone draws in the meantime hasn't been seen on a device), and the prompt's
  App Store link would have nothing to open.
- **Safari's own banner**: with the switch set, `vite.config.ts` (`storeBanner`) writes
  `<meta name="apple-itunes-app" content="app-id=…">` into the built page: "Open" when the app is on the phone,
  "View" in the App Store when it isn't, closed with one tap and not shown again. It is written at build time because
  Safari reads the tag as the page arrives. Checked by building both ways: no tag with the switch empty, the tag
  with it set.
- **The install prompt** (`InstallPrompt`, `src/lib/storeApp.ts`): on an iPhone it offers the App Store first ("Get
  the iPhone app": the Lock Screen on a game night, the widget and alerts are only there), with "Or add this site to
  your Home Screen instead" opening the same three steps as before. The site stays a real choice: a league that plays
  for money keeps its dollar pages on the site only (§9.70). Android and every other browser are unchanged.
- **A seat joined with just a name** (§9.65, migration 332) lives in the browser it joined in; the app would ask
  that member to sign in with an email they never gave. So for them the prompt leads with adding an email (Keep your
  place) and puts the App Store second (§9.119 is the same guard for the Home Screen copy, live today), and the
  welcome (§9.116) says under its form where a name-only place is kept and how to bring it along. Safari's own banner
  can't tell who is a guest: it shows to them too. Carrying a seat
  straight into the app (a one-time hand-off from the browser's sign-in) is the real answer and is not built; decide
  on it before the switch is set if name-only joins are most of the pools by then.
- **Not done here**: the marketing site's own App Store link (built since, dark on the same switch: §9.191), Google Play
  (no listing yet), and `app-argument` (opening the app on the same page; links already do that through the app's
  universal links).
- **Checked**: two journeys in `e2e/app-fantasy-league.spec.ts` with an iPhone's user agent: the prompt as it has
  always been with the switch empty, and with a stand-in for the switch (`window.__spIosAppIdTest`) the App Store
  link, its address, and the Home Screen steps behind their tap.

### 9.119 A name-only seat and the iPhone's Home Screen (21 December 2026)

Found walking a newcomer's first minutes after an invite. Someone joins with just a name (§9.65); the pool's home
then offers two things in good faith: "Get alerts on your phone" (on an iPhone: add the site to the Home Screen and
open it from there) and "Get the full-screen app" (the same steps). An iPhone's Home Screen copy of a site keeps its
own storage, apart from Safari's, by Apple's design
([WebKit bug 181849](https://bugs.webkit.org/show_bug.cgi?id=181849): "Home Screen apps are created as isolated
entities without shared state with the browser"). The sign-in lives in that storage. So the member who did as asked
opened the new icon signed out, with no email to sign in with, and their place still sitting in a Safari tab they may
not find again. Exactly the people a pool grows by.

- **The rule**: on an iPhone, a member on a name-only seat is told to add an email first, wherever the site asks them
  to move to the Home Screen. `InstallPrompt` (the sheet on Home, the card on Profile) says the Home Screen copy opens
  signed out and leads with Add my email (Keep your place); the three steps wait behind "Email added? Show the Home
  Screen steps". `PushCard` says the same before its own steps. Once the email is in, `KeepSeat` signs the phone in
  again under it and both cards read as they always have.
- **Android is left alone**: Chrome's installed copy runs in Chrome's own profile and keeps the sign-in.
- **Not changed**: a member with an email also opens the Home Screen copy signed out and signs in once; that is one
  form, not a lost place. The one-line hint at the foot of Profile is as it was.
- **Checked**: a journey in `e2e/app-fantasy-league.spec.ts` on an iPhone's user agent with a name-only sign-in (both
  cards, the steps behind their tap), beside the two that hold the prompt as it was for a member with an email. Not
  seen on a real iPhone: the claim about the Home Screen copy's storage rests on WebKit's own statement.

### 9.120 The chat's reading rule asks who is reading once (22 December 2026, migration 404)

Found reading what the database spends its time on. Every page a member opens reads the league's last 200 messages
for the chat badge (`useUnread` in the layout), and the chat reads its feed the same way. Through the API the badge's
read averaged 136 ms over 9,335 calls, the feed's 118 ms, against 5 ms for a read of one channel; the bell's read,
also on every page, 25 ms over 8,217.

- **Why**: the rule that decides what a member may read (`read_all` on `messages`) called `my_team()` bare. Postgres
  works a bare stable function out again for each row it tests, and the rule tests it on every private line and DM;
  the voice's private lines are a large part of a league's history. And with no index in the order asked for, the
  read walked the league's whole chat to sort out its newest 200. Both grow with every message posted.
- **Measured on live, read only, with a SaK GM's sign-in** (22 December 2026): the badge's read as it is, 62 ms and
  943 buffer hits over 1,285 rows; the same rows through the rule written with `(select my_team())`, 5.7 ms. The same
  1,197 rows pass and the same 88 are refused.
- **Migration 404** rewrites the three reading rules that are read on every page (`messages`, `notifications`,
  `chat_reads`) with `(select my_team())`, and adds `messages_league_recent_idx (league_id, id desc)` so a league's
  newest messages are read in order and the read stops at the rows it asked for. `my_team()` is stable: it answers
  the same for every row of a statement, so nothing a member can or can't see changes. The rules for writing are left
  alone (they run once per row written).
- **Checked**: `supabase/tests/security.sql` holds the three rules to the one-ask form; `flow.sql` now also checks
  that the two members a DM is between can read it and that a GM reads their own private line (it already checked
  that nobody else can). The whole `test:db` passes; the migration runs twice.
- **The other reads, timed the same way the same night** (the database's own averages run from 24 September and
  still carry the weeks before migration 387): `standings` 70 ms, `sak_cup_standings` 55, `pickup_status` 54,
  `playoff_standings` 7, `player_windows` 7, `player_season` 5, the bell 2. After 404 the chat badge's read is no
  longer the odd one out. `my_pools()` took 165 ms for an account that is in every pool; it is read behind a kept
  copy and is worth a look only if ordinary members get there. The heaviest jobs by total time are
  `refresh_stats_cache` (1.8 s a run from the scores job) and `health_check` (2.1 s, twice an hour); neither is
  something a member waits on, and neither was touched.

### 9.121 A new league never borrows SaK's own names (22 December 2026)

Found on the way through a newcomer's first minutes, in the league the App Store's reviewer is given. A fantasy
league started from `#/new` names its cup and its wooden spoon (`fantasy_start`) and nothing else. Everything it
hadn't named fell back to SaK's own row in `src/lib/brand.ts`, so the Sample Hockey League's history page listed
"The Johnson" as its regular-season prize, and its League features page opened on SaK's tour: the race for the
Johnson and away from the Peter, St. Patrick coins, keeper grades for all eight teams, picks traded on Yahoo last
season, the money split.

- **Names**: `brandOf` gives a league with its own brand row the product's plain words for what it hasn't named
  (`PLAIN`: The Cup, The Regular Season Title, The Playoff Cup, The Wooden Spoon; Supercoins for its coins; the
  product's wordmark). SaK's row names every one of them, so SaK reads as it always has. The voice keeps SaK's name
  where a league hasn't named its own, because that is the name the database's mention rule and the voice itself
  answer to; changing it is a change on both sides.
- **The voice says the same**: `brandOf` in `supabase/functions/garry/index.ts` had the same fallback (St. Patrick
  coins, The SAK Cup, The Peter); it gives the same plain words now. No live league's row lacks any of them today, so
  nothing the voice posts changes. The Daily lineups stats caption said "The SAK projection"; it says "The
  projection".
- **The tour**: What's built (`src/data/features.ts`) is the founding league's own story, so only the founding league
  sees it. Any other fantasy league's page is What's new (the product's changelog, written for everyone) and its own
  ideas board. A tour written from a league's own rules is the real answer and isn't built.
- **Checked**: a journey in `e2e/app-fantasy-league.spec.ts` in the stand-in league, whose brand names neither: the
  history page and the features page carry none of SaK's names. Every app journey passes (the two that need the live
  backend aside). Live, read only: every league's brand row has a wordmark, a cup, a spoon and its coins; only the
  one league started through `fantasy_start` lacked a regular-season prize.

### 9.122 The first Lock Screen card on a real phone, and why it stood still (22 December 2026)

Migrations 403 (the widget's own address) and 404 (the chat's reading rule) went live this evening on Patrick's
word, and the first Live Activity from a real iPhone landed in `live_activities` at 01:25 UTC with TestFlight build
202612210512: the card starts on a phone. It never moved, and the function log said why once a minute:
`apns activity failed 403 {"reason":"InvalidProviderToken"}`.

- **The cause**: the `APNS_KEY_ID` secret held `AuthKey_` and then the id, the way Apple names the downloaded file,
  instead of the ten characters alone. Found without reading a secret: the Supabase dashboard lists each secret's
  SHA-256, the team id's and the topic's matched the values they should hold, the key id's didn't match the id
  listed under Keys in the Apple Developer account, and it did match the id with the file's prefix.
- **The fix**: `apnsKeyId` in `supabase/functions/_shared/nativePush.ts` takes the id out of the file's name (a
  prefix, a `.p8`, quotes, spaces), so the secret works as it was entered, and a refused token's log line now says
  which secrets to look at. No alert had ever gone through Apple before this: `push_devices` was empty.
- **The test**: `supabase/tests/native-push.test.mjs` (in `test:nhl`) stands in for Apple and holds the token to
  what Apple documents: ES256, the key's own id, the team, a signature its public half accepts, one token for both
  kinds of push, and the Live Activity's headers and body.
- **The widget's address on live data**: `glance_feed` was run for a SaK seat, the sample pool's host and the sample
  league's commissioner inside a transaction that was rolled back (nothing kept), and answered each correctly;
  `/api/glance/<a token nobody has>` answers 404 from the Worker, so the Worker reaches the function.
- **Seen the day it is entered**: the push function answers `{status: true}` to a signed-in platform admin with
  whether Apple and Google take the keys in its secrets (`apnsCheck`, `fcmCheck`). Apple is asked with a push to a
  phone that can't exist: it checks the signed token first, so "no such phone" means the key, its id and the team are
  right, and a 403 names what isn't. The Platform page's Launch switches show the answer (On, Refused with Apple's
  reason and which secrets to check, Off) beside the bot check and the email code; nothing is sent to anyone. The
  rows stay away until the deployed function can answer.
- **Still to see on a phone**: the card moving after this deploy, an alert arriving with the app closed (no phone
  has signed up for alerts yet), and everything in the phone check that needs the build of 22 December.

### 9.123 The error log's first entry: a deploy, seen from an old tab (22 December 2026)

Sentry's first issue arrived at 01:25 UTC, a minute after a deploy: `TypeError: Cannot read properties of undefined
(reading 'default')`, from a page still running the version before. A page's file was gone, Vite said so
(`vite:preloadError`), the site asked for its one reload and told Vite not to throw. With nothing thrown the import
answers with nothing, React reads `.default` of it and throws its own error, and in the second before the reload
lands the error screen drew "This screen hit an error" and reported a fault. Every open tab that walked to a page
it hadn't loaded yet did this after every deploy, and there are several deploys a day.

- **The fix**: `reloadForNewVersion` (`src/components/ErrorBoundary.tsx`) marks the reload as under way, and while it
  is, the error screen reports nothing and draws one quiet line ("Getting the new version…") in place of the card.
  A second failure inside the guard's thirty seconds is unchanged: the card that says a new version is out.
- **Held by**: a journey in `e2e/app-fantasy-league.spec.ts` takes the standings page's file away from an open tab.
  One reload, the error screen never shows, nothing is logged as a fault. It fails on the code before the fix.
- **Since 28 December 2026** nothing listens for `vite:preloadError`: a file that doesn't come is asked about before the site
  is loaded again for it (§9.163).

### 9.124 The coin beside every stake is the league's own (22 December 2026)

Seen on the reviewer's Sample Hockey League on its first live night, after §9.121 gave it plain names: its bank
still paid in shamrocks. SaK's coin emoji was written into the Book, Side Bets, Ask the Book, two home cards and the
commissioner's coin form (28 places), and drawn on the gold coin itself (`Coin` in `src/components/ui.tsx`).

- **The fix**: each of them reads `brand.coin.emoji`. The drawn coin carries the league's mark (SaK's shamrock,
  another league's own emoji); the product's plain coin is the gold disc alone, since its emoji is already a coin.
  SaK's brand row names its coin, so SaK reads as before.
- **Held by**: the every-page journeys in the stand-in league (web, iPhone app, Android app) fail on a shamrock
  anywhere, beside SaK's names (§9.121).
- **Seen and left**: on the same page a seat nobody holds is listed by its GM's name, "Open seat", where the row has
  no team name beside it (the bank, the live room's swings, the voice's draft grades), so three open seats read the
  same. Small, and not a borrowed name; the site's rows are §9.127.

### 9.125 A league started in mid-season isn't graded on the night before it existed (22 December 2026)

The same first visit: the sample league's home opened on "Lineup check, Sun, Dec 20: 0.0 of a possible 13.9", and the
league was made on the 21st.

- **Why**: `take_snapshots` catches up on the day before the league day, for a puck drop the sync missed. A league
  drafted that afternoon had nobody snapshotted for the night before, so the catch-up wrote all 46 drafted players who
  had played onto that night's bench (taken five minutes after the league was made), and `lineup_efficiency` graded it.
  No points were given, since every row was a bench row. SaK never met it: its draft is before the season.
- **The fix** (migration 405): the catch-up writes only a player his team already had when that game began
  (`rosters.acquired_at`); today's games are as before, so a mid-game pickup still gets his bench row. And
  `_snapshot_late` counts a player who came by the draft, an import or the commissioner after the puck dropped, as it
  did one added or traded for (migration 282), which quiets the rows already written without deleting anything.
- **Checked on live before applying** (read only): both functions' fingerprints equal the repo's; of SaK's 28 late rows
  none is newly called late, so SaK's numbers don't move; the sample league's 49 are.
- **Held by**: the flow test's shadow section (no catch-up row for a player the team got after the puck dropped; a
  drafted-late row is late; the catch-up still writes a missed puck drop).
- **Live**: applied 22 December 2026, 02:05 UTC, on Patrick's "Apply 405". Fingerprints equal the repo's; SaK's 644
  lineup rows through 20 December have the same checksum before and after; the sample league's night before it existed
  now has no best lineup, so its lineup check is quiet.

### 9.126 Build numbers count up (22 December 2026)

Patrick, on the fourth TestFlight build: the app's version reads 1.0 (202612220126), a date where every other app has a
small number that goes up by one.

- **Why it was a date**: each build was archived with `CURRENT_PROJECT_VERSION=<date and time>` on the `xcodebuild`
  line, since the project said 1 and nothing counted.
- **Now**: `app-version.json` at the root holds the version the store shows and the build, a plain count.
  `scripts/app-version.mjs` writes both into the Xcode project (the app, the widget and the share extension) and
  Android's `build.gradle` (`versionName`, `versionCode`): `npm run app:version` writes what the file says,
  `npm run app:bump` adds one to the build first, `node scripts/app-version.mjs version 1.1` names a new version.
  One count for both stores, never started again: Apple wants it rising inside a version, Google wants `versionCode`
  rising for ever and under 2,100,000,000, which the dated number was already past.
- **Why it starts at 1.0.1 (5)**: Apple holds every later build of a version above the ones already sent, so 1.0 can
  only ever take a number above 202612220126 (TN2420: build numbers rise within a version and may be used again in
  another). Four builds have gone up, so the next is the fifth, on 1.0.1. The App Store version page still says 1.0
  with a dated build attached; a member never sees a build number, only the version.
- **A build from a Mac, from now on**: build from a `main` whose number has not been sent yet, with no
  `CURRENT_PROJECT_VERSION` on the command line (`scripts/ios-release.sh`, §9.128, does both). The pull request after a build goes up carries `npm run app:bump`,
  so `main` always names the next build.
- **Held by**: `supabase/tests/app-version.test.mjs` (in `test:nhl`): the file, the six Xcode settings and Android
  agree, the build is a count and never a date, and the version is past 1.0.

### 9.127 A seat nobody has taken is called by its team (22 December 2026)

A new league's untaken seats all carry the GM name "Open seat" (`fantasy_start`, `account_delete`). SaK's rows name the
GM alone, since eight friends know each other, so in a new league the bank, the book, a bet and the night's race listed
"Open seat" three times.

- **The rule**: `gmOf(team)` in `src/lib/format.ts` answers the GM's name, or the team's where the seat is open. It is
  for a row that names only the GM (the home cards, `LiveNight`, `LiveRoomCard`, the Book, Side Bets); where the team's
  name is already beside it, print `gm_name` as before, or the row says the team twice.
- **The voice too**: Garry's `base()` (and `answer.ts`'s) hands every task its teams with an open seat's GM name set
  to its team's, so a draft recap no longer grades "Open seat" three times. It also mends a quiet fault: a few tasks
  find a team back by its GM's name (the nudge's fixes, a remembered line's team), and with several seats sharing one
  name they all found the first.
- **Held by**: a journey in `e2e/app-fantasy-league.spec.ts` (two open seats; Call someone out names both teams).

### 9.128 The iPhone build signs with the App Store Connect key (22 December 2026)

Every build so far was signed and sent by the Apple ID signed in to Xcode on Patrick's Mac, and each one waited on
that sign-in still being there (the second build waited an evening for it). Volleyball Trainer's builds on the
same Mac already go up with an App Store Connect API key; Patrick, 22 December: switch Super Pools to it too.

- **One command**: `scripts/ios-release.sh` (`npm run app:ios`). `check` asks Apple whether the key works, whether its
  team has `com.superpoolsai.app`, and whether the build `app-version.json` names has already gone up. With no word it
  builds and signs the app and stops, an `.ipa` in `ios/App/output/export` and nothing sent. `upload` does the same and
  sends it to TestFlight, and is run only when Patrick asks for a build: it refuses a tree with loose changes and a
  number Apple already has.
- **How it signs**: `-allowProvisioningUpdates` with `-authenticationKeyPath`, `-authenticationKeyID` and
  `-authenticationKeyIssuerID` on both the archive and the export. Signing stays automatic: Apple's cloud signing makes
  the profiles for the app, the widget and the share extension and uses the team's distribution certificate, which a
  team key with the Admin role may do. The export plist says `manageAppVersionAndBuildNumber` false, so the number that
  goes up is the project's own (§9.126).
- **Where the key is**: on the Mac, and in GitHub's `app-store` environment for the button below; never in the repo. `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_KEY_PATH` come from the shell or from
  `~/.appstoreconnect/asc.env` (three `NAME=value` lines; `ASC_ENV_FILE` names another file), outside every repo so
  each app that builds on that Mac reads the same one. The script takes those three lines and runs nothing else in the
  file. `scripts/asc-key.mjs` makes Apple's ten-minute token from the key for the two questions `check` asks, and no
  script prints the key or its ids. Never commit any of the three.
- **The Mac's own defaults**: its default Xcode is a beta and its default Node is 22, so the script uses
  `/Applications/Xcode.app` unless `DEVELOPER_DIR` says otherwise and stops at once on a Node older than 24.
- **The same from GitHub, with no Mac**: `.github/workflows/testflight.yml` (Actions > TestFlight, by hand, from `main`; the
  clicks are in `docs/SUBMIT.md`). It archives, signs for the store, opens the signed app to check all three parts
  (`scripts/testflight-check.py`: names, numbers, entitlements, the pages inside), and sends it only when the upload box is
  ticked. A build number typed there goes through `app-version.mjs`, never onto the `xcodebuild` line. Its copy of the key is
  three secrets of the GitHub environment `app-store`, which allows `main` alone; a pull request that changes the workflow gets
  an unsigned archive and no secret. `scripts/testflight-certs.mjs` then revokes the development certificate the run made.
- **If the key is ever revoked**: `check` says Apple refused it. Make a new team key (App Store Connect, Users and
  Access, Integrations; Admin), put its file on the Mac and change the two lines in `asc.env`.
- **Held by**: `supabase/tests/asc-key.test.mjs` (in `test:nhl`): the token is the shape Apple asks for and signed by
  the key it names, a Mac without the key hears only the names that are missing, and the build script still carries
  the key's flags, never a build number, and asks Apple before an upload.

### 9.129 The playoff rehearsal: the night the NFL's field is set (22 December 2026)

The whole postseason was played on a local database and the built site with the clock and ESPN's pages moved: a pool
opened from the landing page's link, the last Sunday, brackets on a phone, the lock, four rounds, a corrected result,
and Super Bowl squares. What it found, and what holds now:

- **The bracket would not have opened.** ESPN's empty divisional slots say "Divisional Playoffs" with no conference
  until their teams are named, and `_bracket_reseeds` (migration 375) wants two AFC and two NFC ones. So
  `espnPlayoffPayload` files the thirteen places itself once all six wild card games are named: `P<season>-AFC-DIV-1`,
  `-AFC-DIV-2`, `-AFC-CC`, the NFC's three and `P<season>-SB`; wild card games stay `P<ESPN id>`. A game takes its
  place by its conference (headline, else its teams in the standings), the 1 seed's divisional game first, so ESPN
  giving a later game a new id changes nothing. A partly named field files nothing.
- **When it opens**: `_playoff_field_due()` (migration 406) names the postseason from two hours after the last regular
  season kickoff until the bracket can open and every wild card game has its time; the `playoff-field` job (407) asks it
  every ten minutes and fetches only that competition. Before, the field came in at 05:17 or 16:17 UTC.
- **A long game**: a game under way is followed for twelve hours, not four (`_soccer_due`, and the same rule in
  `soccer-sync`), so a Super Bowl with overtime ends on time.
- **The bracket page**: a half-filled bracket is kept on the phone (`sak-bracket-<game>-<seat>`, dropped when the saved
  bracket has changed since), the tiebreak on screen is saved with it, picks a corrected matchup broke are asked again,
  and someone in after the lock is told so.
- **The start link** on the last Sunday night, when nothing is on to start from, says to come back a little later
  (`COMING` in `src/lib/comingEvents.ts`; `until` is when an event's line stops).
- **Times**: every time in the app is the phone's own. British Columbia stays at UTC-7, so Vancouver reads the 4:30 pm
  Eastern lock as 2:30 pm and Los Angeles as 1:30 pm. Never write "Pacific" for a Vancouver reader.
- **Held by**: `supabase/tests/playoff-night.test.mjs` (ESPN's own slots through the reader, in `test:nhl`), which keeps
  `fixtures/playoff-night.json` that `playoff_night.sql` feeds to a database in `run.sh`; `winter_pools.sql` for the
  scoring; `e2e/app-bracket-reseed.spec.ts` and `e2e/app-new-pool-link.spec.ts`.

### 9.130 What the App Store asks of the app (22 December 2026)

A read of the app against Apple's review guidelines before the first submission. `docs/SUBMIT.md` is what is left to do;
`docs/APP-STORE.md` is why each answer is what it is.

- **The AI is named and allowed first** (5.1.2(i)): the question is `src/lib/aiAllowed.ts`, its sheet and Profile's switch
  `src/components/AiAsk.tsx`. It says the voice is Grok, run by xAI, and what goes there. Inside the store app it comes with the
  first message to a room the voice reads (`aiMayRead()`), which goes with either answer since 28 December 2026 (§9.164), and
  before what only the AI can do: a "Catch me up" the phone can't write itself, the question writer, the Book's chat
  (`askAi()`), where "Not now" does nothing. The answer is kept on the phone for the account that gave it. On the web nobody
  is asked, and a no given on Profile holds. **New UI that sends a member's words or picture to a model asks one or the other.**
- **A slur or a threat never leaves the box** (1.2): `mayPost()` in `src/lib/postGuard.ts`, on the site and in the app, for
  a chat message, an edit, a poll, a shared picture's caption, a lounge post and a fan post. A short list, kept turned thirteen
  letters along; swearing goes through. It runs on the phone, so it stops a member and not a script: reports, blocks
  and moderators (§9.71) are still what cleans up. Since 28 December 2026 it reads everything a member types for others:
  the names people, teams, pools and leagues go by, a host's questions, the note on a trade, the terms of a bet, an idea, a
  league's rules. `rpc()` asks once for every database function in `CARRIES_WORDS`, and the test fails on one that carries words
  and isn't there. **A new function joins that list; words that go another way (a table, an edge function) ask `mayPost()` where they are sent.**
- **The NHL's film and radio stay on the site** (5.2.2): `leagueMediaShown()` in `src/lib/features.ts` hides the goal clips,
  recaps, condensed games and team radio in the store app. The links to NHL.com and the broadcasters stay.
- **Words**: "No app to download" isn't said inside the app. The terms say Apple is no part of any contest, that Super
  Pools awards no prizes, and that there is no tolerance for abuse. `#/privacy` now says the voice reads the latest messages in a
  pool's chat to remember what the group talks about (`learn()` in `garry` has always done it; the page didn't say so).
- **The privacy manifest** lists the nine kinds of data the App Privacy page declares; the two change together.
- **Held by**: `supabase/tests/post-guard.test.mjs` (in `test:nhl`) and `e2e/app-store-review.spec.ts`.

### 9.131 Coming back to a pool: the seat outlives the phone's tidying, and the link knows its own (22 December 2026)

The playoff pools are joined in December and played from the night of 10 January, so the visit that counts is the second
one. The whole path was walked on a phone against the real database rules, the real `join` function and a stand-in for the
sign-in service: start from the playoff page, share, three friends join, everyone goes away and comes back.

- **A name-only seat was lost after a week away on an iPhone.** Safari (and every browser on an iPhone, which are Safari
  inside) throws away what a site's scripts stored after seven days without a visit, and the seat was stored nowhere else.
  The sign-in is now also in a cookie the Worker sets (`/api/seat`, `worker/seat.ts`), which that rule leaves alone, and a
  page that opens signed out asks for it (`src/lib/seatKeep.ts`, started in `main.tsx`). Name-only seats only; HttpOnly,
  this address only, answered only to this address's own pages, forgotten on signing out, deleting the account or adding
  an email. Not in the store app, whose storage isn't tidied. **An email is still the only way onto a second phone.**
- **The cookie is a spare of one sign-in, never a second one** (23 December, after review): two browsers renewing the
  same sign-in end it for both. So `seatKeep.ts` starts only where storage is cleared (`navigator.vendor` is Apple's:
  Safari, and every browser on an iPhone), never in a copy on the Home Screen or in the Dock, and asks for the cookie
  only when its own storage is empty, `sak-auth` and its own mark (`sp-seat`) both. The mark says what the cookie holds:
  `kept`, `forget` (written before the Worker is asked, so a sign-out with no connection still stands and is finished
  the next time there is one) or `none`. Any sign-in with an email forgets the cookie, and one made while the seat was
  on its way back wins. **Don't restore from the cookie anywhere that can live beside the browser that wrote it.**
- **The link in the group chat is the way back, and it treated members as strangers.** Tapping it (or Remind the group's)
  showed the pitch and "Joining adds this pool to your account", and an expired or full link told people who were in
  that it didn't open. `invite_seat` (migration 408) answers a signed-in member with the pool they are already in, and
  the page goes straight there, leaving nothing for Back to bounce off. Before the migration the page is as it was.
- **Two Anns.** The second person under a name is most often the first one, in another app's browser, about to start again
  from nothing. `join` now says the name is in the pool, how to get back to that seat, or to add an initial.
  A tap repeated because the answer was lost is the same person: the page's own random key (`key`, kept in the account's
  `app_metadata`) hands the seat it made back, where it used to make a second one.
- **A pool's open link lets in fifty**, then said "already been used". It now says to ask anyone in the pool to share it
  again, which mints a fresh one (`pool_share_link`).
- **Held by**: `supabase/tests/seat-cookie.test.mjs` (in `test:nhl`), `flow.sql` and `e2e/app-join.spec.ts`.

### 9.133 A whole office on one Wi-Fi, and a link that lasts until the games (22 December 2026)

The playoff pools are for offices and bars, and two limits stopped exactly those. The eleventh person to join by name
from one connection in a day was asked for an email, and a pool's open link shut after thirty days or fifty people, so one
shared in mid-December was dead before the first playoff game. Migration 409 changes both; before it is run the join
function asks the old check, and links last as they did.

- **A name-only join is counted against its pool as well as its connection** (`_guest_join_check(p_ip, p_code)`): one
  connection brings 75 people a day into one pool whose open link is good, 100 across all pools; a pool takes 200 a day from
  anywhere; everyone together 2,000. A join with no good open link behind it keeps the old ten. Joins are counted one
  at a time, so sixty phones in one minute are counted right. The bot check, once its secret is in, covers every one.
- **The next thing in the way is Auth's own limit on sign-ins per address** (Authentication → Rate Limits; thirty at once,
  then one every two seconds, unless changed). The seat is made by then, so the page says the place is saved and waits its turn
  (`signInWaiting` in `Join.tsx`), rather than failing and being tapped again.
- **The same limit covers renewing a sign-in** (23 December, after review): a phone coming back after an hour renews, and Auth's
  client throws the sign-in away when it is told 429, which for a name-only seat was the end of it, the cookie's copy too.
  `lib/line.ts` hands a renewal's 429 on as busy (503), so the sign-in is kept and asked for again (§9.156). **Keep that.**
- **A signed-in person joins a pool under a name** (same day): the page shows theirs, to keep or change, and goes through the
  join function. `accept_invite` has no name to give, and the pool showed the front of their address, or `guest-` and
  letters. Someone who signs in on the invite and is in already lands in that pool, not the one they had open last.
- **A limit is never a dead end**: it says add an email, or leave the Wi-Fi and join by name, with a button for that.
- **A pool's open link lasts 120 days and 200 people**, and sharing it again (the invite card, Remind the group, a card)
  renews the same link, up to a year from the day it was made. One that ran out wakes up, so the link already in the chat
  works again. The links out there now are extended the same way when the migration runs.
- **A cancelled link stays cancelled, and nothing older than it is renewed.** The Host page had no way to cancel the link:
  The invite link (`PoolDoor.tsx`) shows how many it let in and cancels every open link of the pool at once.
- **Held by**: `flow.sql` (sixty from one address, many pools, many addresses, a wrong code, a cancelled link),
  `e2e/app-join.spec.ts` and `e2e/app-pool-pages.spec.ts`.

### 9.134 A link opened inside the app is followed once (23 December 2026)

Inside the store app, an invite tapped by someone already in the pool, or by someone new the moment they had joined,
reloaded the page over and over, and so did a pool's own `/p/` link. The phone keeps naming the last link that opened the
app for as long as the app runs (`getLaunchUrl`), a page that lands someone in a pool reloads itself, and `startNative`
followed the link again after every reload. Harmless while the join page waited for a tap; since `invite_seat` (§9.131)
sends a member straight in, it never ended. `startNative` now remembers the link it last followed in `sessionStorage`,
which lasts exactly as long as the web view does. A link tapped again still opens: that comes as `appUrlOpen`.

- **Held by**: `e2e/app-store-review.spec.ts`, with the phone's side of the App plugin stood in for.

### 9.135 A host takes someone out of the pool (23 December 2026)

Who's in, on the Host page (`PoolSeats.tsx`), lists the seats with Remove beside each but the host's own (migration 410;
nothing shows before it is run).

- `pool_remove_seat` turns the seat's role to `spectator` with no account on it. **Every pool table counts seats with the
  role `gm`**, so the seat leaves them all while its picks, calls and coins stay: no price moves and no other score
  changes. A new pool table must keep that filter. The square a removed person claimed stays claimed.
- Someone with picks in a game that is over can't be taken out: a finished result is never rewritten.
- `pool_restore_seat` puts the same person back on the same seat; `private.pool_removed` remembers who. If their account
  closes meanwhile, a trigger takes their name and posts off the seat, as `account_delete` does for a live one.
- **A member can leave on their own** (migration 412, `LeavePool.tsx` at the foot of Profile; no button before it is
  run). `pool_leave` is the same removal, kept apart by `pool_removed.by_self`, with three differences: someone who has
  played in a finished game may go, their seat staying in the table with nobody on it; the owner can't leave, and a
  co-host steps down first, so a pool always has its host; and the pool's link puts them back on **the seat they left**
  (a branch in `_accept_invite`), so leaving never buys a fresh 1,000 coins. The host gets a line under the bell.
- The open link would let them back in on a new seat, so removing offers to cancel it (`src/lib/poolDoor.ts`).
- The person lands on a page that says the host took them out (`my_removed_pools`, `NoPoolWords.tsx`); someone in other
  pools lands in one of those. Both actions are on the host's log.
- **Held by**: `flow.sql` and `e2e/app-pool-pages.spec.ts`.

### 9.136 The walk before App Review: copy, a link that is early, a co-host (25 December 2026)

- **A prop sheet link opened early** (`#/new?comp=nfl-post-2026&kind=props`, on `/super-bowl-prop-sheet` and shared
  around). The database offers a sheet only in the week of its game, so before February 7 the link fell through to "Pick
  the series" without a word. `notYetLine` (`src/lib/comingEvents.ts`) now says what the sheet is and the day it opens,
  and names the day for any other game a link asks for too early.
- **No club logos on `/nfl-playoff-bracket`**: it was the only marketing page that loaded pictures from ESPN. A club is
  its seed and its name (`worker/picture.ts`).
- **"A few dollars a head" is off the public pages**; `landing-copy-safe.test.mjs` fails on the phrase.
- **A co-host**: Who's in (`PoolSeats.tsx`) lets the pool's owner (`leagues.owner_user`) name one, with
  `commish_set_cocommish` (migration 109). The question says plainly that a co-host can do everything on the page,
  delete the pool included. The page gives a co-host only Step down.
- **In the app**: a pool's profile has no hockey lineup switch and no Yahoo set-up steps, Profile and the sign-in page
  have a Get help link (`hello@superpoolsai.com`), a report says who was told, and signing in from step one of a new
  pool says it comes at the last step. These reach the website on merge and the iPhone app with its next build.
- **Held by**: `e2e/app-new-pool-link.spec.ts`, `e2e/app-pool-pages.spec.ts`, `e2e/app-store-review.spec.ts`,
  `nfl-picture.test.mjs` and `landing-copy-safe.test.mjs`.

### 9.137 Before build 6: no club logos in the app, nothing about a group's money, co-host in the chat (26 December 2026)

The clubs' logos are back in the app from build 14: Patrick's decision of 30 December 2026, §9.177. The rest of this section stands.

- **A club's logo from ESPN is its mark** (Apple's rule 5.2.1). In the store app `Crest` and `ClubMark` draw the club's
  letters on its own colour, the way `/nfl-playoff-bracket` goes without logos, and the standings show the name alone;
  a fan zone's shared picture has the club's code. One switch, `clubLogosShown()` in `src/lib/features.ts`; the site is as
  it was. Player photos and the news feed's pictures still show: `docs/SUBMIT.md`, "For you to decide".
- **The NHL's crests are out of the app too** (Patrick, 26 December 2026). `NhlLogo` (`src/components/ui.tsx`) is the one way
  a page draws an NHL club: the crest on the site, the same letters-on-colour disc in the app (`Crest`). Under 26 px the
  disc is colour alone, so a small one with no name beside it is given `alone` and writes the letters. The shared fan
  zone pictures have the code (`nhlCardClub`), and the two promo films, which were filmed with crests on screen, show on
  the site only (`PromoVideo`). The disc's letters are white or near black, whichever has the higher contrast: at least
  4.8 to 1 on all 32 clubs' colours. The Live Activity, the widgets, the alerts and the store pictures never had a logo.
  Pictures drawn for a pasted link (`worker/fans.ts`) are the website's and keep their logos.
- **Nothing on the public pages suggests we handle or track what a group pays.** "Dues", "rake" and "who has paid" are off
  the pricing, home, hockey and Stanley Cup pages, and one sentence of the Terms is reworded.
  `landing-copy-safe.test.mjs` fails on the words (the changelog is a dated record and is left as written).
- **Naming a co-host said "co-commissioner" in the chat.** `commish_set_cocommish` writes one line for a league and a pool
  alike; `poolWords` (`src/lib/chatFilter.ts`) reads it in a pool's words, old lines and new, so no migration is needed.
- **Held by** `e2e/app-store-review.spec.ts` (each screen in the app and on the site, a shared picture, and a read of the
  code for any new `<img>` of a logo), `chat-filter.test.mjs` and `landing-copy-safe.test.mjs`.

### 9.138 The NHL closed its statistics reports (26 December 2026)

- **What closed.** Every skater, goalie and team report on `api.nhle.com/stats/rest/en` answers 400, "Unsupported request
  (SEASON | TEAM | GAME_OR_PLAYER_ID)". Before that it had been sending cut-off lists for weeks, which did more harm: the
  projections written from them had players with no hits, no blocks and no past. Still open: that host's `season`, `team`,
  `leaders` and `shiftcharts`, and all of `api-web.nhle.com/v1`. We don't ask in another way than we always have.
- **Where the numbers come from now** (`supabase/functions/_shared/nhlSeasons.ts`): this season from our own box scores
  (`player_games`), last season from `players.last_stats`, older ones from `player_history` where a card was opened before
  the reports closed, else the clubs' own season pages. A season that is over is read once, 34 requests four at a time, and
  kept in `hub_cache` as `nhl-season:<id>`. **A figure nobody publishes is null or left out, never 0**: hits, blocks,
  faceoffs and power-play points of a season we hadn't saved; a club's power play and penalty kill, shot share, special
  situations; ice time by situation; careers and the all-time boards.
- **The projections** (`nhl-sync?task=projections`) no longer touch the closed reports. Each figure is worked out over the
  seasons that know it. A source that fails is named in the answer (`unread`); one built on fewer seasons than the one
  saved is not written over it (`poorer`, counted in `kept`); no box scores, or under 200 of last season's regulars, and
  nothing is written. In `?task=players` the rosters are saved first and trouble with the projections doesn't fail them,
  and a player whose projection doesn't match where he is (`owed`) is put right on the next run, not only the one that
  moved him.
- **The player card** (`player-info`): `seasons` holds the whole ones, as every version of the app reads them, and `partial`
  the ones without hits and blocks, which the site shows with a dash and no points total (`src/lib/career.ts`). An app from
  before this shows only the whole ones. A read that fails says so instead of "No NHL regular-season stats yet."
- **The fan zones** (`nhl-hub`) ask the reports once an hour in case they come back (`reportReader`), and build without them:
  the table's goals, our box scores' shots, the clubs' pages, the tracking. `reports: false` on a club's answer puts one
  sentence in the footnote. A panel, a board or a column with no numbers isn't drawn. 8 of the 46 measures have a source.
  A build that can't read every club fails, so the last copy stands with its age on it.
- `scripts/build-players.mjs` needs the reports (every player's hits and blocks) and stops before writing.
- **Held by** `supabase/tests/nhl-reports-closed.test.mjs`, which runs the real functions against the real refusal
  (`supabase/tests/lib/edge.mjs` loads an edge function in Node with an in-memory database), and
  `e2e/app-nhl-reports-closed.spec.ts`.

### 9.139 Who's in, while a pool is small (27 December 2026)

Pools get started and stop at one or two people. Walked in the weeks before the playoff bracket opens, the home of a pool
of two never said who the other one was; the host was offered the first day's invite again, under the dock; and a friend
who had just joined, still in the group chat the link came from, found an invite at the foot of the page.

- **The card** (`PoolCrew.tsx`) is on the home while two to four people are in, for the host and every member, right
  under the hero (under the games once the bracket is on and theirs is still empty). It names who is in, draws the open places up to five, and writes the message worth sending now: "Sam
  and I are in The Red Zone on Super Pools. Join us! The playoff bracket opens ..." (`crewText` in
  `src/lib/poolRemind.ts`). The bracket leads when there is one, coming or open (then with when it locks), else the
  question closing soonest.
- **We can't say who hasn't joined.** An invite is a link in somebody else's chat. Naming who has is what lets the host
  see who is missing, and the card asks exactly that.
- It takes the place of the plain invite card, never beside it. A friend can put it away, and it goes once they have sent
  the message; the host's stays until five are in. A host alone still has the first invite, and the message for a
  bracket just added (`BracketTell`) comes first. The "someone joined" alert (`/?invite=1`) opens on this card.
- The share sheet has the pool's one open link marked `src=crew`; counted as `invite_share` with `via: crew`. Nothing is
  posted, pushed or emailed by the product. No migration: it reads the seats the home already has.
- **Held by** `e2e/app-pool-crew.spec.ts` and `pool-remind.test.mjs`.

### 9.140 The bracket on paper, with the teams and with a way in (27 December 2026)

The playoffs are the one dated chance to bring people in, and the places people gather (an office wall, a family dinner)
run on paper. Two sheets, each one landscape page, black on white, with no club's crest:

- **The free one**, `/printable-nfl-playoff-bracket` on superpoolsai.com, prints blank or with the teams. The Worker
  (`sheetPage` in `worker/landing.ts`) writes them beside the seeds from the standings `/nfl-playoff-bracket` reads. Paper
  can't be corrected once it is on a wall, so `sheetField` (`worker/picture.ts`) answers only when it can vouch for every
  line: before the season ends, seeds read in the last twelve hours, printed with "If the season ended today" and the time
  they were read; after it, only once all six wild card games are filed and agree with seeds read after the last game.
  Anything else, the hours between the last game and the games being filed included, is the blank sheet, which is also the
  file as it stands. The page opens blank until the field is set and with the teams after.
- **The host's own**, `#/bracket-sheet` (`BracketSheet.tsx`), has the pool's name, the bracket and the invite as a code and
  a short link. `SheetLink` offers it under the invite on the home and on the Host page, while the pool has an NFL bracket
  to fill in or one coming (`sheetFor` in `src/lib/bracketSheet.ts`); never after the lock. The teams come from the pool's
  own bracket, all fourteen or none.
- **The code is the pool's one open link** (`pool_share_link`, marked `src=sheet`), so what cancels the link stops the
  paper, and the page says so. Only a host is offered it, and no link is asked for until the host opens the page.
- **Not in the store app**: its web view has no print sheet (as with the fan pulse), so nothing there offers it.
- A new page to print puts its paper in a `createPortal` at the end of the body and hides the rest, as this one does: hiding
  the page around a sheet with `visibility` leaves its height behind, and blank pages come out after it.
- **Held by** `nfl-picture.test.mjs`, `landing-guides.test.mjs`, `worker/test/landing.test.mjs` and
  `e2e/app-bracket-sheet.spec.ts`, which counts the pages of the real PDF. No migration.

### 9.141 The person who scans the sheet (27 December 2026)

The sheet (§9.140) walked as someone who has never heard of Super Pools, on a phone, on 29 December, 11 January and at noon
on 16 January. They are in no group chat and give a name and no email, so in the two weeks before the bracket opens nothing
of ours can reach them: an alert needs a permission they haven't given, the host's message goes to a chat they aren't in,
and nothing is emailed. The one thing that can is a reminder they put in their own calendar, and it was the weakest card on the page.

- **The reminder comes first for a friend.** `PlayoffsComing` sits above `PoolCrew` for everyone but the host, with the
  button above the words, so it clears the dock on an iPhone 13. It says plainly that we won't email. Once it is made
  the card shrinks to when to look for it and "get it again": only the member can see whether their calendar kept it.
  Putting away "it is coming" no longer puts away "it is open, one tap of the host's".
- **The reminder carries the way back.** Its link was the app's front door, which opens whichever pool was last on the screen
  or, signed out, an offer to start a pool. It is now the invite they came in by (`src/lib/wayBack.ts`, kept on the phone by
  `Join.tsx`), which opens that pool for a member (§9.131). It never asks for a new link: the host may have shut the old one.
  `ics()` writes the link in the description as well as `URL`, which some calendars drop. **A reminder that leaves
  the site links through `wayBack()`.**
- **Paper outlives its own news.** The code on the sheet says `next=nfl-post-2026` for good, so from 11 January the invite
  told people the bracket "opens ... Sunday January 10". `comingSay` (`src/lib/comingEvents.ts`) says when it locks from
  midnight Eastern after that night: on the invite, its preview in a chat, and the messages written before the host has added it.
- **`/nfl-playoff-bracket` dates the standings by when they were read** (`pictureHtml` in `worker/picture.ts`), as the sheet
  does. It used to give the day the page was drawn.
- **Left as it was**: a second device. A name-only seat is on one phone; the front door and the invite both say so.
- **Held by** `e2e/app-sheet-walk.spec.ts`, `calendar.test.mjs`, `invite-share.test.mjs` and `nfl-picture.test.mjs`. No
  migration, nothing sent.

### 9.142 The browser the link opens in (27 December 2026)

An invite is tapped in a message, and what opens is often not Safari or Chrome but the messenger's own browser. The path
was walked on the live build's own address, analytics on, with the user agents and the gaps of iPhone Safari, iPhone Chrome,
Instagram on an iPhone, Facebook on Android and Chrome on Android. Tags a messenger adds (`fbclid`, `igshid`) ride along and break nothing.

- **The reminder is a real file at a real address.** The page made it itself, as a `data:` address on an iPhone and a `blob:`
  elsewhere, and said "Ready for your calendar" whatever happened. Chrome on an iPhone opens the calendar only for a file
  whose address is http or https (`GetDownloadRoutingCategory` in Chromium's `browser_download_service.mm`), and an app's own
  browser has nothing to pass on. The Worker now serves it: `/cal/coming/<event>/<invite code>.ics`, and
  `/cal/coming/<event>.ics` for a host, which names no pool. It says what the invite's page already says to anyone with
  the code, asks the database nothing new, is never cached or listed, and never names the member. `deliverFrom`
  asks for the headers first; with no Worker or no connection the page makes the file as before. The words are
  `comingDates` (`src/lib/comingDates.ts`) for both. **A new calendar file for a member goes out from an address, not from the page.**
- **An app's own browser is named** (`inAppName`, `src/lib/inApp.ts`, by user agent): the invite says the place will stay
  in it, while changing browser costs nothing; the reminder, once made, offers its link to open elsewhere (it needs no
  sign-in); the printed sheet says where it does print. A mail app's browser on an iPhone calls itself Safari and can't be told.
- **Back by the reminder in another browser** (`src=calendar`, signed out), the invite says the place is in the browser
  they joined with, before the name. The `join` function still refuses a name that is taken (§9.131), so nobody doubles
  up under the same name; this says it before they type another. A name-only seat still can't move without an email.
- **Copying works with no clipboard to write to**: `copyText` falls back to the old way of copying.
- **Left as it was**: Add the deadlines to my calendar and a league's dates are still files made in the page; Keep my
  calendar up to date, beside the first, already goes out as an address.
- **Held by** `e2e/app-sheet-walk.spec.ts`, `worker/test/calendar.test.mjs`, `calendar.test.mjs` and
  `invite-share.test.mjs`. Not seen on a real phone. No migration, nothing sent.

### 9.143 The Sports centre, deeper (28 December 2026)

Patrick: "review sports centre in detail and improve the content of it on all fronts". What the review found, on the code
and on the copies of ESPN's answers kept in `hub_cache`:

- **Hockey's table was wrong**: it had basketball's columns, so no overtime losses, no points and a "Pct" of dashes.
- **"Today" wasn't always today**: ESPN's "now" is a football week or a soccer matchday, and the page showed all of it under
  Today with only a time of day on each game.
- **A game stopped at its line score** and sent the reader to ESPN, which is what the page was built to avoid.
- **Only leagues could be followed**, not clubs. Golf, F1, tennis and the UFC weren't there; nor were polls or moves.
- Football's leaders listed kickoff yards and a passer rating off a few throws; a headline's picture was often ESPN's stitched card of two club logos, which the store app may not show.

What it has now:

- **A game's page** (`#/sports/<league>/game/<id>`, `GameView`): the score and line score, the last few plays, how the scoring
  went, each side's chance through the game, top performers, team numbers, box score or lineups, form, who's hurt, ESPN's
  headline and clips. nhl-hub's `sport-game` (20 seconds while it's on, six hours once a day old). A game's own headline opens here.
- **Clubs** (`#/sports/<league>/team/<id>`, `ClubView`; `sport-team`, `sport-teams`): record, form, next game, the season,
  roster, injuries, news, and the fan zone where there is one. A member follows up to ten, kept on the phone
  (`sp_sports_clubs`, `useClubs`): they lead My sports, and their stories have a filter.
- **Boards that say their day** (`byDay`, `boardDay` in `src/lib/sportsBoard.ts`); football goes by week (`readWeeks`;
  `sport-scores` takes `date=<season>-<part>-<week>`, since ESPN refuses a range of days for football). A card carries soccer's scorers, baseball's starters and how it was won.
- **Tables** in each sport's own columns with form, home and away, by conference, division or everyone (`readTable`).
- **Golf, F1, tennis and the UFC** (`EventView`, `sport-event`); more soccer and women's college basketball; Top 25 and tennis
  rankings (`sport-rankings`; the UFC's on this feed are years old, so it has none); trades and signings (`sport-moves`).

The readers are pure functions in `supabase/functions/_shared/sportsDesk.ts`: a part ESPN leaves out is left off the page, never
filled in. The pool centres use the same `SportDesk`, so their tables and news gain too. No migration. Every club is
drawn by `Crest`. Held by `supabase/tests/sports-desk.test.mjs` and `e2e/app-sports-centre.spec.ts`.

Read against ESPN's own answers on 28 December 2026 (`site.api.espn.com` is on this environment's network list now): boards,
tables, schedules, rosters, rankings, and games before, during and after, in seven sports.

Next: the CFL (ESPN's data stops at 2022) and the PWHL (a source to find for both), and an alert when a followed club starts or finishes (needs the list on the server).

### 9.144 The app, made beautiful (28 December 2026)

Patrick: "Review ios app in detail and improve it on all fronts. ideally also find a way to add in team logos and improve the
visuals throughout. The app should be amazing and beautiful". Every main screen was photographed at 390 points on a made-up
season, then redrawn. No migration.

**The clubs' crests.** §9.137 took the clubs' own logos out of the store app and left letters. We have no licence for a club's mark, and
a switch that brought them back after approval would break 2.3.1. So the app has crests of our own (since 30 December 2026 it draws the clubs'
own logos again and these stand in for one that doesn't come, §9.177):

- `src/data/crests/`: an emblem for each of the 124 clubs of the NHL, NFL, NBA and MLB, the shirts of 131 soccer clubs with the feed's
  letters on the chest, a mark for each league (its game's gear, never its shield), and a cut stone with its letters for any other club.
- `src/lib/crestKit.ts` turns one into an SVG: a left half and its mirror, flat facets in the club's exact colours moved lighter or darker,
  a dark line and a pale one round it. `src/lib/crest.ts` finds a club's and hands out its address (under 26 points without the fine
  detail or a shirt's letters); `src/lib/crestLoad.ts` loads it all before the app's first page, and on the website only when a logo is
  missing. The website keeps the clubs' own logos.
- Drawn by `Crest`, `NhlLogo` and `ClubMark` as before, by `Mug` (a player's face with his club on the corner) and on shared pictures.
  `supabase/tests/crest.test.mjs` holds them: every club has one, no two in a league are the same drawing, none has letters on it but a
  shirt or a stone, none is cut off at its edge, nothing is typed or fetched.
- `scripts/crests.mjs` is the drawing board: `sheet nhl` lays a league out large, small and as a watermark; `fit nhl` measures each
  emblem's square again, which a changed drawing needs.

They were drawn twice that day. The first set was a badge in one shape a sport, with the club's letters and a symbol of its city that the club
itself doesn't use, and nobody knew the clubs by it. Patrick: "Why are the club crests so different from the originals", then "Let's make some
amazingly beautiful designs as replacements. Ideally they should be better than the originals but something that is still recognizable to the
teams they represent". He saw twelve in the new style and chose every club, told that they sit closer to the real logos and that Apple could look
harder. So an emblem may show what a club is named for now, never as the club shows it: the rule is in docs/BRAND.md §6. All 124 were then laid beside
every mark their clubs have used, alternates and old ones too, and 32 that had landed near one were drawn again from another idea (Toronto's was a leaf
with the CN Tower for a stem; it is the tower now, a leaf turned out on each side of its foot). The same look at the feeds found two clubs in new colours,
the Blues and the Jazz, and theirs moved with them on the website too (`src/data/clubColors.ts`, `clubHues.ts`, `NHL_COLORS`).

**One icon set.** Emoji stood in for icons in some 140 places, and Apple's guidelines ask for its emoji not to be used as
interface (5.2.5). `Ico` (`src/components/Ico.tsx`) draws each as a line icon in one weight with a colour by meaning; `lead('🔥 Everyone')` turns a
label that opens with an emoji into the icon and the words. People's own emoji (a team's badge, a reaction, a message) stay emoji.

**The pages.**

- A game is one thing everywhere: `Bout` (`src/lib/bout.ts`), drawn by `GameTile` (a strip) and `ScoreLine` (across the page) on the two
  clubs' colours meeting (`clash`). A fantasy league's home opens on tonight's games; the scoreboard, NHL centre and the game sheet use the same pieces. Periods are words ("2nd 10:36", never "P2").
- A pool's day (`PoolRoomCard`) is the same tiles in every sport (`poolBout`; soccer names the home side first), above what is still to come. The
  feeds that fill `clubs` send a logo and no colour, so on the live data a bracket's picks, a match's halves and the split bars were all the league's
  gold and the day's games had grey dots: `hueOf` (`src/lib/clubOf.ts`) gives a club its row's colour or ours (`src/data/clubHues.ts`, one a club, held to
  its crest by the same test). New UI that draws a club's colour asks it, never `c.color`; the pool's room at the edge now sends the logo too.
- The Sports centre (§9.143) has the same look: a game's card and its page stand on the two clubs' colours, the chance to win, how the game
  swung and the team numbers are drawn in them, and a club's schedule shows a crest for each opponent (`clubIn`, `glowIn` in `src/lib/sports.ts`
  say which sport the letters belong to; the feed sends an opponent with no logo). Soccer names the home side first there too (`homeFirst`).
- Numbers that move, move: `Tick` runs a score up with a glow; `Score` is a lineup row's number with what it is under it. The
  player's page and card, the bracket's champion and a pick'em match are on the club's own colour (`clubGlow`, held between too dark and glaring; `versus` keeps two clubs apart in one bar).
- Charts are drawn at the width they have (`useWidth`), so their words are 11 points and not 5. `Toggle` is a real switch; tick boxes, drop-downs and a button that can't be pressed yet have the app's look.
- A row of tabs opens with the lit one in view (`useTabsInView`: a strip needs the class `scroll-x`).

**How it moves.** The dock (`src/components/Dock.tsx`) folds its names away while a page is read and steps aside for the keyboard
(`src/lib/keyboard.ts`: `html[data-typing]` and `--kb`; in the iPhone app the keyboard slides over the page and never shoves it). A sheet is dragged away by its top (`src/components/Sheet.tsx`).
Fonts are in the build (`src/fonts/`), the launch picture stays until the first page is drawn, and the phone's text size setting is followed (`src/lib/textSize.ts`),
also when it changes with the app open. With the form bar gone there is no Done over the keys: a tap on the page or a list pulled down puts them away (`putAway`).
A page with no top bar of its own (the welcome, an invite) fades under the clock (`#root::before`), and `.dock-shade` is solid below the dock, so
nothing is half read in the strip a phone keeps for its home bar.

**Found on the way.** A game, a player's card and a challenge open outside the page's error screen, so a game the feed
answered badly blanked the whole app: each now has `SheetBoundary`, and the root has a last `ErrorBoundary`. Yahoo's developer set-up steps were shown to any commissioner, Apple's reviewer
among them. "7:30 p.m.." where a Canadian phone's time ended a sentence (`stop`). Best lineup listed players with no game that night as moves.
The newest iPhones are 402 and 440 points wide, where a zone's four tiles in a row cut "Playoffs" off: a row of four starts at 480 (check 402 and 440 too, not only 360 and 390).

**Seen on the live site the same night.** ESPN draws each club's logo twice, and its feeds name the one for white paper: on our dark pages the
Giants, Spurs, the Lightning and the Yankees were navy on navy. `Crest` asks for the dark-ground drawing first (`darkLogo`, `src/lib/clubOf.ts`), then
the plain one, then draws ours; `light` is for a logo on a white tile. A headline's first line opened on the dash the wire's dateline left behind
(`blurb`, `_shared/sportsDesk.ts`, now for every news list). Neither shows on a made-up season: look at the real feeds too.

**The website's own icon.** The store app has worn the Super Pools mark since §9.66, but the site's one icon was still SaK's crest: a
stranger who put a pool on a Home Screen got it over the words Super Pools, and so did the tab, the install card and every web alert. They
are the mark now (`public/app*`, drawn from `landing/icon.svg` by `scripts/app-icons.mjs`; one safe to cut to any shape, and a plain white one
for Android's status bar), and SaK has its crest back while it is the league open (`src/lib/homeIcon.ts`; the push function names it on
SaK's alerts). An installed copy on Android has the mark in every league, since its manifest is one file. Held by `supabase/tests/home-icon.test.mjs`.

**The App Store's pictures.** The listing still showed the old look, five bare screens of a question pool. There are nine for each size now, each a
headline over the app's own screen with one part of it lifted out, and hockey is in them for the first time: `scripts/store-screenshots.mjs`, with the
invented pools, league, clubs and players in `scripts/store/world.mjs` and the frame in `scripts/store/poster.mjs` (docs/APP-STORE.md §5). Photographing
them showed four small things, fixed in the app: a pool member's name was written twice in the sidebar and on Profile (`seatLine`, `src/lib/format.ts`: it
says Host or Member now), the scoreboard, My Team and the menu wrote "NHL" for any sport's league (`sport.words.league`), and a question the AI drafted
had an empty line under a short title. And in a pool Profile asked for a team name and a motto no page of a pool shows, a favourite NHL
club and the channels hockey is on, even in one about awards night: there it is the member's own name (§9.146), a badge and a colour now, and the hockey
questions come only where there is hockey (`useRinkOn`).

Held by the crest test and the journeys at the end of `e2e/app-fantasy-league.spec.ts`. Build 1.0.1 (9), sent to TestFlight on 28 December 2026
at 05:19 UTC, has all of it with the first set of crests; 1.0.1 (10), sent the same day at 16:57 UTC from `a9df6e2`, has the second, the new icon and
everything up to §9.153.

### 9.145 The folding iPhone, and a header for the App Store page (28 December 2026)

**The strip.** Apple's folding iPhone, on sale since 23 October 2026, keeps a strip 84 points wide down one side for its camera, its clock and its
signal, closed and open on its side. An app built with the iOS 27.1 SDK or later is drawn to every edge, under it
([Apple](https://developer.apple.com/iphone-duo/prepare/)), and ours is built with Xcode 27.2: Sign in sat under the camera, and so would the
bell, a table's points and the dock's More. Nobody had seen it because Safari keeps web pages off the strip: it is the app's alone. Measured in Apple's simulator:

| How it is held | The page | Kept clear: top, right, bottom, left |
|---|---|---|
| Closed (on its side too: the app stays upright there) | 466 x 678 | 0, 84, 34, 0 |
| Open, as it unfolds | 951 x 669 | 0, 84, 34, 0 |
| Open, turned upright | 669 x 951 | 82, 0, 34, 0 |
| Beside another app (from the web, not measured) | about 469 x 669 | 84 on its own outer side, 34 below |

**Out of the strip.** `#root` is padded by `--sal` and `--sar` (`src/index.css`), so a page keeps clear by itself, and so does anything `fixed inset-x-0`.
What covers the whole screen (a sheet's shade, Find anything, the lock, a game table) pads itself with `px-safe-N`, px-N clear of the strip. What
is painted to the edges from inside a page (the top bar, the start page's ground) takes `bleed-x-N`. The top bar folds its words away by the room
it has (`@container`) and no longer by the width of the screen.

**The dock stands in it.** Apple's own tabs do, so the page has the whole height: `src/lib/strip.ts` sees a strip on one side only (a phone on its side keeps
both ends clear, and an Android's camera or buttons are narrower) and writes `data-strip` on `<html>`. There the dock is upright and never folds, and the chat's box sits
on the home bar. It follows the phone as it is folded, turned or put beside another app.

**A row that slides sideways** (`scroll-x`) fades at the side where there is more of it, on every phone: tabs, filters and tables were cut off square, a pill at a time.
It follows the finger by itself (a scroll-driven animation; iOS before 26 keeps the plain edge), a table's pinned first column stays solid, and a row
that runs off the screen's own edge says so with `to-edge` and has none. A tab opened from a link is brought clear of the fade (`src/lib/tabsInView.ts`). In the
chat the people pill is only its picture until a GM is picked, so the filters after it have room to be read.

**Held** by `strip.test.mjs`, and by a journey in `e2e/app-fantasy-league.spec.ts` that goes through the four poses and lists anything written or
tapped in the strip. The same list was read for every page of a league and a pool on a made-up season and for ten pages before sign-in (nothing; with the padding
taken out, the bell, the badge and more on each). New pages are looked at closed (466 x 678 with 84 at the right) as well as at 360, 390, 402 and 440.

**A header for the App Store page.** Since October a product page on iOS 27 can open on a wide picture; ours had none. `scripts/store-header.mjs`
draws it: a fox and a bison of ours, face to face over a faceoff circle, and "Call it before your friends do" (docs/APP-STORE.md §5).

**The pictures put there by the key.** `scripts/store-pictures.mjs` compares a folder of pictures with the App Store page and, with `--send`, swaps them, with the
same key a build is signed with (§9.128). Apple moved these calls to its App Asset Library in autumn 2026. A test runs it against a stand-in
that keeps Apple's rules (docs/APP-STORE.md §5).

### 9.146 A pool member's own name (28 December 2026)

A pool's seat goes by the person's name: the table, the chat, the reminders and the alerts all say `teams.gm_name`. The one name box
on Profile wrote `teams.name`, which no page of a pool shows, so a name typed wrong while joining stayed wrong, while the chat announced
the new one. In a pool the box is Your name now, and migration 414's `update_my_team` writes both columns. Two people in one pool can't go
by one name (the rule someone joining already meets, in the same words), and a fantasy league's team name leaves its GM's name alone, as before.
The site calls the same function with the same arguments. Held by "a pool member's own name" in `supabase/tests/flow.sql` and a journey in
`e2e/app-store-review.spec.ts`. Live since 28 December 2026.

### 9.147 The first hour, looked at (28 December 2026)

The redesign (§9.144) was drawn on a league in full season. This is the same look at what someone new sees: the welcome, a pool a minute old, a friend who has
followed its link, an awards night, a blank pool, a fantasy league with no draft date, all opened on made-up people in the app's shape.

**A pool before anything has happened in it.** Everyone has a row in a game from the minute they join, and the top of the home read that row: a friend who had
picked nothing was told "Picks: In", "1st of 2" and "53% chance to win", with the one thing to do five cards down. The games' own list knows what waits
on a member and when it locks, so the page now reads that (`src/lib/poolHero.ts`): "16 to go", the next lock, and a line that opens the game. There is no place
and no medal while nobody has a point or coins are level (nor on the widget, nor in While you were away), and no chance to win until two are in and one has picked. The Picks page and the Table rank the same way (`placesIn`,
the database's `_pool_ranked`: points, then the closest tiebreaker). A host's Add a game is one line a game, opened by a tap (`#/host?add=1` opens the first), and
the ready questions follow what the pool is about (`aboutOf`): an office pool was offered "Will they make it to the altar?".

**A league before its draft.** With no date the home and the draft room counted down to nothing and spoke of "tonight's draft". They say "No date yet" (`draftOf` says tonight's,
tomorrow's or the draft), and the commissioner is handed "Set draft night", which opens that part of the Commish page (`#/commish?to=settings`; any part's id works). My Team's empty rows
say the draft fills them, the scoreboard is the night's scores and the way to the draft room, and a seat nobody has taken can't be called out for a bet.

**A long page's places.** The Commish page is some twenty parts. `JumpRow` is a row of them that stays under the top bar, goes to one on a tap and lights the one being read: a
`Section` with a `place` joins it. The fan zones' pages use it too; their row used to leave with the top of the page.

**Under the bar.** In the iPhone app and on a Home Screen the top bar stands a clock lower, and what stays while a page scrolls had counted 48 points alone: the player search, a player's
tabs, the keepers' count and the mock draft's clock slid in behind it. `--bar` is the bar with the clock; `under-bar` stops there, `scroll-mt-bar` is where a part a link goes to stops (`--row` more with a row of places).
A size taken from the screen's width uses `--vw`, a hundredth of the room the page has: on the folding iPhone a date ran out of its tile.

**A league's own colour.** The main button was SaK's goal red in every league. It is the league's own now, and red only in the founding league (`data-founding` on `<html>`). One too
dark to read on the night ground is lifted until it does (`src/lib/shades.ts`); every colour the picker offers stays as it is. Every page lights a tab in the dock (`src/lib/dockLit.ts`): the list it
belongs to, or the place you came from.

**No dollars in the app** (§9.70): a pickup's fee showed in two lists there. One place writes a move now (`src/lib/moves.ts`), and the commissioner's switches for money stay on the website.

**Read aloud.** Every page of a league and a pool was swept for a button or a box with no name; eleven switches had none (`Toggle`'s `name`, where the words stand beside it).

**Held** by `new-person.test.mjs` and ten journeys in `e2e/app-first-hour.spec.ts`, one of which gives the browser a clock, which no journey had. What the same look found in the database is §9.148.

### 9.148 The first day, in the database (28 December 2026, migration 415)

Three things a new league or pool was given wrong, found by the same look (§9.147).

**A draft that fills the roster.** A new league took SaK's 18 rounds, which are 24 places less its six keepers, whatever it keeps itself: the sample league drafted 18 for 24. `_draft_rounds` is the one
rule now: a round for every place on the roster, IR aside, less the keepers once a team has anybody to keep. A keeper league's first draft fills the roster, since nobody is on a team yet; bringing
rosters over from another site takes the keepers' rounds off again. The roster editor works it out the same way (`src/lib/draftRounds.ts`) and says when the league's own number differs.

**A host's coins.** Everyone who joins a pool is given, at the door, the coins its pack has already handed out. The host waited for the hourly job, so a host with 1,000 looked up at friends with 1,300. `_pool_open`
pays them as the pool opens.

**One place for a member in each pool.** My pools ranked every pool by coins, in the order people joined while everyone was level: a host was "1st of 4" in a pick'em nobody had picked. `_pool_place` is the one answer: the place in the
pool's main game (the crown its table opens on), shared by everyone level on it, and none while nobody is ahead of anybody. My pools and the widget's own address (§9.99) both read it, so new code that says a member's
place on one line asks it too. The address names the game as well, and a score is said in that game's words: "3 weeks", not "3 pts" (`src/lib/boardKinds.ts`, which the Worker reads too).

### 9.149 The right page, on every screen (28 December 2026)

The same look again on an iPad, and on what a pool shares with a fantasy league.

**What it is read on.** Two dozen sentences said "phone" to someone holding an iPad or sitting at a computer. `thisDevice()` (`src/lib/platform.ts`) answers phone, iPad, tablet or computer (an iPad's browser
calls itself a Mac and gives itself away by taking touches), and a sentence that names the thing asks it.
The privacy and terms pages said it sixteen times more ("your account lives on the phone you joined on") and say device since
31 December 2026: a page of that kind reads the same to everyone, so it asks nobody's screen.

**A page only one kind of league has.** "My lineup" and "Live scores" on the app's icon, "make my picks" said to Siri, an alert, a bookmark: each goes straight to a page, whichever league is open. A hockey lineup
opened inside a pool about a TV show, empty. `PageOf` (`src/components/PageOf.tsx`, used in `main.tsx`) wraps such a page: with the right kind open it is simply the page; otherwise it opens in the member's one
league that has it, asks "Which league?" when there are several (`withPage` in `src/lib/pageOf.ts`: ones being played ahead of ones being set up, none they only watch for a page about their own team), and goes to
the open league's own nearest page when there is none. A league that won't open is tried once (`mayTry`). A pool with no games to pick opens its survivor, its scores or its questions for "Picks", and a member's face in a pool goes to
their side of the chat, never to a lineup.

**Hockey inside a pool.** NHL centre, the game sheet and a player's card were written for a fantasy league, and in a pool they spoke of your starters, of rosters nobody has and of players to add, with a column of fantasy points. With
`kind` 'predict' they leave all of it out: the injury report is the players people know, the top of NHL centre counts goals, and a player is his own numbers (`ownLine` in `src/lib/playerstats.ts`: points for a skater, wins for a goalie).

**A week of fifty games.** Pick'em was drawn on the NFL's sixteen. Past twelve games a round's days have names, past twenty there is a row of them to go to (`JumpRow`), and a day that is over folds to a line with how many were right. The cards
sit two across from 700 points.

**A player's season, every figure of it.** `player_season` keeps the eleven figures most leagues score. The player page asked it for all of them and printed what wasn't there as 0: 85 points read "P 0", and "Where his points
come from" left out what it couldn't see, so Vasilevskiy's added up to 36 of his 58 (starts, losses and overtime losses are in SaK's scoring). The store's season line now carries the windows' figures too, the page adds up his own games
(`sumGames`), and one that nobody keeps for him has no tile. The category pickup advisor read the same table: a stat it lacks leaves last season's pace alone, where it had counted a season of nothing.

**No dollars in the app** (§9.70), in words as well: a rule, a trophy's story or a line of history that names a sum loses that sentence there (`withoutSums`, `src/lib/features.ts`), and the page says such rules are on the website; the editor always
opens the whole of it. The Money page is called Pickups there and has only those, and the founding league's tour leaves out what is about dollars (`web` on a feature).

**Smaller things.** The night's game tiles share a wide row instead of leaving half of it empty, a player's game log keeps its dates in view as it goes sideways, and a pool's sidebar no longer carries a hockey season.
A wide iPad has no top bar, so what stands behind its clock is `#root::before`, solid now: words went by faintly in it. A league's badge is its short name up to four letters and its initials past that (`badgeLetters`, `src/lib/badge.ts`),
the chat box's hint is the longest that box shows whole (`useHint`, `src/lib/hint.ts`), and on the scoreboard a starter's line keeps each number with its unit and has a third of the row with the chat beside it.

**Held** by `right-page.test.mjs` and `e2e/app-right-league.spec.ts`. The made-up member the journeys sign in as is in `e2e/member.ts` now, for the next ones to use.

### 9.150 A mark that isn't a wristwatch (28 December 2026)

Seen on a phone among other icons, the Super Pools mark was a watch: a gold ring with a dot in it and two straps above and two below. The four hash marks are inside the ring now, beside the dot, where the ice has them, on a pool of blue
(docs/BRAND.md §6). Patrick chose it from a picture of the two.

- **One drawing.** `landing/icon.svg`. `node scripts/app-icons.mjs` draws every flat file there is from it in three seconds: the website's, the asset catalog's, Android's and both launch screens (it no longer goes through `assets/` and `@capacitor/assets`).
  The small flat ones in the landing's pages, `ProductMark` (`src/components/Brand.tsx`) and `mark` (`worker/preview.ts`) are the same shapes in plain colours.
- **The iPhone's, in layers.** `ios/App/App/AppIcon.icon` is Apple's format for iOS 26 and later: `icon.json` and four SVGs, drawn and checked in Icon Composer's six looks (default, dark, clear and tinted) at 60 to 1024 pixels. Xcode builds it in place of
  the asset catalog's icon, for older versions of iOS too. A gradient there runs across the layer's own shape and takes two colours.
- **Android** gets a background that fills its layer (it stopped short of the edge, which showed when a launcher slid it about) and a one-colour layer, so a themed Home Screen can paint it.

`home-icon.test.mjs` holds the layers to the same measurements as `landing/icon.svg`.

### 9.151 An app anyone can read, hear and tap (28 December 2026)

Until now a page was looked at. This time each was measured: how faint every word is against what is really behind it, how large everything a thumb presses is, what a phone that
reads the screen aloud says, and what is cut off with the words set larger. Forty-nine pages of a hockey league and a pool, the sheets that open over them, the fan zones, the Sports centre, the games, and what somebody signed out sees.

**Words that read.** A team picks any colour, and a name in deep red, purple or royal blue was a name in the dark. `readable` (`src/lib/format.ts`) keeps the hue and lifts it only until it reads at 4.5 to 1 on the lightest card there is; a
colour that reads as it is stays as it is. A member's own message (`bubble`) is their colour, deepened until white reads on it, or left bright under dark words where that would turn it to mud. The quiet grey went up a shade. Goal red is a
light and a line: words in that colour are `text-live`, and a count in white sits on `bg-badge`. In a fan zone the club's words are lifted the same way, its bars and lights keep the older tone, and what is filled with the club's colour and
carries words is the colour the club wears, under whichever ink reads (`--club-fill` with `--club-ink`): Calgary's button is Calgary's red. What lost, is used up or is out has its mark greyed (`faded`) and its words in the quiet grey; a
whole row is never made see-through, which had taken the words with it.

**What a thumb can hit.** Everything to press answers a thumb over 28 points each way at the least: a chip and a pill have the room around them by themselves, a short link or a small button carries `reach`. A link in the middle of a sentence is `link`: its colour alone isn't enough to find it
by. A button never stands inside a line that is cut off with dots, since its room was cut off with the words; names wrap instead. A row of pills moves sideways only (it could also move by the few points of that room, and took the finger that
meant to scroll the page).

**Read aloud, and from a keyboard.** Every page has a title of its own (an `h1`, out of sight where the design has none), and a page that opens says it (`PageSaid`): a tap used to change the page and leave a reader where it was. A row that opens
something is one button named in words, `say` on a player's row or a team's badge that stands by itself; anywhere else a badge stands beside the name and is passed over. A lit button says it is lit (`aria-pressed`), one that opens
something whether it is open. A table wider than the phone spreads `slides('what it is')`, which names it and lets the arrow keys move it. A colour on offer is said in a word (`colorWord`). What is hidden from sight inside something that scrolls needs that thing to be `relative`: a message's own button for a screen reader was laid out as far down the window as the feed is long, and for its first hour live the chat page could be pushed up off the screen, composer and all.

**What stands in front.** A sheet takes the keyboard in with it, keeps it, and hands it back to what opened it. Everything that covers the page (a sheet, the finder, a photo from the chat) registers with `bringFront` (`src/lib/inFront.ts`), one list for
three things: Escape and Android's Back close the one on top (Back had turned the page behind an open sheet, and on Home left the app from under it), and an alert tapped with a sheet open closes it and shows its page (the page had changed where
nobody could see it).

**A chart under a finger.** The points race, a club's hundred seasons, a player's games: slide along one and it reads out the step under the finger with the light tick a wheel gives, while up and down still scrolls the page. That is `Scrub`
(`src/components/Scrub.tsx`), and to VoiceOver or a keyboard the whole chart is one slider that says each step in words, rather than forty-seven buttons five points wide. A chart is drawn at the width it has (`useWidth`); scaled down from one
drawing, an iPhone's dates came out five points high.

**Larger words.** The app follows the phone's own text size to 130% (§9.144), and now nothing is cut off there, nor on an iPhone whose whole screen is zoomed, where the app is 320 points across. `--tz` on the page is how large the words are and `tight:` says a line
holds fewer of them than on the narrowest phone we draw for: a row of tiles goes to fewer. A figure in a tile sizes itself (`Fit`), a column of figures grows with them (`fits-8` for `w-8`), and letters that are a picture stay one size (`still`).

**A sign is what is shown.** `signed` and `withSign` take a figure's plus or minus from what is printed, so nothing reads "−0" or "+0.0".

**The share sheet** has one row of round marks in the order people use them, Messages and WhatsApp first, in place of nine loud blocks. Another club's zone is picked from a pill that says Clubs (`ClubPicker`).

**Past seasons put right.** ESPN's old tables carry a club's record truly and three things loosely, and the NFL's and the NBA's fan zones drew them as they came: the Chiefs were fourth in their division at 14 and 2, had "lost the Super Bowl" in a spring they
went out in the conference championship, and had won one in a season they missed the playoffs. `rightSeason` (`supabase/functions/_shared/sportSeasons.ts`) puts each season right on its way out of nhl-hub's `fan-sport-history`: the place in the division is worked
out from the records, a season keeps its seeds only when every conference's run one, two, three with nobody missing, a postseason record is kept only when a club can have it, and only the two that played the final reach it. The seasons are kept in
`hub_cache` as ESPN gave them, so nothing has to be fetched again; the whole history is put together afresh within twelve hours of the function going out.

**Held** by `legible.test.mjs` (every club's colours and every hue there is), `sport-seasons.test.mjs` and `e2e/app-in-front.spec.ts`. The journeys that open every page of a pool and of a league also ask that each has a title and that everything
to press has a name (`e2e/heard.ts`).

### 9.152 A page arrives in one piece (28 December 2026)

A page drew what it had and moved as the rest came in: a card landed above the one being read, and a tap meant for one thing opened another. It was measured on a processor slowed to a quarter, with every read taking as long as it does on a phone's
connection, by the web's own scale for this (0.1 is the most that counts as good, https://web.dev/articles/cls). Opening Trades moved the page by 0.78, NHL centre by 0.58, the scoreboard by 0.52, the Commish page by 0.51, a pool's home by 0.28 and its host's desk by 0.21. Of the twenty-five pages measured beside the version before, none now moves by as much as
0.01, but for a pool's home on a day with games when the live room can't be reached (0.07: the card kept for the room is taken away again).

**One body, shown whole.** A page's body stands in `Held` (`src/components/Held.tsx`). What is inside is there from the first moment, only not drawn, so everything it needs is asked for at once; a shimmer as tall as the screen stands in for it, and is
seen only when the wait is long enough to notice. The page says what it waits for itself with `until`, and a part whose height hangs on a read of its own says so with `useHolding`. Nobody waits more than three seconds: a read slower than that comes in when it
comes in. Once a page is shown it stays shown, whatever is read after.

**What the phone already knows comes first.** `useKept(name, null)` opens a page on the copy it last had, and null means it was never read. So a page says there is nothing here only once it has asked: the chat had said "No messages yet. Fire the first shot" to a
league with hundreds of them for as long as the read took, and the Book that it was closed. Its third value is for a read that didn't come back, and is taken only where there is nothing to show, so a dropped connection never empties a page that was full. NHL centre
opens on its last copy the way the fan zones do (`useKeptHub`). What is read about one player (`src/lib/aboutPlayer.ts`) or one of anything (`useForVisit`) is kept in memory for the visit: open him again and he is there.

**A page that can't be read says so.** The chat, NHL centre and every page of the Sports centre (`Fresh` takes `err`) ask again when told to; a player's page says which of his games and news couldn't be had.

**A place for a figure on its way.** A fan zone's hero has its four tiles from the first drawing, with their names on (`HeroTiles`), and the club's record and next game have their lines (`Waiting`); each is filled in where it stands. An injury's write-up keeps the
lines it is about to take.

**Long work in short pieces.** A season played out three thousand times, a draft gone over pick by pick, every GM's next weeks: each held the page still while it was worked out (at that quarter speed My Team was busy for two and a half seconds as it opened, 0.9 of them in one go; it is a third of a second now, the longest piece under 0.2). Work like that is now a function that stops
between its parts, and `inSlices` (`src/lib/slices.ts`) runs it eight thousandths of a second at a time, with the phone drawing and scrolling in between; `worked` (`src/lib/worked.ts`) makes the hook that does it once per answer. Half of the rest was asking what day it is:
a phone builds a date's format from the ground up each time `toLocaleDateString` is called, and a page called it thousands of times as it drew. A format is built once now (`dated` in `src/lib/format.ts`, with `etDate` for a moment's day in the league's own time zone), and today is
worked out once a minute. Code that writes a date in a row or a loop takes it from there.

**Held** by `quick-pages.test.mjs` and `e2e/app-quick-pages.spec.ts`, which watches pages open the way a browser does: with reads that come late, and with one that never comes.

### 9.153 Ready before the tap, and back where you were (28 December 2026)

**The first opening.** The app starts on little of its code, and each page's came the first time it was opened. React holds whatever stands in for a page for three tenths of a second, however soon the page comes, so every first opening blinked. `part` (`src/lib/part.tsx`) is its
`lazy` without that: a file already here is drawn at once, with nothing in between. Every page is listed with its address in `src/lib/pages.tsx`, and while the phone has nothing else to do the places in the dock are fetched (`useAhead`; in the app, where the files are on the phone already,
everything in More with them), as are the draft centre's other tabs and the parts of a game's sheet. Where a file does have to be waited for, what is in it is drawn a little at a time (a transition), so a big one, the draft's board, no longer holds the phone for a second while it is built. A finger landing on a link starts the page behind it, and so does a mouse over it. A first opening took 300 to 540 thousandths of a second behind a spinner; it takes 27 to 132 with none. A member who
asked their phone to spare data is spared the guessing, and a file that couldn't be had early is nobody's trouble: it is asked for again when it is opened, and the app isn't loaded again for it (§9.163).

**Its top, and back.** A page you go to opens at its top, and going back (the phone's swipe, Android's Back, a link that says so) puts you where you were on the one before. Neither was sure: a page opened a second time was drawn as far down as the page you came from, and going back to a page
still reading its numbers left you at its top, since the browser tries only once. `PagePlace` (`src/lib/place.ts`) is one rule for every page. It keeps where each step of the visit was left, through a reload too, and goes back to it once the page is as tall as it was; a finger, a wheel or a key takes over at once. A page
never scrolls the window to its own top. A tap on the place in the dock you are already on does, as in the phone's own apps. What goes to a part of a page calls `goToPart(id)`, which waits for a page still held and stays on the part while the last of the page comes in: a link to an invite, to a step of the commissioner's
setup or to a fan's post had gone by a guessed pause.

**The page behind a swipe.** An iPhone draws the page you are swiping back to from a picture it took as you left, and only if the browser may put that page back in its place itself (`history.scrollRestoration` is `auto`). The first version of `PagePlace` said `manual` for good, so for the
hours it was live a swipe back in Safari pulled an empty dark sheet across, which stayed for half a second after the finger lifted; the real gesture in the simulator showed it, and nothing in this container's Chromium could. So on Apple's browsers every step is left on `auto`, and taken off it for the one moment the browser
would make its own try, which comes straight after `popstate`: the picture is there, and the old page still never moves before the new one is drawn. Nothing else sets `scrollRestoration`. What stands over a page has to match its picture too, so the dock keeps whether its names were
folded away at each step and is that way from the page's first moment (`useFolded` in `src/components/Dock.tsx`); its names had shown for a sixth of a second as the page landed.

**One question where there were twelve.** The frame asked the server a dozen counts each time a pool opened, to know which places belong in its menu, and kept none of them, so a pool's dock said Questions for a moment before it said Picks. `usePoolRuns` (`src/lib/poolRuns.ts`) is one small read shared by everyone who
wants to know, and kept: the pool's games, the events they are on, and whether it has asked a question. The events a pool could be played on are `usePoolEvents`. The Sports centre's last answer to each question stays for the visit with its age on it, so going back to a board shows it at once (`useFeed`).

**Held** by the same two tests: a second opening at its top and a return in its place, each step left the way an iPhone wants it, the dock as it was left, a reload that keeps it, the dock's pages opening with nothing left to fetch, a link's page fetched as the finger lands, and the dozen counts being one.

### 9.154 What a reviewer's walk turned up (28 December 2026)

A read of the whole app as Apple's reviewer would use it, before the first submission. Fixed:

- **Draft night's built-in call stays on the site** (`callRoomShown` in `src/lib/features.ts`). It is another company's room inside the page and wants the microphone, which the app never asks for, so it could only have failed. A call link the commissioner pasted still opens in its own app.
- **Someone in no pool can delete their account** (`AccountFoot` in `src/components/DeleteAccount.tsx`). Delete lived on Profile, which an account with no seat never reaches. The same line lets go of everyone they blocked.
- **A fan post's writer can be blocked** (migration 416, `fan_block`), in the same list as the chats and lounges. The button shows only when `fan_board` says `block`, so the page and the database can go live in either order.
- **The League wire on Home** leaves out who you blocked, as the chat already did.
- **"How to see every game" names no price in the app**, where nothing else shows a sum.
- **Everything typed for the AI asks first in the app**: the commissioner's briefing and facts, and a changed message, now go through `askAi()` too.
- A fan post's report no longer promises that three reports take it down: a well-liked post needs more (migration 339).

**Held** by `e2e/app-store-review.spec.ts` and the fan board part of `flow.sql`.

### 9.155 Going back, all of it there; and an offer that waits (28 December 2026)

A page opened whole (§9.152) and came back to its place (§9.153), and then still moved. What the store has, and what a page keeps with `useKept`, is there at once; but a part that reads something for itself (who has said what about a trade, the night's goals, a
league's invite links) started from nothing each time it was drawn, and grew under the thumb a third of a second after the reader had been put back. Measured as before, on a processor slowed to a quarter: going back to the Commish page moved it by 1.00, the scoreboard by 0.60, Home by 0.32, a pool host's desk by 0.12, and a dozen others by
0.03 to 0.11. Of the forty pages gone back to, at two depths each, none now moves by more than 0.005.

**What a part last had.** `useLast(name, first)` (`src/lib/keepState.ts`) takes the place of `useState` for a read that a part of a page makes for itself: the part drawn again starts from its last answer this visit, and the fresh one lands over it. In memory only, per account, league and name; the name says what was asked and about what (a day, a
club, a GM). A read that didn't come back leaves what is there. Where the read fills a form (`LeagueIdentity`, `GarryShaper`), what is being typed when it lands stays. The three loaders behind every page's projections are one (`shared` in `src/lib/projections.ts`) and start from their last answer too.

**A trade half built.** The trade builder forgot everything when its page was left: go and look at a player, come back to an empty offer. With a deal in the address (a suggestion from the finder, a counter-offer) it came back as the address had it, and what the GM had changed since was gone. `useOffer` (`src/lib/useOffer.ts`) keeps the offer for the
visit, one for each GM and one for several teams, with its message, coins, pickups, drops and Future Considerations. An address says its piece once for each step of the visit that carries it (`fill`, `src/lib/tradeDraft.ts`): one with a deal in it takes the offer's place, one that only asks for a player (Propose trade on his card) joins it, one that
only names the GM opens it as it stands. Whoever has moved since is left out of it, it is gone once it is sent, and Start over clears it.

**The calendar buttons come with the hero.** Keep my calendar up to date waited to hear that the database could make the address, a check from the day before migration 401 was live, and pushed a pool's home down by a line when it had. It is drawn at once; an address that can't be made says so when it is asked for, and the file is still there.

**Short facts, wrapped.** `Facts` (`src/components/ui.tsx`) sets a list of them, or a line already written with its dots, in `dots`, so no line starts or ends on one: a player's figures in the trade builder, a goalie's in the fan zone, a table's line in a pool, the scoreboard's teams. A figure nobody has is left out of a line like that. `fmtPts`
puts no minus on nothing (a quiet week had read "-0"). In a pool's table, a sweepstake, a bracket's champions and last one standing, whoever is out has a grey mark and quiet words, as §9.151 has it, where the row had been see-through. A photo stands exactly as tall as the two letters that wait for it (`Mug`), and a page of the Sports centre that
can't be read says so where it had shimmered for good. A headline's picture has its place from the first (`StoryCard`), the sport's mark in it until the picture comes and for good where it can't be had; the row had closed up. On an iPad held upright the first
story stands beside its picture, which had filled the screen.

**Held** by `trade-draft.test.mjs`, a journey that builds half an offer, goes to look at two players and comes back, and two that go back to a GM's and a host's fullest pages with every read slow; the three fail on the version before.

### 9.156 The app on a bad signal (28 December 2026)

Opened with no signal on a sign-in more than an hour old, which is most mornings, the app stood on its opening picture for half a minute and then asked the member to sign in. Out of the tunnel again it could say they were in no pool. A page that couldn't be read said there was nothing there; and where something is saved
whole, a save made then took the place of what was really there. Gone through page by page with the signal cut, on a phone that knows it and on one that doesn't (an arena's Wi-Fi, where the phone thinks it is connected).

**One line to the server** (`src/lib/line.ts`, the database client's `fetch`). Left to itself the client renews a run-out sign-in before anything else, tries that for half a minute with every read waiting behind it, and then reads as a stranger for a minute, which the database answers with nothing at all. Now a sign-in that can't be renewed is lent two minutes, so
reads go out at once and say for themselves that there is no way through. A stranger's read is never sent while this browser holds a sign-in. A request turned down because its sign-in ran out is sent again on a new one. What has had no answer in twenty seconds is given up on. And what a page is handed is one of three sentences in our own words (`NO_LINE`,
`BUSY`, `NO_ANSWER`), never the browser's; `cutOff(error)` says whether something failed for want of a way through or the server said no, and `refusal(error)` (`src/lib/supabase.ts`) reads a function's own words when it did.

**A read that failed is not an answer.** `useRead(read, land, about)` (`src/lib/back.ts`) is how a part of a page reads something for itself: when it is drawn, when what it is about changes, with everything else when it is all read again (a pull, the chip, a phone back from a sleep), and by itself once there is a way through. It answers `[lost, again]`: until it has
landed the part shows its shape, `lost` with nothing to show is `LoadError`, and "there is nothing here" is said only after an answer. A later read that fails leaves what is on the screen. What waits asks the smallest question there is every ten seconds, and everything at once when it is answered (`src/lib/waiting.ts`), because a phone on a dead Wi-Fi is never told that it is over.
The Android app now asks to be told whether the phone has a connection, without which its page always hears yes. The season's schedule and the projections are `{ is, lost, again }`: a schedule nobody has read is not a season without games.

**What is saved whole waits until it has been read this visit.** A lineup for a day ahead, the draft queue, the league's rules, its past seasons, the voice's briefing and the fund's settings each go over what is there.
- *Days ahead.* The lineups saved for them are one copy in the kit (`plans`, `knows`, `missed` in `src/lib/lineupKit.ts`; the rules in `src/lib/savedDays.ts`) for every tab of My Team, where each had read its own. A day drawn before they are in looked like today's, and one move then replaced the real one; now the day waits (`daysAheadWait`), and every save goes through `useSave`, which refuses
  in words until they are read. A week or a month set at once has an Undo that gives each day back what it had of its own, or nothing.
- *The draft queue* (`src/lib/draftQueue.ts`) puts the new list in before it takes the old one out: the other way round there was a moment with nothing queued, and a line lost there left it empty with the clock running. One changed with no signal is saved when there is one.
- *The editors* open on `fresh`, not on the copy the phone kept.

**More than a thousand.** The server answers a thousand rows at most, whatever is asked for. In a pool the NHL's weeks stopped at 24 February and the NBA's at 13 March, the thousandth game of each, and the Book's oldest tickets were about to go. What can grow past it pages through with `selectAll`. The Book (`src/lib/book.ts`, `bookShelf.ts`) reads only the markets and tickets the live line says have moved: each had brought back over
half a megabyte.

**The live line drops, and says nothing of what it missed.** It opens again by itself, but what was sent meanwhile never comes. `reopened(again)` (`src/lib/supabase.ts`) goes to every `.subscribe(...)` and reads again each time it does. The chat lays its newest page over what is on the screen (`caughtUp`, `src/lib/chatSince.ts`): a message put right or taken down reads as it does now, and
where more was said than a page holds it never joins the two ends over the gap. A message that didn't send comes back with who it answered: a reply on a private line would have gone to the whole league the second time. (Since §9.162 one that has no way through waits in the chat and goes by itself.)

**Told once.** A page opens on what the phone kept, which can be older than its last look: a squares win already told was told again as the fresh board landed, and draft night could call out the last pick of a draft that ended days ago. What is news is judged on what was read this visit. And a sheet is in the list of what stands in front (`bringFront`) from the moment it is drawn, a layout effect:
on a slow phone Escape or Android's Back in between went to nothing.

**Held** by `line.test.mjs`, `waiting.test.mjs`, `saved-days.test.mjs`, `book-shelf.test.mjs`, `left-off.test.mjs`, and `e2e/app-no-signal.spec.ts`: the league opened in a tunnel, four pages read on a dead Wi-Fi, a day ahead, a queue, a reply and the league's rules saved through one, the chat after a break, and one market moving. All eleven of its journeys fail on the version before.

### 9.157 The app ran off the screen (28 December 2026)

On Patrick's iPhone 17 Pro Max (build 11) every page was cut off on the right and could be dragged sideways, with the dock below the foot of the screen. Measured from his pictures, it was our ordinary page drawn 1.111 times its size.

**An iPhone draws a web page larger when a text box with letters under 16 points takes the keyboard**, by 16 over their size, and leaves it so after. His phone's text is set small, so the app's words are at 90% and a 16 point box was 14.4: 16 / 14.4 is 1.111. In a browser two fingers put the page back. Inside the app nothing could: Capacitor switches the pinch off the
moment a zoom begins. Seen in a simulator (iPhone 17 Pro Max, iOS 27.2) by tapping into the chat's box and going back to Home: 1.111 with the phone's text at small, 1.064 at medium. By the same rule a box of smaller letters (the chat's search, a new poll) does it at any text size. Every build up to 11 has it.

- **The app's page can't be zoomed** (`heldStill` in `scripts/app-web.mjs`): its copy says `maximum-scale=1`, and a page it can't be written into stops the build. The website's page doesn't say it, since people zoom in to read there.
- **The words' size goes on the body, never on `<html>`** (`src/lib/textSize.ts`). There an iPhone counts a rem by the resized letters too, so every gap, row and column went up and down with the words, and a column that already grows with them (`fits-8`) grew twice. Now the words change and the page around them keeps its size, which is what §9.151 was measured with.
- After both, the same walk leaves the page at exactly the width of the screen at the four sizes tried, small to the largest, and every page was measured again at 440, 402, 390 and 360 points and on an iPad.

**To see it again:** `xcrun simctl ui <device> content_size small`, focus a text box, and read `visualViewport.scale`, which should stay 1. Chromium never does this, so no journey can show it.

**The website does it too**, for a box whose own letters are small. Tapped by hand in the simulator's Safari, and from the Home Screen, letters of 12, 14 and 15 points drew the page at 1.334, 1.143 and 1.066, whether the box was tapped or a button opened it; 16 points never did, nor did a drop-down of any size. Two fingers still put the page
back there, but nobody should have to. So whatever is typed in has letters of 16 points in an iPhone's browser, one rule in `src/index.css` that names our small sizes. The other way, holding the page at `maximum-scale=1` for the second a tap takes, worked as well and was left alone: it runs on every tap, and the stylesheet runs on none.

**Held** by `app-page.test.mjs` (the app's copy and the site's), the last journey in `e2e/app-welcome.spec.ts` (the size on the body, followed while the app is open) and `typed-boxes.test.mjs`, which reads every box in the site and fails on a small size the rule doesn't name.

### 9.158 Words a phone was cutting (28 December 2026)

Measuring every box for §9.157 turned up what a phone cuts short inside one. A drop-down writes out its choice on one line and cuts what doesn't fit, with nothing to say so.

- **Compare two players** (`src/components/SitStart.tsx`) stood on two drop-downs side by side, and most hockey names are longer than half a phone. It is a matchup now: both faces on their clubs' colours (`clash`), the whole name under each, tonight's game, and the one to start ringed in the league's colour. A row is a label with a bar for each
  side, growing from the middle, so a glance down the card says who is ahead and by how much. A face is a tap to his card, and neither list offers the other side's player. It opens on two who could trade places, a benched player against the weakest starter he could stand in for, where a night with nobody to bring in used to open it half empty.
- **A list whose choice is drawn beside it is a small button** with the phone's own list laid unseen over it, as the fan zones' `ClubPicker` was. The two players' Change is one, and the fan zones' public header is another: it was cutting "Vegas Golden Knights" under a title that said it whole.
- **The chat's search has the row to itself.** The way to another room stands aside while a search is open. At 360 points the box had 143 of them.
- **A hint in a box of one line is about thirty letters or fewer.** Eight were longer and lost their point on every phone; what mattered in them is a line of its own or is gone.
- **A new pool's invite is shown once.** The link had a box of its own and stood again in the message under it. Now it is the message, the link in it, and holding it down selects the whole of it.

### 9.159 Typing in a phone's browser, and a poll in a sheet of its own (28 December 2026)

Seen while the fix of §9.157 was tried with real taps in a simulator's Safari (iPhone 17 Pro Max, iOS 27.2): a tap on the chat's box
slid the whole page up, and the top bar and the head of the chat were off the screen for as long as anything was typed.

- Safari shows a tapped box by sliding the page. The chat's column already ended above the keys to save it the trouble
  (`src/lib/keyboard.ts`), but it asked `innerHeight` how tall the page is. While its keys slide up Safari answers 447 for a page of
  796, a second later 796 again, and says nothing when it changes, so the column was told nothing was covered. A page is measured by
  the unit it is laid out in now, a hidden ruler of `100dvh`, and looked at again until everything has settled.
- With the box in sight above the keys the page is put back where it was. Not under a finger, not while somebody has zoomed in to
  read, and not when the box would be lost by it. A box on a page that scrolls is still the browser's to show.
- A sheet in a browser ends above the keys as it does in the app, wherever it is opened from, and brings the box being typed in into
  its own sight. A dialog on an iPad stands in the middle of what the keyboard leaves, where it used to stand half behind it.
- Chrome and Firefox on Android do all of this themselves when the page asks (`interactive-widget=resizes-content`), so on Android it
  asks. Safari learned the same words in iOS 27.3 and leaves the box behind its keys (https://bugs.webkit.org/show_bug.cgi?id=259770),
  so there it does not. The app is not asked anywhere: its shell has its own way.
- `e2e/app-fantasy-league.spec.ts` stands in for Safari's keyboard, the lie about `innerHeight` included (`inSafari`).

Starting a poll was a form squeezed into the message box's row, with its question under the keys. It is a sheet (`PollSheet`): the
question, two to six answers, when it closes, and the button says what is still missing. Return goes from box to box. The poll's card
is redrawn with it: your own answer ticked, whoever is ahead brighter, and once it has closed what the room settled on in the league's
colour. The league's line that says a poll was started stands in for the card until it has been read, and a lost read can be asked for
again (`useRead`, §9.156; it used to leave nothing there for good). A trade's card asks again too, and one that is settled is read once a visit.

- **The feed stays on its newest message** (`useFoot`, `src/lib/foot.ts`, the chat and the lounges). A trade's card, a poll and a photo
  grow a moment after they are drawn, and the newest message ended up under the message box. Now only a move up by the reader lets go of
  the foot. When a late card is what makes the new messages not fit, the chat still opens on the line where the reader left off (§9.115).
  What opens under a tapped message is brought into sight; under the last one it used to be out of it.
- **A box people write sentences in is as tall as its words** (`Grow`): the message box, the lounges', a poll's question and answers, a
  question the voice drafted. The chat's was one line high whatever was in it. `field-sizing` does it where the browser knows it (Safari
  26.2, Chrome, Firefox); an older one goes by the count of the letters.
- The club's crest on the corner of a face is a picture beside a name, so it is not read out before the name (`Mug`).

### 9.160 The voice without its model (28 December 2026)

xAI refused every call from 14:00 UTC that day (403: the account out of credits, or at its month's limit). Nobody was told. The
scheduled posts went out on their plain lines, as they are built to, and a reply fell back to the fantasy league's keyword answers
whatever was asked: a prediction pool's "how does the pool score?" would have been answered with shutouts and faceoffs, and "tell me
a joke" with one about a goalie.

- **A pool answers from its own board** (`garry/standin.ts`, a pure function; `garry-standin.test.mjs`): the table and where the one
  asking stands, what closes or locks next and whether they are in on it, their own calls, what settled and who called it, a question
  they name by any of its words, who is still to pick, how it scores, and a roast or a joke that is a pool's. Off the subject it says
  it can't answer right now and won't guess. It is what a member hears whenever the model gives nothing back: refused, slow, or the
  league's budget for the day spent.
- **The questions the chat hands a pool's member to tap** (`ASK_POOL`) grew by three, what closes next, how my calls are doing and what
  did I miss, and the test reads that list, so nothing is offered that the stand-in can't answer. The buttons under an answer carry a
  pool's page by its name instead of "Open".
- **The bell rings the same day.** A call turned away for the account's sake (401, 402, 403) tells the platform's owner once a day for
  as long as it lasts (`turnedAway`), through the health check's own table and seat. No migration.
- A refusal costs a host none of the day's drafts and a member none of their catch-ups, and both are told it is off, not to try again
  in a moment.
- **The model was told a pool on games alone is ranked by net worth in coins**, which is only how questions are scored. What each game
  counts comes from the Table page's own words now (`boardKinds.ts`, moved to `_shared` so the site, the app's Worker and the voice
  read one list), and a pool with no questions hears nothing about coins.
- A fantasy league's stock answers go by its own voice's name, and "the rules" no longer has a league without keepers keep any, or run
  the three prize races of a league that plays for money.

### 9.161 A sheet over a page that has been scrolled, and a box left behind the keys (28 December 2026)

The second look at §9.159 with real taps in a simulator's Safari found two things more.

- **The Find box slid off the top of the screen** when More was opened far down a page. Safari brings a tapped box to the middle of what
  its keys leave, and for a box that stands high on the screen that means moving *up*: the box at 41 points of a visible 474 was moved by
  196, exactly. What it moves is what is seen of the page, inside the browser's own window on it, and that window came along. The page
  was then put back to where it had been, which moved what is seen and not the window, so everything that is fixed to the screen was left
  196 points above it. A sheet has no place on the page: it is in sight when what is seen starts where the window does
  (`scrollY - visualViewport.offsetTop`), and the page under it goes back to its own place once the keys are gone, unless another page
  has been opened from the sheet. The chat's column does belong to the page, and still goes by where the page was.
- **A password box ended up behind the keys.** Safari offers a strong password in a panel over them, and when the offer is turned down it
  puts the page back to where it was before the box was shown. A box on a page is still the browser's to show, but one that is out of sight
  a second after the keys last changed is brought back by the page.
- The Find box takes the cursor while the tap that opened it is still being answered. A moment later is too late for a phone's browser,
  which gave the box the cursor and no keyboard until it was tapped a second time. What it finds ends above the keys on a small phone and
  on an iPad too (`.find-list`).
- The stand-in for Safari in `e2e/app-fantasy-league.spec.ts` moves the way WebKit does now, what is seen inside the window and the
  window inside the page, so both of these can be acted out there; on the code before, both tests fail.

In a pool the chat calls the voice the pool's voice and draws it with its own icon, where it was a league bot with a microphone whatever
the pool had chosen; its private line says `Only you` on each message, and the filter's words no longer write its name in small letters.

### 9.162 What you say is in the chat the moment you send it (28 December 2026)

Send emptied the box and then nothing: the message came on once the server had answered, a moment later on a good line and seconds
later on a bad one. With no signal the words went back in the box, and it was the member's to notice there was one again.

- **On the screen at once.** A message is drawn as the one it is about to be, at the foot of the chat, and its own row takes its place in
  the same frame: never two of it, never none. If that takes longer than a second there is a clock beside it. Until it is there it has
  nothing to answer or react to.
- **With no way through it waits**, and says so under it, once for however many are waiting, with a way to take each back (its words go
  to the box, and with them what they answered). It is kept on the phone, so it is still there if the app is closed. It goes by itself as
  soon as there is a way through, whichever page is open, to the league it was said in, whichever league is open. What was said first goes
  first: one that waits holds back what was said after it.
- **After half a day it asks.** A word about last night's game that turns up at breakfast says something its writer no longer means, so
  one that old goes only on `Send it now`, and holds nothing else up.
- **It never goes twice.** A line lost while a message is on its way doesn't say whether it arrived. So one that has gone out before is
  looked for first: the same words, from the same seat, in the same room, with a higher number than the newest message this phone knew of
  when it was said. The words themselves are compared on the phone and never put in an address. Two tabs share what is kept, and a lock
  between them gives each message to one of them; the other waits its turn, so the order holds there too. The app has one page and asks
  for none, and a browser that never answers for its locks is waited for two seconds: a lock lost while a phone slept can't hold a
  message up.
- **Said while reading something from weeks ago**, it takes the chat to its newest, where it will be.
- **Turned down**, its words go back in the box, with why. With the chat closed they wait there as a half-written message (§9.112), under
  the place they were going, so what was private stays private.
- **A photo goes the same way.** It is made ready while its caption is written, so one that can't go says so then, and it is in the chat
  the moment it is sent, drawn from the phone. The phone keeps it until it is up (IndexedDB, `photo:` and its name in the bucket), a
  closed app and all. That name is its own: the picture goes up once, and its message is known by it. A picture shared from another app
  (§9.96) goes this way too, and the chat opens with it at its foot.
- **Words don't wait behind a photo.** It takes its time where they slip through, so the photos have a lane of their own, one at a time.
  Words said after one give it four seconds to be there first, then go. A photo is given up on after a minute and a second more for every
  20 KB, where a read has twenty seconds, and once the picture is up only its message is tried again.
- **A photo that couldn't be shown for want of a signal** is asked for again when there is one. It used to say "Photo unavailable" until
  the page was left. That is said now of one that is gone.
- **What you send is what you see.** For its first few seconds the chat is still finding where to open, on the line where you left off
  (§9.115), and a message sent by then could be left below the screen. Sending goes to the foot, and so do the button to the latest, a
  poll just started and a change of filter.

The rules are `src/lib/unsent.ts`, which knows no browser and no database; `src/lib/outbox.ts` gives them the phone's storage
(`sp-unsent:`, cleared on signing out), the database and the pages. A member's words go in with `say(...)`; the chat draws `useUnsent()`,
and `useOutbox` runs under every page (the layout). `line.ts` lets a request name a league of its own for it. A photo is made ready by
`readyPhoto` (`src/lib/chatMedia.ts`) and handed over as `say(..., blob)`. The lounges still go the way they did: the words stay in the
box until they are in.

The question about the AI (§9.130) asks the phone who is signed in now, where it asked the client, which first renews a sign-in that has
run out: a message said in a tunnel waited on that.

The browser tests no longer open the live project's line (`e2e/fixtures.ts`): GitHub's own runs knocked on it as strangers, and what it
said to them sat in its logs beside what matters.

Held by `unsent.test.mjs`, `line.test.mjs` and nine journeys: eight in `e2e/app-no-signal.spec.ts` (a slow answer with the live line
ahead of it, a tunnel with the app closed in it, two tabs, an answer lost, one said from far up the chat, one turned down, a private
reply, a photo) and one in `e2e/app-fantasy-league.spec.ts` (sent the moment the chat opens).

### 9.163 A page out of reach (28 December 2026)

Two of GitHub's browser tests failed on a slow machine, and both were right. A page keeps its code in a file of its own (§9.153). When
that file couldn't be had the site took it for one a new version had replaced (§9.123) and loaded itself again, whatever the reason. With
no signal, one tap on Lineup in a tunnel left a member with the browser's own "no internet" page where their league had been.

- **Which it is, the site says by answering or not** (`src/lib/fetched.ts`). A file that didn't come: the site itself is asked, past every
  cache. No answer is no way through, so nothing is loaded again and what is on the screen stays. An answer means something gets through:
  the file is asked for once more, and if it still won't come it really is gone, and the new version loads, once.
- **A page out of reach says so** where it would have been (`PageLost`), with the top bar, the dock and every page the phone does have still
  there, and opens by itself when there is a way through. A tab says it couldn't be loaded (`LoadError`), and what opens over a page that it
  didn't open and to check the connection. After twelve seconds with no answer at all the page says so too, and is drawn whenever it comes.
- **A page's files are fetched first, and only then run** (`src/lib/filesFirst.ts`, put by `vite.config.ts` where Vite has a helper of its own,
  so every `import()` goes through it). Tried by hand in Safari 27.2 with the server stopped and started: an iPhone's browser remembers a
  script it couldn't have, and doesn't look for it again while the page is open
  ([WebKit 319492](https://bugs.webkit.org/show_bug.cgi?id=319492)). A file Vite names in a `modulepreload` link is worse: it stayed out of
  reach through the next loads of the site as well ([WebKit 270357](https://bugs.webkit.org/show_bug.cgi?id=270357)). So a page first tapped
  with no signal cost a new load of everything once it was back, and could still be missing after it. A plain `fetch` isn't remembered, and
  the script then comes out of the browser's cache, so nothing comes down the line twice. It costs the first opening of a page that wasn't
  fetched ahead about 50 ms on a computer slowed to a cheap phone's speed.
- **A page brings what it opens with.** The dock's pages are fetched ahead, and My Team's forecast is a file of its own that wasn't: with no
  signal the lineup opened with a hole in it. A file names the parts it draws as it opens (`opensWith`), and whoever fetches it early has them
  come along.
- **Loaded again right after a scroll**, a page came back at its top: a browser tells of a scroll a moment after it, and one made just before
  the page went was never heard. Where it is now is asked for once more on the way out (`keep` in `src/lib/place.ts`).

A `part` (`src/lib/part.tsx`) is given the name to say when it can't be loaded, `A_PAGE` for a whole page; code fetched late in any other way
goes through `needed`. **Held** by `fetched.test.mjs`, `files-first.test.mjs` and four journeys in `e2e/app-quick-pages.spec.ts`; the two that
GitHub failed now fail on the code before however fast the machine, and one remembers failed scripts as an iPhone does, since Chromium
forgets them. The build stops if Vite ever moves its helper.

### 9.164 A no to the AI (28 December 2026)

Real taps in a simulator found it: in the iPhone app somebody who answered "Not now" to "Can the AI read this?" could not post in the chat at
all. The question came back with every message until it was a yes. Apple wants another way for whoever doesn't agree (5.1.1(iv)), and a group's
chat is not the AI's to hold back.

- **A message goes with either answer.** The question comes once, with the first message to a room the voice reads: "Send without it" or
  "Allow". The sheet put aside is no answer, and sends nothing. The two buttons stay in sight on the smallest phone and in the largest words.
- **After a no it goes marked** (`meta.no_ai`, put there by `metaOf` in `src/lib/unsent.ts` as it is sent). Everybody in the room reads it as
  ever. A line a page writes for a member (a mock draft's result, a game's score) asks and is marked the same way (`postLine`). Direct
  messages, lounges and photos never went to the AI, so nothing asks about them.
- **The AI is never given it.** In `garry`, a read of the chat leaves the marked messages in the database by itself (`from('messages')`), so
  the next task somebody writes is right without knowing of them. The few reads that need every message say so (`everyMessage()`) and hand none
  of its words on. That covers what it answers from, the thread, what it remembers, the catch-up and a pool's morning. The rules are
  `garry/heard.ts`, which the phone's own catch-up reads too.
- **Asked something in a marked message, the voice still answers**, from the pool's or the league's own numbers, with no model anywhere
  near it (the stand-ins of §9.160). On the private line a sentence over the box says so, with "Let the AI answer".
- **A catch-up says what it left out**: how many messages, and a tap opens the first. With too few left to write up it says that.
- **A poll's question** is typed by a member and posted in a line of the site's, which nobody can mark. The AI is told a poll was started,
  never what it asks.
- **The switch is on Profile**, on the website too, where nobody is asked: "Let the AI read what I write". It counts for what is written from
  then on, from that phone or that browser. A message already sent stays as it was, and fixing one that went to the AI asks first.

What the voice writes about by itself, a pool's questions, picks, table and results, carries the names members go by whatever they answered,
and the sheet and `#/privacy` say so. Leaving a name out of that would need the answer kept with the seat.

**Held** by `garry-heard.test.mjs`, which runs the real function against a stand-in database and a stand-in model and reads every word that
model is sent; `unsent.test.mjs`; `e2e/app-store-review.spec.ts` and the catch-up's journeys in `e2e/app-fantasy-league.spec.ts`.

### 9.165 The keyboard stays up between messages (28 December 2026)

The same taps found the other: on an iPhone the keyboard went down with every message sent. A tap on Send takes the cursor out of the box, and
the phone puts its keys away. The tests press Send too, but a desktop's browser has no keys to lose.

- What stands round a box somebody is writing in is pressed with the cursor left where it is: `onMouseDown={keepsCursor}`
  (`src/lib/keyboard.ts`) on what holds Send, the names an @ offers, the row of who will read it, the actions under a tapped message, and
  the lounges' form.
- Reply, a comment on a trade and Edit put the cursor in the box as they are tapped, so the keys come up with them.

- With the cursor left in it, an emptied box showed something of the phone's own. An iPhone guesses the rest of a word and draws it in grey
  after the letters: "Good mor" sent with "ning" still showing left "ning" in the empty box, over the hint, until the next key. Eight ways of
  emptying a box were tried in Safari and three left it clean. A space typed and taken back is one of them, and leaves the keyboard's
  own guesses right too (`clearGuess`). `Grow` does it by itself whenever the page empties it, so every box people write sentences in has it.
- "Super Pools is typing" showed under a message to everyone when the box was then pointed at the voice's private line. The message says where it
  was asked now, not where the next one is going.

**Held** by a journey in `e2e/app-fantasy-league.spec.ts`: a message sent, a name taken and the plus pressed with the cursor where it was, and Reply
and Edit putting it in the box; and by two in `e2e/app-store-review.spec.ts`, for the grey letters and for who is typing.

### 9.166 The website opens, whatever the signal (29 December 2026)

The store app carries the site's files inside it. A browser, and the copy of the site on a Home Screen, asked for the page again at every
opening, so with no signal a member got the browser's own error where their league had been, whatever this phone had kept of it (§9.87).
Looking at how the website opens found three more things wrong with it.

- **With no signal, or hardly any.** A member's browser keeps the site's own files (`public/sw.js`, told by `src/lib/keepSite.ts` which
  version this is and which files were used, once the page has settled). Online the page always comes from the site, so an update is on every
  phone at its next opening. What is kept opens with no way through, or after three seconds without an answer (eight for whoever loads the
  page again, who wants the newest); one older than two weeks only with no way through at all.
  - One cache for each version, named by its first script, the page put in last: a version is there whole or it isn't there. The last two stay,
    for a tab that is still running the older one.
  - An update brings along, under their new names, the pages and parts this phone has opened before, or yesterday's pages wouldn't open on a
    train today after an update nobody noticed. A file's name without its eight changing letters says which is which.
  - Nothing comes down the line twice, and it costs the opening nothing: 237 ms with it and 231 without on that slowed computer.
  - Only the site's files are kept, the same for everybody. What a member last saw of their league is `keep.ts`'s, as before. Somebody reading
    an invite, the store app and a browser driven by a script keep nothing.
- **While it comes.** An iPhone's browser shows nothing at all, not even the page's dark background, until the page's stylesheet and its fonts
  are in, wherever in the page their links stand (tried in the simulator, iOS 27.2). The launch mark is in `index.html` itself now, the links to
  those files sleep in the built page (`data-rel`, `drawsFirst` in `vite.config.ts`), and the page's own few lines fetch each file and wake its
  link once it is in. `src/main.tsx` waits for the stylesheet, and the mark stays until the app has something to show (§9.167). After eight
  seconds a slow line is told so. The store app's page keeps ordinary links (`awake` in `scripts/app-web.mjs`): its files are on the phone.
- **A first visit cut off half way.** That browser also remembers a file it couldn't have: one named in a link through every later load of the page
  ([WebKit 270357](https://bugs.webkit.org/show_bug.cgi?id=270357)), a script for as long as the page is open (§9.163). A file out of reach for a
  second and a half left an empty screen for as long as the tab was open. What a page fetches for itself it can ask for again, so each file is asked
  for until it is here. The files the first script needs, which the build names in `modulepreload` links, are scripts of their own after the first
  one; when one of those didn't come, the page is loaded once more as soon as all of them can be had. After three goes it says so, with Try again.
  The page's load event says when every script has come or failed. On iOS 18 it came 80 seconds late once a script that others lean on had
  failed, so the browser's own list of what has come is looked at too (`allIn`). Asked to load the page again, that simulator once held it back as
  long again, so what is still on its way is let go of first (`window.stop()`), and Try again asks for the page once more whatever is under way.
  The next time nothing was held back, with that or without: the page was up in 4 to 7 seconds.
- **A line that goes quiet.** A page's file that has said nothing for ten seconds is given up on (`QUIET` in `src/lib/filesFirst.ts`), and the next
  go starts afresh. It was waited for as long as the browser would, a minute and more, and Try again waited with it. The opening itself has Try
  again after twenty seconds in which nothing came and nothing failed: a copy on a Home Screen, and the browser inside another app, have no button
  of their own that loads a page once more.
- **A phone whose storage is slow.** What it kept of the league had 400 ms to come out of its storage (§9.87). After that the member stood before
  "Can't reach Super Pools" with their league on the phone. It is opened on whenever it comes, as long as the server hasn't answered first, and with
  no way through it has five seconds (`openOn` in `src/lib/store.tsx`).
- **What it costs.** On a slow line and a computer slowed to a cheap phone the page is dark after 0.2 seconds, where it was white for 1.5, with its
  mark a moment later, and the app is up as soon as before (3.25 seconds and 3.24). A later visit is 0.04 seconds slower.
- **An update on its way out.** Cloudflare gave the page for any path it had no file for
  ([single-page-application](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/)), and `/assets/*` tells a
  browser to keep what it gets for a year. One that asked for a new script a moment before it was there kept the page under the script's name,
  and had an empty screen until somebody cleared it. A build file that isn't there is a 404 now, kept by nobody (`not_found_handling` is `none`,
  `worker/index.ts`), any other path still opens the app, and a browser that holds the page under a file's name asks past it and gets the file.

If keeping the site ever goes wrong, take the `fetch` listener out of `public/sw.js` and deploy: every browser asks for that file at every opening
and never keeps it.

**Held** by `site-worker.test.mjs` (the real `sw.js` with a stand-in browser), `worker/test/site.test.mjs` (the Worker under wrangler), the seventeen
journeys of `e2e/app-no-connection.spec.ts`, against a server the test can take away, slow down, cut off or move on to a new version
(`e2e/ownSite.ts`), and one of `e2e/app-no-signal.spec.ts` for the slow storage. A journey that takes a file of the site away does it for the whole
browser (`context.route`): the page's own worker may be the one that asks for it, and `page.route` never sees that.

### 9.167 One opening, from the tap to the page (29 December 2026)

Between the tap on the icon and the first page a member saw up to three things: the phone's own picture of the app, or a white screen for the
site's copy on a Home Screen, then the mark in `index.html`, then the app's opening screen. That last one drew a flat tile of the mark with the red
glow of SaK's goal light behind it and the name under it, and in Safari it stood 80 points higher than the mark before it, which jumped. Now it is
one mark in one place, from the first frame to the page.

- **The mark** is `#launch` in `index.html`: the faceoff dot in full dress, standing free, as large as on the store app's launch picture (18.3% of
  the screen's longer side, never more than 40% of the shorter one or 252 points). It lies over the page until the app has something to show.
  `Opening` is drawn while the league isn't here yet, `Opened` stands beside the app and outside whatever may fail (`src/lib/opening.tsx`), and
  between them they take the mark away in the same breath as the page appears. Nothing else draws an opening screen.
- **Where it stands** goes by the screen on an iPhone and an iPad, never by the page. Safari lays a page out for the whole screen first and a blink
  later for what its bars leave of it, and from a Home Screen iOS 26 and 27 leave the height of the clock out of the page
  ([WebKit 313800](https://bugs.webkit.org/show_bug.cgi?id=313800)). In the page's middle the mark jumped 80 points in Safari's first blink and
  stood 31 above the one on the phone's own picture (iPhone 17 Pro Max, iOS 27.2). A few lines before anything is drawn say where the middle is
  (`--launch-tall`, and `--launch-wide` on its side): the screen's own from a Home Screen, about the middle of what the bars leave in a browser.
  Everywhere else, the store app too, it is the page's middle.
- **What moves.** A ring goes out from the dot once there has been a second to wait. In a browser the mark fades in after a moment, so a page that
  opens at once shows nothing on the way. With Reduce Motion neither. Words, and Try again, come under it only when there is something to say.
- **From a Home Screen** an iPhone shows a white screen until the page has drawn, unless the page names a picture of exactly that screen's size
  ([how it is asked for](https://web.dev/learn/pwa/enhancements?hl=en)). There are some forty sizes with the iPads. So the phone draws its own, a
  few seconds after the site has opened in Safari (`startLaunchPicture` in `src/lib/homeIcon.ts`): the same mark in the same place, SaK's crest on
  SaK's own address, upright for an iPhone and both ways for an iPad. The phone takes the picture along as the copy is added (it lies beside the
  icon as `startup.png`, seen in the simulator on iOS 27.2 and 18.2), so a copy added before this still begins on white, until the page's own mark
  is there. Taking it off and adding it again would cure that and sign its owner out (§9.119): nobody is told to.
- **Face ID.** The lock's cover (§9.88) talked over the phone's own asking, under the tile and the red glow. It is the opening mark where the
  launch picture had it while the phone asks, and says what to do once the phone has said no, or nothing for eight seconds.
- **In the app** `ProductMark` (the sign-in page, the start page, an invite, the fan zones) is that drawing too, with the ring and the dot in the
  accent of the league the page is in.

**Held** by `e2e/app-launch-picture.spec.ts` (the picture an iPhone and an iPad draw has its mark within a dot of the page's own, and the mark stays
where it is whatever the bars take),
`e2e/app-lock.spec.ts` (the cover's mark is where the opening's was), `e2e/app-no-connection.spec.ts` (what stands there while the site is slow or
out of reach) and `home-icon.test.mjs` (the page's mark, the app's and the icon's are one drawing in the same colours).

### 9.168 The live line is live (30 December 2026)

The store's realtime line is what makes an open app live: scores and clocks, tonight's points, the table, rosters, the draft, the alerts and the
league's rules, the moment they move. It brought none of it. The database turned it down every time a member opened the app, and the chip in the
top bar said Live all the same. The live project's log goes back a week and has it for every opening; by what the database has counted since
September it has most likely been so since October. Numbers still came, because the store also reads every five minutes, reads everything again
when the app is back on screen, and has tonight's points from the live room: right, and minutes late, which is what Patrick asked about on 6
December (§9.56).

- **One table took the rest with it.** The line asked for `league`, which has been a view since migration 62. A view can't be listened to, and a
  line is taken whole or not at all. The server had already said yes by then: it answers a line that opens at once, asks the database after, and
  when it is turned down there says so in one message, which nobody was listening for, and doesn't ask again. The Money page had a line of its
  own on `ledger`, which was never on the live line either.
- **Some went out as a stranger's.** A sign-in is good for an hour, so a visit most often begins by renewing one. What a line opens with is
  settled the moment it is asked for, and it was asked for before that was done: open, as nobody, and told nothing. About one opening in five.

A line that hears a table move is opened with `realtimeChannel` (`src/lib/supabase.ts`), and that is where both are settled now:

- **It is open once the database is listening, and not before** (`postgres_changes_options: { wait: true }`). Turned down, it comes back as an error:
  the chip says Not live, and it is asked for again on the widening wait of §9.56. One that is taken is on in a few tenths of a second, and one that
  is never answered is given up on after 25 seconds (it was ten): the client lets the database have its fifteen first.
- **It goes out as the member**: the sign-in is had first, renewed if it must be.
- **It asks only for what can be heard**: a table on the publication `supabase_realtime`, never a view. A new one joins it in its migration
  (`alter publication supabase_realtime add table ...`), live before the site that asks for it.

What a line that works changes, tried on the live project on a night with games on before it was written (a tab of our own, reading only):

- Scores and clocks come every twenty seconds, for every game on, and a schedule's hour comes as a hundred rows at once. The rows are laid over the
  slate together, a moment after the first of them, so the app is drawn once for them all.
- A pool hears its rules, its members, its alerts and the slate. It has no rosters, draft or box scores to hear of, and a hockey night's are
  thousands of rows.
- A page nobody looks at lets the store's line go after a minute, as it already did its live room. Whoever is away for longer has everything read
  again on a fresh line anyway. A draft keeps it, since the tab's name says when it is your pick.
- "Not live on this phone" on the scoreboard waits for a line that is down. While it is being opened the numbers are as the page has just read them.

What it costs. Supabase counts a message for each row and each phone that hears it, with
[five million a month in the plan](https://supabase.com/docs/guides/platform/manage-your-usage/realtime-messages) and $2.50 for each million more.
On a night with games on that is about 80 a minute in a fantasy league (two thirds of them say that a box score moved) and 25 in a pool, for as
long as the app is on screen: a thousand hours of a fantasy league's game nights a month before it costs anything.

To see it on the live project: `select entity, count(*) from realtime.subscription group by 1` lists what is being heard right now, and has `games`
in it while anybody has the app open. A line that is turned down is in the Realtime log as "Unable to subscribe to changes with given parameters".
Nobody has to look for it: the uptime check (§9.37) asks the live project for the same tables a few times a day, on the site's public key, and tells
Patrick when they are refused, with the table's name (`scripts/live-line-check.mjs`).

**Held** by `live-line.test.mjs` (every table the site asks for, read out of its code, is on the live line as the migrations leave it, and no page
opens a line of its own making), and by journeys in `e2e/app-no-signal.spec.ts` over a stand-in that answers as the server does
(`e2e/liveLine.ts`): the line goes out on the renewed sign-in, says Live only once it has been taken, and a score then moves with nothing read
again; one that is turned down never says Live, and is on by itself once it is taken; what a pool hears; and the page nobody is looking at.

### 9.169 The front page speaks before its letters come (30 December 2026)

An iPhone's browser draws nothing at all while a font named in the page's head is on its way (§9.166), and every page of superpoolsai.com named two
or three there, to have them in time. On a slow line (60 KB a second, iOS 27.2) the front page stayed white for 4.2 seconds, the last second and a
half of it for its letters alone. It is up after 2.7 now, and the letters change over when they come.

- **No page names a font for Apple's browsers.** A line of script above the stylesheet names them for every other browser, which draws meanwhile and
  has them sooner for it. On an iPhone, an iPad and a Mac's Safari the stylesheet asks for them, and the page is drawn by then. Every page has the
  same line; `gen_sports.py` and `landing-changelog.mjs` write it into the pages they make.
- **What it is read in meanwhile** is the phone's own condensed letters at Barlow's width and on its line (`Barlow Stand-in` in `landing/site.css`:
  Avenir Next Condensed at 87, 88.5 and 90.5 percent, measured side by side), so a headline breaks where it will and is as tall as it will be.
  Safari knows a line of its own for a stand-in
  [from 27.3 on](https://web-platform-dx.github.io/web-features-explorer/features/font-metric-overrides); before that the words settle five to
  seven points lower as the letters change. Wherever Barlow Condensed is asked for, the stand-in comes next.

**Held** by `landing-review.test.mjs` (every page has the line and names no font of its own accord, and every condensed letter has its stand-in) and
`e2e/landing.spec.ts` (the letters come with the page, and in an iPhone's browser after its words).

### 9.170 The foot of the screen on an iPhone (30 December 2026)

- **The dock stands where Apple's own bars do.** Measured beside Files and Photos (iPhone 17 and 17 Pro Max, iOS 27.2), their glass bars stand 21
  points above the foot of the screen, 62 tall and round at both ends, with the home bar passing under them. Ours stood clear of the home bar, at 42.
  On an iPhone and an iPad it stands at 21 now, as round as theirs, and every page has those 21 points more. How far it stands up is `--under` in
  `src/index.css`; the foot of a page, the chat's column, the dock's shade and whatever sits `above-dock` go by the same. On Android it stays clear of
  what the phone keeps at its foot, which may be three buttons, and in a browser it is where it was.
- **A page cut short.** Opened from a Home Screen, an iPhone on iOS 26 or 27 can end the page a clock's height (62 points) above the foot of its
  screen, at the opening or once the phone was turned or another app was in front
  ([WebKit 313800](https://bugs.webkit.org/show_bug.cgi?id=313800)). Nothing a page does draws in the strip that is left, and the phone says to keep
  clear of the home bar all the same, which is in it, so the dock stood that much higher again: 104 points up. The room for the home bar has one
  name now, `--sab`, beside `--sal` and `--sar` for the sides (§9.145): what the phone says, less what it has cut off the page (`--cut`, the
  screen's height less the page's, from a Home Screen only). The dock, a sheet and the start page's button stand at the page's own foot there.
- **Nothing asks the phone for that room by itself.** The lounge's box did, above the dock, where there is no home bar to clear; it stands where the
  chat's does.

**Held** by `home-bar.test.mjs` (one place asks the phone) and a journey in `e2e/app-fantasy-league.spec.ts` on a page as short as that phone's,
which reads the two rules only an iPhone goes by as they were built.

### 9.171 Game night on the watch, in the car and with the phone on its side (30 December 2026)

The Lock Screen card (§9.74) goes further than the phone's own screen. Apple shows it on a paired Apple Watch (at the top of the Smart Stack), on a
car's screen, in StandBy and, since iOS 27, in the Dynamic Island with the phone on its side. Nobody had looked at it there.

- **A watch and a car.** With no card made for them, both put the island's two halves side by side: a number and a place. They have one of their own
  now (`NightSmall`, asked for with `supplementalActivityFamilies([.small])`, iOS 18 and later): the points as large as the room allows, the place in
  its ring, and the last thing that happened. Apple leaves it [152 by 70 points on the smallest watch, and up to 240 by 100 in a
  car](https://developer.apple.com/design/human-interface-guidelines/live-activities).
- **Small halves.** With the phone on its side, on a folding iPhone, and beside two other cards on the newest phones, iOS 27 leaves each half of the
  island [a circle of 28 points](https://developer.apple.com/documentation/swiftui/environmentvalues/isdynamicislandlimitedinwidth), where "41.5" and
  "Final" ended in dots. There the points are a whole number and the place is its ring (`Half`).
- **StandBy** stretches the card's ground over the whole screen, and the league's glow stopped dead where the card would have ended. It is left out there.
- **No place before there is one.** While everyone was level the card said "1st", to all of them. Both rules (`nightState.ts`, `poolNightState.ts`)
  leave the place out until somebody is ahead, as the widget and a pool's home do, and the island says "Tonight" until a game has begun, where it said
  "Live".
- **A dark league colour** is lifted until it reads, on the card and on the widget, as it is on the site (`bright` in `src/lib/shades.ts`).

**To see it** without a watch, a car or a game night: `scripts/ios-card.sh` on a Mac draws the card at every size it is shown, a made-up league in it.
**Held** by `lock-night.test.mjs`, `lock-pool.test.mjs` and `glance.test.mjs`.

### 9.172 The app's icon offers what the member has (30 December 2026)

Press and hold the app's icon and it offered My lineup, Live scores, Chat and My pools, to everybody. Those four were written into the app, so
somebody who is only in a pool about an awards night was offered a lineup and a hockey scoreboard, and so was a phone nobody had signed in on.

- **The site works them out** (`src/lib/iconActions.ts`) from the member's own leagues and pools, and hands them to the phone with the list it already
  hands over for Siri (`src/lib/poolShelf.ts`): with a team in a fantasy league the four there were; watching one, Live scores and Standings; in pools
  only, My picks and The table; in nothing yet, Start a pool and Fan zones. Signing out leaves the icon with none.
- **The phone keeps them** until they change: `LiveNightPlugin.actions` on an iPhone and an iPad, `GlancePlugin.actions` on Android. Nothing is written
  into the app any more, since a phone puts what is written in ahead of the member's own.
- A place picked there opens as it did: an address on the app's host, read by `linkToRoute`.

**Held** by `icon-actions.test.mjs` (who is offered what, each a page there is, with a picture on Android) and the two journeys through the phone's
bridge in `e2e/app-lock.spec.ts`.

### 9.173 An iPad's menu bar, its keyboard and its window (30 December 2026)

Since iPadOS 26 every app on an iPad has a menu bar, as on a Mac (a swipe down from the top edge, or the pointer moved there), and can stand in a
window of any size. Ours had only what Apple puts in everybody's: Copy, Paste, Close Window.

- **The menu bar.** View has the dock's places, on Command 1 to 5, where
  [Apple asks an app to keep its tabs](https://developer.apple.com/design/human-interface-guidelines/the-menu-bar.md), and Update Now on Command R,
  which reads everything again as the chip does: there is no browser around the app to load the page again. Go has Back, Forward and Find Anything
  (Command K), then every other page the member has, under the headings of More. My Profile stands under Settings. The site hands the pages over and
  again when another league or pool is opened (`usePlaces` in `src/lib/poolShelf.ts`, from the list Find anything searches), each with a picture of
  Apple's own (`src/lib/symbols.ts`; iPadOS 27.2 draws none of an app's own in the bar), and `PageMenus` in `App.swift` draws them. With nobody signed in the menus are there and dimmed.
- **One name, once.** UIKit knows a menu item by its words, and when the same words are already somewhere in the bar it drops the whole menu that
  brings them again, saying so only in the system's log. My Profile, under Settings and again under You, took Go away for everybody signed in (found
  in the simulator, 30 December 2026), so Go leaves out what the bar already has.
- **The window.** An iPad puts a window's three buttons in its top left corner, over the site's crest. The app asks for the `minimal`
  style (`SceneDelegate.swift`): they stand in a strip of their own above the page, at every size of window, and the page keeps clear of it as it does
  of the clock. The website's Home Screen copy in a window has them over the crest, which nothing in a page can move.

**Held** by `icon-actions.test.mjs` (every page in the dock and in More has its picture), `native-plugins.test.mjs` (every method the site asks a
plugin for is there, on an iPhone or on Android; one that isn't is refused without a word, §9.92) and the journey through the phone's bridge in
`e2e/app-lock.spec.ts`.

### 9.174 The app has its own words, and no photos or news pictures (30 December 2026)

Patrick, asked whether the player photos, the news pictures and the betting words should come out of the iPhone app before Apple sees it: "Take them
out." It is the store app alone, on an iPhone, an iPad and Android; the site is as it was.

- **Words.** "Side Bets", "the Book", "Bet this game", odds, stakes, tickets, pots and moneylines read like a betting app to somebody new to it, though
  the coins never leave the game. In the app they are Challenges, the Board, "Call this game", prices, coins, calls and totals (prizes at first: §9.187). One list holds them,
  `supabase/functions/_shared/plainWords.ts`: whole sentences first, where a word for a word would read badly, then the words. A page puts what it says through `said`
  (`src/lib/plainWords.ts`), what the league's voice or the database wrote through `saidLine`, and the push function does the same for a phone's
  alerts. What a member wrote is never touched: a name in a sentence, a message, a challenge's own title, anything in quotation marks. The American way of writing a price
  (-125) and the dice are left out too.
- **Pictures.** `photosShown` is the third of its kind beside `leagueMediaShown` and `clubLogosShown`. Photos and news pictures are taken out where they arrive (`withoutPhotos`:
  every answer from nhl-hub, fresh or kept, the player function, Yahoo and the news table), so the app doesn't even ask for one, and `Mug` draws a
  player's initials on his club's colour with our emblem (the club's own logo since later that day, §9.177). A member's own picture in the chat stays.
- **The age answer stays.** Coins on an outcome at moving prices are what Apple means by simulated gambling, whatever they are called.

**Held** by `supabase/tests/plain-words.test.mjs`, which reads every page and fails on a betting word that isn't put through the list, or that the list
leaves in, and by two walks in `e2e/app-fantasy-league.spec.ts`: 27 pages of a league in the app without one such word or one such picture asked for, and the same pages on the
site with all of them.

### 9.175 The game night card starts by itself (30 December 2026)

The card (§9.74) only came up when the app was open while a game was on. A GM who set the lineup at five and put the phone away never saw it. Now the
first of their own players to take the ice brings it up on a phone whose app is closed, and it goes on moving; a pool's comes up with its first game.

- **Where it may start.** An iPhone on iOS 18 or later has a token for that alone (`pushToStartToken`). The app hands it to `live_start_register` each
  time a league is opened, with the card's fixed words and the phone's time zone (`useLockStart` in `src/lib/liveNight.ts`), and `live_starts`
  (migration 417) keeps one seat of each kind for each phone: the fantasy league and the pool last opened there. The database puts the league's own
  address in front of the page, so a tap opens the right league whichever one the app was left on.
- **When.** `lockNights` (`_shared/liveActivity.ts`) runs after every scores run as before, and `startsNow` (`liveActivityRules.ts`) is the rule: one of
  the member's own is on, the night isn't over, this phone hasn't had tonight's card, it is eight in the morning or later where the phone is, and the
  app was opened there in the last thirty days. The phone's row is claimed before the push goes out, so two runs side by side start one card, and is
  handed back if Apple didn't take it. Nothing is read for a league until a game of its own is on.
- **How it goes on moving.** A card started from outside has no token we would ever hear of: the app is closed, and after it has been swiped away iOS
  won't wake it. So the card is told to listen to a [broadcast channel](https://developer.apple.com/documentation/usernotifications/sending-channel-management-requests-to-apns),
  one for each seat, made the first time it is needed and kept from night to night as a `live_activities` row with `via` 'channel'. New numbers go out
  once on the channel for every phone the member has. Apple allows 10,000 channels; a seat that changes hands leaves its channel behind and gets a
  new one, so a sweep of the unused ones belongs on the list once there are thousands of seats.
- **One card a night.** The app takes over a card it finds up instead of starting its own (`sameNight` in `LiveNightPlugin.swift`), tells the database
  when it put one up itself (`p_had`), and ends the second of two that cross at puck drop. A fantasy night and a pool's day can be up together, so
  every call from the site names the league it is about.
- **Letting go.** The switch on Profile and signing out end the cards and call `live_start_forget`, which needs no sign-in, only the phone's own token.
  A seat that changes hands and an account that is deleted drop both tables' rows. The switch is this phone's: the member's others keep theirs.
- **What it waited on.** Migration 417 is on the live database since 30 December 2026 (Patrick's yes; the functions it replaced were the repo's, and
  the one card on file was left as it was). Build 1.0.1 (14), on TestFlight since 30 December 2026, is the first that carries it. Broadcast
  Capability is ticked for the app's id in the Apple Developer account since 14:25 UTC the same day (Identifiers, the app's id, Push Notifications;
  with it off Apple answers FeatureNotEnabled, nothing starts, and Launch switches on the Platform page says so). Two things to know about that
  switch. Saving any change to an id's capabilities invalidates its provisioning profiles, Apple's one warning on the way in: the build script's
  cloud signing makes them again at the next build (§9.128), and a build already at Apple is untouched. And it is never unticked to try something:
  [Apple deletes every channel for the app when it goes off](https://developer.apple.com/documentation/usernotifications/setting-up-broadcast-push-notifications),
  for good, and every card that listens to one goes quiet.
- **Its limit.** An activity lasts eight hours at most, Apple's own, so on a day of games from one in the afternoon to midnight the card ends in
  the evening and the app puts a new one up when it is opened.

**Held** by `lock-start.test.mjs` (the server's part whole, against a stand-in for the database and for Apple), `flow.sql`, and the journey through
the phone's bridge in `e2e/app-lock.spec.ts`. In the simulator the app was seen to take over a
card it finds up (closed and opened again too), to keep a fantasy night and a pool's day apart, and to let go of every card at once. A simulator
takes no such push, so the first real try was the night of 30 December 2026, build 14 on Patrick's iPhone, the app closed since the afternoon:
at the first puck drop of his starters (Buffalo at Florida, 7:08 pm Eastern) the server claimed the night (`live_starts.day`), made the seat's
channel and sent the start; Apple took it and a broadcast a minute for five and a half hours, and the card's row ended itself at the night's
last final (2nd of 8, 11.8 points), with no error line in the functions' logs. What the server cannot see is the Lock Screen itself: whether the
card showed there is the member's to say. Signing out in the app lets the phone go (`live_start_forget`), and signing in signs it up again.

### 9.176 Garry, round three: a trade desk, a second read, and knowing when he isn't being spoken to (30 December 2026)

Patrick, 30 December: "Another round of Garry is needed to make Garry more intelligent, funnier, capable and
interesting." First, the model is answering again: the meter shows paid calls every day from 25 to 29 December, so the
stock lines of 24 and 28 December were the refused account (§9.160), not his writing. Then a read of everything he
posted from 13 to 29 December (14 wraps, 7 nudges, 4 moments, 3 Monday columns, 6 replies) against the numbers. The
numbers were right. Five other things were wrong.

- **He had no foresight in a keeper league.** On 28 December Panagiotis asked what to do with Todd's offer (Raymond,
  Clarke, Zibanejad and two 2027-28 picks for Eichel, Makar and two later picks). Garry said reject it because Makar and
  Eichel carry his points, three answers running, and had nothing when Todd said "it's about the picks for next season".
  Nothing he was given went past this season's points. Now `garry/trade.ts` builds a trade desk for every open offer the
  asker (or a GM they name) is in, whenever the talk is about a trade: each player's age next season, his points so far,
  about how many more this season and about how many next (his game rate over 78 games, bent by age); each pick's
  round, owner and roughly where it falls after every team's keepers; for each side, the rest of this season in its best
  lineup (after dropping whoever a full roster has to), and its six keepers if they were picked today, before and
  after, at most two goalies, never its top scorer. That last one is the insight he lacked: Eichel is Panagiotis's top
  scorer, so Panagiotis couldn't keep him next season anyway. A trade answer is the call, both seasons, and who the deal
  really suits, in three or four sentences, and it may name the other side of the trade.
- **He answered messages that weren't for him.** "Sucks ass. Also learn how to spell Garry", Patrick to Panagiotis, got
  "Can't tell from here what needs fixing on the site": the word "how to" made it a help question. Help now wants "how
  to" with a site verb, advice knows "what should I do", "how should I reply" and "the offer", and in the league chat a
  message that doesn't @ him, start with his name or reply to him may get no answer at all (the model's `pass`).
- **The wraps told the same joke every morning.** The leader "sleeping on the throne" or "napping at the top" after "N
  straight nights on top" in eight of fourteen; someone "stormed" up the table in three. The prompt itself suggested
  "the leader asleep and pulling away anyway". Now a three-word phrase used in two of his last six wraps is worn out
  (`stalePhrases` in talk.ts; names and numbers don't count): he is told which, and a draft that uses one, or repeats a
  line from one of those wraps, is written again. The prompt asks for different shapes (one told straight with its
  number, one as a question or a dare, one short and dry), for angles a sharp friend would find, and for every sentence
  to make plain sense read cold.
- **True sentences that made no sense.** "Jason benches his way to the Dangler of the Day", "drops -2.6 on an
  empty-lineup night that still beats his real one", "drops the Dangler on Cutter and Lehkonen", "Still first,
  though." standing alone, "The Peter likes the effort". No number check can catch these. So the wrap, the Monday column
  and the moments now get a second read before they go up (`garry/editor.ts`): an editor call with no voice of its own
  reads the draft against its facts and flags up to four sentences as muddled, untrue, worn or flat; the writer gets one
  go at those, and what still fails is cut. The wrap thinks harder too (reasoning effort medium; a wrap costs about a
  cent), and so does every chat answer (low, where banter had none).
- **The nudge's jab made things up.** "Sticking with the unproven rookie over the proven starter" put Askarov, the
  starter, on the wrong side; "Leaving the rookie on the bench again" was about Erik Karlsson. The jab now knows only the
  reason the optimizer gives, and one that calls anyone a rookie, a star, the future or the best is left out. "out
  (Out)" reads "out tonight", and six moves to make room are one line pointing to Best lineup on My Team.

Tests: `garry-trade.test.mjs` (the 29 December offer from the live numbers), `garry-editor.test.mjs`, and new cases in
`garry-talk.test.mjs` (the 28 December messages, the invented jabs, the worn phrases from the real wraps). No migration.

The first night on it (29 December) went wrong in two places, both fixed the next day:
- **The wrap cut the night's biggest story.** Craig went from fifth to third, the draft said so ("Craig jumps from fifth
  to third with 23.8, putting Todd and Patrick now looking up at him"), and the new check for a line from his last wraps
  cut it, because the 23 December wrap had Craig, third, Patrick and Todd in one sentence too. Craig asked why. That check
  is now its own (`wrapRepeatCheck`): four words running, names and numbers aside, two of them his own and not the
  table's words (places, behind, passed...), which `stalePhrases` sets aside too. And a climb is always told
  (`climbsTold`): a draft that leaves one out is written again, and one still missing at the end goes on in plain words.
- **His answer to Craig brought back a mistake.** "That 24-off-IR bench logjam from last month hasn't budged" was his own
  wrong answer of 10 December, fed back in as "your earlier back-and-forth"; that is now the last week only. The same
  answer said 35.2 behind Terry (34.95): a figure with a decimal is now held whole, one of the facts' own to a tenth or the
  gap between two of them, where before 35 and 2 passed as two numbers found somewhere in the facts.

The second night (30 December) had every climb told and the table's numbers right, and three things still wrong:
- **The editor's "untrue" went out anyway.** It flagged "the real Dangler of the Day belongs to the guy still holding
  second" (it was Jason's) and a line tying Kucherov's suspension to Terry's bench, the rewrite failed, and cutting the two
  left less than salvage's usual share, so the draft went out whole. Now a sentence the editor calls untrue is cut at any
  share, and if it can't be, the plain wrap goes out instead.
- **A deal just done read backwards.** Patrick asked about Terry and Darin's trade an hour after it went through and was
  told Terry gave up Draisaitl, whom he got. The trade desk only held open offers; it now holds the last three days' deals
  too, read from the rosters as they were before (`tradeDesk` undoes a done deal for "before"), with coins and pickups on
  the side that gets them.
- **The instant take on that trade had Terry "hoarding 2027 picks"** when he gave a first and got a third: each side's
  picks in and out are now a fact of their own.

### 9.177 The clubs' own logos are in the app (30 December 2026)

Patrick, after two days with the emblems we drew (§9.144): "I am not a fan of the new logos. Ideally I want to add the actual logos for the app
version". Asked when, with what it risks laid out, he chose "Now, in the next build" over waiting for Apple's first approval. It reverses his decision
of 26 December (§9.137).

- **What changed.** `clubLogosShown()` (`src/lib/features.ts`) says yes everywhere, so `Crest`, `ClubMark`, `ClubPlate`, `NhlLogo`, the corner of a
  player's `Mug` and the scoreboard's tiles draw each club's logo in the app as on the site: ESPN's for every league but the NHL, the NHL's own
  for its clubs. A picture shared from a fan zone has it too, asked through the Worker's `/api/img`, the one way a canvas may use it. The
  leagues' own shields come with them where the site has them: on the fan zones' index and on a league's board.
- **The emblems stay.** The crest we drew for a club stands in when its logo doesn't come: no signal, a host that is down, a club the feed has no
  picture for. The app still has the drawings in hand before its first page (`src/lib/native.ts`), so that needs no way through either.
  docs/BRAND.md §6 keeps the rules for drawing one, and a new club or league still gets its own.
- **What he was told before he chose.** We hold no licence for any club's logo. Apple's rule 5.2.1 asks for permission to use another's
  trademark, 5.2.2 says it must be shown when asked, and developers on Apple's own forum expect league logos to be refused without one. A refusal
  costs the days of a new build and a new review, with the NFL playoffs opening on 10 January. A league can also complain to Apple after
  release. The Content Rights answer in App Store Connect covers the logos now, and only Patrick can give it.
- **The way back** is one line, `clubLogosShown = () => !isNativeApp()`, and a new build. It is never a switch thrown after a review: what the
  reviewer is shown is what the store has (rule 2.3.1).
- **What stays out of the app.** Player photos and news pictures (§9.174), the NHL's clips, recaps and team radio (`leagueMediaShown`), and the
  two promo films: they were filmed on the site with the Book and Side Bets in the picture, so `PromoVideo` now asks `isNativeApp()` itself. The
  App Store's pictures and listing still show no real league, event, club or player.
- **The notes for the reviewer** (docs/SUBMIT.md) said the clubs were emblems we drew and that the app showed no team logos. For build 14 they say
  what is true of it: clubs are shown by name and logo to say which team a score or a pick is about, and Super Pools is not affiliated with or
  endorsed by any league or club. They claim no permission.

**Found on the way, on the website.** Looking at the app's screens with logos in them showed a finished game's card in NHL centre's scores with the
losing club's crest as wide as the card. It had been so on the live site since 28 December (§9.151): the crest was dimmed by handing `NhlLogo` a class,
and a class there is taken as the picture's size, which the NHL's drawings don't say for themselves. Seven finished games had one 488 points wide
that night. The app never showed it, having no logos then. The crest is dimmed from outside now (`faded`, as everywhere else), and `NhlLogo` writes
its size on the picture whatever it is handed.

**The NHL's logos at their size.** With the logos in the app, a look in the simulator showed the NHL's clubs at a little over half the size of the
NFL's in the same squares, as they have always been on the site. The NHL draws every mark in the middle of a sheet of 960 by 640 with room all round
it, where ESPN cuts its pictures close: the Oilers' mark is 564 of the sheet's 960 points. The sheet is a drawing, and a drawing's address can name the
part of it to show (`#svgView(viewBox(...))`), so `cutClose` (`src/lib/logoFit.ts`) gives a club's address the part its mark stands in, with a
twentieth of its longer side clear all round, and the mark fills its box as another league's does: from a fifth larger (the Kings, as wide as the
sheet lets a mark be) to three quarters larger (the Rangers' shield). It is the same file, asked for once, and the league's own shield goes the same
way. Where each mark stands was measured from the NHL's own files for a white ground and a dark one; a club that isn't in the table keeps its whole
sheet, which is never wrong, only small. What a browser does with it, each found by trying:

- **An iPhone keeps the sheet's shape.** Chrome takes the picture's shape from the part named. An iPhone goes on believing the picture is as wide as
  its sheet, so told to keep that shape (`object-contain`) it draws the mark as small as before. A picture cut close is given `object-fit: fill`
  (`cutFit`) and a box with both its sides said; a drawing keeps its own shape either way. Tried in the simulator's Safari on iOS 27.2: nothing is
  cut, and one file drawn whole and cut close on the same page comes out right both times.
- **No row is taller.** With no class, `NhlLogo`'s picture has always stood two thirds as tall as its `size`: the page's stylesheet lets a
  picture's height follow its width, and the sheet is that shape. Every row and card was laid out round that. Cut close, the picture is drawn `size`
  each way about the same middle and keeps the room it always took (a sixth of `size` given back above and below), so nothing moves.
- **A watermark keeps its sheet.** The faint mark behind a card (`size` 120 and up) was placed by eye with that room round it.

A club that changes its logo may draw outside the part the table names and be cut at the edge. `scripts/nhl-marks.mjs` measures the NHL's files
against the table (it draws each one and finds how far its ink reaches) and names the line to change, and the `NHL logos` workflow runs it daily,
on any change to the table, and by hand. It needs a way through to assets.nhle.com, which a cloud session doesn't have. The website is put right by a
merge; the app carries its own copy of the table, so there a changed logo waits for the next build, cut by no more than it grew.

**A picture drawn for sharing.** Two places draw a club's logo themselves and are handed the drawing, not an address: the canvas a fan's shared
picture is made on (`src/lib/fanCards.ts`) and the Worker's cards, the pictures a fan zone's link unfolds with (`worker/fans.ts`). Neither has a
shape to go by when a drawing says no size, and both stretched it to the square they gave it: every NHL club's logo has stood half again as tall as
it is in both, since the pictures were first made (a round mark came out 60 points wide and 92 tall on its white tile). `cutSheet` tells the drawing
itself the part its mark stands in, the same part the address names, and a size of that shape. Then whoever draws it keeps the shape: the canvas
draws every logo and crest through `contain` (its own shape, in the middle of its square), and the Worker's two pictures say `objectFit: 'contain'`,
without which satori pulls a picture to the width and height it is given.

- **The shared picture reads the drawing as words.** It asks the Worker's door (`/api/img`) for an NHL logo as before, now with `fetch`, hands the
  words to `cutSheet` and makes the picture from what comes back (a `data:` address, the way our own crests are drawn). A door that answers nothing
  still leaves the crest we drew, and six seconds is still all a logo gets.
- **A drawing we haven't measured** is told its sheet's size, so it comes out small and true. One on another sheet keeps its own view: the table's
  numbers mean nothing there.
- **The faint mark stops at the footer's rule.** The large faint logo behind a shared picture ran under its footer. The NHL's marks carry their ®
  at the bottom right, and drawn at its shape the Oilers' came out just after SUPER POOLS, as if it were ours (seen in the simulator). The faint mark
  is cut at the rule now, for every league, and the product's line stands on plain ground.
- **When it shows.** The Worker keeps a picture it drew for an hour, and a chat app keeps what it fetched until the page's numbers change the
  picture's tag. The fan zones' front page has a tag that never changed, so it was moved on by hand (`fan-zones-3`).

**Also found in that look.** The Chiefs' zone, which nobody had opened for two days, said its next game was Sunday's, already played: a zone opens on
the copy last kept and the fresh one lands behind it (§9.30). A game that began over five hours ago isn't next (`stillAhead`, `src/lib/fanZone.ts`):
another league's zone leaves the line out until the fresh copy lands, and the NHL's takes the first game still ahead. `fan-zone.test.mjs` holds it.

**Held** by `e2e/app-store-review.spec.ts`: the Sports centre and thirteen NHL screens ask for the clubs' logos in the app and on the site, and no crest
in a row or a tile is larger than it (the stand-in says no size, as the NHL's don't); every NHL logo there is asked for close, fills, and stands in a
square; a club whose logo doesn't come has our crest in the app; a shared picture asks the Worker for the club's crest and is drawn without it too;
and no page draws a logo without asking the switch. `e2e/app-fantasy-league.spec.ts` and `e2e/app-pool-pages.spec.ts` have the tiles of a game night
and of a pool's game day. `supabase/tests/logo-fit.test.mjs` holds the table: every club of today has its part, on the sheet and about its middle,
nothing but a club's logo of today is touched, and both places that draw a logo ask. It also draws a cut drawing the way the Worker does (satori, then
resvg) and measures the ink: round and as large as its square allows, where the sheet as it came is half again as tall; and a journey in
`e2e/app-store-review.spec.ts` reads a shared picture back and measures the mark on its tile (on the code before, 60 by 92), and reads the
picture's colour just over the footer's rule and just under it.

### 9.178 An answer without its numbers is a read that failed (30 December 2026)

Found reading the app's own log in the simulator, on the made-up league of the App Store's pictures (`scripts/app-demo.mjs`): NHL centre's standings
was the whole-screen error card, "undefined is not an object (evaluating 'e.map')". That world's feed answers `{}` for what it wasn't given, and the
page read `standings.rows.map(...)` as it came. Tried on every page that reads the sports feed, with the feed answering `{}`: NHL centre's standings,
schedule, leaders and a club's sheet came down, and so did every fan zone page, the NHL's and the other leagues'. With `null` nothing was caught at
all: the read threw inside its own answer and the page stood on its shimmer for good.

It can happen for real. The feed hands out copies it kept (`cached` in nhl-hub: `hub_cache`, fifteen minutes to twelve hours old, older still while one
is being rebuilt or the NHL is down) and so does the phone (`src/lib/hubKeep.ts`, its two dozen most recent, for as long as nobody opens them). A copy
made before a page learned to read something doesn't have it, and the page opens on the copy first.

- **One rule for each answer** (`src/lib/hubWhole.ts`): the lists and parts its page reads with no guard, the ones its type says are always there.
  The names are held to the type, so one that isn't in it won't build. What was added to an answer later is optional in its type and read with a guard
  (`table?`, `moves?`), so a copy from before it existed still draws, and it stays out of the rule.
- **Held at the two doors.** Fresh from the feed (`hub` in `src/lib/nhlhub.ts`) an answer that isn't whole is a read that failed: the edge's copy
  sends the question on to the function itself, and the function's throws. From the phone's own copies (`useKeptHub`) one that isn't whole is not
  shown. The page then does what it does for any read that failed (§9.156): keeps what it had, or says it couldn't be read and offers to ask again.
- **A task with no rule passes as it came.** The scores and the news are read with a guard everywhere (`games ?? []`, `items ?? []`), and the test
  below names them: a new answer read through `useKeptHub` gets a rule or joins that list.
- **Nothing that works today is turned away.** Asked of the live feed before this went anywhere: 23 answers across the eleven tasks (three NHL clubs,
  the NFL, the NBA and the Premier League, some of them copies being rebuilt) and all 185 copies in `hub_cache`, the oldest two weeks old. Every one
  is whole. And each rule is held to nhl-hub's own code, so it can never ask for a part the function doesn't build.

**A feed that stays down is asked less and less often.** What waits for a way through is asked again after ten seconds, then twenty, forty, up to five
minutes (`src/lib/waiting.ts`). A read through `useKeptHub` forgot between asks that it was waiting, and took the page's "couldn't load" away for the
length of each ask, so the card and its place in the queue were made anew every time: seven asks in the first minute, each one a call to the function,
from every phone on the page, for as long as it stood open. What was lost now stays lost, and said, until an answer lands, as `useRead` has it: three
asks in the first minute, five in the first five. A read nobody is waiting on (a tab that isn't open) waits for nothing.

**Try again answers the tap.** With the words standing through the ask, a tap on Try again showed nothing until the answer came. The button says
"Trying again…" for a moment and can't be tapped twice (`LoadError`, on every page that has one).

**The made-up world sends nothing out.** The page that came down in the simulator was reported to the live project as if a member had met it, twice:
the reports' sender keeps the browser's own `fetch`, so the world answering the app's `fetch` never saw it go. What the app sends about itself (error
reports, the counts) stands down for a browser that says a script is driving it, so `scripts/store/demo.mjs` says so before the app's code runs.
The two reports were closed in Sentry with a note of where they came from.

**Held** by `supabase/tests/hub-whole.test.mjs` (each rule takes the least answer and nothing less; each name is one nhl-hub's builder writes into its
answer; both doors ask; every answer read through `useKeptHub` has a rule or is guarded), `supabase/tests/made-up-world.test.mjs`, and
`e2e/app-feed-answers.spec.ts`: each of the pages says it couldn't be read where it came down, is whole on the next try, and opens on what the phone
kept when the feed loses its numbers again; a copy kept without its table isn't shown; and a feed that stays down is asked three times in the first
minute, where the code before asked seven.

### 9.179 The database's own trouble is not its answer (30 December 2026)

Found going one step wider than §9.178: 85 pages of the app opened cold (a fantasy league in season, a pool) under nine ways the server can answer
badly, and 70 addresses that name a club, a league, a team, a player or a question that doesn't exist. No page comes down on anything the live
server can send. But the first read of the app believed one kind of answer it should not have.

The database stops whatever takes it more than eight seconds for a member, three for somebody not signed in, and whatever has waited eight for a
lock (`57014` and `55P03`, both sent as HTTP 500). While it restarts, or has no connection to spare, the door in front of it turns every request
away (`PGRST000` to `PGRST003`, classes `08` and `53`: 503 and 504). Each comes back as an error written in JSON,
and the line (`src/lib/line.ts`, §9.156) handed any JSON on as the server's say: only a browser's own words, ours, and a gateway's HTML page counted
as "didn't get through". Measured with one table failing at a time, on a phone with nothing kept:

- **`teams`** answered that way: "You're signed in, but you're not in a pool yet", with Delete my account under it. Asked once, never again.
- **`league`** not coming, by a cut line too: the app opened as "SAK SUPERLEAGUE", with The Johnson and The SAK Cup, on somebody else's league. The
  store's default brand is the founding league's, and the door only stood when it didn't know who was signed in.
- **A sport's own row** (`sports`, read for every league that isn't hockey: the soccer and baseball pools on live): its error was never looked at,
  so the league was drawn in hockey's words, and the phone's kept copy was written that way.
- **Any other table** (`rosters`, `standings`): the page opened on empties with a "Not live" chip, and nothing asked again. A cut line was asked
  again; a server's error was not.
- **A save** the database stopped came back as "canceling statement due to statement timeout".

None of it has happened on live in the last day (the Postgres log has no statement stopped in 24 hours). It is what a crowded night would look like.

- **The rule** (`PASSING` in `line.ts`): on the database's own addresses (`/rest/v1/`: tables, views and every `rpc`), an answer over 500, or a 500
  whose code is of a kind that passes (stopped or restarting, class `57`; no room or no connection, `53` and `08`; two requests in each other's way,
  `40` and `55P03`), is written by the line as `BUSY`. So `cutOff` is true, and what already waits for a way through asks again by itself, less
  and less often (`src/lib/waiting.ts`): a page's own `useRead`, the chat's outbox, the draft queue. The status is kept, so the client's own
  three more tries of a 503 read still go.
- **The store asks again for the table that didn't come, and for nothing else** (`owed` in `src/lib/store.tsx`). After a cut line everything is
  read again, since nothing on screen is known to be current. A busy server is another matter: the line was open and the live changes kept coming,
  and a database out of breath is not helped by every phone asking for all of it at once. Each table it couldn't answer for waits by itself and
  is asked at ten seconds, thirty, seventy, up to every five minutes. With nothing left behind, the chip is no longer told the last update
  failed, and the league is kept on the phone as after a whole read.
- **A fault keeps its own words.** Anything else the database answers with 500 (`XX000`, `42P17`, `P0002`, a 500 with no code) is a fault in what
  it was asked to do, and would fail the same way every time: it is not asked again. A rule's own refusal (`P0001`, a 400) was never touched, and
  neither are the functions, the sign-in or the photos.
- **Nothing was done with what the database stopped**: a statement that is cancelled is rolled back. So "Super Pools is busy just now. Try again in
  a minute." is true of a save, and the same tap is there to make again.
- **A save whose answer the gateway lost is another matter** (`MAYBE` in `line.ts`: 502, 504, and Cloudflare's 520 and 524, with no code of the
  database's in it). The request may have reached the database and been done, so it is "No answer from Super Pools", which says to look before
  trying again, as a save that waited twenty seconds for nothing already was. A read answered that way is busy like the rest, and so is a save the
  gateway never passed on (503, 521).
- **The door** (`loadFailed` in the store, drawn in `src/main.tsx`) stands whenever a first read, with no copy kept on the phone, never learned who
  this is (`teams`) or which league is open (`league`), whatever the reason, a fault included; and it is drawn when either is missing, where it
  was drawn only for the first. It tries again by itself for all of them, the whole first read each time. With both known the league opens and
  what is missing is asked for behind it: before, a cut line on any other table left the door standing unseen, and the launch picture came back
  over the open league to read everything again. `loadFailed` now says which it was, and the door has the words for each:
  `'line'` is "Can't reach Super Pools", check your connection; `'busy'` is "Super Pools is busy just now", with nothing about a connection, so
  nobody is sent to fix a Wi-Fi that is fine. `busy(e)` in `line.ts` tells the two apart wherever the words differ (the draft queue's toast).
- **The league's row, its brand and its sport are set together** (the store's `league` read), once all three have come: a sport's row that
  couldn't be read fails the read, where it fell back to hockey. A sport with no row is still hockey's.
- **What couldn't be read says which it was** (an eighth commit, the same day). The line keeps which of the two the last request that didn't get
  through met (`lastMet` in `line.ts`: the server's own trouble, or no way to it; a gateway that lost the answer to something sent counts as the
  server's, since the connection is fine), and a page hears it change through `useBusyLine` (`src/lib/back.ts`). `LoadError` says "Couldn't load
  the week just now. Super Pools is busy, and this tries again by itself in a moment." where it said "Check your connection and try again", which
  it still says when the line is cut; the pull to update and the commissioner's history card follow it. An invite somebody has just tapped
  (`src/pages/Join.tsx`) said "Couldn't reach Super Pools to read this invite. Check your connection" for any read that failed, and then waited
  for a tap: it says busy when that is what it was, and asks again by itself either way, with what it says left on the screen until there is an
  answer. Someone who tapped a link in the group chat on a crowded night has nothing else to go on.
- **Not changed.** While one of the store's other tables waits to be asked again the page shows it empty, not "not known": the next step, if a
  night ever needs it. The chip's "The last update didn't get through" is true of both.

**Held** by `supabase/tests/line.test.mjs` (ten kinds of passing trouble, on a read and on a save, are `BUSY` with their status and no way through;
a gateway's own answer, in JSON or as a page, is busy for a read and "no answer" for a save when it may have been done; four kinds of fault, a 500
with no code and a rule's refusal keep their own words; a function's answer is left alone) and
`e2e/app-busy-database.spec.ts`: a new phone on a night the database stops what takes too long, and on one it is restarting, meets the busy door,
never "you're not in a pool" nor Delete my account, is asked again after ten seconds and let in by itself once the database answers; a league whose
row didn't come, stopped or cut, meets the door and never the founding league's name; a football league whose sport's row didn't come meets the door
and then names its own centre in the dock, never hockey's; a table stopped on the way in is asked for again once, with nobody touching anything,
and no other table with it; one that stays stopped is asked for twice in the first minute and the rest not at all; and a lineup move the database
stopped says so in our words and goes through on the second tap. All eight fail on the code before. Two more for what a page says: a part of a page
the database stopped says Super Pools is busy and never "check your connection", says the other once the line itself is cut, and is there by itself;
and an invite opened on a busy night says so, never a bad link, is asked again with its words still on the screen, and opens by itself. Both fail
on the seventh commit. `line.test.mjs` holds which of the two was met last, and that whoever listens hears a change and nothing else.

### 9.180 A build and its notes go on the App Store page from the Mac (30 December 2026)

Build 14 went to TestFlight in the small hours and then waited. Putting a build on the version page, and the notes for the reviewer in their box, was
done through Chrome signed in as Patrick, and Apple signs that browser out every few days. The pictures have gone on the page with the App Store
Connect key since §9.145; the build and its notes now go the same way.

- **`scripts/store-build.mjs`.** `node scripts/store-build.mjs 14` reads the version whose page can still be changed, the build it carries, the builds
  Apple holds for that version and the notes in the box, and changes nothing. With `--send` it puts that build on the page, reads it back, and only
  then puts the notes there and reads them back. Only when Patrick asks, as with a build and with pictures.
- **The notes are one file.** `docs/app-review-notes.txt`, each paragraph on one line so it goes in as it is. Two copies had grown apart:
  `docs/SUBMIT.md` had the notes for build 14, and `docs/APP-STORE.md` an older text without the paragraphs on the sample league's challenges and on
  how clubs and players are shown. Both docs now point at the file.
- **The notes go with their build.** They tell the reviewer what is in it ("clubs are shown by name and logo" is true of 14 and not of 13, §9.177),
  so the script never writes notes for a build the page doesn't carry. A build Apple is still reading, could not use or has let expire stops it
  before anything is written, and so does a page that didn't take the build.
- **The sign-in is never in its hands.** The reviewer's user name and password sit in the same box as the notes. The script asks Apple for the notes
  alone and writes the notes alone, so the sign-in is not read, printed or changed. A look tells the page's notes from the file's by their length
  and a mark of their contents, and prints them only with `--show`.
- **Not changed.** Nothing it does can submit a version for review, and a version that is with Apple is left alone (`openVersion`, shared with the
  pictures' script). The contact, the attachment and the sign-in stay Patrick's, typed on the page.

**Held** by `supabase/tests/store-build.test.mjs`, against a stand-in that keeps Apple's rules: a look writes nothing; the build goes first and the
notes second, and nothing else in the box is written; a second run sends nothing twice; the notes go alone when a later commit changed them; a
build that is still being read, is another version's, has expired or was refused never goes, and neither do its notes; a version that is with Apple
is left alone; a page that didn't take the build keeps its old notes; a box nobody has filled in stops it before the build is changed; and Apple's
own line ends don't make the same notes look new. It also holds the file under the box's 4,000 characters, each paragraph on one line, and fails
when either doc grows a copy of its own. Broken five ways by hand (the whole box asked for, a build still being read sent anyway, the build not read
back, the box written whole, no look for the box first), the test caught each.

**On the real page** the same morning, on Patrick's word for build 14. A look first, from the Mac: the page carried 13, Apple had finished reading
14, and the notes in the box were 2,898 characters whose mark is that of the text `docs/SUBMIT.md` had on 28 December, so nothing anybody had typed
on the page since would be lost. Then `--send`: build 14 in place of 13, the notes after it, each read back, and a second look that found both there.
The version is still being prepared; nothing was submitted.

**A second time, with the version taken back first** (31 December 2026). Patrick had sent 1.0.1 (14) for review on 30
December. Asked whether build 15 should take its place before Apple began (14 says Prize where the page says there are
none, §9.187, and names a game The sweepstake, §9.185), he chose the swap on the morning of the 31st. In order, in UTC:
the app was run once in the simulator from `main` (a made-up league, five pages, no error screen, nothing in the web
view's log, no crash); pull request 549 was merged at 15:58 and `scripts/ios-release.sh upload` from that commit was
done by 16:01; Apple had read 15 by 16:05; the version page, read once more at 16:08, still said Waiting for Review;
1.0.1 came out of review at 16:09, from the version page in Patrick's browser ("remove this version from review", then
Remove: the submission says Removed and the version Developer Rejected, Apple's name for one its developer took back);
and at 16:10 `node scripts/store-build.mjs 15 --send` found the page changeable again, put 15 in place of 14, read it
back, and left the notes alone, because the box already held the file's 3,606 characters. Changing the build moved the
version from Developer Rejected back to Prepare for Submission. Nothing was submitted from here: Add for Review and
Submit for Review are Patrick's, and the review starts over when he presses them.

Three things it showed. A version that is with Apple stops the script at its first question (`openVersion` finds no page
it may change). That is right for `--send`, but it also hides whether Apple has finished reading a new build, so that
was read with a few lines that ask for the same two lists and change nothing. Taking a version out of review has no
command here, on purpose: it is one link on Apple's page with Apple's own question after it, pressed only once the page
itself had said Waiting for Review a minute before. And the notes needed no change for 15: they say what the app does,
and none of the words that changed are in them.

### 9.181 What Apple's reviewer finds on signing in (30 December 2026)

The notes on the App Store page tell the reviewer that the demo account "sits in a sample pool and a sample fantasy hockey league with other
members", and they describe squares. With build 14 and its notes on the page (§9.180), the live site was read to see whether that is so. Reading
only; nothing was changed.

- **The account has no sign-in yet.** It was made on 21 December as a name-only account, shown as Alex Review, and it still is one: no email, no
  password, and one session, in Chrome on Patrick's Mac. A reviewer could not sign in as it today. Giving it an email and a password is the "Keep
  your pool" card on its pool's home (the join function's `claim`), and that is Patrick's: nobody else types a password.
- **The league is as the notes say.** Sample Hockey League has its four teams, their rosters and a chat that has been busy since the 21st: the
  night's jobs run for it and the voice posts there.
- **The pool held the reviewer alone.** Awards Night Crew had its nineteen questions and nobody else: no calls, every price where it started, one
  message, a table of one.
- **No squares anywhere.** Nobody has made a grid on the live site, and no pool was on this season's NFL games, which is where the "bracket
  opens" card shows (`comingFor`, `src/lib/comingEvents.ts`). The notes send the reviewer to look for both.

**The sample world**, written and tried, and put on the live site only on Patrick's yes:

- **Five made-up members in the pool**: they take their seats by the pool's own invite, make some fifty small calls on its questions over the nine days
  since it opened, and talk about them. The calls are small because the pack's questions move fast (`b` 60: thirty coins take a six-way question
  from 17% to 49%), and the seven questions the talk is about carry only the calls it mentions, so what is said in the chat is true of the
  board. One question is left untouched, for the reviewer to be the first to call.
- **A pool on the NFL's weeks**, opened by the reviewer's account the way the start page opens one: weekly picks for weeks 17 and 18 and a squares
  grid on a Week 18 game, 26 of its 100 squares taken. The game is far enough off that the grid is still open while the app is with Apple.
- **Through the site's own doors.** A seat is `_accept_invite`, a call `pool_buy`, a week of picks `pool_pickem_save`, squares
  `pool_squares_claim`, the pool `pool_start` and `pool_start_games`, each called as the person doing it. So the coins, prices, tables and alerts
  are what the product makes of them, never numbers written by hand. Written directly: the five accounts, their messages, and the times.
- **The five accounts** are shaped like the ones the join function makes for a name-only member, as `commish_add_spectator` has made accounts
  from the database since migration 16. Their addresses are read by nobody, their password was never seen by anybody, so nobody can sign in as
  them; they are marked `accounts.is_test`, so the platform's counts leave them out, and reminder emails never go to such an address.
- **The reviewer's own seat is not touched**: no calls, no picks, no squares, the same coins, and the account opens on the league it opened on.
- **All or nothing, and once.** It is one block. A run that fails keeps nothing (seen, when the copy had no football schedule), and it refuses a
  pool that has anyone else in it, so it cannot go in twice.

**Tried** on a local copy made to match the live site: the same pack and its nineteen questions, the NFL's weeks 17 and 18 as the live site holds
them, and the live database's own `_accept_invite` (migration 345's; 412 is not live). The other 39 functions the script goes through have the
same fingerprints there as here. It is kept with the project's files, not in this repo: it runs once, on live data, as the paste files of other
one-off changes do.

**On the live site** since 14:52 UTC on 30 December 2026, on Patrick's "Yes, fill it in". Awards Night Crew has six people, 49 calls for 600 coins
on eighteen of its nineteen questions over 21 to 29 December, twelve messages and eight reactions. Sunday Crew is the pool on the NFL's weeks: six
people, 128 picks for weeks 17 and 18, and "Week 18: DET at GB squares" with 26 squares taken. The reviewer's seat has no calls and no picks in
either, its coins as they were, and the account still opens on Sample Hockey League. The ten alerts it made are the host's own, five in each pool
(somebody joined); no seat in either pool has a phone or a browser signed up for alerts, so nothing rang. No other league was touched, the
database's log was clean, and `stats_gen` did not move: the first real start of a pool since §9.182.

- **How it went in.** The live site was read again first: the pool as it had stood, and nothing set up another way. The functions the script goes
  through were listed by running it on a fresh copy with `track_functions` on: 45 of ours. Those 45, and the 23 triggers on the 19 tables it
  writes, had the same fingerprints on the live site as on the copy. The connector takes a statement as text and no file, so the text went inside
  a block that runs it only if it is the text that was tried: comments out, each emoji written as JSON's own escapes so every letter is plain,
  and `execute` only when its md5 (a run of white space counted as one space) is the copy's. A text one letter off is refused and nothing runs,
  which was tried on a copy first.
- **How it comes out**, after approval and on Patrick's word: the two pools are archived (`leagues.status`) or removed by their host in the app,
  and the five accounts are the ones with `sample` true in their account data.
- **Two things it leaves.** The reviewer's own account is not marked `is_test`, so the platform's week counts Sunday Crew as a pool started. And
  the voice posts in both pools on days something happens, as it does in the sample league, at a few cents a post.
- **The notes say where things are**, since later the same day, on Patrick's "Yes, add the paragraph". They had said the account "sits in a
  sample pool and a sample fantasy hockey league" and described the squares and the bracket's card without naming the pool they are in, and a
  reviewer who signs in lands in one place of three. The new paragraph names the three, says what each holds and how to open My pools, and the
  first sentence now says two pools. Three things it does not say, each because it would not stay true. Which one opens first: a fresh sign-in
  opens the account's active league, and opening a pool anywhere moves that (`openPool` calls `set_active_league`), the step of giving the
  account its password included. "The Switch button": the top bar's button carries that word only where the bar is 430 points wide or more,
  and a screen 1,024 points wide or more has the sidebar and no top bar or More. And "the card that says when the bracket opens": from the
  night of 10 January the same place holds the host's card that it is open. The notes went on the page with `scripts/store-build.mjs 14 --send`
  and were read back from Apple; the build on the page did not change.
- **One thing it shows that isn't so.** Week 18's sixteen games stand at midnight Eastern on Sunday 10 January, ESPN's stand-in until the league
  sets the times in the first days of January, so Sunday Crew's grid gives that as its game's start. The feed says which times are stand-ins
  (`timeValid: false` on the event; a series already carries it as `tbd`) and `espnFixture` doesn't pass it on. Carrying it needs no migration:
  `TBD` is already a scheduled status for every sport that comes from ESPN (`sports.config.states`; a status a sport doesn't list counts as
  under way, so baseball must never be sent it), no SQL reads a game's status code, and a pool's pages could read it beside the game. Not
  built: that day Sunday Crew's two games were the only open games on fixtures in the whole product, and the times come right by themselves.

**What it wants afterwards.** The pool's questions close on 10 January and the NFL's weeks end that weekend, so the sample world goes stale then. Every
later version of the app is reviewed with the same account: it wants something fresh before each submission, the playoff bracket from the night
of the 10th first.

### 9.182 Starting a pool no longer scores the hockey season again (30 December 2026)

**How it was found.** To be sure the reviewer's sample pool (§9.181) goes through the same rules on the live site as on the copy it was tried
on, the trial ran once more with the database counting every function it called (`track_functions = 'all'`, then `pg_stat_user_functions`).
Forty-nine of them, and one was `_score`, the fantasy points of one stat line, called 3,138 times: for five made-up people joining a pool about an
awards night.

**What was wrong.** Since migration 83 a league's rules row points at the profile for its scoring weights, and a trigger
(`_league_rules_profile`) scored the whole season under that profile whenever a rules row was made, because "a profile nobody else uses may be
stale, so it is always brought up to date". A new league or pool copies the founding league's weights, and all fourteen on the live site score
with them. So every start, of a questions pool too:

- scored every stat line of the season again: 24,238 on 30 December, 0.47 seconds of arithmetic on the live database and more each week, inside
  the tap on Start;
- wrote none of them, since each came out as it was, but locked every kept line until the start was done, and those are the lines the night's
  scores run writes;
- moved `stats_gen`, the counter that says the box scores changed (migrations 244 and 248), so every phone open in a fantasy league read tonight's
  points and the standings again, and the season's kept numbers were built again within the minute.

Nobody noticed because fourteen leagues and pools were opened in three months. A playoff weekend with fifty starts would have.

**The rule now** (migration 418). Weights another league already scores with are current: every new or corrected stat line is scored under every
profile a rules row points at (`_player_game_points`), and so are the players' values (`recompute_player_values`). So the season is scored on the
spot only when no other league's row points at the profile: new weights, or weights whose last league moved off them, which is the stale case the
old comment meant. A commissioner who saves brand-new weights still waits while the season is scored, as before, and `rescore_all` is unchanged.

**Checked before it went in**, on the live site and changing nothing: `_league_rules_profile` and the twelve functions around it were the repo's
(the same fingerprints), and the points kept for the one profile in use matched a fresh count on all 24,238 lines, as did the values kept for all
1,338 players. The scoring that is now left out was changing nothing.

**Tested.** The flow test's scoring section, inside a transaction it rolls back: a line that lands while nobody scores with a set of weights is
not kept for them; a league that takes those weights up again has it scored on the spot; and a league that goes back to weights another league
scores with scores nothing, which the test sees by setting one kept line wrong first and finding it still wrong. That last check fails on the old
function. The pools section holds that a start leaves `stats_gen` where it was. On a copy with 51 game lines and 1,325 players a start went from
96 ms to 20.

**On the live site** at 14:15 UTC the same day, on Patrick's "Apply 418", as `profile_fill_once`. Read a minute before and again straight after:
the function went from the old fingerprint to the migration's, with the rights it had (its owner and the service role) and its trigger; the points
kept, the values kept and every league's profile had the same marks as before; not one of the 24,238 lines differed from a fresh count;
`stats_gen` had not moved; and the database's log had nothing in it.

### 9.183 The words the App Store searches by (30 December 2026)

The website brings about ten visits a day (`private.funnel_daily` since 19 December: 114 views of the landing's pages in twelve days, four opens
of the start page, and two starts that were the reviewer's own sample pools). So on release day most new people will meet Super Pools in the App
Store's own search. [Apple says what that search reads](https://developer.apple.com/app-store/search/): the name, the subtitle, the keywords and
the primary category first, then how people take to the app. It also says a word said twice is a word wasted, "Don't repeat any words included
in your app name, subtitle, or category", and that a plural counts as its singular.

- **What was on the page.** Name `Super Pools`, subtitle `Pools for your group chat`, keywords
  `fantasy,hockey,football,pickem,bracket,squares,survivor,office pool,predictions,playoff,league,draft`. The subtitle said "Pools" again and
  named nothing the app does, and the keywords said "pool" a third time. The promise is a line for a person, not for a search: it stays where a
  person reads it.
- **What is there now**, on Patrick's "Yes, subtitle and keywords", saved and read back on both pages: subtitle `Brackets, Squares & Pick'em`
  (27 of 30), keywords `football,pickem,survivor,hockey,fantasy,playoff,bowl,picks,office,confidence,ballot,basketball,draft` (100 of 100). The
  three games people look for by name moved up into the subtitle, which is also what is read under the name in a search result. Out of the
  keywords went the words the name and the subtitle now carry (bar `pickem`, which is how Pick'em is typed), `predictions` and `league`; in came
  `bowl`, `picks`, `confidence`, `ballot` and `basketball`, and `office` stands by itself since "pool" comes from the name.
- **Every word is something the app has, in the app's own words**: Your picks, confidence pick'em, a questions pool for an awards night, the
  NBA's games. `bowl` is there for the squares on the big game. Apple reads the three fields together, which is why it says not to repeat a
  word, so "super" from the name and `bowl` from the keywords can meet that search, and no league's trademark is written anywhere
  (docs/APP-STORE.md §1).
- **A word that was wrong for a few minutes.** The list first offered and typed had `props` where `picks` is. Since that morning the store app
  says no betting word (§9.174): a prop sheet is a question sheet there, and `plain` turns "props" into "player lines". A keyword the app
  itself won't say reads like a betting app to the reviewer the words were taken out for, so it came out the same hour and Patrick was told.
  The lesson is the test's: `supabase/tests/store-words.test.mjs` puts the name, the subtitle, every keyword and every text the docs give to
  paste through `plain`, and fails when one comes back changed.
- **What stayed.** The name. Rival apps carry a game in theirs ("Squares - Football Squares", "Pro Pick'em", "Splash Sports: Survivor & DFS"),
  and `Super Pools: Squares & Pick'em` fits in thirty letters; it was offered and not taken. The first App Store picture still says "Pools for
  your group chat", and so does the website. The category is Sports.
- **What it rests on.** Apple's two pages ([search](https://developer.apple.com/app-store/search/),
  [the product page](https://developer.apple.com/app-store/product-page/)) and the store's own results on the day. There were no figures for how
  often a word is searched, so the choice of words is judgment. Once the app is out, App Analytics in App Store Connect says how many people
  came by search: read it before the words change again.
- **The description says them too**, since later the same day, on Patrick's "Yes, add them". Search doesn't read the description, but the person
  who searched does: four of the new keywords were nowhere in it, and it called survivor "Last one standing". It now says survivor (where the
  last one standing wins), confidence points, an awards-night ballot and basketball in a line of the five sports, each where the app has it,
  and Siri and Face ID under "On your phone" (both in the build, both in the reviewer's notes). 2,499 of 4,000 characters. Two keywords stay
  out of it on purpose: `pickem`, which it writes with its mark, and `bowl`, which it calls the big game. The test holds it: one description in
  both docs, counted as the box keeps it, saying every keyword but those two.
- **How a text goes into that page.** The boxes on App Store Connect are React's: a value set from outside is thrown away on the next draw
  (the tool that fills a form reported the old text back and Save stayed grey). It goes in through the box's own setter with an `input` event,
  after which Save lights and Add for Review goes grey until it is saved. What Apple kept is read back after a fresh load and compared by
  fingerprint with the docs' copy, unwrapped the way the box keeps it: a paragraph is one line.
- **When they can change.** Apple locks the name, the subtitle, the keywords and the description when a version is sent for review; after that
  they next change with version 1.0.2. The promotional text changes any day with no review, and search doesn't read it.

### 9.184 Two sides that add up, and a squares grid for a wide screen (30 December 2026)

The last look before the submission was at the reviewer's two sample pools (§9.181) as the reviewer will meet them: by address in the browser
that holds that account's only session, nothing tapped, and then on a local copy of the same world in the app's shell at a phone's and an
iPad's sizes. Two things were wrong, neither of them in what was put there.

**A game at 81% and 20%.** Two of week 17's sixteen games in Sunday Crew's pick'em read 81% against 20% and 45% against 56%. A feed's lines are
kept as chances to three places that come to one (`fixtures.detail.odds`: 0.805 and 0.195, 0.445 and 0.555), every page wrote a side as
`Math.round(x * 100)`, and a half goes up on both sides. A small pool does the same to itself: one pick of eight against seven is 12.5 and
87.5, written 13% and 88%.

- **The rule** is `percent(share)` in `src/lib/format.ts`: the nearest whole number, and a share exactly halfway between two goes to the even
  one. Two sides of one thing are x and what is left of a hundred, so when one sits on a half the other does, on a whole number of the other
  kind, odd for even: one goes up and the other down. Every other share is rounded as it always was. The rule needs to know nothing about the
  other side, which is the point of it: a chip that writes one side ("DET 80%") and a card that writes both agree without having met.
- **Where it is used**: `chance` (`src/lib/market.ts`) and `pct` (`src/lib/pool.ts`), which most pages write a chance or a price with, and the
  places that worked a share out themselves: how the pool picked in pick'em, in the round centre and the sport centre and on Picks, a prop
  sheet's calls, a poll, the fans' calls and the pulse, the draft analysis, a pool's chance to win (two people in a pool are two sides), a
  shared call's "Called at", which must say what the question's own page says, and a club's goalies, who are most often two.
- **Left as they were**: a figure that stands alone with no other side written anywhere (a club's chance to make the playoffs, a goalie's
  quality starts, the Worker's cards). They differ from the rule only on an exact half and have no sum to break. A new one goes through
  `percent` all the same.
- **Three or more.** The questions page said under its cards that prices "add up to 100%". They do before they are rounded. On Awards Night
  Crew's nineteen open questions that day, each price rounded by itself, nine came to 100, six came under and four over (98 to 102), and an
  untouched question with eight answers reads 13% eight times. A method that forces a set to its sum (largest remainder, equal shares kept
  equal) was tried on the same prices: fifteen of nineteen would add up, four cannot, because answers nobody has called are equal and can only
  move together, and six cards would show a number that is not the nearest whole to its own price, which is the number that answer has on
  its own page and in a shared picture. So each of three or more stays the nearest whole number, an untouched eight now read 12% each, and
  the sentence lost its claim: "Prices are the pool's chances: they move with every call."
- **Held by** `supabase/tests/shares.test.mjs`: the two pairs from the page, every chance a feed can send with what is left for the other side,
  every way a pool of up to two hundred splits in two, never further than half a point from the share itself, anything that isn't a half
  rounded as before, equal shares written the same, and the files above no longer rounding a share themselves.

**A squares grid on an iPad.** The grid was as wide as the page. On an iPad held sideways that is a hundred squares each two thumbs across in
a grid taller than the screen, so nobody saw all of it at once, and the marks in it were the phone's (13 points in a 10 by 10), small in the
middle of big squares.

- **Sized by the grid.** What is written in a square, the digits along the edges, the plus on a square being picked and the badge on one that
  took coins are sized in `cqw` against the grid itself (`@container`), with the phone's size as the floor: a phone draws what it drew, and
  everywhere else a mark fills its square.
- **Two columns where there is room** (`.squares-page` in `src/index.css`): from 1,024 points wide on a screen held sideways, or from 1,280
  either way, the grid stands at the left, as wide as lets the whole of it be seen (44rem at most, and never taller than the screen), and what
  was under it on a phone stands beside it: the game, claiming, what it pays, the game by game, who is on the grid. A series has a card for
  every game, so the right is often the longer side, and the grid stays where it is while they are read. Nothing is mounted or hidden for
  it: the same cards, placed by the stylesheet, which is why this is CSS where a second column that brings its own reads (§9.100) is decided
  in code.
- **One column otherwise.** An iPad held upright has the height the grid needs, and two columns there left half the page empty under a
  small grid, so it keeps one, with the grid no wider than lets all of it be seen above the dock. A phone is as it was.
- **The cards beside it measure themselves.** "What it pays" goes four across when its own card has the room, and the two "Pick for me"
  buttons stand one over the other when theirs hasn't, by container queries, since beside the grid a card is narrow on a wide screen.
- **Looked at** in the app's shell at 360, 390, 402 (and with the words a third larger), 440, the folding iPhone closed with its strip, an
  11-inch and a 13-inch iPad both ways round, and a desktop browser; open and being picked, drawn, finished 5 by 5 and 10 by 10, and a series
  with its digits drawn game by game.

Both are the site's. The store app shows them from the build after 14.

### 9.185 The database's own words that a page draws (30 December 2026)

The store app says its own words (§9.174): the app's strings go through `said`, and what the database or the voice wrote goes through
`saidLine` in the chat, the bell and a refusal, and through `plainLine` in an alert. A look at one game of every kind on an iPad, in the
app's shell, found words the database wrote that come another way: a page draws them from what it read.

- **A question sheet's title.** The database titles a sheet "Props · Week 15: BUF at KC", and the page's heading, its tab, the table, the
  home's hero and My pools drew that as it came. The list did know the word, as the Board's player lines, so the title would have come out
  as a wrong name had it gone through. The list now has the title's own lead (`Props · ` is "Question sheet · ", ahead of the word alone),
  and the table that adds every sheet on an event up ("Every prop sheet · NFL") follows the rule that was there.
- **Where a title comes in.** `titled` (`src/lib/plainWords.ts`) puts a game's title in the app's words where it is read, once, so every
  tab, heading, card, reminder and shared picture drawn from it has them: the list of games (`usePoolGames`), a game's board, the
  scoreboard, what is ahead (the hero, the calendar file), the pool's week, My pools' place, and the table and its news from the pool's
  live room. A game's title is always the database's (no host names a game), so nothing of a member's is touched. The copy kept on the
  phone holds the app's words from its next read.
- **A rule of ours.** A match that settles itself from its fixture is asked by the database, and its rule ends "Postponed or abandoned:
  voided, every stake refunded." One question in the NHL's pack says the same. The question's page draws a rule through `ruleSaid`: a
  question the product asked (it names its pack, or its source is a result) is read through the list, and a host's own question never is.
  A host can rewrite the rule of such a question until somebody has called it, and the app can't tell that they did: it is read the same
  way, and only the listed words change.
- **A sentence, not a word.** The list made that phrase "every coins refunded", in the chat's line for a voided question too. It now has the
  phrase: "all the coins handed back".
- **Asking the Board for a line** (a fantasy league, as the reviewer's sample league is). The Board's stored lines were already read in
  the app's words (`inOurWords`, §9.174). What it *would* put up for a request was not: `preview_market` answers a name, the answers and a
  note ("The Book expects 3.4 … a ticket keeps the price it was bought at"), and the request sheet drew them as they came. They go through
  `previewSaid` (`src/lib/book.ts`) now, and the sheet's own line for a request the database turns down ("Tonight's games get their
  markets from the Book at 9:35 ET") through `saidLine`.
- **The voice's advice on the Board.** "What should I call" is answered by the model in the league's own voice, which says bet, odds and
  the Book as the site does. Its reply and each reason are drawn through `saidLine`, a suggested call's name and answer through `said`
  (a line the commissioner wrote keeps the commissioner's words, as it does on the Board), and a line it suggests asking for through
  `previewSaid`. Only what is drawn changes: the turns handed back to the model are as they were
  written, and what the member typed is never touched.
- **The coin history.** A line of it starts with the database's words and often goes on with a name a member gave ("Won bet: Oilers by
  two", "Pool buy-in: Friday pot", "Book: EDM @ TBL: who wins? · EDM @ 1.76"). `reasonSaid` (`src/lib/plainWords.ts`) reads the lead, up to
  the first colon, through the list and leaves the rest as written: "Won challenge: Oilers by two", "Pool entry: Friday pot". The list has
  the Board's own lead for it ("Book: ", "Book win: " and "Book refund (void): " at the start of a line are the Board's), since the word
  alone is too common to change anywhere else. My coin history and the bet math sheet draw a line through it, and on the site and in
  the app the line now wraps: it was cut at the edge of a phone, with the name of the game lost.
- **A dollar that was left.** The sheet that explains a settled challenge said "Plus $20 cash, paid between you" for a challenge with a
  cash side. It asks `moneyShown()` now, like every other dollar (§9.70). On the site, where the cash tab lives, the bank wrote a GM who
  is down as "cash $-20"; it reads "cash −$20", as the cash tab itself always did.
- **The terms of a challenge.** The form for a new challenge opens on "Even money: both sides put up the same", uneven terms said "You
  risk 200 to win their 100", a card "Todd risks 200, taker risks 100", and the sheet that explains one "Even money: each side risks
  150". None of those words is on the guard's list (`BETTING`), so no test asked. They go through `said` now: "Even terms", "You put up",
  "puts up". The words that stand between two GMs' names are handed to `said` by themselves (`said('risks')`) and the list has them as
  whole strings (`/^risks$/`), so a name is never read through the list and a sentence of somebody's that says "risks" is never touched.
- **A box that changed its meaning.** The form's box for a side prize ("A two-four, dinner") is labelled "Stakes (optional)" on the site,
  and the list's word for stakes is coins: the app labelled it "Coins (optional)", right under the coins themselves. It reads "Anything
  else on it (optional)". The label also sat on the box's edge, on the site too: `-mb-1` took four points off the gap while Tailwind's
  `space-y` put its margin on the next child, and takes the whole gap away now that it puts it on the label itself (Tailwind 4).
- **A time in UTC.** The road in that sheet said a challenge settles "the morning of Thu, Dec 31, 12:45 UTC", two lines above a sentence
  that gave the same time on the reader's own clock. Both ask `settleTime()` now.
- **Small words.** "A pool needs a buy-in in coins" came out as "a entry"; the list says "an entry" after "a".
- **The night's line from the Board.** Every morning the Board has settled, the chat gets "📖 Book settled 3 markets: …", and the
  home page's League wire shows it. It starts with the word and no "The", which is what the list goes by, so the app said "Book"
  there, on the first page a GM opens. It has a rule of its own, and the test reads every string any migration holds with the word
  in it through the list: none is left.
- **A title inside a sentence.** Our own plain titles begin "The" ("The bracket", "The daily streak"), and the sentences that carry
  one were written as if it didn't: a finished game's card said "won The bracket", the week card "Top of The bracket", a member's
  share line "My calls in The bracket", and the pool table's "The The bracket table in Pod Squad". `inLine` (`src/lib/format.ts`) says
  such a title with a small letter inside a sentence, and the table's line takes the title's own "The" off before it adds its own, as
  the chances card beside it already did. A name a host gave ("The Office Cup") is theirs and stays as written: the rule changes a
  title only when a small letter follows its "The". On the site and in the app alike.
- **Two things in the sheet that explains a challenge.** A long line under "What actually moved" ran into its amount, with no room
  between them; the line wraps and the amount keeps its place, as in the coin history. And a game that is final with no score on file
  was written "null–null F"; it says "Final". No game on the live site is final without a score today, so this is for the day a feed
  is late.
- **A tie.** A challenge that ends dead even, or a pick that lands right on its line, is "a push" on the site: "Push, coins
  returned", "Dead even is a push", "landing right on the line is a push", the chat's "🤝 Push:" and a ruling's "is a push". It is the
  trade's word, and the last of them the app still said. The app says what happened: "A tie, coins returned", "Dead even is a tie", a
  pick that "counts for nobody". Whole phrases only in the list and no rule for the word alone: "a push" is an ordinary thing for the
  voice or a member to say ("gave the Oilers a push in the third" stays whole), and it is what an alert is called. Conceding a
  challenge answered "Conceded. Pay up. 💸", a banknote in an app that shows no dollars; there it says "Conceded. The coins are theirs."
- **The sweepstake.** Apple's guideline 5.3 has rules of its own for anything called a sweepstake (5.3.1: sponsored by the app's
  developer; 5.3.2: official rules in the app that say Apple is no sponsor), and `docs/APP-STORE.md` ranks 5.3 the likeliest reason
  for a turn-down. The game is a pool's own, with no prize from anybody; its name was the one thing that made it look like the other
  kind. In the app it is "The hat", the hat its clubs were always dealt from (Patrick's decision, 31 December 2026): the kind's name,
  the events that offer it, the share card ("My draw", "I drew Buffalo from the hat") and the ten sentences the database writes about
  one ("The hat is drawn: 12 clubs dealt to 6 players", which is what the host's own button already answered on the site). The guard
  knows the word now, so no string of a page's own and no App Store text can say it. The website keeps the name.
- **The banker.** In Call the score one call a round counts double, and the site calls it the banker, as the football
  pools did: a bettor's word for a sure thing, and one the list had missed (found 31 December 2026, after build 15 was
  made, so build 15 still says it). In the app it is the star pick, after the star it was always marked with: "Make it
  my star pick", "Star pick ×2", the kind's line on the start page and the four sentences the database writes about
  one (the chat line when a game starts, the alert's "+6 with your star pick", the two refusals). The guard knows the
  word. The website keeps the name.
- **How a challenge's card is drawn** (site and app). The row of actions under "Show the math" was drawn with nothing in it on a
  settled challenge and left its gap; it is gone when it is empty. That button's line broke with "coins" alone on a second line once
  "the odds" became "the chances", and at 360 points on the site too; it wraps without a lone last word (`text-pretty`). In the sheet,
  the green "matches the settlement count" was a small line left inline, so its second line stood a full line of the bigger words
  apart; it is a line of its own.
- **What else was read.** Every sentence in the newest body of all 686 database functions, each of the 597 refusals any migration can
  raise (read twice over, to see that a second pass changes nothing), and every stored question, rule, category, event, series and pack
  name in a copy of the database, went through the list. What it changes is otherwise a chat line, an alert or a refusal, which already
  went through it. Left alone: the Traitors pack names its prize "The Prize Pot", the show's own words and a pool's brand, which is the
  pool's to change; a refusal is shown by whichever page asked, most of them through `useAction`, which reads it through the list; and
  the voice's sheet can't be tried on a local copy (it asks the `garry` function), so its words are held by the test and not by a picture.
- **Held by** `supabase/tests/drawn-words.test.mjs`: the title's lead as the newest `_pool_game_create` writes it, every other kind's title
  left alone, nothing those functions write left with a word the app doesn't say, both readers in the app and on the site and for a host's
  own rule, every file that reads a pool's games putting them through `titled`; every lead the migrations write on a coin history line
  read the way the app reads it, a member's name after the colon untouched, the one reader of `preview_market`, each place the
  Board's two sheets and the coin history draw a word, and the terms of a challenge: its words in the app, somebody's own sentence
  left whole, and neither the page nor the sheet saying them outside `said`; a title inside a sentence, a host's own name left alone,
  and no page carrying a bare one after "won", "in", "of" or "from"; the words for a tie in the app and on the site, the three lines
  the database writes about one as the migrations still write them, an ordinary sentence with "push" in it left whole, and none of
  the six files saying it outside `said`; and the hat: every sentence any migration writes about a sweepstake read the way the app
  reads it, the page's own words, the site's name kept, and the guard; and the star pick the same way: the page's
  sentences and the database's four, a second reading changing nothing, the site's name kept, and neither file saying it
  outside `said`.

The site says what the database says, as before; what it gains is a coin history line that wraps and a title that reads right inside
a sentence. The store app shows this from the build after 14, and an alert from the next deploy of the functions.

### 9.186 A pool with a season behind it, and three pages read again (30 December 2026)

Seen on a test pool that has played sixty games, which is where a pool on a whole season ends up: a question sheet on every game of a
series, squares every week.

- **The Table's chips.** The Table lists a chip for each of the pool's games, to switch between their tables, and wraps them. With
  thirty-nine finished games the chips filled two screens and the table began under them. Past two finished games they fold behind
  one chip ("39 finished games"), which opens them again; the game being read always shows, so a link to a finished game's table
  still lands on a lit chip. It is the rule the pool's home already had for its cards, and the two share it now (`FOLD_PAST`,
  `shownChips` in `src/lib/poolGames.ts`, held by `new-person.test.mjs`). The Picks page needed nothing: its games are one row that
  goes sideways, the open ones first.
- **A club that went out at once.** Where clubs are dealt from the hat, a club that lost its first series was listed "Out after 0
  rounds". It reads "Out in its first round".

No pool on the live site has more than two games today, so nobody has met the first of these yet.

Read in the same pass, in pictures of the store app's shell at 390 points:

- **The Board's opening card.** On a phone the card that says what the Board is stood its rule between its picture and the
  member's own record, in a column some 210 points wide: ten lines of small print before the first market. Its name and the
  record share a line now and the rule runs under them at the card's own width (seven lines); from 640 points it is the one band
  it was, to the pixel. One grid placed two ways, so nothing is drawn twice and hidden.
- **Call the score's three tiles.** The third read "MW2 0" over "1 spot on". The exact scores are the season's count
  (`predictor_board`'s `exact`, the table's second key), so under a week worth nothing they contradicted the figure above them.
  The count stands under the season and the week says points (`scoreTiles` in `src/lib/poolGames.ts`).
- **A question's card under its own heading.** The Questions page sorts its cards under their group ("The whole season", "Before
  the premiere"), and every card began with the same words again, in gold. A card told the heading it stands under (`under`)
  leaves it out; the home's two lists aren't sorted by group and keep it.
- **A live game with nothing to say reads "Live".** A period the feed sends without its kind had `periodName` hand its missing
  kind on, and the game sheet's head and the pill under the score wrote it out: "null". A period with no kind has no name now,
  and an intermission with none says "Intermission". Seen on a made-up league, where a live game had no period yet; the NHL's
  own feed has always sent the kind.

`new-person.test.mjs` holds the two before the last; the first and the last were checked in pictures.

### 9.187 A pot is a total, never a prize (30 December 2026)

Found reading the store app in pictures: the first tile of a squares grid said PRIZE. The list that gives the app its own words
(§9.174) had taken "pot" out as a betting word and put "prize" in its place, with "reward" for a payout and "prizes won" for
winnings, and build 14 went to TestFlight and the App Store page that way. The same page's description says "Super Pools gives no
prizes", the app's own terms say it awards none, the reviewer's notes say the app shows no prize pots, and docs/APP-STORE.md §6
ranks guideline 5.3 the likeliest reason for a turn-down, naming an app turned down for giving prizes. The app was saying the one
word its own page says it has none of, on a grid the reviewer's sample pool has.

- **The list.** The coins a game holds are a total and what comes back is a share. Whole phrases first, so a sentence still reads
  like one: "took it all", "Most points takes it all", "Winner takes it all", "A tie splits it", "Every coin was paid out", "the
  grid pays every quarter"; a line from the database loses the word where its figure says it already ("split the 100 ☘️"). A
  resolved question nobody won on says "no coins", and prices move so "the bigger the share". The site says what it said.
- **Three more of the family.** The ready questions on the voice's private line offered "What's the prize money?" in every
  fantasy league, the app and a league with no money included: it shows only where `showsFeature(league, 'money')`. The
  commissioner's editor for a past season had a "Prize $" box and spoke of prize money in the app, which shows no dollars
  (§9.70): both ask `moneyShown()`, and a season edited in the app keeps what was written in on the site. And the boxes where a
  commissioner names what the league plays for stood under "Prizes": Trophies in the app, which is what they are.
- **A spaced word the list missed.** "Player over / under" and "My team over / under" are written with spaces, and the rule and
  its guard knew the word without. Both forms now, and the three labels go through `said`. The calibration page's third tile said
  "Book Brier", the one bare "Book" left on a page: Board Brier in the app.
- **A league's own words.** The app leaves out a league's written sentence that names a sum (§9.70). SaK's rules have a section
  headed Money that names none ("the prize pool is split 60% regular season and 40% playoffs. Each pot pays 1st / 2nd / 3rd
  60 / 30 / 10"), and its first trophy's story ends "the lion's share of the prize pool": the app showed both to SaK's GMs. The
  money by its name is a sum too now (`SUM` in `src/lib/features.ts`: the prize pool, the prize money, an entry fee, a buy-in),
  and a section headed for money (`aboutMoney`: Money, Dues, Fees, Payouts…) stays on the website whole, since one sentence
  left standing of it says less than nothing. The line under the rules reads "Rules about money are on the website." What
  friends play for ("The prize is a round at the pub") and a league's own word for its race ("the regular-season pot") are
  theirs, and stay. No league but SaK has such words today, and Apple's reviewer is not in it.
- **Held by** `plain-words.test.mjs`: no phrase a page says through the list names a prize, a reward or a jackpot, no sentence
  any migration writes is given one, the sentences above read as written here and are stable, and the two places that kept
  dollars stay shut. `e2e/app-store-review.spec.ts` asks for the question about prize money three ways (the app, the site in a
  league with none, the site in a league with money). `right-page.test.mjs` and `e2e/app-right-league.spec.ts` hold a league's
  own words: the sentence, the section and the trophy's story, in the app and on the site.

The description, the terms and the reviewer's notes are true as written again, so none of them changes. Build 14 has the old
word, and it had gone to review that morning, before this was found (docs/SUBMIT.md, step 2); build 15 has the new one,
and took 14's place in the submission on 31 December (§9.180).

### 9.188 Whose alerts a phone has (31 December 2026)

Found reading what Apple's reviewer's iPhone asked of the database. Three seconds into a start with nobody signed in it asked to
be signed up for alerts, and was refused. Followed through the app's code, and through the one phone that has ever had alerts on
in the app, that small refusal had three real faults behind it.

- **What the app did.** It signed its device up (`push_device_register`, for every seat the member has) once, four seconds after
  it started, whenever the phone's own Settings allowed alerts, whoever was or wasn't signed in.
  - *Somebody who signed in after that had no alerts* until the app was next started from cold, which on an iPhone can be days:
    the phone keeps an app in memory, and the page inside it does not load again.
  - *A signed-out phone went on ringing for the last member.* Nothing let the device go. Migration 397 has had the function for
    it from the first day (`push_device_forget`, "alerts off on this phone, or signing out of it") and only "Turn off" called
    it. The next member's first cold start then put both of them on the phone, unless they shared a league.
  - *"Turn off" came back on.* The alerts card took the device off, and the next start put it back, because the start asked the
    phone's Settings and never the member.
- **What it does.** The rule is `src/lib/alertSeat.ts` (`ringsNext`): the app hears who is signed in from the sign-in itself
  (`onAuthStateChange` in `startNative`, which also says who it is as the app starts) and signs the device up for them.
  Somebody signed in as it starts: once the first screen is up, as before, so a token Apple changed or a seat taken on the web is
  still picked up. Nobody: nothing is asked. Somebody signs in later: at once. The same member again (a sign-in renewed): nothing.
  Only a device whose member turned alerts on in this copy of the app is signed up: that is the token it keeps, which "Turn off"
  takes away. And `signOut()` (`src/lib/guest.ts`) lets the device go first (`letAlertsGo`), while there is still a sign-in to
  ask with, and waits two and a half seconds for it at most. A new way to sign out goes through `signOut()`.
- **What it leaves**, each needing the database and so a migration, none written into this change:
  - A sign-in ended from somewhere else (a password changed with the other devices signed out, a sign-out with no way through)
    cannot let its device go: the database takes a device off only for whoever asks. A row that ends with the sign-in that made
    it, and a start with nobody signed in that says so by its token, would close it.
  - The website's alerts are signed up one league at a time (`push_subscribe` takes the team of the league that is open,
    migration 100, from before one account had every pool; the layout signs a browser with alerts on up for each league as
    it is opened there), so a pool a member has not opened in that browser since is silent in it, under a card that says
    alerts are on. What a sign-out does to a browser's alerts needed no migration, and is §9.189.
  - A seat taken on the web reaches the app's device the next time the app loads its page: a start from cold, or the member
    opening that pool there (joining, starting and opening a pool each load the page again, which is why one taken in the
    app is signed up four seconds later). A seat that takes its new member's devices with it in the database would be at
    once.
- **Patrick's own phone**, noted because it looked like a fourth fault and isn't one. Its four rows have said build 9 since
  28 December, through five builds. The app was put on the phone fresh that day (a sign-in by password a minute after a start),
  a fresh copy is not allowed alerts until its member says so again, and so the app rightly asks for nothing. Apple still takes
  the old token, so the rows look alive: `last_ok` says Apple took a push, never that a phone showed it.
- **Two small things from the same look.** The Trades page said "Deadline TBD" in a league with no trade deadline, as if one
  were coming: such a league trades all season (the database refuses a trade only after a deadline that is set), and the page
  says "No trade deadline". And the season editor answered a paste with no team in it through the browser's own box, which
  inside the app carries the app's inner address for a title: it is a line on the page.
- **Held by** `native-push.test.mjs` (the rule, and the three places in the source it rests on) and
  `e2e/app-alert-seat.spec.ts`, which stands in for the phone through Capacitor's own bridge as `app-lock.spec.ts` does: a
  member signed in at the start is signed up once, signing out lets the device go before the sign-out, and signing in again
  signs it up with no start in between; with nobody signed in the database is asked nothing; and alerts turned off stay off
  through a start. Each of the three fails on the code as it was.

### 9.189 A browser's alerts, and how far a sign-out reaches (31 December 2026)

The question of §9.188, asked of the website, and of the sign-out the two of them share.

- **A sign-out reached every device.** `signOut()` (`src/lib/guest.ts`) called the sign-in library with nothing said, and
  the library's default ends every sign-in the account has, on every phone and in every browser. Supabase's own page on
  signing out warns of it and recommends the other for most apps (https://supabase.com/docs/guides/auth/signout), and the
  app's two sign-outs of 30 December are in the log with `scope=global`. A member who signed out of a shared computer had
  their phone signed out with it, up to an hour later when its sign-in next came up for renewal, and nothing said so; the
  phone's alerts stayed signed up behind it (§9.188, what it leaves). Build 14, the one in review until 15 took its
  place on 31 December (§9.180), still does it: a
  reviewer who signs out on one device signs out any other that is on the account we give them. (It is not what signed
  Patrick's own phone out that afternoon: the log shows a sign-out made in the app itself.)
  - It is this device only now (`scope: 'local'`). What signs out everywhere else is a new password, as it always did and
    as its toast says: Profile's "Change password" and the reset on the sign-in page (`scope: 'others'`).
  - The library's reference says a sign-out of every device that cannot reach the server now leaves this one signed in.
    The version in the repo (2.118) does not do that yet; one that says `local` signs this device out either way.
  - The one call left with nothing said is the one after an account is deleted, when there is nothing left to end.
- **A signed-out browser went on ringing.** A browser's push subscription is one address, and each seat signed up on it
  is a row (`push_subscriptions`, the address and the team). Signing out took none away, so the browser went on showing the
  alerts of whoever had left. And the layout signs a browser with alerts on up for the seat that is open, whoever is
  signed in, so the next member on a shared browser was signed up beside the last and got both, under a card that said
  alerts were on. On the live site seven browsers have alerts on, and none of them rings for two members.
- **What it does.** The browser keeps whose its alerts are beside the subscription (`sp-push-for`, the account's id); the
  rule is `browserKeeps` in `src/lib/alertSeat.ts`, the rest `src/lib/push.ts`.
  - `signOut()` lets the browser go first (`letBrowserGo`). The open league's seat is taken off while there is still a
    sign-in to ask with, and the subscription itself is ended in the browser. That ends it for the member's other seats
    with or without a way through: the push service answers "gone" for the address from then on, and the push function
    takes each row away as it meets it.
  - Somebody else found signed in on a browser whose alerts were another member's has them ended, never handed on
    (`pushHere`, which the layout calls where it used to sign up by itself), and the alerts card offers them their own.
    "Turn on" on a browser still holding somebody else's address makes a new one.
  - A sign-out cut short (the page closed, the push service slow; it waits four seconds at most) leaves the mark saying
    the address is no one's (`NOBODY`), and whoever opens the browser next finishes the job.
  - A browser from before the mark is taken as the member's who has it, as every browser was.
- **What it costs.** A member who signs out and back in on the same browser turns alerts on again; the offer is on the
  home page. The app differs on purpose (§9.188): there the phone's own Settings are the standing yes and a token cannot
  be ended from the app, so the app signs the device up again by itself.
- **What it leaves.** The rows of a member's other leagues go when an alert next finds the address gone, not at the
  sign-out: until then they are rows for an address that reaches nothing. And a sign-in ended from somewhere else (a new
  password on another device) leaves the browser's alerts as they were until somebody else signs in there: the same gap
  as the app's, closed by the same migration if it is written (a row that ends with the sign-in that made it).
- **Held by** `native-push.test.mjs` (the rule; that the layout signs nobody up itself; and every
  `supabase.auth.signOut(` in `src/` with how far it reaches, as a list, so a new one is a decision) and
  `e2e/app-alert-seat.spec.ts` with the browser's own push stood in for: a member's alerts end as they sign out, in the
  order seat, address, sign-out, the sign-out says `local`, and turning them on again makes a new address; alerts that
  were another member's, or left by a sign-out cut short, end as the next member opens the browser and nobody is signed
  up beside them; and a browser with no alerts is asked nothing at a sign-out. The first three fail on the code as it
  was, and so does the phone's journey, which now checks the reach of its sign-out too.

### 9.190 A live line that was a stranger's (31 December 2026)

At 06:30:00 UTC on 31 December, half past eleven at night in Vancouver, one member of SaK in Safari on an iPhone had the
whole app replaced by "This screen hit an error". Sentry's report of it is SUPERPOOLS-4: `TypeError: undefined is not an
object (evaluating 'e.startsWith')`.

- **What fell over.** The chat badge's count (`useUnread` in `Layout.tsx`), which asks of every recent message whether
  its channel starts with `game:`. One of them had no channel. The layout stands on that count, so the error screen took
  the app and not a page.
- **Where a message with no channel came from.** Not from the database: the only message written in the whole product in
  the twenty minutes around it was one league line, whole, 0.77 seconds before. It came down the badge's live line as
  something that is not a row.
  - For every row that moves in a table the database works out which lines may read it (`realtime.apply_rls`). A line
    whose role has no right to read the table's key is sent, in the row's place, the table's name and `errors: ['Error
    401: Unauthorized']`, with no row. It is sent one for every row that moves there, in any league: the line's own
    filters are not asked on that path. Supabase's guide to Postgres Changes says as much in its table of troubles
    ("Without the grant, events arrive as `Error 401: Unauthorized`"), and the function on the live database reads that
    way.
  - `anon` has no right to any table here (the first migration takes them all away), so that is what a line that is a
    stranger's hears.
  - realtime-js hands the notice on in a row's shape: `new: {}` (its `convertChangeData` answers `{}` for no record) and
    the notice in `errors`, which nothing in the site read. Every listener that reads `payload.new` was open to it (the
    game thread, the league's transactions, the chat, a lounge, the store); the badge was the one whose next drawing
    threw.
  - A line that listens with a filter is safer by accident. The database refuses a subscription that filters on a column
    its role can't read (`realtime.subscription_check_filters`), so the store's line, which names its league, is turned
    down as a stranger's and says so (§9.168). The badge's has no filter, is taken, and is told the notices.
- **How a member's line becomes a stranger's.** Two ways are in the libraries' own code.
  - The live socket asks whose it is at every heartbeat (25 seconds), every time a line opens and as it connects.
    supabase-js answers with the member's sign-in, or with the site's public key whenever it has no session to give at
    that moment (`_getAccessToken`, `?? this.supabaseKey`), and realtime-js hands what it is told to every open line
    whenever it is not what it told them last. So one read of the session that comes back empty while somebody is signed
    in (the browser's store not answering in a tab at the back, a sign-in that had run out and whose renewal was
    answered "busy") makes every open line a stranger's until the answer changes again. It is the fallback `line.ts`
    already guards for a read (§9.156); nothing guarded the socket. Replayed in a browser, below: with the store
    unreadable, two heartbeats later every line had been handed the public key.
  - A line that is on its way open when a renewed sign-in arrives keeps what it went out with. The socket tells only
    lines that are already open; once this one is, the socket asks again, is given the sign-in it already holds, and
    tells nobody.
  - Which it was that night is not known. The nearest visit in the log is an iPhone in Safari that opened the app on a
    sign-in that had run out, the renewal and the socket going out in the same instant (06:18:24), was in use until
    06:24, and read nothing after. Whether that is the phone is not certain either: a page open since earlier in the
    evening asks for nothing, and is in no log.
- **What it does now.** Four things, each of which alone would have kept the app up.
  - A page hears rows and nothing else. `realtimeChannel`, the one place a line that hears a table is made, asks of
    everything that comes down it whether it is a row (`notARow`, `src/lib/lineRow.ts`), and what isn't never reaches a
    page. The other thing that comes in a row's shape, a row too big to send (`Error 413`), is read instead.
  - The socket is told whose it is by the site (`whose()` in `src/lib/supabase.ts`, given to the client as the socket's
    `accessToken`): the member's sign-in; when that can't be had, the one this tab last had, or the one the browser
    holds; the public key only when nobody is signed in. It forgets at a sign-out. A line on a sign-in that has run out
    is turned down and says so, where one on the key is taken, hears nothing it should, and says nothing. A line goes
    out on the same answer.
  - A line told it may not read is handed the member's sign-in on that line (the protocol's `access_token`), and what
    moved meanwhile is read six seconds later, when the database is listening on it again. No sooner than fifteen
    seconds after the last time, and twice at most with no row heard in between: one rule, `told`, in `lineRow.ts`.
  - If that changes nothing the line says it is down (`CHANNEL_ERROR`, the library's own word), on which the store opens
    a new one, and a new one goes out as the member. A page's line, which nothing opens afresh, has what moved read each
    time it is told something did, a quarter of a minute apart at most. "A row moved that you were not told" is a word
    of ours (`MISSED`), answered by `reopened` and by the store's line, so nothing takes it for a line that has just
    opened.
  - And the badge's own handler takes nothing that has no id or no channel.
- **What it leaves.**
  - How the real server treats a sign-in handed to a line that is already open is read from its code (it puts the new
    claims on the line's subscriptions and subscribes again within five seconds; the protocol's page says only that the
    event sets a new token) and was never tried against it from here. So nothing a member sees rests on it: the fourth
    thing above is for a server that takes no notice.
  - A page opened before this is live runs the code it was opened with, and can fall the same way until it is loaded
    again. "Reloading usually fixes it" on the error screen is true of this one.
  - A read that would go out as a stranger's is stopped only while the browser's store can say that somebody is signed
    in (`held()` in `line.ts`). If an iPhone's store ever fails to answer in a tab at the front, a page would be told
    there is nothing there. Nothing in the logs says it does.
  - Sentry could name only a function with a one-letter name: the site sends it no source maps. With them the report
    would have named the line.
- **Held by** `live-line.test.mjs` (the rule tried step by step; that only rows reach a page; what the socket is told
  and when it forgets; and the lines of the two libraries this stands on, so a new version that changes one says so) and
  three journeys in `e2e/app-no-signal.spec.ts`, with the live line stood in for as the server keeps it
  (`e2e/liveLine.ts`: a line is a member's or a stranger's by the sign-in it went out on and the one it was last handed,
  and a stranger's is told of a row only that it may not read it). Lines that became a stranger's stay up, are handed
  the member's sign-in, read what they missed and hear rows again. Against a server that takes no notice of that, the
  league's line is opened afresh as the member and the chat reads when it is told something moved, with no sign-in
  handed over a third time. And with the browser's store unreadable through two heartbeats, no line is handed the public
  key. Each fails on the code as it was: the first two on the app's error screen, the third with the public key handed
  to every line.

### 9.191 The marketing site's App Store offer, ready for release day (31 December 2026)

§9.118 made release day one line for the app's own site and left the marketing site for the day itself ("a static page;
add it on release day"), and docs/APP-STORE.md and docs/SUBMIT.md each gave it a sentence. Since then the marketing site
has grown to 36 pages, most of them written whole by two generators. A link added by hand on the day would have been
36 edits on the one day with the least time for them, and the next change log entry would have written `changelog.html`
again without it. So it is built now and dark, on the same switch.

- **One switch.** `VITE_IOS_APP_ID` in `.env.production`, the line §9.118 reads: empty today. `scripts/landing-app.mjs`
  puts every page the marketing site serves in step with it, and reads the line as the app's own build does (a number,
  or nothing).
- **Three things, with a number there.**
  - Safari's own banner for the app: `<meta name="apple-itunes-app" content="app-id=…">` in the page's head, the same
    tag `storeBanner` writes for the app's site. It is written into the page and never added by `site.js`: Safari reads
    it as the page arrives.
  - A link under Sign in in the footer's "Your pools", "Super Pools for iPhone and iPad", to
    `https://apps.apple.com/app/id…`. The words are Apple's own form
    ([App Store Marketing Guidelines](https://developer.apple.com/app-store/marketing/guidelines/): the app's name, then
    "for iPhone", never the other way round). Its last three words are held together, so in a five-column footer it
    breaks into two even lines.
  - Apple's credit line in the footer's fine print, once a page, since the link names two of its trademarks: "iPhone
    and iPad are trademarks of Apple Inc., registered in the U.S. and other countries.", the form the same guidelines
    give for a notice read outside the United States too. It names what the link names and nothing else.
  It is a line of words, not a badge. Apple's badge is Apple's own artwork, used only as Apple supplies it and never
  redrawn, so none is drawn here; bringing Apple's file into the repo is Patrick's to decide.
- **Nothing shows today.** With the switch empty a page has none of the three, and this change touches no page the
  site serves. `offered(html, id)` is one pure function: it takes its own three things off a page and puts them back for
  the number it is given, so a page stamped for one number can be stamped for another or for none, and stamping twice
  changes nothing.
- **The generators.** `scripts/landing-changelog.mjs` writes `changelog.html` whole with every change log entry, and
  `scripts/landing/gen_sports.py` writes the sport, event, host and guide pages whole. Each ends by asking the same
  script, so a page written again after release day keeps its offer.
- **Release day** is the line, one command (`node scripts/landing-app.mjs`) and a merge of both. A pull request that
  sets the line without the command is red, and so is a page edited by hand: `landing-review.test.mjs` holds every
  served page equal to what the script would write for the line as it stands.
- **Looked at** on a stamped copy outside the repo, at 360, 390, 820 and 1280 points wide, on the home page, a sport
  page, the change log and the vHL page: the link reads as one more row of the footer, the credit line takes two lines
  on a phone and one on a desk, and no page is wider than its screen. **Not seen:** Safari's banner itself, which needs
  the app on sale and a real iPhone (§9.118 says the same of the app's site).
- **What it leaves.** A part of the home page about the app (the Lock Screen on a game night, the widget), Apple's
  badge, and Google Play once there is a listing (the same script would take a second link). Each is a choice about
  what the marketing site says, and none is made here.
- **Held by** `landing-review.test.mjs`: the switch is read as the app's build reads it; every served page equals what
  the script writes for today's line; with a made-up number every page takes the banner in its head, the link and the
  credit line once each and nothing more, takes another number in the first one's place, and gives all of it back; the
  script's words keep to Apple's form and draw no picture; and both generators end by asking it.

### 9.192 The Profile page opens in one piece (31 December 2026)

The Profile page was not among the pages §9.152 brought in whole. Its cards each ask for themselves (whether alerts are
on here, which of them ring, the voice's file, whether a pool can be left, what deleting the account would do), and
they came in one after another under a page that was already showing. With every answer taking 300 thousandths of a
second, a GM's page at 390 points across showed at 3,227 points tall, was 3,419 a moment later (the alerts card) and
3,964 one answer after that (the switches for what rings): Password, Sign out and Delete your account, the three things
a member scrolls down there for, moved 740 points while they were on their way to them. With answers that each take a
different while, as on a phone, a GM's page grew by about a thousand points in four steps and a pool member's by 760 in
five.

**How it was found.** A browser journey missed about one run in six on a busy machine: the one that opens a sheet far
down the Profile page and types in it (§9.161). It scrolled to the page's foot and took that for the page's place, while
the page was still growing under it. The journey was right and the page was moving. A test that misses now and then is
worth reading before it is run again. On the change it passes thirty times in thirty with three running at once.

**What it does now.**

- The page's body stands in `Held`, and says what it reads itself: the voice's file and mood, whether this is the
  platform's own account, and the league's history (a career is a card of its own).
- A card that draws nothing until it has asked holds the page until it knows, with `useHolding`: the alerts card
  (`PushCard`), the switches (`AlertKinds`), who is blocked (`BlockedCard`), Leave this pool (`LeavePool`), the delete
  card (`DeleteAccount`, a button or an address to write to), the passkey card (dark today), the app's lock
  (`AppLockRow`) and the calendar address (`CalendarAddressRow`). Each says "not asked yet" with null or undefined and
  never with false or an empty list, and each lets go when its read fails as well as when it lands.
- The alerts card knows at once where alerts are off (`pushOffAtOnce` in `src/lib/push.ts`): a browser that was never
  allowed them, an app with no token of its own. That is the member the card is an offer to, on Home, on a pool's home
  and in the draft room as well, where it stands over the whole page: it is drawn with the page now, not a moment after
  (on Home it came one to three frames behind the page, and is in the page's first frame now).
- The switches start from what they last were (`useLast`), and a read that didn't come back says so and asks again
  (`LoadError`). It used to show nothing at all, as if the member had no switches.
- Who is blocked is counted beside the list and not after it, so the page waits for one answer and not two.
- Yahoo's part is never waited for: its answer comes from a function of its own that takes its time. What it last said
  is kept on the device instead (`useKept`, with the account's Yahoo id left out, which nothing draws), so the part is
  there from the page's first moment on every visit after the first.

**What the wait costs.** With every answer there at once the page is held about a tenth of a second, too short for the
shimmer to be seen (it fades in after 120 thousandths). With answers at 300 it is held 370: one answer, since everything
is asked together. Nobody waits more than three seconds (§9.152), and the second time in a visit nothing is waited for
at all, since each card starts from what it last had.

**What it leaves.**

- On a device's first visit Yahoo's part can still come in over the page, where the platform has Yahoo switched on.
- The line under the Lock Screen switch gains a sentence when the phone is signed up for cards that start themselves
  (§9.175). That is settled long before anybody opens Profile, and is not waited for.
- Home's alerts card still stands above the part of Home that is held. Where a browser has allowed alerts and has no
  sign-up for them (a member who turned them off in the browser's own settings and on again), it comes in a moment late.

**Held by** three journeys in `e2e/app-quick-pages.spec.ts` (a GM in a browser, a GM in the app, a pool member in the
app): every read takes between 80 and 880 thousandths of a second, every height the page has from the first frame its
password box can be seen is written down, and there is one. On the code as it was there were four or five.
`quick-pages.test.mjs` holds the cards the journeys' accounts don't have (nobody blocked, no passkeys, no lock) to the
same rule.

**A second journey that missed, read the same way.** Run with every other journey against this change,
`e2e/app-no-connection.spec.ts`'s "a browser that never says the page is loaded, once a script others lean on has
failed, opens as soon" failed once: one load of the page where it expects two. It misses about one run in ten with three
running at once, with this change (2 of 24) and without it (3 of 24). The journey drops the line for one script, waits
until the site has been asked for it more than twice and brings the line back: it took three asks to mean that the
browser had given the script up and the page's own loader had begun (§9.166). Against a line that drops Chromium asks
again by itself far more often than that, five to sixteen times as measured here. Brought back on a count, the line now
and then let one of the browser's own asks through; the script came as if nothing had happened and the page opened in
the load it was in. That is right for a member and leaves the journey nothing to see. The two journeys that brought the
line back on a count now wait until the page has heard the script's error (`givenUp`), which is what their names say: 80
of 80 with three running at once. Nothing in the site changed for it. The lesson is the first one again, and a second: a
count of requests says what the server was asked, never what the browser has decided.

### 9.193 A copy kept on a device can never lock a page (31 December 2026)

Thirty-one more pages were looked at the way §9.192 looked at Profile, a GM's and a pool member's, each read taking a
different while and every height written down. None of them grows in steps after it shows. The look turned up three
other things.

**Two centres kept theirs under one name.** `useKept` hands a part back what was last put under its name, whatever shape
that has. The centre for a season in rounds (`RoundCentre`, `#/centre/<competition>`) and the one for a postseason in
series (`SportCentre`, `#/sport/<sport>`) both kept their event as `event:<id>`: the first by the competition's id, the
second by the pool's own series competition or, where the pool has none, by the sport. The season's copy has no series
in it. The NFL's season is the one competition on the live site named as its sport is (`nfl`), so in a pool with no NFL
postseason game of its own the playoffs' page opened on what NFL centre had kept, read a list that wasn't there and drew
the error screen. It would do so at every load after: a page that falls over as it is drawn never reads again, so it
never puts its own copy right. Nobody is known to have met it. No link in the app leads there today, since the menu
shows NFL playoffs only to a pool that plays them and that pool's page is kept by the postseason's own id; an address
typed in, or a link kept from a pool that does play them, would. Each centre now keeps under a name of its own
(`rounds:`, `series:`), and `quick-pages.test.mjs` reads every `useKept` and `useLast` in the site and fails when two
places share a name: 103 names today, each in one place.

**The error screen's Reload starts from the server.** The same fault showed what any such copy costs. The error screen
says "Reloading usually fixes it", and its button loaded the page again onto the same copy. Only signing out cleared it,
which nobody would think to try, and in the store app that button is the only way to load the page again at all. Reload
now forgets what the device keeps of the league and of its pages first (`keepForget` in `src/lib/keep.ts`, and the
sports feed's answers through `alsoForget` once `hubKeep.ts` has been loaded), keeps nothing more until the page has
been loaded again, and loads it after most of a second at the latest whether or not the forgetting could be done. What
the member wrote (half a message, one waiting to be sent) and when they were last here are not copies of anything, and
stay: signing out (`keepClear`) is still what clears those. The cost is one open with nothing kept, as on a new phone.

**A page that is only a notice has a title.** Four pages can be nothing but a notice: the host's page opened by a
member, a question that isn't there, a competition that isn't, a sport with nothing on. A phone reading the screen aloud
says where it is by the page's `h1` (§9.151), and these had none. `Empty` takes `page`, and its words are then the
page's title, drawn as they were.

**What it leaves.**

- A release that changes the shape a page keeps still has to raise `KEEP_V` or take a new name: nothing checks a kept
  copy against what its page reads. Reload is the way out when that is forgotten, not a guard against it. The league the
  store itself keeps is the one shape a test does hold: `KeptLeague` is written out beside `KEEP_V` in
  `quick-pages.test.mjs`, so a table added to it or changed in it is red until `KEEP_V` is raised, or the new shape is
  written there as one every reader allows for.
- The Commissioner page waits its whole three seconds when the server answers whether this is the platform's account, or
  the league's own row, with nothing at all. The live server always answers both; it was seen only in the journeys'
  stand-in world.
- A question's page that can't be read at all (`LoadError` by itself) still has no title.
- The Yahoo page's own part moves as its links come in, by a twentieth of the screen as the browser measures it (0.048):
  the one page of the thirty-one that moved what was being read.
- My Team's Week tab grows by 71 points and Performance by 111 a moment after they show, both below the screen's foot in
  the journeys' small league.

**Held by** `quick-pages.test.mjs` (no two places keep under one name; the store's own copy and `KEEP_V` change
together) and three journeys in `e2e/app-quick-pages.spec.ts`: the playoffs' centre opened after the season's, which
draws the error screen on the names as they were; a copy planted in a shape its page can't draw, which falls over at
every load until Reload is pressed, and with the old button never opens; and the four notices, read for what a phone
would have no words for.
