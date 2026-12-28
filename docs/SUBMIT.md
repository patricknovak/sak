# Super Pools for iPhone and iPad: what is left before you press Submit

Written 22 December 2026, last checked against the app on 28 December. Only the steps still to do, in order. Why each answer is what it is: `docs/APP-STORE.md`.
Tick a step off by deleting it.

**The dates.** NFL playoff brackets open on the night of Sunday 10 January 2027 and lock on Saturday 16 January at 4:30 pm
Eastern.

- Aim to submit by **Monday 28 December**.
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

**1. Merge, then build from `main`.** The pages are packed inside the app, so a page fixed after the build is not in it. Joining
with a name, the bracket, the squares and the fix for invites that reloaded forever (pull request 480) are already on `main`. Still to do before the build:

- Merge any open pull request whose title starts "Merge before the build".
- Nothing in the database: 408, 409 (a whole office joining from one Wi-Fi) and 410 (a host takes someone out, or names a co-host) were
  checked on the live site on 28 December, and the text below is true.

Anything merged later reaches the website at once and the app only with its next build.

**2. Done: build 9 is uploaded.** **1.0.1 (9)** went to App Store Connect on 27 December 2026 (evening, Vancouver), from the
Mac, built from `ffa7ad4`, and is in TestFlight for your team. It has the redesign and the first crests we drew: a badge with each club's
letters. Every earlier build has the old look, and 1.0.1 (5) still has the team logos and NHL crests.

The clubs were drawn again after it, as emblems of what each is named for, and those need a new build, 1.0.1 (10). Either can go to Apple, and which
one is yours to say: 9 is up already and its badges look nothing like the clubs' logos; 10 is much the better looking and a reviewer could look harder
at it ("For you to decide", number 2). Ask for the build if you want 10, or make it yourself on the Mac (the command at the end of this step), or on
GitHub, which makes, signs and sends it with no Mac:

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
use the Mac, which needs none of the setup above:

`scripts/ios-release.sh check`, then `scripts/ios-release.sh upload`, on an up to date `main` with Node 24.

It goes up as **1.0.1 (10)**. When it is up, run `npm run app:bump` and commit, so the next build has the next number.

**3. Try the build on your phone from TestFlight.** Ten minutes:

- Close the app fully. In Messages, tap an invite to a pool you are already in. The app opens that pool and stays there.
- In a pool on this season's NFL games, the home page says when the playoff bracket opens. "Remind me from my calendar" opens the
  phone's share sheet.
- Open a squares grid and tap a free square: you feel a tap. Share your squares once the digits are drawn: a picture of the grid.
- Send a chat message in a pool. A sheet asks "Can the AI read this?". Tap Not now: nothing is sent. Send again, tap Allow:
  it goes.
- Open Sports centre, NFL, then NHL centre, Scores and Teams. Each club has the crest we drew for it (a badge with its letters in
  build 9, an emblem of its own from build 10), and never its own logo.
- Open an NHL game. There is no recap, goal video or team radio, and "NHL.com" still works.
- Tap a message: Report and Block are there.
- Profile, at the foot: "Delete my account" opens. Don't finish it.
- An alert arrives on the phone.

**4. Set up the demo account.** The reviewer signs in with an email and a password.

- Make a new account that isn't a real person's. Give it a seat in a sample hockey league and in a sample question pool, each
  with a few members and some chat. Never a seat in a real league.
- Give it a seat in a pool on this season's NFL games with a squares grid, so the reviewer sees the "bracket opens" card and a
  grid. Add the playoff bracket there on the night of 10 January if the review is still going.
- Sign in with it once on a phone, inside the app.
- The password goes in App Store Connect only (step 9). Never in this repo, which is public.

**5. Make the pictures.** On the Mac, in the repo:

```
npm run build
node scripts/store-screenshots.mjs ~/Desktop/super-pools-store
```

Eighteen files in under a minute: nine for iPhone (1206 x 2622) and nine for iPad (2064 x 2752), numbered in the order they go in.
If it says a browser is missing, run `npx playwright install chromium` once and try again. They were drawn on 28 December in the
app's new look, with a headline over each. The ones App Store Connect has now, from 21 December, show the old look: replace them.
Everything in them is invented, the clubs and players too. Keep it that way if you add your own.

