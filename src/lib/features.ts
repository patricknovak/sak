import type { League } from './types';
import { isNativeApp } from './platform.ts';

// What a league uses beyond the game itself: money (entry fees, prize pots, who owes what) and a league fund. Both
// are options a commissioner turns on in League settings; SaK has both. A league row without the features column
// (a database from before migration 95) reads as having both, the way SaK always did.
export type Feature = 'money' | 'fund';

// the game night's live room (who's watching, the swings, the reactions) shows unless the league switched it off
// (migration 265; SaK has it off): on by default, unlike money and the fund
export const liveRoomOn = (league: League | null | undefined) => league?.features?.live_room !== false;

// best ball (migration 276): each finished night counts the best lineup the team's players allowed; points leagues only
export const bestBall = (league: League | null | undefined) => league?.features?.bestball === true && !league?.categories?.length;

// The App Store and Google Play copies of the app show no dollars (docs/DEVELOPMENT.md §9.70): a league's entry fees,
// prize pots, fund and cash side bets are kept on the web, where the league set them up, and the app shows the game.
// Every screen that draws a dollar asks this (or showsFeature); hasFeature stays what the league chose, for saving.
export const moneyShown = () => !isNativeApp();
export const showsFeature = (league: League | null | undefined, f: Feature) => moneyShown() && hasFeature(league, f);

// A league's own written words in the app: a rule, a trophy's story or a line of its history that names a sum ("$1 per
// point") leaves out the sentence with the sum in it. The words themselves are never changed; an editor opens the whole of them.
// The money by its name is a sum too ("the lion's share of the prize pool", "the entry fee is due by the draft"): the App
// Store page says the app shows no entry fees or prize pots, in a league's own words either (docs/DEVELOPMENT.md §9.187).
const SUM = /[$€£]\s?\d|\d\s?(dollars|bucks)\b|\b(prize (pool|money|pot|fund)s?|entry fees?|buy-ins?)\b/i;
// a sentence ends at a stop with space after it, so "$1.50" stays in one piece, or at the end of its line
const SENTENCE = /[^\n]+?(?:[.!?](?=\s|$)|(?=\n)|$)\s*/g;
export const namesSum = (text: string) => !moneyShown() && SUM.test(text);
export const withoutSums = (text: string) => (namesSum(text) ? (text.match(SENTENCE) ?? []).filter((x) => !SUM.test(x)).join('').trim() : text);
// and a section of a league's written rules that is about its money by its heading ("Money", "Dues", "Payouts") stays on
// the website whole: one sentence of it left standing ("Each pot pays 60 / 30 / 10") says less than nothing, and says it in the app
const MONEY_TITLE = /^(the )?(money|cash|dues|fees|entry fees?|buy-ins?|prize (pool|money)|payouts?)$/i;
export const aboutMoney = (title: string) => !moneyShown() && MONEY_TITLE.test(title.trim());

// The NHL's clips, recaps and team radio play from the NHL's own players, whose terms are the reader's to keep and
// don't cover an app in a store (docs/WATCH-LIVE.md §6; Apple's rule 5.2.2 asks for the permission in writing). The
// store app leaves them out and keeps the way to them: "NHL.com" on a game and the broadcasters' own links. The site is
// as it was. New UI that plays a league's film or sound asks this.
export const leagueMediaShown = () => !isNativeApp();

// A club's logo is the club's mark, whether it comes from ESPN's feed or the NHL's, and a store app needs the right to
// show it (Apple's rule 5.2.1). We hold no licence for one. From 26 December 2026 the store app drew a crest of ours for
// every club instead (src/lib/crest.ts: an emblem in its colours, or a soccer club's shirt, never the club's own mark),
// while the site showed the logo. Patrick, 30 December 2026: the app shows the clubs' actual logos too, in the version
// sent for review as well, knowing Apple can ask for the leagues' permission and that there is none to show
// (docs/DEVELOPMENT.md §9.177). Our crest is what stands in when a logo doesn't come.
// If Apple asks, the way back is this one line (`!isNativeApp()`) and a new build. It is never thrown after a review:
// what the reviewer is shown is what the store has (Apple's rule 2.3.1). Every club is drawn by Crest, ClubMark or
// NhlLogo, which ask this; never an <img> of a logo on a page. e2e/app-store-review.spec.ts holds it.
export const clubLogosShown = () => true;

// A player's photo, a news story's picture and a clip's first frame belong to the leagues, the news desks and the
// photographers, and a store app needs the right to show them (Apple's rule 5.2). The store app leaves them out (30 December 2026,
// Patrick's decision): a player is his initials on his club's colour with our own crest, a story is its headline. The site shows them
// as it did. They are taken out where they arrive, so a page asks nothing: every answer from nhl-hub, the player function,
// Yahoo and the news table goes through withoutPhotos, and Mug draws no photo in the app. A new door for them goes through it too.
// Pictures members send each other in the chat, and a league's own logo, are theirs and stay. e2e/app-store-review.spec.ts holds it.
export const photosShown = () => !isNativeApp();
const PHOTOS = new Set(['headshot', 'mugshot', 'hero', 'image', 'avatar']);
const bareOf = (x: unknown): unknown => {
  if (Array.isArray(x)) return x.map(bareOf);
  if (!x || typeof x !== 'object') return x;
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, PHOTOS.has(k) && typeof v === 'string' ? null : bareOf(v)]));
};
export const withoutPhotos = <T>(answer: T): T => (photosShown() ? answer : bareOf(answer) as T);

// Draft night's built-in call is another company's room (Jitsi) inside the page: it asks for the microphone, and its host
// signs in with Google there. The store app doesn't ask for the microphone at all, so the room stays on the site; a call
// link the commissioner pasted still opens in its own app.
export const callRoomShown = () => !isNativeApp();

export function hasFeature(league: League | null | undefined, f: Feature): boolean {
  if (!league) return false;
  if (league.features == null) return true;
  return league.features[f] === true;
}
