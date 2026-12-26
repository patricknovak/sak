import { expect, type Page, test } from './fixtures';

// The host of a pool on a sport whose playoffs have just opened is told on the pool's home, with one tap to Add a game
// (src/components/PlayoffsOpen.tsx): the promise the event landing pages make to a pool started weeks ahead.

const USER_ID = 'e2e-playoffs-host';
const soon = new Date(Date.now() + 4 * 864e5).toISOString();
const NFL = { competition: 'nfl', name: 'NFL', sport: 'nfl', kinds: ['pickem', 'survivor'], pack: null, stage: 'Week 18 under way', open_round: 18, open_label: 'Week 18', final_round: 18, final_label: 'Week 18', club_word: 'team', word: 'Week', sheets: [], grids: [], game_grids: [], next_lock: soon, final_starts: null };
const POST = { competition: 'nfl-post-2026', name: 'NFL Playoffs', sport: 'nfl', kinds: ['series', 'bracket', 'survivor', 'sweep'], pack: null, stage: 'Wild card next', open_round: 1, open_label: 'Wild card', final_round: 4, final_label: 'Super Bowl', club_word: 'team', sheets: [],
  grids: [{ id: 9, round: 4, label: 'Super Bowl', short: 'Super Bowl', best_of: 1, starts_at: null, tbd: true, high: null, low: null }], game_grids: [], next_lock: soon, final_starts: null };

// March Madness counts as basketball: a pool on the NBA's weeks, started from the hosts' page, is offered the tournament
const NBA = { ...NFL, competition: 'nba-2026-27', name: 'NBA 2026-27', sport: 'nba', kinds: ['pickem', 'survivor', 'streak'] };
const MM = { ...POST, competition: 'ncaam-2027', name: 'March Madness 2027', sport: 'ncaab', kinds: ['bracket', 'series'], grids: [], open_label: 'First Round', final_label: 'National Championship' };
let EVENTS: unknown[] = [NFL, POST];
// what the page asked the server to start, and when that bracket locks
let STARTED: unknown[] = [];
let TO_PICK = 1;
const LOCK = '2027-01-16T21:30:00Z';
test.beforeEach(() => { STARTED = []; TO_PICK = 1; });

function json(data: unknown) {
  return { status: 200, contentType: 'application/json', headers: { 'content-range': Array.isArray(data) ? `0-${Math.max(data.length - 1, 0)}/${data.length}` : '0-0/1' }, body: JSON.stringify(data) };
}

async function asHost(page: Page, own: unknown[], host = true) {
  await page.addInitScript((id) => {
    localStorage.setItem('sak-remember', '1');
    localStorage.setItem('sp_analytics_consent', 'denied');
    localStorage.setItem('sp_ads_consent', 'denied');
    localStorage.setItem('sak-auth', JSON.stringify({ access_token: 'e2e-access', refresh_token: 'e2e-refresh', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer',
      user: { id, aud: 'authenticated', role: 'authenticated', email: 'e2e-host@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' } }));
  }, USER_ID);
  await page.route('**/*googletagmanager.com/**', (route) => route.fulfill({ status: 204, body: '' }));
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/auth/v1/user')) return route.fulfill(json({ id: USER_ID, email: 'e2e-host@example.com', role: 'authenticated', aud: 'authenticated' }));
    if (url.includes('/auth/v1/')) return route.fulfill(json({}));
    if (url.includes('/rest/v1/rpc/')) {
      const name = url.split('/rest/v1/rpc/')[1]?.split('?')[0] ?? '';
      if (name === 'pool_event_list') return route.fulfill(json(EVENTS));
      if (name === 'pool_competitions') return route.fulfill(json(own));
      if (name === 'pool_game_start') { STARTED.push(route.request().postDataJSON()); return route.fulfill(json(41)); }
      if (name === 'pool_games_list') return route.fulfill(json(STARTED.length ? [{ id: 41, kind: 'bracket', title: 'The bracket', status: 'open', competition: 'nfl-post-2026', from_round: 1, locked: false, to_pick: TO_PICK, next_lock: LOCK }] : []));
      if (name === 'pool_share_link') return route.fulfill(json('redzone1'));
      return route.fulfill(json(null));
    }
    if (url.includes('/rest/v1/teams')) return route.fulfill(json([...(host ? [] : [{ id: 2, name: 'Dana', abbrev: 'DAN', gm_name: 'Dana', login_email: null, user_id: 'e2e-dana', color: '#38bdf8', emoji: '🏈', motto: null, is_commish: true, role: 'gm', perms: {}, tv: {} }]), { id: 1, name: 'Sam', abbrev: 'SAM', gm_name: 'Sam', login_email: 'e2e-host@example.com', user_id: USER_ID, color: '#4ade80', emoji: '🏈', motto: null, fav_nhl: null, is_commish: host, joined_season: null, auto_lineup: false, autodraft: false, keepers_submitted: false, last_seen: null, auto_mode: 'off', auto_basis: 'proj', lineup_touched: null, role: 'gm', perms: {}, tv: {} }]));
    if (url.includes('/rest/v1/league') && !url.includes('leagues')) return route.fulfill(json({ league_id: 7, name: 'The Red Zone', season: '2026', phase: 'season', format: 'season' }));
    if (url.includes('/rest/v1/leagues')) return route.fulfill(json({ brand: null, short_name: 'RZ', sport: 'nfl', kind: 'predict' }));
    if (url.includes('/rest/v1/draft_state')) return route.fulfill(json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null }));
    if (url.includes('/rest/v1/')) return route.fulfill(json([]));
    return route.fulfill({ status: 204, body: '' });
  });
}

