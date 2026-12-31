# The store listing: what to type into App Store Connect and Google Play

Written 20 December 2026, text updated 23 December, with a build in TestFlight and nothing submitted yet. This is the copy and the answers for
the first submission, each answer drawn from what the code does today. When the code changes what the app collects or
shows, the answer here changes in the same pull request (as `#/privacy` does). Apple's pages move, so the sizes and
the questionnaire were read from Apple's help on the day and are worth one more look on the day of submission.

**To submit, follow `docs/SUBMIT.md`**: the steps left, in order, with the text to paste. This file is why each answer is
what it is.

## 1. The listing (Apple's limits in brackets)

- **Name** (30): `Super Pools`
- **Subtitle** (30, 27 used): `Brackets, Squares & Pick'em`. On the page since 30 December 2026 in place of `Pools for your group chat`, which
  said "Pools" a second time and named nothing a person types into the App Store's search (docs/DEVELOPMENT.md §9.183). The promise is
  still the first picture's line and the website's headline.
- **Promotional text** (170, changeable without review): `Football playoff brackets open the night of January 10.
  Start your pool now and send one link: friends join with just a name. Free, played in Supercoins, never money.`
  After 16 January: `Start a pool in a minute: pick'em, brackets, squares, survivor, or your own questions about
  anything. Free, played in Supercoins, never money.`
- **Keywords** (100, exactly 100 used): `football,pickem,survivor,hockey,fantasy,playoff,bowl,picks,office,confidence,ballot,basketball,draft`
  (typed on one line, no line break; on the page since 30 December 2026). Apple reads the name, the subtitle and the keywords together, so no
  word of the first two is said again here, bar `pickem`, which is how Pick'em is typed. Each word is something the app has, in the words the
  app itself uses: none is a betting word (`plain`, §9.174), which is why `props` is not there. No league's trademark is in it: Apple turns
  keywords down for that. `supabase/tests/store-words.test.mjs` holds all of this.
- **Category**: Sports. Second: Entertainment.
- **Support URL**: `https://superpoolsai.com` (the Help button is on every page). **Marketing URL**: the same.
  **Privacy policy URL**: `https://superpoolsai.com/privacy`.
- **Copyright**: `2026 Planetterrian Ventures`
- **Price**: free. No in-app purchases: nothing is sold in the app.

**Description** (4,000, 2,499 used; on the page since 30 December 2026):

```
Super Pools is where your group runs its pools: the playoff bracket, the football pick'em, the squares for the big
game, the hockey league, and the questions only your crowd would ask about awards night or the season finale.

START IN A MINUTE
Pick a sport or a show, choose the games you want, and send one link to the group chat. Friends join a pool with
just a name, and a whole office can join from the same Wi-Fi. Or tell the pool's host what your pool is about and
it writes the questions for you.

THE PLAYOFF BRACKET
Start the pool now and add the bracket the night the field is set: same people, same table. Everyone picks the
winners through to the final before the first game. Later rounds are worth more. Leave yours half done and it is
still there on your phone when you come back.

SQUARES THAT COME ALIVE ON GAME DAY
Claim your squares and watch the digits turn over when they are drawn. While a football, hockey or baseball game is
on, the grid shows whose square is in front and whose the next score would land on. Share the whole grid as a
picture.

EVERY KIND OF POOL
Weekly pick'em, with confidence points if you like. Brackets. Squares. Survivor, where the last one standing wins.
Call the score. Question sheets for the big game. Daily streaks. Win totals. Team draws. And question pools about
anything, settled by the host: an awards-night ballot, a season finale, whatever your crowd argues about.

Football, basketball, hockey, baseball and soccer.

A FULL FANTASY HOCKEY LEAGUE
Keeper leagues with a live draft room, daily lineups with a best-lineup helper, trades with a league vote, head to
head or season points, and a scoreboard that moves with every goal. On game night your points and place are live on
the Lock Screen and in the Dynamic Island.

ON YOUR PHONE
A widget for your place and your next deadline. Ask Siri where you stand. Alerts with buttons, and a switch for
each kind so only what you want rings. Your pool's deadlines in your own calendar. Face ID to open the app, if you
want it.

ONE CHAT FOR THE WHOLE POOL
Talk, trades and results in one feed, a thread for every game, and a catch-up that tells you what you missed.

FREE, AND NEVER MONEY
Pools are played in Supercoins. They are a score: they can't be bought or sold, and Super Pools gives no prizes.

The voice in your chat and the question writer are AI. The app asks before anything you write goes to it.

Super Pools is not affiliated with the NFL, the NHL or any other league, team or event.
```

