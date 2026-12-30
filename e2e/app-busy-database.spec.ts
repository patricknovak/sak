import { expect, type Page, test } from './fixtures';
import { fantasy, json, open, PLAYERS, SEATS } from './member';

// The database's own trouble is not its answer (30 December 2026, docs/DEVELOPMENT.md §9.179), with Supabase mocked. On a
// crowded night the database stops whatever takes it more than eight seconds, and while it restarts the door in front of
// it turns every request away; both come back as an error written in JSON. Taken for the server's say, the first told
// someone opening the app on a new phone that they were in no pool, with Delete my account under it; a league whose own
// row didn't come was drawn as the founding league, and one whose sport's row didn't come in hockey's words; a table that
// didn't come stayed empty; and none of it was asked for again. It is a read that didn't get through (src/lib/line.ts):
// the door says Super Pools is busy and opens by itself, a table is asked for again, and a save the database stopped says
// so in our words.

const stand = (team_id: number, points: number, rank: number) => ({ team_id, points, today: 0, yesterday: 12.5, last7: 80, games: 120, rank, moves: 3, bench: 40, bench_today: 0, league_id: 5 });
const season = (more: Record<string, unknown> = {}) => ({
  ...fantasy({ phase: 'season' }),
  teams: SEATS.map((t) => ({ ...t, user_id: t.user_id ?? `other-${t.id}`, gm_name: t.gm_name || `GM ${t.id}` })),
  rosters: PLAYERS.slice(0, 24).map((p, i) => ({ player_id: p.id, team_id: (i % 4) + 1, slot: i < 8 ? 'C' : 'BN', acquired: 'draft', acquired_at: '2026-10-01T00:00:00Z', keeper: false, prev_fp: null, pin: null, league_id: 5 })),
  standings: [stand(2, 512.5, 1), stand(1, 498, 2), stand(3, 401.25, 3), stand(4, 388, 4)],
  ...more,
});

// what the database says of itself: stopped after eight seconds, and not ready to be asked
const STOPPED = { status: 500, body: { code: '57014', message: 'canceling statement due to statement timeout', details: null, hint: null } };
const STARTING = { status: 503, body: { code: 'PGRST002', message: 'Could not query the database for the schema cache. Retrying.', details: null, hint: null } };

// One thing the database is asked for, in trouble for as long as the test says: how it answers, and how often it was asked.
// Asked for after `open`, so it is what answers first.
async function trouble(page: Page, what: RegExp, how: { status: number; body: unknown } | 'cut') {
  const at = { on: true, asked: 0 };
  await page.route(what, (route) => {
    at.asked++;
    if (!at.on) return route.fallback();
    return how === 'cut' ? route.abort('internetdisconnected') : route.fulfill(json(how.body, how.status));
  });
  return at;
}
// time goes by a second at a time, with a moment for each answer to come back
const pass = async (page: Page, seconds: number) => { for (let s = 0; s < seconds; s++) { await page.clock.runFor(1000); await page.waitForTimeout(25); } };

const BUSY = 'Super Pools is busy just now', NO_LINE = 'Can’t reach Super Pools';
const door = (page: Page, words: string) => page.getByRole('heading', { name: words });

for (const [night, how] of [['stops what takes too long', STOPPED], ['is restarting', STARTING]] as const) {
  test(`a new phone on a night the database ${night}: the door says busy, never “you’re not in a pool”, and opens by itself`, async ({ page }) => {
    await open(page, season());
    const teams = await trouble(page, /\/rest\/v1\/teams\b/, how);
    await page.clock.install();
    await page.goto('./#/');
    await expect(door(page, BUSY)).toBeVisible({ timeout: 30_000 });
    // who this is was never learned: nothing is said about their pools, and nothing offers to delete the account
    await expect(page.getByText(/not in a pool yet/)).toHaveCount(0);
    await expect(page.getByText('Delete my account')).toHaveCount(0);
    // the server answered, so nobody is sent to look at a Wi-Fi that is fine
    await expect(page.getByText(/Check your connection/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();

    // still in trouble ten seconds on: asked again, and the door stands
    const first = teams.asked;
    await pass(page, 14);
    expect(teams.asked).toBeGreaterThan(first);
    await expect(door(page, BUSY)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/not in a pool yet/)).toHaveCount(0);

    // the database is itself again, and nobody taps anything: the next ask lets them in
    teams.on = false;
    await pass(page, 24);
    await expect(page.getByText('512.5').first()).toBeVisible({ timeout: 20_000 });
    await expect(door(page, BUSY)).toHaveCount(0);
  });
}

for (const [way, how, words] of [['the database stopped it', STOPPED, BUSY], ['the line was cut under it', 'cut', NO_LINE]] as const) {
  test(`the league’s own row didn’t come (${way}): the door, never the founding league’s name and prizes on somebody else’s league`, async ({ page }) => {
    await open(page, season());
    // the league's row alone; who is in it, the table and the rest all come
    const row = await trouble(page, /\/rest\/v1\/league(\?|$)/, how);
    await page.clock.install();
    await page.goto('./#/');
    await expect(door(page, words)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/sak superleague|the johnson|sak cup/i)).toHaveCount(0);
    await expect(page.getByText('512.5')).toHaveCount(0);
    row.on = false;
    await pass(page, 14);
    await expect(page.getByText('512.5').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/sak superleague|the johnson|sak cup/i)).toHaveCount(0);
    await expect(page.getByText(/Backyard/).first()).toBeVisible();
  });
}

