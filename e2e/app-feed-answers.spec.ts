import { expect, type Page, test } from './fixtures';
import { fantasy, json, open, PLAYERS, SEATS } from './member';

// An answer from the sports feed that came without its numbers (30 December 2026, docs/DEVELOPMENT.md §9.178), with
// Supabase mocked. The pages read an answer's lists as they come, and one that came back as `{}` took the whole screen
// down with it: NHL centre's standings, schedule, leaders and clubs, and every fan zone (seen in the simulator on a
// made-up league, whose feed answers `{}` for what it wasn't given). Such an answer is a read that failed
// (src/lib/hubWhole.ts): the page says so and offers to ask again, keeps what it last had when it has something, and
// never shows a copy kept from before it learned to read a part.

const stand = (team_id: number, points: number, rank: number) => ({ team_id, points, today: 0, yesterday: 12.5, last7: 80, games: 120, rank, moves: 3, bench: 40, bench_today: 0, league_id: 5 });
const season = () => ({
  ...fantasy({ phase: 'season' }),
  teams: SEATS.map((t) => ({ ...t, user_id: t.user_id ?? `other-${t.id}`, gm_name: t.gm_name || `GM ${t.id}` })),
  rosters: PLAYERS.slice(0, 24).map((p, i) => ({ player_id: p.id, team_id: (i % 4) + 1, slot: i < 8 ? 'C' : 'BN', acquired: 'draft', acquired_at: '2026-10-01T00:00:00Z', keeper: false, prev_fp: null, pin: null, league_id: 5 })),
  standings: [stand(2, 512.5, 1), stand(1, 498, 2), stand(3, 401.25, 3), stand(4, 388, 4)],
  fan_leagues: [{ key: 'nhl', name: 'NHL', sport: 'hockey', sort: 1 }, { key: 'nfl', name: 'NFL', sport: 'football', sort: 2 }],
});
const ROW = (abbrev: string, name: string, div: string) => ({ abbrev, name, common: name, logo: null, conf: 'Western', confAbbrev: 'W', div, divAbbrev: div[0], gp: 39, w: 27, l: 8, otl: 4, pts: 58, pct: 0.74, row: 20, rw: 18, gf: 140, ga: 100, diff: 40, home: '10-2-1', away: '10-2-1', l10: '9-1-0', streak: 'W3', clinch: null });
const TABLE = { asOf: 'now', rows: [ROW('EDM', 'Harbour City Otters', 'Pacific'), ROW('BOS', 'Lantern Bay Owls', 'Atlantic')] };
const WEEK = { prev: null, next: null, days: [{ date: '2026-12-30', games: [] }] };
const LEADERS = { skaters: { points: [{ id: 21, name: 'Casey Northwind', num: 9, pos: 'C', team: 'EDM', logo: null, headshot: null, value: 60 }] }, goalies: {} };
const CLUB = { abbrev: 'EDM', roster: { forwards: [{ id: 31, name: 'Robin Halloway', num: 14, pos: 'C', shoots: 'L', ht: 73, wt: 195, born: '1999-04-02', country: 'CAN', headshot: null }], defense: [], goalies: [] }, stats: null, week: null };

// The feed as the test says it is: what it answers for each task (`{}` for anything it wasn't given, as the made-up
// league's does), how long it takes, and what it was asked for.
async function feed(page: Page, answers: Record<string, unknown> = {}) {
  const at = { answers, wait: 0, down: false, asked: [] as string[] };
  await page.route(/\/functions\/v1\/nhl-hub/, async (route) => {
    const task = new URL(route.request().url()).searchParams.get('task') ?? '';
    at.asked.push(task);
    if (at.wait) await new Promise((go) => setTimeout(go, at.wait));
    if (at.down) return route.fulfill(json({ error: 'down' }, 503)).catch(() => {});
    return route.fulfill(json(task in at.answers ? at.answers[task] : {})).catch(() => {});
  });
  return at;
}
const POST = 'Something hit the post';
// the copies this phone keeps of the feed's answers (src/lib/hubKeep.ts)
const kept = (page: Page) => page.evaluate(() => new Promise<string[]>((done) => {
  const req = indexedDB.open('sp-hub-keep', 1);
  req.onupgradeneeded = () => { req.result.createObjectStore('answers', { keyPath: 'key' }); };
  req.onsuccess = () => { const k = req.result.transaction('answers').objectStore('answers').getAllKeys(); k.onsuccess = () => { done(k.result.map(String)); req.result.close(); }; k.onerror = () => done([]); };
  req.onerror = () => done([]);
}));

