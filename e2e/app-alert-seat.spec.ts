import { expect, test } from './fixtures';
import type { Page } from './fixtures';

// Whose alerts a phone in the store app has (src/lib/alertSeat.ts, src/lib/native.ts, docs/DEVELOPMENT.md §9.188), with
// the phone stood in for through Capacitor's own bridge as app-lock.spec.ts does: the alerts plugin is known by its
// header, says alerts are allowed, and hands over a token when it is asked to register. Until 31 December 2026 the app
// signed its device up once, four seconds after it started, whoever was signed in: a phone with nobody signed in asked
// the database for something it could only refuse (Apple's reviewer's did), somebody who signed in afterwards had no
// alerts until the next start from cold, a signed-out phone went on ringing for the last member, and "Turn off" was
// undone by the next start. Supabase is mocked.
//
// And a browser's (src/lib/push.ts, §9.189), with the browser's own push stood in for: its subscription is one member's,
// signing out ends it, and somebody else found signed in on it is offered their own. Signing out is this device only.

const USER = { id: 'e2e-alert-user', aud: 'authenticated', role: 'authenticated', email: 'host@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };
const SESSION = { access_token: 'a', refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: USER };
const KEPT = 'ab'.repeat(32), FRESH = 'cd'.repeat(32);
function json(data: unknown) {
  const n = Array.isArray(data) ? data.length : 1;
  return { status: 200, contentType: 'application/json', headers: { 'content-range': `0-${Math.max(n - 1, 0)}/${n}` }, body: JSON.stringify(data) };
}

// what the page asked of the database and of the phone, in the order it asked
type Heard = { said: string[]; signedUp: Record<string, unknown>[]; letGo: Record<string, unknown>[]; reach: (string | null)[] };

async function phone(page: Page, how: { signedIn: boolean; kept: string | null }): Promise<Heard> {
  const heard: Heard = { said: [], signedUp: [], letGo: [], reach: [] };
  await page.setViewportSize({ width: 402, height: 874 });
  await page.addInitScript(([s, kept, fresh]) => {
    // only what a phone would hold at the app's start: a page that loads again (a sign-out, a sign-in) keeps what it has
    if (!sessionStorage.getItem('e2e-started')) {
      sessionStorage.setItem('e2e-started', '1');
      localStorage.setItem('sak-remember', '1');
      if (s) localStorage.setItem('sak-auth', JSON.stringify(s));
      if (kept) localStorage.setItem('sp-native-push-token', kept);
      localStorage.setItem('sp_analytics_consent', 'denied');
      localStorage.setItem('sp_ads_consent', 'denied');
    }
    const w = window as unknown as Record<string, unknown>;
    const calls: string[] = [];
    const listeners: Record<string, (data: unknown) => void> = {};
    let n = 0;
    w.__bridgeCalls = calls;
    w.CapacitorCustomPlatform = { name: 'ios' };
    w.Capacitor = {
      isNativePlatform: () => true, getPlatform: () => 'ios',
      PluginHeaders: [{ name: 'PushNotifications', methods: [
        ...['checkPermissions', 'requestPermissions', 'register', 'removeAllDeliveredNotifications'].map((name) => ({ name, rtype: 'promise' })),
        { name: 'addListener', rtype: 'callback' }, { name: 'removeListener', rtype: 'promise' }] }],
      nativePromise: (plugin: string, method: string) => {
        calls.push(`${plugin}.${method}`);
        // Apple answers a registration with the device's token, to whoever is listening for it
        if (method === 'register') setTimeout(() => listeners.registration?.({ value: fresh }), 30);
        return Promise.resolve(/Permissions$/.test(method) ? { receive: 'granted' } : {});
      },
      nativeCallback: (plugin: string, method: string, options: { eventName?: string }, callback: (data: unknown) => void) => {
        calls.push(`${plugin}.${method}:${options?.eventName ?? ''}`);
        if (method === 'addListener' && options?.eventName) listeners[options.eventName] = callback;
        return `e2e-${++n}`;
      },
    };
  }, [how.signedIn ? SESSION : null, how.kept, FRESH] as const);
  await database(page, heard);
  return heard;
}

// A browser with alerts allowed, and the subscription its push service gave it: `has` is its address as the page
// opens, `madeFor` whose the browser says it is. What the page asks of the push service is kept in `e2e-push-calls`.
const FIRST = 'https://push.example/first';
async function browser(page: Page, how: { has: boolean; madeFor: string | null }): Promise<Heard> {
  const heard: Heard = { said: [], signedUp: [], letGo: [], reach: [] };
  await page.setViewportSize({ width: 402, height: 874 });
  await page.addInitScript(([s, first, madeFor]) => {
    if (!sessionStorage.getItem('e2e-started')) {
      sessionStorage.setItem('e2e-started', '1');
      localStorage.setItem('sak-remember', '1');
      localStorage.setItem('sak-auth', JSON.stringify(s));
      localStorage.setItem('e2e-sub', first);
      if (madeFor) localStorage.setItem('sp-push-for', madeFor);
      localStorage.setItem('sp_analytics_consent', 'denied');
      localStorage.setItem('sp_ads_consent', 'denied');
    }
    const say = (what: string) => localStorage.setItem('e2e-push-calls', JSON.stringify([...JSON.parse(localStorage.getItem('e2e-push-calls') ?? '[]'), what]));
    const sub = (endpoint: string) => ({
      endpoint, toJSON: () => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } }),
      unsubscribe: async () => { say(`ended ${endpoint}`); if (localStorage.getItem('e2e-sub') === endpoint) localStorage.setItem('e2e-sub', ''); return true; },
    });
    const service = {
      getSubscription: async () => { const e = localStorage.getItem('e2e-sub'); return e ? sub(e) : null; },
      subscribe: async () => {
        const e = localStorage.getItem('e2e-sub') || `https://push.example/${Date.now()}`;
        if (!localStorage.getItem('e2e-sub')) say('made one');
        localStorage.setItem('e2e-sub', e);
        return sub(e);
      },
    };
    Object.defineProperty(ServiceWorkerRegistration.prototype, 'pushManager', { get: () => service, configurable: true });
    Object.defineProperty(Notification, 'permission', { get: () => 'granted', configurable: true });
    Notification.requestPermission = async () => 'granted';
  }, [SESSION, how.has ? FIRST : '', how.madeFor] as const);
  await database(page, heard);
  return heard;
}
const pushService = (page: Page) => page.evaluate(() => ({
  calls: JSON.parse(localStorage.getItem('e2e-push-calls') ?? '[]') as string[], has: localStorage.getItem('e2e-sub') || null, madeFor: localStorage.getItem('sp-push-for'),
}));

