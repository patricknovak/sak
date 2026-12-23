import { expect, type Page, test } from './fixtures';

// The Super Bowl rehearsed on a phone (docs/POOL-TYPES.md §2.6): two friends after the same square, and one kickoff read
// on two coasts. The database's side of both is in supabase/tests (flow.sql, winter_pools.sql).

const USER = { id: 'e2e-sb-user', aud: 'authenticated', role: 'authenticated', email: 'alex@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };
const seat = (id: number, name: string, emoji: string, color: string) => ({ id, name, abbrev: name.slice(0, 3).toUpperCase(), gm_name: name, login_email: id === 1 ? USER.email : null, user_id: id === 1 ? USER.id : `other-${id}`, color, emoji, is_commish: false, auto_lineup: false, autodraft: false, keepers_submitted: false, auto_mode: 'off', auto_basis: 'proj', role: 'gm', perms: {}, tv: {}, league_id: 5 });
const json = (data: unknown, status = 200) => { const n = Array.isArray(data) ? data.length : 1; return { status, contentType: 'application/json', headers: { 'content-range': `0-${Math.max(n - 1, 0)}/${n}` }, body: JSON.stringify(data) }; };
const KICKOFF = '2099-02-08T23:30:00Z'; // 6:30 pm in New York, 3:30 pm in Los Angeles
const board = (claims: { cell: string; team_id: number }[]) => ({ id: 9, kind: 'squares', title: 'The big game squares', status: 'open', winners: null, competition: 'nfl-test', competition_name: 'Test Football', me: 1, rules: { from_round: 1 }, rounds: [], table: [],
  squares: { series: { id: 1, label: 'The big game', short: 'BG', best_of: 1, state: 'scheduled', starts_at: KICKOFF, tbd: false, winner: null, top_wins: 0, side_wins: 0 },
    top: { id: 11, name: 'Harbour Herons', short: 'HAR', logo: null, color: '#0ea5e9' }, side: { id: 12, name: 'Valley Foxes', short: 'VAL', logo: null, color: '#f97316' },
    size: 10, cost: 10, cap: 0, pay_when: 'quarters', digits: 'once', points: [1, 2, 3, 0], weights: [20, 20, 20, 40], words: { start: 'kickoff', score: 'points', period: 'quarter' },
    locks_at: KICKOFF, locked: false, claimed: claims.length, pot: claims.length * 10, claims, draw: null, games: [], pays: [], paid: 0 } });

async function open(page: Page) {
  const asked: string[][] = [];
  let claims: { cell: string; team_id: number }[] = [];
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((s) => {
    localStorage.setItem('sak-remember', '1'); localStorage.setItem('sp_analytics_consent', 'denied'); localStorage.setItem('sp_ads_consent', 'denied');
    localStorage.setItem('sak-auth', JSON.stringify(s));
  }, { access_token: 'a', refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: USER });
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const u = route.request().url(), table = (u.split('/rest/v1/')[1] ?? '').split('?')[0];
    if (u.includes('/auth/v1/user')) return route.fulfill(json(USER));
    if (u.includes('/auth/v1/') || u.includes('/functions/v1/')) return route.fulfill(json({}));
    if (table === 'rpc/pool_games_list') return route.fulfill(json([{ id: 9, kind: 'squares', title: 'The big game squares', status: 'open', competition: 'nfl-test', to_pick: 1, next_lock: KICKOFF }]));
    if (table === 'rpc/pool_game_board') return route.fulfill(json(board(claims)));
    if (table === 'rpc/pool_squares_claim') {
      const want = (route.request().postDataJSON() as { p_cells: string[] }).p_cells;
      asked.push(want);
      // Sam got to the middle square a moment before; the database refuses the whole tap and charges nothing
      if (!claims.length) claims = [{ cell: 'sq:4:4', team_id: 2 }];
      if (want.some((c) => claims.some((x) => x.cell === c))) return route.fulfill(json({ code: 'P0001', message: 'Someone has that square already' }, 400));
      claims = [...claims, ...want.map((cell) => ({ cell, team_id: 1 }))];
      return route.fulfill(json({ claimed: want, coins: want.length * 10, full: false }));
    }
    if (table.startsWith('rpc/')) return route.fulfill(json(null));
    if (table === 'teams') return route.fulfill(json([seat(1, 'Alex', '🦊', '#fb7185'), seat(2, 'Sam', '🐻', '#4cc3ff')]));
    if (table === 'leagues') return route.fulfill(json({ brand: { name: 'Test Pool', short: 'Test', colors: { gold: '#f7c548' } }, short_name: 'Test', sport: 'nfl', kind: 'predict', slug: 'test-pool' }));
    if (table === 'league') return route.fulfill(json({ league_id: 5, id: 5, name: 'Test Pool', season: '2026', phase: 'season', format: 'season', features: {} }));
    if (table === 'draft_state') return route.fulfill(json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null }));
    return route.fulfill(json([]));
  });
  await page.goto('./#/picks?g=9');
  return asked;
}

test('a friend got to one of my squares first: the grid shows theirs, and the rest go through on the next tap', async ({ page }) => {
  const asked = await open(page);
  await page.getByRole('button', { name: 'Row 5, column 5, free' }).click({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Row 7, column 7, free' }).click();
  await expect(page.getByText('2 to claim · 20 coins')).toBeVisible();
  await page.getByRole('button', { name: 'Claim', exact: true }).click();
  await expect(page.getByText('Someone has that square already')).toBeVisible();
  // nothing to work out by hand: the square that went is Sam's on the grid, and only the free one is still asked for
  await expect(page.getByRole('button', { name: 'Row 5, column 5: Sam' })).toBeVisible();
  await expect(page.getByText('1 to claim · 10 coins')).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-race.png` });
  await page.getByRole('button', { name: 'Claim', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Row 7, column 7: Alex' })).toBeVisible();
  expect(asked).toEqual([['sq:4:4', 'sq:6:6'], ['sq:6:6']]);
});

for (const [zone, time] of [['America/Los_Angeles', '3:30'], ['America/New_York', '6:30']] as const) {
  test.describe(`a phone in ${zone}`, () => {
    test.use({ timezoneId: zone });
    test('reads the kickoff in its own time', async ({ page }) => {
      await open(page);
      await expect(page.getByText(new RegExp(`Kickoff .*Feb 8.* ${time}\\sPM`, 'i'))).toBeVisible({ timeout: 30_000 });
    });
  });
}