const TABS: { name: string; to: string; task: string; lost: RegExp; whole: unknown; back: RegExp }[] = [
  { name: 'the standings', to: 'nhl?t=standings', task: 'standings', lost: /Couldn’t load the NHL’s numbers just now/, whole: TABLE, back: /Harbour City/ },
  { name: 'the schedule', to: 'nhl?t=schedule', task: 'schedule', lost: /Couldn’t load the NHL’s numbers just now/, whole: WEEK, back: /Off day\./ },
  { name: 'the leaders', to: 'nhl?t=leaders', task: 'leaders', lost: /Couldn’t load the leaders just now/, whole: LEADERS, back: /Casey Northwind/ },
];
for (const t of TABS) {
  test(`NHL centre, ${t.name}: an answer without its numbers says it couldn’t be read, comes back whole, and what the phone kept stays`, async ({ page }) => {
    await open(page, season());
    const hub = await feed(page);
    await page.goto(`./#/${t.to}`);
    const lost = page.getByText(t.lost), again = page.getByRole('button', { name: 'Try again' });
    await expect(lost).toBeVisible({ timeout: 30_000 });
    await expect(again).toBeVisible();
    await expect(page.getByText(POST)).toHaveCount(0);
    // a tap is answered at once, and the words stand while it is asked for again
    const before = hub.asked.filter((x) => x === t.task).length;
    await again.click();
    await expect(page.getByRole('button', { name: 'Trying again…' })).toBeDisabled();
    await expect(lost).toBeVisible();
    await expect.poll(() => hub.asked.filter((x) => x === t.task).length).toBe(before + 1);
    await expect(again).toBeVisible({ timeout: 5000 });
    // the feed is itself again: one tap, and the page is whole
    hub.answers[t.task] = t.whole;
    await again.click();
    await expect(page.getByText(t.back).first()).toBeVisible();
    await expect(lost).toHaveCount(0);
    await expect.poll(async () => (await kept(page)).some((k) => k.startsWith(`${t.task}:`))).toBe(true);
    // and the feed loses its numbers again: the page opens on what the phone kept, and says nothing of it
    hub.answers[t.task] = {};
    await page.reload();
    await expect(page.getByText(t.back).first()).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => hub.asked.filter((x) => x === t.task).length).toBeGreaterThan(before + 2);
    await page.waitForTimeout(400);
    await expect(page.getByText(t.back).first()).toBeVisible();
    await expect(lost).toHaveCount(0);
    await expect(page.getByText(POST)).toHaveCount(0);
  });
}

test('NHL centre, a club: its sheet says it couldn’t be read, and is there on the next try', async ({ page }) => {
  await open(page, season());
  const hub = await feed(page);
  await page.goto('./#/nhl?t=teams');
  await page.getByRole('button', { name: /EDM/ }).first().click({ timeout: 30_000 });
  const lost = page.getByText(/Couldn’t load the club just now/);
  await expect(lost).toBeVisible();
  await expect(page.getByText(POST)).toHaveCount(0);
  hub.answers.team = CLUB;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Robin Halloway')).toBeVisible();
  await expect(lost).toHaveCount(0);
});

// a fan zone reads three answers and another league's reads three more: none of them takes the page down
for (const [name, to, lost] of [
  ['an NHL club’s fan zone', 'fans/EDM', /Couldn’t load the Edmonton fan zone just now/], ['its outlook', 'fans/EDM/outlook', /Couldn’t load the Edmonton fan zone just now/],
  ['another league’s fan zones', 'fans/nfl', /Couldn’t load the NFL just now/],
] as const) test(`${name}: an answer without its numbers says it couldn’t be read`, async ({ page }) => {
  await open(page, season(), { fan_index: {} });
  await feed(page);
  await page.goto(`./#/${to}`);
  await expect(page.getByText(lost).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Try again' }).first()).toBeVisible();
  await expect(page.getByText(POST)).toHaveCount(0);
});

// A copy kept from before the page learned to read a part (the feed keeps copies too, and hands them out): the page waits
// for a whole one, where it used to open on the old one and come down before the new one landed.
test('a copy the phone kept without its table is not shown: the page waits for a whole one', async ({ page }) => {
  await open(page, season());
  const hub = await feed(page, { standings: TABLE });
  hub.wait = 1200;
  await page.addInitScript(() => {
    const req = indexedDB.open('sp-hub-keep', 1);
    req.onupgradeneeded = () => { req.result.createObjectStore('answers', { keyPath: 'key' }); };
    req.onsuccess = () => { req.result.transaction('answers', 'readwrite').objectStore('answers').put({ key: 'standings:nhl', at: Date.now() - 864e5, body: { asOf: 'now' } }); };
  });
  await page.goto('./#/nhl?t=standings');
  await expect(page.getByRole('heading', { name: 'NHL centre' })).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => kept(page)).toContain('standings:nhl');
  await expect(page.getByText(POST)).toHaveCount(0);
  await expect(page.getByText(/Harbour City/).first()).toBeVisible();
  await expect(page.getByText(POST)).toHaveCount(0);
  await expect(page.getByText(/Couldn’t load/)).toHaveCount(0);
});

// A feed that goes on failing is asked less and less often (src/lib/waiting.ts): after ten seconds, then twenty more,
// then forty. The page used to forget between asks that it was waiting, and asked every ten seconds for as long as it
// stood open: every phone on the page, each one a call to the function.
test('a feed that stays down is asked less and less often, not every ten seconds', async ({ page }) => {
  await open(page, season());
  const hub = await feed(page, { standings: TABLE });
  hub.down = true;
  await page.clock.install();
  await page.goto('./#/nhl?t=standings');
  await expect(page.getByText(/Couldn’t load the NHL’s numbers just now/)).toBeVisible({ timeout: 30_000 });
  const asks = () => hub.asked.filter((x) => x === 'standings').length;
  expect(asks()).toBe(1);
  // time goes by a second at a time, with a moment for each answer to come back
  const pass = async (seconds: number) => { for (let s = 0; s < seconds; s++) { await page.clock.runFor(1000); await page.waitForTimeout(25); } };
  await pass(62);
  // asked at about 10 and 30 seconds; every ten seconds would be six by now
  expect(asks()).toBeGreaterThanOrEqual(2);
  expect(asks()).toBeLessThanOrEqual(3);
  await pass(80);
  // and once more at about 70: every ten seconds would be fourteen
  expect(asks()).toBeLessThanOrEqual(5);
  await expect(page.getByText(/Couldn’t load the NHL’s numbers just now/)).toBeVisible();
  // the feed is back: the next ask lands, by itself
  hub.down = false;
  await pass(170);
  await expect(page.getByText(/Harbour City/).first()).toBeVisible();
});
