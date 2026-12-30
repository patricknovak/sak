import { expect, type Page, test } from './fixtures';
import { unsaid } from './heard';

// Every page a pool member can reach draws without an error the screen has to catch, with Supabase mocked: a thin
// questions pool (three members, two questions, no games). The fantasy league's twin is app-fantasy-league.spec.ts.
// It proves each page stands up on little, not that its numbers are right.

const USER = { id: 'e2e-poolpages-user', aud: 'authenticated', role: 'authenticated', email: 'host@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };

function json(data: unknown, status = 200) {
  const n = Array.isArray(data) ? data.length : 1;
  return { status, contentType: 'application/json', headers: { 'content-range': `0-${Math.max(n - 1, 0)}/${n}` }, body: JSON.stringify(data) };
}
const team = (id: number, name: string, mine = false) => ({ id, name, abbrev: name.slice(0, 3).toUpperCase(), gm_name: name, login_email: mine ? USER.email : null, user_id: mine ? USER.id : `other-${id}`, color: ['#fb7185', '#4cc3ff', '#f7c548'][id - 1], emoji: '🎬', is_commish: mine, auto_lineup: false, autodraft: false, keepers_submitted: false, auto_mode: 'off', auto_basis: 'proj', role: 'gm', perms: {}, tv: {}, league_id: 5 });
const TEAMS = [team(1, 'Alex', true), team(2, 'Sam'), team(3, 'Jo')];
const SOON = (h: number) => new Date(Date.now() + h * 36e5).toISOString();
const market = (id: number, title: string) => ({ id, league_id: 5, title, category: 'The big one', rule: 'Settled by the host.', outcomes: [{ key: 'a', label: 'Yes' }, { key: 'b', label: 'No' }], q: { a: 0, b: 0 }, b: 50, max_stake: 100, status: 'open', closes_at: SOON(72), winner_key: null, note: null, sort: id, created_at: new Date().toISOString() });
const MARKETS = [market(1, 'Does the favourite win?'), market(2, 'Does it run long?')];
const PLAYERS: unknown[] = [];

const LISTS = ['pool_competitions', 'pool_event_list', 'pool_games_list', 'pool_leaders', 'pool_invite_candidates', 'pool_pack_list', 'pool_game_chances', 'soccer_rounds', 'performance_days', 'lineup_efficiency', 'performance_players', 'category_standings', 'my_blocks', 'my_invites', 'my_leagues', 'my_lounges', 'my_pools', 'league_readiness', 'book_suggestions'];

// `inApp` stands the page inside the store app's shell (src/lib/platform.ts reads window.Capacitor), with none of the
// phone's own pieces behind it: every native call then fails, which the site must take in its stride
async function open(page: Page, inApp: '' | 'ios' | 'android' = '') {
  if (inApp) await page.addInitScript((os) => {
    const w = window as unknown as Record<string, unknown>;
    w.CapacitorCustomPlatform = { name: os, plugins: {} };
    w.Capacitor = { isNativePlatform: () => true, getPlatform: () => os };
  }, inApp);
  const session = { access_token: 'a', refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: USER };
  await page.addInitScript((s) => {
    localStorage.setItem('sak-remember', '1');
    localStorage.setItem('sak-auth', JSON.stringify(s));
    localStorage.setItem('sp_analytics_consent', 'denied');
    localStorage.setItem('sp_ads_consent', 'denied');
  }, session);
  await page.routeWebSocket(/realtime/, (ws) => {
    ws.onMessage((m) => {
      try {
        const j = JSON.parse(String(m));
        if (Array.isArray(j)) ws.send(JSON.stringify([j[0], j[1], j[2], 'phx_reply', { status: 'ok', response: {} }]));
        else ws.send(JSON.stringify({ ...j, event: 'phx_reply', payload: { status: 'ok', response: {} } }));
      } catch { /* not ours */ }
    });
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // an error the screen caught ("Something hit the post") is logged, not thrown: count those too
  page.on('console', (m) => { if (m.type() === 'error' && /TypeError|ReferenceError/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  // Inside the store app the sports data is asked of the product's own address (src/lib/nhlhub.ts), which nothing
  // here stood in for: on a machine with a network the journey read the live site, and a real scorer named Johnson
  // failed the guard on SaK's own names (22 December 2026). Answer as a Worker with nothing to give, so the page
  // asks the function below, as it does on the web.
  await page.route('https://app.superpoolsai.com/api/**', (route) => route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not found"}' }));
  let down = false;
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const u = route.request().url();
    if (down) return route.abort('internetdisconnected');
    const table = (u.split('/rest/v1/')[1] ?? '').split('?')[0];
    if (u.includes('/auth/v1/user')) return route.fulfill(json(USER));
    if (u.includes('/auth/v1/') || u.includes('/functions/v1/')) return route.fulfill(json({}));
    // a function that answers a list answers an empty one, the rest nothing, as a league with no history would
    if (table.startsWith('rpc/')) return route.fulfill(json(LISTS.includes(table.slice(4)) ? [] : null));
    if (table === 'teams') return route.fulfill(json(TEAMS));
    if (table === 'leagues') return route.fulfill(json({ brand: { name: 'Test Pool', short: 'Test', colors: { gold: '#f7c548' } }, short_name: 'Test', sport: 'nhl', kind: 'predict', slug: 'test-pool' }));
    if (table === 'league') return route.fulfill(json({ league_id: 5, id: 5, name: 'Test Pool', season: '2026', phase: 'season', format: 'season', features: {}, roster: { C: 2, LW: 2, RW: 2, D: 4, G: 2, UTIL: 1, BN: 5, IR: 2 } }));
    if (table === 'draft_state') return route.fulfill(json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null }));
    if (table === 'pool_markets') return route.fulfill(json(MARKETS));
    if (table === 'league_players') return route.fulfill(json(PLAYERS));
    if (table === 'messages') return route.fulfill(json([{ id: 7, league_id: 5, channel: 'general', team_id: 2, body: 'Who is picking the favourite?', kind: 'user', meta: null, reply_to: null, deleted: false, created_at: new Date(Date.now() - 60_000).toISOString() }]));
    return route.fulfill(json([]));
  });

  return { errors, cut: (off: boolean) => { down = off; } };
}

const PAGES = ['/', '/questions', '/q/1', '/chat', '/leaders', '/host', '/picks', '/survivor', '/predictor', '/sports', '/pools', '/profile', '/features', '/rink', '/rod'];
for (const inApp of ['', 'ios', 'android'] as const) {
  test(`every page of a thin pool draws without an error${inApp ? `, inside the ${inApp === 'ios' ? 'iPhone' : 'Android'} app` : ''}`, async ({ page }) => {
    const pool = await open(page, inApp);
    for (const path of PAGES) {
      await page.goto(`./#${path}`);
      await page.waitForTimeout(1200);
      await expect(page.getByText('Something hit the post'), `the error screen on ${path}`).toHaveCount(0);
      expect(pool.errors, `errors on ${path}: ${pool.errors.join(' | ')}`).toEqual([]);
      expect(await unsaid(page), `nothing to read aloud on ${path}`).toEqual([]);
    }
    // and it really was the pool on screen
    await page.goto('./#/');
    await expect(page.getByText('Does the favourite win?').first()).toBeVisible({ timeout: 30_000 });
  });
}

// The pool's week (migration 402, docs/DEVELOPMENT.md §9.95): the home tells it from one read and one button turns it
// into a picture; a pool whose database can't tell it yet (the default here: the function answers nothing) shows no card.
// The finder's shortcut is listened for a moment after the dock paints, and a press in between is lost (seen once on a
// busy machine): press until the finder is up. The shortcut only ever opens it, so a second press is harmless.
async function openFinder(page: Page) {
  const input = page.getByRole('dialog', { name: 'Find anything' }).getByRole('searchbox');
  await expect(async () => { await page.keyboard.press('Control+k'); await expect(input).toBeFocused({ timeout: 1500 }); }).toPass({ timeout: 15000 });
}

test('the week is told on the pool home and shared as a picture', async ({ page }) => {
  const pool = await open(page);
  await page.goto('./#/');
  await expect(page.getByText('Does the favourite win?').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Share the week' })).toHaveCount(0);

  const today = new Date().toISOString().slice(0, 10), before = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10);
  await page.route('**/rest/v1/rpc/pool_week**', (route) => route.fulfill(json({ to: today, settled: 2, calls: 7,
    game: { key: 'questions', kind: 'questions', title: 'The questions', members: 3, from: before, rows: [
      { team_id: 2, rank: 1, score: 2400, then_rank: 3, then_score: 2000 }, { team_id: 1, rank: 2, score: 2100, then_rank: 1, then_score: 2050 }, { team_id: 3, rank: 3, score: 1900, then_rank: 2, then_score: 2010 }] },
    best: { team_id: 2, market_id: 1, title: 'Does the favourite win?', answer: 'No', won: 310, staked: 100 },
    miss: { team_id: 3, market_id: 1, title: 'Does the favourite win?', answer: 'Yes', lost: 150 },
    busiest: { team_id: 1, calls: 4 }, chirp: { id: 7, team_id: 3, body: 'Never doubt the favourite, they said.', reactions: 3 } })));
  await page.goto('./#/questions');
  await page.goto('./#/');
  await expect(page.getByRole('heading', { name: 'The week' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('New leader')).toBeVisible();
  await expect(page.getByText(/Took first place from 3rd/)).toBeVisible();
  await expect(page.getByText(/Called No on “Does the favourite win\?” and won .*310 on 100\./)).toBeVisible();
  await expect(page.getByText(/Had .*150 on Yes/)).toBeVisible();
  await expect(page.getByText('Made 4 of the pool’s 7 calls this week.')).toBeVisible();
  await expect(page.getByText(/Never doubt the favourite, they said\.” Got 3 reactions\./)).toBeVisible();
  // the picture is drawn on the phone and the sheet offers it
  await page.getByRole('button', { name: 'Share the week' }).click();
  await expect(page.getByRole('button', { name: 'Save the picture' })).toBeVisible();
  expect(pool.errors).toEqual([]);
});

// Back after a couple of days (docs/DEVELOPMENT.md §9.105): the pool's home says what was settled and asked, where the
// member stands against where this phone last saw them, and the chat waiting; all from what the home already reads.
test('a member back after three days is told what happened in the pool', async ({ page }) => {
  const pool = await open(page);
  await page.setViewportSize({ width: Number(process.env.W ?? 390), height: 844 });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('e2e-away')) return;
    sessionStorage.setItem('e2e-away', '1');
    localStorage.setItem('sp-seen:e2e-poolpages-user:5', new Date(Date.now() - 80 * 3.6e6).toISOString());
    localStorage.setItem('sp-seen:e2e-poolpages-user:5:at', JSON.stringify({ game: 'questions', rank: 3, members: 3 }));
  });
  const ago = (h: number) => new Date(Date.now() - h * 36e5).toISOString();
  await page.route('**/rest/v1/pool_markets**', (route) => route.fulfill(json([
    { ...MARKETS[0], created_at: ago(400) }, { ...MARKETS[1], created_at: ago(10) },
    { ...market(3, 'Does the host cry?'), created_at: ago(400), closes_at: ago(30), status: 'resolved', winner_key: 'a', resolved_at: ago(5) },
    { ...market(4, 'Is there an upset?'), created_at: ago(400), closes_at: ago(30), status: 'resolved', winner_key: 'b', resolved_at: ago(6) },
    { ...market(5, 'An old one'), created_at: ago(900), closes_at: ago(600), status: 'resolved', winner_key: 'a', resolved_at: ago(500) }])));
  await page.route('**/rest/v1/pool_positions**', (route) => route.fulfill(json([
    { market_id: 1, team_id: 1, outcome: 'a', shares: 40, cost: 20, paid: 0 }, { market_id: 3, team_id: 1, outcome: 'a', shares: 0, cost: 20, paid: 40 },
    { market_id: 4, team_id: 1, outcome: 'a', shares: 0, cost: 20, paid: 0.0001 }, { market_id: 4, team_id: 2, outcome: 'b', shares: 0, cost: 20, paid: 40 }])));
  await page.route('**/rest/v1/rpc/pool_scoreboard**', (route) => route.fulfill(json({ crown: 'questions', games: [{ key: 'questions', kind: 'questions', title: 'The questions', status: 'open', link: '/leaders', members: 3, crown: true,
    mine: { rank: 2, score: 2100, possible: null, alive: null, line: null, move: 0, behind: 300 },
    rows: [{ team_id: 2, rank: 1, score: 2400, possible: null, alive: null, line: null, move: 0 }, { team_id: 1, rank: 2, score: 2100, possible: null, alive: null, line: null, move: 0 }, { team_id: 3, rank: 3, score: 1900, possible: null, alive: null, line: null, move: 0 }] }] })));
  await page.route('**/rest/v1/chat_reads**', (route) => route.fulfill(json([{ channel: 'general', last_read_id: 3 }])));

  await page.goto('./#/');
  const card = page.getByRole('region', { name: 'While you were away' });
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card.getByText('Last here 3 days ago')).toBeVisible();
  await expect(card.getByText('2 questions were settled: you called 1 of 2 right.')).toBeVisible();
  await expect(card.getByText('You climbed a place to 2nd of 3.')).toBeVisible();
  await expect(card.getByText('One new question was asked, and it’s waiting for your call.')).toBeVisible();
  await expect(card.getByText('1 new message in the chat.')).toBeVisible();
  if (process.env.SHOT) { await page.waitForTimeout(800); await page.screenshot({ path: `${process.env.SHOT}/pool-away-${page.viewportSize()?.width}.png`, fullPage: true }); }
  // the phone now remembers today's place for the next time
  expect(await page.evaluate(() => localStorage.getItem('sp-seen:e2e-poolpages-user:5:at'))).toBe(JSON.stringify({ game: 'questions', rank: 2, members: 3 }));
  // the settled line opens the settled questions
  await card.getByText('2 questions were settled').click();
  await expect(page).toHaveURL(/#\/questions\?tab=settled/);
  await expect(page.getByText('Does the host cry?').first()).toBeVisible();
  await page.goBack();
  await card.getByRole('button', { name: 'Got it' }).click();
  await expect(card).toBeHidden();
  expect(pool.errors, `page errors: ${pool.errors.join(' | ')}`).toEqual([]);
});

// "Remind the group" (docs/DEVELOPMENT.md §9.106): with questions closing today and someone else still to call them,
// one button writes the message for the group chat and opens the share sheet with the pool's link; with nobody but
// the member themselves behind, there is no button.
test('with a question closing today and friends still to call it, the member can remind the group', async ({ page }) => {
  const pool = await open(page);
  await page.setViewportSize({ width: Number(process.env.W ?? 390), height: 844 });
  await page.route('**/rest/v1/pool_markets**', (route) => route.fulfill(json([{ ...MARKETS[0], closes_at: SOON(5) }, { ...MARKETS[1], closes_at: SOON(6) }])));
  // Sam has called both; Jo has called one; Alex (the member) neither
  let positions = [{ market_id: 1, team_id: 2, outcome: 'a', shares: 40, cost: 20, paid: 0 }, { market_id: 2, team_id: 2, outcome: 'b', shares: 40, cost: 20, paid: 0 }, { market_id: 1, team_id: 3, outcome: 'a', shares: 40, cost: 20, paid: 0 }];
  await page.route('**/rest/v1/pool_positions**', (route) => route.fulfill(json(positions)));
  await page.route('**/rest/v1/rpc/pool_share_link**', (route) => route.fulfill(json('REMIND1')));
  await page.goto('./#/');
  const remind = page.getByRole('button', { name: 'Remind the group' });
  await expect(remind).toBeVisible({ timeout: 30_000 });
  if (process.env.SHOT) { await page.waitForTimeout(600); await page.screenshot({ path: `${process.env.SHOT}/remind-${page.viewportSize()?.width}.png` }); }
  await remind.click();
  await expect(page.getByText('2 questions close in about 5 hours in Test Pool, and Jo and me haven’t called them all yet.')).toBeVisible();
  // the pool's own link goes with it, marked as a reminder
  await expect(page.getByText(/join\/REMIND1\?src=remind/).first()).toBeVisible();
  if (process.env.SHOT) { await page.waitForTimeout(600); await page.screenshot({ path: `${process.env.SHOT}/remind-sheet-${page.viewportSize()?.width}.png` }); }
  expect(pool.errors, `page errors: ${pool.errors.join(' | ')}`).toEqual([]);

  // everyone else is in: nobody to remind but yourself
  positions = [...positions, { market_id: 2, team_id: 3, outcome: 'a', shares: 40, cost: 20, paid: 0 }];
  await page.reload();
  await expect(page.getByText('Does the favourite win?').first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(800);
  await expect(page.getByRole('button', { name: 'Remind the group' })).toHaveCount(0);
});

// On a big screen the pool's chat sits beside its home (docs/DEVELOPMENT.md §9.108), as it does beside a league's
// scoreboard: put away and brought back, remembered on the device, and never loaded on a phone.
test('on a wide screen the chat sits beside the pool home, and a phone never loads it', async ({ page }) => {
  const pool = await open(page);
  await page.setViewportSize({ width: 1366, height: 1024 });
  await page.goto('./#/');
  const chat = page.getByRole('complementary', { name: 'League chat' });
  await expect(chat).toBeVisible({ timeout: 30_000 });
  await expect(chat.getByText('Who is picking the favourite?')).toBeVisible();
  const side = (await chat.boundingBox())!;
  const hero = (await page.getByRole('heading', { name: /Hi Alex/ }).boundingBox())!;
  expect(side.x).toBeGreaterThan(hero.x + 450);
  expect(side.x + side.width).toBeLessThanOrEqual(1366);
  if (process.env.SHOT) { await page.waitForTimeout(600); await page.screenshot({ path: `${process.env.SHOT}/pool-side-chat-1366.png` }); }

  await chat.getByRole('button', { name: 'Hide the chat' }).click();
  await expect(chat).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Does the favourite win?').first()).toBeVisible({ timeout: 30_000 });
  await expect(chat).toHaveCount(0);
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  await expect(chat).toBeVisible();
  expect(pool.errors, `page errors: ${pool.errors.join(' | ')}`).toEqual([]);

  // a phone: no column, and its code is never asked for
  let asked = 0;
  page.on('request', (r) => { if (/SideChat/.test(r.url())) asked++; });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#/questions');
  await page.goto('./#/');
  await expect(page.getByText('Does the favourite win?').first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(800);
  await expect(chat).toHaveCount(0);
  expect(asked).toBe(0);
});

// Find anything in a pool (docs/DEVELOPMENT.md §9.111): its pages and the member's other pools, and never the hockey
// tables, which a pool only loads when one of its pages reads them
test('the finder in a pool finds its pages and never loads the players', async ({ page }) => {
  const pool = await open(page);
  let players = 0;
  page.on('request', (r) => { if (/rest\/v1\/(league_players|players|player_season)/.test(r.url())) players++; });
  await page.goto('./#/');
  await expect(page.getByText('Does the favourite win?').first()).toBeVisible({ timeout: 30_000 });
  const before = players;
  await openFinder(page);
  const box = page.getByRole('dialog', { name: 'Find anything' });
  const input = box.getByRole('searchbox');
  await expect(input).toBeFocused({ timeout: 15_000 });
  await expect(input).toHaveAttribute('placeholder', 'Find a question, a page, a pool…');
  // a question by a word in it opens the question
  await input.fill('run long');
  await expect(box.getByText('Does it run long?')).toBeVisible();
  await expect(box.getByText('Does the favourite win?')).toHaveCount(0);
  await input.fill('tab');
  await expect(box.getByText('Table')).toBeVisible();
  await expect(box.getByText('Players')).toHaveCount(0);
  await expect(box.getByText('Teams')).toHaveCount(0);
  if (process.env.SHOT) { await input.fill('does'); await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOT}/find-pool-390.png` }); await page.setViewportSize({ width: 1280, height: 720 }); await input.fill('tab'); }
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/leaders$/);
  await page.keyboard.press('Control+k');
  await input.fill('favourite');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/q\/1$/);
  // and the pool's chat names nobody: a message's words are left as they came, with no players read for them
  await page.goto('./#/chat');
  await expect(page.getByText('Who is picking the favourite?').first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);
  expect(players, 'the finder asked for no players').toBe(before);
  expect(pool.errors, `page errors: ${pool.errors.join(' | ')}`).toEqual([]);
});

// Sent to Super Pools from another app (docs/DEVELOPMENT.md §9.96): the phone hands the site what was shared, a sheet
// shows it with the chat it will go to, and nothing is posted until the member presses Send. The phone is stood in for
// here (src/lib/shareIn.ts reads window.__spShareInTest), as the app lock's is.
test('a picture and a link shared from another app go to the pool chat when the member sends them', async ({ page }) => {
  const pool = await open(page);
  await page.addInitScript(() => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 200;
    const g = c.getContext('2d')!; g.fillStyle = '#1d4ed8'; g.fillRect(0, 0, 320, 200); g.fillStyle = '#fff'; g.font = '24px sans-serif'; g.fillText('Final: 4-3 in OT', 30, 100);
    const path = c.toDataURL('image/png');
    let taken = false;
    (window as unknown as Record<string, unknown>).__spShareInTest = { take: async () => { if (taken) return {}; taken = true; return { text: 'https://example.com/the-recap', path, type: 'image/png' }; } };
  });
  const posts: { channel?: string; team_id?: number; body?: string; meta?: { image?: { path?: string } } }[] = [];
  let uploaded = '';
  await page.route('**/storage/v1/object/chat/**', (route) => { uploaded = route.request().url().split('/object/chat/')[1] ?? ''; return route.fulfill(json({ Key: `chat/${uploaded}` })); });
  // what has been posted is there for whoever reads after it: on a slow machine it has gone before the chat is on the screen
  const said: object[] = [];
  await page.route('**/rest/v1/messages**', (route) => {
    if (route.request().method() !== 'POST') return said.length ? route.fulfill(json(said)) : route.fallback();
    posts.push(route.request().postDataJSON());
    said.push({ id: 900, kind: 'user', reply_to: null, created_at: new Date().toISOString(), edited_at: null, deleted: false, league_id: 5, ...route.request().postDataJSON() });
    return route.fulfill(json(said[0], 201));
  });
  await page.goto('./#/');
  await expect(page.getByText('Send to the chat')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Test Pool', { exact: true }).last()).toBeVisible();
  await expect(page.getByAltText('What you shared')).toBeVisible();
  await expect(page.getByLabel('Your message')).toHaveValue('https://example.com/the-recap');
  expect(posts).toEqual([]);
  await page.getByLabel('Your message').fill('What a finish. https://example.com/the-recap');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  // the chat opens with it at its foot
  await expect(page.locator('[data-chat]').getByText('What a finish.')).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].channel).toBe('general');
  expect(posts[0].team_id).toBe(1);
  expect(posts[0].body).toBe('What a finish. https://example.com/the-recap');
  expect(posts[0].meta?.image?.path).toMatch(/^5\/1\/[\w-]+\.(webp|jpg|png)$/);
  expect(uploaded).toBe(posts[0].meta!.image!.path);
  await expect(page).toHaveURL(/#\/chat$/);
  // offered once: it doesn't come back on the next page
  await page.goto('./#/questions');
  await expect(page.getByText('Send to the chat')).toHaveCount(0);
  expect(pool.errors).toEqual([]);
});

test('a share that is put aside is gone, and nothing is posted', async ({ page }) => {
  await open(page);
  await page.addInitScript(() => {
    let taken = false;
    (window as unknown as Record<string, unknown>).__spShareInTest = { take: async () => { if (taken) return {}; taken = true; return { text: 'Did you see this?' }; } };
  });
  let posted = false;
  await page.route('**/rest/v1/messages**', (route) => { if (route.request().method() === 'POST') posted = true; return route.fallback(); });
  await page.goto('./#/');
  await expect(page.getByLabel('Your message')).toHaveValue('Did you see this?', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Not now' }).click();
  await expect(page.getByText('Send to the chat')).toHaveCount(0);
  await page.goto('./#/chat');
  await page.waitForTimeout(500);
  await expect(page.getByText('Send to the chat')).toHaveCount(0);
  expect(posted).toBe(false);
});

// A question asked through Siri (docs/DEVELOPMENT.md §9.97) arrives as `?ask=` on the chat: it is written into the box
// on the member's private line with the voice and left for them to send. A link never posts for anyone.
test('a question handed to the chat is written in the box on the voice\'s line and not sent', async ({ page }) => {
  const pool = await open(page);
  let posted = false;
  await page.route('**/rest/v1/messages**', (route) => { if (route.request().method() === 'POST') posted = true; return route.fallback(); });
  await page.goto('./#/chat?f=garry&ask=Who%20wins%20the%20pool%3F');
  const box = page.getByPlaceholder(/^Ask .+ anything/);
  await expect(box).toHaveValue('Who wins the pool?', { timeout: 30_000 });
  await expect(page).toHaveURL(/#\/chat\?f=garry$/);
  await page.waitForTimeout(600);
  expect(posted).toBe(false);
  expect(pool.errors).toEqual([]);
});

// A photo of the sheet the group already uses can stand in for the host's words (docs/DEVELOPMENT.md §9.93): the phone
// shrinks it to a JPEG, it rides to the writer beside whatever was typed, and the draft comes back to read as usual.
test('the host snaps their sheet and the writer is sent the photo', async ({ page }) => {
  const pool = await open(page);
  let sent: { about?: string; image?: string } | null = null;
  await page.route('**/functions/v1/garry**', async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill(json({ ok: true, result: { name: 'Oscars pool', note: null, questions: [
      { title: 'Which film wins Best Picture?', outcomes: ['Hamnet', 'Sinners', 'Another film'], rule: 'The winner announced on the night.', category: null, closes_at: null }] } }));
  });
  // a pool with no questions yet: its home offers the writer first
  await page.route('**/rest/v1/pool_markets**', (route) => route.fulfill(json([])));
  await page.goto('/#/');
  await page.getByRole('button', { name: /Write them for me/ }).first().click();
  const go = page.getByRole('button', { name: /Write my questions/ });
  await expect(go).toBeDisabled();
  // a small picture drawn here, so the test carries no file
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 600; c.height = 800;
    const g = c.getContext('2d')!; g.fillStyle = '#f4efe4'; g.fillRect(0, 0, 600, 800); g.fillStyle = '#000'; g.font = '28px sans-serif'; g.fillText('1. Best Picture ______', 40, 80);
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.getByLabel('A photo of your sheet').setInputFiles({ name: 'sheet.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(page.getByText('Your sheet is attached')).toBeVisible();
  await expect(go).toBeEnabled();
  await go.click();
  await expect(page.getByLabel('The question')).toHaveValue('Which film wins Best Picture?');
  expect(sent!.about).toBe('');
  expect(sent!.image).toMatch(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/);
  expect(sent!.image!.length).toBeLessThan(1_400_000);
  expect(pool.errors).toEqual([]);

  // taking the photo away with nothing typed leaves nothing to write from
  await page.getByRole('button', { name: /Describe it again/ }).click();
  await page.getByRole('button', { name: 'Remove the photo' }).click();
  await expect(go).toBeDisabled();
});

// A host who attached the photo on the start page lands on the pool's home with the draft already being written from it
test('a photo attached on the start page is written from the moment the pool opens', async ({ page }) => {
  const pool = await open(page);
  const photo = 'data:image/jpeg;base64,' + 'A'.repeat(400);
  await page.addInitScript((p) => { sessionStorage.setItem('sp-pool-photo', p); }, photo);
  let sent: { about?: string; image?: string } | null = null;
  await page.route('**/functions/v1/garry**', async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill(json({ ok: true, result: { name: null, note: null, questions: [
      { title: 'Who wins the office grid?', outcomes: ['Sales', 'Ops', 'Anyone else'], rule: 'The host counts the grid.', category: null, closes_at: null }] } }));
  });
  await page.route('**/rest/v1/pool_markets**', (route) => route.fulfill(json([])));
  await page.goto('/#/');
  await expect(page.getByLabel('The question')).toHaveValue('Who wins the office grid?');
  expect(sent!.image).toBe(photo);
  expect(pool.errors).toEqual([]);
});

// The invite link's off switch (docs/DEVELOPMENT.md §9.133): a pool's link lasts through the season, so its host can
// cancel it. Every open link of the pool goes, a member is never shown the switch, and the next share is a new link.
test('the host cancels the pool’s link and shares a new one', async ({ page }) => {
  const pool = await open(page);
  let links = [{ code: 'live1', uses: 41, max_uses: 200, expires_at: SOON(24 * 90) }, { code: 'old1', uses: 50, max_uses: 50, expires_at: SOON(-48) }];
  const revoked: string[] = [];
  await page.route('**/rest/v1/league_invites**', (route) => route.fulfill(json(links)));
  await page.route('**/rest/v1/rpc/revoke_invite**', (route) => {
    const c = (route.request().postDataJSON() as { p_code: string }).p_code;
    revoked.push(c); links = links.filter((l) => l.code !== c);
    return route.fulfill(json(null));
  });
  await page.route('**/rest/v1/rpc/pool_share_link**', (route) => {
    if (!links.length) links = [{ code: 'fresh1', uses: 0, max_uses: 200, expires_at: SOON(24 * 120) }];
    return route.fulfill(json(links[0].code));
  });
  await page.goto('./#/host');
  await expect(page.getByText(/41 people have joined with it/)).toBeVisible({ timeout: 30_000 });
  page.on('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Cancel this link' }).click();
  await expect(page.getByText('No link is open right now.', { exact: false })).toBeVisible();
  expect(revoked.sort()).toEqual(['live1', 'old1']);
  await page.getByRole('button', { name: 'Share a new link' }).click();
  await expect(page.getByText(/join\/fresh1\?src=host/).first()).toBeVisible();
  expect(pool.errors, `page errors: ${pool.errors.join(' | ')}`).toEqual([]);
});

// The host takes a stranger out (docs/DEVELOPMENT.md §9.135): asked first, off the list, the link offered for cancelling
// too, and let back in. Without migration 410 there is no button.
test('the host takes someone out of the pool, cancels the link, and can let them back in', async ({ page }) => {
  const pool = await open(page);
  await page.setViewportSize({ width: 390, height: 844 });
  let ready = false, gone: number[] = [], links = [{ code: 'live1', uses: 3, max_uses: 200, expires_at: SOON(24 * 90) }];
  await page.route('**/rest/v1/rpc/pool_removed_seats**', (route) => route.fulfill(ready ? json(gone.map((id) => ({ team_id: id, name: 'Sam', at: SOON(0) }))) : json({ code: 'PGRST202', message: 'no such function' }, 404)));
  await page.route('**/rest/v1/teams**', (route) => route.fulfill(json(TEAMS.map((t) => (gone.includes(t.id) ? { ...t, role: 'spectator', user_id: null } : t)))));
  await page.route('**/rest/v1/league_invites**', (route) => route.fulfill(json(links)));
  await page.route('**/rest/v1/rpc/revoke_invite**', (route) => { links = []; return route.fulfill(json(null)); });
  await page.route('**/rest/v1/rpc/pool_remove_seat**', (route) => { gone = [(route.request().postDataJSON() as { p_team: number }).p_team]; return route.fulfill(json({ team_id: 2, name: 'Sam' })); });
  await page.route('**/rest/v1/rpc/pool_restore_seat**', (route) => { gone = []; return route.fulfill(json({ team_id: 2, name: 'Sam' })); });
  await page.goto('./#/host');
  await expect(page.getByText(/3 people have joined with it/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: /^Remove/ })).toHaveCount(0);

  ready = true;
  await page.reload();
  await expect(page.getByRole('button', { name: /^Remove/ })).toHaveCount(2, { timeout: 30_000 });
  const asked: string[] = [];
  let yes = false;
  page.on('dialog', (d) => { asked.push(d.message()); void (yes ? d.accept() : d.dismiss()); });
  await page.getByRole('button', { name: 'Remove Sam' }).click();
  expect(asked[0]).toContain('Nobody else’s score changes');
  expect(gone).toEqual([]);
  yes = true;
  await page.getByRole('button', { name: 'Remove Sam' }).click();
  await expect(page.getByText('Sam, taken out')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove Sam' })).toHaveCount(0);
  if (process.env.SHOT) { await page.getByText('Sam, taken out').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOT}/remove.png` }); }
  await page.getByRole('button', { name: 'Cancel the invite link too' }).click();
  await expect(page.getByText('No link is open right now.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Let Sam back in' }).click();
  await expect(page.getByRole('button', { name: 'Remove Sam' })).toBeVisible();
  expect(pool.errors, `page errors: ${pool.errors.join(' | ')}`).toEqual([]);
});

// §9.136: the pool's owner names a co-host, told first what it hands over; a co-host sees who else hosts and can only
// step down.
test('the pool’s owner names a co-host and takes it back, and a co-host can only step down', async ({ page }) => {
  const pool = await open(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const mine = (TEAMS.find((t) => t.id === 1) as { user_id: string }).user_id;
  let owner = mine, hosts = [1];
  const calls: unknown[] = [], asked: string[] = [];
  await page.route('**/rest/v1/rpc/pool_removed_seats**', (route) => route.fulfill(json([])));
  await page.route('**/rest/v1/teams**', (route) => route.fulfill(json(TEAMS.map((t) => ({ ...t, is_commish: hosts.includes(t.id) })))));
  await page.route('**/rest/v1/leagues?select=owner_user**', (route) => route.fulfill(json({ owner_user: owner })));
  await page.route('**/rest/v1/rpc/commish_set_cocommish**', (route) => {
    const b = route.request().postDataJSON() as { p_team: number; p_on: boolean };
    calls.push(b); hosts = b.p_on ? [...hosts, b.p_team] : hosts.filter((h) => h !== b.p_team);
    return route.fulfill(json(b.p_on));
  });
  page.on('dialog', (d) => { asked.push(d.message()); void d.accept(); });
  await page.goto('./#/host');
  await page.getByRole('button', { name: 'Make co-host: Sam' }).click({ timeout: 30_000 });
  await expect(page.getByText('Sam (co-host)')).toBeVisible();
  expect(asked[0]).toContain('even delete the pool');
  // a co-host isn't removed from the list; the role comes off first
  await expect(page.getByRole('button', { name: 'Remove Sam' })).toHaveCount(0);
  if (process.env.SHOT) { await page.getByText('Sam (co-host)').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOT}/cohost.png` }); }
  await page.getByRole('button', { name: 'End co-host: Sam' }).click();
  await expect(page.getByRole('button', { name: 'Make co-host: Sam' })).toBeVisible();
  expect(calls).toEqual([{ p_team: 2, p_on: true }, { p_team: 2, p_on: false }]);

  // the same page for a co-host: the owner is someone else
  owner = 'other-2'; hosts = [1, 2];
  await page.reload();
  await expect(page.getByRole('button', { name: 'Step down' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: /co-host/ })).toHaveCount(0);

  // a pool set up for its host, by someone with no seat in it: the host names the co-host, and has nobody to step down for
  owner = 'someone-else'; hosts = [1];
  await page.reload();
  await expect(page.getByRole('button', { name: 'Make co-host: Sam' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Step down' })).toHaveCount(0);
  expect(pool.errors, `page errors: ${pool.errors.join(' | ')}`).toEqual([]);
});

test('someone taken out of their only pool is told so', async ({ page }) => {
  await open(page);
  await page.route('**/rest/v1/teams**', (route) => route.fulfill(json([])));
  await page.route('**/rest/v1/rpc/my_removed_pools**', (route) => route.fulfill(json(['Test Pool'])));
  await page.goto('./#/');
  await expect(page.getByText(/took your seat out of the pool/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('link', { name: 'Start a pool' })).toBeVisible();
});

// A member leaves on their own (migration 412, docs/DEVELOPMENT.md §9.135): asked first, that pool and no other, then a
// page that says what to do next. No button before the migration, and whoever runs the pool is told why not.
test('a member leaves the pool from their profile', async ({ page }) => {
  const pool = await open(page);
  await page.setViewportSize({ width: 390, height: 844 });
  let check: unknown = null, left = false;
  const sent: unknown[] = [], asked: string[] = [];
  await page.route('**/rest/v1/rpc/pool_leave_check**', (route) => route.fulfill(check ? json(check) : json({ code: 'PGRST202', message: 'no such function' }, 404)));
  await page.route('**/rest/v1/rpc/pool_leave', (route) => { sent.push(route.request().postDataJSON()); left = true; return route.fulfill(json({ name: 'Test Pool', in_table: false })); });
  await page.route('**/rest/v1/teams**', (route) => route.fulfill(json(left ? [] : TEAMS)));
  await page.goto('./#/profile');
  await expect(page.getByText('Delete your account').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Leave this pool')).toHaveCount(0);

  check = { can: false, why: 'host' };
  await page.reload();
  await expect(page.getByText(/You run this pool, so it can’t go on without you/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: /Leave this pool/ })).toHaveCount(0);

  check = { can: true };
  await page.reload();
  let yes = false;
  page.on('dialog', (d) => { asked.push(d.message()); void (yes ? d.accept() : d.dismiss()); });
  const button = page.getByRole('button', { name: /Leave this pool/ });
  await button.click({ timeout: 30_000 });
  expect(asked[0]).toContain('nobody else’s score changes');
  expect(sent).toEqual([]);
  if (process.env.SHOT) { await button.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOT}/leave.png` }); }
  yes = true;
  await button.click();
  await expect(page.getByText(/you’re not in a pool yet/)).toBeVisible({ timeout: 30_000 });
  expect(sent).toEqual([{ p_league: 5 }]);
  expect(pool.errors, `page errors: ${pool.errors.join(' | ')}`).toEqual([]);
});

