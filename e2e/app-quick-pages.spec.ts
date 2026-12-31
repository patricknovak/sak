import { expect, type Page, test } from './fixtures';
import { fantasy, IN_DAYS, json, open, PLAYERS, pool, seat, SEATS } from './member';
import { unsaid } from './heard';
import { NHL } from '../src/lib/sport';

// How a page arrives (28 December 2026, docs/DEVELOPMENT.md §9.152 and §9.153), with Supabase mocked: in one piece, so
// nothing that comes in late moves what is being read; at its top, and back where the reader was; with its code there
// before the tap; and never saying there is nothing while it is still asking.

const stand = (team_id: number, points: number, rank: number) => ({ team_id, points, today: 0, yesterday: 12.5, last7: 80, games: 120, rank, moves: 3, bench: 40, bench_today: 0, league_id: 5 });
const season = () => ({
  ...fantasy({ phase: 'season' }),
  teams: SEATS.map((t) => ({ ...t, user_id: t.user_id ?? `other-${t.id}`, gm_name: t.gm_name || `GM ${t.id}` })),
  rosters: PLAYERS.slice(0, 24).map((p, i) => ({ player_id: p.id, team_id: (i % 4) + 1, slot: i < 8 ? 'C' : 'BN', acquired: 'draft', acquired_at: '2026-10-01T00:00:00Z', keeper: false, prev_fp: null, pin: null, league_id: 5 })),
  standings: [stand(2, 512.5, 1), stand(1, 498, 2), stand(3, 401.25, 3), stand(4, 388, 4)],
  messages: [{ id: 7, league_id: 5, channel: 'general', team_id: 2, body: 'Two goals already', kind: 'user', meta: null, reply_to: null, deleted: false, created_at: new Date(Date.now() - 60_000).toISOString() }],
});
const OFFER = { id: 31, league_id: 5, from_team: 2, to_team: 1, status: 'proposed', parties: null, accepted_by: null, note: null, created_at: new Date(Date.now() - 3_600_000).toISOString(), trade_items: [] };
const DARE = { id: 41, league_id: 5, title: 'Most points this week', status: 'open', creator_team: 3, opponent_team: 1, stake: 50, created_at: new Date().toISOString() };

// answers a table late, or not at all
const late = (page: Page, table: string, ms: number, data: unknown) => page.route(new RegExp(`/rest/v1/${table}\\?`), async (route) => {
  if (ms === Infinity) return;
  await new Promise((go) => setTimeout(go, ms));
  await route.fulfill(json(data)).catch(() => { /* the page has gone */ });
});
// the first of the players nobody owns, which is what the Players page opens on
const FIRST = (page: Page) => page.getByText('Casey WingerY24');
const top = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

// how far the page has been pushed about by what came in, as the browser itself measures it
async function watchJumps(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { jumped: number; what: string[] };
    w.jumped = 0; w.what = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean; sources: { node?: Node }[] }[]) {
        w.jumped += e.value;
        w.what.push(`${e.value.toFixed(3)} ${e.sources.map((s) => (s.node?.textContent ?? '').slice(0, 40)).join(' | ')}`);
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
  return {
    from: () => page.evaluate(() => { const w = window as unknown as { jumped: number; what: string[] }; w.jumped = 0; w.what = []; }),
    so_far: () => page.evaluate(() => { const w = window as unknown as { jumped: number; what: string[] }; return { by: w.jumped, what: w.what }; }),
  };
}

test('what waits on an answer comes in with the home, not over it', async ({ page }) => {
  const jumps = await watchJumps(page);
  await open(page, season());
  await late(page, 'trades', 700, [OFFER]);
  await late(page, 'bets', 300, [DARE]);
  await page.goto('./#/');
  await expect(page.getByText('Welcome, Theo')).toBeVisible({ timeout: 30_000 });
  await jumps.from();
  await expect(page.getByText(/sent you a trade offer/)).toBeVisible();
  await expect(page.getByText(/challenged you/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Standings' })).toBeVisible();
  await page.waitForTimeout(500);
  const { by, what } = await jumps.so_far();
  expect(by, what.join('\n')).toBeLessThan(0.01);
});

test('a read that never comes back holds a page for three seconds at most', async ({ page }) => {
  await open(page, season());
  await late(page, 'trades', Infinity, []);
  await page.goto('./#/');
  await expect(page.getByText('Welcome, Theo')).toBeVisible({ timeout: 30_000 });
  // the numbers are not shown yet, and a shape stands in for them
  await expect(page.locator('.held')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Standings' })).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Standings' })).toBeVisible({ timeout: 5000 });
  await expect(page.locator('.held')).toHaveCount(0);
});