## 2. Age rating: the questionnaire

Apple works the rating out from the answers; these are the honest ones.

| Question | Answer | Why |
| --- | --- | --- |
| Messaging and Chat | Yes | Every pool has a chat, with private lines and photos. |
| User-Generated Content | Yes | The lounges and the fan zones are read across pools. |
| Advertising | No | None in the app. |
| Unrestricted Web Access | No | The app has no browser of its own. |
| Parental Controls, Age Assurance | No | Neither is built. The terms ask for 13 and over (14 in Quebec). |
| Contests | Frequent | A pool is a ranking among friends, and pools are what the app is for. |
| Shared Location, Dating and Relationships (new in November 2026) | No | The app never asks where anyone is, and it isn't for meeting people. |
| Gambling | No | Nothing is staked, bought or paid out in money. |
| Simulated Gambling | **Frequent** (see section 6) | A pool's questions are called by staking Supercoins at moving prices, and a fantasy league has challenges in coins. Apple's definition is "betting or wagering without using real money", and that is what it is whatever the app calls it. It is a main part of the app, not an aside, so the truthful level is Frequent, and Apple's rating for that is 18+ (checked 22 December 2026). |
| Everything else (violence, mature themes, medical, alcohol...) | None | |

## 3. App Privacy (the "nutrition label")

Tracking: **No**. Nothing is shared with a data broker or used to follow anyone across other companies' apps. Google
Analytics never loads inside the app (`src/lib/analytics.ts`).

| Data type | Collected | Linked to the person | Purpose | Where in the code |
| --- | --- | --- | --- | --- |
| Email address | Yes (not for a guest who joins with a name) | Yes | App functionality | Supabase Auth |
| Name | Yes (the name on a seat) | Yes | App functionality | `teams` |
| Photos | Yes, only ones a member posts. A host's photo of their sheet for the question writer is read by the model and not kept | Yes | App functionality | the `chat` bucket; `garry?task=write` |
| Emails or text messages | Yes: private messages between two members | Yes | App functionality | `messages`, `dm:` channels |
| Other user content | Yes: messages, picks, lineups, posts | Yes | App functionality | `messages`, the pool tables |
| User ID | Yes | Yes | App functionality | the account id |
| Device ID | Yes: the tokens Apple gives the phone for alerts, for the Lock Screen card and for starting one | Yes | App functionality | `push_devices`, `live_activities`, `live_starts` |
| Product interaction | Yes: a count of pages opened per day, with no name on it | No | Analytics | `usage_daily` |
| Crash data | Yes | No | App functionality | Sentry, `src/lib/errors.ts` |

The same nine answers are in the app's own privacy manifest (`ios/App/App/PrivacyInfo.xcprivacy`); change both together.
What a member writes in a pool's chat is also sent to xAI, which writes the voice's replies: it is still "other user
content, app functionality" on the label. The app asks first (§9.130), and what somebody writes after a no is never sent there (§9.164).

Not collected: location, contacts, health, financial or payment details, browsing or search history, purchases,
advertising data, audio. The camera and the photo library are opened only when a member adds a photo to the chat or
saves a share card. Something shared to Super Pools from another app (a picture, a link, some words; the share
extension, docs/DEVELOPMENT.md §9.96, in builds after 1.0 (202612210512)) stays on the phone until the member sends it to
a chat, where it is a photo or a message like any other, or puts it aside.

The catch-up written on the phone (docs/DEVELOPMENT.md §9.102, in builds after 1.0 (202612210512)) collects nothing:
on an iPhone or iPad with Apple Intelligence the chat's "What did I miss?" is written by Apple's on-device model from
messages the member can already read, and nothing leaves the phone. Without the model the server writes it, as the
label already covers (other user content, app functionality).

The widget's own address (docs/DEVELOPMENT.md §9.99, in builds after 1.0 (202612210512)) collects nothing new: the app
keeps a private address for the member's seat on the phone, and the widget and Siri read from it the few words they
show (the pool's name, the member's place and score, the next deadline, a heads-up for tonight). The label stays as it
is.

