import { expect, type Page, test } from './fixtures';
import { fantasy, IN_DAYS, json, open, PLAYERS, pool, rules, seat, SEATS } from './member';

// What the app says to someone in their first hour (docs/DEVELOPMENT.md §9.147), with Supabase mocked: a friend who has
// just joined a pick'em with nothing picked, a pool with nobody else in it, a fantasy league opened a minute ago with no
// draft date. And two things of the store app's own that no other journey stood on: a row that stays under the top bar
// clears the phone's clock, and no page shows what a move cost in dollars.

const shot = async (page: Page, name: string) => { if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/first-${name}.png` }); };

// ---- a pool a friend has just joined
const GAME = { id: 3, kind: 'pickem', title: 'NFL pick’em', drawn: null, locked: false, series: null, status: 'open', fixture: null, to_pick: 16, next_lock: IN_DAYS(6), from_round: 18, competition: 'nfl' };
const EVENT = { competition: 'nfl', id: 'nfl', name: 'NFL', short: 'NFL', sport: 'nfl', format: 'rounds', ext_id: 'football/nfl' };
const row = (team_id: number, score: number, line: string) => ({ team_id, rank: 1, score, line, move: null, alive: null, possible: 16 });
const board = (rows: ReturnType<typeof row>[], mine = rows[0]) => ({ crown: 'game:3', games: [{ key: 'game:3', kind: 'pickem', link: '/picks?g=3', title: GAME.title, status: 'open', crown: true, members: rows.length, rows, mine: { ...mine, behind: 0 } }] });
const poolCalls = (rows: ReturnType<typeof row>[], mine?: ReturnType<typeof row>) => ({ pool_games_list: [GAME], pool_scoreboard: board(rows, mine), pool_competitions: [EVENT], pool_game_chances: rows.map((r) => ({ team_id: r.team_id, chance: 1 / rows.length })) });

test('a friend who has just joined is told what is left to pick, and no place or chance before there is one', async ({ page }) => {
  await open(page, pool([seat(1, 'Marcus', 'Marcus', 'mine'), seat(2, 'Dana', 'Dana', 'taken', { is_commish: true })]), poolCalls([row(2, 0, 'Nothing picked yet'), row(1, 0, 'Nothing picked yet')], row(1, 0, 'Nothing picked yet')));
  await page.goto('./#/');
  await expect(page.getByText('16 to go')).toBeVisible({ timeout: 30_000 });
  const job = page.getByRole('link', { name: /Make your picks/ });
  await expect(job).toHaveAttribute('href', '#/picks?g=3');
  await expect(job).toContainText('NFL pick’em: 16 to pick');
  await expect(page.getByText('All in', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/chance to win/)).toHaveCount(0);
  await shot(page, 'joined');

  // the table lists both of them level, with nobody in front
  await page.goto('./#/leaders');
  await expect(page.getByText('Dana').first()).toBeVisible();
  await expect(page.getByText('🥇')).toHaveCount(0);
  await expect(page.getByText(/in front|Leading|1st of/)).toHaveCount(0);
  await shot(page, 'table');
});

test('once they have picked, the chance to win is theirs to see', async ({ page }) => {
  await open(page, pool([seat(1, 'Marcus', 'Marcus', 'mine'), seat(2, 'Dana', 'Dana', 'taken')]), { ...poolCalls([row(1, 0, '4 of 16 picked'), row(2, 0, 'Nothing picked yet')]), pool_games_list: [{ ...GAME, to_pick: 12 }] });
  await page.goto('./#/');
  await expect(page.getByText('12 to go')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/50% chance to win NFL pick’em/)).toBeVisible();
});

test('a host on their own is given no odds of beating nobody', async ({ page }) => {
  await open(page, pool([seat(1, 'Dana', 'Dana', 'mine', { is_commish: true })]), poolCalls([row(1, 0, '16 of 16 picked')]));
  await page.goto('./#/');
  await expect(page.getByText('16 to go')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/chance to win/)).toHaveCount(0);
});

test('the games a host could add are folded to a line each, and a link opens the first', async ({ page }) => {
  const offer = { competition: 'nfl', name: 'NFL', short: 'NFL', sport: 'nfl', format: 'rounds', word: 'Week', emoji: '🏈', open_round: 18, open_label: 'Week 18', final_label: 'Week 18', starts_at: IN_DAYS(6), kinds: ['pickem', 'survivor'], series: [], sheets: [], games: 16 };
  await open(page, pool([seat(1, 'Dana', 'Dana', 'mine', { is_commish: true })]), { ...poolCalls([row(1, 0, 'Nothing picked yet')]), pool_games_list: [], pool_scoreboard: { crown: null, games: [] }, pool_event_list: [offer] });
  await page.goto('./#/host');
  const folds = page.locator('.card > button[aria-expanded]');
  await expect(folds.first()).toBeVisible({ timeout: 30_000 });
  for (const f of await folds.all()) await expect(f).toHaveAttribute('aria-expanded', 'false');
  await folds.first().click();
  await expect(folds.first()).toHaveAttribute('aria-expanded', 'true');
  await shot(page, 'host');
  await page.goto('./#/host?add=1');
  await expect(folds.first()).toHaveAttribute('aria-expanded', 'true');
});

// ---- a fantasy league opened a minute ago
test('a new fantasy league with no draft date says so, and hands its commissioner the way to set one', async ({ page }) => {
  await open(page, fantasy());
  await page.goto('./#/');
  await expect(page.getByText('No date yet').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('main').getByText(/tonight/i)).toHaveCount(0);
  await expect(page.getByText('Waiting for a GM')).toBeVisible();
  await shot(page, 'league');
  await page.goto('./#/draft');
  await expect(page.getByText('No date yet').first()).toBeVisible();
  await expect(page.getByText(/tonight’s draft/)).toHaveCount(0);
  await page.goto('./#/');
  await page.getByRole('link', { name: 'Set draft night' }).first().click();
  await expect(page).toHaveURL(/#\/commish\?to=settings$/);
  await expect(page.getByRole('heading', { name: 'League settings' })).toBeInViewport({ timeout: 10_000 });
  await expect(page.getByRole('navigation', { name: 'On this page' }).getByRole('button', { name: 'Settings', exact: true })).toHaveAttribute('aria-current', 'location');
});

// 28 December 2026: in the iPhone app and on a Home Screen a row that stays while its list goes by slid in behind the top
// bar, which stands a clock lower there. Headless Chromium can be told of a clock; nothing had told it.
test('what stays while a page scrolls stops under the top bar, clock and all', async ({ page }) => {
  await open(page, fantasy({ phase: 'season', draft_at: IN_DAYS(-60) }));
  await page.setViewportSize({ width: 402, height: 480 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride' as never, { insets: { top: 59, bottom: 34, left: 0, right: 0 } } as never);
  for (const path of ['/players', '/player/100', '/commish']) {
    await page.goto(`./#${path}`);
    const stays = page.locator('main .under-bar').first();
    await expect(stays, path).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight), { message: `${path} is longer than the screen` }).toBeGreaterThan(300);
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(200);
    const [bar, at] = await Promise.all([page.locator('header.top-bar').boundingBox(), stays.boundingBox()]);
    expect(Math.round(bar!.height), 'the bar stands under the clock').toBeGreaterThanOrEqual(107);
    expect(at!.y, `${path}: the row clears the bar`).toBeGreaterThanOrEqual(bar!.y + bar!.height - 2);
    expect(at!.y, `${path}: and stays right under it`).toBeLessThanOrEqual(bar!.y + bar!.height + 1);
  }
});

