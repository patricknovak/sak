import { devices } from '@playwright/test';
import { expect, type Page, test } from './fixtures';

// The page a friend opens from an invite (#/join/<code>), on a phone: the pitch, a name, a first call, and in. The join
// is how a pool grows, so this walks it against a mocked Supabase, and checks what broke it on 24 November 2026: the
// consent line floating over Join the pool. The line is part of the page now (ConsentSlot) and must never sit on a
// button a newcomer reaches for.

const { defaultBrowserType: _engine, ...phone } = devices['iPhone 13'];
test.use({ ...phone });

function json(data: unknown, status = 200) {
  return { status, contentType: 'application/json', headers: { 'content-range': '0-0/1' }, body: JSON.stringify(data) };
}
const GUEST = 'guest-e2e@guest.superpoolsai.com';
const user = { id: 'e2e-guest', aud: 'authenticated', role: 'authenticated', email: GUEST, email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: { provider: 'email' }, user_metadata: { guest: true }, created_at: '2026-01-01T00:00:00Z' };
const closes = new Date(Date.now() + 30 * 36e5).toISOString();
const preview = {
  ok: true, reason: null, league_id: 77, league: 'Friday Watch Party', short: 'FWP', kind: 'predict', role: 'gm', team: null,
  brand: { colors: { gold: '#fb7185' }, coin: { name: 'Coins', emoji: '🪙' }, tagline: 'A Super Pools pool', wordmark: { a: 'FRIDAY', b: 'WATCH PARTY' } },
  host: 'Dana', members: 2, open_questions: 1, next_market: 1, next_question: 'Who goes home first?', next_closes: closes,
  next_outcomes: [{ key: 'a', label: 'The chef', pct: 50 }, { key: 'b', label: 'The pilot', pct: 50 }],
};

async function mock(page: Page, seen: { join: Record<string, unknown>[]; buy: Record<string, unknown>[] }) {
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const req = route.request(), url = req.url();
    const signedIn = (req.headers()['authorization'] ?? '').includes('e2e-guest-access');
    if (url.includes('/auth/v1/token')) return route.fulfill(json({ access_token: 'e2e-guest-access', refresh_token: 'r', expires_in: 3600, token_type: 'bearer', user }));
    if (url.includes('/auth/v1/user')) return route.fulfill(json(user));
    if (url.includes('/auth/v1/')) return route.fulfill(json({}));
    if (url.includes('/functions/v1/join')) {
      // the start and join pages first ask which switches are on (the bot check's key); that ask isn't a door
      if ((route.request().postDataJSON() as { config?: boolean } | null)?.config === true) return route.fulfill(json({ ok: true, turnstile: '', human: false, codes: true }));
      seen.join.push(req.postDataJSON() as Record<string, unknown>);
      return route.fulfill(json({ ok: true, league: 77, email: GUEST, password: 'pw-e2e-guest' }));
    }
    if (url.includes('/rest/v1/rpc/invite_preview')) return route.fulfill(json(preview));
    if (url.includes('/rest/v1/rpc/pool_buy')) { seen.buy.push(req.postDataJSON() as Record<string, unknown>); return route.fulfill(json({ ok: true })); }
    if (url.includes('/rest/v1/rpc/pool_scoreboard')) return route.fulfill(json({ games: [], crown: null }));
    if (url.includes('/rest/v1/rpc/')) return route.fulfill(json(null));
    if (url.includes('/rest/v1/teams')) return route.fulfill(json(signedIn ? [{ id: 2, league_id: 77, name: 'Sam', abbrev: 'SAM', gm_name: 'Sam', user_id: 'e2e-guest', is_commish: false, role: 'gm', color: '#38bdf8', emoji: '🎯', perms: {}, tv: {} }] : []));
    if (/\/rest\/v1\/league(\?|$)/.test(url)) return route.fulfill(signedIn ? json({ league_id: 77, name: 'Friday Watch Party', season: '2026', phase: 'season', format: 'season' }) : json({ code: 'PGRST116', message: 'no rows' }, 406));
    if (url.includes('/rest/v1/leagues')) return route.fulfill(json({ brand: preview.brand, short_name: 'FWP', sport: 'nhl', kind: 'predict' }));
    if (url.includes('/rest/v1/draft_state')) return route.fulfill(json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null }));
    if (url.includes('/rest/v1/coin_balances')) return route.fulfill(json({ balance: 1000, escrow: 0 }));
    return route.fulfill(json([]));
  });
}

