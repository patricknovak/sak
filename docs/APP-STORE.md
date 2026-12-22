# The store listing: what to type into App Store Connect and Google Play

Written 20 December 2026, with the build in TestFlight and nothing submitted yet. This is the copy and the answers for
the first submission, each answer drawn from what the code does today. When the code changes what the app collects or
shows, the answer here changes in the same pull request (as `#/privacy` does). Apple's pages move, so the sizes and
the questionnaire were read from Apple's help on the day and are worth one more look on the day of submission.

**To submit, follow `docs/SUBMIT.md`**: the steps left, in order, with the text to paste. This file is why each answer is
what it is.

## 1. The listing (Apple's limits in brackets)

- **Name** (30): `Super Pools`
- **Subtitle** (30): `Pools for your group chat`
- **Promotional text** (170, changeable without review): `Start a pool in a minute: pick'em, brackets, squares,
  survivor, or your own questions about anything. Free, played in Supercoins, never money.`
- **Keywords** (100, exactly 100 used): `fantasy,hockey,football,pickem,bracket,squares,survivor,office
  pool,predictions,playoff,league,draft` (typed on one line, no line break). No league's trademark is in it: Apple
  turns keywords down for that.
- **Category**: Sports. Second: Entertainment.
- **Support URL**: `https://superpoolsai.com` (the Help button is on every page). **Marketing URL**: the same.
  **Privacy policy URL**: `https://superpoolsai.com/privacy`.
- **Copyright**: `2026 Planetterrian Ventures`
- **Price**: free. No in-app purchases: nothing is sold in the app.

**Description** (4,000):

```
Super Pools is where your group runs its pools: the hockey league, the football pick'em, the playoff bracket, the
squares for the big game, and the questions only your crowd would ask about awards night or the season finale.

START IN A MINUTE
Pick a sport or a show, choose the games you want, and send one link to the group chat. Friends join with just a
name. Or tell the pool's host what your pool is about and it writes the questions for you.

EVERY KIND OF POOL
Weekly pick'em. Brackets. Squares. Last one standing. Call the score. Question sheets for the big game. Daily
streaks. Win totals. Sweepstakes. And question pools about anything, settled by the host.

A FULL FANTASY HOCKEY LEAGUE
Keeper leagues with a live draft room, daily lineups with a best-lineup helper, trades with a league vote, head to
head or season points, and a scoreboard that moves with every goal.

GAME NIGHT ON YOUR LOCK SCREEN
Your night's points and place, live, on the Lock Screen and in the Dynamic Island. A widget for your place and your
next deadline. Alerts with buttons, and a switch for each kind so only what you want rings.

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
| Simulated Gambling | **Frequent** (see section 6) | A pool's questions are called by staking Supercoins at moving prices, and a fantasy league has Side Bets in coins. Apple's definition is "betting or wagering without using real money", and that is what it is whatever the app calls it. It is a main part of the app, not an aside, so the truthful level is Frequent, and Apple's rating for that is 18+ (checked 22 December 2026). |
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
| Device ID | Yes: the token Apple gives the phone for alerts and for the Lock Screen card | Yes | App functionality | `push_devices`, `live_activities` |
| Product interaction | Yes: a count of pages opened per day, with no name on it | No | Analytics | `usage_daily` |
| Crash data | Yes | No | App functionality | Sentry, `src/lib/errors.ts` |

The same nine answers are in the app's own privacy manifest (`ios/App/App/PrivacyInfo.xcprivacy`); change both together.
What a member writes in a pool's chat is also sent to xAI, which writes the voice's replies: it is still "other user
content, app functionality" on the label, and the app asks first (§9.130).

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

On the day the app is released (§9.118): set `VITE_IOS_APP_ID=6849899137` in `.env.production` and merge. Safari then
shows its own banner for the app on every page of the site, and the install prompt offers the App Store on an iPhone.
Add the App Store link to the marketing site the same day. A member who joined with just a name has to add an email in
the browser before the app can sign them in; the prompt and the welcome say so (§9.118).

## 4. Notes for the reviewer (the "App Review Information" box)

```
Sign in with the demo account below; it sits in a sample pool and a sample fantasy hockey league with other
members, so every screen has something on it. You can also start a pool with just a name from the first screen.

Supercoins are a score. They cannot be bought, sold, transferred out or exchanged for anything, there are no in-app
purchases, and Super Pools awards no prizes. The app shows no dollar amounts.

Chat safety (guideline 1.2): a post with a slur or a threat in it is refused before it is sent. Tap any message to
report it or to block its writer; a blocked member's messages disappear from every list. Reports reach the pool's host
and our moderators, and a post in a shared room is taken down after three reports. The terms say there is no
tolerance for objectionable content or abusive users. Contact: hello@superpoolsai.com.

AI (guideline 5.1.2(i)): the voice in the chat and the question writer are Grok, a model run by xAI. The app names xAI,
says what is sent and asks for permission before the first message goes there. Permission can be taken back on Profile.

Account deletion (5.1.1): Profile, at the foot of the page, "Delete my account...".