test('a long page’s row of places goes to a part, lights it, and lights the one being read', async ({ page }) => {
  await open(page, fantasy());
  await page.goto('./#/commish');
  const places = page.getByRole('navigation', { name: 'On this page' });
  await expect(places.getByRole('button', { name: 'Look', exact: true })).toBeVisible({ timeout: 30_000 });
  await places.getByRole('button', { name: 'Draft', exact: true }).click();
  await expect(places.getByRole('button', { name: 'Draft', exact: true })).toHaveAttribute('aria-current', 'location');
  const head = page.getByRole('heading', { name: 'Draft', exact: true });
  await expect(head).toBeInViewport();
  await expect.poll(async () => { const [h, r] = await Promise.all([head.boundingBox(), places.boundingBox()]); const gap = h!.y - (r!.y + r!.height); return gap >= 0 && gap < 40; }, { message: 'the head stops just under the row' }).toBe(true);
  // then the reader moves the page by hand
  await page.waitForTimeout(400);
  await page.mouse.move(200, 500);
  await page.mouse.wheel(0, 20_000);
  await expect(places.getByRole('button', { name: 'Spectators', exact: true })).toHaveAttribute('aria-current', 'location');
  // a new league keeps no money, so it has no fines and no chip for them
  await expect(places.getByRole('button', { name: 'Fines', exact: true })).toHaveCount(0);
});

