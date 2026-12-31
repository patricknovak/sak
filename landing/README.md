# Super Pools marketing site

Static, served by Cloudflare: the Worker `superpools-landing` (`wrangler.jsonc` here) serves this folder as static assets,
deployed by `.github/workflows/cloudflare.yml` on every push to `main`. Its one piece of code (`worker/landing.ts`) runs
first for `/media/*` only, to serve a film in byte ranges (see Routing). It answers on `superpoolsai.com` and
`www.superpoolsai.com` through zone routes, which take the traffic while those DNS records are proxied (orange cloud).
`.assetsignore` keeps this file, the config, the share cards' sources and the retired World Series page off the site.
Brand, copy and positioning rules live in `docs/BRAND.md`; the product it describes in `docs/POOLS.md` and
`docs/SUPERPOOLS.md`; what each page claims, and whether it is true today, in `docs/CLAIMS-AUDIT-2026-11-04.md`.
The site was rebuilt on 4 November 2026 from the market review (`docs/MARKET-REVIEW-2026-11.md`).

## The pages

Every page is plain HTML on one design system. Each start button opens the app's start page on its event and kind
(`app.superpoolsai.com/#/new?...&src=<page>`), so the app knows which page a pool came from.

- `index.html`, the home, in ten sections: the hero (the tagline and its three lines, one gold button, the founding
  league in one line) beside the open-now board (`#now`, real events from the app's `pool_event_list()`, a rail on a
  phone); four doors by audience (fantasy, sports, shows in rose, fan zones); the three things we say, each with a drawn
  screen (the voice's post is the founding league's real morning column of 25 October 2026, the GMs' names changed and
  captioned so); every kind of pool, each link keeping its kind, with a page for each sport above the list; the try-it
  question (`#market`); game night as a room (`#feed`, `#clock`, the invite); the change log's latest four lines; the
  planned prices; the FAQ (mirrored word for word by the FAQPage JSON-LD in the head); the closer. Retired anchors
  (`#season`, `#ship`, `#join`...) are mapped to their new sections by `site.js`.
- `fantasy-hockey.html`, the commissioner's page: the first button (a stranger starts the league at the app's
  `#/new?type=fantasy`, migration 347; "Ask us to set it up" is `#/start`), what comes over from Yahoo, ESPN and Fantrax, the season deadline to final
  night, the voice with a real lineup nudge (names changed), the founding league's record and the prediction log, and
  "Bring your league", the waitlist.
- `pricing.html`: per pool, never per person. The planned plans in Canadian dollars, the founding season, every row
  included or not, the rules that never change, and the buyer's questions. Every price on it is planned; nothing is
  billed today.
- `changelog.html`: every entry in the app's change log by month, with a sticky row of weeks and each entry a title that
  opens to its words (the latest week starts open).
- `hockey-pools.html`, `football-pools.html`, `basketball-pools.html` and `soccer-pools.html`, the sport pages, written by
  `python3 scripts/landing/gen_sports.py` from `scripts/landing/sports_content.py` (one template, so the head, header,
  footer and FAQPage JSON-LD stay the same on all four). Edit the content file and re-run the generator; never edit the
  generated pages by hand. Each page's open-now board keeps to its sport (`#now data-sport`, nhl, nfl, nba or soccer; site.js
  does the filtering and counts the sport's events in `#now-tag`), and shows the sport's always-on season when the app's
  list has nothing for it.
- `host.html`, the hosts' page (1 December 2026): for the one person in an office, team or group chat who runs the pool,
  written by the same generator from `scripts/landing/hosts_content.py`. It lists the winter as a calendar (NFL pick'em,
  the NFL bracket, Super Bowl squares, the March Madness bracket, the Stanley Cup box pool), each row a start link, and
  every start button carries `src=hosts` for the Platform page's Front door. A recruited host's tracked link adds
  `utm_*` to this page's address and `site.js` carries them onto the app links. Its card is `og-host.png`, drawn from
  `og-host.html` like the event cards. Every footer links it under Look around.
