import { expect, test } from './fixtures';

// Face ID to open the app (src/lib/appLock.ts, src/components/AppLock.tsx, docs/DEVELOPMENT.md §9.88), with the
// phone stood in for: the switch on Profile asks the phone first, the app opens behind a cover, and the cover comes
// down only when the phone says yes. On the web there is no switch at all. Supabase is mocked.

const USER = { id: 'e2e-lock-user', aud: 'authenticated', role: 'authenticated', email: 'host@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };
function json(data: unknown) {
  const n = Array.isArray(data) ? data.length : 1;
  return { status: 200, contentType: 'application/json', headers: { 'content-range': `0-${Math.max(n - 1, 0)}/${n}` }, body: JSON.stringify(data) };
}

async function mock(page: import('@playwright/test').Page, phone: boolean) {
  const session = { access_token: 'a', refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: USER };
  await page.addInitScript(([s, withPhone]) => {
    localStorage.setItem('sak-remember', '1');
    localStorage.setItem('sak-auth', JSON.stringify(s));
    localStorage.setItem('sp_analytics_consent', 'denied');
    localStorage.setItem('sp_ads_consent', 'denied');
    if (withPhone) {
      // the phone says yes only once the test lets it
      (window as unknown as { __spAppLockTest: unknown }).__spAppLockTest = {
        available: async () => ({ ok: true, kind: 'face' }),
        verify: async () => {
          while (sessionStorage.getItem('e2e-face') === 'asks') await new Promise((ok) => setTimeout(ok, 50));
          return { ok: sessionStorage.getItem('e2e-face') !== 'no' };
        },
      };
    }
  }, [session, phone] as const);
  await page.routeWebSocket(/realtime/, (ws) => {
    ws.onMessage((m) => {
      try {
        const j = JSON.parse(String(m));
        if (Array.isArray(j)) ws.send(JSON.stringify([j[0], j[1], j[2], 'phx_reply', { status: 'ok', response: {} }]));
        else ws.send(JSON.stringify({ ...j, event: 'phx_reply', payload: { status: 'ok', response: {} } }));
      } catch { /* not ours */ }
    });
  });
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const u = route.request().url();
    if (u.includes('/auth/v1/user')) return route.fulfill(json(USER));
    if (u.includes('/auth/v1/') || u.includes('/functions/v1/')) return route.fulfill(json({}));
    if (u.includes('/rest/v1/rpc/')) return route.fulfill(json(null));
    if (u.includes('/rest/v1/teams')) {
      return route.fulfill(json([{ id: 1, name: 'Patrick', abbrev: 'PAT', gm_name: 'Patrick', login_email: USER.email, user_id: USER.id, color: '#fb7185', emoji: '🎬', is_commish: true, auto_lineup: false, autodraft: false, keepers_submitted: false, auto_mode: 'off', auto_basis: 'proj', role: 'gm', perms: {}, tv: {}, league_id: 5 }]));
    }
    if (u.includes('/rest/v1/leagues')) return route.fulfill(json({ brand: { name: 'Oscars Night', short: 'Oscars', colors: { gold: '#fb7185' } }, short_name: 'Oscars', sport: 'nhl', kind: 'predict', slug: 'oscars' }));
    if (u.includes('/rest/v1/league')) return route.fulfill(json({ league_id: 5, id: 5, name: 'Oscars Night', season: '2026', phase: 'season', format: 'season', features: {} }));
    if (u.includes('/rest/v1/draft_state')) return route.fulfill(json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null }));
    return route.fulfill(json([]));
  });
}

test('on the web there is no lock switch', async ({ page }) => {
  await mock(page, false);
  await page.goto('./#/profile');
  await expect(page.getByText('You in this pool')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('switch', { name: /to open the app/ })).toHaveCount(0);
});

