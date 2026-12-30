import { expect, type Page, test } from './fixtures';

// "Who's in" on the home of a pool of two to four (src/components/PoolCrew.tsx, docs/DEVELOPMENT.md §9.139), in the weeks
// before the playoff bracket opens: the host sees by name who has come, a friend who has just joined can tell the chat
// they came from, and both send a message that says who is in. It goes once the pool has grown.

const NAMES = ['Dana', 'Sam', 'Jo', 'Riley', 'Alex'];
const NOW = '2026-12-29T19:00:00Z';
const json = (data: unknown) => ({ status: 200, contentType: 'application/json', headers: { 'content-range': Array.isArray(data) ? `0-${Math.max(data.length - 1, 0)}/${data.length}` : '0-0/1' }, body: JSON.stringify(data) });

const PICKEM = { id: 40, kind: 'pickem', title: 'Pick\'em', status: 'open', competition: 'nfl', from_round: 17, locked: false, to_pick: 16, next_lock: '2027-01-01T01:15:00Z' };

// `me` counts from 1; the first in the list is the host
async function home(page: Page, me: number, people: number, games: unknown[] = [PICKEM]) {
  const pool = { people };
  await page.clock.setFixedTime(new Date(NOW));
  const user = { id: `u${me}`, aud: 'authenticated', role: 'authenticated', email: `u${me}@example.com`, app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };
  await page.addInitScript(([u, at]) => {
    localStorage.setItem('sak-remember', '1');
    localStorage.setItem('sp_analytics_consent', 'denied');
    localStorage.setItem('sp_ads_consent', 'denied');
    localStorage.setItem('sak-auth', JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_in: 360000, expires_at: Math.floor(Date.parse(at as string) / 1000) + 360000, token_type: 'bearer', user: u }));
    // no share sheet of the phone's own here: Send copies the link
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } });
  }, [user, NOW] as const);
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/auth/v1/user')) return route.fulfill(json(user));
    if (url.includes('/auth/v1/') || url.includes('/functions/v1/')) return route.fulfill(json({}));
    if (url.includes('/rest/v1/rpc/')) {
      const name = url.split('/rest/v1/rpc/')[1]?.split('?')[0] ?? '';
      if (name === 'pool_competitions') return route.fulfill(json([{ id: 'nfl', name: 'NFL', short: 'NFL', sport: 'nfl', format: 'rounds', ext_id: null }]));
      if (name === 'pool_games_list') return route.fulfill(json(games));
      if (name === 'pool_scoreboard') return route.fulfill(json({ crown: null, games: [{ key: 'game:40', kind: 'pickem', title: 'Pick\'em', status: 'open', link: '/picks?g=40', members: pool.people, crown: true, mine: null, rows: [] }] }));
      if (name === 'pool_share_link') return route.fulfill(json('redzone1'));
      if (['pool_event_list', 'pool_invite_candidates', 'my_pools', 'pool_leaders'].includes(name)) return route.fulfill(json([]));
      return route.fulfill(json(null));
    }
    // the last seat is one nobody holds: never counted, never named
    if (url.includes('/rest/v1/teams')) return route.fulfill(json([...NAMES.slice(0, pool.people), 'Former member'].map((n, i) => ({ id: i + 1, name: n, abbrev: n.slice(0, 3).toUpperCase(), gm_name: n, login_email: null, user_id: i < pool.people ? `u${i + 1}` : null, color: '#4ade80', emoji: '🏈', is_commish: i === 0, role: 'gm', perms: {}, tv: {} }))));
    if (url.includes('/rest/v1/league') && !url.includes('leagues')) return route.fulfill(json({ league_id: 7, name: 'The Red Zone', season: '2026', phase: 'season', format: 'season' }));
    if (url.includes('/rest/v1/leagues')) return route.fulfill(json({ brand: null, short_name: 'RZ', sport: 'nfl', kind: 'predict' }));
    if (url.includes('/rest/v1/draft_state')) return route.fulfill(json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null }));
    if (url.includes('/rest/v1/')) return route.fulfill(json([]));
    return route.fulfill({ status: 204, body: '' });
  });
  return pool;
}
const card = (page: Page) => page.getByRole('region', { name: 'Who’s in' });