test('a page opens at its top, the second time too, and going back lands where the reader was', async ({ page }) => {
  await open(page, season());
  await page.goto('./#/players');
  await expect(FIRST(page)).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => window.scrollTo(0, 1400));
  await expect.poll(() => top(page)).toBe(1400);
  // somewhere else, from the dock
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Standings' })).toBeVisible();
  expect(await top(page), 'the next page opens at its top').toBe(0);
  await page.goBack();
  await expect(FIRST(page)).toBeAttached();
  await expect.poll(() => top(page), { message: 'and back is where it was left' }).toBe(1400);
  // opened afresh, a page already seen starts from its top again
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect.poll(() => top(page)).toBe(0);
  await page.evaluate(() => { location.hash = '#/players'; });
  await expect(FIRST(page)).toBeVisible();
  expect(await top(page)).toBe(0);
  // something else picked on the same page leaves it where it is
  await page.evaluate(() => window.scrollTo(0, 600));
  await page.evaluate(() => { location.hash = '#/players?t=advisor'; });
  await page.waitForTimeout(300);
  expect(await top(page)).toBeGreaterThan(0);
});

test('a page loaded again comes back to its place, however long its numbers take', async ({ page }) => {
  await open(page, season());
  await page.goto('./#/players');
  await expect(FIRST(page)).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => window.scrollTo(0, 1200));
  await expect.poll(() => top(page)).toBe(1200);
  await late(page, 'league_players', 1500, PLAYERS);
  // moved a little more in the same breath as it is loaded again: the browser hasn't told of that scroll yet
  const loaded = page.waitForEvent('load');
  await page.evaluate(() => { window.scrollTo(0, 1250); location.reload(); });
  await loaded;
  await expect.poll(() => top(page), { timeout: 20_000 }).toBe(1250);
  // the reader's own finger ends it: nothing takes the page back
  await page.mouse.move(200, 500);
  await page.mouse.wheel(0, -900);
  await expect.poll(() => top(page)).toBeLessThan(600);
  const at = await top(page);
  await page.waitForTimeout(1300);
  expect(Math.abs(await top(page) - at)).toBeLessThan(4);
});

test('an iPhone has a picture of the page behind a swipe back, and its own try at the place never moves a page', async ({ page }) => {
  // the phone draws one only of a step the browser may put back itself, so that is how each is left; the try comes straight
  // after popstate and is called off there
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'vendor', { get: () => 'Apple Computer, Inc.' });
    (window as unknown as { popped: string[] }).popped = [];
  });
  await open(page, season());
  await page.goto('./#/players');
  await expect(FIRST(page)).toBeVisible({ timeout: 30_000 });
  // heard after the app's own
  await page.evaluate(() => window.addEventListener('popstate', () => { (window as unknown as { popped: string[] }).popped.push(history.scrollRestoration); }));
  const left = () => page.evaluate(() => history.scrollRestoration);
  await page.evaluate(() => window.scrollTo(0, 1400));
  await expect.poll(() => top(page)).toBe(1400);
  expect(await left(), 'the page about to be left').toBe('auto');
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Standings' })).toBeVisible();
  expect(await left(), 'the page about to be swiped away').toBe('auto');
  await page.goBack();
  await expect(FIRST(page)).toBeAttached();
  await expect.poll(() => top(page)).toBe(1400);
  expect(await page.evaluate(() => (window as unknown as { popped: string[] }).popped)).toEqual(['manual']);
  await expect.poll(left, { message: 'and left to the phone again, for the next swipe' }).toBe('auto');
});