test.describe('The playoffs are open, on the pool home', () => {
  test('a host whose pool follows the sport is offered its playoffs, and can put the card away', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await asHost(page, [{ id: 'nfl', name: 'NFL', short: 'NFL', sport: 'nfl', format: 'rounds', ext_id: null }]);
    await page.goto('./#/');
    const card = page.getByRole('region', { name: /NFL Playoffs are open/i });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText(/Same pool, same people, same table/i)).toBeVisible();
    await expect(card.getByText('Bracket', { exact: true })).toBeVisible();
    // the bracket is one tap from here; the rest are a page away
    await expect(card.getByRole('button', { name: 'Add the bracket' })).toBeVisible();
    await expect(card.getByRole('link', { name: /add a game of another kind/i })).toHaveAttribute('href', /#\/host\?add=1/);
    if (process.env.SHOT) { await card.evaluate((el) => el.scrollIntoView({ block: 'center' })); await page.screenshot({ path: process.env.SHOT }); }
    await card.getByRole('button', { name: /Not now/i }).click();
    await expect(card).toBeHidden();
  });

  test('one tap adds the bracket, and the next has the message for the group', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    EVENTS = [NFL, { ...POST, next_lock: LOCK }];
    try {
      await page.clock.setFixedTime(new Date('2027-01-11T14:00:00Z'));
      await asHost(page, [{ id: 'nfl', name: 'NFL', short: 'NFL', sport: 'nfl', format: 'rounds', ext_id: null }]);
      await page.goto('./#/');
      await page.getByRole('button', { name: 'Add the bracket' }).click({ timeout: 30_000 });
      const tell = page.getByRole('region', { name: 'The playoff bracket is on' });
      await expect(tell).toBeVisible();
      expect(STARTED).toEqual([{ p_kind: 'bracket', p_competition: 'nfl-post-2026', p_rules: {} }]);
      await expect(page.getByRole('region', { name: /NFL Playoffs are open/i })).toHaveCount(0);
      await expect(tell.getByText('The playoff bracket is open in The Red Zone. Pick every winner through to the final before the first game, Saturday, January 16 at 4:30 PM Eastern. New here? Pick a name and you’re in.')).toBeVisible();
      await expect(tell.getByRole('link', { name: 'Fill in mine' })).toHaveAttribute('href', /#\/picks\?g=41/);
      await expect(page.getByRole('link', { name: /The bracket.*1 to pick/ })).toBeVisible();
      await tell.getByRole('button', { name: 'Send it' }).click();
      await expect(page.getByText(/join\/redzone1\?src=bracket/).first()).toBeVisible();
      // not sent yet: it is still there on the next visit, until it is put away
      await page.reload();
      await expect(tell).toBeVisible({ timeout: 30_000 });
      await tell.getByRole('button', { name: 'Hide this' }).click();
      await expect(tell).toHaveCount(0);
      await page.reload();
      await expect(page.getByRole('link', { name: /The bracket.*1 to pick/ })).toBeVisible({ timeout: 30_000 });
      await expect(tell).toHaveCount(0);
    } finally { EVENTS = [NFL, POST]; }
  });

  test('a pool on the NBA is offered March Madness, named as a name', async ({ page }) => {
    EVENTS = [NBA, MM];
    try {
      await asHost(page, [{ id: 'nba-2026-27', name: 'NBA 2026-27', short: 'NBA', sport: 'nba', format: 'rounds', ext_id: null }]);
      await page.goto('./#/');
      await expect(page.getByRole('heading', { name: /March Madness is open\. Add it to this pool\./i })).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole('region', { name: /March Madness is open/i })).toBeVisible();
    } finally { EVENTS = [NFL, POST]; }
  });

  test('a pool already on the playoffs, or on another sport, is not', async ({ page }) => {
    await asHost(page, [{ id: 'nfl', name: 'NFL', short: 'NFL', sport: 'nfl', format: 'rounds', ext_id: null }, { id: 'nfl-post-2026', name: 'NFL Playoffs', short: 'NFL', sport: 'nfl', format: 'series', ext_id: null }]);
    await page.goto('./#/');
    await expect(page.getByRole('link', { name: /Questions/i }).first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    await expect(page.getByRole('region', { name: /are open/i })).toHaveCount(0);
  });
});

