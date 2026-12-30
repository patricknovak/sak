import { expect, test } from './fixtures';
import { fantasy, IN_DAYS, open, PLAYERS, pool, seat } from './member';

// A page only one kind of league has, opened with the other kind on the screen, and what a hockey pool leaves out
// (docs/DEVELOPMENT.md §9.149), with Supabase mocked. "My lineup" on the app's icon, "make my picks" said to Siri and an
// old link all go straight to a page, whichever of a member's leagues is open: the lineup of a fantasy league used to
// open inside a pool about a TV show, empty and about hockey.

const MATES = [seat(1, 'Marcus', 'Marcus', 'mine'), seat(2, 'Dana', 'Dana', 'taken', { is_commish: true })];
const SUNDAY = { league_id: 5, slug: 'sunday-club', name: 'Sunday Club', short: 'SC', kind: 'predict', status: 'active', role: 'gm', brand: null, summary: null };
const mine = (league_id: number, name: string, more: Record<string, unknown> = {}) => ({ league_id, slug: name.toLowerCase().replace(/ /g, '-'), name, short: null, kind: 'fantasy', status: 'active', role: 'gm', brand: { colors: { gold: '#34d399' } }, summary: { rank: 3, of: 8 }, ...more });
const NO_GAMES = { crown: null, games: [] };