Native features: alerts with action buttons, a Live Activity for game night (it starts by itself when a
fantasy league's game is on; see the attached video), Home Screen and Lock Screen widgets, Siri and Shortcuts ("My lineup in
Super Pools"), Home Screen quick actions, Face ID to open the app (Profile), and a pool's
deadlines as a calendar subscription.
```

A build that carries the share extension adds to the native features line: "and Super Pools in the share sheet, to
send a picture or a link to a pool's chat".
A build that carries the on-phone catch-up (§9.102) adds: "and on a phone with Apple Intelligence the chat's catch-up
is written on the device".
A build that carries the widget's own address (§9.99) adds: "the widgets keep themselves up to date and say when
tonight needs you, and Siri answers 'Where do I stand in Super Pools' without opening the app". A build that carries §9.107 adds: "say
'Open Oscars Night in Super Pools' to open one of your pools by name".

Still needed before submitting, all Patrick's: a **demo account** in a seeded pool and league (never a real GM's
seat; the password goes in App Store Connect, not here), a contact phone number, and a short screen recording of the
Live Activity, since a reviewer won't wait for a game night.

## 5. Screenshots

Apple takes one to ten per size, PNG or JPEG with no transparency. Sizes to make: iPhone 1206 x 2622 (the 6.3 inch
size App Store Connect's iPhone slot takes since December 2026; 1320 x 2868 is refused there) and iPad 2064 x 2752 (required because the app runs on
iPad). In this order, since only the first three show in search:

1. A pool's home with the table and the next lock ("Pools for your group chat").
2. The start page with the kinds of pool ("Start one in a minute").
3. The Lock Screen with the game-night card ("Your night, live, on the Lock Screen"). Needs a phone.
4. The lineup page with tonight's points ("A full fantasy hockey league").
5. The chat with a trade card and the catch-up ("One chat for the whole pool").
6. The widget on a Home Screen ("Your place at a glance"). Needs a phone.

**Drawn, 20 December 2026:** `scripts/store-screenshots.mjs` draws five screens at both sizes from the built site
with a made-up pool (an awards night with invented films and six invented members; never a real league's names or a
real event's, since an event's name in a store screenshot invites a trademark question): the pool's home, a
question with its prices, the table, the chat, and the questions written for the host. The start page was dropped
on 21 December 2026 (it says "No app to download", wrong on a store listing). Run
`npm run build`, `npx vite preview --port 4174 --strictPort`, then `node scripts/store-screenshots.mjs <folder>`.
They are the site's own screens with no phone frame or caption; a caption band is added when the listing is made.
Still to take on a phone: the Lock Screen card, the widget, and a fantasy lineup with tonight's points (the script's
pool is a questions pool).

## 6. What could get it turned down, most likely first

1. **Guideline 5.3 (gambling and contests).** Apple has turned down a free score-prediction app that gave prizes,
   reading it as real-money gaming. Super Pools gives no prizes and sells nothing, which is the strong answer, and the
   reviewer's notes say so first. Supercoins staked on an outcome are still simulated gambling by Apple's definition,
   so the questionnaire says "yes" and the app takes the higher age rating that comes with it; answering "no" and
   being found out costs the listing. The app's words can make a reviewer's first read harder than it need be: a
   fantasy league's menu says "Side Bets" under a dice icon, a game's sheet has a "Lines & bets" tab, and the chat
   filter has "Bets". Rewording those in the store apps ("Side calls", "Lines & calls") is a small change behind
   `isNativeApp()` and is Patrick's call; it softens the read, it does not change the answer.
2. **Guideline 4.2 (a website in a wrapper).** The answer is the list of native features in the notes above; the
   review should be on a build that has them (the second TestFlight build, not the first).
3. **Guideline 1.2 (user content).** Built: a filter that refuses a slur or a threat before it is sent
   (`src/lib/postGuard.ts`, §9.130), report, block, moderators, a contact address, and terms that say there is no
   tolerance for either. The filter runs on the phone; the server doesn't check again.
4. **Guideline 4.8 (sign-in).** Only email and Sign in with Apple are offered inside the iPhone app, so nothing more
   is required. On 22 December 2026 Sign in with Apple is switched off in Supabase, so its button never shows and the
   reviewer's notes don't mention it. Email alone is fine by this rule.
5. **Guideline 5.1.1 (data).** Account deletion is in the app; the privacy manifest and the camera and photo
   reasons are in the build (docs/DEVELOPMENT.md §9.81).
6. **Guideline 5.1.2(i) (sharing with another company's AI).** The app names xAI and asks before the first message goes
   to it (`src/lib/aiAllowed.ts`, §9.130).
7. **Guideline 5.2 (other people's work).** The NHL's clips, recaps and team radio are left out of the store app
   (`leagueMediaShown`, §9.130). Team names, crests and headshots still show beside scores; a reviewer can ask what
   allows them, and there is no licence to show. No league's mark is in the listing or the pictures.

## 7. Google Play, when the account exists

The same listing (title 30, short description 80: `Pools for your group chat: pick'em, brackets, squares, fantasy
hockey. Free.`, full description 4,000). The Data safety form takes the table in section 3. The content rating is
IARC's questionnaire, which asks the same simulated-gambling question and gets the same answer.
An organization account skips the twelve-testers-for-fourteen-days rule that personal accounts have. Android has the
Home Screen widget (§9.90), which reads the seat's own address as the iPhone's does (§9.104; nothing new for the Data
safety form, as in section 3). Still to build for Android: alerts need Firebase (docs/DEVELOPMENT.md §9.67), and there
is no Lock Screen card yet.