test('the dock comes back the way it was left, from the page’s first moment', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, season());
  await page.goto('./#/players');
  await expect(FIRST(page)).toBeVisible({ timeout: 30_000 });
  const dock = page.locator('[data-dock]'), away = page.locator('[data-dock][data-folded]');
  await expect(dock.getByText('Home')).toBeVisible();
  // reading down folds its names away
  await page.mouse.move(200, 500);
  await page.mouse.wheel(0, 1200);
  await expect(away).toHaveCount(1);
  await expect.poll(() => top(page)).toBe(1200);
  await dock.getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('heading', { name: 'Standings' })).toBeVisible();
  await expect(away, 'a page opened at its top has them').toHaveCount(0);
  // every state the dock is in once the page gone back to is there
  await page.evaluate(() => {
    const w = window as unknown as { docks: string[] };
    w.docks = [];
    const note = () => { if (document.querySelector('main')?.textContent?.includes('Casey Winger')) w.docks.push(document.querySelector('[data-dock]')!.hasAttribute('data-folded') ? 'away' : 'there'); };
    new MutationObserver(note).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-folded'] });
  });
  await page.goBack();
  await expect(away).toHaveCount(1);
  await expect.poll(() => top(page)).toBe(1200);
  await page.waitForTimeout(400);
  expect(new Set(await page.evaluate(() => (window as unknown as { docks: string[] }).docks))).toEqual(new Set(['away']));
  // and a finger moving up still brings them back
  await page.mouse.wheel(0, -200);
  await expect(away).toHaveCount(0);
});

const file = (page: Page, name: string) => page.evaluate((n) => performance.getEntriesByType('resource').some((e) => new RegExp(`/assets/${n}-`).test(e.name)), name);

// nothing gets through from here: the site doesn't answer either, which is how a page knows it is the signal
const noSite = async (page: Page) => {
  await page.route((u) => u.port === '4174', (route) => route.abort());
};
const loads = (page: Page) => { const n = { again: 0 }; page.on('load', () => { n.again++; }); return n; };

test('the places in the dock open with no connection once the home has settled', async ({ page }) => {
  await open(page, season(), {}, false);
  await page.goto('./#/');
  await expect(page.getByText('Welcome, Theo')).toBeVisible({ timeout: 30_000 });
  // one file at a time, the finder's last
  await expect.poll(() => file(page, 'QuickFind'), { message: 'all of them are on their way before they are asked for', timeout: 20_000 }).toBe(true);
  for (const name of ['MyTeam', 'TeamForecast', 'Scoreboard', 'Chat', 'NHL']) expect(await file(page, name), name).toBe(true);
  // from here no code comes through at all, so a page that draws had everything it needed
  const seen = loads(page);
  await noSite(page);
  await page.getByRole('link', { name: 'Chat', exact: true }).first().click();
  await expect(page.getByText('Two goals already')).toBeVisible();
  await page.getByRole('link', { name: 'NHL centre', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'NHL centre' })).toBeVisible();
  await page.getByRole('link', { name: 'Lineup', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Theo’s Team' })).toBeVisible();
  // to its foot: what the lineup draws there came with it
  await expect(page.getByRole('heading', { name: 'The long view' })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByText(/Couldn’t load|Something hit the post/)).toHaveCount(0);
  expect(seen.again, 'and nothing loaded the site again').toBe(0);
});

// Until 28 December 2026 a page whose file couldn't be had was taken for one a new version replaced, and the site was
// loaded again: with no signal, that left the browser's own page in place of the league
test('a page out of reach says so, leaves the rest of the site up, and opens by itself when the signal is back', async ({ page, context }) => {
  await open(page, season(), {}, false);
  await page.goto('./#/');
  await expect(page.getByText('Welcome, Theo')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => file(page, 'QuickFind'), { timeout: 20_000 }).toBe(true);
  // an iPhone's browser remembers a script it couldn't have, and doesn't look for it again while the site is open. Chromium
  // forgets, so the test remembers for it
  const failed = new Set<string>();
  page.on('requestfailed', (r) => { if (r.resourceType() === 'script') failed.add(r.url()); });
  await context.route('**/assets/*.js', (route) => (route.request().resourceType() === 'script' && failed.has(route.request().url()) ? route.abort() : route.fallback()));
  const seen = loads(page);
  await context.setOffline(true);
  await page.evaluate(() => { location.hash = '#/standings'; });
  const lost = page.getByRole('heading', { name: 'Couldn’t load this page' });
  await expect(lost).toBeVisible();
  // the league is still there, and a page that is here opens
  await page.getByRole('link', { name: /^Chat/ }).first().click();
  await expect(page.getByText('Two goals already')).toBeVisible();
  await page.goBack();
  await expect(lost).toBeVisible();
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(lost).toBeVisible();
  expect(seen.again).toBe(0);
  await context.setOffline(false);
  await expect(page.getByRole('heading', { name: 'Standings', level: 1 })).toBeVisible({ timeout: 20_000 });
  await expect(lost).toHaveCount(0);
  expect(seen.again, 'with nothing loaded again for it').toBe(0);
});

test('a sheet out of reach says it didn’t open and to check the connection', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, season(), {}, false);
  await page.goto('./#/');
  await expect(page.getByText('Welcome, Theo')).toBeVisible({ timeout: 30_000 });
  await context.route('**/assets/QuickFind-*', (route) => route.abort());
  await context.setOffline(true);
  await page.keyboard.press('ControlOrMeta+k');
  const said = page.getByRole('alert').getByText('The search didn’t open. Check your connection and try again.');
  await expect(said).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(said).toHaveCount(0);
  await context.setOffline(false);
  await context.unroute('**/assets/QuickFind-*');
  await page.keyboard.press('ControlOrMeta+k');
  await expect(page.getByRole('dialog', { name: 'Find anything' })).toBeVisible({ timeout: 20_000 });
});

