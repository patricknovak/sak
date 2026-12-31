# Super Pools for iPhone and iPad: what is left before you press Submit

Written 22 December 2026, last checked against the app on 30 December. Only the steps still to do, in order. Why each answer is what it is: `docs/APP-STORE.md`.
Tick a step off by deleting it.

**The dates.** NFL playoff brackets open on the night of Sunday 10 January 2027 and lock on Saturday 16 January at 4:30 pm
Eastern.

- The day aimed for, Monday 28 December, has passed: submit as soon as the build has been tried on a phone (step 3).
- The latest sensible day is **Monday 4 January**. Apple says 90% of reviews finish within 48 hours, but also asks apps
  with contests to allow extra time. The 4th leaves room for one rejection and one resubmission before the 10th.
- Look at `https://developer.apple.com/news/` the day you submit: in past years Apple has said reviews take longer over the
  holidays. No notice for this year was found on 23 December.
- After the 4th, still submit, and ask for a faster review (step 11). Don't promise anyone the app.
- **If approval is late, nothing about the playoffs is lost.** Everything runs in the phone's browser at
  `https://app.superpoolsai.com`: start a pool, join from a link with a name, fill in a bracket, the table, the chat, and
  alerts once the site is added to the Home Screen. Only the Lock Screen card, the widgets, Siri and the share sheet need
  the app.

## Before App Store Connect

**2. Build 1.0.1 (15) is on the version page, with its notes.** It went to TestFlight on 31 December 2026, from `main` at the merge of pull request
549, and onto the page the same morning in place of 14, with the reviewer's notes as they were (`docs/app-review-notes.txt`: written for 14 and true
of 15 as they stand). Both were read back from Apple. Build 14 was the first with your decisions of 30 December in it: no player photos, no news
pictures and no betting words in the app (docs/DEVELOPMENT.md §9.174), and the clubs' own logos in place of the emblems we drew (§9.177), with the
one opening (§9.167), the game night card that starts by itself (§9.175) and a busy night that says so (§9.179). Build 15 has everything merged
since (§9.181 to §9.190), above all a total and a share where 14 said Prize and Reward (§9.187), The hat where it said The sweepstake (§9.185),
alerts that are those of whoever is signed in and a Sign out that is this device only (§9.188, §9.189), and the fix for the error screen one member
met on the night of 30 December (§9.190). Don't put 14 back: it is the one that says Prize and The sweepstake.

