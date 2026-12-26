import { expect, type Page, test } from './fixtures';

// What the App Store asks of the app and the site doesn't (docs/DEVELOPMENT.md §9.130): the AI is named and allowed
// before the first word reaches it, a slur never leaves the box, and the NHL's own film and radio stay on the site.
const USER = { id: 'e2e-review-user', aud: 'authenticated', role: 'authenticated', email: 'host@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };
const json = (data: unknown, status = 200) => { const n = Array.isArray(data) ? data.length : 1; return { status, contentType: 'application/json', headers: { 'content-range': `0-${Math.max(n - 1, 0)}/${n}` }, body: JSON.stringify(data) }; };
const team = (id: number, name: string) => ({ id, name, abbrev: name.slice(0, 3).toUpperCase(), gm_name: name, login_email: id === 1 ? USER.email : null, user_id: id === 1 ? USER.id : `other-${id}`, color: '#fb7185', emoji: '⭐', role: 'gm', is_commish: id === 1, tv: null, joined_season: 2026 });
const slur = 'snttbg'.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));

const club = (abbrev: string, score: number | null) => ({ id: 1, abbrev, name: abbrev, place: '', score, sog: null, logo: null, radio: 'https://radio.example/feed.m3u8', record: null });
const game = (id: number, state: string) => ({ id, type: 2, state, scheduleState: 'OK', start: new Date().toISOString(), venue: 'The Rink', period: null, clock: null, home: club('EDM', 3), away: club('VAN', 2), outcome: 'REG', tv: [], goals: [], recap: '111', condensed: '222', link: 'https://www.nhl.com/gamecenter/1' });
const SCORES = { date: '2026-12-22', prev: null, next: null, games: [game(1, 'OFF'), game(2, 'FUT')] };

// a football Sunday and its table, as nhl-hub trims ESPN's feeds
const LOGO = (c: string) => `https://a.espncdn.com/i/teamlogos/nfl/500/${c}.png`;
const side = (abbrev: string, short: string, color: string, score: string, winner: boolean) => ({ abbrev, name: short, short, logo: LOGO(abbrev.toLowerCase()), color, score, winner, record: '10-5', rank: null, lines: [], star: null });
const FOOTBALL = { league: 'NFL', day: '2026-12-27', calendar: [], games: [{ id: '1', at: new Date().toISOString(), state: 'post', detail: 'Final', clock: null, period: 4, postponed: false, home: side('KC', 'Chiefs', '#e31837', '27', true), away: side('BUF', 'Bills', '#00338d', '20', false), venue: null, city: null, tv: [], note: null, odds: null, situation: null, link: null }] };
const TABLE = { season: '2026', cols: ['W', 'L'], groups: [{ name: 'AFC West', rows: [{ abbrev: 'KC', name: 'Kansas City Chiefs', short: 'Chiefs', logo: LOGO('kc'), seed: 1, cells: ['10', '5'], note: null }] }] };