async function database(page: Page, heard: Heard) {
  await page.routeWebSocket(/realtime/, (ws) => {
    ws.onMessage((m) => {
      try {
        const j = JSON.parse(String(m));
        if (Array.isArray(j)) ws.send(JSON.stringify([j[0], j[1], j[2], 'phx_reply', { status: 'ok', response: {} }]));
        else ws.send(JSON.stringify({ ...j, event: 'phx_reply', payload: { status: 'ok', response: {} } }));
      } catch { /* not ours */ }
    });
  });
  await page.route('https://app.superpoolsai.com/api/**', (route) => route.fulfill({ ...json({ error: 'not found' }), status: 404 }));
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const u = route.request().url();
    if (u.includes('/rest/v1/rpc/push_device_register')) { heard.said.push('sign up'); heard.signedUp.push(route.request().postDataJSON()); return route.fulfill(json(1)); }
    if (u.includes('/rest/v1/rpc/push_device_forget')) { heard.said.push('let go'); heard.letGo.push(route.request().postDataJSON()); return route.fulfill(json(1)); }
    if (u.includes('/rest/v1/rpc/push_subscribe')) { heard.said.push('sign up'); heard.signedUp.push(route.request().postDataJSON()); return route.fulfill(json(null)); }
    if (u.includes('/rest/v1/rpc/push_unsubscribe')) { heard.said.push('let go'); heard.letGo.push(route.request().postDataJSON()); return route.fulfill(json(null)); }
    if (u.includes('/functions/v1/push')) return route.fulfill(json({ devices: 1, sent: 1, gone: 0 }));
    if (u.includes('/auth/v1/logout')) { heard.said.push('sign out'); heard.reach.push(new URL(u).searchParams.get('scope')); return route.fulfill({ status: 204, body: '' }); }
    if (u.includes('/auth/v1/token')) { heard.said.push('sign in'); return route.fulfill(json({ ...SESSION, expires_at: Math.floor(Date.now() / 1000) + 3600 })); }
    if (u.includes('/auth/v1/user')) return route.fulfill(json(USER));
    if (u.includes('/auth/v1/') || u.includes('/functions/v1/')) return route.fulfill(json({}));
    if (u.includes('/rest/v1/rpc/')) return route.fulfill(json(null));
    if (u.includes('/rest/v1/teams')) {
      return route.fulfill(json([{ id: 1, name: 'Patrick', abbrev: 'PAT', gm_name: 'Patrick', login_email: USER.email, user_id: USER.id, color: '#fb7185', emoji: '🎬', is_commish: true, auto_lineup: false, autodraft: false, keepers_submitted: false, auto_mode: 'off', auto_basis: 'proj', auto_goalie_gp: true, role: 'gm' }]));
    }
    if (u.includes('/rest/v1/leagues')) return route.fulfill(json({ brand: { name: 'Oscars Night', short: 'Oscars', colors: { gold: '#fb7185' } }, short_name: 'Oscars', sport: 'nhl', kind: 'predict', slug: 'oscars' }));
    if (u.includes('/rest/v1/league')) return route.fulfill(json({ league_id: 5, id: 5, name: 'Oscars Night', season: '2026', phase: 'season', format: 'season', features: {} }));
    if (u.includes('/rest/v1/draft_state')) return route.fulfill(json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null }));
    return route.fulfill(json([]));
  });
}
const asked = (page: Page) => page.evaluate(() => (window as unknown as { __bridgeCalls: string[] }).__bridgeCalls);
const kept = (page: Page) => page.evaluate(() => localStorage.getItem('sp-native-push-token'));