"Open a pool" in Siri, Spotlight and Shortcuts (§9.107, in builds after 1.0 (202612210512)) keeps the names of the
member's own leagues and pools on the phone and sends them nowhere. The label stays as it is.

The first screen (§9.116, in builds after 1.0 (202612210512)): someone who has never signed in on the phone sees what
the app is, Start a pool (a name is enough), a box to paste an invite, and the fan zones, which open with no account;
the sign-in form is under them. A member who has signed in on the phone before gets the form first. Nothing new is
collected, and the reviewer's note about starting a pool from the first screen holds for both.

On the day the app is released (§9.118, §9.191): set `VITE_IOS_APP_ID=6849899137` in `.env.production`, run
`node scripts/landing-app.mjs`, and merge the line with the pages the command changed. Safari then shows its own banner
for the app on every page of the site and of the marketing site, the install prompt offers the App Store on an iPhone,
and the marketing site's footer links to the app with Apple's credit line under it. A member who joined with just a name has to add an email in
the browser before the app can sign them in; the prompt and the welcome say so (§9.118).

## 4. Notes for the reviewer (the "App Review Information" box)

The notes are one text, `docs/app-review-notes.txt`: 3,606 of the 4,000 characters the box takes, each paragraph on one line, so it goes in as it
is. They say what the reviewer will find in the build: how to get in, where the demo account's three sample places are and how to move between
them, what is expected before the playoffs' teams are known, what Supercoins are,
how clubs and players are shown, chat safety, the AI, deleting an account, and the features only the app has. So a change to what the app shows or
collects changes the file in the same pull request, and the notes go on the page with the build they are true for.

