# CLAUDE.md: the standing briefing for this repository

Read this first in every session, then `docs/DEVELOPMENT.md` (how we build: the release order, the working method,
the knowledge base and the next steps), `docs/SUPERPOOLS.md` (the product plan), `docs/POOLS.md` (the direction since 4
October 2026: prediction pools for any group, the Love Is Blind test, soccer next), `docs/POOL-TYPES.md` (since 5 October
2026: the kinds of sports pool, one engine for them, the three-step start and a sport centre per sport, the World Series
test), `docs/BRAND.md` (how the product
is named, described and drawn), `docs/MARKET.md` (the competition and the road to every sport), `docs/EXPANSION.md`
(what must change before more leagues and sports, in order) and, for how the system is built and what it costs to
run, `docs/REVIEW-2026-09.md`; before launch, `docs/LAUNCH-READINESS-2026-10-28.md` (what was fixed and what is Patrick's to do).

## What this is

Two things in one repo:

- **The SaK Superleague site**: an 8-team NHL fantasy keeper league (commissioner: Patrick Novak, team 1,
  "The Hip Czechs"). It is live and used every night of the season. Treat it as production.
- **Super Pools** (superpoolsai.com): the product being built from it: fantasy leagues and prediction pools (the
  Polymarket interface, in Supercoins, never money) for any group, about anything. The SaK league is league 1, the model
  league. Every league-scoped table carries `league_id` (default `current_league_id()`, the caller's league); see
  `docs/SUPERPOOLS.md`.

## Stack and layout

- Front end: React 19 + Vite + TypeScript + Tailwind v4, `HashRouter`. Pages in `src/pages`, components in
  `src/components`, shared logic in `src/lib`. The app-wide store is `src/lib/store.tsx` (`useLeague()`):
  it loads league, teams, players, rosters, picks, draft, standings, season stats, windows, games,
  notifications and game-day status, subscribes to realtime, and exposes `leagueDay` and `brand` (in a prediction pool
  the hockey tables, `players`, `season`, `windows` and game-day status, load the first time a page reads them,
  `ON_DEMAND`; big tables page through `selectAll`, four pages at a time). The store opens on the copy this phone last kept (`src/lib/keep.ts`, §9.87) and the first read lands over it; a new store table that a first page needs joins `KeptLeague`, and a change to its shape bumps `KEEP_V` (a test holds the two together, §9.193). A page's own server data that is safe to show a moment old reads through `useKept` (`src/lib/keepState.ts`) the same way: null is "not known yet", and its third value is for a read that didn't come back. The name a part keeps under (`useKept`, `useLast`) is its alone: two places never share one (a test reads them all, §9.193). One live clock (11
  October 2026): every page's scores, clocks and tonight's points come from the store and nowhere else. `games` rows are
  applied as realtime sends them (nhl-sync's clock task writes them every 20 seconds while a game is on, the `nhl-clock`
  job, migrations 246 and 247), and `dayPoints` (tonight's points, player by player) is read once each time a box score
  moves (realtime on `stats_gen`, migration 248), with a five-minute backstop; while the league's live room is feeding them (`roomPoints`: every player's line on joining, then what moved, read by the room once for the league whenever `stats_gen` moves) the store reads none of its own. Whether a phone is live is the store's `sync` (the realtime line's status, true since 30 December 2026, §9.168; online, the last clean read), drawn by the top bar's chip (`SyncChip`), and `refreshAll()` reads everything again (the chip, pull to update in `PullToRefresh`; a page's own data joins through `onRefresh`), 6 December 2026, docs/DEVELOPMENT.md §9.56. New live UI reads `games` and `dayPoints`;
  it never polls `league_games` or the NHL's feed for a score. NHL centre lays the store's score and clock over the
  feed (`overlay`, `useOverlay` in `src/lib/nhlGame.ts`).