test('the lineup asked for inside a pool opens in the one league that has it', async ({ page }) => {
  let at = 5;
  const asked: number[] = [], league = fantasy({ league_id: 6, id: 6, phase: 'season', draft_at: IN_DAYS(-60) }), here = pool(MATES);
  await open(page, Object.fromEntries((['teams', 'leagues', 'league'] as const).map((t) => [t, () => (at === 6 ? league[t] : here[t])])), {
    my_pools: [SUNDAY, mine(6, 'Backyard')], pool_scoreboard: NO_GAMES,
    set_active_league: (b: { p_league: number }) => { asked.push(b.p_league); return b.p_league; },
    league_by_host: () => { at = 6; return { id: 6, slug: 'backyard', name: 'Backyard League', short_name: 'BL', brand: null, status: 'active', kind: 'fantasy' }; },
  });
  await page.goto('./#/team');
  await expect(page.getByRole('button', { name: 'Best lineup' }).first()).toBeVisible({ timeout: 30_000 });
  expect(asked).toEqual([6]);
  await expect(page).toHaveURL(/#\/team$/);
});

test('with two leagues that have the page it asks which one', async ({ page }) => {
  const asked: number[] = [];
  await open(page, pool(MATES), {
    my_pools: [SUNDAY, mine(6, 'Backyard Rink'), mine(7, 'Lakeside Pucks', { summary: null }), mine(8, 'Next Year', { status: 'setup' }), mine(9, 'Only Watching', { role: 'spectator' })],
    pool_scoreboard: NO_GAMES, set_active_league: (b: { p_league: number }) => { asked.push(b.p_league); return b.p_league; },
  });
  await page.goto('./#/team');
  await expect(page.getByRole('heading', { name: 'Which league?' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: /Backyard Rink/ })).toContainText('You’re 3rd of 8');
  await expect(page.getByRole('button', { name: /Lakeside Pucks/ })).toBeVisible();
  // one still being set up waits behind the ones being played, and a league only watched has no lineup of theirs
  await expect(page.getByText(/Next Year|Only Watching/)).toHaveCount(0);
  await page.getByRole('button', { name: /Lakeside Pucks/ }).click();
  await expect.poll(() => asked).toEqual([7]);
});

test('with no league that has the page, the pool’s own nearest one opens', async ({ page }) => {
  await open(page, pool(MATES), { my_pools: [SUNDAY], pool_scoreboard: NO_GAMES });
  await page.goto('./#/standings');
  await expect(page).toHaveURL(/#\/leaders$/, { timeout: 30_000 });
  for (const path of ['scoreboard', 'trades', 'team', 'bets']) {
    await page.goto(`./#/${path}`);
    await expect(page, path).toHaveURL(/#\/$/);
  }
  await page.goto('./#/commish');
  await expect(page).toHaveURL(/#\/host$/);
  // another member's team page is their side of the chat
  await page.goto('./#/team/2');
  await expect(page).toHaveURL(/#\/chat\?gm=2/);
});

test('a league that won’t open is tried once, then the pool’s home, never round and round', async ({ page }) => {
  const asked: number[] = [];
  await open(page, pool(MATES), { my_pools: [SUNDAY, mine(6, 'Backyard')], pool_scoreboard: NO_GAMES, set_active_league: (b: { p_league: number }) => { asked.push(b.p_league); return b.p_league; } });
  await page.goto('./#/team');
  await expect(page).toHaveURL(/#\/$/, { timeout: 30_000 });
  await expect(page.locator('main').getByText('Hi Marcus.')).toBeVisible();
  expect(asked).toEqual([6]);
});

test('the picks of a pool that has only questions are its questions', async ({ page }) => {
  await open(page, pool(MATES), { my_pools: [SUNDAY], pool_scoreboard: NO_GAMES, pool_games_list: [] });
  await page.goto('./#/picks');
  await expect(page).toHaveURL(/#\/questions$/, { timeout: 30_000 });
});

test('a face in a pool’s chat goes to that member’s side of it, not to a lineup', async ({ page }) => {
  const said = { id: 11, league_id: 5, team_id: 2, channel: 'main', body: 'Who has the late game?', kind: 'chat', meta: {}, reply_to: null, created_at: new Date(Date.now() - 6e5).toISOString(), edited_at: null, deleted: false, to_team: null };
  await open(page, { ...pool(MATES), messages: [said] }, { my_pools: [SUNDAY], pool_scoreboard: NO_GAMES });
  await page.goto('./#/chat');
  await expect(page.getByText('Who has the late game?')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('main a[href*="gm=2"]').first()).toBeVisible();
  await expect(page.locator('main a[href*="/team/"]')).toHaveCount(0);
});

// ---- a player, in a pool and in a league: his games, two of them in the last fortnight
const P = { ...PLAYERS[0], id: 100, name: 'Casey Winger', last_stats: { gp: 82, g: 48, a: 90, pts: 138, pm: 17, pim: 40, ppg: 9, ppp: 50, shp: 3, gwg: 7, sog: 300, fow: 500, hit: 60, blk: 30 } };
const night = (i: number, days: number, stats: Record<string, number>) => ({ game_id: 900 + i, player_id: 100, nhl_team: 'EDM', date: IN_DAYS(-days).slice(0, 10), stats, fpts: 1.5 * stats.g + stats.a - 0.2 * stats.pim + stats.gwg });
const GAMES = [night(1, 3, { g: 1, a: 2, pts: 3, pm: 1, pim: 2, ppg: 0, ppp: 1, shp: 0, gwg: 1, sog: 5, hit: 1, blk: 0 }), night(2, 6, { g: 0, a: 1, pts: 1, pm: -1, pim: 0, ppg: 0, ppp: 0, shp: 0, gwg: 0, sog: 2, hit: 0, blk: 1 }),
  night(3, 40, { g: 2, a: 0, pts: 2, pm: 2, pim: 4, ppg: 1, ppp: 1, shp: 0, gwg: 0, sog: 6, hit: 2, blk: 0 })];
// the season table keeps eleven figures; the rest are nowhere in it
const SEASON = [{ player_id: 100, gp: 3, fpts: 7.3, fpts14: 6.1, gp14: 2, totals: { g: 3, a: 3, pm: 2, ppp: 2, sog: 13, hit: 3, blk: 1, w: null, sv: null, ga: null, sho: null } }];
const hockey = { league_players: [P], player_season: SEASON, league_games: GAMES };
const tile = (label: string) => `main .grid > div:has(> div:text-is("${label}"))`;

test('a player in a pool is his own numbers: nobody owns him and nothing is worth fantasy points', async ({ page }) => {
  await open(page, { ...pool(MATES), ...hockey }, { my_pools: [SUNDAY], pool_scoreboard: NO_GAMES });
  await page.goto('./#/player/100');
  await expect(page.getByText('6 pts', { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('3 G · 3 A · 3 GP')).toBeVisible();
  await expect(page.getByText('4 pts', { exact: true })).toBeVisible();
  await expect(page.getByText('1 G · 3 A · 2 GP')).toBeVisible();
  await expect(page.locator(tile('P'))).toHaveText('P6');
  await expect(page.getByRole('button', { name: /Add|Watch|Propose trade|Drop/ })).toHaveCount(0);
  await expect(page.locator('main').getByText(/Free agent in|Available|fantasy points|Projection/)).toHaveCount(0);
  await page.getByRole('button', { name: /Game log/ }).click();
  await expect(page.locator('main th').first()).toHaveText('Date');
  await expect(page.locator('main th').nth(1)).toHaveText('G');
});

test('a player’s season is every figure of it, and his points add up to what he has', async ({ page }) => {
  const scoring = { skater: { g: 1.5, a: 1, pim: -0.2, gwg: 1 }, goalie: { w: 3 } };
  await open(page, { ...fantasy({ phase: 'season', draft_at: IN_DAYS(-60), scoring }), ...hockey }, { my_pools: [] });
  await page.goto('./#/player/100');
  await expect(page.getByText(/Where his points come from/)).toBeVisible({ timeout: 30_000 });
  // these read 0 while the season table was all the page asked
  await expect(page.locator(tile('P'))).toHaveText('P6');
  await expect(page.locator(tile('PIM'))).toHaveText('PIM6');
  await expect(page.locator(tile('GWG'))).toHaveText('GWG1');
  // faceoffs aren't counted here, so there is no tile that says he won none
  await expect(page.locator(tile('FW'))).toHaveCount(0);
  // 4.5 for goals, 3 for assists, 1 for the winner, less 1.2 in the box
  await expect(page.getByText(/Total under/).locator('..')).toContainText('7.3');
});

// ---- a week of hockey is fifty games: days in a row to go to, and a day that is over folded to a line
test('a long week of picks goes by day, and a day that is over is a line', async ({ page }) => {
  const club = (id: number, name: string, short: string) => ({ id, name, short, logo: null, color: '#38bdf8' });
  const start = (days: number, hour: number) => { const d = new Date(Date.now() + days * 864e5); d.setHours(hour, 0, 0, 0); return d.toISOString(); };
  const game = (id: number, days: number, over: boolean, right = true) => ({ id, kickoff: start(days, 19), state: over ? 'final' : 'scheduled', minute: null, home: club(id * 2, `Home ${id}`, `H${id}`), away: club(id * 2 + 1, `Away ${id}`, `A${id}`),
    home_score: over ? 3 : null, away_score: over ? 1 : null, result: over ? 'H' : null, locked: over, mine: over ? { pick: right ? 'H' : 'A' } : null, picked: over ? 2 : 0, split: over ? { H: 1, D: 0, A: 1 } : null, calls: over ? [] : null });
  const fixtures = [...Array.from({ length: 8 }, (_, i) => game(i + 1, -1, true, i < 5)), ...Array.from({ length: 8 }, (_, i) => game(i + 11, 1, false)), ...Array.from({ length: 8 }, (_, i) => game(i + 21, 2, false))];
  const GAME = { id: 4, kind: 'pickem', title: 'Hockey pick’em', drawn: null, locked: false, series: null, status: 'open', fixture: null, to_pick: 16, next_lock: start(1, 19), from_round: 14, competition: 'nhl-2026-27' };
  await open(page, pool(MATES), {
    my_pools: [SUNDAY], pool_scoreboard: NO_GAMES, pool_games_list: [GAME],
    pool_game_board: { ...GAME, winners: null, competition_name: 'NHL games', rules: { from_round: 14 }, rounds: [], table: [], words: { start: 'puck drop', score: 'goals', cap: 20 },
      pickem: { round: 14, from_round: 14, to_round: 15, word: 'Week', confidence: false, draws: false, size: 24, rounds: [{ round: 14, first: start(-1, 19), last: start(2, 19), matches: 24, done: false, open: 16, picked: 8, points: 5 }], fixtures, tiebreak: null } },
  });
  await page.goto('./#/picks?g=4');
  const days = page.getByRole('navigation', { name: 'On this page' });
  await expect(days.getByRole('button')).toHaveCount(3, { timeout: 30_000 });
  // yesterday is one line that opens
  const over = page.getByRole('button', { name: /5 of 8 right/ });
  await expect(over).toBeVisible();
  await expect(page.getByText('Home 1', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Home 11', { exact: true })).toBeVisible();
  await over.click();
  await expect(page.getByText('Home 1', { exact: true })).toBeVisible();
  await days.getByRole('button').nth(2).click();
  await expect(page.getByText('Home 21', { exact: true })).toBeInViewport();
  // two abreast where there is room
  const at = async (name: string) => (await page.getByText(name, { exact: true }).boundingBox())!;
  expect((await at('Home 22')).y).toBeGreaterThan((await at('Home 21')).y + 40);
  await page.setViewportSize({ width: 1180, height: 820 });
  await expect.poll(async () => Math.abs((await at('Home 22')).y - (await at('Home 21')).y)).toBeLessThan(4);
});

// ---- the store app shows no dollars (docs/DEVELOPMENT.md §9.70): the league's own words, its Money page and the tour
// the money by its name is held back like a sum (§9.187): a sentence that names the prize pool or the entry fee, and a
// section headed Money whole, since what is left of one ("Each pot pays 60 / 30 / 10") says less than nothing
const WORDS = [{ title: 'Pickups', sort: 1, items: ['Ten free pickups a season. After that a pickup costs $1.50 each.', 'Waivers clear at noon.'] }, { title: 'Entry', sort: 2, items: ['The entry is $200 a GM.'] },
  { title: 'Format', sort: 3, items: ['Most points wins. The entry fee is due by the draft.'] }, { title: 'Money', sort: 4, items: ['From this season the prize pool is split 60% and 40%. Each pot pays 60 / 30 / 10.'] }];
const TROPHY = [{ name: 'The Old Cup', since: '2013', emoji: '🏆', description: 'Bought for $40 at a yard sale. It has a dent.', sort: 1 },
  { name: 'The Big One', since: '2014', emoji: '🥇', description: 'Awarded with the lion’s share of the prize pool.', sort: 2 }];
for (const inApp of [true, false]) {
  test(`a league’s dollars are ${inApp ? 'nowhere in the app' : 'on the website'}`, async ({ page }) => {
    // the founding league's own number, for the tour that only it has
    const world = fantasy({ league_id: 1, id: 1, phase: 'season', draft_at: IN_DAYS(-60), features: { money: true, fund: true }, entry_fee: 200, sak_fee: 25, prize_split: [60, 30, 10], playoff_share: 25, cup_share: 25, extra_acq_fee: 5, max_acquisitions: 10 });
    await open(page, { ...world, teams: (world.teams as { league_id: number }[]).map((t) => ({ ...t, league_id: 1 })), league_rule_text: WORDS, league_trophies: TROPHY }, { my_pools: [] }, inApp);
    const seen = inApp ? 0 : 1;
    await page.goto('./#/league?t=rules');
    await expect(page.getByText('Waivers clear at noon.')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/Ten free pickups a season/)).toBeVisible();
    await expect(page.getByText(/\$1\.50/)).toHaveCount(seen);
    await expect(page.getByText(/entry is \$200/)).toHaveCount(seen);
    await expect(page.getByText('Rules about money are on the website.')).toHaveCount(1 - seen);
    await expect(page.getByText(/Most points wins\./)).toBeVisible();
    await expect(page.getByText(/entry fee is due/)).toHaveCount(seen);
    await expect(page.getByRole('heading', { name: 'Money', exact: true })).toHaveCount(seen);
    await expect(page.getByText(/Each pot pays/)).toHaveCount(seen);
    await page.goto('./#/league');
    await expect(page.getByText('The Big One')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/It has a dent\./)).toBeVisible();
    await expect(page.getByText(/lion’s share of the prize pool/)).toHaveCount(seen);
    await page.goto('./#/features');
    await expect(page.getByRole('heading', { name: inApp ? 'Challenges, pools and chances' : 'Side bets, pools and odds' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('heading', { name: /The cash tab|Money: prize pools/ })).toHaveCount(2 * seen);
    await page.goto('./#/money');
    await expect(page.getByRole('heading', { name: inApp ? 'Pickups' : 'Money', exact: true }).first()).toBeVisible({ timeout: 15_000 });
    if (inApp) await expect(page.locator('main').getByText(/\$\s?\d/)).toHaveCount(0);
  });
}
