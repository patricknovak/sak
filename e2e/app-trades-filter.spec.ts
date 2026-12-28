import { expect, type Page, test } from './fixtures';

// The Trades page's league list (src/pages/Trades.tsx): one list under a filter that opens on the open offers, so a
// league's pile of declined and withdrawn offers stays out of the way until a GM asks for it. Against a mocked
// Supabase: team 1 signed in, one offer for them, one of theirs out, one between two other teams, a done deal and
// three that fell through.

const USER_ID = 'e2e-gm-1';
const team = (id: number, name: string, abbrev: string, gm: string, extra: Record<string, unknown> = {}) => ({ id, name, abbrev, gm_name: gm, login_email: null, user_id: null, color: '#60a5fa', emoji: '🏒', motto: null, fav_nhl: null, is_commish: false, joined_season: null, auto_lineup: false, autodraft: false, keepers_submitted: false, last_seen: null, auto_mode: 'off', auto_basis: 'proj', lineup_touched: null, role: 'gm', perms: {}, tv: {}, ...extra });
const TEAMS = [
  team(1, 'The Hip Czechs', 'HIP', 'Sam', { user_id: USER_ID, login_email: 'e2e-gm@example.com' }),
  team(2, 'Ice Holes', 'ICE', 'Terry'), team(3, 'Puck Bunnies', 'PCK', 'Jason'), team(4, 'Five Holers', 'FIV', 'Craig'),
];
const PLAYERS = [101, 102, 103, 104, 105, 106].map((id, i) => ({ id, name: ['Leon Draisaitl', 'Cale Makar', 'Jack Hughes', 'Igor Shesterkin', 'Mitch Marner', 'Quinn Hughes'][i], pos: i === 3 ? 'G' : i === 1 || i === 5 ? 'D' : 'C', elig: [], nhl_team: 'EDM', proj: 3 - i * 0.2, status: 'active', injury_status: null }));
const trade = (id: number, status: string, from: number, to: number, give: number, get: number) => ({ id, season: '2026-27', from_team: from, to_team: to, status, counter_of: null, note: null, review_note: null, created_at: `2026-12-0${(id % 6) + 1}T18:00:00Z`, responded_at: null, decided_at: null, parties: null, accepted_by: [],
  trade_items: [{ id: id * 10, trade_id: id, from_team: from, to_team: to, player_id: give, pick_id: null, pickups: null, coins: null }, { id: id * 10 + 1, trade_id: id, from_team: to, to_team: from, player_id: get, pick_id: null, pickups: null, coins: null }] });
const TRADES = [
  trade(9, 'proposed', 2, 1, 102, 101),   // for me to answer
  trade(8, 'proposed', 1, 3, 103, 104),   // mine, out
  trade(7, 'proposed', 2, 4, 105, 106),   // around the league
  trade(6, 'approved', 3, 4, 104, 105),
  trade(5, 'declined', 1, 2, 101, 102),
  trade(4, 'cancelled', 1, 4, 103, 106),
  trade(3, 'countered', 3, 1, 104, 101),
];

function json(data: unknown) {
  return { status: 200, contentType: 'application/json', headers: { 'content-range': Array.isArray(data) ? `0-${Math.max(data.length - 1, 0)}/${data.length}` : '0-0/1' }, body: JSON.stringify(data) };
}