- How the app is drawn (28 December 2026, docs/DEVELOPMENT.md §9.144): an interface icon is `Ico` or `lead('🔥 Label')`
  (`src/components/Ico.tsx`), never a bare emoji (a member's own emoji stays one); a new one joins its table. A game is a `Bout`
  (`src/lib/bout.ts`, any sport's) drawn by `GameTile` or `ScoreLine`; a club's colour is `hueOf(club)` (`src/lib/clubOf.ts`: most rows of `clubs` have none); a player's face is `Mug` or `Headshot`, his club on its corner; a club's colour
  behind something goes through `clubGlow`, two in one bar through `versus`. A number that changes while you watch is `Tick`; an on and off is `Toggle`.
  A row of tabs carries the class `scroll-x` and opens on the lit one; it fades by itself where there is more of it, and one that runs off the screen's own edge adds `to-edge`. What floats over a page sits `above-dock`; the dock stands `var(--under)` above the foot of the screen, and the room for the phone's home bar is `var(--sab)`, never the phone's own figure (§9.170). What opens over a page from
  outside it is wrapped in `SheetBoundary`, so a fault closes it and never blanks the app. The error screen's Reload (`reloadFresh`) forgets what the device keeps first (`keepForget`, never what a member wrote), so a new place that keeps answers on the device joins `alsoForget` (§9.193). A sentence that ends on a time goes through `stop`.
  A folding iPhone keeps a strip down one side for its camera and clock (§9.145): a page and anything `fixed inset-x-0` keep out of it by themselves, what covers
  the whole screen takes `px-safe-N` in place of `px-N`, what is painted to the edges from inside a page takes `bleed-x-N`, and the dock stands in the strip (`src/lib/strip.ts`).
  What stays while a page scrolls (§9.147) carries `under-bar`, never `top-12`: the top bar stands a clock lower in the app. A part of a page a link goes to is a `Section` with an `id`
  (`scroll-mt-bar`), and with a `place` it joins the page's row of places (`JumpRow`). A size from the screen's width is `var(--vw)`, one from the box a thing is drawn in is `cqw` on its `@container` (a squares grid's marks; its page goes two columns in the stylesheet, `.squares-page`, since nothing is mounted or hidden for it, §9.184), short facts in a row are `Facts` (`dots`), and the main button (`btn-primary`) is the league's own
  colour, SaK's red only in the founding league. A pool's first words about its games come from `src/lib/poolHero.ts`: no place, lead or chance before there is one. A move is written by `src/lib/moves.ts`, which leaves its fee out of the app.
  The right words for the reader (§9.149): a sentence that names what it is read on asks `thisDevice()` (`src/lib/platform.ts`), never "phone" by itself. A page only one kind of league has is wrapped in `PageOf` in `main.tsx`, so a link, an
  alert or the app's icon opens it in the member's league that has it. What a prediction pool shares with a fantasy league (NHL centre, the game sheet, a player's card) leaves out starters, rosters, owners and fantasy points when the
  store's `kind` is 'predict'. A league's own written words are drawn through `withoutSums`. A player's figure that isn't in the store's `season` line is unknown and gets a dash or no tile, never a 0. A count with its word is
  `counted(n, 'starter')` (`src/lib/format.ts`), so one is one. A game's title carried inside a sentence goes through `inLine` (the same file, §9.185): "won the bracket".
  Anyone can read it, hear it and tap it (§9.151): words in a team's or a club's colour go through `readable`, a chat bubble through `bubble`, live words are `text-live`, a count in white sits on `bg-badge`, and what is filled with a club's
  colour and carries words is `--club-fill` with `--club-ink`. What lost or is out has its mark `faded` and its words `text-mute`, never a see-through row. What is pressed answers a thumb over 28 points at least (chips and pills by themselves, a short link with `reach`), a link in a sentence is `link`, and
  names wrap (a button never stands in a `truncate` line). A page has an `h1` (one that is only a notice gives `Empty` its `page`); a row's name is its button (`say`), a badge standing alone has `say`, a lit button `aria-pressed`, a table that goes sideways `slides(...)`, letters that are a picture `still`. What covers the page
  is a `Sheet` or registers with `bringFront` (`src/lib/inFront.ts`). A chart is read through `Scrub` at `useWidth`. Words can be set a third larger: a figure in a tile is `Fit`, a column of figures `fits-N`, and `tight:` is for less room. A figure with a sign is `signed()`. A share written as a whole percentage is `percent()` (`src/lib/format.ts`, §9.184), never `Math.round(x * 100)`: the two sides of one thing then add up to 100 wherever they are written, and no page says that three or more do.
  What is pressed while somebody is typing (Send, the names a box offers) stands in something with `onMouseDown={keepsCursor}` (§9.165), or an iPhone's keys go down. What is typed in has letters of 16 points in an iPhone's browser, or a tap on it draws the whole page larger: a new small size for a box joins the rule in `src/index.css` (§9.157). A box people write sentences in is `Grow`, as tall as its words; a feed of messages stays on its newest one through `useFoot` (`src/lib/foot.ts`); what the keyboard covers is `--kb` from `src/lib/keyboard.ts`, never worked out from `innerHeight`, which Safari gets wrong (§9.159), and a box that takes the cursor as it opens takes it during the tap, not after a timer (§9.161). A drop-down cuts a long choice, so one beside what it picks is a small button with the phone's own list over it (`ClubPicker`), and a hint in a box of one line is thirty letters or fewer (§9.158).
- How a page opens (28 December 2026, docs/DEVELOPMENT.md §9.152, §9.153 and §9.155): in one piece, at its top, and back where the reader left it, whole. A read that a part of a page makes for itself starts from what it last had: `useLast` (`src/lib/keepState.ts`), never a bare `useState`. A page's body stands in `Held` (`src/components/Held.tsx`), with `until` for what the page
  reads itself, and a part whose height waits on a read of its own calls `useHolding`. A card that draws nothing until it has asked is such a part (the alerts card, Leave this pool): "not asked yet" is null or undefined, never false, and it holds its page until it knows, failed reads included (§9.192). A page says there is nothing here only once it has asked, and one that can't be read says so and offers to try again (`LoadError`, `Fresh` with `err`). A new
  page joins `src/lib/pages.tsx` with its address and gets its route in `main.tsx`; a tab or a sheet with a file of its own is a `part` (`src/lib/part.tsx`), never React's `lazy`, given the name to say when it can't be loaded, and what is likely to be opened next goes to `useAhead`. A page names the parts it draws as it opens in `opensWith`,
  and code fetched late any other way goes through `needed`: a file that doesn't come loads the site again only when the site itself answers (§9.163). Every `import()` fetches its files before it runs them (`src/lib/filesFirst.ts`, in Vite's helper's place), since an iPhone never looks again for a script it couldn't have. A page
  never scrolls the window to its own top (`PagePlace` does), and what goes to a part of a page calls `goToPart(id)` (`src/lib/place.ts`). Long work is a generator that `inSlices` or `worked` runs a little at a time; a date written in a row or a
  loop comes from `src/lib/format.ts` (`dated`, `etDate`), never from `toLocaleDateString`. What is read about a player comes from `src/lib/aboutPlayer.ts`, what a pool runs from `usePoolRuns`, the events it could play from `usePoolEvents`, a
  Sports centre answer from `useFeed`. The offer in the trade builder is `useOffer` (`src/lib/useOffer.ts`), kept for the visit; an address adds to it or takes its place (`src/lib/tradeDraft.ts`).
- How the website opens (29 December 2026, docs/DEVELOPMENT.md §9.166): `index.html` draws the launch mark itself and fetches the page's files. An iPhone's browser stays white while a stylesheet or a font named in the page is on its way, and
  remembers one it couldn't have through every later load, so in the built page those links sleep (`data-rel`, `drawsFirst()` in `vite.config.ts`) until their file is in, there is no `modulepreload` link, and a script that didn't come is fetched until it has,
  then the page is loaded once more; a new file named in the page's head goes the same way. For a member `public/sw.js` keeps the site's own files, one whole version at a time, told by `src/lib/keepSite.ts`
  which ones this phone uses: the page comes from the site first, and what is kept opens after three seconds or with no way through. What the page needs that isn't in `assets/` is kept only when its name fits the rule in `sw.js`. A build file that isn't
  there is a 404 (`worker/index.ts`), never the page. From the tap to the page there is one mark (§9.167): `#launch` lies over the page until the app has something to show (`Opening`, `Opened` in `src/lib/opening.tsx`), in the place and at the size of the store app's launch
  picture and of the one an iPhone draws for the Home Screen (`startLaunchPicture`), and the lock's cover stands there too. On an iPhone and an iPad it is placed by the screen, never by the page's middle, which moves as their bars come in. Nothing else draws an opening screen;
  what the phone's picture shows and what `index.html` shows change together.
- A bad signal (28 December 2026, docs/DEVELOPMENT.md §9.156): a read that failed is not an answer. What a part of a page reads for itself is `useRead(read, land, about)` (`src/lib/back.ts`): it answers `[lost, again]`, joins a pull to update, and asks again by itself when there is a way through. Until it lands the part shows its shape, `lost` with
  nothing to show is `LoadError`, and a later failure leaves what is there. Null is "not known" (`useSchedule()`, a lineup kit's `plans`), never an empty list. An answer from the sports feed that came without the lists its page reads is a read that failed too (`src/lib/hubWhole.ts`, §9.178): a new list a page reads from one with no guard joins its task's rule there, and a new answer read through `useKeptHub` gets a rule or is read with guards. What is saved whole waits until it has been read this visit: a day's lineup goes through `useSave` (the days saved ahead are the kit's), the draft queue through `useDraftQueue`, an editor
  opens on `fresh`. A line that hears a table move is `realtimeChannel(name).on(…).subscribe(reopened(again))` (§9.168), since it never says what it missed; it goes out as the member and is open only once the database is listening. It may ask only for tables on the publication `supabase_realtime`, never a view: one that can't be heard has the whole line turned down (`live-line.test.mjs`), so a new one joins the publication in its migration, live before the site that asks for it. What comes down a line that isn't a row (the database's notice to a line it takes for a stranger's, a row too big to send) never reaches a page: `realtimeChannel` keeps it, hands the line the member's sign-in and has what moved read (`MISSED`, `src/lib/lineRow.ts`, §9.190), so a table is never heard on a bare `supabase.channel`, and a listener still reads `payload.new` as if it could be empty. The live socket is told whose it is by `whose()` in `src/lib/supabase.ts`, never by the library, which answers the site's public key whenever it has no session at that moment and hands it to every open line. What can pass 1,000 rows is read with `selectAll`. Every request goes out through `src/lib/line.ts`: `cutOff(error)` means no way through, `refusal(error)` is a function's own words, and what is news is judged on what was read this visit. The database's own passing trouble (a statement stopped after eight seconds, a restart, no connection to spare) is no way through either: the line hands it on as `BUSY`, so it is asked again like the rest (the store asks for that table alone, never everything), `busy(error)` tells it from a cut line where the words differ, `useBusyLine()` (`src/lib/back.ts`) says which of the two the last failed request met (`LoadError` says "busy" by itself; new words about a read that failed never say "check your connection" without asking it), and the door (`loadFailed`, 'line' or 'busy') stands whenever a first read never learned who this is or which league is open, never "you're not in a pool" (§9.179).
- Any NHL game opens in one sheet, app-wide (`useGameSheet().open(id)`, `GameSheetProvider` in `main.tsx`, the body
  `src/components/GameSheetBody.tsx` loaded on first use): three tabs since 13 November 2026, the game and its box
  score on one page (`Live` while it's on, `Game & box` otherwise: the league's players with their points, goals with
  clips, the box score with fantasy points, stars, penalties, and where to watch on what the GM has with team radio that
  keeps playing across pages, first before the puck drops and at the foot once it's on), its thread, and its lines and
  bets; every live game opens on the first. NHL centre's Scores tab holds what Watch live was (the
  verdicts, the one to watch, where the league has skin in it, how to see every game; `NhlGameCard`); `#/watch`
  forwards there.
- Chat (`#/chat`, 14 October 2026): one feed, `ChatPanel channel="feed"`, every message a member can see (the draft room
  and private lines too, game threads stay with their game), with a filter in place of the old channel bar: a GM
  (`GmPicker`) and a kind (talk, transactions, bets, the voice, draft, private, league news; `src/lib/chatFilter.ts` sorts
  each message by its kind, meta and leading mark, and finds a GM in a league line by their team's name). The composer
  says where a post goes (everyone, the voice's private line, the draft room, a DM); old `?c=` links open the matching filter. What is being typed is kept in the tab by the place it was going (`sp-chat-draft:`, §9.112), so a private line's words are never handed back into the main room. What a member says goes in with `say()` (`src/lib/outbox.ts`, its rules in `unsent.ts`, §9.162): in the chat at once, kept on the phone until the server has it, sent in its turn from any page, and looked for in the chat before it is ever sent a second time; the chat never writes a member's words to `messages` itself. A photo goes with it (`readyPhoto`, then `say(..., blob)`), drawn from the phone until it is up, in a lane of its own so words don't wait behind it. In a fantasy league a player named in any message is a tap that opens his card (`src/lib/nameTags.ts`, §9.113): the rule would rather miss a name than tag a word, and the league's own people are never taken for a player. A member fixes their own message for fifteen minutes after sending it (Edit on a tapped message, `EDIT_MINUTES` in `ChatPanel`, §9.114; the database lets a writer change only `body`, `edited_at` and `deleted`). A line marks where a member left off (`leftOff` in `src/lib/chatSince.ts`, from the layout's `chat_reads` marks, §9.115), and the chat opens on it when the new messages don't fit the screen.
  Picking a GM shows their own side (their posts, private lines with them, the voice's answers to them, `byGm`); "and
  mentions" (`?about=1`) adds the league lines and the voice's posts that name them (`aboutGm`). Photos (migration 310): a
  private storage bucket `chat`, one folder per league (`<league>/<team>/<file>`; added through `_chat_member`, read by the sender
  or a member who can see a message carrying it, `_chat_photo_visible`, migration 315), shrunk on
  the phone and shown through batched signed links (`src/lib/chatMedia.ts`), carried as `meta.image`; search (the header's
  🔎, `ilike` over what RLS lets you see), `?m=<id>` opens the chat at a message, share sends a message or photo to the
  phone's share sheet, "is typing" rides a realtime broadcast per league (`src/lib/typing.ts`), and the week's most-reacted
  post is pinned as the chirp of the week. A pool member posts the pool into another league's chat from the pool's invite card
  (`PostToChats`, `pool_announce`, migration 311): a message from their own seat there carrying `meta.pool_card`, drawn
  as a card to join (`PoolInviteCard`); only that function can write a card (`messages_guard_card`).
  Above it, the lounges (migration 333, 23 October 2026): one chat per sports league or show (`lounges`: the NHL, the NFL,
  the Premier League, Love Is Blind...) shared by every pool that follows it, `?lounge=<key>` (`LoungePanel`,
  `src/lib/lounge.ts`). An event (`competitions.lounge`) and a pack (`pool_packs.lounge`) name their room, a fantasy league's
  is its sport (`_league_lounges`); `lounge_messages` is shared on purpose (no `league_id`), each post carrying the pool it
  came from (`from_league`) so a member can narrow it to their own pool; strangers see a first name and initial
  (`_lounge_name`), the writer is kept in `private.lounge_posts`; `lounge_post` posts from the pool open now, `lounge_report`
  (three reports take a post down, the first bells the platform admins) and `lounge_remove` (the writer, or a platform admin).
  The room is a pill at the head of the chat's filter row (`RoomPicker`, 24 October 2026).
  A member blocks another or reports a message from a tapped message (migration 398, docs/DEVELOPMENT.md §9.71): a block is
  by account (`private.chat_blocks`, `chat_block`, `lounge_block`), read per league by `useBlocks` (`src/lib/blocks.ts`); new UI
  that lists members' messages leaves `blocked` seats out, and a new shared room's reading rule asks `_lounge_blocked`.
  The home page's League transactions (`LeagueTransactions`) lists every move and trade with the same GM picker.
  A trade's line in the chat (`meta.trade`) is a card to talk about (`TradeChatCard`, 7 November 2026): comments are replies
  to the line, and migration 351's `_trade_line` adds a "Who won the trade?" league poll and a bell to every other team. Every offer and counter-offer posts
  its own line as it's made (migration 353, `_trade_offer_line`), drawn as the same card with where the offer stands. Picks are
  tradable three drafts deep (this one and the next two, `ensure_future_picks`), and a trade can carry a Future
  Considerations line (`trades.future_considerations`, a note never settled by the site, migration 390).
- Installing on a phone (24 October 2026): the app runs full screen from the Home Screen (`manifest.webmanifest`, Apple's
  web-app tags); `InstallPrompt` (`src/lib/install.ts`) shows the steps once on Home to a member in a phone browser (Chrome's
  own install prompt on Android) and stays on Profile until it's installed. The icon, there, on the tab and on a web alert, is the Super Pools mark, or SaK's crest while SaK is the league open (`src/lib/homeIcon.ts`, §9.144). An iPhone's Home Screen copy keeps its own storage and opens signed out, so a member on a name-only seat is told to add an email first, there and on `PushCard` (§9.119); a name-only seat is also kept in a cookie the Worker sets, since Safari clears a site's storage after a week without a visit (`/api/seat`, `src/lib/seatKeep.ts`, §9.131; never used by an installed copy, since two browsers on one sign-in end it for both); new UI that sends an iPhone member to the Home Screen or the app does the same.
- The store app (20 December 2026, docs/DEVELOPMENT.md §9.66): the same site in a Capacitor 9 shell for iPhone, iPad and
  Android (`capacitor.config.ts`, `ios/`, `android/`; `npm run app:sync`, Node 24). Inside it the page runs at
  `capacitor://localhost`, so code that reads the address to build a link, open a live room or decide whether this is the
  product asks `src/lib/platform.ts` (`isNativeApp`, `siteHostname`, `liveOrigin`), never `location.hostname` alone. An iPhone
  zooms a page in when a text box with letters under 16 points is tapped, so the app's copy of the page can't be zoomed
  (`heldStill` in `scripts/app-web.mjs`, §9.157), and the phone's text size is set on the body, never on `<html>`; native
  pieces load only in the app from `src/lib/native.ts` (links that open it, Android's back, `haptic`, `shareInApp`). The
  Worker's `/.well-known/` files (`worker/appLinks.ts`) let invite, pool and fan zone links open it. On Apple it is
  in TestFlight under Planetterrian Ventures' team; the icon's quick actions are the member's own (`src/lib/iconActions.ts`, §9.172), an iPad's menu bar has every page in the dock and in More (`usePlaces`, `src/lib/symbols.ts`, §9.173: a new page there gets its picture),
  and an alert carries the unread count for the icon (§9.68). A phone's alerts are those of whoever is signed in (`src/lib/alertSeat.ts`, §9.188): the app hears who that is and signs the device up for them, and a new way to sign out goes through `signOut()` in `src/lib/guest.ts`, which lets the device go first, never `supabase.auth.signOut()` by itself. A browser's alerts are one member's (`pushHere`, `letBrowserGo` in `src/lib/push.ts`, §9.189): new UI that signs a browser up asks those, never `push_subscribe` itself. And signing out is this device only: a call to `supabase.auth.signOut` always says its `scope`, since the library's default ends every sign-in the member has (a test lists every call). A member switches off the groups of alert they don't want pushed (`_shared/alertGroups.ts`, migration 400's `push_prefs`, §9.78; a new notification kind joins a group there or always rings). An alert carries buttons by its kind (one list,
  `supabase/functions/_shared/alertActions.ts`, repeated in `AppDelegate.swift` and held equal by a test); a lineup alert's first button and the widget's warning open `#/team?best=1`, My Team on the Best lineup sheet, which saves nothing by itself (§9.110), and the app shows no
  dollars: UI that draws one asks `moneyShown()` or `showsFeature()` in `src/lib/features.ts`, never `hasFeature()` alone (§9.70).
  It says its own words too (§9.174, §9.185; the list is `supabase/functions/_shared/plainWords.ts`): a page's own string with a word on the list goes through `said` (`src/lib/plainWords.ts`), a line the database or the voice wrote through `saidLine`, a pool game's title through `titled` where it is read, a question's rule through `ruleSaid`, a coin history line through `reasonSaid`, what the Board would put up through `previewSaid` (`src/lib/book.ts`); what a member wrote goes through none. The coins a game holds are a total there and what comes back a share, never a prize, a reward or a jackpot (§9.187): the App Store page says Super Pools gives no prizes.
  What the App Store asks (§9.130): new UI where only an AI model can do the thing with a member's words or picture waits on `askAi()`, and a message to a room the voice
  reads asks `aiMayRead()` and goes with either answer, marked `meta.no_ai` after a no (`src/lib/aiAllowed.ts`, §9.164; `postLine` for a line a page writes for a member). In `garry` a read of the chat leaves the
  marked ones out by itself, and one that needs them all says `everyMessage()` and hands none of their words to a model. A new place to post for others to read asks `mayPost()` (`src/lib/postGuard.ts`; a database function that carries
  a member's words joins `CARRIES_WORDS` there and `rpc()` asks for it), and UI that plays a
  league's own film or sound asks `leagueMediaShown()`. A club's logo, ESPN's or the NHL's, is drawn only by `Crest`, `ClubMark` or `NhlLogo`, which ask `clubLogosShown()`: since 30 December 2026 the app shows the clubs' own logos as the site does (Patrick's decision, with no licence behind it, §9.177), and the emblem we drew for the club (`src/data/crests`, drawn by `src/lib/crestKit.ts`, §9.144; docs/BRAND.md §6 says what one may show) stands in when a logo doesn't come and is the way back if Apple asks, so a new club or league still gets its drawing there (`scripts/crests.mjs` to look and to measure). An NHL logo's address goes through `cutClose` (`src/lib/logoFit.ts`: the NHL draws each mark small in the middle of a wide sheet, and the address names the part to show), and its picture gets both its sides and `cutFit`; `scripts/nhl-marks.mjs` measures the table again when a club changes its logo. What draws a logo itself, with no address to go by (a shared picture's canvas, the Worker's cards), hands the drawing to `cutSheet` and keeps its shape (`contain`, `objectFit: 'contain'`): given a square, either one stretches a drawing that says no size. The switch is never thrown after a review, and an App Store picture never shows a club's logo. What is left before the submission is `docs/SUBMIT.md`.
  A game night is on the iPhone's Lock Screen (a Live Activity, §9.74): the widget extension `ios/App/Widgets/`, the app's
  plugin `LiveNightPlugin.swift`, `useLockNight` in `src/lib/liveNight.ts` fed by the live room, and nhl-sync's `lockNights`
  for a closed app (migration 399's `live_activities`). It starts by itself too (migration 417's `live_starts`, §9.175): the first of a member's own to play brings it up on a closed phone, and a card started that way listens to its seat's channel (`via` 'channel'); the card's numbers are one rule, `_shared/nightState.ts`, whose
  field names are the Swift ContentState's. A watch and a car have a card of their own (`NightSmall`), a phone on its side two short halves (`Half`), §9.171; `scripts/ios-card.sh` draws the card at every size it is shown. A prediction pool's game day is the same card (§9.83): `_shared/poolNightState.ts`,
  started from the pool's home and moved by `lockNights` from nhl-sync, soccer-sync and mlb-sync; the card's words are
  set by the app when it starts one. A room on the Worker is joined where `siteHostname()` is the product's, never by `location.hostname`. The same extension has the Home Screen widget (§9.77): the site hands the app a
  member's place and next deadline (`useGlance`, `src/lib/glance.ts`), kept in the app group for `GlanceWidget.swift`; and
  `AppShortcuts.swift` names five pages for Siri, Spotlight and Shortcuts (§9.76), "Where do I stand" is answered aloud from the widget's numbers (`MyPlaceIntent`, §9.99), "Open a pool" takes one of the member's own leagues or pools by name (`OpenPoolIntent`, the list handed over by `src/lib/poolShelf.ts`, §9.107), and "Ask Super Pools" hands a question to the chat as `?ask=`, written into the box on the voice's private line and never sent for the member (§9.97). Android has the same Home Screen widget (`GlanceWidget.java`, fed by `GlancePlugin.java`, §9.90), which reads the same address every half hour and draws the same heads-up (§9.104). The site reaches one of the app's own plugins only through `nativePlugin()` (`src/lib/nativePlugin.ts`, §9.92): Capacitor's plugin object answers `then`, so a promise handed one bare never settles and the feature silently never runs; never return `registerPlugin(...)` from a promise or an async function. Super Pools is in other apps' share sheets (§9.96): the iPhone's share extension (`ios/App/Share/`, target `SuperPoolsShare`) and Android's `SEND` filter keep what was shared on the phone, `ShareInPlugin` hands it to the site (`src/lib/shareIn.ts`) and `ShareInSheet` sends it to the open pool's chat only when the member presses Send. A member can have the app ask for Face ID, or on Android a fingerprint or face, before it opens (`AppLockPlugin.swift`, `AppLockPlugin.java`, `src/lib/appLock.ts`, `AppLockGate` at the root, §9.88). On release day `VITE_IOS_APP_ID` in `.env.production` (empty until then) turns on Safari's own banner for the app (`storeBanner` in `vite.config.ts`) and the install prompt's App Store offer (`src/lib/storeApp.ts`, §9.118), and `node scripts/landing-app.mjs`, run that day, puts the marketing site's pages in step with the same line (the banner, a footer link, Apple's credit line; §9.191: a test is red while a page and the line disagree, and none of the three is written into a page or a template by hand). The app's version and build number are `app-version.json` (a plain count that goes up by one a build, for both stores, `npm run app:bump`; never a date, and never passed on the `xcodebuild` line, §9.126). A build is one command on the Mac, `scripts/ios-release.sh` (`check`, a plain run that builds and sends nothing, `upload` only when Patrick asks for a build), signed with the App Store Connect key that lives on that Mac and never in the repo (§9.128). What goes into App Store Connect and Google Play (the listing, its pictures, drawn by `scripts/store-screenshots.mjs` from an invented world and never a real league, club or player, and put on the page by `scripts/store-pictures.mjs`, which only looks without `--send`, the age-rating and privacy answers, the reviewer's notes) is `docs/APP-STORE.md`; a change to what the app collects or shows changes it in the same pull request (§9.82). The App Store's search reads the name, the subtitle and the keywords together, so none repeats a word of another, each word is something the app has, and none is a league's trademark; the description says what the keywords name, and Apple locks all four when a version goes to review (§9.183). The reviewer's notes are one file, `docs/app-review-notes.txt`, and go on the page with the build they are true for: `node scripts/store-build.mjs <build>` only looks, `--send` puts the build there and then the notes, only when Patrick asks, and it never reads or writes the reviewer's sign-in (§9.180).
- Fan zone (24 October 2026): `#/fans/<club>` (`src/pages/FanZone.tsx`), the league's club by default
  (`league_rules.info.fan_club`, SaK's EDM, migration 336): nhl-hub's `fan` task brings the club's and every club's numbers,
  roster, prospects, schedule, playoff runs and news, plus the full table, the NHL's tracking (speed, shot locations, zone
  time) and the players' usage, 5-on-5 rates and careers; `fan-history` (six hours in `hub_cache`) brings the franchise from
  the NHL's record books (every season, leaders, best seasons, trophies, the record against every club, captains, coaches,
  managers, the draft). `src/lib/fanZone.ts` ranks 46 measures, grades and writes the recommendations; `src/lib/fanDeep.ts`
  simulates the season (playoff odds), adjusts for luck, splits the record, reads form, the schedule, players, goalies,
  tracking and the history; `fan-office` (three hours in `hub_cache`) brings the goalies in depth (the NHL's tracking of every
  shot by danger and area, every start, five seasons) and the league's goalies and skaters worth a call, read by
  `src/lib/fanOffice.ts` (goals saved against the danger of the shots, who's to blame for the goals against, the plan in
  goal, the market, targets by need, the coaches' calls, the bigger questions); the sections are in `src/components/fan/`;
  settled lore lives in `src/data/clubHistory.ts`. Open to everyone since 25 October 2026: signed out (or signed in with no
  league) `#/fans/*` opens in its own frame (`src/pages/PublicFans.tsx`, players open on NHL.com) with `#/fans` the 32 clubs
  and the league's own calls and board (`FansIndex`), `#/fans/<club>/pulse` the fan pulse anyone can share, print or download
  (`FanPulse`) and `#/fans/about` how it works (`FansAbout`); every club in its own colours (`src/data/clubColors.ts`). The
  fans' voice (migration 337, shared across the platform and keyed by club, 'NHL' for the league): `fan_posts` (ideas,
  questions, insights, facts for the knowledge base, fixes; voted, reported, checked by a platform admin with
  `fan_moderate`), the season's calls in `private.fan_calls` (`fan_call`, answers checked by `_fan_call_ok`, the lists in
  `src/lib/fanLists.ts` kept equal by `fan-voice.test.mjs`), read through `fan_board`, `fan_pulse`, `fan_index` and
  `fan_export` (`src/lib/fanVoice.ts`, `src/components/fan/FanVoice.tsx` and `FanBoard.tsx`); a fan joins with just a name
  (the join function's fan mode, `_fan_join_check`). The app's Worker unfurls `/fans`, `/fans/<club>`, `/fans/<club>/pulse`
  and a shared post with the club's own picture and serves the open data at `/api/fans/<club>` (`worker/fans.ts`); nhl-hub's
  `fan-league` task names the award calls' candidates; superpoolsai.com has the clubs on its home (`#fans`) and
  `landing/fans.html`. Every other league's too (migration 338, 25 October 2026: the NFL, the NBA, the Premier League; the
  code is MIT): `fan_leagues` (a league is a row: key, sport, ESPN path), `fan_clubs` and `fan_athletes` (written by nhl-hub's
  `fan-sport-league` and `fan-sport` tasks from ESPN), every fan function taking `p_league` last (the NHL's by default),
  topics and calls checked by sport; `#/fans/<league>` (`SportFanLeague.tsx`) and `#/fans/<league>/<club>`
  (`SportFanZone.tsx`, its pulse at `/pulse`), read by `src/lib/fanSport.ts` (measures, grade, the season and its spring
  simulated, luck, form, players, the bigger questions), the fans' pieces taking the league from `FanVoiceProvider`; the
  Worker unfurls `/fans/<league>(/<CLUB>)` and serves `/api/fans/<league>(/<CLUB>)`. A zone is pages (later on 25 October
  2026, docs/DEVELOPMENT.md §9.22): the overview, `/analysis`, `/outlook` (the seeds, the first-round opponents, the spring
  round by round, the lines) and `/history` beside `/pulse`, for the NHL (`#/fans/EDM/outlook`) and every other league
  (`#/fans/nfl/KC/history`; `zonePath(league, club, page)`); the other leagues' history comes from nhl-hub's
  `fan-sport-history` (ESPN's tables and postseasons since 2002/2003, each season kept for good as it came and put right on the way out, `_shared/sportSeasons.ts`, §9.151) read by
  `src/lib/fanSportHistory.ts`, with the settled titles before the data in `src/data/leagueTitles.ts`. Sharing is one sheet
  for the whole product (`src/lib/share.ts`, `src/components/ShareSheet.tsx`: the phone's own sheet with the picture, save,
  copy, every network, a QR code); the zones draw share cards on the phone (`src/lib/fanCards.ts`, `zoneShare.ts`: the
  verdict, the outlook, the history, my calls, the pulse) and the Worker unfurls every page with a picture drawn from its
  own numbers through the site's libraries (`worker/fans.ts`, `hubData` in `worker/hub.ts`; `/api/img` hands the NHL's logos
  to the canvas). New UI that shares anything uses `ShareSheet` (or the two `ShareButton`s on it), or `shareOrCopy` for a
  private link (an invite, a seat, a chat photo), never `navigator.share` on its own. A trade or an injury moves the zone the day it happens (later on 25 October 2026, §9.23): nhl-hub's `fan-moves`
  (every club's roster today against who has played for it, every goalie's last three seasons, the injury list from
  `players`; thirty minutes in `hub_cache`, carried in every `fan` answer as `moves`) is priced by `priceMoves` in
  `src/lib/fanDeep.ts` (the crease the roster will dress against the one that played, arrivals, departures and the men
  out, in goals a game, six goals a win) and `outlook` adjusts every club's strength by it; the Moves card (`FanMoves.tsx`)
  and the crease's arrival card show it. New fan-zone analysis that reads a roster reads `moves`, not only the club stats. A zone's data is drawn from the copy last kept on the phone and refreshed behind it (`useKeptHub`, `src/lib/hubKeep.ts`; nhl-hub's `cached` answers a stale copy at once as `refreshing` and rebuilds it after, 7 November 2026, §9.30); new zone data reads through it. The trend (last two weeks, last month) is `src/lib/fanTrend.ts`.
- Rink Duel (`#/rink`, 7 November 2026): thumb air hockey under Play in every NHL fantasy league and every pool with an NHL
  game (`useRinkOn`): the table in `src/lib/rink/physics.ts`, the computer's four levels in `ai.ts`, the screen in
  `src/components/rink/RinkGame.tsx`. Live challenges are realtime broadcasts only (`net.ts`: the lobby `rink:<league>`,
  a card on the challenged phone from `RinkInvites`; a match `rink:<league>:<id>` where the puck belongs to the phone
  whose half it's in). Every finished game is kept (`rink_games`, migration 352, recorded by `rink_record` from the
  challenger's phone or the player's against the computer) and the Standings tab works out each member's totals (goals,
  own goals, goals against), trend, head to head and a chess-style rating that ranks them (`src/lib/rink/stats.ts`,
  `RinkStats`). docs/DEVELOPMENT.md §9.33 and §9.34.
- Rod Hockey (`#/rod`, 8 November 2026): table hockey beside Rink Duel under Play (same `useRinkOn`): six players a side,
  each riding a slot cut in the ice and turning to swing his stick; the thumb runs the one nearest the puck (drag to slide
  him, hold to cradle, flick to shoot, tap to snap), the others drift with the puck. The table in `src/lib/rod/physics.ts`,
  the computer's four levels in `ai.ts`, the screen in `src/components/rod/RodGame.tsx`. A challenge goes over Rink Duel's
  lobby with `game: 'rod'`; a match `rod:<league>:<id>` is run by the challenger's phone, which sends the whole table twenty
  times a second while the other sends its thumb and shots (`src/lib/rod/net.ts`). Every finished game is kept (`rod_games`,
  migration 354, `rod_record`, with shots on goal) and the Standings tab is `RinkStats game="rod"` (shooting and save
  percentages too). docs/DEVELOPMENT.md §9.36.
- Navigation (`src/components/Layout.tsx`): the dock keeps four places (a fantasy league's are Home, Lineup, Chat and NHL centre since 24 October 2026; Players is in More under Your team), Live (the scoreboard, a fantasy league's middle tab with a red dot while a game is on) and More; More and the desktop sidebar list the
  rest under groups (`Tonight`, `Your team`, `The league`, `You`; a pool's `Play`, `Sport centres`, `You`), and nothing
  in the dock repeats in More. A new page joins a group rather than the end of a list. Find anything (⌘K, the sidebar's box, the top of More; `QuickFind`, the matching in `src/lib/quickFind.ts`, §9.111) searches those same lists with a pool's questions, the league's teams, players, the member's pools and the fan zones; in a pool it never reads the store's `players`. A whole question typed there is offered to the voice as its last row (`asksVoice`, §9.117): it is written on the member's private line through `?ask=` and never sent for them.
- A player's card opens in place, app-wide (`src/lib/playerInfo.tsx`, `PlayerInfoProvider` in `main.tsx`): `PlayerRow`'s injury,
  status and news chips and `PlayerTag` (a player named in a sentence) open it over the page, news dot on the News tab.
  New UI that shows a player uses them rather than linking away. The injury report's timeline (expected return, body
  part, IR list, the write-up) is on `players` (migration 152, written by nhl-sync's injury task) and drawn by
  `InjuryReport`.
- Lineups: one place, My Team (`src/pages/MyTeam.tsx`, `#/team` and `#/team/:id`): the Tonight card (a strip of the next two weeks: tap a day to set its lineup right there, saved as that day's plan, 7 November 2026; Best lineup as a
  list of changes, `src/components/lineup/OptimizeSheet.tsx`; What if; warnings with Fix; Sit or start,
  `src/components/SitStart.tsx`) over the tabs Lineup (tapping a player opens the move sheet, every place he can go with who is there, what the move does and what it's worth, best first, and tapping an empty slot lists who can fill it, `src/components/lineup/MoveSheet.tsx`, 6 December 2026; rows are compact on a phone by default, `sak-lineup-compact`; hot and cold over the last two weeks on each row and in a card, `formOf`/`useForm` in `src/lib/lineupKit.ts`; two-tap moves saved through `set_lineup` with an undo,
  `SaveProvider`/`useSave`; IR moves stay on `move_player`, and a player comes off IR any time the roster has room, even once his game has started (that night still counts him as he was at puck drop), from My Team or Daily lineups, migration 309; line badges from nhl-hub's shift charts, `useLines`), Week,
  Daily lineups (`LineupPlanner`), League (every team ranked for a night or a week), Compare, Insights and Stats (any or
  every GM, `TeamCompare`); another team's page opens on Scout & trade with the same views read only. The views are in
  `src/components/lineup/`, the data in `src/lib/lineupKit.ts` (tonight's points from the store's `dayPoints`, `useDayPoints`). Lineup New,
  tried beside it from 5 October, was folded in and retired on 11 October 2026; `#/lineup-new` forwards to `#/team`.
  The live scoreboard (`#/scoreboard`) keeps last night's finals up until two hours before tonight's first puck drop, all
  day when there are no games (`hold` in `src/pages/Scoreboard.tsx`, 13 November 2026); only that page holds, everything
  else follows the league day. On a screen 1340 points or wider the league's chat sits beside it (`SideChat`, `useMedia(ROOMY)` in `src/lib/useMedia.ts`, §9.100; a second column on a big screen is decided in code this way, never hidden with CSS; a pool's home has the same column, §9.108). Its Tonight's points lists every starter team by team, under your night (points, rank, a projected
  finish), the stars of the night, the night's goals by rostered players (scorer, assists, what each was worth, each goal's clip played in place, from the
  NHL's scores feed through nhl-hub, `useNightGoals`) or, without it, a ticker of what just happened, a goal horn for your
  starters, and the race as it
  stands if the night ended now (`src/components/LiveNight.tsx`, all from the store's numbers); Performance has a Weekly review
  (`WeeklyReview`, deterministic suggestions from the trade finder and free agents). Later days save through
  `set_lineup_plans`; plans are readable league-wide (migration 164).
- Imports (SUPERPOOLS item 9): history from Yahoo, ESPN and Fantrax (`*History.tsx` on the League page), scoring from Fantrax
  (the Commish page's scoring editor), rosters from Fantrax, ESPN and Yahoo (`commish_import_rosters`, migration 256; one sheet,
  `src/components/RosterImport.tsx`, a reader per site, the name matching in `src/lib/rosterMatch.ts`; each team written whole,
  everyone on the bench, IR kept). A new site's import reads its public API from the browser; never a server of ours.
- Sport: `src/lib/sport.ts` (`useSport()` from the store): the league's sport as the engine reads it (positions, slots,
  stats, game states, periods), the database's `sports` row with the NHL compiled in. New code that needs a position
  list, a slot rule, a stat label or the league's own name (`sport.words.league`) reads it instead of writing hockey in; the rest moves over one place at a time.
- Brand: `src/lib/brand.ts` (`useBrand()`, `PRODUCT` constants). Names come from
  `leagues.brand`; never hard-code a new league-specific name. A league that hasn't named a prize or its coins gets the product's plain words (`PLAIN`, Supercoins), never SaK's own, and SaK's built tour on League features shows only in the founding league (§9.121). The league's colour (`brand.colors.gold`) themes the
  site through CSS variables (`--color-gold`, `--gold-rgb`, `--gold-hi`...; `applyBrandColors`): draw accents with
  `gold` classes or `rgb(var(--gold-rgb)/…)`, never a literal `#f7c548`. The commissioner edits the brand on the
  Commish page (`commish_set_brand`); the platform opens leagues on `#/platform`, from requests made on the public
  `#/start` page (drawn in the product's own colours, docs/BRAND.md). League by host: `src/lib/host.ts`
  reads the address (`league_by_host`), and the site sends that league as `x-league` on REST requests only (the edge
  functions' CORS doesn't list it).
- Backend: Supabase Postgres (project `quakdkzdafzlhgjvmypg`). Every rule is a SQL function behind
  row-level security; the site calls them with `rpc(...)` from `src/lib/supabase.ts`. Views compute
  standings, daily points, coin balances and money.
- Edge functions in `supabase/functions`: `nhl-sync` (scores, box scores, lineup snapshots, schedule,
  injuries, game-day status, news, projections, auto-lineups and the night's guard, which takes a starter who is out tonight out of every other lineup or bells the GM, and bells a GM on a night none of his goalies starts and a confirmed one is free, `creaseCall`, docs/DEVELOPMENT.md §9.54 and §9.58; tasks via `?task=`; the projections (`_shared/projections.ts`, model 'sak-2') blend this season's games in at 12 a game against the last three seasons' 5/3/2 and run every morning, migration 334; the NHL closed its statistics reports in December 2026, so seasons come from our box scores, what was saved and the clubs' pages, `_shared/nhlSeasons.ts`, and a figure with no source is null, never 0, §9.138; `?task=players` marks a player on no
  NHL roster, with no injury on file and no game in five days, `status` 'unrostered', and the projections give him no
  games, so retired and unsigned players stop showing as pickups, 10 October 2026), `nhl-hub` (NHL centre
  data, cached in `hub_cache`; `?task=sport-news|sport-standings|sport-injuries|sport-leaders&sport=<espn path>` is every
  other sport's centre desk from ESPN, `src/components/SportDesk.tsx`, 10 October 2026; `?task=sport-scores&sport=<espn path>&date=now|YYYY-MM-DD` is the Sports centre's scores, `#/sports` (`src/pages/Sports.tsx`, every other league's scores, news and tables in the app, each view saying how old its numbers are with `Fresh`, 6 December 2026, docs/DEVELOPMENT.md §9.55; since 28 December 2026 a game and a club have pages of their own there (`sport-game`, `sport-team`), golf, F1, tennis and the UFC are `sport-event`, clubs are followed on the phone, and every ESPN answer is read by the pure functions in `_shared/sportsDesk.ts`, §9.143); `?task=lines` works out each club's lines from the NHL's shift charts; `?task=espn` trims one game's ESPN summary into a box score for NFL centre; `?task=fan-sport-league&league=nfl` and `?task=fan-sport&league=nfl&club=KC` are the other leagues' fan zones, 25 October 2026), `garry` (the league voice; the LLM is Grok via xAI, `XAI_API_KEY`; every lineup call he makes, in the 5 pm nudge, the morning column and chat, comes from the shared optimizer through `garry/tonight.ts`, a move the GM can make that gains points, never a count of idle starters; in a prediction pool he speaks as the pool's voice (the morning on days something happens, `poolDaily`, and every Monday, `poolWeekly`) from `pool_scoreboard()` and `pool_ahead()` (the picks that lock before tomorrow and who's still to pick, tonight's games on the pool's events, migration 264); `?task=write` drafts a questions pool's questions from the host's sentence about it (`garry/write.ts`, hosts only, fifteen a day per pool, nothing asked until the host taps Ask in `WriteSheet`, 20 December 2026, docs/DEVELOPMENT.md §9.69; the host can attach a photo of the sheet their group already uses, shrunk on the phone by `src/lib/sheetPhoto.ts`, read by the model and kept nowhere, §9.93); `?task=catchup` writes a member the main room since they last read it, every line pointing at its message (`garry/catchup.ts`, `CatchUpCard` over the chat's feed, four a day each, §9.72; in the iPhone app on a phone with Apple Intelligence the phone's own model writes it instead, `src/lib/catchLocal.ts` and `OnDeviceModelPlugin.swift`, checked by the same `cleanCatchUp`, §9.102); `?dry=1` with the admin key previews a scheduled post and its facts without posting, paying or ringing anyone, 13 and 14 October 2026; a new write in a scheduled task checks `dry()`; when the model gives nothing back, a fantasy league falls back to `garry/answer.ts` and a pool to its own board, `garry/standin.ts`, whose test reads the questions the chat offers (`ASK_POOL`), and a refused account rings the platform's owner once a day, `turnedAway`, §9.160),
  `player-info`, `push` (web push, and the store app through APNs and FCM, `_shared/nativePush.ts`, migration 397's `push_devices`, §9.67; `{status: true}` from a platform admin answers whether Apple and Google take the keys in its secrets, shown on the Platform page's Launch switches, §9.122; a web alert carries the unread count for the installed web app's icon, set by `public/sw.js` and kept true by `src/lib/webBadge.ts`, §9.109), `yahoo`, `join` (with `guest: true` beside `pool` someone new hosts a pool with just a name, `startPoolAsGuest`, the same limits as an email start, and the pool's home asks for the email after, `KeepSeat host`, 15 December 2026, docs/DEVELOPMENT.md §9.65; with the `EMAIL_CODES` secret `on`, the pool, league and invite doors first make the account unconfirmed and have Auth email a 6-digit code, answering `{verify: true}`; the site's `EmailCode` card verifies it and calls the door again signed in, 9 November 2026, docs/DEVELOPMENT.md §9.37; the card is never a `<form>`, since the start page draws it inside its own form, §9.43; every door but `claim` wants a Cloudflare Turnstile token, `turnstile` in the body from `humanField()` in `src/lib/turnstile.ts`, once the `TURNSTILE_SECRET` secret is set, and the site asks for one only when it has the widget's public key, built in as `VITE_TURNSTILE_SITE_KEY` or answered by the function's `{config: true}` from the `TURNSTILE_SITE_KEY` secret (`doorSwitches()`, which the Platform page's Launch switches card also reads; the landing's waitlist comes through the function's `waitlist` door, migration 369; 24 November 2026, §9.49); 4 November 2026; makes a newcomer's account from an invite link and seats them, or with `pool` in the body opens a prediction pool for someone new: `#/new`, migration 153, three a day per address and sixty a day in all, and with `fantasy` a fantasy league for someone new through the same door and limits, `_fantasy_start_new`, migration 347; with `guest` a pool's seat from just a name, an account on `@guest.superpoolsai.com` signed in on that phone, ten a day per connection and three hundred in all, `_guest_join_check`, migration 332, and `claim` lets that guest add an email and password to the same account, `KeepSeat`, `src/lib/guest.ts`; with `fan` a fan
  zone voice from just a name, no seat, five a day per connection and a thousand in all, `_fan_join_check`, migration 337, the
  club in its league since 338; any signed-in account, a fan's included, starts a pool through `pool_start`, migration 349), `soccer-sync` (soccer fixtures and results per competition's
  provider: ESPN's public scoreboard for testing, `espn`, migration 168, or API-Football with `API_FOOTBALL_KEY`;
  `?task=fixtures|live`, platform key only; ESPN's other sports ride it too: the NFL by week, migration 171, each game's quarters with it, and `soccer_ingest` ends by
  settling the prop sheets and squares on its games, migrations 216 and 217; ESPN's
  pre-match lines ride along as `fixtures.detail.odds`, chances only, frozen at kick-off, migration 178; a competition
  with `format` 'series' is a postseason: the NFL's playoffs come in as best-of-1 series through `sport_ingest`, migration
  187; March Madness as 63 single-game series in bracket order, day by day in March only, migration 201; the NBA playoffs as
  fifteen best-of-7 series, seeds from ESPN's standings, mid-April to late June only, migration 220; the NHL and NBA regular seasons night by night, each game in its week from `detail.week1`, `espnDaily`, migration 274, the NBA Cup final, which the standings leave out, kept out of the season, migration 297), `mlb-sync` (baseball's postseason from MLB's
  public Stats API into `series`, `fixtures` and `fixture_periods` through `sport_ingest`, and the Stanley Cup playoffs from
  the NHL's bracket for competitions with provider 'nhl-api', migration 191, with each recent game's score by period from its
  gamecenter landing, `nhlPeriods`, migration 215; platform key only; for testing, a
  licensed feed replaces it, docs/POOL-TYPES.md §8; `sport_ingest` ends by drawing and paying any grid of squares on the
  event, `_squares_tick`, migration 167; a platform admin fixes a game the feed got wrong from the Platform page,
  `platform_game_fix`, and the feed leaves it alone until handed back, migration 206; a pack question that names its series in `feed` bells the pool's host with the answer once the series is decided, and the host still calls it, from the settle panel's one-tap answer, `_pool_feed_nudge` and `pool_feed_answer`, migrations 272 and 273 (`_feed_answer` reads the series' winner, length, a club's fate, the first answered No once the club is out, migration 325, and calls on its games: one game's winner, Game 1's winner taking it, extra innings, migration 321); the hourly pool job, pool-drops, opens
  a pool's automatic prop sheets, `_props_auto`, migration 223). Shared code in `supabase/functions/_shared`.
- Scheduler: pg_cron jobs call the edge functions through pg_net with `_edge_headers(true)` (the anon key plus the
  platform's admin key, read when the job runs); nhl-sync refuses every task without the admin key and Garry its
  scheduled ones (daily, nudge, weekly, moments, draftprep; migration 243, 11 October 2026). The night's recap posts from the half-hourly moments run once every game that night is final (9 am `daily` is its
  backstop; docs/DEVELOPMENT.md §9.39). Garry keeps the league a
  request works for per request (`AsyncLocalStorage`, `runs`), never in a module variable. Job names: nhl-scores
  (gated by `_scores_due()`), nhl-clock (every 20 seconds, gated by `_clock_due()`), nhl-gameday, nhl-injuries, nhl-schedule, season-schedule, nhl-news,
  nhl-players, nhl-players-pregame, nhl-standings, nhl-corrections, nhl-corrections-deep, projections,
  auto-lineups, auto-lineups-late, bestball, guillotine, garry-daily, garry-weekly, garry-nudge, garry-moments (the yearly garry-draftprep is off since migration 357; its post is fired by hand), open-book,
  open-book-season, settle-book, settle-book-season, lifecycle-email (hourly, does nothing while the switch is off), predict, score-predictions, settle-bets, expire-bets, h2h-notes, pool-drops (which also rings the day before a lock and the host of a thin pool, `_pool_lock_eve` and `_pool_fill_nudge`, migration 394), pool-settle, soccer-fixtures, soccer-live (gated by `_soccer_due()`), mlb-live (gated by `_mlb_due()`), mlb-schedule, process-pending (every 10 s), stats-cache, health-check (minutes 5 and 35, off the quarter hour where `_scores_due()` is always true, migration 370), fund-price, cron-history, cost-snapshot,
  cost-watch, platform-monday. A job that does a league's work runs once per active league: in SQL through
  `run_league_jobs(job)` (sets `app.league_id`, one league's failure doesn't stop the others), in an edge function
  through a client with the service key and an `x-league` header (`dbFor(league)` in nhl-sync and Garry).
- Points: the NHL data is shared, the scoring isn't. `player_games.fpts` and `players.proj / last_fp / rank` are
  SaK's numbers kept for old readers; read a league's points through `league_games`, `league_players`,
  `player_season`, `player_windows` (each league's scoring profile, `scoring_profiles`; since migration 244 they read a
  per-profile cache rebuilt by nhl-sync's scores run and the `stats-cache` job, and compute live whenever `stats_gen`
  says a stat moved since, so a new reader never sees stale numbers). A league that takes up weights another league already scores with
  is not scored again; the season is scored on the spot only for weights nobody else scores with (migration 418, docs/DEVELOPMENT.md §9.182). `player_games` also carries the box pool's goal alert
  (`player_games_box_goal`, migration 192): it returns at once when no box pool is open and turns its own errors into
  warnings, so it never holds up a stats write.
- Formats: how a league is won is in `league_rules` (and the `league` view): `format` ('season', SaK's total, or 'h2h'
  weekly matchups on `matchups`), `categories` (null for points; set, it is rotisserie in a season league and weekly
  categories in an h2h one) and `h2h_playoffs` (0, or the bracket's size). Read the tables through `standings` (points),
  `category_standings()`, `h2h_scores()` / `h2h_standings()` / `h2h_bracket()` (worked out on read). Anything that ranks
  teams (payouts, Garry, the Money page) follows the format; SaK's path stays the points table.
- Analytics (migration 241): consented GA4 on the app (`VITE_GA4_ID` in `.env.production`) and landing (`GA4_ID` in
  `landing/site.js`); empty means nothing loads. Consent Mode v2 defaults to denied; a banner loads gtag only after
  Accept (`ConsentBanner`: a sheet at the top of `#/new`; everywhere else part of the page, drawn where the page puts a `ConsentSlot`, the layout's at the top of every page, never floating over a button; hidden while a `Sheet` is open, §9.43). Funnel events `pool_start`, `invite_share`, `join`, `first_call`, `sign_up` (no PII). First-touch UTM/referrer
  on `waitlist` and `private.pool_signups`; a pool started by someone already signed in sends its start link (`sp_last_touch`, the
  last tagged visit in seven days) and first touch through `pool_start_source` into `private.pool_sources` (migration 373,
  attribution convention v1; read by `platform_pool_sources()` and the passcode-gated `mission_control_channels`). `accounts.is_test` (platform-admin `set_account_is_test`).
  `mission_control_counts` for the portfolio Mission Control (passcode hash in `mission_control.counts_passcode`, never
  committed). `platform_week()` (migration 253) is the platform admins' week on the Platform page: pools, people, first calls within fifteen minutes of joining (migration 262), calls, messages, each league's week and when it was last alive; test accounts' calls and chat are left out (migration 268), and a pool counts as started only with a real member in it (269), and every Monday at 12:55 UTC the `platform-monday` job bells each platform admin with the week (`_platform_monday`, migrations 266 and 267). What people open: `usage_daily` (migrations 270, 271), opens and members per page per day with no names, written by `usage_hit` from the layout (`src/lib/usage.ts`), `features.usage` false switches it off, `platform_usage()` on the Platform page. The front door, counted with no cookie or identifier (migration 361): `funnel_hit(step, page, src)` from the landing's every page (`view`) and the start page (`start_open`, `start_go`; `src/lib/funnel.ts`), day totals in `private.funnel_daily`, read with pools started and seats taken through `platform_funnel()` on the Platform page's Front door. Both counters send only from the product's own addresses and never from a browser driven by a script (18 December 2026: the end-to-end tests and local previews had been writing most of the live start-page count), so read `funnel_daily` from 19 December on; a test that watches the counts sets the session key `sp-funnel-test` and answers the request itself. The start page's own steps ride on `start_open` under their own page names (`new-mode`, `new-follow`, `new-kinds`, `new-details`, `new-ready`, each step reached counted once per tab; 15 December 2026), so `start_open` is the page opened only where `page = 'new'`. A visit with a `utm_campaign` also adds one to `private.landing_daily` (whole tag and page, `landing_hit`, migration 388, Planetterrian attribution convention v1 section 4), which the weekly campaign review reads to score house ads. Landing `sitemap.xml`. The legal pages are `#/privacy` (`src/pages/Privacy.tsx`) and `#/terms` (`src/pages/Terms.tsx`, 28 October 2026): both describe what the code does today and change in the same pull request as it; every place an account is made says that joining means agreeing to the terms. The app's Worker serves `robots.txt` and a `sitemap.xml` of the fan zones (`worker/fans.ts`), pointing every superpoolsai.com address at `app.superpoolsai.com`.
- Hosting: the app on Cloudflare (every address; the GitHub Pages copy from `.github/workflows/deploy.yml` stays until
  EXPANSION B5 step 3) as a Worker with its own edge code (`worker/`, Workers Paid since 11 October 2026): `/api/hub`
  caches the sports data at the edge (the site's `hub()` reads it on the product's addresses), `/j/<code>` and
  `/p/<web name>` are link previews with a picture drawn per pool (`/og/...`; a pool invite's asks its first question, from `invite_preview`), `/fans/<club>` the fan zones' (`worker/fans.ts`, with the fans' open data at `/api/fans/<club>`), and invites are shared as `/j/` links
  (`inviteLink` in `src/lib/host.ts`); `/api/live/<league>/<day>` is the league's live room for a game night, a Durable
  Object (`worker/live.ts`) the app joins while a game is on (`LiveRoomProvider`, `useLiveRoom()` in `src/lib/liveRoom.tsx`):
  it reads the night with a member's own sign-in and pushes the scoreboard's data, the night's swings, who's watching and
  reactions, so new game-night UI reads `useLiveRoom()` rather than polling (its card, `LiveRoomCard` on the home page and
  the scoreboard, is a league option: `features.live_room`, on unless switched off on the Commish page, `liveRoomOn()`
  in `src/lib/features.ts`, migration 265; SaK has it off and the room still feeds tonight's points underneath); `/api/live/<league>/draft` is the league's
  draft room (`worker/draft.ts`, `useDraftRoom` in `src/lib/draftRoom.ts`, joined by the store while the draft is on): its
  alarm is the pick clock (it calls `draft_tick` the moment a deadline passes), it pushes every pick, and the store's
  4-second draft poll stands down while it is live; both rooms share `worker/room.ts`. A thread per game is chat channel
  `game:<game id>` (`GameThread` in the game sheet, first when a finished game with talk is opened from the scoreboard; left out of the merged chat feed and
  the chat badge, counted on the scoreboard's game chips instead); a pool's match on the shared fixtures is `game:fx<fixture id>` (`fixtureThread`, `ThreadSheet` and `useChannelCounts` in `GameThread.tsx`), opened from the pool room's chips, pick'em's Talk and the match centre, and a box pool's NHL game keeps `game:<game id>`. `/api/live/<league>/pool/<day>` is a prediction pool's
  room for the day (`worker/pool.ts`, `usePoolRoom` in `src/lib/poolRoom.ts`, `PoolRoomCard` on the pool's home): today's
  games on its events, their scores and members climbing its table, pushed; the rest is the built site. The plan for the edge is `docs/DEVELOPMENT.md` §8.3; the
  Super Pools marketing site (`landing/`, rebuilt 4 November 2026, its README the map: the home `index.html`,
  `fantasy-hockey.html`, `pricing.html`, `changelog.html` (written by `scripts/landing-changelog.mjs` from
  `src/data/changelog.ts`), the four sport pages and the event pages (`nfl-playoff-pools`, `super-bowl-squares`, `super-bowl-prop-sheet`, `march-madness-pools`, `stanley-cup-playoff-pools`; a link to an event before its field is set opens on the league as it stands, `src/lib/comingEvents.ts`, 24 November 2026) written by `scripts/landing/gen_sports.py`, `together.html`,
  `traitors.html`, `love-is-blind.html`, `example-pool.html` and `fans.html`, on `site.css` with `site-sports.css`,
  `site-commish.css` and `site-shows.css`; `vhl.html` (26 November 2026; the Super Hockey League's `shl.html` until 28 November) is the vHL (V Hockey League) concept page, on
  `site-vhl.css` and `vhl.js`, its film under `landing/media/` served in byte ranges by the landing Worker's own code
  (`worker/landing.ts`, which runs first for `/media/*` only); dated copy follows the calendar through `data-from` / `data-until` and
  `LIB_STAGES` in `site.js`; the founding league's record is read live from `proof_counts()`, migration 350, into `[data-proof]`; the privacy note is the app's `#/privacy`) on Cloudflare (zone routes on the apex and www; off Vercel); every
  other `<league>.superpoolsai.com` goes to the app through a wildcard zone route and a proxied `AAAA * 100::` record (live
  since 4 October 2026: `podsquad.superpoolsai.com`). One account, every pool (migration 151): the product's one address is
  `app.superpoolsai.com`; a pool's link is `#/p/<web name>/<page>` there and invites are `#/join/<code>` there (`appLink`,
  `poolLink` in `src/lib/host.ts`); a `<web name>` subdomain forwards to it unless someone is signed in on that address.
  My pools (`#/pools`) reads `my_pools()`; every start goes through `#/new` (a sports pool, a questions pool, or a fantasy
  league of your own with `fantasy_start`, opened in setup and taken live with `commish_go_live`), and a host deletes a
  pool with `pool_delete` (migration 242). A season carries its questions pack (`competitions.pack`: the NBA, the NFL, the NHL's games, the Premier League, MLS and the World Series), so a start on it ticks them beside its games (migrations 299, 300 and 304). A pack question that names its series in `feed` loads with only the clubs still alive (`_pack_market_now`, migration 316). A pack's new questions reach every open pool on it through the hourly pool job
  (`_pool_pack_refresh`, migration 251; a pack question's later closing time reaches every open copy too, migration 258), and an invite's preview carries the pool's next question (migration 252). A pool's pages keep to its own events, `pool_competitions()`
  (`src/lib/poolOwn.ts`): read it rather than every competition when a pool page lists events. Every pool's games share one scoreboard
  (`pool_scoreboard()`, migration 169): a new kind of game adds a branch to `_pool_rows()` and gets the table, movement,
  climb alerts and the main-game crown (`league_rules.crown`) with it. A member's place said on one line (My pools, the widget) is `_pool_place` (migration 415, §9.148), and a game's score is counted in its own words by `src/lib/boardKinds.ts`. The pool's week (migration 402, docs/DEVELOPMENT.md §9.95): `pool_standing_days` keeps each member's place as each day begins and `pool_week()` reads the last seven days; `weekStory` (`src/lib/poolWeek.ts`) is the one rule the home's card (`PoolWeekCard` in `src/components/WeekCard.tsx`) and the shared picture both draw from; a fantasy league played for the season's points has the same card on its home from numbers it already keeps (`leagueWeekStory`, `src/lib/leagueWeek.ts`, §9.98), and a head-to-head league its last finished week of matchups (`h2hWeekStory`, §9.101). A GM back after thirty-six hours opens a fantasy league's home on "While you were away" (`AwayCard`, `awayStory` in `src/lib/awayCalc.ts`, the last visit kept on the device by `useSeenStamp`, §9.103): worked out from the league's own numbers, never written by a model; a pool's home has the same card (`PoolAwayCard`, `poolAwayStory`, §9.105) from what the home already reads, with the member's last place kept on the device. With a lock or a closing question near and someone else still missing, the pool's hero offers Remind the group (`remindText` in `src/lib/poolRemind.ts`, §9.106): a message the member sends to the group chat themselves through `ShareSheet`; the product posts nothing. While two to four people are in, `PoolCrew` (§9.139) sits under the hero for every member: who is in by name, and the message that says so. A host prints the NFL bracket with the pool's code on it at `#/bracket-sheet` (§9.140); the free one on the landing carries the teams once `sheetField` (`worker/picture.ts`) can vouch for them. Whoever scans it is met by the calendar reminder first (`PlayoffsComing`, §9.141), whose link is the invite they came in by (`wayBack()`). Weekly pick'em (migration 170) is the first kind on
  `fixtures`: any competition whose matches come in rounds (against the spread with each pick keeping its line, a
  tiebreaker on each round's last game and a forgotten pick taking the favourite are options, migrations 283 to 289); last one standing (one to three lives, migration 288) runs on the same competitions in the
  sport's words (migration 173, `pool_game_start('survivor', ...)`); it and Call the score are `pool_games` kinds ('survivor',
  'score', migrations 203 and 204), read through the `pool_survivors` / `pool_predictors` views and their pick views, and `#/centre/<competition>` is their centre
  (`src/pages/RoundCentre.tsx`: NFL centre, Match centre); a pool's own result on a match (the host's, in
  `pool_result_overrides`, read through `_pool_fixture`) settles every game on it (migration 177); the bracket
  (migration 185) is a kind on `series`, its tree read from each round's order (`_bracket_tree`), the NFL's from its wild card round reseeded, seeds from `nfl_seeds_set` (migrations 375 and 376); the prop sheet (migration 208)
  is a kind on one postseason game, eight calls settled from the score and the score by period (`_props_tick`, run by `sport_ingest`); the daily streak (migration 231) is a kind on any event's games, one winner a day, the longest run of right picks winning (`_streak_table`, read from `_pool_fixture`); the sweepstake (migration 236) deals an event's clubs from the hat (`rules.deal`, `_sweep_tick`); win totals (migration 297) is over or under on each club's season wins, lines from the competition's `detail.win_lines` (BPI) or the host, decided once they can't change (`_wins_clubs`, `_wins_tick`); the start page and the host's desk list events through
  `pool_event_list()` (`pool_events()` stays for older copies of the site). The box pool (migration 188) is the first kind on nhl-sync's own `games` and
  `player_games` (competition `nhl-2026`, format 'players'): one player a box, its boxes kept in the game's rules; on an NHL series competition
  it runs all through the playoffs (migration 202, `_box_team_games`). Decided (3 October 2026): both move to **Cloudflare** (free for commercial
  use, DNS already on Cloudflare, wildcard subdomains for league by host); never plan new work on Vercel. Built as
  Workers serving static assets (`wrangler.jsonc`, `landing/wrangler.jsonc`; Pages can't take a wildcard), deployed by
  `.github/workflows/cloudflare.yml` (the secrets are set; SaK's address there is `sak.superpoolsai.com`). The
  move is in `docs/EXPANSION.md`.

## Time and the league day

Everything league-facing runs on Eastern time. The "league day" stays on the previous date until that
night's last game is final (6 am ET backstop): SQL `today_et()` / `_league_day()`, site `etToday()` and
`leagueDay` from the store, edge functions `leagueToday()`. Use these, never the calendar date, for
anything that decides which day a game or a lineup belongs to.

## Commands

```
npm run typecheck          # tsc -b
npm run build              # tsc -b && vite build
npm run test:db            # full database flow test against a local Postgres (see below)
npm run test:nhl           # scoring/stat parsing tests
npm run test:live          # the live room (worker/live.ts) under wrangler dev against a stand-in database
npx vite preview --port 4174 --strictPort   # serve dist/ for browser checks
node scripts/app-demo.mjs ios POND "/,/team"   # after app:sync: the store app in a simulator on a made-up league, nobody signed in
```

Local database for `test:db`: a plain Postgres 16 on a Unix socket, `PGHOST=/tmp PGPORT=5433
PGUSER=postgres bash supabase/tests/run.sh`. The runner applies every migration in order (files whose name
contains `_cron` are skipped: pg_cron is not available locally) and then `supabase/tests/flow.sql`, which
drafts, sets lineups, scores, trades and settles a whole flow, then `supabase/tests/tenancy.sql`, the tenancy
guardrails. Success prints `database flow test passed`.
Note: psql `:vars` do not interpolate inside `DO` blocks; use `set_config` / `current_setting`.

Deno check for edge functions: copy the function folder plus `_shared` to a scratch dir and run
`deno check <entry>` (`npx -y deno@2`; set `DENO_CERT` to the proxy CA bundle when behind a proxy).

CI: `.github/workflows/test.yml` runs the build, `test:nhl`, `test:live`, the end-to-end journeys and the whole `test:db` (Postgres 16 service) on every
pull request and push to `main`. A red run is a red PR: fix it before anything else.

## Migrations and deploys

Database changes are made directly on the live project. Two routes:

- `scripts/db.sh` (Supabase's Management API, with `SUPABASE_ACCESS_TOKEN` from the cloud environment's settings):
  `scripts/db.sh migrate <file>` applies a migration and records it; `scripts/db.sh query "<sql>"` runs a statement.
  This is the route for any migration with `drop` or `delete` in it, functions included.
- The Supabase connector (`execute_sql`, `apply_migration`) for reads and for SQL with no `drop` or `delete`. The
  connector holds any statement containing either word (even a `delete` inside a function body, even on a temp
  table) for a confirmation a cloud session can't give, whatever the tool permissions say; the call times out after
  60 s with nothing applied. Checked 3 October 2026 with the tools set to allowed.

Every change goes out in this order, and the pull request says which steps are done:

1. Write `supabase/migrations/20261005000NNN_name.sql` (next number after the highest; cron changes in their own
   `*_cron*` file). Make it safe to run twice (`create or replace`, `if not exists`, guarded `do` blocks).
2. `npm run test:db` green locally, with a two-league section for anything league-facing.
3. Check live first: fingerprint every function the migration replaces, live and local, and compare
   (`md5(btrim(regexp_replace(regexp_replace(prosrc, '--[^\n]*', '', 'g'), '\s+', ' ', 'g')))` per `proname`); a
   difference means live has something the repo doesn't: stop and reconcile. For a change to numbers GMs see,
   prove with a read-only query on live that the new path reproduces today's numbers.
4. Apply (`scripts/db.sh migrate`, or `apply_migration` with the file's name part), then verify: fingerprints match the repo,
   `supabase_migrations.schema_migrations` has the row, the numbers SaK sees are unchanged, Postgres logs clean.
5. Deploy the edge functions that changed (below).
6. Merge the pull request last. A pull request whose migration is not live and verified never merges: the site
   and the functions deploy from `main` and would read objects that don't exist yet.

Every pull request is safe to merge the moment it is opened, even as a draft: Patrick may merge any open pull
request. Code that needs SQL not yet live stays out of it (on the branch, unpushed, or in a later pull request
opened once the SQL is live). PR #74 broke the live site for this reason (its site change read views whose SQL
wasn't applied); #75 was the hotfix.

- Destroying league data (deleting rows GMs made, dropping a table or a column that holds data) needs Patrick's
  yes in the chat first, every time. Dropping functions, policies or triggers, and housekeeping deletes the tests
  cover, are ordinary migrations.
- After a connector timeout, check the live state before anything else: a timed-out call may have applied nothing,
  or everything up to the held statement. Without `SUPABASE_ACCESS_TOKEN` in the environment the fallback is a
  paste file in the scratchpad (the migrations, then the `schema_migrations` rows, then a one-line check), dry-run
  twice on a clean copy of the pre-change schema, sent to Patrick for the SQL editor.
- Retire an old function signature with `alter function ... rename to ..._before_x` plus a revoke when a
  `drop function` would break callers mid-deploy.
- Edge functions: `.github/workflows/functions.yml` deploys every function on merge to `main` once the
  `SUPABASE_ACCESS_TOKEN` GitHub Actions secret exists (it does: soccer-sync v6 came from the workflow). For a change
  that can't wait for a merge, run the workflow's own command from a session with `SUPABASE_ACCESS_TOKEN`:
  `npx -y supabase@2 functions deploy <fn> --project-ref quakdkzdafzlhgjvmypg --use-api` (exact files, JWT verification
  kept on; 8 October 2026). Otherwise deploy with the connector's `deploy_edge_function`, sending the full contents of `<fn>/index.ts` and every
  `_shared/*.ts` it imports, then compare the deployed files with the repo. Pitfall: a literal `\uXXXX` in source
  is decoded once more by that deploy path; send it as `\\u005cuXXXX`.
- The site deploys itself on merge to `main`.

## Conventions

- SaK is the test and development platform for Super Pools. Anything built for the SaK Superleague is, by
  default, a Super Pools feature or a per-league customization for every league (reads its league's rules and
  brand, keyed by `league_id`), unless Patrick says otherwise for that feature.
- Branch and PR flow: work on the designated `claude/...` branch, commit with Patrick's name and email,
  push, open a draft PR against `main`, subscribe to it, schedule a self check-in, and fast-forward the
  branch to `main` after the merge. No model identifiers in commits or PR text.
- Tenancy: a new league table gets `league_id`, the `_stamp_league` trigger and policies bound to
  `current_league_id()` in the same migration; a new security-definer RPC that takes an id calls
  `_in_league(table, id)` first; a new view is `security_invoker`. `tenancy.sql` fails the test otherwise.
  The service key (Garry, the edge functions) skips row-level security, so a view that ranks, counts or lists across
  teams filters `league_id = current_league_id()` itself (migration 96: the sign-in list and the standings).
- The platform admin key (`private.app_keys`, name `admin`) goes in the `x-admin-key` header for Garry's
  commissioner tasks (keepers, learn, evolve, assess, probe); the public anon key alone is refused. Never put it
  in the site or the repo.
- Comments explain the league rule or the reason, in plain language, in the voice of the existing code.
- UI copy is hockey-league plain English, phone-first (390 px wide) and checked with a screenshot before
  a PR (Playwright with the pre-installed Chromium; sign in as a test team, never as a real GM).
- Every feature is built in the most beautiful, visually appealing way we can (Patrick's standing rule): it looks like a
  premium sports app, fits a small phone (check 360 and 390 px, 402 and 440, and the folding iPhone closed: 466 x 678 with 84 kept clear at the right) without cutting off what a GM needs, wraps rather than
  truncates key facts, and uses the league's brand and the existing card, chip and colour language. A plain or cramped
  first version is not done.
- Garry posts to league chat only when Patrick asks. Bot posts are `messages` rows with `kind='bot'` and
  `meta.bot='garry'`.
- Never modify real GMs' rosters, lineups, plans, bets or coins unless asked. Browser checks against
  production are view-only.
- Running costs: every paid outside call (today xAI, for Garry; the X feed is off since 23 October 2026, nhl-hub's `x` task
  answers empty unless the `X_FEED` secret is `on`) records its price with
  `meter_cost(league, source, feature, ...)` from the edge function (service role only), tagged with the feature
  (`garry.<task>`, `hub.x_feed`) and the league it served (0 = shared by every league). A new paid call does the same,
  or the dashboard (`#/costs`, platform admins in `ops.platform_admins` only) won't see it. Fixed bills are edited on
  that page. The ledger lives in schema `ops`, which the API doesn't serve.
- Error reports (18 December 2026): `src/lib/errors.ts` loads Sentry (`VITE_SENTRY_DSN` in `.env.production`, a public key; empty means nothing loads) only on the product's own addresses and never in a scripted browser. It sends unhandled errors and what the error screen catches, with no user, cookie, header, typed text or breadcrumb, and only the first part of the page address (`safePage`). New code that reports an error calls `reportError`; anything more sent to Sentry changes `#/privacy` in the same pull request.
- Never commit credentials. Secrets live in Supabase function secrets and GitHub Actions secrets. The test
  team's login is kept out of the repo.
- Sign-in is email and password (GMs' own emails, set by the commissioner on the Commish page; open sign-up is off). On the product's own address, a phone nobody has signed in on opens on a welcome first (start a pool with a name, paste an invite, the fan zones; `src/pages/Login.tsx`, `inviteCode`, §9.116) with the form under it; a league's own address and a returning member get the form.
  Google and Apple sign-in is built and dark (20 December 2026, docs/DEVELOPMENT.md §9.73): `OAuthButtons` shows whichever
  provider Supabase Auth has switched on, and the provider's return is taken out of the address by `src/lib/oauthReturn.ts`
  before the client exists; nothing else may read `location.hash` ahead of `src/lib/supabase.ts`. Inside the iPhone app Apple is the
  phone's own sheet (`AppleSignInPlugin.swift`, `src/lib/appleNative.ts`, §9.80), signed in with `signInWithIdToken`.
  Passkeys are built and dark the same way (§9.85): `src/lib/passkeys.ts`, `PasskeyButton` on the sign-in page and `PasskeyCard` on
  Profile show once Supabase Auth has passkeys on (relying party `superpoolsai.com`), on the web only.
  Inside the store app the bot check runs in a framed page of ours (`public/human.html`, `framedToken` in
  `src/lib/turnstile.ts`, §9.86): Turnstile won't run at the app's own address, so a new door asks `humanField()` as before.
  Auth email (the 6-digit password reset code) goes through Resend's SMTP from no-reply@superpoolsai.com; the key lives
  only in Supabase's SMTP settings. superpoolsai.com's DNS is on Cloudflare.
- Money and a league fund are per-league options (`league_rules.features`: `money`, `fund`), never requirements: SQL checks
  `league_has()` / `_feature()`, the site `hasFeature()` (`src/lib/features.ts`). SaK has both; a new league neither. Best ball (`features.bestball`, migration 276, points leagues only) re-slots each finished night's snapshots to the best lineup through the hourly `bestball` job, from `info.bestball_from`; every score reads the snapshots as before. The guillotine (`features.guillotine`, migration 278, points leagues played for the season total) cuts each week's fewest points on Monday through the hourly `guillotine` job (`guillotine_cuts`, `_guillotine_tick`); a cut team's roster and trade moves are refused by `_not_cut()`; a new roster or trade function calls it after `_gm_only()`.
- Expand, then contract: add the new path beside the old, move the readers, prove the numbers match, retire the
  old path in a later change (the debt list is in `docs/DEVELOPMENT.md`).
- The product learns: a new prediction or grade (projection, trade or draft grade, odds, a Garry pick, a pool's pick
  split at kick-off, migration 174, and on a streak's games too, 235, and on a series at its first game, 205, and on each prop call, 210; a member's chance to win, 175) is written to the prediction log once it exists and scored when the result is in; a league's history lives in the
  database, never in code. See `docs/DEVELOPMENT.md` section 4.
- Every `update` and `delete` in a function has a `where` (`where true` when every row is meant): the site's API
  connections load Postgres's safeupdate guard, which refuses one without, even through a view that already filters
  by league, while this repo's test database and pg_cron don't load it. Trade approval broke this way (migration 360);
  `supabase/tests/security.sql` checks every function.
- Ask for the league day once: `(select today_et())` in a view or a query that reads many rows, never a bare
  `today_et()` in a filter or an aggregate (it reads the night's games each time it is called; `player_season_live` spent
  3.4 seconds on it until migration 364). A reading rule (a `select` policy) asks who is reading the same way,
  `(select my_team())` beside `(select current_league_id())`, never a bare `my_team()` (migration 404: the chat badge's
  read, on every page, went from 62 ms to 6). And a trigger on shared sports data (`fixtures`, `series`, `player_games`,
  `pool_games`) that only logs or alerts turns its own errors into warnings, so one pool can't stop a feed.
- Realtime channels are going private (migration 368, docs/DEVELOPMENT.md §9.48, three steps): who may join a topic is
  `_rt_topic_ok`; a new broadcast or presence channel for a league is named `<kind>:<league id>[:<id>]` and its kind is
  added there in the same migration.
- Flow-test sections end signed out (`reset role` and an empty `request.jwt.claim.sub`), so the next section
  doesn't run as another league's GM.
- Deleting an account (migration 371, docs/DEVELOPMENT.md §9.52): `account_delete` removes the person and what they wrote
  and leaves their seats nameless (a fantasy team open for a new GM, a pool seat as "Former member"); what they host
  passes to a co-host or the first to join. A new table that holds a person's own data joins it in the same migration.
- A pool's calendar address (migration 401, docs/DEVELOPMENT.md §9.89): `/cal/<token>.ics` on the app's Worker
  (`worker/calendar.ts`) is read by a member's calendar app with no sign-in, so `calendar_feed` answers only dates and
  titles; anything added to it must be safe for whoever holds the address, and changes `#/privacy` in the same pull request.
  A one-off reminder goes out from the Worker too (`/cal/coming/…`, `deliverFrom`, §9.142): iPhone Chrome and apps' own
  browsers open no calendar file a page made. A link in a message often opens in such a browser (`src/lib/inApp.ts`): no share
  sheet, clipboard or printing, and storage of its own.
- The widget's own address (migration 403, docs/DEVELOPMENT.md §9.99): `/api/glance/<token>` on the app's Worker
  (`worker/glance.ts`) is read by the iPhone's widget and Siri with no sign-in, so `glance_feed` answers only the seat's
  own place, score, next deadline and tonight's heads-up; the words are written by `src/lib/glanceCalc.ts` for the app
  and the Worker alike. Anything added to it must be safe for whoever holds the address, and changes `#/privacy` in the
  same pull request.
- Reminder emails (lifecycle email, migrations 395 and 396, docs/LIFECYCLE-EMAIL.md; the studio's pattern is
  planetterrian.com docs/lifecycle-email.md): `lifecycle_plan()` claims a row in `private.lifecycle_sends` for everyone due
  a step (picks about to lock, a host's pool under three, no first call), the `lifecycle` edge function writes the email
  (`_shared/lifecycleCopy.ts`), sends through Resend's API and marks it; `/u` on the app's Worker is the unsubscribe page.
  The switch is `off` until Patrick turns it on the Platform page (off, dry run, on, and a tick per step). Every step is
  factual and about a pool the person is in; a step that asks for a return for its own sake needs consent on record and
  isn't built. A new step follows "Adding a step" in that doc; the copy never uses a wagering word (a test holds it).
- Keep the docs true in the same pull request as the change: `docs/SUPERPOOLS.md`, `docs/EXPANSION.md`, this file.

## Team ids (SaK, league 1)

1 Patrick (commish), 2 Terry, 3 Jason, 4 Craig, 5 Trystan, 6 Panagiotis, 7 Todd, 8 Darin, 9 Dan Perra
(spectator).

## Where the plan lives

`docs/DEVELOPMENT.md` holds the order of work from here and the method; `docs/SUPERPOOLS.md` holds the product
plan and its ordered list; update both when a step lands.
`docs/REVIEW-2026-09.md` holds the resource-use and security baseline; update the numbers when they change.