Then the header, the wide picture a page can open on in iOS 27. It is optional, and ours has none yet:

```
node scripts/store-header.mjs ~/Desktop/super-pools-header.png
```

**6. Record the Lock Screen card.** A reviewer won't wait for a game night. On a night with a fantasy hockey game on, open the
app, lock the phone, and record the card for 20 seconds (Control Centre, Screen Recording, or another phone's camera).

## In App Store Connect

Apps, Super Pools, then the version under "iOS App" on the left.

**7. Fix the version number.** The page says 1.0 and the build is 1.0.1. In the **Version** box type `1.0.1`. Under
**Build**, remove any build that is there, press **+** and pick the one you chose in step 2. If it asks about encryption, the answer is
already in the build.

**8. Fill in the page.** First the pictures. On the Mac, in the repo, this says what is there and what would take its place, and changes nothing:

```
node scripts/store-pictures.mjs ~/Desktop/super-pools-store --header ~/Desktop/super-pools-header.png
```

If that reads right, the same line with ` --send` at the end does it: the old ones come off the page and stay in the app's library. Or do it by hand: take out the
pictures that are there and drop the new ones into the iPhone and iPad slots, in the order they are numbered, and the header into
the product page header's slot. Then paste:

**Promotional Text** (166 of 170)

```
Football playoff brackets open the night of January 10. Start your pool now and send one link: friends join with just a name. Free, played in Supercoins, never money.
```

This one box can be changed any day without a review. After the brackets lock on 16 January, change it to (142 of 170):

```
Start a pool in a minute: pick'em, brackets, squares, survivor, or your own questions about anything. Free, played in Supercoins, never money.
```

**Description** (2,244 of 4,000)

```
Super Pools is where your group runs its pools: the playoff bracket, the football pick'em, the squares for the big game, the hockey league, and the questions only your crowd would ask about awards night or the season finale.

START IN A MINUTE
Pick a sport or a show, choose the games you want, and send one link to the group chat. Friends join a pool with just a name, and a whole office can join from the same Wi-Fi. Or tell the pool's host what your pool is about and it writes the questions for you.

THE PLAYOFF BRACKET
Start the pool now and add the bracket the night the field is set: same people, same table. Everyone picks the winners through to the final before the first game. Later rounds are worth more. Leave yours half done and it is still there on your phone when you come back.

SQUARES THAT COME ALIVE ON GAME DAY
Claim your squares and watch the digits turn over when they are drawn. While a football, hockey or baseball game is on, the grid shows whose square is in front and whose the next score would land on. Share the whole grid as a picture.

EVERY KIND OF POOL
Weekly pick'em. Brackets. Squares. Last one standing. Call the score. Question sheets for the big game. Daily streaks. Win totals. Team draws. And question pools about anything, settled by the host.

A FULL FANTASY HOCKEY LEAGUE
Keeper leagues with a live draft room, daily lineups with a best-lineup helper, trades with a league vote, head to head or season points, and a scoreboard that moves with every goal. On game night your points and place are live on the Lock Screen and in the Dynamic Island.

ON YOUR PHONE
A widget for your place and your next deadline. Alerts with buttons, and a switch for each kind so only what you want rings. Your pool's deadlines in your own calendar.

ONE CHAT FOR THE WHOLE POOL
Talk, trades and results in one feed, a thread for every game, and a catch-up that tells you what you missed.

FREE, AND NEVER MONEY
Pools are played in Supercoins. They are a score: they can't be bought or sold, and Super Pools gives no prizes.

The voice in your chat and the question writer are AI. The app asks before anything you write goes to it.

Super Pools is not affiliated with the NFL, the NHL or any other league, team or event.
```

**Keywords** (100 of 100)

```
fantasy,hockey,football,pickem,bracket,squares,survivor,office pool,predictions,playoff,league,draft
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
- **Notes** (2,653 of 4,000):

```
Sign in with the demo account below; it sits in a sample pool and a sample fantasy hockey league with other members, so every screen has something on it. You can also start a pool with just a name from the first screen, or join one from its invite link with just a name.

The playoff bracket: brackets for the NFL playoffs open on the night of Sunday, January 10, 2027, when the teams are known, and lock at the first game on Saturday, January 16 at 4:30 pm Eastern. Before that night a pool on this season's NFL games says when the bracket opens; that is expected, not a missing feature. We are not affiliated with the NFL.

Squares: members claim squares on a grid with Supercoins, and the digits are drawn at random when the grid fills or the game starts.

Supercoins are a score. They cannot be bought, sold, transferred out or exchanged for anything, there are no in-app purchases, and Super Pools awards no prizes. The app shows no entry fees, prize pots or cash amounts for any pool.

In the sample fantasy hockey league you will see "Side Bets", "The Book" and "Bet this game". Those are friendly calls between league members, scored in the league's coins. Members can also write down a stake of their own, such as dinner or bragging rights. The app takes no money, holds none and pays nothing out.

Chat safety (guideline 1.2): a post with a slur or a threat in it is refused before it is sent. Tap any message, or use the buttons under a fan post, to report it or to block its writer; you then no longer see what a blocked person writes. Reports reach the pool's host and our moderators, and a post in a shared room is taken down after three reports. The terms say there is no tolerance for objectionable content or abusive users. Contact: hello@superpoolsai.com.

AI (guideline 5.1.2(i)): the voice in the chat and the question writer are Grok, a model run by xAI. The app names xAI, says what is sent and asks for permission before the first message goes there. Permission can be taken back on Profile.

Account deletion (5.1.1): Profile, at the foot of the page, "Delete my account...".

Native features: alerts with action buttons, a Live Activity for game night (it starts by itself when a fantasy league's game is on; see the attached video), Home Screen and Lock Screen widgets, Siri and Shortcuts ("Where do I stand in Super Pools"), Home Screen quick actions, Face ID to open the app (Profile), a pool's deadlines as a calendar subscription, Super Pools in the share sheet, and a catch-up written on the device on a phone with Apple Intelligence.

The age rating answers take Apple's definitions at their strictest: calls are made with Supercoins at moving prices, though no money or prize is ever involved.
```

- **Version Release**: choose **Manually release this version**. Then you pick the day.

**10. The other pages, on the left.**

*App Information*

- **Name** (11 of 30): `Super Pools`. **Subtitle** (25 of 30): `Pools for your group chat`
- **Category**: Sports. Second: Entertainment.
- **Content Rights**: Yes, it shows third-party content. See "For you to decide" below before you tick the second box.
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
`.env.production` and merge. Safari then offers the app on every page.

## For you to decide

1. **Fantasy league words.** A fantasy league in the app still says "Side Bets", "The Book" and "Bet this game". Nothing breaks if they
   stay, and the age answer is the same. They make a reviewer's first look harder and they break our own copy rule. My
   advice: reword them in the store app before the build. It is a small change; ask for it.
2. **Player photos and news pictures** still show in the app beside the names and scores. You decided on 26 December to take
   the NHL's crests out as well as the other leagues' team logos. In build 9 every club has a badge we drew ourselves: its
   colours, its letters and a symbol of its city. From build 10 it has an emblem of what it is named for, in its colours, never
   the way the club itself draws it: all 124 were laid beside every mark their clubs have used (docs/BRAND.md §6). Those sit nearer to the
   real logos than the badges did, so a reviewer could look harder at them. The website keeps the real ones. A photo can still have a crest on a sweater or on the ice. Apple can ask what gives
   us the right to the photos and pictures (guideline 5.2). We have no licence to show them. Many score apps run this way,
   but it is a real risk, and only you can tick the Content Rights box.
3. **18+.** Anyone whose phone is set for a child won't see the app. The website still asks for 13 and over.

## What nobody has checked

- App Store Connect itself. These steps come from Apple's help pages and the repo. A button may have a slightly different
  name.
- The TestFlight button from start to finish: building on GitHub's Mac, signing and uploading.
- The app on a real phone since the fixes. Only the phone-sized browser tests and Apple's simulator build in CI ran.
- Whether a demo account with a password already exists.
- App Store Connect took 1206 x 2622 and refused 1320 x 2868 when you tried on 20 December. Apple's help page lists both. If it refuses one,
  read what the slot asks for.