test('a league’s main button is its own colour, and the founding league keeps its red', async ({ page }) => {
  const paint = () => page.evaluate(() => { const b = document.createElement('button'); b.className = 'btn-primary'; document.body.append(b); const s = getComputedStyle(b).backgroundImage; b.remove(); return s; });
  await open(page, fantasy({}, 'backyard', '#34d399'));
  await page.goto('./#/');
  await expect(page.getByText('No date yet').first()).toBeVisible({ timeout: 30_000 });
  const theirs = await paint();
  expect(theirs).not.toContain('239, 42, 79');
  await page.route('**/rest/v1/teams**', (route) => route.fulfill(json(SEATS.map((t) => ({ ...t, league_id: 1 })))));
  await page.route(/\/rest\/v1\/league(\?|$)/, (route) => route.fulfill(json({ ...rules(), league_id: 1, id: 1 })));
  await page.reload();
  await expect(page.getByText('No date yet').first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(paint).not.toBe(theirs);
});

// The app shows no dollars (docs/DEVELOPMENT.md §9.70); a pickup past the free ones was listed with its fee in two places
for (const inApp of [true, false]) {
  test(`what a pickup cost is ${inApp ? 'never shown in the app' : 'on the website'}`, async ({ page }) => {
    const move = { id: 1, league_id: 5, team_id: 1, player_id: 100, type: 'add', fee: 5, created_at: new Date(Date.now() - 3600_000).toISOString(), note: null };
    await open(page, { ...fantasy({ phase: 'season', draft_at: IN_DAYS(-60), features: { money: true } }), transactions: [move], rosters: PLAYERS.slice(0, 3).map((p, i) => ({ player_id: p.id, team_id: 1, slot: ['C', 'C', 'BN'][i], acquired: 'fa', acquired_at: IN_DAYS(-1), keeper: false, prev_fp: null, pin: null, league_id: 5 })) }, {}, inApp);
    await page.goto('./#/');
    await expect(page.getByText(/^added/).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/added · \$5/)).toHaveCount(inApp ? 0 : 1);
    if (inApp) { // and the commissioner's two switches for money stay on the website with it
      await page.goto('./#/commish?to=options');
      await expect(page.getByRole('switch', { name: /The live room/ })).toBeVisible();
      await expect(page.getByRole('switch', { name: /League money/ })).toHaveCount(0);
    }
  });
}

// Since migration 415 a pool's place on My pools is the one in its main game, and there is none while everyone is level.
test('my pools gives a place in each pool’s own game, and none while everyone is level', async ({ page }) => {
  const mine = (league_id: number, name: string, summary: Record<string, unknown>, more: Record<string, unknown> = {}) => ({ league_id, slug: `pool-${league_id}`, name, short: name.slice(0, 2).toUpperCase(), kind: 'predict', status: 'active', sport: 'nfl',
    role: 'gm', team_id: league_id * 10, team: 'Marcus', here: false, brand: { colors: { gold: '#4cc3ff' }, coin: { name: 'Coins', emoji: '🪙' } }, summary, ...more });
  await open(page, pool([seat(1, 'Marcus', 'Marcus', 'mine'), seat(2, 'Dana', 'Dana', 'taken', { is_commish: true })]), { my_pools: [
    mine(11, 'Sunday Club', { rank: 2, of: 9, score: 23, game: 'pickem', title: 'NFL pick’em', worth: 1000, coins: 1000 }),
    mine(12, 'Last One Standing', { rank: 1, of: 6, score: 1, game: 'survivor', title: 'Last one standing', worth: 1000, coins: 1000 }),
    mine(13, 'Awards Night', { rank: 3, of: 12, score: 1340, game: 'questions', title: 'The questions', worth: 1340, coins: 260 }),
    mine(14, 'Brand New', { rank: null, of: 4, score: 0, game: 'pickem', title: 'NFL pick’em', worth: 1000, coins: 1000 }),
    mine(15, 'Just Opened', { rank: null, of: 1, score: 1000, game: 'questions', title: 'The questions', worth: 1000, coins: 1000 }),
  ] });
  await page.goto('./#/pools');
  const card = (name: string) => page.locator('main .group').filter({ has: page.getByRole('button', { name, exact: true }) });
  await expect(card('Sunday Club')).toContainText('2nd', { timeout: 30_000 });
  await expect(card('Sunday Club')).toContainText('23 pts');
  await expect(card('Last One Standing')).toContainText('1 week');
  await expect(card('Awards Night')).toContainText('1,340 worth');
  await expect(card('Brand New')).toContainText('4 in, all level so far');
  await expect(card('Brand New')).not.toContainText(/1st|worth/);
  await expect(card('Just Opened')).toContainText('Just you so far');
  await shot(page, 'my-pools');
});