test('the device is signed up for whoever is signed in, let go when they sign out, and signed up again for the next', async ({ page }) => {
  const heard = await phone(page, { signedIn: true, kept: KEPT });
  await page.goto('./#/profile');
  await expect(page.getByText('You in this pool')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Alerts are on for this device')).toBeVisible();
  // once the first screen is up, with the token the phone has now and what the app is
  await expect.poll(() => heard.signedUp.length, { timeout: 15_000 }).toBe(1);
  expect(heard.signedUp[0]).toMatchObject({ p_platform: 'ios', p_token: FRESH });
  expect(await kept(page)).toBe(FRESH);

  // signing out: the device is let go first, while there is still a sign-in to ask with
  await page.getByRole('button', { name: 'Sign out', exact: true }).last().click();
  await expect.poll(() => heard.said.includes('sign out'), { timeout: 15_000 }).toBe(true);
  expect(heard.said).toEqual(['sign up', 'let go', 'sign out']);
  expect(heard.letGo).toEqual([{ p_token: FRESH }]);
  // this device only: the member's other phones and browsers stay signed in
  expect(heard.reach).toEqual(['local']);

  // and whoever signs in next has the device from then on, with no start from cold in between
  await page.getByLabel(/email/i).fill('host@example.com');
  await page.getByLabel(/password/i).fill('e2e-made-up-words');
  await page.locator('form', { has: page.getByLabel(/password/i) }).getByRole('button', { name: /^sign in$/i }).click();
  await expect.poll(() => heard.signedUp.length, { timeout: 15_000 }).toBe(2);
  expect(heard.said.slice(3)).toEqual(['sign in', 'sign up']);
});

test('with nobody signed in the database is asked nothing', async ({ page }) => {
  const heard = await phone(page, { signedIn: false, kept: KEPT });
  await page.goto('./#/');
  await expect(page.getByLabel(/password/i)).toBeVisible({ timeout: 30_000 });
  // well past where the app used to ask on a timer of its own
  await page.waitForTimeout(6_000);
  expect(heard.said).toEqual([]);
  expect((await asked(page)).filter((c) => c === 'PushNotifications.register')).toEqual([]);
});

test('alerts a member turned off stay off through the next start', async ({ page }) => {
  const heard = await phone(page, { signedIn: true, kept: KEPT });
  await page.goto('./#/profile');
  await expect(page.getByText('Alerts are on for this device')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => heard.signedUp.length, { timeout: 15_000 }).toBe(1);
  await page.getByRole('button', { name: 'Turn off' }).click();
  await expect(page.getByRole('button', { name: /Turn on alerts/ })).toBeVisible();
  expect(heard.letGo).toEqual([{ p_token: FRESH }]);
  expect(await kept(page)).toBeNull();

  // the phone's own Settings still allow alerts, and the app is started again
  await page.reload();
  await expect(page.getByRole('button', { name: /Turn on alerts/ })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(6_000);
  expect(heard.signedUp.length).toBe(1);
  expect((await asked(page)).filter((c) => c === 'PushNotifications.register')).toEqual([]);
});

const signIn = async (page: Page) => {
  await page.getByLabel(/email/i).fill('host@example.com');
  await page.getByLabel(/password/i).fill('e2e-made-up-words');
  await page.locator('form', { has: page.getByLabel(/password/i) }).getByRole('button', { name: /^sign in$/i }).click();
};

test('a browser stops getting a member’s alerts when they sign out, and signing out is this device only', async ({ page }) => {
  // a browser from before it kept whose its alerts were: they are taken as the member's who has it
  const heard = await browser(page, { has: true, madeFor: null });
  await page.goto('./#/profile');
  await expect(page.getByText('You in this pool')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Alerts are on for this device')).toBeVisible();
  await expect.poll(() => heard.signedUp.length, { timeout: 15_000 }).toBe(1);
  expect(heard.signedUp[0]).toMatchObject({ p_endpoint: FIRST });
  await expect.poll(async () => (await pushService(page)).madeFor).toBe(USER.id);

  // signing out: the open league's seat is taken off while there is a sign-in to ask with, the address is ended, and
  // only then is the member signed out, here and nowhere else
  await page.getByRole('button', { name: 'Sign out', exact: true }).last().click();
  await expect.poll(() => heard.said.includes('sign out'), { timeout: 15_000 }).toBe(true);
  expect(heard.said).toEqual(['sign up', 'let go', 'sign out']);
  expect(heard.letGo).toEqual([{ p_endpoint: FIRST }]);
  expect(heard.reach).toEqual(['local']);
  expect(await pushService(page)).toEqual({ calls: [`ended ${FIRST}`], has: null, madeFor: null });

  // back in, the browser has no alerts until they are turned on again, and then it has an address of its own
  await signIn(page);
  await expect(page.getByRole('button', { name: /Turn on alerts/ })).toBeVisible({ timeout: 30_000 });
  expect(heard.signedUp.length).toBe(1);
  await page.getByRole('button', { name: /Turn on alerts/ }).click();
  await expect(page.getByText('Alerts are on for this device')).toBeVisible();
  const now = await pushService(page);
  expect(now.calls).toEqual([`ended ${FIRST}`, 'made one']);
  expect(now.has).not.toBe(FIRST);
  expect(now.madeFor).toBe(USER.id);
  expect(heard.signedUp[1]).toMatchObject({ p_endpoint: now.has });
});

for (const [whose, madeFor] of [['another member’s', 'e2e-somebody-else'], ['left by a sign-out cut short', '-']] as const) {
  test(`alerts ${whose} end on a browser as the next member opens it`, async ({ page }) => {
    const heard = await browser(page, { has: true, madeFor });
    await page.goto('./#/profile');
    await expect(page.getByText('You in this pool')).toBeVisible({ timeout: 30_000 });
    // never signed up beside them: the address is ended, and this member is offered alerts of their own
    await expect(page.getByRole('button', { name: /Turn on alerts/ })).toBeVisible();
    await expect.poll(async () => (await pushService(page)).calls, { timeout: 15_000 }).toEqual([`ended ${FIRST}`]);
    expect(await pushService(page)).toMatchObject({ has: null, madeFor: null });
    await page.waitForTimeout(1_500);
    expect(heard.signedUp).toEqual([]);
  });
}

test('a browser with no alerts is asked nothing at a sign-out', async ({ page }) => {
  const heard = await browser(page, { has: false, madeFor: null });
  await page.goto('./#/profile');
  await expect(page.getByRole('button', { name: /Turn on alerts/ })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Sign out', exact: true }).last().click();
  await expect.poll(() => heard.said.includes('sign out'), { timeout: 15_000 }).toBe(true);
  expect(heard.said).toEqual(['sign out']);
  expect((await pushService(page)).calls).toEqual([]);
});