**Build 15 took 14's place in the submission on 31 December (your decision that morning).** You sent 1.0.1 (14) for review on 30 December at 9:06 am
in Vancouver (16:06 UTC). Build 14 calls the coins a game holds a "Prize" and what comes back a "Reward": the first tile of a squares grid, and the
squares line in the sample football pool's chat ("the prize pays after the 1st quarter..."). The description, the app's own terms and the reviewer's
notes all say Super Pools gives no prizes. It also names one game The sweepstake, and guideline 5.3, the likeliest reason for a turn-down
(docs/APP-STORE.md §6), has rules of its own for a sweepstake. Build 15 says a total and a share (docs/DEVELOPMENT.md §9.187) and The hat (§9.185).
What was done, in Vancouver's time: the app ran once in the simulator from `main` as it stood before the rename (five pages, no error screen, no
crash); pull request 549 was merged at 8:58 am; 15 went to Apple from the Mac at 9:01 and Apple had read it by 9:05; the version page still said
Waiting for Review at 9:08; 1.0.1 came out of review at 9:09 (the page's "remove this version from review": the submission of 30 December now says
Removed, and for a minute the version said Developer Rejected, Apple's name for one its developer took back); at 9:10
`node scripts/store-build.mjs 15 --send` put 15 on the page in place of 14, read it back and found the notes already there, and the page went back
to Prepare for Submission. **What is left is yours: Add for Review, then Submit for Review (step 11).** The review starts over from the moment you
submit.

To see it again from the Mac, on an up to date `main`: `node scripts/store-build.mjs 15` says which build the page carries, which ones Apple holds and
whether the notes on the page are the file's, and changes nothing.

A later build goes the same way: once Apple has read it, `node scripts/store-build.mjs <its number> --send` puts it on the page and then the notes,
submits nothing and never touches the reviewer's sign-in. By hand it is the version page: under **Build** take the old one off and add the new, then
paste the file into the Notes box of step 9.

To send a build: on the Mac, on an up to date `main` with Node 24, `scripts/ios-release.sh check`, then `scripts/ios-release.sh upload`. Or on GitHub,
which makes, signs and sends it with no Mac:

- **Once:** on github.com open **patricknovak/sak > Settings > Environments > New environment** and name it `app-store`. Under
  **Deployment branches and tags** choose **Selected branches and tags**, press **Add deployment branch or tag rule** and type
  `main`. Then **Add environment secret**, three times. Put them here, not under repository secrets: this repo is public.
  - `ASC_API_KEY_ID` and `ASC_API_ISSUER_ID`: App Store Connect, **Users and Access > Integrations > App Store Connect API**.
    The issuer ID is above the list of keys. Use the key the word games use.
  - `ASC_API_KEY_P8`: everything in that key's `.p8` file, the BEGIN and END lines too. `~/.appstoreconnect/asc.env` on the Mac
    says where a key file is. GitHub never shows a saved secret again, so it can't be copied from the word games' repo.
- **Each time:** **Actions > TestFlight > Run workflow**, from `main`. Leave the build number empty, tick **Upload to App Store
  Connect**, press **Run workflow**. With the box empty it builds, signs and checks, and sends nothing: a good first try.

It only adds a build to TestFlight. It never submits for review.

**This button has never finished a run.** Its trial on 22 December never got one of GitHub's Macs. Other Mac checks that
night were mixed: some passed, some were cancelled without starting. So try it early with the box empty. If it sits at "Queued" for more than an hour, cancel it and
use the Mac, which needs none of the setup above.

When a build is up, run `npm run app:bump` and commit, so the next one has the next number.

**3. Try the build on your phone from TestFlight.** Ten minutes:

- Tap into the chat's box, then go back to Home. The page is still exactly as wide as the screen, with the dock at its foot.
- Close the app fully. In Messages, tap an invite to a pool you are already in. The app opens that pool and stays there.
- In a pool on this season's NFL games, the home page says when the playoff bracket opens. "Remind me from my calendar" opens the
  phone's share sheet.
- Open a squares grid and tap a free square: you feel a tap. Share your squares once the digits are drawn: a picture of the grid.
- Send a chat message in a pool. A sheet asks "Can the AI read this?". Tap Send without it: the message goes, and so does the
  next one with nothing asked. On Profile, "Let the AI read what I write" is off; turn it on.
- Open Sports centre, NFL, then NHL centre, Scores and Teams. Each club has its own logo, as on the website. In Airplane Mode the emblem we drew
  for it stands in.
- Open NHL centre, News, then a player. There is no photo and no news picture: a player is his initials on his club's colour.
- In your fantasy league, More says Challenges, and its second tab is the Board. Nothing says bet, odds or stake.
- Open an NHL game. There is no recap, goal video or team radio, and "NHL.com" still works.
- Tap a message: Report and Block are there.
- Profile, at the foot: "Delete my account" opens. Don't finish it.
- An alert arrives on the phone.

**4. Finish the demo account.** The reviewer signs in with an email and a password. The account is there, and it has neither yet.

- It was made on 21 December 2026 and is shown as **Alex Review**. It is a name-only account: no email, no password, and signed in in one place
  only, Chrome on the Mac. Don't make a second one.
- **Yours alone:** in that Chrome, open the pool Awards Night Crew at `https://app.superpoolsai.com` and fill in **Keep your pool** with an email
  you can read (a password reset is sent there) and a password used nowhere else. Nobody else can do this step: a password is yours to type.
- What it sits in, on the live site since 30 December (your yes; docs/DEVELOPMENT.md §9.181):
  - **Sample Hockey League**, as its commissioner: four teams, their rosters and a busy chat. The account opens on whichever of the three was
    opened last, and on 30 December that is this one.
  - **Awards Night Crew**, the questions pool it hosts: six people, 49 calls on eighteen of its nineteen questions, and a chat about them.
  - **Sunday Crew**, a pool it hosts on this season's NFL games: six people, picks for weeks 17 and 18, and a squares grid on Week 18's Detroit
    at Green Bay with 26 of 100 squares taken. This is where the "bracket opens" card and the squares of step 9's notes are found.
- The reviewer changes pool in **My pools**: the small button beside the league's mark in the top bar (it carries the word Switch where the bar
  is 430 points wide or more), **More > My pools**, or the sidebar on an iPad held sideways. The notes of step 9 name the three and say so, on
  your "Yes, add the paragraph" of 30 December. They don't say which one opens first: opening a pool in that Chrome, for the step above, moves
  it. Its own seat has no calls and no picks in either pool, so the first one is the reviewer's to make.