async function asGm(page: Page) {
  await page.addInitScript((id) => {
    localStorage.setItem('sak-remember', '1');
    localStorage.setItem('sp_analytics_consent', 'denied');
    localStorage.setItem('sp_ads_consent', 'denied');
    localStorage.setItem('sak-auth', JSON.stringify({ access_token: 'e2e-access', refresh_token: 'e2e-refresh', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer',
      user: { id, aud: 'authenticated', role: 'authenticated', email: 'e2e-gm@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' } }));
  }, USER_ID);
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/auth/v1/user')) return route.fulfill(json({ id: USER_ID, email: 'e2e-gm@example.com', role: 'authenticated', aud: 'authenticated' }));
    if (url.includes('/auth/v1/') || url.includes('/functions/v1/')) return route.fulfill(json({}));
    if (url.includes('/rest/v1/rpc/')) return route.fulfill(json(null));
    if (url.includes('/rest/v1/teams')) return route.fulfill(json(TEAMS));
    if (url.includes('/rest/v1/trades')) return route.fulfill(json(TRADES));
    if (url.includes('/rest/v1/players')) return route.fulfill(json(PLAYERS));
    if (url.includes('/rest/v1/rosters')) return route.fulfill(json([{ team_id: 1, player_id: 101, slot: 'C' }, { team_id: 1, player_id: 103, slot: 'C' }, { team_id: 2, player_id: 102, slot: 'D' }, { team_id: 2, player_id: 105, slot: 'C' }, { team_id: 3, player_id: 104, slot: 'G' }, { team_id: 4, player_id: 106, slot: 'D' }]));
    if (url.includes('/rest/v1/league') && !url.includes('leagues') && !url.includes('league_')) return route.fulfill(json({ league_id: 1, name: 'SaK Superleague', season: '2026-27', phase: 'season', format: 'season', trade_deadline: '2027-03-05T20:00:00Z', trade_review_hours: 24 }));
    if (url.includes('/rest/v1/leagues')) return route.fulfill(json({ brand: null, short_name: 'SaK', sport: 'nhl', kind: 'fantasy' }));
    if (url.includes('/rest/v1/draft_state')) return route.fulfill(json({ status: 'done', pick: 0, round: 0, on_clock: null, deadline: null }));
    if (url.includes('/rest/v1/')) return route.fulfill(json([]));
    return route.fulfill({ status: 204, body: '' });
  });
}

test.describe('Trades: the league list opens on the open offers', () => {
  test('open by default, done and fell-through a tap away', async ({ page }) => {
    await page.setViewportSize({ width: Number(process.env.W ?? 390), height: 844 });
    await asGm(page);
    await page.goto('./#/trades');
    const list = page.locator('#trade-list');
    await expect(list.getByRole('tab', { name: /Open/ })).toHaveAttribute('aria-selected', 'true', { timeout: 30_000 });
    // two open offers in the list (mine out and the one around the league); the one for me stays up top with its buttons
    await expect(list.getByRole('tab', { name: /Open/ })).toContainText('2');
    await expect(list.getByText(/1 offer for you to answer/)).toBeVisible();
    await expect(list.getByRole('button', { name: 'Withdraw' })).toBeVisible();
    await expect(list.getByText('declined')).toHaveCount(0);
    await expect(list.getByText('cancelled')).toHaveCount(0);
    // league 1 is the founding league: its crest is on the tab and goes onto a Home Screen (src/lib/homeIcon.ts)
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', './icon-192.png');
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', './icon.svg');
    if (process.env.SHOT) { await list.evaluate((el) => el.scrollIntoView({ block: 'start' })); await page.screenshot({ path: `${process.env.SHOT}-open.png` }); }

    await list.getByRole('tab', { name: /Done deals/ }).click();
    await expect(list.getByText('approved')).toHaveCount(1);
    await expect(list.getByText('proposed')).toHaveCount(0);

    await list.getByRole('tab', { name: /Fell through/ }).click();
    await page.waitForTimeout(300);
    await expect(list.getByRole('tab', { name: /Fell through/ })).toContainText('3');
    await expect(list.getByText('declined')).toHaveCount(1);
    if (process.env.SHOT) { await list.evaluate((el) => el.scrollIntoView({ block: 'start' })); await page.screenshot({ path: `${process.env.SHOT}-fell.png` }); }

    // the header's jump goes back to the open offers
    await page.evaluate(() => window.scrollTo(0, 0));
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-top.png` });
    await page.getByRole('button', { name: /2 open offers/ }).click();
    await expect(list.getByRole('tab', { name: /Open/ })).toHaveAttribute('aria-selected', 'true');
  });
});