test('switched on, the app opens behind a cover until the phone says yes', async ({ page }) => {
  await mock(page, true);
  await page.goto('./#/profile');
  const sw = page.getByRole('switch', { name: 'Ask for Face ID to open the app' });
  await expect(sw).toHaveAttribute('aria-checked', 'false', { timeout: 30_000 });
  // the phone refuses: nothing changes
  await page.evaluate(() => sessionStorage.setItem('e2e-face', 'no'));
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await page.evaluate(() => sessionStorage.removeItem('e2e-face'));
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');

  // the next opening, with a face the phone doesn't know: the cover stays up over everything
  await page.evaluate(() => sessionStorage.setItem('e2e-face', 'no'));
  await page.reload();
  const cover = page.getByRole('dialog', { name: 'Super Pools is locked' });
  await expect(cover).toBeVisible({ timeout: 30_000 });
  await cover.getByRole('button', { name: 'Unlock' }).click();
  await expect(cover).toBeVisible();
  // and the owner's: it comes down
  await page.evaluate(() => sessionStorage.removeItem('e2e-face'));
  await cover.getByRole('button', { name: 'Unlock' }).click();
  await expect(cover).toHaveCount(0);
  await expect(page.getByText('You in this pool')).toBeVisible();
});

// the cover while the phone asks is the opening mark, where the page and the phone's launch picture have it (§9.167): the
// asking is the phone's own, and until 29 December 2026 the cover talked over it, under a smaller mark in SaK's red glow
test('while the phone asks, the cover is the opening mark and nothing else', async ({ page }) => {
  await mock(page, true);
  await page.addInitScript(() => {
    localStorage.setItem('sp-app-lock', '1');
    sessionStorage.setItem('e2e-face', 'asks');
    const w = window as unknown as { __mark?: string };
    const look = () => { const m = document.querySelector('#launch svg'); if (m) w.__mark = JSON.stringify(m.getBoundingClientRect()); if (m || !w.__mark) requestAnimationFrame(look); };
    look();
  });
  await page.goto('./#/profile');
  const cover = page.getByRole('dialog', { name: 'Super Pools is locked' });
  await expect(cover).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#launch')).toHaveCount(0);
  await expect(cover).toHaveText('');
  expect(await cover.locator('svg').evaluate((m) => JSON.stringify(m.getBoundingClientRect()))).toBe(await page.evaluate(() => (window as unknown as { __mark?: string }).__mark));
  // a phone that never answers doesn't leave its owner with a picture: there is a button before long
  await expect(cover.getByRole('button', { name: 'Unlock' })).toBeVisible({ timeout: 12_000 });
  await expect(cover.getByRole('heading', { name: 'Super Pools is locked' })).toBeVisible();
  // and the answer counts whenever it comes
  await page.evaluate(() => sessionStorage.removeItem('e2e-face'));
  await expect(cover).toHaveCount(0);
  await expect(page.getByText('You in this pool')).toBeVisible();
});