test('a finger on a link fetches the page it leads to before it lifts', async ({ page }) => {
  await open(page, season(), {}, false);
  await page.goto('./#/');
  const all = page.getByRole('heading', { name: 'Standings' }).locator('xpath=ancestor::section[1]').getByRole('link', { name: 'All' });
  await expect(all).toBeVisible({ timeout: 30_000 });
  expect(await file(page, 'Standings')).toBe(false);
  await all.dispatchEvent('pointerdown');
  await expect.poll(() => file(page, 'Standings')).toBe(true);
  expect(page.url()).not.toContain('standings');
});

test('the chat never says it is empty while it is still being read, and says so when it can’t be', async ({ page }) => {
  await open(page, season());
  let answer: 'wait' | 'fail' | 'full' | 'none' = 'wait';
  const waiting: (() => void)[] = [];
  await page.route(/\/rest\/v1\/messages\?/, async (route) => {
    if (answer === 'wait') await new Promise<void>((go) => waiting.push(go));
    if (answer === 'fail') return route.fulfill(json({ message: 'down' }, 500)).catch(() => {});
    return route.fulfill(json(answer === 'none' ? [] : season().messages)).catch(() => {});
  });
  await page.goto('./#/chat');
  await expect(page.getByRole('button', { name: 'Everything' })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(700);
  await expect(page.getByText(/No messages yet/)).toHaveCount(0);
  answer = 'fail';
  waiting.splice(0).forEach((go) => go());
  await expect(page.getByText(/Couldn’t load the chat just now/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/No messages yet/)).toHaveCount(0);
  answer = 'full';
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Two goals already')).toBeVisible();
  await expect(page.getByText(/Couldn’t load the chat just now/)).toHaveCount(0);
});

test('a chat with nothing in it says so once it has been read', async ({ page }) => {
  await open(page, { ...season(), messages: [] });
  await page.goto('./#/chat');
  await expect(page.getByText(/No messages yet/)).toBeVisible({ timeout: 30_000 });
});

// ---- a prediction pool
const row = (team_id: number, rank: number, score: number) => ({ team_id, rank, score, line: `${score} right`, move: null, alive: null, possible: 40 });
const GAME = { id: 3, kind: 'pickem', title: 'NFL pick’em', drawn: null, locked: false, series: null, status: 'open', fixture: null, to_pick: 0, next_lock: new Date(Date.now() + 6 * 864e5).toISOString(), from_round: 16, competition: 'nfl' };
const rows = [row(1, 1, 31), row(2, 2, 29), row(3, 3, 22)];
const crew = () => pool([seat(1, 'Marcus', 'Marcus', 'mine'), seat(2, 'Dana', 'Dana', 'taken', { is_commish: true }), seat(3, 'Priya', 'Priya', 'taken')]);
const calls = {
  pool_games_list: [GAME],
  pool_scoreboard: { crown: 'game:3', games: [{ key: 'game:3', kind: 'pickem', link: '/picks?g=3', title: GAME.title, status: 'open', crown: true, members: 3, rows, mine: { ...rows[0], behind: 0 } }] },
  pool_competitions: [{ competition: 'nfl', id: 'nfl', name: 'NFL', short: 'NFL', sport: 'nfl', format: 'rounds', ext_id: 'football/nfl' }],
  pool_game_chances: rows.map((r) => ({ team_id: r.team_id, chance: 1 / 3 })),
};

test('a pool opens in one piece, and asks the server what it runs once', async ({ page }) => {
  const jumps = await watchJumps(page);
  await open(page, { ...crew(), pool_games: [{ id: 3, kind: 'pickem', competition: 'nfl' }], competitions: [{ id: 'nfl', sport: 'nfl', format: 'rounds' }] }, calls);
  const asked: string[] = [];
  page.on('request', (r) => { if (/\/rest\/v1\/pool_games\?/.test(r.url())) asked.push(r.url().split('/rest/v1/')[1]); });
  // each of the home's own reads takes a different while
  let n = 0;
  await page.route(/\/rest\/v1\/rpc\/pool_/, async (route) => { await new Promise((go) => setTimeout(go, 120 + (n++ % 5) * 130)); return route.fallback(); });
  await page.goto('./#/');
  await expect(page.locator('.held')).toBeAttached({ timeout: 30_000 });
  await jumps.from();
  await expect(page.getByText(/chance to win NFL pick’em/)).toBeVisible();
  await page.waitForTimeout(500);
  const { by, what } = await jumps.so_far();
  expect(by, what.join('\n')).toBeLessThan(0.02);
  const runs = asked.filter((u) => u.includes('select=kind%2Ccompetition') || u.includes('select=kind,competition'));
  expect(runs.length, asked.join('\n')).toBe(1);
});

// one match a week is enough to tell the weeks apart
const club = (id: number, name: string, short: string) => ({ id, name, short, logo: null, color: null });
const WEEKS = [16, 17, 18].map((round) => ({ round, first: new Date(Date.now() + (round - 16.5) * 7 * 864e5).toISOString(), last: new Date(Date.now() + (round - 16.4) * 7 * 864e5).toISOString(), matches: 1, done: false, open: 1, picked: 0, points: 0 }));
const board = (round: number, home: string) => ({
  ...GAME, me: 1, winners: null, competition_name: 'NFL', rules: { from_round: 16 }, rounds: [], words: { start: 'kick-off', score: 'points', cap: 120 },
  table: rows.map((r) => ({ team_id: r.team_id, points: r.score, possible: 40, right: r.score, exact: 0, picked: 40, tiebreak: null })),
  pickem: { round, from_round: 16, to_round: 18, word: 'Week', confidence: false, draws: false, size: 1, rounds: WEEKS, tiebreak: null,
    fixtures: [{ id: round, kickoff: new Date(Date.now() + 2 * 864e5).toISOString(), state: 'scheduled', minute: null, home: club(round * 2, home, 'HOM'), away: club(round * 2 + 1, 'Mill Town', 'MIL'), home_score: null, away_score: null, result: null, locked: false, mine: null, picked: 0, split: null, calls: null }] },
});

test('last week’s board, kept on the phone, gives way to this week’s when it lands', async ({ page }) => {
  let now = board(16, 'Harbour City'), wait = 0;
  await open(page, crew(), calls);
  await page.route(/\/rest\/v1\/rpc\/pool_game_board/, async (route) => { await new Promise((go) => setTimeout(go, wait)); return route.fulfill(json(now)).catch(() => {}); });
  await page.goto('./#/picks');
  await expect(page.getByText('Harbour City').first()).toBeVisible({ timeout: 30_000 });
  // a page's own copy is written once it has settled
  await expect.poll(() => page.evaluate(() => new Promise<string>((done) => {
    const req = indexedDB.open('sp-keep');
    req.onsuccess = () => { const all = req.result.transaction('league').objectStore('league').getAllKeys(); all.onsuccess = () => { done(all.result.join(' ')); req.result.close(); }; };
    req.onerror = () => done('');
  }))).toContain('pool.game.3');
  now = board(17, 'Lantern Bay'); wait = 1200;
  await page.reload();
  // what the phone last had is there at once, and the answer lands over it
  await expect(page.getByText('Harbour City').first()).toBeVisible();
  await expect(page.getByText('Lantern Bay').first()).toBeVisible();
  await expect(page.getByText('Harbour City')).toHaveCount(0);
});

test('hockey’s centre is the NHL’s in a football pool too', async ({ page }) => {
  await open(page, { ...crew(), sports: [{ config: { ...NHL, words: { ...NHL.words, centre: 'NFL centre' } } }] }, calls);
  await page.goto('./#/nhl');
  await expect(page.getByRole('heading', { name: 'NHL centre' })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);
  await expect(page.getByText('NFL centre')).toHaveCount(0);
});

// ---- a page that is only a notice (no such question, a page for the host) has the notice for its title. A phone reading the
// screen aloud says where it is by the page's h1, and these four had none (31 December 2026, docs/DEVELOPMENT.md §9.193)
test('a page that is only a notice has a title to read aloud', async ({ page }) => {
  await open(page, crew() as Record<string, unknown>, { ...calls, pool_game_board: board(17, 'Lantern Bay') });
  for (const [at, title] of [['/host', 'For the host'], ['/q/999', 'That question isn’t here'], ['/centre/none', 'No such competition'], ['/sport/none', 'Nothing on yet']] as const) {
    await page.goto(`./#${at}`);
    await expect(page.getByRole('heading', { level: 1, name: title }), at).toBeVisible({ timeout: 30_000 });
    expect(await unsaid(page), at).toEqual([]);
  }
});

// ---- what one page keeps is never handed to another. The centre for a season in rounds and the one for a postseason in
// series both kept theirs as `event:<id>`, each in its own shape, and the NFL's season is the one competition named as its
// sport is: the playoffs' page opened on the season's copy, which has no series, and fell over, every time it was opened
// (31 December 2026, docs/DEVELOPMENT.md §9.193)
test('the playoffs’ centre never opens on what the season’s centre kept', async ({ page }) => {
  const NFL = { id: 'nfl', name: 'NFL', sport: 'nfl', tz: 'America/New_York', ext_id: 'football/nfl', format: 'rounds', active: true, sort: 1 };
  await open(page, { ...crew(), competitions: [NFL] } as Record<string, unknown>, { ...calls, pool_game_board: board(17, 'Lantern Bay') });
  await page.goto('./#/centre/nfl');
  await expect(page.getByRole('heading', { level: 1, name: 'NFL centre' })).toBeVisible({ timeout: 30_000 });
  await page.goto('./#/sport/nfl');
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Something hit the post')).toHaveCount(0);
  // and back: the season's page is still the season's
  await page.goto('./#/centre/nfl');
  await expect(page.getByRole('heading', { level: 1, name: 'NFL centre' })).toBeVisible();
  await expect(page.getByText('Something hit the post')).toHaveCount(0);
});

// ---- and a copy the app can't draw never locks a page. A page opens on what the device kept of it; one that falls over on
// that never reads again, so until 31 December 2026 it fell over at every load, and only signing out cleared the copy. The
// error screen's Reload forgets what the device keeps first, and leaves what the member wrote (§9.193)
test('the error screen’s Reload starts from the server, whatever this device had kept', async ({ page }) => {
  const NFL = { id: 'nfl', name: 'NFL', sport: 'nfl', tz: 'America/New_York', ext_id: 'football/nfl', format: 'rounds', active: true, sort: 1 };
  await open(page, { ...crew(), competitions: [NFL] } as Record<string, unknown>, { ...calls, pool_game_board: board(17, 'Lantern Bay') });
  // the server takes its time, so what the device kept is what the page opens on
  await page.route(/\/rest\/v1\/(competitions|series|fixtures|clubs)\?/, async (route) => { await new Promise((go) => setTimeout(go, 600)); return route.fallback().catch(() => {}); });
  await page.goto('./#/');
  await expect(page.getByRole('navigation').first()).toBeVisible({ timeout: 30_000 });
  // a copy of the playoffs' page in a shape it can't draw (no series), kept as this account's in this pool
  const planted = await page.evaluate(() => new Promise<string>((done, fail) => {
    localStorage.setItem('sp-chat-draft:test', 'half a message');
    const look = (tries: number) => {
      const open = indexedDB.open('sp-keep', 1);
      open.onerror = () => fail(new Error('no store'));
      open.onsuccess = () => {
        const db = open.result, tx = db.transaction('league', 'readwrite'), st = tx.objectStore('league'), keys = st.getAllKeys();
        keys.onsuccess = () => {
          const mine = (keys.result as string[]).map((k) => /^page:[^:]+:\d+:/.exec(k)?.[0]).find(Boolean);
          if (!mine) { db.close(); return tries ? void setTimeout(() => look(tries - 1), 300) : fail(new Error('nothing kept yet')); }
          st.put({ v: 1, at: Date.now(), data: { comp: null } }, `${mine}series:nfl`);
          tx.oncomplete = () => { db.close(); done(`${mine}series:nfl`); };
        };
      };
    };
    look(20);
  }));
  expect(planted).toMatch(/^page:.+:series:nfl$/);
  await page.goto('./#/sport/nfl');
  await page.reload();
  await expect(page.getByText('Something hit the post')).toBeVisible({ timeout: 30_000 });
  // loaded again as a browser's own button does it, the page opens on the same copy and falls over again
  await page.reload();
  await expect(page.getByText('Something hit the post')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Something hit the post')).toHaveCount(0);
  // and it stays up: the next load has nothing bad to open on
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  await expect(page.getByText('Something hit the post')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('sp-chat-draft:test')), 'what the member was writing is theirs, and stays').toBe('half a message');
});

// ---- to a part of a page
const POST = { id: 12, league: 'nhl', club: 'NHL', kind: 'idea', topic: 'league', title: 'Play the outdoor game on New Year’s Eve', body: 'Under the lights, with the whole country watching.', source: null, author: 'Robin', season: 2026, ups: 9, downs: 1, status: 'open', note: null, at: new Date().toISOString(), created_at: new Date().toISOString() };

test('a link to a fan’s post goes to the post, however late it is read', async ({ page }) => {
  const others = Array.from({ length: 12 }, (_, i) => ({ ...POST, id: 100 + i, title: `Another idea ${i}` }));
  await open(page, { ...season(), fan_leagues: [{ key: 'nhl', name: 'NHL', sport: 'hockey', sort: 1 }] }, { fan_board: others, fan_index: { NHL: { people: 4, posts: 13, week: 13 } } });
  await page.route(/\/functions\/v1\/nhl-hub/, (route) => route.fulfill(json({ error: 'down' }, 503)));
  await late(page, 'fan_posts', 900, [POST]);
  await page.goto('./#/fans?post=12');
  await expect(page.getByText(POST.title)).toBeInViewport({ timeout: 30_000 });
  // and it is still there once everything else has come in
  await page.waitForTimeout(1200);
  await expect(page.getByText(POST.title)).toBeInViewport();
});

// ---- nothing that comes in late moves what is being read. Every read takes a different while, up to most of a second
for (const [who, world, answers, pages] of [
  ['a GM', season, {}, ['/team', '/standings', '/bets', '/trades', '/league', '/scoreboard']],
  ['a pool member', crew, { ...calls, pool_game_board: board(17, 'Lantern Bay') }, ['/leaders', '/picks', '/bets', '/chat']],
] as const) test(`the pages ${who} opens hold still as their numbers come in`, async ({ page }) => {
  const jumps = await watchJumps(page);
  await open(page, world() as Record<string, unknown>, answers);
  let n = 0;
  await page.route(/\/(rest|functions)\/v1\//, async (route) => { await new Promise((go) => setTimeout(go, 80 + ((n++ * 7) % 11) * 80)); return route.fallback().catch(() => {}); });
  await page.goto('./#/');
  await expect(page.getByRole('navigation').first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(2500);
  for (const at of pages) await test.step(at, async () => {
    await jumps.from();
    await page.evaluate((to) => { location.hash = `#${to}`; }, at);
    await page.waitForTimeout(2600);
    const { by, what } = await jumps.so_far();
    expect.soft(by, `${at}\n${what.join('\n')}`).toBeLessThan(0.02);
  });
});

// ---- the profile page is cards that each ask for themselves (whether alerts are on and which of them ring, the voice's file,
// whether the pool can be left, what deleting the account would do), and it shows once the last of them has answered. Until
// 31 December 2026 they came in one after another under a page already shown, and pushed Password, Sign out and Delete your
// account down by more than a screen (docs/DEVELOPMENT.md §9.192)
const FILE = Array.from({ length: 6 }, (_, i) => ({ id: i + 1, team_id: 1, kind: i % 2 ? 'gag' : 'fact', content: `Said on a Tuesday and remembered ever since (${i + 1})`, created_at: IN_DAYS(-i) }));
const MINE = { is_platform_admin: false, my_block_count: 0, account_delete_preview: { email: 'new@example.com', admin: false, seats: [], posts: 0 } };
for (const [who, world, answers, inApp] of [
  ['a GM in a browser', () => ({ ...season(), garry_memory: FILE, garry_state: { persona: 'In a fine mood this week.' } }), MINE, false],
  ['a GM in the app', () => ({ ...season(), garry_memory: FILE }), MINE, true],
  ['a pool member in the app', crew, { ...calls, ...MINE, pool_leave_check: { can: true }, calendar_link: 'k3y' }, true],
] as const) test(`the profile page ${who} opens is whole from the moment it shows`, async ({ page }) => {
  // every height the page has had since its password box could be seen, frame by frame
  await page.addInitScript(() => {
    const seen: number[] = [];
    (window as unknown as { tall: number[] }).tall = seen;
    const look = () => {
      if (document.querySelector<HTMLElement>('input[autocomplete="new-password"]')?.offsetParent) {
        const tall = document.documentElement.scrollHeight;
        if (seen[seen.length - 1] !== tall) seen.push(tall);
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await open(page, world() as Record<string, unknown>, answers, inApp);
  let n = 0;
  await page.route(/\/(rest|functions)\/v1\//, async (route) => { await new Promise((go) => setTimeout(go, 80 + ((n++ * 7) % 11) * 80)); return route.fallback().catch(() => {}); });
  await page.goto('./#/profile');
  await expect(page.getByPlaceholder(/^New password/)).toBeVisible({ timeout: 30_000 });
  // what used to come in late is there with it
  await expect(page.getByText(/^What rings your/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Delete my account/ })).toBeEnabled();
  await page.waitForTimeout(2600);
  expect(await page.evaluate(() => (window as unknown as { tall: number[] }).tall), 'one height, from its first moment').toHaveLength(1);
});

// ---- and a page gone back to is whole at once: the parts that read for themselves start from what they last had
const MOVES = Array.from({ length: 14 }, (_, i) => ({ id: 90 - i, league_id: 5, season: '2026-27', type: i % 3 ? 'add' : 'drop', team_id: (i % 4) + 1, player_id: 100 + i, other_team: null, fee: 0, note: null, created_at: new Date(Date.now() - (i + 1) * 36e5).toISOString() }));
const hosted = () => ({ ...pool([seat(1, 'Marcus', 'Marcus', 'mine', { is_commish: true }), seat(2, 'Dana', 'Dana', 'taken'), seat(3, 'Priya', 'Priya', 'taken')]), league_invites: [{ code: 'k', uses: 2, max_uses: 50, expires_at: IN_DAYS(60) }] });
const weekly = { word: 'Week', rounds: [{ round: 16, done: true, winners: [1] }], rows: rows.map((r) => ({ team_id: r.team_id, weeks: { 16: r.score } })) };
const HEALTH = { jobs: [], issues: [], phase: 'season', db_time: IN_DAYS(0), checked_at: IN_DAYS(0) };
for (const [who, world, answers, pages] of [
  ['a GM', () => ({ ...season(), transactions: MOVES }), { is_platform_admin: false, commish_health: HEALTH, commish_accounts: SEATS.map((t) => ({ team_id: t.id, gm_name: t.gm_name, team_name: t.name, role: 'gm', login_email: null, stand_in: true, last_sign_in: null })) }, ['/', '/commish']],
  ['a pool’s host', hosted, { ...calls, pool_game_board: board(17, 'Lantern Bay'), pool_pickem_weeks: weekly }, ['/', '/picks', '/host']],
] as const) test(`the pages ${who} goes back to are whole at once`, async ({ page }) => {
  const jumps = await watchJumps(page);
  await open(page, world() as Record<string, unknown>, answers);
  let n = 0;
  await page.route(/\/(rest|functions)\/v1\//, async (route) => { await new Promise((go) => setTimeout(go, 80 + ((n++ * 7) % 11) * 80)); return route.fallback().catch(() => {}); });
  const tall = () => page.evaluate(() => document.documentElement.scrollHeight);
  await page.goto('./#/profile');
  await expect(page.getByRole('navigation').first()).toBeVisible({ timeout: 30_000 });
  for (const at of pages) await test.step(at, async () => {
    await page.evaluate((to) => { location.hash = `#${to}`; }, at);
    await page.waitForTimeout(2600);
    // (and a finger is slower than the screen: the page has been drawn where it stands by the time anything is tapped)
    await page.evaluate(() => new Promise((drawn) => { window.scrollTo(0, document.documentElement.scrollHeight - innerHeight - 60); requestAnimationFrame(() => requestAnimationFrame(drawn)); }));
    const [left, was] = [await top(page), await tall()];
    expect(left, `${at} is taller than the screen`).toBeGreaterThan(200);
    await page.evaluate(() => { location.hash = '#/profile'; });
    await page.waitForTimeout(1200);
    await jumps.from();
    await page.goBack();
    await expect.poll(() => top(page)).toBe(left);
    expect.soft(Math.abs(await tall() - was), `${at} as tall as it was left`).toBeLessThan(4);
    await page.waitForTimeout(1500);
    const { by, what } = await jumps.so_far();
    expect.soft(by, `${at}\n${what.join('\n')}`).toBeLessThan(0.02);
    expect(await top(page)).toBe(left);
  });
});