async function open(page: Page, inApp: boolean, lines: unknown[] = []) {
  if (inApp) await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.CapacitorCustomPlatform = { name: 'ios', plugins: {} };
    w.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' };
  });
  await page.setViewportSize({ width: 390, height: 844 });
  const session = { access_token: 'a', refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: USER };
  await page.addInitScript((s) => {
    localStorage.setItem('sak-remember', '1');
    localStorage.setItem('sak-auth', JSON.stringify(s));
    localStorage.setItem('sp_analytics_consent', 'denied');
    localStorage.setItem('sp_ads_consent', 'denied');
  }, session);
  await page.routeWebSocket(/realtime/, () => {});
  await page.route('https://app.superpoolsai.com/api/**', (route) => route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not found"}' }));
  const sent: string[] = [];
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const u = route.request().url();
    const table = (u.split('/rest/v1/')[1] ?? '').split('?')[0];
    if (u.includes('/auth/v1/user')) return route.fulfill(json(USER));
    if (u.includes('/functions/v1/nhl-hub') && u.includes('task=scores')) return route.fulfill(json(SCORES));
    if (u.includes('/functions/v1/nhl-hub') && u.includes('task=sport-scores')) return route.fulfill(json(FOOTBALL));
    if (u.includes('/functions/v1/nhl-hub') && u.includes('task=sport-standings')) return route.fulfill(json(TABLE));
    if (u.includes('/functions/v1/nhl-hub') && u.includes('task=game')) return route.fulfill(json(SCORES.games[0]));
    if (u.includes('/auth/v1/') || u.includes('/functions/v1/')) return route.fulfill(json({}));
    if (table.startsWith('rpc/')) return route.fulfill(json(/rows|list|leaders|competitions|rounds|feed/.test(table) ? [] : null));
    if (table === 'teams') return route.fulfill(json([team(1, 'Alex'), team(2, 'Sam')]));
    if (table === 'leagues') return route.fulfill(json({ brand: { name: 'Test Pool', short: 'Test', colors: { gold: '#f7c548' }, bot: { name: 'Super Pools', emoji: '✨' } }, short_name: 'Test', sport: 'nhl', kind: 'predict', slug: 'test-pool' }));
    if (table === 'league') return route.fulfill(json({ league_id: 5, id: 5, name: 'Test Pool', season: '2026', phase: 'season', format: 'season', features: {} }));
    if (table === 'draft_state') return route.fulfill(json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null }));
    if (table === 'messages' && route.request().method() === 'POST') {
      const b = route.request().postDataJSON() as { body: string };
      sent.push(b.body);
      return route.fulfill(json({ id: 100 + sent.length, league_id: 5, channel: 'general', team_id: 1, body: b.body, kind: 'user', meta: null, reply_to: null, deleted: false, created_at: new Date().toISOString() }, 201));
    }
    if (table === 'messages' && route.request().method() === 'GET') return route.fulfill(json(lines));
    return route.fulfill(json([]));
  });
  await page.route('https://a.espncdn.com/**', (route) => { marks.push(route.request().url()); return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>' }); });
  return sent;
}

const marks: string[] = [];
const box = (page: Page) => page.locator('textarea').last();
const say = async (page: Page, text: string) => { await box(page).fill(text); await page.getByRole('button', { name: 'Send', exact: true }).click(); };
const sheet = (page: Page) => page.getByText('Can the AI read this?');

test('inside the app the AI is named and allowed before the first message reaches it', async ({ page }) => {
  const sent = await open(page, true);
  await page.goto('./#/chat');
  await expect(box(page)).toBeVisible({ timeout: 30_000 });
  await say(page, 'Who is winning this?');
  await expect(sheet(page)).toBeVisible();
  await expect(page.getByText('Grok, run by xAI')).toBeVisible();
  if (process.env.SHOT) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOT}/ai-ask.png` }); }
  // a no sends nothing and leaves the words in the box
  await page.getByRole('button', { name: 'Not now' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(box(page)).toHaveValue('Who is winning this?');
  expect(sent).toEqual([]);
  // a yes sends it, and is asked for once
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByRole('button', { name: 'Allow' }).click();
  await expect.poll(() => sent).toEqual(['Who is winning this?']);
  await say(page, 'And who is last?');
  await expect.poll(() => sent.length).toBe(2);
  await expect(sheet(page)).toHaveCount(0);
  // taken back on the profile, the next message asks again
  await page.goto('./#/profile');
  await page.getByRole('button', { name: /Let the AI read what I write/ }).click();
  await page.goto('./#/chat');
  await say(page, 'Hello again');
  await expect(sheet(page)).toBeVisible();
  expect(sent.length).toBe(2);
});

for (const inApp of [true, false]) {
  test(`a slur never leaves the box${inApp ? ', inside the app' : ''}`, async ({ page }) => {
    const sent = await open(page, inApp);
    await page.goto('./#/chat');
    await expect(box(page)).toBeVisible({ timeout: 30_000 });
    await say(page, `you ${slur}`);
    await expect(page.getByText('nobody may post in Super Pools')).toBeVisible();
    await expect(box(page)).toHaveValue(`you ${slur}`);
    expect(sent).toEqual([]);
  });
}

test('on the site a message goes as it always has', async ({ page }) => {
  const sent = await open(page, false);
  await page.goto('./#/chat');
  await expect(box(page)).toBeVisible({ timeout: 30_000 });
  await say(page, 'Holy shit, five goals');
  await expect.poll(() => sent).toEqual(['Holy shit, five goals']);
  await expect(sheet(page)).toHaveCount(0);
});

for (const inApp of [true, false]) {
  test(`the NHL’s film and radio ${inApp ? 'stay out of the app' : 'play on the site'}`, async ({ page }) => {
    await open(page, inApp);
    await page.goto('./#/nhl?t=scores');
    await expect(page.getByText('EDM').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Recap' })).toHaveCount(inApp ? 0 : 1);
    await expect(page.getByRole('button', { name: 'VAN', exact: true })).toHaveCount(inApp ? 0 : 1);
    // the game itself: the way to NHL.com is there either way
    await page.getByRole('button', { name: /Final/ }).first().click();
    await expect(page.getByRole('link', { name: /NHL\.com/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Condensed game' })).toHaveCount(inApp ? 0 : 1);
  });
}

// 23 December 2026 (§9.134): the phone names the link that opened the app again after every reload, and following it
// again sent an invite round and round (in, reload, the invite, in…). Each link is followed once.
for (const [what, link] of [['an invite to a pool they are in', 'https://app.superpoolsai.com/j/e2ecode1?src=share&next=nfl-post-2026'], ['a pool’s own link', 'https://app.superpoolsai.com/p/test-pool/chat']]) {
  test(`inside the app, ${what} opens the pool once and stays there`, async ({ page }) => {
    await page.addInitScript((url) => {
      sessionStorage.setItem('e2e-loads', String(Number(sessionStorage.getItem('e2e-loads') ?? 0) + 1));
      // the phone's side of the App plugin, which keeps the last link for as long as the app runs
      let cap: Record<string, unknown> | undefined;
      Object.defineProperty(window, 'Capacitor', { configurable: true, get: () => cap, set: (v) => {
        cap = Object.assign(v, { PluginHeaders: [{ name: 'App', methods: [{ name: 'getLaunchUrl', rtype: 'promise' }] }], nativePromise: async () => ({ url }) });
      } });
    }, link);
    await open(page, true);
    let asked = 0;
    await page.route('**/rest/v1/rpc/invite_seat', (route) => { asked++; return route.fulfill(json(5)); });
    await page.route('**/rest/v1/rpc/league_by_host', (route) => route.fulfill(json({ id: 5, slug: 'test-pool', name: 'Test Pool', short_name: 'Test', brand: null, status: 'active', kind: 'predict' })));
    await page.goto('./#/');
    const loads = () => page.evaluate(() => Number(sessionStorage.getItem('e2e-loads'))).catch(() => 0);
    await expect.poll(loads).toBeGreaterThan(1);
    await page.waitForTimeout(3000);
    expect(await loads()).toBe(2);
    expect(new URL(page.url()).hash).toBe(link.includes('/j/') ? '#/' : '#/chat');
    expect(asked).toBe(link.includes('/j/') ? 1 : 0);
  });
}

// 25 December 2026: the walk an App Review person takes. A pool's profile says nothing about hockey lineups or a
// server's settings, a person can be reached from it, and a report says who was told.
test('a pool’s profile is about the pool, and says how to reach us', async ({ page }) => {
  await open(page, true);
  await page.route('**/functions/v1/yahoo**', (route) => route.fulfill(json({ configured: false, connected: false, redirect: 'https://example.com' })));
  await page.goto('./#/profile');
  await expect(page.getByRole('link', { name: 'Get help' })).toHaveAttribute('href', 'mailto:hello@superpoolsai.com', { timeout: 30_000 });
  await expect(page.getByRole('button', { name: /Delete my account|Sign out/ }).first()).toBeVisible();
  await expect(page.getByText(/Alex · Host/)).toBeVisible();
  await expect(page.getByText('Auto-set my lineup every morning')).toHaveCount(0);
  await expect(page.getByText(/a bet is answered/)).toHaveCount(0);
  await expect(page.getByText('Yahoo Fantasy')).toHaveCount(0);
  await page.goto('./#/yahoo');
  await page.getByRole('button', { name: 'Show', exact: true }).click({ timeout: 30_000 });
  await expect(page.getByText('Bringing a Yahoo league over isn’t open yet.')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Edge Functions|YAHOO_CLIENT/)).toHaveCount(0);
});

test('a reported message says who was told', async ({ page }) => {
  await open(page, true);
  let host = false;
  await page.route('**/rest/v1/teams**', (route) => route.fulfill(json([{ ...team(1, 'Alex'), is_commish: !host }, { ...team(2, 'Sam'), is_commish: host }])));
  await page.route('**/rest/v1/messages**', (route) => route.fulfill(json([{ id: 9, league_id: 5, channel: 'general', team_id: 2, body: 'A rude thing', kind: 'user', meta: null, reply_to: null, deleted: false, created_at: new Date().toISOString() }])));
  await page.route('**/rest/v1/rpc/chat_report', (route) => route.fulfill(json('reported')));
  const report = async () => { await page.getByText('A rude thing').first().click({ timeout: 30_000 }); await page.getByRole('button', { name: 'Report this message' }).click(); };
  await page.goto('./#/chat');
  await report();
  await expect(page.getByText('Thanks. The host has been told.')).toBeVisible();
  // the host's own message goes to Super Pools, not to the host
  host = true;
  await page.reload();
  await report();
  await expect(page.getByText('Thanks. It’s been reported to Super Pools.')).toBeVisible();
});

test('signing in from the first step of a new pool says what happens next', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', (route) => route.fulfill(json([])));
  await page.goto('./#/new');
  await page.getByRole('button', { name: /Already have an account/ }).click({ timeout: 30_000 });
  await expect(page.getByText('you sign in at the last step')).toBeVisible();
  await page.getByRole('button', { name: 'I’m new here' }).click();
  await expect(page.getByRole('button', { name: /Already have an account/ })).toBeVisible();
});

for (const inApp of [true, false]) {
  test(`the Sports centre ${inApp ? 'names the clubs without their logos in the app' : 'has the clubs’ logos on the site'}`, async ({ page }) => {
    await open(page, inApp);
    marks.length = 0;
    await page.goto('./#/sports/nfl');
    await expect(page.getByText('Chiefs').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Bills').first()).toBeVisible();
    await expect(page.getByText('KC', { exact: true })).toHaveCount(inApp ? 1 : 0);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/sports-${inApp ? 'app' : 'site'}.png` });
    await page.getByRole('tab', { name: 'Standings' }).or(page.getByRole('button', { name: 'Standings' })).first().click();
    await expect(page.getByText('AFC West')).toBeVisible();
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/table-${inApp ? 'app' : 'site'}.png` });
    if (inApp) expect(marks).toEqual([]); else expect(marks.length).toBeGreaterThan(0);
  });
}

test('a pool’s chat says co-host, never co-commissioner', async ({ page }) => {
  await open(page, true, [{ id: 9, league_id: 5, channel: 'general', team_id: null, body: '🛡️ Sam is now a co-commissioner.', kind: 'system', meta: null, reply_to: null, deleted: false, created_at: new Date().toISOString() }]);
  await page.goto('./#/chat');
  await expect(page.getByText('Sam is now a co-host.')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/co-commissioner/)).toHaveCount(0);
});
