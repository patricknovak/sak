import { expect, type Page, test } from './fixtures';

// Trades two drafts ahead and the Future Considerations line (migration 390, src/components/FutureConsiderations.tsx):
// the offer and the done deal show the line, the builder lists picks for the next two drafts and sends the line with the
// offer. Against a mocked Supabase, team 1 signed in.

const USER_ID = 'e2e-gm-1';
const team = (id: number, name: string, abbrev: string, gm: string, extra: Record<string, unknown> = {}) => ({ id, name, abbrev, gm_name: gm, login_email: null, user_id: null, color: '#60a5fa', emoji: '🏒', motto: null, fav_nhl: null, is_commish: false, joined_season: null, auto_lineup: false, autodraft: false, keepers_submitted: false, last_seen: null, auto_mode: 'off', auto_basis: 'proj', lineup_touched: null, role: 'gm', perms: {}, tv: {}, ...extra });
const TEAMS = [
  team(1, 'The Hip Czechs', 'HIP', 'Sam', { user_id: USER_ID, login_email: 'e2e-gm@example.com' }),
  team(2, 'Ice Holes', 'ICE', 'Terry'), team(3, 'Puck Bunnies', 'PCK', 'Jason'), team(4, 'Five Holers', 'FIV', 'Craig'),
];
const PLAYERS = [101, 102, 103, 104, 105, 106].map((id, i) => ({ id, name: ['Leon Draisaitl', 'Cale Makar', 'Jack Hughes', 'Igor Shesterkin', 'Mitch Marner', 'Quinn Hughes'][i], pos: i === 3 ? 'G' : i === 1 || i === 5 ? 'D' : 'C', elig: [], nhl_team: 'EDM', proj: 3 - i * 0.2, status: 'active', injury_status: null }));
const trade = (id: number, status: string, from: number, to: number, give: number, get: number) => ({ id, season: '2026-27', from_team: from, to_team: to, status, counter_of: null, note: null, review_note: null, created_at: `2026-12-0${(id % 6) + 1}T18:00:00Z`, responded_at: null, decided_at: null, parties: null, accepted_by: [],
  trade_items: [{ id: id * 10, trade_id: id, from_team: from, to_team: to, player_id: give, pick_id: null, pickups: null, coins: null }, { id: id * 10 + 1, trade_id: id, from_team: to, to_team: from, player_id: get, pick_id: null, pickups: null, coins: null }] });

function json(data: unknown) {
  return { status: 200, contentType: 'application/json', headers: { 'content-range': Array.isArray(data) ? `0-${Math.max(data.length - 1, 0)}/${data.length}` : '0-0/1' }, body: JSON.stringify(data) };
}

const pick = (id: number, season: string, round: number, owner: number, orig = owner) => ({ id, season, round, original_team: orig, team_id: owner, overall: null, player_id: null, picked_at: null, auto: false, note: null, league_id: 1 });
const PICKS = [
  pick(1, '2027-28', 1, 1), pick(2, '2027-28', 2, 1), pick(3, '2028-29', 1, 1), pick(4, '2028-29', 2, 1),
  pick(5, '2027-28', 1, 2), pick(6, '2028-29', 1, 2), pick(7, '2028-29', 3, 2, 4),
];
const FC = 'If Terry misses the playoffs, his 2028-29 3rd goes to Sam. Settled by the commish at the deadline.';
const TRADES = [
  { ...trade(9, 'proposed', 2, 1, 102, 101), future_considerations: FC,
    trade_items: [{ id: 90, trade_id: 9, from_team: 2, to_team: 1, player_id: 102, pick_id: null, pickups: null, coins: null }, { id: 91, trade_id: 9, from_team: 2, to_team: 1, player_id: null, pick_id: 6, pickups: null, coins: null }, { id: 92, trade_id: 9, from_team: 1, to_team: 2, player_id: 101, pick_id: null, pickups: null, coins: null }] },
  { ...trade(6, 'approved', 3, 4, 104, 105), future_considerations: 'Craig owes Jason a case of beer if Shesterkin wins the Vezina.' },
];
const sent: Record<string, unknown>[] = [];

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
    if (url.includes('/rest/v1/rpc/')) { if (url.includes('propose_trade')) sent.push(route.request().postDataJSON()); return route.fulfill(json(null)); }
    if (url.includes('/rest/v1/draft_picks')) return route.fulfill(json(PICKS));
    if (url.includes('/rest/v1/teams')) return route.fulfill(json(TEAMS));
    if (url.includes('/rest/v1/trades')) return route.fulfill(json(TRADES));
    if (/\/rest\/v1\/(league_)?players/.test(url)) return route.fulfill(json(PLAYERS));
    if (url.includes('/rest/v1/rosters')) return route.fulfill(json([{ team_id: 1, player_id: 101, slot: 'C' }, { team_id: 1, player_id: 103, slot: 'C' }, { team_id: 2, player_id: 102, slot: 'D' }, { team_id: 2, player_id: 105, slot: 'C' }, { team_id: 3, player_id: 104, slot: 'G' }, { team_id: 4, player_id: 106, slot: 'D' }]));
    if (url.includes('/rest/v1/league') && !url.includes('leagues') && !url.includes('league_')) return route.fulfill(json({ league_id: 1, name: 'SaK Superleague', season: '2026-27', phase: 'season', format: 'season', trade_deadline: '2027-03-05T20:00:00Z', trade_review_hours: 24 }));
    if (url.includes('/rest/v1/leagues')) return route.fulfill(json({ brand: null, short_name: 'SaK', sport: 'nhl', kind: 'fantasy' }));
    if (url.includes('/rest/v1/draft_state')) return route.fulfill(json({ status: 'done', pick: 0, round: 0, on_clock: null, deadline: null }));
    if (url.includes('/rest/v1/')) return route.fulfill(json([]));
    return route.fulfill({ status: 204, body: '' });
  });
}