- The other five (Dana, Maya, Sam, Priya, Leo) are made-up members nobody can sign in as, marked as test accounts. They and the two pools come
  out after approval, on your word.
- Add the playoff bracket to Sunday Crew on the night of 10 January if the review is still going: the pool's questions close and the NFL's
  weeks end that weekend, and every later version is reviewed with the same account, so it wants something fresh each time.
- Sign in with it once on a phone, inside the app.
- The password goes in App Store Connect only (step 9). Never in this repo, which is public.

**5. The pictures are on the page.** Nine for iPhone, nine for iPad and the header, drawn from `39e56ab` and put there on 28 December. To draw them
again: `npm run build`, then `CHANNEL=chrome node scripts/store-screenshots.mjs ~/Desktop/super-pools-store` and
`CHANNEL=chrome node scripts/store-header.mjs ~/Desktop/super-pools-header.png`. Everything in them is invented. Keep it that way.

**6. Record the Lock Screen card.** App Store Connect already holds a `live-activity-demo.mp4`: play it, and record a new one if it shows a team logo. A reviewer won't wait for a game night. On a night with a fantasy hockey game on, open the
app, lock the phone, and record the card for 20 seconds (Control Centre, Screen Recording, or another phone's camera).

## In App Store Connect

Apps, Super Pools, then the version under "iOS App" on the left.

**7. The page is filled in, except the demo account.** On 28 December 2026 the version was set to 1.0.1 and the pictures, the header, the texts below
and the notes for the reviewer went in and were read back. Check that **Build** says 14 (step 2). The sign-in is step 9.

**8. The texts**, for the next time one changes. Pictures can also be changed from the Mac: `node scripts/store-pictures.mjs <folder> --header <picture>`
says what would take the place of what, and the same line with ` --send` does it.

**Promotional Text** (166 of 170)

```
Football playoff brackets open the night of January 10. Start your pool now and send one link: friends join with just a name. Free, played in Supercoins, never money.
```

This one box can be changed any day without a review. After the brackets lock on 16 January, change it to (142 of 170):

```
Start a pool in a minute: pick'em, brackets, squares, survivor, or your own questions about anything. Free, played in Supercoins, never money.
```

**Description** (2,499 of 4,000, on the page since 30 December)

```
Super Pools is where your group runs its pools: the playoff bracket, the football pick'em, the squares for the big game, the hockey league, and the questions only your crowd would ask about awards night or the season finale.

START IN A MINUTE
Pick a sport or a show, choose the games you want, and send one link to the group chat. Friends join a pool with just a name, and a whole office can join from the same Wi-Fi. Or tell the pool's host what your pool is about and it writes the questions for you.

THE PLAYOFF BRACKET
Start the pool now and add the bracket the night the field is set: same people, same table. Everyone picks the winners through to the final before the first game. Later rounds are worth more. Leave yours half done and it is still there on your phone when you come back.

SQUARES THAT COME ALIVE ON GAME DAY
Claim your squares and watch the digits turn over when they are drawn. While a football, hockey or baseball game is on, the grid shows whose square is in front and whose the next score would land on. Share the whole grid as a picture.

EVERY KIND OF POOL
Weekly pick'em, with confidence points if you like. Brackets. Squares. Survivor, where the last one standing wins. Call the score. Question sheets for the big game. Daily streaks. Win totals. Team draws. And question pools about anything, settled by the host: an
awards-night ballot, a season finale, whatever your crowd argues about.

Football, basketball, hockey, baseball and soccer.

A FULL FANTASY HOCKEY LEAGUE
Keeper leagues with a live draft room, daily lineups with a best-lineup helper, trades with a league vote, head to head or season points, and a scoreboard that moves with every goal. On game night your points and place are live on the Lock Screen and in the Dynamic Island.

ON YOUR PHONE
A widget for your place and your next deadline. Ask Siri where you stand. Alerts with buttons, and a switch for each kind so only what you want rings. Your pool's deadlines in your own calendar. Face ID to open the app, if you want it.

ONE CHAT FOR THE WHOLE POOL
Talk, trades and results in one feed, a thread for every game, and a catch-up that tells you what you missed.

FREE, AND NEVER MONEY
Pools are played in Supercoins. They are a score: they can't be bought or sold, and Super Pools gives no prizes.

The voice in your chat and the question writer are AI. The app asks before anything you write goes to it.

Super Pools is not affiliated with the NFL, the NHL or any other league, team or event.
```

**Keywords** (100 of 100, on the page since 30 December)

```
football,pickem,survivor,hockey,fantasy,playoff,bowl,picks,office,confidence,ballot,basketball,draft
```

- **Support URL**: `https://superpoolsai.com`
- **Marketing URL**: `https://superpoolsai.com`
- **Copyright**: `2026 Planetterrian Ventures`
- **What's New**: Apple doesn't ask for it on a first release. The same words are good for TestFlight, under the build's
  **What to Test**, and for the box itself if it ever shows (929 of 4,000):

```
- Join a pool with just a name. Start one the same way.
- Hosts can name a co-host to help run the pool, and take someone out who shouldn't be there.
- Get help is on your profile and on the sign-in page.
- A whole office can join one pool from the same Wi-Fi.
- Tap an invite again and it takes you straight back to your pool.
- Squares come alive on game day: the digits turn over at the draw, and the grid shows whose square is in front and whose the next score would land on. Your phone buzzes when yours hits with the grid open.
- Share your squares as a picture of the whole grid.
- Playoff bracket: your pool says when it opens and can put the dates in your calendar. The host adds it in one tap and gets the message for the group. Leave a bracket half done and finish it later on the same phone.
- Hosts can see how many people the invite link let in, and cancel it.

Super Pools is free, played in Supercoins and never for money. It is not affiliated with the NFL or any other league.
```

**9. App Review Information**, on the same page.

- **Sign-in required**: on. Type the demo account's email and password here.
- **Contact**: your name, phone number and `hello@superpoolsai.com`.
- **Attachment**: the video from step 6.
- **Notes** (3,606 of 4,000, written for build 14 and true of 15): on the page since 30 December, with where the three sample places are since later that day. The text is the file `docs/app-review-notes.txt`; it says what is in
  the build, so it goes on the page with it (step 2).

- **Version Release**: choose **Manually release this version**. Then you pick the day.

**10. The other pages, on the left.**

*App Information*

- **Name** (11 of 30): `Super Pools`. **Subtitle** (27 of 30): `Brackets, Squares & Pick'em`, on the page since 30 December. Apple locks the
  name, the subtitle and the keywords once a version is sent for review: after that they next change with version 1.0.2.
- **Category**: Sports. Second: Entertainment.
- **Content Rights**: Yes, it shows third-party content. The page already reads "Yes, this app has the necessary rights to its third-party
  content" (seen 30 December): the second box was ticked on 21 December, on your answer then, before the logos were decided. It is your
  statement to Apple, so read "What you decided" below, and use **Edit** beside it if it should say otherwise.
- **Age Rating**, Edit:
  - Simulated Gambling: **Frequent**. Contests: **Frequent**. Gambling: **No**. Loot Boxes: **No**.
  - Messaging and Chat: **Yes**. User-Generated Content: **Yes**. Advertising: **No**. Unrestricted Web Access: **No**.
  - Shared Location: **No**. Dating and Relationships: **No**. Parental Controls: **No**. Age Assurance: **No**.
  - Everything else: **None**.
  - It comes out as **18+**. That is the truthful answer: calls are staked in Supercoins at moving prices, and Apple's own
    definition covers that with no money in it. Answering lower risks the listing.

*App Privacy*

- **Privacy Policy URL**: `https://superpoolsai.com/privacy`
- **Tracking**: No.
- Linked to the person, for App Functionality: **Email Address, Name, Photos or Videos, Emails or Text Messages, Other User
  Content, User ID, Device ID**.
- Not linked: **Product Interaction** (Analytics) and **Crash Data** (App Functionality).
- Press **Publish**.

*Pricing and Availability*

- **Price**: Free.
- **Availability**: Canada and the United States only, for this release. South Korea needs a rating certificate for an app with
  this age answer, and the European Union needs your trader details first. You can add countries later without a review.

**11. Submit.** Press **Add for Review**, then **Submit for Review**.

Only if it is after 4 January: go to `https://developer.apple.com/contact/app-store/?topic=expedite`, pick Super Pools, and
paste (307 characters):

```
Super Pools runs free pools among friends for the NFL playoffs. Brackets open on the night of Sunday, January 10, 2027 and lock on Saturday, January 16 at 4:30 pm Eastern, so an approval after that misses the event the release is for. We are not affiliated with the NFL. No money and no prizes are involved.
```

## On the day it is approved

**12. Release it.** Press **Release This Version**.

**13. Tell the website.** Once `https://apps.apple.com/app/id6849899137` opens, set `VITE_IOS_APP_ID=6849899137` in
`.env.production`, run `node scripts/landing-app.mjs`, and merge the line with the pages the command changed. Safari then
offers the app on every page of the app's site and of superpoolsai.com, and the marketing site's footer links to it
(docs/DEVELOPMENT.md §9.191; the tests are red if the line is set and the command was not run).

## What you decided

1. **Words, photos and pictures (30 December 2026).** The app shows no player photos, no news pictures and no betting words. The website is
   as it was. What is left of other people's work in the app is facts: names, scores, standings and the headlines, each with a link to
   its source. The Content Rights box is yours alone; it already reads Yes on the page (step 10).
2. **The clubs' own logos (30 December 2026).** From build 14 the app shows each club's actual logo, as the website does, in the version sent for
   review too. The leagues' shields come with them in the fan zones. You chose this over the emblems we drew (26 December), after two days with them. What it risks, as you were told before you chose:
   - We hold no licence for any club's logo. Apple's rule 5.2.1 asks for permission to use another's trademark, and 5.2.2 says it must be shown
     when a reviewer asks. There is none to show, and the notes above claim none.
   - If Apple refuses the app for it, the way back is the emblems: one line (`clubLogosShown` in `src/lib/features.ts`), a new build and a new
     review. That costs days, so the 4 January date matters more now. A league can also complain to Apple after release.
   - **Content Rights** now covers the logos. Ticking the second box tells Apple you have the rights to what the app shows. Only you can tick it, and it is
     already ticked, since 21 December (step 10): leaving it so is the same statement.
   - The emblems are still in the app (docs/BRAND.md §6): one stands in when a logo doesn't load. Nothing is switched on or off after a review.
3. **18+.** Anyone whose phone is set for a child won't see the app. The website still asks for 13 and over. The new words don't change the
   answer: calls with coins at moving prices are what Apple's question describes.
4. **Build 15 in place of 14, and The hat (31 December 2026).** Asked on 30 December whether build 15 should take 14's place before Apple reviews
   it, you chose the swap with one game renamed: in the app The sweepstake is The hat, the hat its clubs were always dealt from, and the website
   keeps its name. Guideline 5.3 has rules of its own for anything called a sweepstake, and this is a pool's own game with no prize from anybody.
   What it costs: the review starts over. It was done the same morning (step 2); Add for Review and Submit for Review are yours.

## What nobody has checked

- App Store Connect itself. These steps come from Apple's help pages and the repo. A button may have a slightly different
  name.
- The TestFlight button from start to finish: building on GitHub's Mac, signing and uploading.
- The app on a real phone since the fixes. Only the phone-sized browser tests and Apple's simulator build in CI ran.
- App Store Connect took 1206 x 2622 and refused 1320 x 2868 when you tried on 20 December. Apple's help page lists both. If it refuses one,
  read what the slot asks for.
