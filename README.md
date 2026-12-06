# SaK League 🏒

**She's A Keeper** (est. 2013): the league's own home for the draft, daily lineups, live scoring,
trash talk, side bets, trades, rule votes and 13 seasons of history. Built mobile-first; installs to
your home screen like an app.

## What's in it

| | |
|---|---|
| **Keepers** | Pick up to 6 from your 2025-26 roster. Last season's top scorer on each team is blocked automatically and returns to the draft. |
| **Live draft room** | Snake draft with a server-enforced 90-second clock, autopick (queue first, then best projected at a needed position), commissioner pause/undo/pick-for-team, traded picks, pick announcements, and draft chat side by side. Phones get a tabbed layout; desktops get board + players + chat at once. |
| **Daily lineups** | C C LW LW RW RW D D D Util G G + 12 BN + 2 IR. Tap a player to see every place he can go, best first. Players lock at puck drop. "Auto-set today" and an optional every-morning auto-lineup. |
| **Live scoring** | NHL box scores every minute during games → SaK points (G 1.5, A 1, +/- 0.5, PIM −0.2, PPP 0.5, GWG 1, SOG 0.2, HIT 0.1, BLK 0.2; GS 1, W 3, L −1, GA −0.5, SV 0.05, SO 2). Lineups are frozen per game at puck drop, so only starters score. |
| **Trash Talk** | League chat, draft chat and private DMs with reactions, replies, @mentions (with notifications) and one-tap chirps. Adds, drops, trades, bets and fines are announced automatically. |
| **Side bets** | Challenge a GM (or post an open challenge) for cash and/or stakes. Head-to-head fantasy-point bets track live. Both sides confirm the result; the commish can rule. Running tab of who owes whom. |
| **Trades** | Players and draft picks, counter-offers, commissioner review (auto-approves after 24 h), trade deadline. |
| **Free agents** | 10 free pickups; extra pickups cost $30 and hit the ledger automatically. |
| **League** | Every season since 2013-14, all-time points, titles, Peters, career winnings, rules, scoring, the prize pool and SaK Fund, fines ledger, and rule proposals with co-sponsors and voting. |
| **Scoring editor** | Every Yahoo stat (G, A, P, +/-, PIM, PPG/PPA/PPP, SHG/SHA/SHP, GWG, SOG, FW/FL, HIT, BLK; GS, W, L, OTL, GA, SA, SV, SO) can be switched on with a custom value. Saving re-scores the whole season and re-ranks the draft list. |
| **Stat corrections** | Finished games from the last 3 days are re-pulled from the NHL every morning, so official stat changes flow into everyone's points. |
| **Player cards** | Last season, this season, game log, full career by season (priced in SaK points under the current scoring), injury/suspension status and notes, and tagged headlines. News & Injuries page for the whole league. |
| **St. Patrick coins** | Every GM started with 1,000 coins. Coin stakes are held in escrow until a bet settles; Garry pays 25 coins to the top team each day; the commish can award or dock coins. Real-money bets are still recorded alongside. |
| **Garry** | The league bot. Morning recap (day's scores, star of the night, who left points on the bench, Peter watch, lurkers), a 5 pm lineup nudge that @mentions GMs with empty slots, idle starters or injured players in the lineup, pre-draft hype, and replies whenever someone writes @Garry. |
| **Commissioner** | Announcements, finalize keepers, draft order (manual or lottery), start/pause/undo/reset (for mock drafts), roster moves, fines, password resets, league settings. |

## How it's built

The league is league 1 on Super Pools (`app.superpoolsai.com`); `CLAUDE.md` is the full map of the code.

- **Site**: React + Vite + Tailwind, a single-page app served by a Cloudflare Worker (`worker/`, `wrangler.jsonc`)
  on every superpoolsai.com address, deployed by `.github/workflows/cloudflare.yml` on every merge to `main`. The
  league's own address is `sak.superpoolsai.com`. The older GitHub Pages copy (`.github/workflows/deploy.yml`,
  `https://patricknovak.github.io/sak/`) still deploys until it is retired (`docs/EXPANSION.md` B5 step 3).
