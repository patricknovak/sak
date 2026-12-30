// The small rules behind the iPad pass (docs/DEVELOPMENT.md §9.149): what the thing in a member's hand is called, a
// league's own words in the store app without the sums in them, which of a member's leagues a page belongs to, a
// player's own numbers in a pool with no scoring, and the letters on a league's badge.
import assert from 'node:assert/strict';
import { deviceOf } from '../../src/lib/platform.ts';
import { aboutMoney, namesSum, withoutSums } from '../../src/lib/features.ts';
import { mayTry, opened, withPage } from '../../src/lib/pageOf.ts';
import { ownLately, ownLine, sumGames } from '../../src/lib/playerstats.ts';
import { perGame } from '../../src/lib/catpickup.ts';
import { badgeLetters } from '../../src/lib/badge.ts';

const ok = (what) => console.log('ok:', what);

// an iPad's browser and the store app on one both call themselves a Mac; a Mac takes no touches
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
for (const [ua, touches, app, is] of [
  [IPHONE, 5, false, 'phone'], [IPHONE, 5, true, 'phone'], [MAC, 5, false, 'iPad'], [MAC, 5, true, 'iPad'], [MAC, 0, false, 'computer'],
  ['Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148', 5, false, 'iPad'],
  ['Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 Chrome/146.0 Mobile Safari/537.36', 5, true, 'phone'],
  ['Mozilla/5.0 (Linux; Android 16; SM-X910) AppleWebKit/537.36 Chrome/146.0 Safari/537.36', 5, true, 'tablet'],
  ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/146.0 Safari/537.36', 10, false, 'computer'],
]) assert.equal(deviceOf(ua, touches, app), is, `${is}: ${ua.slice(13, 60)}`);
ok('what the device is called');

// on the website a league's words are its own, all of them; in the store app the sentence with a sum in it stays behind
const RULE = 'Ten free pickups a season. After that a pickup costs $1.50 each. Waivers clear at noon!\nThe entry is 200 dollars\nNo trades after the deadline.';
assert.equal(withoutSums(RULE), RULE, 'the website says everything');
assert.equal(namesSum(RULE), false);
globalThis.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' };
assert.equal(namesSum(RULE), true);
assert.equal(withoutSums(RULE), 'Ten free pickups a season. Waivers clear at noon!\nNo trades after the deadline.');
assert.equal(withoutSums('$1 per point'), '', 'nothing left when the sum is the sentence');
assert.equal(withoutSums('Three goals beat 2 assists. 1.5 points a goal.'), 'Three goals beat 2 assists. 1.5 points a goal.', 'a number is not a sum');
// the money by its name is a sum too: the App Store page says the app shows no entry fees or prize pots (§9.187)
assert.equal(withoutSums('The league’s championship hardware, awarded with the lion’s share of the prize pool.'), '', 'a trophy’s story that is only about the money');
assert.equal(withoutSums('The entry fee is due by the draft. Lineups lock at puck drop.'), 'Lineups lock at puck drop.');
assert.equal(withoutSums('From this season the prize pool is split 60% regular season and 40% playoffs. Each pot pays 1st / 2nd / 3rd 60 / 30 / 10.'), 'Each pot pays 1st / 2nd / 3rd 60 / 30 / 10.', 'which is why a section headed Money stays behind whole');
assert.equal(withoutSums('The prize is a round at the pub. Last place wears the dress.'), 'The prize is a round at the pub. Last place wears the dress.', 'what friends play for is theirs to say');
assert.equal(withoutSums('Most points at the end of the regular season wins the regular-season pot.'), 'Most points at the end of the regular season wins the regular-season pot.', 'a league’s own word for its race stays');
for (const t of ['Money', 'The money', ' Dues ', 'Entry fee', 'Entry fees', 'Buy-in', 'Prize pool', 'Prize money', 'Payouts', 'Fees', 'Cash']) assert.equal(aboutMoney(t), true, `${t} is a section about money`);
for (const t of ['Format', 'Prizes', 'Trophies', 'Pickups', 'Trades', 'Money puck night', 'Keepers']) assert.equal(aboutMoney(t), false, `${t} is not`);
delete globalThis.Capacitor;
assert.equal(aboutMoney('Money'), false, 'the website shows every section');
assert.equal(withoutSums('awarded with the lion’s share of the prize pool.'), 'awarded with the lion’s share of the prize pool.', 'and every word');
ok('a sum stays on the website');