test.describe('Who’s in, on a thin pool’s home', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the host sees who came and sends a message that names them, on the first screen', async ({ page }) => {
    await home(page, 1, 2);
    await page.goto('./#/');
    await expect(card(page).getByRole('heading', { name: 'Sam is in. Who’s missing?' })).toBeVisible({ timeout: 30_000 });
    await expect(card(page).getByRole('button', { name: 'Invite someone to this place' })).toHaveCount(3);
    await expect(card(page).getByText('Former member')).toHaveCount(0);
    await expect(card(page).getByText('Sam and I are in The Red Zone on Super Pools. Join us! The playoff bracket opens the night the field is set, Sunday January 10. Pick a name and you’re in. Free, never money.')).toBeVisible();
    // it is the host's one invite, and theirs to keep
    await expect(page.getByRole('button', { name: 'Share the invite link' })).toHaveCount(0);
    await expect(card(page).getByRole('button', { name: 'Hide this' })).toHaveCount(0);
    // Send it is above the dock, with nothing scrolled
    await page.waitForTimeout(500);
    const send = (await card(page).getByRole('button', { name: 'Send it' }).boundingBox())!, dock = (await page.getByRole('link', { name: 'Chat' }).last().boundingBox())!;
    expect(send.y + send.height).toBeLessThan(dock.y);
    await card(page).getByRole('button', { name: 'Send it' }).click();
    await expect(page.getByText(/join\/redzone1\?src=crew&next=nfl-post-2026/).first()).toBeVisible();
  });

  test('a friend who has joined tells the chat they came from, and the card is done', async ({ page }) => {
    await home(page, 2, 3);
    await page.goto('./#/');
    await expect(card(page).getByRole('heading', { name: 'You’re in with Dana and Jo. Who’s missing?' })).toBeVisible({ timeout: 30_000 });
    await expect(card(page).getByText(/^Dana, Jo and I are in The Red Zone/)).toBeVisible();
    await card(page).getByRole('button', { name: 'Send it' }).click();
    const sheet = page.locator('[data-sheet]');
    // looked at and closed: still to send
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    // and slid away: opened again on its way out it is the same one, and nothing is drawn for the key below to land on
    await expect(page.locator('.sheet-panel')).toHaveCount(0);
    await expect(card(page)).toBeVisible();
    // on a slow phone the key can land the instant the sheet is drawn, before anything else has run: it is heard then too
    await page.evaluate(() => {
      new MutationObserver((_, o) => {
        if (!document.querySelector('[data-sheet]')) return;
        o.disconnect();
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      }).observe(document.body, { childList: true, subtree: true });
      // drawing it takes this phone a while
      const { insertBefore, appendChild } = Element.prototype;
      const slow = (n: Node) => { if (n instanceof Element && n.matches('[data-sheet]')) for (const till = performance.now() + 30; performance.now() < till;); };
      Element.prototype.insertBefore = function <T extends Node>(n: T, at: Node | null) { slow(n); return insertBefore.call(this, n, at) as T; };
      Element.prototype.appendChild = function <T extends Node>(n: T) { slow(n); return appendChild.call(this, n) as T; };
    });
    await card(page).getByRole('button', { name: 'Send it' }).click();
    await page.waitForTimeout(600);
    await expect(sheet).toHaveCount(0);
    await card(page).getByRole('button', { name: 'Send it' }).click();
    await sheet.getByRole('button', { name: /copy/i }).first().click();
    await page.keyboard.press('Escape');
    await expect(card(page)).toHaveCount(0);
    await page.reload();
    // the plain invite is still there for later
    await expect(page.getByRole('button', { name: 'Share the invite link' })).toBeVisible({ timeout: 30_000 });
    await expect(card(page)).toHaveCount(0);
  });

  test('once the bracket is on, the message says when it locks', async ({ page }) => {
    await home(page, 2, 2, [{ id: 41, kind: 'bracket', title: 'The bracket', status: 'open', competition: 'nfl-post-2026', from_round: 1, locked: false, to_pick: 1, next_lock: '2027-01-16T21:30:00Z' }]);
    await page.goto('./#/');
    await expect(card(page).getByText(/The playoff bracket is open, and locks Saturday, January 16 at 4:30 PM Eastern\./)).toBeVisible({ timeout: 30_000 });
    // their own bracket comes first while it is empty
    const mine = (await page.getByRole('link', { name: /The bracket.*1 to pick/ }).boundingBox())!, who = (await card(page).boundingBox())!;
    expect(mine.y).toBeLessThan(who.y);
  });

  test('a host alone has the first invite, and a pool of five has outgrown the card', async ({ page }) => {
    const pool = await home(page, 1, 1);
    await page.goto('./#/');
    await expect(page.getByRole('button', { name: 'Share the invite link' })).toBeVisible({ timeout: 30_000 });
    await expect(card(page)).toHaveCount(0);
    pool.people = 5;
    await page.reload();
    await expect(page.getByText('Rank', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Share the invite link' })).toHaveCount(1);
    await expect(card(page)).toHaveCount(0);
  });
});