// The same switch through Capacitor's own bridge, stood in for exactly as a phone presents it: the plugin is known by
// its header (its two methods) and answered by nativePromise. Capacitor's stand-in object for a plugin answers any
// property with a function, `then` included, so a promise handed one bare waits on it for ever; until
// src/lib/nativePlugin.ts the switch never appeared on a real phone, and the Lock Screen card and the widget's numbers
// waited the same way (docs/DEVELOPMENT.md §9.92). This fails if a plugin object travels through a promise again.
test('through the phone’s real bridge the switch appears and asks the phone', async ({ page }) => {
  await mock(page, false);
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    const calls: string[] = [];
    w.__bridgeCalls = calls;
    w.CapacitorCustomPlatform = { name: 'ios' };
    w.Capacitor = {
      isNativePlatform: () => true, getPlatform: () => 'ios',
      PluginHeaders: [
        { name: 'AppLock', methods: [{ name: 'available', rtype: 'promise' }, { name: 'verify', rtype: 'promise' }] },
        { name: 'LiveNight', methods: ['available', 'start', 'update', 'end', 'glance', 'pools'].map((name) => ({ name, rtype: 'promise' })) },
      ],
      nativePromise: (plugin: string, method: string, options?: unknown) => {
        calls.push(`${plugin}.${method}`);
        if (plugin === 'LiveNight' && method === 'glance') w.__glance = options;
        if (plugin === 'LiveNight' && method === 'pools') w.__pools = options;
        return Promise.resolve(plugin === 'AppLock' && method === 'available' ? { ok: true, kind: 'face' } : { ok: true });
      },
      nativeCallback: () => undefined,
    };
  });
  // the seat's own address for the widget (migration 403): asked for once, handed over with the numbers
  await page.route('**/rest/v1/rpc/glance_link', (route) => route.fulfill(json('ab'.repeat(32))));
  // the member's leagues and pools, for "Open a pool" in Siri and Spotlight (§9.107)
  await page.route('**/rest/v1/rpc/my_pools', (route) => route.fulfill(json([
    { league_id: 5, slug: 'oscars-night', name: 'Oscars Night', short: 'Oscars', kind: 'predict', status: 'active', sport: 'none', role: 'commish', team_id: 1, team: 'Alex', here: true, brand: {} },
    { league_id: 9, slug: 'beer-league', name: 'Beer League', short: null, kind: 'fantasy', status: 'active', sport: 'nhl', role: 'gm', team_id: 4, team: 'Pucks', here: false, brand: {} }])));
  await page.goto('./#/profile');
  const lock = page.getByRole('switch', { name: 'Ask for Face ID to open the app' });
  await expect(lock).toBeVisible({ timeout: 30_000 });
  await lock.click();
  await expect(lock).toHaveAttribute('aria-checked', 'true');
  const calls = await page.evaluate(() => (window as unknown as { __bridgeCalls: string[] }).__bridgeCalls);
  expect(calls).toContain('AppLock.available');
  expect(calls).toContain('AppLock.verify');
  // the widget's numbers reach the phone too: the same handoff, from the home page
  await page.goto('./#/');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __bridgeCalls: string[] }).__bridgeCalls.includes('LiveNight.glance')), { timeout: 20_000 }).toBe(true);
  // and with them the address the widget reads by itself between visits
  const glance = () => page.evaluate(() => (window as unknown as { __glance: { league?: string; feed?: string } }).__glance);
  await expect.poll(async () => (await glance()).league, { timeout: 20_000 }).toBe('Oscars Night');
  expect((await glance()).feed).toBe('ab'.repeat(32));
  // and the phone is handed the member's pools by name and web name, and nothing else about them
  await expect.poll(() => page.evaluate(() => (window as unknown as { __pools?: unknown }).__pools), { timeout: 20_000 })
    .toEqual({ pools: [{ slug: 'oscars-night', name: 'Oscars Night', kind: 'predict' }, { slug: 'beer-league', name: 'Beer League', kind: 'fantasy' }] });
});

// Android's widget reads the same address (docs/DEVELOPMENT.md §9.104): its own plugin is handed the numbers and the
// seat's address with them, through the bridge as a phone presents it.
test('on Android the widget is handed its numbers and the address it reads between visits', async ({ page }) => {
  await mock(page, false);
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.CapacitorCustomPlatform = { name: 'android' };
    w.Capacitor = {
      isNativePlatform: () => true, getPlatform: () => 'android',
      PluginHeaders: [{ name: 'Glance', methods: [{ name: 'glance', rtype: 'promise' }] }],
      nativePromise: (plugin: string, method: string, options?: unknown) => {
        if (plugin === 'Glance' && method === 'glance') w.__glance = options;
        return Promise.resolve({ ok: true });
      },
      nativeCallback: () => undefined,
    };
  });
  let asked = 0;
  await page.route('**/rest/v1/rpc/glance_link', (route) => { asked += 1; return route.fulfill(json('cd'.repeat(32))); });
  await page.goto('./#/');
  const glance = () => page.evaluate(() => (window as unknown as { __glance?: { league?: string; feed?: string } }).__glance ?? {});
  await expect.poll(async () => (await glance()).league, { timeout: 30_000 }).toBe('Oscars Night');
  expect((await glance()).feed).toBe('cd'.repeat(32));
  expect(asked).toBe(1);
});