**Putting a build and its notes on the page.** `node scripts/store-build.mjs <build>` says which build the page carries, which ones Apple holds for
the version and whether the notes on the page are the file's (by their length and a mark of their contents; `--show` prints the page's own), and
changes nothing. With `--send` it puts that build on the page, reads it back, and only then puts the notes there, and only when Patrick asks. A build
Apple is still reading, has refused or has let expire doesn't go, and neither do notes written for it. It uses the App Store Connect key on the Mac
that builds (§9.128), leaves alone a version that is with Apple, and submits nothing. The reviewer's sign-in sits in the same box as the notes: the
script asks Apple for the notes alone and writes the notes alone, so the sign-in is never read, printed or changed. Run it from the commit the build
was made from, or a later one that changed nothing the notes speak of. `supabase/tests/store-build.test.mjs` runs it against a stand-in with Apple's
rules ([the build](https://developer.apple.com/documentation/appstoreconnectapi/patch-v1-appstoreversions-_id_-relationships-build),
[the notes](https://developer.apple.com/documentation/appstoreconnectapi/patch-v1-appstorereviewdetails-_id_)) and holds the file to the box's size. It first ran on the real page on 30 December 2026, for build 14,
and again on 31 December for build 15 (docs/DEVELOPMENT.md §9.180).

The native features line is for 1.0.1 (5) and later, which carry the share extension, the on-phone catch-up (§9.102) and the
widget's own address (§9.99). From §9.107 the reviewer can also say "Open Oscars Night in Super Pools" to open a pool by name.

The rest of the box is Patrick's and is typed on the page: the contact, the **demo account** in a seeded pool and league (never a real GM's
seat; its password goes in App Store Connect, never here), and a short screen recording of the Live Activity, since a reviewer won't wait for a
game night. What is still to do before submitting is `docs/SUBMIT.md`.

## 5. Screenshots

Apple takes one to ten per size, PNG or JPEG with no transparency. Sizes to make: iPhone 1206 x 2622 (the 6.3 inch
size App Store Connect's iPhone slot takes since December 2026; 1320 x 2868 is refused there) and iPad 2064 x 2752 (required because the app runs on
iPad). Only the first three show in search, so the order matters.

**Drawn again in the app's new look, 28 December 2026.** Nine of each size, numbered in the order they go in:

| | Headline | The screen, and what is lifted out of it |
|---|---|---|
| 1 | Pools for your group chat | A pool's home on a football night: a game on now |
| 2 | Every winner to the final | A playoff bracket: your champion |
| 3 | Squares that come alive | The grid with a game on: whose square the next score lands on |
| 4 | Call it before your friends do | A question, its chances and how they moved: one answer |
| 5 | Who's on top right now | The table: your own row |
| 6 | One chat for everyone | The chat: a message and what it got |
| 7 | Questions written for you | The AI's draft for an awards night: one question |
| 8 | A full fantasy hockey league | The lineup page with games on: Best lineup |
| 9 | The season race as it happens | The live scoreboard: your own row, just into first |

`npm run build && node scripts/store-screenshots.mjs <folder>` draws all eighteen in under a minute. A Mac with Chrome on it puts
`CHANNEL=chrome` in front and needs nothing else; one without needs `npx playwright install chromium` once. `... <folder> home,squares`
draws some of them, `DEVICE=ipad` one size, `RAW=1` keeps the bare screens too. A page that changes is photographed again the same way.

- **Everything in them is made up** (`scripts/store/world.mjs`): two pools, a hockey league, every person, club, player and film,
  and the clubs' emblems are our own drawings in other colours. Never a real league, event, club or player in a listing's pictures:
  an event's name invites a trademark question, and Apple asks for invented account details (2.3.9). No prices.
- **The screens are the app's own** (2.3.3 asks for the app in use, and allows words over it). The script opens the built site at the
  product's address with every answer made up, signs in to nothing and refuses every other address. The dock is left out because
  the picture's edge would cut it, and the top bar is solid because the browser that takes them leaves sharp what a phone blurs.
- **The frame** (`scripts/store/poster.mjs`): two lines of headline, six words at most, a sentence, and a plain phone or tablet, never
  Apple's own product art. One part of the screen stands out of it, larger, over the place it came from. The night sky and the
  faceoff circles run on from each picture to the next.

A tenth has room, from a phone: the Lock Screen on a game night ("Your night, live, on the Lock Screen"), or the widget on
a Home Screen ("Your place at a glance").

**The header**, new with iOS 27: the wide picture a product page can open on, above the name. `node scripts/store-header.mjs <file.png>` draws one
5244 x 2950 PNG, Apple's size for every place it shows. Apple cuts it differently on each, so the words stay inside the middle 1402 x 962, and the
script stops if they don't ([sizes](https://developer.apple.com/help/app-store-connect/reference/app-information/creative-assets-specifications)).
Two of our own emblems in other colours, no club, no price, none of Apple's products. It is reviewed with the version or on its own.

**The folding iPhone.** Its pictures (1398 x 2034 closed, 2007 x 2853 open) aren't asked for yet. From April 2027 they are, for any app built with
the iOS 27.1 SDK or later, which ours is; sent sooner, they put a "made for iPhone Duo" badge on the page
([Apple](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications)).

**The app itself with the made-up world in it**, for a look in a simulator or a picture from one, with nobody signed in: `npm run app:sync`, then
`node scripts/app-demo.mjs ios POND "/,/team,/scoreboard" 8` (a world, its pages, seconds on each), then build and run in Xcode. Its answers are the
pictures' own (`scripts/store/answers.mjs`). It changes only the packed pages, which git ignores and every store build writes afresh.

**Putting them on the page.** `node scripts/store-pictures.mjs <folder>`, with `--header <file.png>` for the header, says what the page has and what would
take its place, and changes nothing. With `--send` it does it, and only when Patrick asks. It uses the App Store Connect key on the Mac
that builds (§9.128). Every picture goes up first and the page is touched once Apple has taken them all; the old ones come off the page and
stay in the app's library at Apple. It leaves alone a version that is with Apple, submits nothing, and a second run sends nothing twice. Apple's own list says
which place takes which size, so a folder with the folding iPhone's sizes works the same way. It uses the App Asset Library
([Apple](https://developer.apple.com/documentation/appstoreconnectapi/understanding-the-app-asset-library)), which took over from the
`appScreenshots` calls in autumn 2026. `supabase/tests/store-pictures.test.mjs` runs it against a stand-in with Apple's rules; it has not been run on the real page yet.

## 6. What could get it turned down, most likely first

1. **Guideline 5.3 (gambling and contests).** Apple has turned down a free score-prediction app that gave prizes,
   reading it as real-money gaming. Super Pools gives no prizes and sells nothing, which is the strong answer, and the
   reviewer's notes say so first. The app has to say the same: build 14 called the coins a game holds a "Prize" (the first tile
   of a squares grid), and from build 15 they are a total and no page of the app's own gives anything that name (§9.187), so
   build 15 is the one that agrees with the page. Build 14 went to review on 30 December, before this was found, and
   build 15 took its place in the submission on 31 December (docs/SUBMIT.md, step 2). Supercoins staked on an outcome
   are still simulated gambling by Apple's definition,
   so the questionnaire says "yes" and the app takes the higher age rating that comes with it; answering "no" and
   being found out costs the listing. From build 14 the app has its own words
   for a fantasy league's coin games: Challenges, the Board, prices and calls, where the site says Side Bets, the Book and odds (§9.174,
   Patrick's decision of 30 December 2026). That softens the read; it does not change the answer.
   The same guideline has rules of its own for a sweepstake (5.3.1, sponsored by the developer; 5.3.2, official rules in the app
   that say Apple is no sponsor). The game where clubs are dealt from a hat is named The sweepstake on the site; in the app it is
   The hat (§9.185, Patrick's decision of 31 December 2026), and the Terms say Apple sponsors no pool, league or contest.
2. **Guideline 4.2 (a website in a wrapper).** The answer is the list of native features in the notes above; the
   review should be on a build that has them (the second TestFlight build, not the first).
3. **Guideline 1.2 (user content).** Built: a filter that refuses a slur or a threat before it is sent, in everything a
   member types for others, names and questions included (`src/lib/postGuard.ts`, §9.130), report, block, moderators, a contact address, and terms that say there is no
   tolerance for either. The filter runs on the phone; the server doesn't check again.
4. **Guideline 4.8 (sign-in).** Only email and Sign in with Apple are offered inside the iPhone app, so nothing more
   is required. On 22 December 2026 Sign in with Apple is switched off in Supabase, so its button never shows and the
   reviewer's notes don't mention it. Email alone is fine by this rule.
5. **Guideline 5.1.1 (data).** Account deletion is in the app; the privacy manifest and the camera and photo
   reasons are in the build (docs/DEVELOPMENT.md §9.81).
6. **Guidelines 5.1.2(i) and 5.1.1(iv) (sharing with another company's AI, and a no).** The app names xAI and asks before
   the first message goes to it (`src/lib/aiAllowed.ts`, §9.130). Whoever says no keeps the whole app, the chat included
   (§9.164). In builds up to 12 a no kept the message back and asked again at the next one, so the notes above are for build
   13 on; with 12 on the page they end at "before the first message goes there".
7. **Guideline 5.2 (other people's work).** The NHL's clips, recaps and team radio are left out of the store app
   (`leagueMediaShown`, §9.130). From build 14 there are no player photos
   and no news pictures either (`photosShown`, §9.174): a player is his initials on his club's colour, a story is its headline. Team and player names,
   scores and headlines still show. Emoji are not used as interface icons (5.2.5). No league's or club's mark is in the listing or the pictures.

   **The clubs' logos are the open risk here.** Builds 6 to 13 left them out (Patrick's decision of 26 December 2026, §9.137) and drew emblems
   of ours in their place (§9.144). From build 14 the app shows each club's own logo, ESPN's and the NHL's, as the website does: his decision
   of 30 December 2026, made knowing what follows (`clubLogosShown`, §9.177). We hold no licence for one. Rule 5.2.1 asks for permission to
   use another's trademark and 5.2.2 says it must be shown when asked; there is none to show, the reviewer's notes claim none, and the Content
   Rights answer is his alone to give. If the app is refused for it, the way back is the emblems, which are still in the app and stand in
   for a logo that doesn't load: one line and a new build, which costs days. It is never a switch thrown after a review (2.3.1).

## 7. Google Play, when the account exists

The same listing (title 30, short description 80: `Pools for your group chat: pick'em, brackets, squares, fantasy
hockey. Free.`, full description 4,000). The Data safety form takes the table in section 3. The content rating is
IARC's questionnaire, which asks the same simulated-gambling question and gets the same answer.
An organization account skips the twelve-testers-for-fourteen-days rule that personal accounts have. Android has the
Home Screen widget (§9.90), which reads the seat's own address as the iPhone's does (§9.104; nothing new for the Data
safety form, as in section 3). Still to build for Android: alerts need Firebase (docs/DEVELOPMENT.md §9.67), and there
is no Lock Screen card yet.