// two boxes on the screen that share any pixel
const overlap = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test.describe('an invite opened on a phone', () => {
  test('the pitch, a name and a first call: in, with the call placed', async ({ page }) => {
    const seen = { join: [] as Record<string, unknown>[], buy: [] as Record<string, unknown>[] };
    await mock(page, seen);
    await page.goto('./#/join/e2ecode1?src=share');
    await expect(page.getByRole('heading', { name: 'Friday Watch Party' })).toBeVisible();
    await expect(page.getByText(/Dana invited you/)).toBeVisible();
    await expect(page.getByText('Who goes home first?')).toBeVisible();

    // with Join the pool on the screen, the consent line (still unanswered) is nowhere on it
    const join = page.getByRole('button', { name: 'Join the pool' });
    const consent = page.getByRole('dialog', { name: /Analytics and ads/i });
    await expect(consent).toBeAttached();
    await join.scrollIntoViewIfNeeded();
    const jb = (await join.boundingBox())!, cb = (await consent.boundingBox())!;
    expect(overlap(jb, cb)).toBe(false);
    expect(await consent.evaluate((el) => getComputedStyle(el).position)).not.toBe('fixed');

    await page.getByRole('button', { name: /The pilot/ }).click();
    await expect(page.getByText(/Your first call: /)).toBeVisible();
    await page.getByLabel('Your name').fill('Sam');
    await join.click();

    // a seat from just a name, then the call picked on the invite, placed in the pool just joined
    await expect.poll(() => seen.join.length).toBe(1);
    expect(seen.join[0]).toMatchObject({ code: 'e2ecode1', name: 'Sam', guest: true });
    await expect.poll(() => seen.buy.length).toBe(1);
    expect(seen.buy[0]).toMatchObject({ p_market: 1, p_outcome: 'b', p_coins: 100 });
    // and they land in the pool, greeted by name, the consent line in the page above it
    await expect(page.getByRole('heading', { name: /Hi Sam/ })).toBeVisible({ timeout: 20_000 });
    const line = page.getByRole('dialog', { name: /Analytics and ads/i });
    await expect(line).toBeVisible();
    expect(await line.evaluate((el) => getComputedStyle(el).position)).not.toBe('fixed');
  });

  test('a link that has expired says so and offers a pool of your own', async ({ page }) => {
    const seen = { join: [] as Record<string, unknown>[], buy: [] as Record<string, unknown>[] };
    await mock(page, seen);
    await page.route('**/rest/v1/rpc/invite_preview', (route) => route.fulfill(json({ ok: false, reason: 'expired' })));
    await page.goto('./#/join/e2ecode1');
    await expect(page.getByText(/That invite has expired/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Start a pool of your own' })).toHaveAttribute('href', '#/new');
  });

  // 22 December 2026 (§9.131): the link in the group chat is how friends come back
  test('someone already in goes straight to the pool, even from an expired link, and Back does not bounce', async ({ page }) => {
    const seen = { join: [] as Record<string, unknown>[], buy: [] as Record<string, unknown>[] };
    await mock(page, seen);
    await page.route('**/rest/v1/rpc/invite_preview', (route) => route.fulfill(json({ ok: false, reason: 'expired' })));
    await page.route('**/rest/v1/rpc/invite_seat', (route) => route.fulfill(json(77)));
    await page.addInitScript((u) => localStorage.setItem('sak-auth', JSON.stringify({ access_token: 'e2e-guest-access', refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: u })), user);
    await page.goto('./#/privacy');
    await page.goto('./#/join/e2ecode1');
    await expect(page.getByRole('heading', { name: /Hi Sam/ })).toBeVisible({ timeout: 20_000 });
    await page.goBack();
    await expect(page).toHaveURL(/#\/privacy/);
    expect(seen.join).toHaveLength(0);
  });

  test('a database that can’t answer who is in shows the invite as before', async ({ page }) => {
    const seen = { join: [] as Record<string, unknown>[], buy: [] as Record<string, unknown>[] };
    await mock(page, seen);
    await page.route('**/rest/v1/rpc/invite_seat', (route) => route.fulfill(json({ code: 'PGRST202', message: 'no such function' }, 404)));
    await page.addInitScript((u) => localStorage.setItem('sak-auth', JSON.stringify({ access_token: 'e2e-guest-access', refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: u })), user);
    await page.goto('./#/join/e2ecode1');
    await expect(page.getByRole('heading', { name: 'Friday Watch Party' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Open the pool/ })).toBeVisible();
  });

  test('a seat outlives a phone that cleared the site’s storage, and signing out forgets it', async ({ page }) => {
    const seen = { join: [] as Record<string, unknown>[], buy: [] as Record<string, unknown>[] };
    await mock(page, seen);
    // the Worker's cookie, stood in for (worker/seat.ts has its own test)
    let cookie: string | null = null;
    await page.route('**/api/seat', (route) => {
      const m = route.request().method();
      if (m === 'PUT') cookie = (route.request().postDataJSON() as { t: string }).t;
      if (m === 'DELETE') cookie = null;
      return route.fulfill(json(m === 'POST' ? { t: cookie } : { ok: true }));
    });
    await page.goto('./#/join/e2ecode1');
    await page.getByLabel('Your name').fill('Sam');
    await page.getByRole('button', { name: 'Join the pool' }).click();
    await expect(page.getByRole('heading', { name: /Hi Sam/ })).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => cookie).toBe('r');

    // what Safari does after a week without a visit
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.goto('about:blank');
    await page.goto('./#/');
    await expect(page.getByRole('heading', { name: /Hi Sam/ })).toBeVisible({ timeout: 20_000 });

    page.on('dialog', (d) => void d.accept());
    await page.goto('./#/profile');
    await page.getByRole('button', { name: 'Sign out' }).last().click();
    await expect.poll(() => cookie).toBe(null);
  });

  test('a join whose answer was lost asks again as the same person', async ({ page }) => {
    const seen = { join: [] as Record<string, unknown>[], buy: [] as Record<string, unknown>[] };
    await mock(page, seen);
    const keys: unknown[] = [];
    await page.route('**/functions/v1/join', (route) => {
      const b = route.request().postDataJSON() as { config?: boolean; key?: string };
      if (b.config) return route.fallback();
      keys.push(b.key);
      return keys.length === 1 ? route.abort() : route.fallback();
    });
    await page.goto('./#/join/e2ecode1');
    await page.getByLabel('Your name').fill('Sam');
    await page.getByRole('button', { name: 'Join the pool' }).click();
    await expect(page.getByText(/Couldn’t join right now/)).toBeVisible();
    await page.reload();
    await page.getByLabel('Your name').fill('Sam');
    await page.getByRole('button', { name: 'Join the pool' }).click();
    await expect(page.getByRole('heading', { name: /Hi Sam/ })).toBeVisible({ timeout: 20_000 });
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);
  });

  test('a pool’s link that has let in all it can says to ask for a fresh one', async ({ page }) => {
    await mock(page, { join: [], buy: [] });
    await page.route('**/rest/v1/rpc/invite_preview', (route) => route.fulfill(json({ ...preview, ok: false, reason: 'used' })));
    await page.goto('./#/join/e2ecode1');
    await expect(page.getByText(/let in as many people as it can/)).toBeVisible();
    await expect(page.getByText(/already been used/)).toHaveCount(0);
  });

  // §9.133: an office or a bar on one Wi-Fi
  test('a pool’s link that ran out says anyone in it can set it going again', async ({ page }) => {
    await mock(page, { join: [], buy: [] });
    await page.route('**/rest/v1/rpc/invite_preview', (route) => route.fulfill(json({ ...preview, ok: false, reason: 'expired' })));
    await page.goto('./#/join/e2ecode1');
    await expect(page.getByText(/Ask anyone in the pool to share it again/)).toBeVisible();
  });

  test('a full Wi-Fi asks for an email, and a phone off it tries again with just a name', async ({ page }) => {
    const seen = { join: [] as Record<string, unknown>[], buy: [] as Record<string, unknown>[] };
    await mock(page, seen);
    let full = true;
    await page.route('**/functions/v1/join', (route) => {
      if ((route.request().postDataJSON() as { config?: boolean }).config || !full) return route.fallback();
      full = false;
      return route.fulfill(json({ error: 'A lot of people have joined from this connection today. Add an email and you’re in, or switch your phone off this Wi-Fi and join with just your name.', needEmail: true }, 429));
    });
    await page.goto('./#/join/e2ecode1');
    await page.getByLabel('Your name').fill('Sam');
    await page.getByRole('button', { name: 'Join the pool' }).click();
    await expect(page.getByText(/A lot of people have joined from this connection/)).toBeVisible();
    await expect(page.getByLabel('Email')).toBeVisible();
    await page.getByRole('button', { name: 'Try again with just your name' }).click();
    await expect(page.getByLabel('Email')).toHaveCount(0);
    await expect(page.getByLabel('Your name')).toHaveValue('Sam');
    await page.getByRole('button', { name: 'Join the pool' }).click();
    await expect(page.getByRole('heading', { name: /Hi Sam/ })).toBeVisible({ timeout: 20_000 });
    expect(seen.join[0]).toMatchObject({ guest: true, name: 'Sam' });
  });

  test('a room joining at once waits its turn to sign in, and gets in', async ({ page }) => {
    test.setTimeout(90_000);
    const seen = { join: [] as Record<string, unknown>[], buy: [] as Record<string, unknown>[] };
    await mock(page, seen);
    let asks = 0;
    await page.route('**/auth/v1/token**', (route) => (++asks <= 2 ? route.fulfill(json({ code: 429, error_code: 'over_request_rate_limit', msg: 'Request rate limit reached' }, 429)) : route.fallback()));
    await page.goto('./#/join/e2ecode1');
    await page.getByLabel('Your name').fill('Sam');
    await page.getByRole('button', { name: 'Join the pool' }).click();
    await expect(page.getByText(/Your place is saved/)).toBeVisible();
    await expect(page.getByRole('heading', { name: /Hi Sam/ })).toBeVisible({ timeout: 45_000 });
    // one seat, not one per try
    expect(seen.join).toHaveLength(1);
  });
});
