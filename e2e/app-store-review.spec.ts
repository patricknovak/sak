import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, type Page, test } from './fixtures';

// What the App Store asks of the app and the site doesn't (docs/DEVELOPMENT.md §9.130): the AI is named before the first
// word reaches it, and left out of it by a no, a slur never leaves the box, and the NHL's own film and radio stay on the site.
const USER = { id: 'e2e-review-user', aud: 'authenticated', role: 'authenticated', email: 'host@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };
const json = (data: unknown, status = 200) => { const n = Array.isArray(data) ? data.length : 1; return { status, contentType: 'application/json', headers: { 'content-range': `0-${Math.max(n - 1, 0)}/${n}` }, body: JSON.stringify(data) }; };
const team = (id: number, name: string) => ({ id, name, abbrev: name.slice(0, 3).toUpperCase(), gm_name: name, login_email: id === 1 ? USER.email : null, user_id: id === 1 ? USER.id : `other-${id}`, color: '#fb7185', emoji: '⭐', role: 'gm', is_commish: id === 1, tv: null, joined_season: 2026 });
const slur = 'snttbg'.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));

const NHL_LOGO = (c: string) => `https://assets.nhle.com/logos/nhl/svg/${c}_light.svg`;
const club = (abbrev: string, score: number | null) => ({ id: 1, abbrev, name: abbrev, place: '', score, sog: null, logo: NHL_LOGO(abbrev), radio: 'https://radio.example/feed.m3u8', record: null });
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
      const b = route.request().postDataJSON() as { body: string; channel: string; meta: { no_ai?: boolean } | null };
      sent.push(b.body + (b.meta?.no_ai ? KEPT : ''));
      return route.fulfill(json({ id: 100 + sent.length, league_id: 5, channel: b.channel, team_id: 1, body: b.body, kind: 'user', meta: b.meta, reply_to: null, deleted: false, created_at: new Date().toISOString() }, 201));
    }
    if (table === 'messages' && route.request().method() === 'GET') return route.fulfill(json(lines));
    return route.fulfill(json([]));
  });
  await page.route('https://a.espncdn.com/**', (route) => { marks.push(route.request().url()); return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>' }); });
  // the NHL's crests, asked for straight or through the Worker's picture door (the share cards)
  // like the NHL's own drawings, this one says its shape and no size: whatever draws it has to
  await page.route('https://assets.nhle.com/**', (route) => { if (route.request().url().includes('/logos/')) crests.push(route.request().url()); return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 640"/>' }); });
  await page.route(/\/api\/img\?/, (route) => { crests.push(route.request().url()); return route.fulfill({ status: 404, body: '' }); });
  return sent;
}

const marks: string[] = [];
const crests: string[] = [];
const box = (page: Page) => page.locator('textarea').last();
const say = async (page: Page, text: string) => { await box(page).fill(text); await page.getByRole('button', { name: 'Send', exact: true }).click(); };
const sheet = (page: Page) => page.getByText('Can the AI read this?');
// said after the words of a message that went marked: its writer keeps it from the AI
const KEPT = ' (kept from the AI)';

test('inside the app the AI is named before the first message reaches it, and a yes is asked for once', async ({ page }) => {
  const sent = await open(page, true);
  await page.goto('./#/chat');
  await expect(box(page)).toBeVisible({ timeout: 30_000 });
  await say(page, 'Who is winning this?');
  await expect(sheet(page)).toBeVisible();
  await expect(page.getByText('Grok, run by xAI')).toBeVisible();
  if (process.env.SHOT) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOT}/ai-ask.png` }); }
  // both answers are in sight on the smallest phone too: nobody has to scroll to find the no
  for (const [width, height] of [[320, 568], [360, 640], [390, 844]]) {
    await page.setViewportSize({ width, height });
    for (const name of ['Send without it', 'Allow']) await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
  }
  // put aside, it is no answer: nothing goes, and the words are still in the box
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(box(page)).toHaveValue('Who is winning this?');
  expect(sent).toEqual([]);
  // a yes sends it, and is asked for once
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByRole('button', { name: 'Allow' }).click();
  await expect.poll(() => sent).toEqual(['Who is winning this?']);
  await say(page, 'And who is last?');
  await expect.poll(() => sent).toEqual(['Who is winning this?', 'And who is last?']);
  await expect(sheet(page)).toHaveCount(0);
});

// 28 December 2026 (§9.164): a no used to keep the message in the box and ask again at the next one, so whoever didn't want
// the AI couldn't use the chat at all
test('a no to the AI sends the message too, marked for it to be left alone, and is a no from then on', async ({ page }) => {
  const sent = await open(page, true);
  await page.goto('./#/chat');
  await expect(box(page)).toBeVisible({ timeout: 30_000 });
  await say(page, 'Who is winning this?');
  await page.getByRole('button', { name: 'Send without it' }).click();
  await expect.poll(() => sent).toEqual([`Who is winning this?${KEPT}`]);
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByText('Your messages go without the AI now')).toBeVisible();
  await expect(box(page)).toHaveValue('');
  await say(page, 'And who is last?');
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toBe(`And who is last?${KEPT}`);
  await expect(sheet(page)).toHaveCount(0);

  // on the voice's private line it says where its answers come from, with the way to change that. Not now changes nothing
  await page.getByRole('group', { name: 'Send to' }).getByRole('button', { name: 'Super Pools' }).click();
  await expect(page.getByText('You keep your messages from the AI, so Super Pools answers from the pool’s own numbers.')).toBeVisible();
  // what was just said to everyone was no question to the voice, wherever the next one is going
  const answering = page.getByText('Super Pools is typing…');
  await expect(answering).toHaveCount(0);
  if (process.env.SHOT) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOT}/ai-private-line.png` }); }
  await page.getByRole('button', { name: 'Let the AI answer' }).click();
  await expect(page.getByRole('button', { name: 'Send without it' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Not now' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByText('You keep your messages from the AI')).toBeVisible();
  await say(page, 'Where do I stand?');
  await expect(answering).toBeVisible();

  // the profile says the same, and changes it either way with nothing asked
  await page.goto('./#/profile');
  const mine = page.getByRole('switch', { name: /Let the AI read what I write/ });
  await expect(mine).toHaveAttribute('aria-checked', 'false');
  await mine.click();
  await expect(mine).toHaveAttribute('aria-checked', 'true');
  await page.goto('./#/chat');
  await say(page, 'Hello again');
  await expect.poll(() => sent.length).toBe(4);
  await page.goto('./#/profile');
  await mine.click();
  await page.goto('./#/chat');
  await say(page, 'One more');
  await expect.poll(() => sent.length).toBe(5);
  expect(sent.slice(2)).toEqual([`Where do I stand?${KEPT}`, 'Hello again', `One more${KEPT}`]);
  await expect(sheet(page)).toHaveCount(0);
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
  // nobody is asked there, and a no can be given all the same
  await page.goto('./#/profile');
  const mine = page.getByRole('switch', { name: /Let the AI read what I write/ });
  await expect(mine).toHaveAttribute('aria-checked', 'true');
  await mine.click();
  await page.goto('./#/chat');
  await say(page, 'Six now');
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toBe(`Six now${KEPT}`);
});

// An iPhone draws the rest of a word it guesses in grey after the letters, and left it in the box a message had just gone from
// (§9.165). Its browser is known by something it alone supports, which Chromium is made to say here
test('the box a message has gone from is typed in and cleared, so a grey guess doesn’t stay in it', async ({ page }) => {
  await page.addInitScript(() => {
    const real = CSS.supports.bind(CSS) as (a: string, b?: string) => boolean;
    CSS.supports = ((a: string, b?: string) => a === '-webkit-touch-callout' || (b === undefined ? real(a) : real(a, b))) as typeof CSS.supports;
  });
  const sent = await open(page, false);
  await page.goto('./#/chat');
  await expect(box(page)).toBeVisible({ timeout: 30_000 });
  // what the page puts in the box, from here on
  await box(page).evaluate((el) => {
    const was = Object.getOwnPropertyDescriptor(el, 'value')!, put: string[] = [];
    (window as unknown as { put: string[] }).put = put;
    Object.defineProperty(el, 'value', { configurable: true, get() { return was.get!.call(el); }, set(v) { put.push(v); was.set!.call(el, v); } });
  });
  const put = () => page.evaluate(() => (window as unknown as { put: string[] }).put);
  await box(page).click();
  await page.keyboard.type('Good mor');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.poll(put).toEqual(['', ' ', '']);
  await expect(box(page)).toBeFocused();
  // the next one is only what was typed, and emptying the box by hand is left alone
  await page.keyboard.type('Hi');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('Second');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.poll(() => sent).toEqual(['Good mor', 'Second']);
  await expect.poll(put).toEqual(['', ' ', '', '', ' ', '']);
});

for (const inApp of [true, false]) {
  test(`the NHL’s film and radio ${inApp ? 'stay out of the app' : 'play on the site'}`, async ({ page }) => {
    await open(page, inApp);
    await page.goto('./#/nhl?t=scores');
    await expect(page.getByText('EDM').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Recap' })).toHaveCount(inApp ? 0 : 1);
    await expect(page.getByRole('button', { name: 'VAN radio' })).toHaveCount(inApp ? 0 : 1);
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
  // the person's name is said once: a pool's seat goes by it, and the line under it is what they are there
  await expect(page.locator('main').getByText('Host', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/· since \d{4}/)).toHaveCount(0);
  await expect(page.getByText(/Alex · Host/)).toHaveCount(0);
  await expect(page.getByText('Auto-set my lineup every morning')).toHaveCount(0);
  await expect(page.getByText(/a bet is answered/)).toHaveCount(0);
  // 28 December 2026: nor a team's name, a favourite hockey club or the channels hockey is on
  await expect(page.getByText('You in this pool')).toBeVisible();
  for (const words of ['Team name', 'Motto / trash-talk tagline', 'Favourite NHL team', 'Where you watch']) await expect(page.getByText(words)).toHaveCount(0);
  await expect(page.getByText('Yahoo Fantasy')).toHaveCount(0);
  await page.goto('./#/yahoo');
  await page.getByRole('button', { name: 'Show', exact: true }).click({ timeout: 30_000 });
  await expect(page.getByText('Bringing a Yahoo league over isn’t open yet.')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Edge Functions|YAHOO_CLIENT/)).toHaveCount(0);
});

test('a pool with a game on the NHL still asks for a club and where you watch', async ({ page }) => {
  await open(page, true);
  await page.route('**/rest/v1/pool_games**', (route) => route.fulfill(json([{ kind: 'pickem', competition: 'nhl-2026-27' }])));
  await page.goto('./#/profile');
  await expect(page.getByText('Favourite NHL team')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Where you watch')).toBeVisible();
});

test('a pool member puts their own name right, and a name is held to the same rule as a post', async ({ page }) => {
  await open(page, true);
  const saved: string[] = [];
  await page.route('**/rest/v1/rpc/update_my_team', (route) => { saved.push((route.request().postDataJSON() as { p_name: string }).p_name); return route.fulfill(json(null)); });
  await page.goto('./#/profile');
  const name = page.getByLabel('Your name');
  await name.fill(`the ${slur}`, { timeout: 30_000 });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('nobody may post in Super Pools')).toBeVisible();
  expect(saved).toEqual([]);
  await name.fill('Alexandra');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Profile saved')).toBeVisible();
  expect(saved).toEqual(['Alexandra']);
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

// 30 December 2026, Patrick: the store app shows the clubs' actual logos, as the site always has (docs/DEVELOPMENT.md
// §9.177). The crest we drew for a club (src/data/crests) is what stands in when its logo doesn't come.
for (const inApp of [true, false]) {
  test(`the Sports centre has the clubs’ logos ${inApp ? 'in the app' : 'on the site'}`, async ({ page }) => {
    await open(page, inApp);
    marks.length = 0;
    await page.goto('./#/sports/nfl');
    await expect(page.getByText('Chiefs').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Bills').first()).toBeVisible();
    await expect(page.locator('img[src*="/teamlogos/nfl/"][src$="/kc.png"]').first()).toBeVisible();
    await expect(page.locator('img[data-crest="KC"]')).toHaveCount(0);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/sports-${inApp ? 'app' : 'site'}.png` });
    await page.getByRole('tab', { name: 'Standings' }).or(page.getByRole('button', { name: 'Standings' })).first().click();
    await expect(page.getByText('AFC West')).toBeVisible();
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/table-${inApp ? 'app' : 'site'}.png` });
    expect(marks.some((u) => u.endsWith('/kc.png'))).toBe(true);
  });
}
test('in the app a club whose logo doesn’t come has the crest we drew for it', async ({ page }) => {
  await open(page, true);
  await page.route('https://a.espncdn.com/**', (route) => route.fulfill({ status: 404, body: '' }));
  await page.goto('./#/sports/nfl');
  await expect(page.getByText('Chiefs').first()).toBeVisible({ timeout: 30_000 });
  const crest = page.locator('img[data-crest="KC"]').first();
  await expect(crest).toBeVisible();
  expect(await crest.getAttribute('src')).toMatch(/^data:image\/svg/);
  expect(await crest.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
});

// The NHL's crests. They came out of the store app on 26 December 2026 (§9.137) and are back since the 30th (§9.177).
// Every screen that draws one is opened here in the app and on the site: each asks for the club's own, and in the app
// the crest we drew (§9.144) stands in for one that doesn't come.
const ROW = (abbrev: string, name: string, div: string) => ({ abbrev, name, common: name, logo: NHL_LOGO(abbrev), conf: 'Western', confAbbrev: 'W', div, divAbbrev: div[0], gp: 39, w: 27, l: 8, otl: 4, pts: 58, pct: 0.74, row: 20, rw: 18, gf: 140, ga: 100, diff: 40, home: '10-2-1', away: '10-2-1', l10: '9-1-0', streak: 'W3', clinch: null });
const NIGHT = { ...SCORES, games: [...SCORES.games, { ...game(3, 'LIVE'), home: club('BOS', 1), away: club('SEA', 1) }] };
const LEAD = { skaters: { points: [{ id: 21, name: 'Casey Northwind', num: 9, pos: 'C', team: 'EDM', logo: NHL_LOGO('EDM'), headshot: null, value: 60 }] }, goalies: {} };
// a club's fan zone as nhl-hub builds it: the 32 clubs, a few games played and to come, three skaters and a goalie
const DIVS: [conf: string, div: string, clubs: string][] = [['W', 'P', 'EDM VAN CGY SEA VGK LAK ANA SJS'], ['W', 'C', 'COL DAL MIN WPG STL NSH UTA CHI'], ['E', 'A', 'TOR BOS TBL FLA OTT MTL DET BUF'], ['E', 'M', 'CAR NJD NYR WSH NYI PIT PHI CBJ']];
const day = (n: number) => new Date(Date.UTC(2026, 10, 1 + n)).toISOString().slice(0, 10);
const meet = (n: number, opp: string, us: number | null, them: number | null) => ({ id: 100 + n, date: day(n), start: `${day(n)}T02:00:00Z`, state: us == null ? 'FUT' : 'OFF', type: 2, home: n % 2 ? opp : 'EDM', away: n % 2 ? 'EDM' : opp, hs: n % 2 ? them : us, as: n % 2 ? us : them, outcome: us == null ? null : 'REG' });
const PAST = ['BOS', 'SEA', 'NSH', 'PIT', 'COL', 'TOR'].map((c, i) => meet(i * 2, c, 4, i % 3 + 2)), NEXT = ['UTA', 'LAK', 'VGK', 'PHI', 'CBJ', 'VAN'].map((c, i) => meet(60 + i * 2, c, null, null));
const FAN_TABLE = DIVS.flatMap(([conf, div, clubs]) => clubs.split(' ').map((abbrev, i) => ({ abbrev, name: abbrev, conf, div, divName: div, gp: 30, w: 20 - i, l: 8 + i, otl: 2, pts: 42 - 2 * i, ptsPct: 0.7 - i * 0.03, gd: 20 - i * 5, rw: 15 - i, l10: '6-3-1', streak: 'W1' })));
const SKATER = (id: number, name: string, g: number, a: number) => ({ id, name, pos: 'C', gp: 30, g, a, pts: g + a, pm: 5, pim: 4, ppg: 3, sog: 90, pct: 0.12, toi: 1200, fo: 0.5, headshot: null });
const FAN = { abbrev: 'EDM', name: 'Edmonton Oilers', season: 20262027, prevSeason: 20252026, standing: { ...FAN_TABLE[0], divRank: 1, confRank: 1, leagueRank: 1, wildRank: 0, div: 'Pacific', home: '10-4-1', road: '10-4-1' },
  league: FAN_TABLE.map((t, i) => ({ abbrev: t.abbrev, name: t.name, gp: 30, w: t.w, l: t.l, otl: 2, pts: t.pts, ptsPct: t.ptsPct, gf: 3.6 - i * 0.03, ga: 2.6 + i * 0.03, pp: 0.24, pk: 0.8, sf: 30, sa: 28, fo: 0.5, sat: 0.52, satAhead: 0.46, satBehind: 0.56, sv5: 0.91, sh5: 0.09, pdo: 1, gfPct: 0.52, give60: 10, take60: 5, hits60: 20, blocks60: 14 })), leaguePrev: [],
  skaters: [SKATER(21, 'Casey Northwind', 20, 30), SKATER(23, 'Jamie Quill', 15, 15), SKATER(24, 'Sam Rowe', 8, 12)], goalies: [{ id: 25, name: 'Lee Post', gp: 25, gs: 25, w: 17, l: 6, otl: 2, gaa: 2.5, svp: 0.91, so: 2, headshot: null }], skatersPrev: [], goaliesPrev: [],
  roster: [], prospects: [], recent: PAST, upcoming: NEXT, schedule: [...PAST, ...NEXT], playoffs: [], news: [], table: FAN_TABLE, at: '2026-12-22T12:00:00Z' };
// a box pool on the NHL's season, locked, both of mine on tonight
const PICK = (id: number, name: string, team: string, opp: string) => ({ id, name, pos: 'C', team, headshot: null, injury: null, pts: 12, g: 5, a: 7, gp: 10, left: 20, games: 30, taken: 1, to_come: 20, next: { start: new Date(Date.now() + 3 * 3_600_000).toISOString(), state: 'FUT', home: true, opp, for: null, against: null, line: null }, season: null });
const BOXES = { id: 7, kind: 'players', title: 'The box pool', status: 'open', winners: null, competition: 'nhl-2026', competition_name: 'NHL 2026-27', me: 1, rules: { from_round: 1 }, rounds: [], table: [{ team_id: 1, points: 24, possible: 60, right: 0, exact: 0, picked: 2, tiebreak: null }],
  players: { locks_at: '2026-12-01T00:00:00Z', locked: true, from: '2026-12-01', to: '2027-01-31', scoring: { g: 1, a: 1, w: 2, sho: 1 }, nights: 50, nights_left: 30, mine: [21, 26], picked: 2, teams: [{ team_id: 1, players: [21, 26] }],
    boxes: [{ label: 'Box 1', pos: 'F', players: [PICK(21, 'Casey Northwind', 'EDM', 'VAN'), PICK(27, 'Ira Lund', 'BOS', 'TOR')] }, { label: 'Box 2', pos: 'F', players: [PICK(26, 'Drew Hale', 'NSH', 'LAK')] }] } };
async function hockey(page: Page) {
  await page.route('**/rpc/pool_games_list', (route) => route.fulfill(json([{ ...BOXES, players: undefined }])));
  await page.route('**/rpc/pool_game_board', (route) => route.fulfill(json(BOXES)));
  await page.route(/\/rpc\/fan_\w*index/, (route) => route.fulfill(json({})));
  await page.route('**/functions/v1/nhl-hub**', (route) => {
    const q = new URL(route.request().url()).searchParams, t = q.get('task');
    return route.fulfill(json(t === 'scores' ? NIGHT : t === 'standings' ? { asOf: 'now', rows: [ROW('EDM', 'Edmonton Oilers', 'Pacific'), ROW('BOS', 'Boston Bruins', 'Atlantic')] }
      : t === 'schedule' ? { prev: null, next: null, days: [{ date: '2026-12-22', games: NIGHT.games }] } : t === 'leaders' ? LEAD : t === 'news' ? { items: [] }
        : t === 'game' ? NIGHT.games[0] : t === 'team' ? { abbrev: q.get('abbrev'), roster: { forwards: [], defense: [], goalies: [] }, skaters: [], goalies: [] }
          : t === 'fan' ? FAN : t === 'fan-league' ? { season: 20262027, skaters: [], defence: [], goalies: [], table: [] } : { error: 'nothing here' }));
  });
}
// a fantasy league of three players, one of them in tonight's games, for the screens a pool hasn't got
const PLAYER = (id: number, name: string, nhl_team: string) => ({ id, name, first: name.split(' ')[0], last_name: name.split(' ')[1], pos: 'C', elig: ['C'], nhl_team, num: id, headshot: null, last_fp: 3.5, proj: 300, proj_gp: 82, rank: id, status: 'active', last_stats: null, injury_note: null, injury_status: null });
async function fantasy(page: Page) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  const tonight = { id: 1, date: day, start_utc: new Date(Date.now() + 3 * 3_600_000).toISOString(), state: 'FUT', home: 'EDM', away: 'VAN', home_score: null, away_score: null, period: null, clock: null };
  const rows: Record<string, unknown> = {
    leagues: { brand: { name: 'Test League', short: 'Test', colors: { gold: '#f7c548' } }, short_name: 'Test', sport: 'nhl', kind: 'fantasy', slug: 'test-league' },
    league: { league_id: 5, id: 5, name: 'Test League', season: '2026', phase: 'season', format: 'season', features: {}, scoring: { skater: { g: 3, a: 2 }, goalie: { w: 4 } }, roster: { C: 2, LW: 2, RW: 2, D: 4, G: 2, UTIL: 1, BN: 5, IR: 2 } },
    league_players: [PLAYER(21, 'Casey Northwind', 'EDM'), PLAYER(22, 'Robin Halloway', 'VAN')],
    rosters: [21, 22].map((player_id) => ({ player_id, team_id: 1, slot: 'C', acquired: 'draft', acquired_at: '2026-10-01T00:00:00Z', keeper: false, prev_fp: null, pin: null, league_id: 5 })),
    games: [tonight],
  };
  for (const [table, body] of Object.entries(rows)) await page.route(new RegExp(`/rest/v1/${table}(\\?|$)`), (route) => route.fulfill(json(body)));
}
const NHL_SCREENS: [name: string, path: string, club: string, league?: 'fantasy'][] = [
  ['the day', './#/nhl', 'SEA'], ['the scores', './#/nhl?t=scores', 'EDM'], ['the standings', './#/nhl?t=standings', 'EDM'], ['the schedule', './#/nhl?t=schedule', 'EDM'], ['the clubs', './#/nhl?t=teams', 'EDM'],
  ['a box pool', './#/picks?g=7', 'NSH'], ['the fan zones', './#/fans', 'EDM'], ['a club’s fan zone', './#/fans/EDM', 'BOS'], ['a club’s chances', './#/fans/EDM/outlook', 'VAN'],
  ['my team', './#/team', 'VAN', 'fantasy'], ['a player’s page', './#/player/21', 'EDM', 'fantasy'], ['the scoreboard', './#/scoreboard', 'EDM', 'fantasy'], ['a fantasy league’s home', './#/', 'EDM', 'fantasy'],
];
for (const inApp of [true, false]) {
  for (const [name, path, code, league] of NHL_SCREENS) {
    test(`${name}: ${inApp ? 'the app' : 'the site'} has the NHL’s crests`, async ({ page }) => {
      await open(page, inApp);
      await hockey(page);
      if (league) await fantasy(page);
      crests.length = 0;
      await page.goto(path);
      await expect(page.locator('[data-club], img[src*="nhle.com/logos"]').first()).toBeAttached({ timeout: 30_000 });
      await page.waitForTimeout(800);
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${path.replace(/\W+/g, '-')}-${inApp ? 'app' : 'site'}.png`, fullPage: true });
      expect(crests.length).toBeGreaterThan(0);
      // a crest in a row or a tile keeps to it. A finished game's losing club had one as wide as its card, on the site
      // from 28 to 30 December 2026: its class named no size (§9.177). Only a faint one behind a card is large
      const large = await page.evaluate(() => [...document.images].filter((i) => /\/logos\//.test(i.currentSrc) && getComputedStyle(i).pointerEvents !== 'none' && +getComputedStyle(i).opacity >= 0.3)
        .map((i) => Math.round(Math.max(i.getBoundingClientRect().width, i.getBoundingClientRect().height))).filter((n) => n > 96));
      expect(large).toEqual([]);
      // and it fills its row or tile: the NHL draws a mark in the middle of a wide sheet, so its address names the part
      // the mark stands in and the picture fills a square box (src/lib/logoFit.ts). Told to keep the sheet's shape, an
      // iPhone draws it as small as before
      const close = await page.evaluate(() => [...document.images].filter((i) => /nhle\.com\/logos\/nhl\/svg\/[A-Z]{3}_/.test(i.src) && getComputedStyle(i).pointerEvents !== 'none' && +getComputedStyle(i).opacity >= 0.3)
        .map((i) => ({ src: i.getAttribute('src')!.split('/').pop()!, fit: getComputedStyle(i).objectFit, w: Math.round(i.getBoundingClientRect().width), h: Math.round(i.getBoundingClientRect().height) })).filter((i) => Math.max(i.w, i.h) <= 96));
      expect(close.length).toBeGreaterThan(0);
      expect(close.filter((i) => !/_(light|dark)\.svg#svgView\(viewBox\(\d+,-?\d+,\d+,\d+\)\)$/.test(i.src) || i.fit !== 'fill' || i.w !== i.h)).toEqual([]);
      // the club this screen is known to draw has its own crest, not ours
      if (inApp) {
        await expect(page.locator(`img[src*="/logos/nhl/svg/${code}_"]`).first()).toBeAttached();
        await expect(page.locator(`[data-club="${code}"]`)).toHaveCount(0);
      }
    });
  }
}
// with no way through to the NHL's pictures the app still has a mark for every club: ours
test('in the app an NHL club whose crest doesn’t come has the one we drew', async ({ page }) => {
  await open(page, true);
  await hockey(page);
  await page.route('https://assets.nhle.com/**', (route) => route.fulfill({ status: 404, body: '' }));
  await page.goto('./#/nhl?t=standings');
  const crest = page.locator('[data-club="EDM"] img, img[data-crest="EDM"]').first();
  await expect(crest).toBeAttached({ timeout: 30_000 });
  expect(await crest.getAttribute('src')).toMatch(/^data:image\/svg/);
});

// (28 December 2026, docs/DEVELOPMENT.md §9.144)
test('a link to a tab far along a row opens with that tab in view, clear of the fade at the row’s ends', async ({ page }) => {
  await open(page, true);
  await hockey(page);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('./#/nhl?t=standings');
  const on = page.locator('.scroll-x .tab-on, .scroll-x [aria-selected="true"], .scroll-x [data-on="1"]').first();
  await expect(on).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => { const b = (await on.boundingBox())!; return b.x >= 0 && b.x + b.width <= 360; }).toBe(true);
  // the row fades at a side there is more of it on (src/index.css), and the lit tab is clear of that
  const fade = (slideTo?: number) => on.evaluate((tab, x) => {
    const row = tab.closest('.scroll-x')!, css = getComputedStyle(row), lit = tab.getBoundingClientRect(), box = row.getBoundingClientRect();
    if (x != null) row.scrollLeft = x;
    const left = parseFloat(css.getPropertyValue('--more-l')), right = parseFloat(css.getPropertyValue('--more-r'));
    return { left, right, clear: lit.left >= box.left + left - 0.5 && lit.right <= box.right - right + 0.5 };
  }, slideTo);
  await expect.poll(() => fade()).toEqual({ left: 24, right: 24, clear: true });
  await expect.poll(() => fade(0)).toMatchObject({ left: 0, right: 24 });
  await expect.poll(() => fade(9999)).toMatchObject({ left: 24, right: 0 });
});

// the picture is drawn on the phone, and a canvas may only use the NHL's crest when it comes through our Worker's picture
// door. Here that door answers nothing, so the picture is still made, with the crest we drew
test('a picture shared from an NHL club’s fan zone in the app asks our Worker for the NHL’s crest, and is drawn without it too', async ({ page }) => {
  await open(page, true);
  await hockey(page);
  crests.length = 0;
  await page.goto('./#/fans/EDM');
  await page.getByRole('button', { name: 'Share', exact: true }).first().click({ timeout: 30_000 });
  await page.getByRole('tab', { name: 'The verdict' }).click();
  await expect(page.locator('img[src^="blob:"]').first()).toBeVisible({ timeout: 30_000 });
  if (process.env.SHOT) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOT}/share-app.png` }); }
  expect(crests.some((u) => /\/api\/img\?u=.*EDM_/.test(decodeURIComponent(u)))).toBe(true);
});

// A canvas stretches a drawing that says no size to the square it is given, and the NHL's say none: in every shared
// picture a club's logo stood half again as tall as it is. Here the door answers a round mark where the Oilers' stands
// on its sheet, in a colour no club has; read back out of the picture it is round, and it fills its white tile as
// another league's logo does (src/lib/logoFit.ts, docs/DEVELOPMENT.md §9.177)
test('a picture shared from an NHL club’s fan zone draws the club’s logo at its own shape, filling its tile', async ({ page }) => {
  await open(page, true);
  await hockey(page);
  await page.route(/\/api\/img\?/, (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' },
    body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 640"><circle cx="479.5" cy="319.5" r="282" fill="#f0f"/></svg>' }));
  await page.goto('./#/fans/EDM');
  await page.getByRole('button', { name: 'Share', exact: true }).first().click({ timeout: 30_000 });
  await page.getByRole('tab', { name: 'The verdict' }).click();
  const shown = page.locator('img[src^="blob:"]').first();
  await expect(shown).toBeVisible({ timeout: 30_000 });
  if (process.env.SHOT) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOT}/share-logo.png` }); }
  // the white tile at the picture's top left is 132 points each way from 72; the mark is what is magenta in it
  const ink = await shown.evaluate(async (img) => {
    const bmp = await createImageBitmap(await (await fetch((img as HTMLImageElement).src)).blob());
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext('2d')!; g.drawImage(bmp, 0, 0);
    const px = g.getImageData(72, 72, 132, 132).data;
    let l = 999, t = 999, r = -1, b = -1;
    for (let y = 0; y < 132; y++) for (let x = 0; x < 132; x++) { const o = (y * 132 + x) * 4; if (px[o] > 200 && px[o + 1] < 80 && px[o + 2] > 200) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); } }
    // the large faint mark behind the card, read where the round one stands: just over the footer's rule, and just under it
    const at = (x: number, y: number) => [...g.getImageData(x, y, 1, 1).data.slice(0, 3)];
    return { size: [bmp.width, bmp.height], wide: r - l + 1, tall: b - t + 1, left: l, top: t, over: at(830, 1190), under: at(830, 1215), clear: at(300, 1215) };
  });
  const seen = JSON.stringify(ink);
  expect(ink.size).toEqual([1080, 1350]);
  expect(Math.abs(ink.wide - ink.tall), seen).toBeLessThanOrEqual(2);
  // a mark of 564 in a part of 620, in a square of 104: about 95 points, where the stretched one was 61 by 92
  expect(ink.wide, seen).toBeGreaterThanOrEqual(92);
  expect(ink.wide, seen).toBeLessThanOrEqual(98);
  expect(Math.abs(ink.left - (132 - ink.wide) / 2), seen).toBeLessThanOrEqual(2);
  expect(Math.abs(ink.top - (132 - ink.tall) / 2), seen).toBeLessThanOrEqual(2);
  // the faint mark stops at the footer's rule: nothing of a club's mark, its ® least of all, stands beside the product's name
  const tint = ([r, g]: number[]) => r - g;
  expect(tint(ink.over), seen).toBeGreaterThan(tint(ink.clear) + 10);
  expect(Math.abs(tint(ink.under) - tint(ink.clear)), seen).toBeLessThanOrEqual(3);
});

// the screens are the ones there today; this reads the code for the next one
test('no page draws a club’s logo without asking whether it may', () => {
  const src = fileURLToPath(new URL('../src/', import.meta.url));
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
  expect(files.length).toBeGreaterThan(100);
  // a Yahoo league's and team's own pictures, which their members chose, are not a club's
  const drawn = files.filter((f) => !/(^|\/)Yahoo\w*\.tsx$/.test(f)).filter((f) => {
    const code = readFileSync(src + f, 'utf8');
    return (/<img[^>]*src=\{[^}]*(teamLogo\(|\.logo\b|LOGO\()/.test(code) || (/(nhle\.com|espncdn\.com)\/(logos|i\/teamlogos)/.test(code) && f !== 'lib/format.ts')) && !code.includes('clubLogosShown()');
  });
  expect(drawn).toEqual([]);
});

test('a pool’s chat says co-host, never co-commissioner', async ({ page }) => {
  await open(page, true, [{ id: 9, league_id: 5, channel: 'general', team_id: null, body: '🛡️ Sam is now a co-commissioner.', kind: 'system', meta: null, reply_to: null, deleted: false, created_at: new Date().toISOString() }]);
  await page.goto('./#/chat');
  await expect(page.getByText('Sam is now a co-host.')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/co-commissioner/)).toHaveCount(0);
});

// 28 December 2026 (docs/DEVELOPMENT.md §9.154): what a walk through the app as Apple's reviewer turned up.
for (const inApp of [true, false]) {
  test(`how to see every game ${inApp ? 'names no price in the app' : 'has its prices on the site'}`, async ({ page }) => {
    await open(page, inApp);
    await hockey(page);
    await page.goto('./#/nhl?t=scores');
    await page.getByText('How to see every game').click({ timeout: 30_000 });
    const guide = page.locator('details', { hasText: 'How to see every game' });
    for (const country of ['🇺🇸 US', '🇨🇦 Canada']) {
      await guide.getByRole('button', { name: country }).click();
      await expect(guide.getByRole('button', { name: 'Open' }).first()).toBeVisible();
      if (inApp) expect(await guide.innerText()).not.toMatch(/\$\s?\d/); else expect(await guide.innerText()).toMatch(/\$\d/);
    }
  });

  test(`draft night’s built-in call ${inApp ? 'stays out of the app, which never asks for the microphone' : 'is on the site'}`, async ({ page }) => {
    await open(page, inApp);
    await fantasy(page);
    await page.route(/\/rest\/v1\/league(\?|$)/, (route) => route.fulfill(json({ league_id: 5, id: 5, name: 'Test League', season: '2026', phase: 'draft', format: 'season', features: {}, info: {}, draft_at: new Date(Date.now() + 86_400_000).toISOString(), scoring: { skater: { g: 3, a: 2 }, goalie: { w: 4 } }, roster: { C: 2, LW: 2, RW: 2, D: 4, G: 2, UTIL: 1, BN: 5, IR: 2 } })));
    await page.goto('./#/draft');
    await expect(page.getByText('Your cheat sheet').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Draft night voice & video')).toHaveCount(inApp ? 0 : 1);
  });
}

// The App Store page says Super Pools gives no prizes, and the app shows no dollars (docs/DEVELOPMENT.md §9.187): the ready
// questions on the voice's private line leave the one about prize money out of the app, and out of a league that plays for none.
for (const [where, inApp, money] of [['in the app', true, true], ['on the site in a league with no money', false, false], ['on the site in a league with money', false, true]] as const) {
  test(`the voice is ${money && !inApp ? 'offered' : 'never offered'} the question about prize money ${where}`, async ({ page }) => {
    await open(page, inApp);
    await fantasy(page);
    if (money) await page.route(/\/rest\/v1\/league(\?|$)/, (route) => route.fulfill(json({ league_id: 5, id: 5, name: 'Test League', season: '2026', phase: 'season', format: 'season', features: { money: true }, entry_fee: 200, sak_fee: 25, prize_split: [60, 30, 10], scoring: { skater: { g: 3, a: 2 }, goalie: { w: 4 } }, roster: { C: 2, LW: 2, RW: 2, D: 4, G: 2, UTIL: 1, BN: 5, IR: 2 } })));
    await page.goto('./#/chat');
    // the second place to send to is the voice's own line
    await page.getByRole('group', { name: 'Send to' }).getByRole('button').nth(1).click({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'How do trades work?' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'What’s the prize money?' })).toHaveCount(money && !inApp ? 1 : 0);
  });
}

test('someone in no pool can delete their account and let go of who they blocked', async ({ page }) => {
  await open(page, true);
  await page.route('**/rest/v1/teams**', (route) => route.fulfill(json([])));
  await page.route('**/rest/v1/rpc/account_delete_preview', (route) => route.fulfill(json({ email: USER.email, admin: false, seats: [], posts: 0 })));
  await page.route('**/rest/v1/rpc/my_block_count', (route) => route.fulfill(json(2)));
  await page.route('**/rest/v1/rpc/chat_unblock_all', (route) => route.fulfill(json(2)));
  await page.goto('./#/');
  await page.getByRole('button', { name: 'Unblock everyone (2)' }).click({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: /Unblock everyone/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page.getByRole('button', { name: 'Delete my account for good' })).toBeDisabled();
  await page.getByPlaceholder('DELETE').fill('delete');
  await expect(page.getByRole('button', { name: 'Delete my account for good' })).toBeEnabled();
});

test('a fan’s post can be reported and its writer blocked', async ({ page }) => {
  await open(page, true);
  await hockey(page);
  const post = { id: 41, league: 'nhl', club: 'EDM', kind: 'idea', topic: 'lines', title: 'A rude idea', body: '', source: null, author: 'Sam R.', season: 20262027, ups: 1, downs: 0, status: 'open', note: null, at: new Date().toISOString(), mine: null, own: false, block: true };
  let blocked = false;
  await page.route('**/rest/v1/rpc/fan_board', (route) => route.fulfill(json(blocked ? [] : [post])));
  await page.route('**/rest/v1/rpc/fan_block', (route) => { expect(route.request().postDataJSON()).toEqual({ p_post: 41 }); blocked = true; return route.fulfill(json(true)); });
  page.on('dialog', (d) => void d.accept());
  await page.goto('./#/fans/EDM');
  await expect(page.getByText('A rude idea').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#post-41').getByRole('button', { name: 'Report' })).toBeVisible();
  await page.locator('#post-41').getByRole('button', { name: 'Block' }).click();
  await expect(page.getByText('A rude idea')).toHaveCount(0);
  expect(blocked).toBe(true);
});