- `nfl-playoff-pools.html`, `super-bowl-squares.html` and `stanley-cup-playoff-pools.html`, the event pages (24 November
  2026), one for each window a group goes looking for a pool: written by the same generator from
  `scripts/landing/events_content.py`, so they share the sport pages' template. Each start button names the event itself
  (`#/new?comp=nfl-post-2026&kind=bracket`); the app's start page opens on the event once its field is set and, until
  then, on the league as it stands with a line saying when the playoff pool opens (`src/lib/comingEvents.ts`), so no
  button depends on a guessed hour. The dated line under the hero (`deadline`) and the buttons (`ctas`) follow the
  calendar through `data-from` / `data-until`. Their drawn samples (a bracket, a grid of squares) are section 4.5 of
  `site-sports.css`. The sport pages' playoff rows and every generated page's footer ("Coming up") link to them.
- `march-madness-pools.html` (7 December 2026), the fourth event page, from the weekly SEO run: no page answered a
  search for a March Madness bracket pool. Same generator; its kinds are the three `comingEvents.ts` offers on
  `ncaam-2027` (bracket, series, sweep), its card is `og-march-madness.png` (8 December 2026), and the hero's rail
  shows every open event (`data-sport` empty) because nothing college basketball is open before Selection Sunday.
- `super-bowl-prop-sheet.html` (8 December 2026), the fifth event page, from the SEO push of 8 December: a search for a
  Super Bowl prop sheet or party game found only printable sheets. Same generator; its kind is the prop sheet (migration
  208, eight calls on one game settled from the score by quarter), whose Super Bowl sheet can go on a pool from seven days
  before kickoff (`_props_games`), so the dated line says Sunday 7 February. Its card is `og-super-bowl-props.png`.
- The guides and free tools (15 December 2026), from the search and app store thread: `guides.html` (the hub) and ten pages
  that each answer something people search before they look for an app: `survivor-pool`, `nfl-pickem-pool`,
  `confidence-pool`, `last-man-standing`, `score-predictor`, `hockey-pool-guide`, `office-pool`, `pool-names`, and two
  free tools, `printable-nfl-playoff-bracket` (a 14-team bracket that prints on one landscape page: the file is the blank one, and the
  Worker writes the teams beside the seeds when it can vouch for them, `sheetField` in `worker/picture.ts`) and
  `football-squares-generator` (names in, a 10 by 10 or 5 by 5 grid filled at random, the digits drawn, printed; all on
  the visitor's device, `guide-tools.js`). Written by the same generator through `guide_page()` from
  `scripts/landing/guides_content.py`, styled by `site-guides.css` (its last section is the print sheet). Each carries
  Article (or WebPage / WebApplication), FAQPage and BreadcrumbList data, and its start button a `src=guide-...`. The
  sport and event pages link their guides through `GUIDE_LINKS` in `gen_sports.py`; every footer links the hub. What a
  guide says Super Pools does must be true of the app that day; `supabase/tests/landing-guides.test.mjs` holds the
  rest (sitemap, hub, length, links that resolve, the printables).
  `super-bowl-pool-ideas` (21 December 2026, from the weekly SEO run) is the twelfth: seven games for a Super Bowl party
  or office, which crowd each suits and what to set up when, linked from both Super Bowl pages, the playoff pools page,
  the office guide and the hub. Its paper-only games (guess the score, first and last) say they are paper.
  `printable-march-madness-bracket` (27 December 2026, from the weekly SEO run) is the third free tool: the 2027 bracket
  blank on one landscape page, drawn for the first 76-team field (the twelve Opening Round games in the middle, the
  bracket of 64 around them). The regions' names and the seed lines the Opening Round feeds are lines to write on, since
  the committee names them on Selection Sunday; nothing on the sheet is guessed. Its styles are section 3b of
  `site-guides.css`; the March Madness page, the NBA page, the office guide and the hub link it.
  `how-to-run-an-nfl-playoff-pool` and `nfl-playoff-survivor-pool` (22 December 2026) are the thirteenth and fourteenth:
  the host's week from the field being set to the lock (with the two scorings worked through and messages to paste), and
  the Eliminator's rules, plan and printable pick sheet. The guides' and the football page's start buttons follow the
  calendar (`until()` in `guides_content.py`): the NFL's regular season leaves the app's list on the night of 10 January,
  and a `comp=nfl` link after that opens a bare start page. Two claims to keep true: the Eliminator needs a pick in every
  round, so it never takes a late joiner; and a playoff game's wrong result is corrected by the platform for every pool
  (migration 206), not by the host, whose own result by hand covers pick'em, last one standing, the streak, call the
  score and win totals only.
- Every generated page carries a BreadcrumbList beside its FAQPage (`CRUMBS` in `gen_sports.py`: home, the sport page an
  event belongs to, the page); a new generated page adds itself there or the generator stops. The hand-written pages'
  footers carry the same "Coming up" column as the generated ones, and the home's JSON-LD adds the app as a
  `WebApplication` (free today).
- `together.html`, show pools for any group, in rose: what's on and what's next (every line dated), the drawn invite,
  the try-it question, women's sport with a pool on it.
- `traitors.html`: The Traitors season 5 pool (Peacock, from 14 January 2027; pack `traitors-s5`, migration 362): three
  calls before the premiere, one each Thursday, five on the finale. Every dated line follows the calendar, and from 20
  March 2027 05:00Z `site.js` sends the page to `together.html` (keeping the query).
- `love-is-blind.html`: Season 11's last calls until the reunion airs (9 November 02:00Z), then "Season 11 ended with the
  reunion" and Season 12 by the show's pattern, with one line in place of a sign-up form (an email form for a later pool
  is commercial email under CASL and needs a postal address on it; Patrick supplies one before any such form returns).