- **Database / realtime / auth**: Supabase (Postgres). Every league rule is a database function behind row-level
  security, so nobody can cheat by poking the API. Changes are migrations in `supabase/migrations/`, applied to the
  live project by hand, in order (`CLAUDE.md`, Migrations and deploys).
- **NHL data**: the `nhl-sync` edge function (`supabase/functions/nhl-sync`) pulls schedules, box scores, rosters,
  injuries and news from the public NHL API on a `pg_cron` schedule. Every edge function deploys from
  `.github/workflows/functions.yml` on each merge to `main`.
- **Player rankings**: `scripts/build-players.mjs` computes every player's 2025-26 SaK points and a
  projection. `data/yahoo-rosters-2025-26.json` holds the end-of-season Yahoo rosters the keepers come from.
- **History**: every season since 2013-14 lives in the database (`league_seasons`, read by `src/lib/history.ts`),
  edited on the League page or imported from Yahoo, ESPN and Fantrax.

No passwords or secret keys live in this repo. The Supabase key in `.env` is the public "anon" key;
row-level security and the database functions decide what each GM can see and do.

## Giving Garry a real brain (optional)

Garry works out of the box with built-in lines. To have Grok write his recaps, columns and comebacks, add an
xAI API key in the Supabase dashboard: **Edge Functions → Secrets** → add `XAI_API_KEY` (and optionally
`GROK_MODEL`, default `grok-4`). Garry picks it up on his next post; a daily
column costs a few cents. Without it he falls back to the templates, so nothing breaks.

## Connecting Yahoo leagues (optional)

GMs who also play in (or commission) other Yahoo Fantasy Hockey leagues can run them from **More → Yahoo
leagues**. To switch that on, create a Yahoo developer app at https://developer.yahoo.com/apps/create/
(Web Application; redirect URI `https://patricknovak.github.io/sak/`, the function's default, which must change
with `YAHOO_REDIRECT_URI` before the GitHub Pages copy retires; API permission **Fantasy Sports →
Read/Write**), then add its `YAHOO_CLIENT_ID` and `YAHOO_CLIENT_SECRET` under **Edge Functions → Secrets**
(and `YAHOO_REDIRECT_URI` if the site lives somewhere else). Each GM signs in on Yahoo's own page; SaK keeps
only the OAuth tokens, in a table that no browser session can read, and calls Yahoo as that GM.

## Signing in

Each GM signs in with their own email and password (open sign-up is off for the league). The commissioner sets a
GM's sign-in email on the Commish page, and a forgotten password is reset with a 6-digit code sent by email.

## Running locally

```bash
npm install
npm run dev                 # uses the Supabase project in .env
npm run test:nhl            # checks box-score → stat-line parsing against a real NHL game
PGHOST=/tmp PGPORT=5433 PGUSER=postgres npm run test:db   # full rules test on a local Postgres
```

## Season to season

1. Commissioner → League settings: new season dates, keeper deadline, draft time, set phase to `keepers`.
2. Run the **Refresh player projections** workflow (Actions tab) and load `supabase/seed/players-*.sql`.
3. GMs pick keepers → commissioner finalizes → set the order → draft.

Play fair, play hard and play to win.

## License

The code is open source under the [MIT License](LICENSE) (25 October 2026, Patrick's call), the fan zones' analysis
included. Two things in the repository keep their own terms: the fonts in `landing/fonts` and `worker/fonts` (Barlow
Condensed and Inter, SIL Open Font License 1.1, see `worker/fonts/README.md`), and the names and logos of the leagues and
clubs the site shows, which belong to them and are not in the repository (they load from the leagues' and ESPN's own
servers).