// The weeks before that night (22 December 2026, src/components/PlayoffsComing.tsx): the bracket a pool was started for
// is named on its home, for the host and their friends, with the dates for their own calendar.
test.describe('The playoffs are coming, on the pool home', () => {
  const own = [{ id: 'nfl', name: 'NFL', short: 'NFL', sport: 'nfl', format: 'rounds', ext_id: null }];
  test.use({ viewport: { width: 390, height: 844 } });

  test('a friend reads when it opens and whose job it is, and puts the dates in their calendar', async ({ page }) => {
    EVENTS = [NFL];
    try {
      await page.clock.setFixedTime(new Date('2026-12-22T19:00:00Z'));
      await asHost(page, own, false);
      await page.goto('./#/');
      const card = page.getByRole('region', { name: /playoff bracket is coming/i });
      await expect(card.getByRole('heading', { name: /opens the night the field is set, Sunday January 10/i })).toBeVisible({ timeout: 30_000 });
      await expect(card.getByText(/Dana adds it to this pool that night/)).toBeVisible();
      const [file] = await Promise.all([page.waitForEvent('download'), card.getByRole('button', { name: /Remind me from my calendar/i }).click()]);
      const stream = await file.createReadStream();
      let ics = '';
      for await (const c of stream) ics += c;
      expect(ics).toContain('DTSTART:20270111T140000Z');
      expect(ics).toContain('DTSTART:20270116T213000Z');
      await card.getByRole('button', { name: /Hide this/i }).click();
      await expect(card).toBeHidden();
    } finally { EVENTS = [NFL, POST]; }
  });

  test('once it is open a friend is told it waits on the host, and the host gets the button instead', async ({ page, context }) => {
    // still before the first game, whatever day the test runs
    const POSTED = { ...POST, next_lock: '2027-01-16T21:30:00Z' };
    EVENTS = [NFL, POSTED];
    try {
      await page.clock.setFixedTime(new Date('2027-01-12T19:00:00Z'));
      await asHost(page, own, false);
      await page.goto('./#/');
      await expect(page.getByRole('region', { name: /playoff bracket is open/i }).getByText(/one tap of Dana’s/)).toBeVisible({ timeout: 30_000 });
      const host = await context.newPage();
      await host.clock.setFixedTime(new Date('2027-01-12T19:00:00Z'));
      await asHost(host, own);
      await host.goto('./#/');
      await expect(host.getByRole('region', { name: /NFL Playoffs are open/i })).toBeVisible({ timeout: 30_000 });
      await expect(host.getByRole('region', { name: /playoff bracket/i })).toHaveCount(0);
    } finally { EVENTS = [NFL, POST]; }
  });
});

// The Home Screen sheet rises over the bottom of Home 2.5 seconds in (src/components/InstallPrompt.tsx). It waits while
// there is a bracket to add, to tell the group about or to fill in, and comes back once there isn't.
test.describe('The Home Screen sheet waits for the bracket', () => {
  test.use({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  const own = [{ id: 'nfl', name: 'NFL', short: 'NFL', sport: 'nfl', format: 'rounds', ext_id: null }];
  const sheet = (page: Page) => page.getByRole('dialog', { name: /Home Screen|iPhone app/ });
  // longer than the sheet's own wait
  const settle = (page: Page) => page.waitForTimeout(4000);

  test('for the host: not over Add the bracket, nor Now tell your group, and back once theirs is in', async ({ page }) => {
    EVENTS = [NFL, { ...POST, next_lock: LOCK }];
    try {
      await page.clock.setFixedTime(new Date('2027-01-11T14:00:00Z'));
      const follows = [...own];
      await asHost(page, follows);
      await page.goto('./#/');
      const add = page.getByRole('button', { name: 'Add the bracket' });
      await expect(add).toBeVisible({ timeout: 30_000 });
      await settle(page);
      await expect(sheet(page)).toHaveCount(0);
      await add.click();
      const tell = page.getByRole('region', { name: 'The playoff bracket is on' });
      await expect(tell).toBeVisible();
      await settle(page);
      await expect(sheet(page)).toHaveCount(0);
      // theirs is filled in, and the pool is on the playoffs now
      TO_PICK = 0;
      follows.push({ id: 'nfl-post-2026', name: 'NFL Playoffs', short: 'NFL', sport: 'nfl', format: 'series', ext_id: null });
      await page.reload();
      await expect(tell).toBeVisible({ timeout: 30_000 });
      await settle(page);
      await expect(sheet(page)).toHaveCount(0);
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-held.png` });
      await tell.getByRole('button', { name: 'Hide this' }).click();
      await expect(sheet(page)).toBeVisible();
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-back.png` });
    } finally { EVENTS = [NFL, POST]; }
  });

  test('for a friend: not over their first bracket, and back once it is filled in', async ({ page }) => {
    STARTED = [{}];
    await page.clock.setFixedTime(new Date('2027-01-11T14:00:00Z'));
    await asHost(page, own, false);
    await page.goto('./#/');
    await expect(page.getByRole('link', { name: /The bracket.*1 to pick/ })).toBeVisible({ timeout: 30_000 });
    await settle(page);
    await expect(sheet(page)).toHaveCount(0);
    TO_PICK = 0;
    await page.reload();
    await expect(sheet(page)).toBeVisible({ timeout: 30_000 });
  });
});