- `whats-new.html` (3 November 2026, PR #346) is unserved since 4 November 2026 (`.assetsignore`; `/whats-new` goes to
  `/changelog` in `_redirects`): it was drawn on the old stylesheet, and the change log page now carries what shipped.
  Its hand-written road and seasons calendar are kept in the file for a later page.
- `example-pool.html`: a sample Love Is Blind pool filled in, every question, call and the table, captioned as an
  illustration.
- `fans.html`: the fan zones, every club read like a front office and open to every fan: the four leagues (NHL, NFL, NBA,
  Premier League, each into its page in the app) and the NHL's 32 clubs a division to a row, each logo into its zone in
  the app with `?src=fans` (the app's Worker carries the query into the app, `worker/fans.ts`). The marks are self-hosted
  in `img/clubs/` (96 by 64 WebP for a club, 68 by 68 for a league, each trimmed to what it draws), so the page depends on
  nothing at load; re-draw them from the leagues' own files if a club changes its mark.
- `world-series-pools.html` (18 October 2026) is off the site since 28 October 2026 (`.assetsignore`, `_redirects`) until a
  feed is licensed.
- `vhl.html` (26 November 2026; `shl.html`, the Super Hockey League, until 28 November 2026, and `/shl` forwards to it): the
  vHL, the V Hockey League, first of the vLeagues, a concept page for supporters and partners. A league of digital
  athletes that is open where the NHL is closed (to cities, to fans, all summer): the hero and the concept film, the
  ledger (the NHL today beside the vHL, row by row), what the V is for (seven V words, each a link to the section that
  earns it; in the hero the name's V takes its turns once, virtual, vibrant, valiant, vivacious, and lands back on V), the map (20 major markets, 12 cities with no NHL team, 20 in the
  running for a second division), the players (one card, a career, three more; every face an AI-generated picture, the lead one a five-second
  clip that plays once, without sound, when it is seen), the front office (the wire and a members' vote), the season calendar, game night, the sealed game, how a game gets made, the road, the FAQ (mirrored
  by the FAQPage JSON-LD) and the closer. Everything on it is a plan and says so: the hero's tag, the film's caption,
  each illustration's line, the FAQ and the footer call it a concept, every name is invented and every date a target.
  Nobody pictured is a real person (27 November 2026): the portraits, the game pictures and the film's footage were made
  with Grok Imagine, and the page says so on or beside each picture, in the film's caption, in the FAQ and in the footer.
  It is not in the header's doors or the footers; it is reached by its address (`/vhl`). Nothing on it is for money:
  the film is the web cut, with no real-money lines, and the page keeps to Supercoins. Its two buttons are mail links
  (count my city; the brief), not forms. Hand-written; `site-vhl.css` and `vhl.js` are its own.
  The name is written vHL, lower-case v and capital HL, and V Hockey League in full; never VHL, which is other leagues' name.

## What they share

- Every page is three landmarks on one 1140 px column: `<header class="site-head">` (the doors and the phone menu),
  `<main id="main">` (the skip link's target) and `<footer class="site-foot">`. Decorative icons carry
  `aria-hidden="true" focusable="false"`.

- `site.css`: the one design system. Its header lists its parts (tokens, base, type, buttons, the header and phone
  menu, the hero, the open-now board and rail, doors, three things, drawn screens, kinds, demos, change log, plans, FAQ,
  closer, sticky bar, footer, then the blocks the show and sport pages share). Gold is spent once per screen on the
  primary button (or one word), ice is for links, lines and live data, rose only on a show page or the any-group door.
  A page that wants the sticky bottom button adds `<div class="stickybar" id="sticky">` at the end of the body and marks
  its other gold elements `data-gold`.
- Three page files, each linked after `site.css` by its pages only: `site-sports.css` (the four sport pages: the proof
  band, soccer's competitions, the drawn sample pools), `site-commish.css` (fantasy-hockey and pricing: the draft board,
  the note for the group chat, the voice's schedule, the waitlist in the closer, the feature table) and `site-shows.css` (together, traitors,
  love-is-blind, example-pool and fans: the drawn question card, show tiles, the dated rows, Season 12's line, the
  example pool, the fan zones). Each file's header lists its sections.
- `site-vhl.css` and `vhl.js`, for `vhl.html` only: the league's own voice on the site's tokens (display type in italic
  capitals, the rink's red and blue lines as dividers, club colours on a club's name only), and its
  demos (the film's play button, the lead player's living portrait, the map, the members' vote, the sealed game: a random seed, its SHA-256 fingerprint,
  a small game played from the seed alone, the seed checked against the fingerprint). All fictional, all drawn in the
  page; without the script the page still reads whole.
- `site.js`: one script for every page; each part checks its element exists. Consented GA4 and Google Ads, first-touch
  UTM and the app-link decoration, the phone menu, the sticky bar, retired anchors, the reveal on scroll, the open-now
  board, the try-it question and the game-night demos (fictional, drawn in the page), the change log's latest lines, the
  Love Is Blind calendar, copy that follows the calendar, and the fantasy waitlist.
- The App Store offer (docs/DEVELOPMENT.md §9.191), dark until the day the app is released: `node scripts/landing-app.mjs`
  puts every page in step with `VITE_IOS_APP_ID` in `.env.production`, the app's own switch. With a number there a page has
  Safari's banner for the app in its head, a link under Sign in in the footer's "Your pools" and Apple's credit line in the
  fine print; with none, none of the three. None of them is written into a page or a template by hand: the script takes
  its own away and puts them back, both generators end by running it, and `landing-review.test.mjs` is red while a page
  and the switch disagree.
- `icons.svg`: the one-stroke icon sprite every page shares (`<svg class="ico"><use href="./icons.svg#i-bolt"/></svg>`).
- `fonts/`: Barlow Condensed (700, 900, 900 italic) and Inter (variable), self-hosted so a page depends on nothing at load.
  A page names the ones it opens with in the line of script above its stylesheet, never in a `<link>`: Apple's browsers draw nothing while
  they wait for one. There the words are read in `Barlow Stand-in` until Barlow is in, so it follows `'Barlow Condensed'` wherever that is asked for
  (docs/DEVELOPMENT.md §9.169).

## Copy that follows the calendar

A page says what is true on the day it is read, without a redeploy:

- `support/widget.js`: the Help chat (the last block of `site.js` adds "Ask a question" above every footer's email, and a
  floating Help button on wide screens once the cookie bar is answered; never a floating button on a phone, whose bottom
  edge is the gold Start button's; not on `vhl.html`). A copy of
  planetterrian.com's `support/widget.js`, version in its header: copy it again when that one changes, never link to it. The
  answers come from Super Pools' sheet in planetterrian.com's `src/support/brands.ts`; change them there when a price, a
  plan or a page here changes. The app's `#/privacy` describes it (The help chat).
- `data-until="<ISO time>"`: the element is removed from that moment (site.js, on load).
- `data-from="<ISO time>"`: the element appears from that moment. `site.css` hides `[data-from]` until the script has
  checked it, so without the script a page reads as it did before the date.
- `LIB_STAGES` in `site.js`: Love Is Blind Season 11's dates (each drop at 3 am ET, and the reunion at 9 pm ET on 8
  November, which is the last stage: the pack's reunion question stays open in the database until 11 November 08:00Z,
  but the pages never invite that call once the reunion is on air). An element with `data-next` holds a template (`{next}` is what happens,
  `{date}` its Eastern date) that it fills once the premiere has aired; `data-done` takes over once the last stage has
  passed. When Season 12 is announced, write its pack, give `LIB_STAGES` the new dates and switch the page's hero with a
  `data-from` line (the comment at the top of `love-is-blind.html`).

Write both times in UTC (`2026-11-09T02:00:00Z`), and check the page on either side of each date.

## The change log

`changelog.json`, `changelog-latest.json` (the four newest, which the home's lines refresh from), `changelog.html` and the
home's four lines (between `<!-- changelog:start -->` and `<!-- changelog:end -->`) are written by
`node scripts/landing-changelog.mjs` from the app's `src/data/changelog.ts`. Run it whenever that file changes and commit
what it writes; never edit the four by hand. It warns on the brand's banned words and the sportsbook's (bet, stake,
wager, payout, market, push).

## Pictures and share cards

- `img/`: the phone screens. Pool screens come from a sample pool; SaK screens from the league's own site with every name
  changed (the anonymized fixtures). 600 px wide WebP; never a screen with a real GM's name or a cash prize.
- `icon.svg`: the mark (the faceoff dot) on its tile; also the favicon. `img/sak-icon.svg` is SaK's crest.
- `img/vhl/` and `media/`, the vHL page's: `poster.webp` (the film's title card, 1600 wide),
  `map.svg` (Canada and the United States as dots, 1340 by 900; the cities are drawn over it in the page, in the same
  coordinates), the AI-generated pictures (`okafor.webp` and the three roster faces `*-s.webp`, `adler-s.webp` the general
  manager, `goal.webp` behind the score bug, `booth.webp` the broadcasters, `faceoff.webp`, `rush.webp` and `shot.webp`
  the three highlights), `media/vhl-film.mp4` (the concept film's web cut, 1 min 48, 1080p, 17 MB, H.264 with the index
  at the front) and `media/okafor-look.mp4` (the lead player's portrait as a five-second clip, no sound). The film and
  these pictures were made outside the repo. Before a generated picture goes on the page, look at it enlarged for
  anything that reads as a real league's, club's or brand's mark (the model adds them unasked, on gloves, helmets,
  collars and fans' clothes) and retouch or reject it. A new cut or picture goes in under a new name (both folders are
  cached for a week).
- The share cards, 1200 by 630: `og.png` (the home, the commissioner's, pricing, the sport pages and the change log),
  `og-together.png` (together, traitors and the example pool) and `og-love-is-blind.png`, each drawn from its `og*.html`.
  The event pages have a card each (`og-nfl-playoffs.png`, `og-super-bowl-squares.png`, `og-super-bowl-props.png`, `og-march-madness.png`, `og-cup-playoffs.png`), as does the hosts' page (`og-host.png`), their HTML written by `python3 scripts/landing/gen_og.py`. The fan page's card is drawn by the app's Worker (`/og/fans/NHL.png`). Re-bake a card after changing its HTML, with the
  pre-installed headless Chromium:

```
B=$(ls /opt/pw-browsers/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell | head -1)
$B --no-sandbox --disable-gpu --hide-scrollbars --window-size=1200,630 --screenshot=landing/og.png file://$PWD/landing/og.html
```

The same for `og-together`, `og-love-is-blind` and the three event cards. `og-vhl.jpg` is the one card with no HTML: a
frame of the concept film (its title card over the AI-generated arena), cropped to 1200 by 630. The pages point at fixed file names, so a network's cached card
refreshes on its own schedule.

## Routing

- `_redirects`: `/privacy` and `/terms` send visitors to the app's `#/privacy` and `#/terms` (the landing Worker has no
  legal pages of its own), `/fans/<club>` to the club's fan zone in the app, and the World Series page home.
- `sitemap.xml` and `robots.txt`: every served page, with its `lastmod` moved to the day it changed.
- `/media/*` (the films): answered by the Worker's own code first (`worker/landing.ts`, `run_worker_first` in
  `wrangler.jsonc`). Static assets answer a Range request with the whole file and a 200, and Safari on a phone will not
  play a film served that way, so the Worker reads the file from the assets and sends the bytes asked for as a 206
  (`worker/range.ts`; `supabase/tests/range.test.mjs`, and `worker/test/landing.test.mjs` under `npm run test:live`).
  Every other path is the files, untouched. `_headers` caches the folder for a week.

## Live numbers

The founding league's record on the home and `fantasy-hockey.html` is read live: `site.js` calls the app's
`proof_counts()` (migration 350) with the publishable key and fills every `[data-proof]` span (`calls`, `avg_miss`,
`within_two`, `nights`). The page carries the numbers as of its last edit, so a failed read leaves them standing; keep
them close to the live answer when editing. The Book's calibration line is dated copy.
