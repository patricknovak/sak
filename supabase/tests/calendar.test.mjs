// "Add to calendar": the calendar file and a pool's deadlines (src/lib/ics.ts)
import assert from 'node:assert/strict';
import { ics, leagueDates, lockPath, poolDeadlines } from '../../src/lib/ics.ts';
import { comingDates, comingPath } from '../../src/lib/comingDates.ts';

const now = Date.UTC(2026, 11, 20, 12);
const link = (p) => `https://app.superpoolsai.com/#${p}`;
const ev = poolDeadlines({ id: 7, name: 'Pod Squad' },
  [{ game: 3, title: 'NFL pick\'em', round: 'week 16', at: '2026-12-24T18:00:00Z', matches: 16 }, { game: 4, title: 'Old', round: 'week 1', at: '2026-12-01T00:00:00Z' }],
  [{ id: 1, title: 'Who wins, Chiefs; or Bills?', closes_at: '2026-12-22T01:00:30Z' }, { id: 2, title: 'Over 44.5?', closes_at: '2026-12-22T01:00:00Z' },
   { id: 3, title: 'First to score', closes_at: '2026-12-23T01:00:00Z' }, { id: 4, title: 'Gone', closes_at: '2026-12-19T01:00:00Z' }],
  link, (l) => `/picks?g=${l.game}`, now);
assert.equal(ev.length, 3, 'past deadlines are left out, and the same minute is one entry');
assert.equal(ev[0].title, '2 questions close in Pod Squad');
assert.equal(ev[1].title, 'Closes: First to score');
assert.equal(ev[2].title, "Picks lock: NFL pick'em");
assert.equal(ev[2].url, 'https://app.superpoolsai.com/#/picks?g=3');
assert.match(ev[2].note, /^Week 16 locks now in Pod Squad, 16 to pick\./);

const file = ics('Pod Squad', ev, new Date(now));
assert.ok(file.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
assert.ok(file.endsWith('END:VCALENDAR\r\n'));
assert.equal(file.split('BEGIN:VEVENT').length - 1, 3);
assert.ok(file.includes('DTSTART:20261224T180000Z'));
assert.ok(file.includes('DTEND:20261224T181500Z'));
assert.ok(file.includes('TRIGGER:-PT60M'));
assert.ok(file.includes('Who wins\\, Chiefs\\; or Bills?\\nOver 44.5?'), 'the format\'s punctuation is escaped');
for (const line of file.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, `a line is too long: ${line}`);
assert.equal(ics('x', [{ uid: 'a', title: 'é'.repeat(60), start: new Date(now) }]).replace(/\r\n /g, '').includes('é'.repeat(60)), true, 'folding never splits a letter');
// the same deadline twice is the same entry to a calendar
assert.equal(poolDeadlines({ id: 7, name: 'P' }, [{ game: 3, title: 't', round: 'r', at: '2026-12-24T18:00:00Z' }], [], link, () => '/x', now)[0].uid, ev[2].uid);
const lg = leagueDates({ id: 1, name: 'SaK', keeper_deadline: '2026-09-01T00:00:00Z', draft_at: '2027-09-27T23:00:00Z', trade_deadline: '2027-03-05T20:00:00Z', pick_seconds: 90, draft_rounds: 18 }, link, now);
assert.deepEqual(lg.map((e) => e.title), ['Trade deadline: SaK', 'Draft night: SaK'], 'only what is still ahead, soonest first');
assert.equal(lg[1].minutes, 180);
assert.equal(lg[1].note, '18 rounds, 90 seconds a pick. The draft room opens in the app.');
assert.ok(ics('SaK', lg).includes('TRIGGER:-PT1440M'));
// a calendar that leaves URL out when it takes a file in still has the way back, in the words
const flat = file.replace(/\r\n /g, '');
assert.match(flat, /DESCRIPTION:Week 16 locks now in Pod Squad\\, 16 to pick\.[^\r]*\\n\\nhttps:\/\/app\.superpoolsai\.com\/#\/picks\?g=3\r/);
assert.ok(!ics('x', [{ uid: 'a', title: 't', start: new Date(now) }]).includes('DESCRIPTION'), 'nothing to say, nothing said');
console.log('calendar: ok');

// a calendar a phone subscribes to says how often to read it again, and a lock opens where its picks are made
const sub = ics('Pod Squad', ev, new Date(now), { refreshHours: 4 });
assert.ok(sub.includes('REFRESH-INTERVAL;VALUE=DURATION:PT4H\r\n') && sub.includes('X-PUBLISHED-TTL:PT4H\r\n'));
assert.ok(!file.includes('REFRESH-INTERVAL'), 'a file handed over once has no refresh');
assert.equal(lockPath({ game: 9, kind: 'survivor' }), '/survivor');
assert.equal(lockPath({ game: 9, kind: 'score' }), '/predictor');
assert.equal(lockPath({ game: 9, kind: 'pickem' }), '/picks?g=9');

// the reminder for a pool waiting on its playoffs: one set of words for the page's file and the Worker's (§9.142)
const at = Date.parse('2026-12-28T17:00:00Z');
const friend = comingDates('nfl-post-2026', { pool: 'Third Floor Pool', league: 77, host: false, by: 'Dana', seat: 'You are Pat in there.', link: () => 'https://app.superpoolsai.com/j/redzone1?src=calendar' }, at);
assert.deepEqual(friend.map((e) => [e.title, e.start.toISOString(), e.uid]), [
  ['Fill in your bracket: Third Floor Pool', '2027-01-11T14:00:00.000Z', 'opens-77-nfl-post-2026@superpoolsai.com'],
  ['First game, brackets lock: Third Floor Pool', '2027-01-16T21:30:00.000Z', 'locks-77-nfl-post-2026@superpoolsai.com']]);
assert.equal(friend[0].note, 'Fill it in before the first game, Saturday, January 16 at 4:30 PM Eastern. Not in the pool yet? Dana has to add it first. You are Pat in there.');
assert.equal(comingDates('nfl-post-2026', { pool: 'P', league: 1, host: true, link: (p) => p }, at)[0].title, 'Add the bracket to P');
assert.equal(comingDates('nfl-post-2026', { pool: 'P', league: 1, host: false, link: (p) => p }, Date.parse('2027-01-12T00:00:00Z')).length, 1, 'once it is open, only the first game is ahead');
for (const no of ['made-up', 'constructor', '__proto__']) assert.deepEqual(comingDates(no, { pool: 'P', league: 1, host: true, link: (p) => p }, at), []);
assert.equal(comingPath('nfl-post-2026', 'redzone1'), '/cal/coming/nfl-post-2026/redzone1.ics');
assert.equal(comingPath('nfl-post-2026', null), '/cal/coming/nfl-post-2026.ics');
