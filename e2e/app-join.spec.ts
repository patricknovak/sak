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

  test('a name nobody may post isn’t a name to join with', async ({ page }) => {
    const seen = { join: [] as Record<string, unknown>[], buy: [] as Record<string, unknown>[] };
    await mock(page, seen);
    await page.goto('./#/join/e2ecode1');
    // the word is kept turned thirteen letters along, as the filter's own list is
    const slur = 'snttbg'.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));
    await page.getByLabel('Your name').fill(`Big ${slur}`);
    await page.getByRole('button', { name: 'Join the pool' }).click();
    await expect(page.getByText('nobody may post in Super Pools')).toBeVisible();
    expect(seen.join).toEqual([]);
  });

  test('an invite says when the bracket the pool is waiting on opens, and only one that is really coming', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-22T19:00:00Z'));
    await mock(page, { join: [], buy: [] });
    await page.goto('./#/join/e2ecode1?src=share&next=nfl-post-2026');
    await expect(page.getByText('The playoff bracket opens the night the field is set, Sunday January 10.')).toBeVisible();
    await page.goto('./#/join/e2ecode1?src=share&next=something-else');
    await expect(page.getByRole('heading', { name: 'Friday Watch Party' })).toBeVisible();
    await expect(page.getByText(/field is set/)).toHaveCount(0);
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

  // the Worker's cookie, stood in for (worker/seat.ts has its own test), in a browser that says it is Safari
  async function seatCookie(page: Page, o: { safari?: boolean; holds?: string } = {}) {
    const c = { value: o.holds ?? null as string | null, calls: [] as string[], down: false };
    if (o.safari !== false) await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'vendor', { get: () => 'Apple Computer, Inc.' }));
    await page.route('**/api/seat', (route) => {
      const m = route.request().method();
      c.calls.push(m);
      if (c.down) return route.abort();
      if (m === 'PUT') c.value = (route.request().postDataJSON() as { t: string }).t;
      if (m === 'DELETE') c.value = null;
      return route.fulfill(json(m === 'POST' ? { t: c.value } : { ok: true }));
    });
    return c;
  }
  const joinAsSam = async (page: Page) => {
    await page.goto('./#/join/e2ecode1');
    await page.getByLabel('Your name').fill('Sam');
    await page.getByRole('button', { name: 'Join the pool' }).click();
    await expect(page.getByRole('heading', { name: /Hi Sam/ })).toBeVisible({ timeout: 20_000 });
  };
  const signOutSam = async (page: Page) => {
    await page.goto('./#/profile');
    await page.getByRole('button', { name: 'Sign out' }).last().click();
    await expect.poll(() => stored(page)).toBe(null);
  };
  const stored = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('sak-auth') ?? 'null') as { user: { email: string } } | null)?.user.email ?? null);
  const open = async (page: Page, to = './#/') => { await page.goto('about:blank'); await page.goto(to); };
  const wipe = (page: Page) => page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  const DANA = { ...user, id: 'e2e-dana', email: 'dana@example.com', user_metadata: {} };
  // a token the client will read, as it does when a sign-in is put back
  const part = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const danaToken = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: 'e2e-dana', exp: Math.floor(Date.now() / 1000) + 3600 })}.${part('e2e')}`;
  const danaSession = { access_token: danaToken, refresh_token: 'dana-r', expires_in: 3600, token_type: 'bearer', user: DANA };
  const danaStored = JSON.stringify({ ...danaSession, expires_at: Math.floor(Date.now() / 1000) + 3600 });

  test('a seat outlives a phone that cleared the site’s storage, and signing out forgets it', async ({ page }) => {
    await mock(page, { join: [], buy: [] });
    const cookie = await seatCookie(page);
    page.on('dialog', (d) => void d.accept());
    await joinAsSam(page);
    await expect.poll(() => cookie.value).toBe('r');

    // what Safari does after a week without a visit
    await wipe(page);
    await open(page);
    await expect(page.getByRole('heading', { name: /Hi Sam/ })).toBeVisible({ timeout: 20_000 });

    await signOutSam(page);
    await expect.poll(() => cookie.value).toBe(null);
  });

  // 23 December 2026: the cookie is a spare of one sign-in, so nothing that can live beside this browser may use it
  for (const [what, safari] of [['a copy on the Home Screen or in the Dock', true], ['a browser that keeps its storage', false]] as const) {
    test(`${what} never touches the seat’s cookie`, async ({ page }) => {
      await mock(page, { join: [], buy: [] });
      const cookie = await seatCookie(page, { safari, holds: 'somebody-else' });
      if (safari) await page.addInitScript(() => {
        const real = window.matchMedia.bind(window);
        window.matchMedia = (q: string) => (q === '(display-mode: standalone)' ? { ...real('all'), matches: true } as MediaQueryList : real(q));
      });
      page.on('dialog', (d) => void d.accept());
      await open(page);
      await joinAsSam(page);
      await signOutSam(page);
      await wipe(page);
      await open(page);
      await page.waitForTimeout(1500);
      expect(await stored(page)).toBe(null);
      expect(cookie.calls).toEqual([]);
      expect(cookie.value).toBe('somebody-else');
    });
  }

  test('a browser that keeps its storage gives up the cookie an earlier version set', async ({ page }) => {
    await mock(page, { join: [], buy: [] });
    const cookie = await seatCookie(page, { safari: false, holds: 'r' });
    await page.addInitScript(() => { if (!sessionStorage.getItem('once')) { sessionStorage.setItem('once', '1'); localStorage.setItem('sp-seat-kept', '1'); } });
    await open(page);
    await expect.poll(() => cookie.value).toBe(null);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('sp-seat-kept'))).toBe(null);
    await open(page);
    await page.waitForTimeout(500);
    expect(cookie.calls).toEqual(['DELETE']);
  });

  test('signing out with no connection stands the next time the page opens', async ({ page }) => {
    await mock(page, { join: [], buy: [] });
    const cookie = await seatCookie(page);
    page.on('dialog', (d) => void d.accept());
    await joinAsSam(page);
    await expect.poll(() => cookie.value).toBe('r');
    cookie.down = true;
    await page.route('**/auth/v1/logout**', (route) => route.abort());
    await signOutSam(page);
    await expect.poll(() => cookie.calls.at(-1)).toBe('DELETE');
    expect(cookie.value).toBe('r');

    // opened again, still no connection, and then with one
    await open(page);
    await page.waitForTimeout(500);
    cookie.down = false;
    cookie.calls.length = 0;
    await open(page);
    await expect.poll(() => cookie.value).toBe(null);
    expect(cookie.calls).toEqual(['DELETE']);
    expect(await stored(page)).toBe(null);
  });

  test('a shared phone: a seat signed out with no connection is gone once someone else signs in', async ({ page }) => {
    await mock(page, { join: [], buy: [] });
    const cookie = await seatCookie(page);
    page.on('dialog', (d) => void d.accept());
    await joinAsSam(page);
    await expect.poll(() => cookie.value).toBe('r');
    cookie.down = true;
    await signOutSam(page);
    await expect.poll(() => cookie.calls.at(-1)).toBe('DELETE');
    cookie.down = false;
    cookie.calls.length = 0;
    await page.evaluate((s) => localStorage.setItem('sak-auth', s), danaStored);
    await open(page);
    await expect.poll(() => cookie.value).toBe(null);
    expect(cookie.calls).toEqual(['DELETE']);
    expect(await stored(page)).toBe('dana@example.com');
    // Dana leaves, and the phone is nobody's: Sam's seat doesn't come back, even with the storage cleared after
    await page.evaluate(() => localStorage.removeItem('sak-auth'));
    await open(page);
    await wipe(page);
    await open(page);
    await page.waitForTimeout(1000);
    expect(await stored(page)).toBe(null);
  });

  for (const slow of ['the cookie', 'the seat it brings back'] as const) {
    test(`signing in with an email while ${slow} is on its way wins, and stays signed out after`, async ({ page }) => {
      await mock(page, { join: [], buy: [] });
      const cookie = await seatCookie(page, { holds: 'sam-r' });
      let go = () => {};
      const held = new Promise<void>((r) => { go = r; });
      let asked = false;
      await page.route('**/auth/v1/token**', async (route) => {
        if (route.request().url().includes('grant_type=password')) return route.fulfill(json(danaSession));
        asked = true;
        if (slow !== 'the cookie') await held;
        return route.fallback();
      });
      await page.route('**/auth/v1/user', (route) => route.fulfill(json((route.request().headers()['authorization'] ?? '').includes(danaToken) ? DANA : user)));
      if (slow === 'the cookie') await page.route('**/api/seat', async (route) => {
        if (route.request().method() === 'POST') { asked = true; await held; }
        return route.fallback();
      });
      await open(page, './#/login');
      await expect.poll(() => asked).toBe(true);
      await page.getByLabel(/email/i).fill('dana@example.com');
      await page.getByLabel(/password/i).first().fill('pw-e2e-dana');
      await page.locator('form', { has: page.getByLabel(/password/i) }).getByRole('button', { name: /^sign in$|drop the puck/i }).click();
      await expect.poll(() => stored(page)).toBe('dana@example.com');
      go();
      await expect.poll(() => cookie.value).toBe(null);
      await page.waitForTimeout(500);
      expect(await stored(page)).toBe('dana@example.com');

      await page.evaluate(() => localStorage.removeItem('sak-auth'));
      await open(page);
      await page.waitForTimeout(1000);
      expect(await stored(page)).toBe(null);
      expect(cookie.value).toBe(null);
    });
  }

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
    await expect(page.getByText(/Can’t reach Super Pools/)).toBeVisible();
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

  // 23 December 2026: Auth's client throws a sign-in away on a 429, and a name-only seat has no other way back in
  const busy = json({ code: 429, error_code: 'over_request_rate_limit', msg: 'Request rate limit reached' }, 429);
  for (const from of ['this browser', 'the cookie'] as const) {
    test(`a crowded Wi-Fi when the pool is opened again never costs a name-only seat kept in ${from}`, async ({ page }) => {
      await mock(page, { join: [], buy: [] });
      const cookie = await seatCookie(page);
      await joinAsSam(page);
      await expect.poll(() => cookie.value).toBe('r');
      cookie.calls.length = 0;
      let asks = 0;
      await page.route('**/auth/v1/token**', (route) => (++asks <= 3 ? route.fulfill(busy) : route.fallback()));
      if (from === 'the cookie') await wipe(page);
      else await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('sak-auth')!); localStorage.setItem('sak-auth', JSON.stringify({ ...s, expires_at: 1000 })); });
      await open(page);
      await expect(page.getByRole('heading', { name: /Hi Sam/ })).toBeVisible({ timeout: 20_000 });
      expect(asks).toBeGreaterThan(3);
      expect(cookie.calls).not.toContain('DELETE');
      expect(cookie.value).toBe('r');
    });
  }

  test('a name-only seat in one pool joins another under its own name, not its made-up address', async ({ page }) => {
    const seen = { join: [] as Record<string, unknown>[], buy: [] as Record<string, unknown>[] };
    await mock(page, seen);
    await joinAsSam(page);
    seen.join.length = 0;
    await page.evaluate(() => sessionStorage.clear());
    // another pool's link; as in the database, the preview doesn't say which league it is
    await page.route('**/rest/v1/rpc/invite_preview', (route) => route.fulfill(json({ ...preview, league_id: undefined, league: 'Sunday Snacks', short: 'SUN' })));
    await page.goto('./#/join/e2ecode2');
    await page.reload();
    await expect(page.getByLabel('Your name')).toHaveValue('Sam');
    let accepts = 0;
    await page.route('**/rest/v1/rpc/accept_invite', (route) => { accepts++; return route.fulfill(json(77)); });
    await page.getByRole('button', { name: /^Join/ }).click();
    await expect(page.getByRole('heading', { name: /Hi Sam/ })).toBeVisible({ timeout: 20_000 });
    expect(seen.join).toHaveLength(1);
    expect(seen.join[0]).toMatchObject({ code: 'e2ecode2', name: 'Sam' });
    expect(accepts).toBe(0);
    expect(await page.evaluate(() => localStorage.getItem('sak-last-email'))).toBe(null);
  });

  test('a member who signs in on the invite lands in that pool, after waiting out a busy Wi-Fi', async ({ page }) => {
    const seen = { join: [] as Record<string, unknown>[], buy: [] as Record<string, unknown>[] };
    await mock(page, seen);
    await page.route('**/rest/v1/rpc/invite_seat', (route) => route.fulfill(json(77)));
    let asks = 0;
    await page.route('**/auth/v1/token**', (route) => (++asks <= 1 ? route.fulfill(busy) : route.fallback()));
    await page.goto('./#/join/e2ecode1');
    await page.getByRole('button', { name: /Already have an account/ }).click();
    await page.getByLabel('Email').fill('sam@example.com');
    await page.getByLabel('Password').fill('pw-e2e-sam');
    await page.getByRole('button', { name: 'Sign in and join' }).click();
    await expect(page.getByText(/A lot of people are signing in/)).toBeVisible();
    await expect(page.getByRole('heading', { name: /Hi Sam/ })).toBeVisible({ timeout: 30_000 });
    expect(seen.join).toHaveLength(0);
  });
});