// the member's own leagues of the page's kind: one being played ahead of one being set up, none they only watch
const l = (league_id, kind, more = {}) => ({ league_id, slug: `l${league_id}`, name: `League ${league_id}`, kind, status: 'active', role: 'gm', ...more });
const mine = [l(1, 'fantasy'), l(2, 'predict'), l(3, 'fantasy', { status: 'setup' }), l(4, 'fantasy', { role: 'spectator' })];
const ids = (xs) => xs.map((x) => x.league_id);
assert.deepEqual(ids(withPage(mine, 'fantasy')), [1, 4], 'the scoreboard is theirs to watch');
assert.deepEqual(ids(withPage(mine, 'fantasy', true)), [1], 'the lineup is their own');
assert.deepEqual(ids(withPage([mine[1], mine[2]], 'fantasy')), [3], 'a league being set up when it is all there is');
assert.deepEqual(ids(withPage([mine[0]], 'predict')), []);
ok('the leagues that have a page');

// a league that didn't open isn't asked for again straight away, and is once one has opened or time has passed
const kept = new Map();
globalThis.sessionStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
assert.equal(mayTry(6, 1000), true);
assert.equal(mayTry(6, 5000), false, 'the page loaded again and it is still the wrong league');
assert.equal(mayTry(7, 6000), true, 'another league is another try');
assert.equal(mayTry(7, 40_000), true, 'and so is a while later');
opened();
assert.equal(mayTry(7, 41_000), true);
delete globalThis.sessionStorage;
assert.equal(mayTry(6, 1000), true, 'no storage, one try');
ok('no going round and round');

// his games added up; a figure none of them carries is missing, never 0
const log = [{ date: '2026-12-26', stats: { g: 1, a: 2, pts: 3, pim: 2 } }, { date: '2026-12-20', stats: { g: 0, a: 1, pts: 1, pim: 0 } }, { date: '2026-11-01', stats: { g: 2, a: 0, pts: 2, pim: 4 } }];
assert.deepEqual(sumGames(log), { g: 3, a: 3, pts: 6, pim: 6 });
assert.equal(sumGames(log).fow, undefined);
assert.deepEqual(sumGames([]), {});
const NOON = Date.parse('2026-12-28T17:00:00Z');
assert.deepEqual(ownLine(false, 3, sumGames(log)), { big: '6 pts', sub: '3 G · 3 A · 3 GP' });
assert.deepEqual(ownLately(false, log, 14, NOON), { big: '4 pts', sub: '1 G · 3 A · 2 GP' });
assert.deepEqual(ownLately(false, log.slice(2), 14, NOON), { big: '–', sub: 'no games' });
assert.deepEqual(ownLine(true, 2, { w: 1, sv: 57, ga: 3 }), { big: '1 win', sub: '.950 SV% · 2 GP' });
assert.deepEqual(ownLine(true, 1, { w: 0, sv: 0, ga: 0 }), { big: '0 wins', sub: '1 GP' });
assert.deepEqual(ownLine(true, null, null), { big: '–', sub: 'no games' });
ok('a player’s own numbers');

// a category this season's table doesn't keep leaves last season's pace alone; it isn't a season without a penalty
const p = { id: 1, pos: 'C', proj: 100, proj_gp: 80, last_stats: { gp: 80, g: 40, pim: 80 } };
assert.equal(perGame(p, { gp: 30, totals: { g: 30 } }, ['g', 'pim']).pim, 1);
assert.equal(perGame(p, { gp: 30, totals: { g: 30, pim: 0 } }, ['g', 'pim']).pim, 0.5);
assert.equal(perGame({ ...p, last_stats: null }, { gp: 30, totals: { g: 30 } }, ['pim']).pim, 0, 'with nothing to go on it is nothing');
ok('a missing category is unknown, not nought');

// a badge has room for four letters: a short name that fits is the badge, and one written out in full gives way to the initials
for (const [short, name, is] of [
  ['SaK', 'She’s A Keeper', 'SAK'], ['Pond', 'Pond League', 'POND'], ['Sunday', 'Sunday Crew', 'SC'], ['Awards night', null, 'AN'], ['Traitors', 'Traitors', 'TRA'],
  [null, 'The Love Is Blind Pool', 'TLIB'], [null, 'Pod 🏒 Squad', 'PS'], [' ', 'Élan', 'ÉLA'], [null, null, ''],
]) assert.equal(badgeLetters(short, name), is, `${short} / ${name}`);
ok('the letters on a badge');

console.log('right page tests passed');