// a pool's game day in the app, with the clubs as the live table has them: a logo's address and no colour (docs/DEVELOPMENT.md §9.144)
test('a pool’s game day is drawn with the clubs’ logos on their own colours, and opens the game’s thread', async ({ page }) => {
  const pool = await open(page, 'ios');
  await page.route('https://a.espncdn.com/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><circle cx="4" cy="4" r="4"/></svg>' }));
  await page.setViewportSize({ width: 390, height: 844 });
  const club = (id: number, short: string, name: string, at: string) => ({ id, short, name, color: null, logo: `https://a.espncdn.com/i/teamlogos/${at}.png` });
  const game = (id: number, state: string, home: [number, number | null], away: [number, number | null], minute: string | null = null) =>
    ({ id, competition: 'nfl-post', kickoff: new Date(Date.now() + 3 * 36e5).toISOString(), home_club: home[0], away_club: away[0], state, minute, home_score: home[1], away_score: away[1] });
  await page.routeWebSocket(/api\/live\/5\/pool/, (ws) => ws.onMessage((m) => {
    if (!String(m).includes('hello')) return;
    ws.send(JSON.stringify({ t: 'pool', me: 1, at: Date.now(), table: null, swings: [],
      clubs: [club(1, 'KC', 'Kansas City Chiefs', 'nfl/500/kc'), club(2, 'BUF', 'Buffalo Bills', 'nfl/500/buf'), club(3, 'ARS', 'Arsenal', 'soccer/500/359'), club(4, 'NEW', 'Newcastle United', 'soccer/500/361')],
      fixtures: [game(90, 'final', [2, 13], [1, 27]), game(91, 'live', [2, 17], [1, 20], '5:32 - 3rd'), game(92, 'live', [3, 2], [4, 1], '63\'')] }));
  }));
  await page.goto('./#/');
  const tiles = page.locator('[aria-label="Live room"] [data-game]');
  await expect(tiles).toHaveCount(3, { timeout: 30_000 });
  // the games under way come before the final, and football names the visitors first where soccer names the home side
  await expect(tiles.nth(0)).toHaveText(/5:32 - 3rd.*KC.*20.*BUF.*17/s);
  await expect(tiles.nth(1)).toHaveText(/63'.*ARS.*2.*NEW.*1/s);
  await expect(tiles.nth(2)).toHaveText(/Final.*KC.*27.*BUF.*13/s);
  // each club's own logo, in the app as on the site (30 December 2026, docs/DEVELOPMENT.md §9.177)
  await expect(tiles.nth(0).locator('img[src*="/teamlogos/nfl/"][src$="/kc.png"]')).toBeVisible();
  // Kansas City's red and Buffalo's blue, where a club with no colour used to be a grey dot
  const [red, blue] = [...((await tiles.nth(0).getAttribute('style')) ?? '').matchAll(/color-mix\((?:in oklab, )?rgb\((\d+), (\d+), (\d+)\)/g)].map((x) => x.slice(1).map(Number));
  expect(red[0]).toBeGreaterThan(red[2] * 2);
  expect(blue[2]).toBeGreaterThan(blue[0] * 2);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/pool-game-day.png` });
  await tiles.nth(0).click();
  await expect(page.getByRole('dialog').locator('[data-game="91"]')).toBeVisible();
  expect(pool.errors, `page errors: ${pool.errors.join(' | ')}`).toEqual([]);
});