test.describe('Trades: picks two drafts out and Future Considerations', () => {
  test('the line shows on offers and deals, and goes out with a new offer', async ({ page }) => {
    await page.setViewportSize({ width: Number(process.env.W ?? 390), height: 844 });
    await asGm(page);
    await page.goto('./#/trades');
    // the offer waiting on me carries its considerations and a pick two drafts out
    await expect(page.getByText(FC).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/2028-29 R1/).first()).toBeVisible();
    if (process.env.SHOT) { await page.getByText(FC).first().evaluate((el) => el.closest('.card')?.scrollIntoView({ block: 'center' })); await page.screenshot({ path: `${process.env.SHOT}-offer.png` }); }
    // the done deal keeps it on the record
    const list = page.locator('#trade-list');
    await list.getByRole('tab', { name: /Done deals/ }).click();
    await expect(list.getByText(/case of beer/)).toBeVisible();

    // build an offer to Terry: both drafts' picks are there, and the line goes with it
    await page.goto('./#/trades?with=2&give=101');
    await page.getByRole('button', { name: /Picks/ }).first().click();
    await expect(page.getByText(/2028-29 R2 pick/).first()).toBeVisible();
    await page.getByText(/2028-29 R2 pick/).first().click();
    await page.getByRole('button', { name: /Add Future Considerations/ }).click();
    await page.getByPlaceholder(/Terms you can't settle today/).fill('A 4th in 2029-30 if Makar plays fewer than 60 games');
    if (process.env.SHOT) { await page.getByPlaceholder(/Terms you can't settle today/).evaluate((el) => el.scrollIntoView({ block: 'center' })); await page.screenshot({ path: `${process.env.SHOT}-builder.png` }); }
    await page.getByRole('button', { name: /Send offer to/ }).click();
    await expect.poll(() => sent.length).toBeGreaterThan(0);
    expect(sent.at(-1)).toMatchObject({ p_to: 2, p_future: 'A 4th in 2029-30 if Makar plays fewer than 60 games' });
    expect((sent.at(-1) as { p_give_picks: number[] }).p_give_picks).toContain(4);
  });

  // 28 December 2026 (docs/DEVELOPMENT.md §9.155): a look at another page used to cost everything ticked
  test('an offer half built waits for the GM, takes in what they ask for on the way, and is gone once sent', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await asGm(page);
    const go = (to: string) => page.evaluate((h) => { location.hash = h; }, to);
    const tick = (name: RegExp | string) => page.getByRole('checkbox', { name });
    await page.goto('./#/trades?with=2');
    await tick('Leon Draisaitl in the deal').check({ timeout: 30_000 });
    await tick(/2027-28 R2 pick/).check();
    const note = page.getByPlaceholder('Sweeten it with a message (optional)');
    await note.fill('He is wasted on your bench');
    // away and back
    await go('#/standings');
    await expect(note).toHaveCount(0);
    await page.goBack();
    await expect(tick('Leon Draisaitl in the deal')).toBeChecked();
    await expect(tick(/2027-28 R2 pick/)).toBeChecked();
    await expect(note).toHaveValue('He is wasted on your bench');
    // a player of theirs, asked for from his own card: he joins the offer
    await go('#/trades?with=2&get=105');
    await expect(tick('Mitch Marner in the deal')).toBeChecked();
    await expect(tick('Leon Draisaitl in the deal')).toBeChecked();
    // taken out again, he stays out when the page is gone back to
    await tick('Mitch Marner in the deal').uncheck();
    await go('#/standings');
    await expect(note).toHaveCount(0);
    await page.goBack();
    await expect(tick('Leon Draisaitl in the deal')).toBeChecked();
    await expect(tick('Mitch Marner in the deal')).not.toBeChecked();
    await tick('Cale Makar in the deal').check();
    // each GM has an offer of their own
    await page.getByRole('button', { name: 'Jason', exact: true }).click();
    await expect(tick('Leon Draisaitl in the deal')).not.toBeChecked();
    await expect(page.getByRole('button', { name: 'Start over' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Terry', exact: true }).click();
    await expect(tick('Leon Draisaitl in the deal')).toBeChecked();
    const before = sent.length;
    await page.getByRole('button', { name: /Send offer to/ }).click();
    await expect.poll(() => sent.length).toBe(before + 1);
    expect(sent.at(-1)).toMatchObject({ p_to: 2, p_give: [101], p_get: [102], p_give_picks: [2], p_note: 'He is wasted on your bench' });
    // sent, it is out of the builder
    await page.getByRole('button', { name: 'Terry', exact: true }).click();
    await expect(tick('Leon Draisaitl in the deal')).not.toBeChecked();
    await expect(note).toHaveValue('');
  });
});