test('a sport’s own row didn’t come: the door, never hockey’s words on a football league, and its own once it does', async ({ page }) => {
  // a league on another sport reads how that sport is played and worded from its row; hockey's is compiled in
  const football = season();
  await open(page, { ...football, leagues: { ...(football.leagues as object), sport: 'nfl' }, sports: [{ id: 'nfl', config: { words: { centre: 'NFL centre', league: 'NFL', start: 'kick-off' } } }] });
  const row = await trouble(page, /\/rest\/v1\/sports\b/, STOPPED);
  await page.clock.install();
  await page.goto('./#/');
  await expect(door(page, BUSY)).toBeVisible({ timeout: 30_000 });
  // the dock names the sport's own centre: with the row not read it said hockey's
  const dock = page.getByRole('navigation', { name: 'Main pages' });
  await expect(dock).toHaveCount(0);
  row.on = false;
  await pass(page, 14);
  await expect(dock.getByRole('link', { name: 'NFL centre' })).toBeVisible({ timeout: 20_000 });
  await expect(dock.getByRole('link', { name: 'NHL centre' })).toHaveCount(0);
});

test('a table the database stopped on the way in: the league opens, and that table alone is asked for again by itself', async ({ page }) => {
  await open(page, season());
  const rosters = await trouble(page, /\/rest\/v1\/rosters\b/, STOPPED);
  // what came the first time, counted: a database out of breath is not asked for all of it again
  const teams = await trouble(page, /\/rest\/v1\/teams\b/, STOPPED), table = await trouble(page, /\/rest\/v1\/standings\b/, STOPPED);
  teams.on = table.on = false;
  await page.clock.install();
  await page.goto('./#/team');
  // who this is and which league came: the app is open, under its own name
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
  await expect(door(page, BUSY)).toHaveCount(0);
  await expect(page.getByText('Casey WingerA0')).toHaveCount(0);
  const first = { rosters: rosters.asked, teams: teams.asked, table: table.asked };
  expect(first.rosters).toBeGreaterThan(0);
  rosters.on = false;
  await pass(page, 14);
  // nobody pulled to update, and nobody tapped the chip
  expect(rosters.asked).toBe(first.rosters + 1);
  await expect(page.getByText('Casey WingerA0').first()).toBeVisible({ timeout: 20_000 });
  expect({ teams: teams.asked, table: table.asked }).toEqual({ teams: first.teams, table: first.table });
});

test('a table still stopped is asked for less and less often, and never the rest with it', async ({ page }) => {
  await open(page, season());
  const rosters = await trouble(page, /\/rest\/v1\/rosters\b/, STOPPED);
  const teams = await trouble(page, /\/rest\/v1\/teams\b/, STOPPED);
  teams.on = false;
  await page.clock.install();
  await page.goto('./#/team');
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
  const first = { rosters: rosters.asked, teams: teams.asked };
  // asked at about 10 and 30 seconds; every ten seconds would be five by now
  await pass(page, 55);
  expect(rosters.asked - first.rosters).toBeGreaterThanOrEqual(2);
  expect(rosters.asked - first.rosters).toBeLessThanOrEqual(3);
  expect(teams.asked).toBe(first.teams);
  await expect(door(page, BUSY)).toHaveCount(0);
});

test('a lineup move the database stopped says so in our words, and goes through when tapped again', async ({ page }) => {
  await open(page, season());
  const sent: Record<string, string>[] = [];
  let stopped = true;
  await page.route(/rpc\/set_lineup\b/, (route) => {
    sent.push(route.request().postDataJSON().p_slots);
    return route.fulfill(stopped ? json(STOPPED.body, STOPPED.status) : json(null));
  });
  await page.goto('./#/team');
  await expect(page.getByText('Casey WingerA0').first()).toBeVisible({ timeout: 30_000 });
  const move = async () => {
    await page.getByRole('button', { name: /Casey WingerI8, on the bench/ }).click();
    await page.locator('[data-sheet]').getByRole('button', { name: /Casey WingerA0/ }).first().click();
  };
  await move();
  await expect(page.getByText('Super Pools is busy just now. Try again in a minute.')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/canceling statement/)).toHaveCount(0);
  // nothing was changed by what the database stopped, so the same move is there to make again
  stopped = false;
  await move();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible({ timeout: 15_000 });
  expect(sent).toEqual([{ 100: 'BN', 108: 'C' }, { 100: 'BN', 108: 'C' }]);
});
