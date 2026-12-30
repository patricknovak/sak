import { expect, type Locator, type Page, test } from './fixtures';
import { unsaid } from './heard';

// A fantasy league from a GM's own seat, with Supabase mocked. The other journeys open pools; this one opens the kind
// of league the site began as and that is used every night: the home with the race, the standings page, My Team with
// its roster. Then the same three with no connection at all, which is the copy the phone keeps (src/lib/keep.ts and
// useKept, docs/DEVELOPMENT.md §9.87) doing its job for a fantasy league: the store's tables and each page's own reads.

const USER = { id: 'e2e-fantasy-user', aud: 'authenticated', role: 'authenticated', email: 'gm@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };

function json(data: unknown, status = 200) {
  const n = Array.isArray(data) ? data.length : 1;
  return { status, contentType: 'application/json', headers: { 'content-range': `0-${Math.max(n - 1, 0)}/${n}` }, body: JSON.stringify(data) };
}
const kept = (page: Page) => page.evaluate(() => new Promise<string[]>((done) => {
  const req = indexedDB.open('sp-keep');
  req.onsuccess = () => {
    try { const q = req.result.transaction('league').objectStore('league').getAllKeys(); q.onsuccess = () => done(q.result.map(String)); q.onerror = () => done([]); } catch { done([]); }
  };
  req.onerror = () => done([]);
}));

const team = (id: number, name: string, gm: string, mine = false) => ({ id, name, abbrev: name.slice(0, 3).toUpperCase(), gm_name: gm, login_email: mine ? USER.email : null, user_id: mine ? USER.id : `other-${id}`, color: ['#f7c548', '#4cc3ff', '#fb7185'][id - 1], emoji: '🏒', is_commish: mine, auto_lineup: false, autodraft: false, keepers_submitted: true, auto_mode: 'off', auto_basis: 'proj', role: 'gm', perms: {}, tv: {}, league_id: 5 });
const TEAMS = [team(1, 'Test Pilots', 'Alex', true), team(2, 'Blue Liners', 'Sam'), team(3, 'Net Minders', 'Jo')];
const player = (id: number, name: string, pos: string, nhl: string) => ({ id, name, first: name.split(' ')[0], last_name: name.split(' ')[1], pos, elig: [pos], nhl_team: nhl, num: id, headshot: null, last_fp: 3.5, proj: 300, proj_gp: 82, rank: id, status: 'active', last_stats: null, injury_note: null, injury_status: null, injury_date: null });
const PLAYERS = [player(11, 'Casey Northwind', 'C', 'EDM'), player(12, 'Robin Halloway', 'D', 'VAN'), player(13, 'Jamie Quillfeather', 'G', 'TOR')];
const roster = (player_id: number, team_id: number, slot: string) => ({ player_id, team_id, slot, acquired: 'draft', acquired_at: '2026-10-01T00:00:00Z', keeper: false, prev_fp: null, pin: null, league_id: 5 });
const stand = (team_id: number, points: number, rank: number) => ({ team_id, points, today: 0, yesterday: 12.5, last7: 80, games: 120, rank, moves: 3, bench: 40, bench_today: 0, league_id: 5 });

const LISTS = ['performance_days', 'lineup_efficiency', 'performance_players', 'category_standings', 'my_blocks', 'my_invites', 'my_leagues', 'my_lounges', 'my_pools', 'league_readiness', 'book_suggestions'];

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
    if (table === 'leagues') return route.fulfill(json({ brand: { name: 'Test League', short: 'Test', colors: { gold: '#f7c548' } }, short_name: 'Test', sport: 'nhl', kind: 'fantasy', slug: 'test-league' }));
    if (table === 'league') return route.fulfill(json({ league_id: 5, id: 5, name: 'Test League', season: '2026', phase: 'season', format: 'season', features: {}, scoring: { skater: { g: 3, a: 2 }, goalie: { w: 4, sv: 0.2 } }, roster: { C: 2, LW: 2, RW: 2, D: 4, G: 2, UTIL: 1, BN: 5, IR: 2 } }));
    if (table === 'draft_state') return route.fulfill(json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null }));
    if (table === 'league_players') return route.fulfill(json(PLAYERS));
    if (table === 'rosters') return route.fulfill(json([roster(11, 1, 'C'), roster(12, 1, 'D'), roster(13, 1, 'G')]));
    if (table === 'standings') return route.fulfill(json([stand(2, 512.5, 1), stand(1, 498, 2), stand(3, 401.25, 3)]));
    if (table === 'team_daily') return route.fulfill(json([{ team_id: 1, date: '2026-12-18', points: 20 }, { team_id: 1, date: '2026-12-19', points: 12.5 }, { team_id: 2, date: '2026-12-18', points: 18 }, { team_id: 2, date: '2026-12-19', points: 22 }]));
    if (table === 'messages') return route.fulfill(json([{ id: 7, league_id: 5, channel: 'general', team_id: 2, body: 'Northwind is carrying that team', kind: 'user', meta: null, reply_to: null, deleted: false, created_at: new Date(Date.now() - 60_000).toISOString() }]));
    return route.fulfill(json([]));
  });

  return { errors, cut: (off: boolean) => { down = off; } };
}

// The finder's shortcut is listened for a moment after the dock paints, and a press in between is lost (seen once on a
// busy machine): press until the finder is up. The shortcut only ever opens it, so a second press is harmless.
// the composer's row of where a message goes: everyone, the voice's private line, the draft room, a DM
const sendTo = (page: Page, name: string) => page.getByRole('group', { name: 'Send to' }).getByRole('button', { name, exact: true });

async function openFinder(page: Page) {
  const input = page.getByRole('dialog', { name: 'Find anything' }).getByRole('searchbox');
  await expect(async () => { await page.keyboard.press('Control+k'); await expect(input).toBeFocused({ timeout: 1500 }); }).toPass({ timeout: 15000 });
}

test('a GM’s league opens on its race, standings and roster, and again from the phone’s copy with no connection', async ({ page }) => {
  const league = await open(page);
  // the home: the race with every team in it, and the league's wire
  await page.goto('./#/');
  await expect(page.getByText('Blue Liners').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Test Pilots').first()).toBeVisible();
  await expect(page.getByText('Northwind is carrying that team').first()).toBeVisible();

  // the standings page: the table in order, left once the phone has put its days away (the page opens at once, and an
  // answer that lands after it has been left is nobody's)
  await page.goto('./#/standings');
  await expect(page.getByText('512.5').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Net Minders').first()).toBeVisible();
  await expect.poll(async () => (await kept(page)).includes('page:e2e-fantasy-user:5:standings.daily.regular'), { timeout: 15_000 }).toBe(true);

  // My Team: the roster by name
  await page.goto('./#/team');
  await expect(page.getByText('Northwind').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Halloway').first()).toBeVisible({ timeout: 15_000 });

  // the phone has kept the league and each page's own reads
  await expect.poll(async () => { const k = await kept(page); return [k.some((x) => /^e2e-fantasy-user:\d+$/.test(x)), k.includes('page:e2e-fantasy-user:5:home.feed'), k.includes('page:e2e-fantasy-user:5:standings.daily.regular')]; }, { timeout: 15_000 }).toEqual([true, true, true]);
  await page.waitForTimeout(2000);
  expect(league.errors, `page errors: ${league.errors.join(' | ')}`).toEqual([]);

  // no connection: the same three, from the copy
  league.cut(true);
  await page.goto('./#/standings');
  await page.reload();
  await expect(page.getByText('512.5').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Can’t reach Super Pools' })).toHaveCount(0);
  await page.goto('./#/');
  await expect(page.getByText('Blue Liners').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Northwind is carrying that team').first()).toBeVisible();
  await page.goto('./#/team');
  await expect(page.getByText('Northwind').first()).toBeVisible({ timeout: 30_000 });
});

// The league's week on the home (docs/DEVELOPMENT.md §9.98): written from the standings' last seven days, the Performance
// page's two reads and the chat, each line naming its team, and one button that makes the picture of it.
test('a fantasy league’s home tells the week and shares it as a picture', async ({ page }) => {
  const league = await open(page);
  const day = (ago: number) => new Date(Date.now() - ago * 864e5).toISOString().slice(0, 10);
  const pd = (team_id: number, ago: number, points: number, bench: number) => ({ team_id, date: day(ago), game_type: 2, points, bench, goalie_points: 0, starters: 9, benched: 3, stats: {}, bench_stats: {} });
  await page.route('**/rest/v1/standings**', (route) => route.fulfill(json([
    { ...stand(1, 512.5, 1), last7: 96.5 }, { ...stand(2, 498, 2), last7: 61 }, { ...stand(3, 401.25, 3), last7: 70.25 }])));
  await page.route('**/rest/v1/rpc/performance_days**', (route) => route.fulfill(json([pd(1, 2, 31.5, 4), pd(2, 2, 12, 14.5), pd(3, 3, 22, 2), pd(1, 4, 18, 0)])));
  await page.route('**/rest/v1/rpc/performance_players**', (route) => route.fulfill(json([
    { team_id: 1, player_id: 11, started: 3, benched: 0, points: 24.5, bench: 0, stats: {} }, { team_id: 3, player_id: 13, started: 2, benched: 1, points: 15, bench: 0, stats: {} },
    { team_id: 2, player_id: 12, started: 0, benched: 3, points: 40, bench: 40, stats: {} }])));
  await page.route('**/rest/v1/reactions**', (route) => route.fulfill(json([{ message_id: 7 }, { message_id: 7 }, { message_id: 7 }])));

  await page.goto('./#/');
  await expect(page.getByRole('heading', { name: 'The week' })).toBeVisible({ timeout: 30_000 });
  // a week ago Blue Liners led (437 to 416): the leader took the place this week
  await expect(page.getByText('New leader')).toBeVisible();
  await expect(page.getByText('Took first place from 2nd, on 512.5 pts.')).toBeVisible();
  await expect(page.getByText('96.5 pts in the last seven days, the most in the league.')).toBeVisible();
  await expect(page.getByText(/^31\.5 pts on \w+day, the best night anyone had\.$/)).toBeVisible();
  // the player of the week started his games: forty points on a bench are nobody's week
  await expect(page.getByText('Casey Northwind: 24.5 pts in 3 starts.')).toBeVisible();
  await expect(page.getByText('14.5 pts sat on the bench this week, the most in the league.')).toBeVisible();
  await expect(page.getByText('“Northwind is carrying that team” Got 3 reactions.')).toBeVisible();

  await page.getByRole('button', { name: 'Share the week' }).click();
  await expect(page.getByRole('button', { name: 'Save the picture' })).toBeVisible();
  expect(league.errors, `page errors: ${league.errors.join(' | ')}`).toEqual([]);
});

// Back after a couple of days (docs/DEVELOPMENT.md §9.103): the home says what moved, from when this device last had
// the league open; someone here yesterday is told nothing, and Got it puts it away for the visit.
test('a GM back after three days is told what moved while they were away', async ({ page }) => {
  const league = await open(page);
  await page.setViewportSize({ width: Number(process.env.W ?? 390), height: 844 });   // a phone: where a GM comes back
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('e2e-away')) localStorage.setItem('sp-seen:e2e-fantasy-user:5', new Date(Date.now() - 74 * 3.6e6).toISOString());
    sessionStorage.setItem('e2e-away', '1');
  });
  const day = (ago: number) => new Date(Date.now() - ago * 864e5).toISOString().slice(0, 10);
  const pd = (team_id: number, ago: number, points: number) => ({ team_id, date: day(ago), game_type: 2, points, bench: 0, goalie_points: 0, starters: 9, benched: 3, stats: {}, bench_stats: {} });
  let asked = '';
  await page.route('**/rest/v1/rpc/performance_days**', (route) => { asked = route.request().postData() ?? ''; return route.fulfill(json([pd(1, 2, 31.5), pd(1, 1, 20), pd(2, 2, 40), pd(2, 1, 35), pd(3, 1, 9)])); });
  await page.route('**/rest/v1/transactions**', (route) => route.fulfill(json(route.request().url().includes('created_at=gt.')
    ? [{ type: 'trade', team_id: 2, note: 'T9' }, { type: 'trade', team_id: 3, note: 'T9' }, { type: 'add', team_id: 3, note: null }] : [])));
  await page.route('**/rest/v1/chat_reads**', (route) => route.fulfill(json([{ channel: 'general', last_read_id: 3 }])));
  await page.route('**/rest/v1/league_players**', (route) => route.fulfill(json([{ ...PLAYERS[0], injury_status: 'out', injury_date: day(1), injury_part: 'Lower body' }, PLAYERS[1], PLAYERS[2]])));

  await page.goto('./#/');
  const card = page.getByRole('region', { name: 'While you were away' });
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card.getByText('Last here 3 days ago')).toBeVisible();
  await expect(card.getByText(/^2 nights went by: 51\.5 pts, the 2nd most in the league\. Your best was 31\.5 pts on \w+day\.$/)).toBeVisible();
  // three days ago Test Pilots led, 446.5 to 437.5: the lead changed hands while they were gone
  await expect(card.getByText('You slipped a place to 2nd, 14.5 pts back of Blue Liners.')).toBeVisible();
  await expect(card.getByText('Casey Northwind went on the injury report (lower body).')).toBeVisible();
  await expect(card.getByText('A trade and a roster move around the league.')).toBeVisible();
  await expect(card.getByText('1 new message in the chat.')).toBeVisible();
  // only the nights since they left were asked for
  expect(Object.keys(JSON.parse(asked)).sort()).toEqual(['p_from', 'p_to']);
  if (process.env.SHOT) { await page.waitForTimeout(800); await card.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOT}/away-${page.viewportSize()?.width}.png`, fullPage: true }); }

  // a line opens the page it is about, and the card is still there on the way back
  await card.getByText('You slipped a place to 2nd').click();
  await expect(page).toHaveURL(/#\/standings/);
  await page.goBack();
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.getByRole('button', { name: 'Got it' }).click();
  await expect(card).toBeHidden();
  // closed for the visit, and tomorrow they were here today
  await page.reload();
  await expect(page.getByText('Blue Liners').first()).toBeVisible({ timeout: 30_000 });
  await expect(card).toBeHidden();
  expect(league.errors, `page errors: ${league.errors.join(' | ')}`).toEqual([]);
});

test('a GM who was here yesterday gets no welcome back', async ({ page }) => {
  await open(page);
  await page.addInitScript(() => localStorage.setItem('sp-seen:e2e-fantasy-user:5', new Date(Date.now() - 20 * 3.6e6).toISOString()));
  let asked = false;
  await page.route('**/rest/v1/transactions?*created_at=gt.*', (route) => { asked = true; return route.fulfill(json([])); });
  await page.goto('./#/');
  await expect(page.getByText('Blue Liners').first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  await expect(page.getByRole('region', { name: 'While you were away' })).toBeHidden();
  expect(asked).toBe(false);
});

// The installed web app's icon carries the unread alerts (docs/DEVELOPMENT.md §9.109): set while the app is open
// where the browser has the Badging API, and never inside the store app, which keeps its own.
for (const inApp of ['', 'ios'] as const) {
  test(`the unread alerts go on the installed web app's icon${inApp ? ', but not from inside the store app' : ''}`, async ({ page }) => {
    await open(page, inApp);
    await page.addInitScript(() => {
      const w = window as unknown as { __badge: (number | null)[] };
      w.__badge = [];
      Object.assign(navigator, { setAppBadge: (n: number) => { w.__badge.push(n); return Promise.resolve(); }, clearAppBadge: () => { w.__badge.push(null); return Promise.resolve(); } });
    });
    const note = (id: number, read: boolean) => ({ id, team_id: 1, league_id: 5, kind: 'trade', body: `Offer ${id}`, link: '/trades', read, created_at: new Date(Date.now() - id * 60_000).toISOString() });
    await page.route('**/rest/v1/notifications**', (route) => route.fulfill(json([note(1, false), note(2, false), note(3, true)])));
    await page.goto('./#/');
    await expect(page.getByText('Blue Liners').first()).toBeVisible({ timeout: 30_000 });
    const badge = () => page.evaluate(() => (window as unknown as { __badge: (number | null)[] }).__badge);
    if (inApp) { await page.waitForTimeout(1500); expect(await badge()).toEqual([]); }
    else await expect.poll(async () => (await badge()).at(-1), { timeout: 15_000 }).toBe(2);
  });
}

// A head-to-head league's week is its matchups (docs/DEVELOPMENT.md §9.101): the last week that finished, told from
// the scores the league already works out.
// Find anything (docs/DEVELOPMENT.md §9.111): one box for a page, a GM's team, a player's card, another pool, a fan zone
test('the finder opens on a keyboard and jumps to a GM, a page, a player, another pool and a fan zone', async ({ page }) => {
  const { errors } = await open(page);
  await page.route('**/rest/v1/rpc/my_pools*', (r) => r.fulfill(json([{ league_id: 5, slug: 'test-league', name: 'Test League', kind: 'fantasy', here: true, brand: {} }, { league_id: 9, slug: 'awards-night', name: 'Awards Night Crew', kind: 'predict', here: false, brand: {} }])));
  let asked = 0;
  page.on('request', (r) => { if (/QuickFind/.test(r.url())) asked++; });
  await page.goto('/#/');
  await expect(page.getByText('Test Pilots').first()).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(500);
  expect(asked, 'the finder is not loaded until it is asked for').toBe(0);

  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/find-sidebar-1280.png` });
  // the sidebar's box opens it, and so does the keyboard
  await page.getByRole('button', { name: /Find anything/ }).click();
  await expect(page.getByRole('dialog', { name: 'Find anything' })).toBeVisible({ timeout: 15000 });
  await page.keyboard.press('Escape');
  await openFinder(page);
  const box = page.getByRole('dialog', { name: 'Find anything' });
  const input = box.getByRole('searchbox');
  await expect(input).toBeFocused({ timeout: 15000 });
  // a player by part of his name, with where he plays and whose he is
  await input.fill('north');
  await expect(box.getByText('Casey Northwind')).toBeVisible();
  await expect(box.getByText('C · EDM · Test Pilots')).toBeVisible();
  if (process.env.SHOT) { await input.fill('ca'); await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.SHOT}/find-1280.png` }); }
  // a GM by name: Enter opens the first answer
  await input.fill('sam');
  await expect(box.getByText('Blue Liners')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/team\/2$/);
  await expect(box).toHaveCount(0);

  // "/" opens it too when nothing is being typed, and what was picked last is offered first
  await page.keyboard.press('/');
  await expect(box.getByText('Lately')).toBeVisible();
  await expect(box.getByText('Blue Liners')).toBeVisible();
  await expect(input).toHaveValue('');
  await input.fill('stand');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/standings$/);

  // the member's other pool by name, a club's fan zone by its short name, and the arrows move down the list
  await page.keyboard.press('Control+k');
  await input.fill('awards');
  await expect(box.getByText('Awards Night Crew')).toBeVisible();
  await input.fill('edm');
  await expect(box.getByText('Edmonton fan zone')).toBeVisible();
  await expect(box.locator('[data-on="1"]')).toContainText('Edmonton fan zone');
  await page.keyboard.press('ArrowDown');
  await expect(box.locator('[data-on="1"]')).toContainText('Casey Northwind');
  await input.fill('zzzz');
  await expect(box.getByText('Nothing here is called')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('on a phone the finder opens from More and its answers sit above the keyboard', async ({ page }) => {
  const { errors } = await open(page);
  const w = Number(process.env.W ?? 390);
  await page.setViewportSize({ width: w, height: 844 });
  await page.goto('/#/');
  await expect(page.locator('[data-dock]')).toBeVisible({ timeout: 15000 });
  await page.locator('[data-dock]').getByText('More').click();
  if (process.env.SHOT) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOT}/find-more-${w}.png` }); }
  await page.getByRole('button', { name: 'Find a player, a GM, a page' }).click();
  const box = page.getByRole('dialog', { name: 'Find anything' });
  await expect(box).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('Sign out')).toHaveCount(0);   // More has stepped aside
  const input = box.getByRole('searchbox');
  await input.fill('j');
  await expect(box.getByText('Jamie Quillfeather')).toBeVisible();
  await expect(box.getByText('Net Minders')).toBeVisible();
  await page.waitForTimeout(450);   // let it settle before measuring
  const at = (await box.boundingBox())!;
  expect(at.y + at.height, 'the whole box is in the top of the screen, clear of the keyboard').toBeLessThan(844 * 0.62);
  expect(at.x).toBeGreaterThanOrEqual(0);
  expect(at.x + at.width).toBeLessThanOrEqual(w);
  if (process.env.SHOT) { await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.SHOT}/find-${w}.png` }); }
  // a player opens his card over the page, where the GM was
  await input.fill('quill');
  await box.getByText('Jamie Quillfeather').click();
  await expect(box).toHaveCount(0);
  await expect(page.locator('[data-sheet]').getByText('Jamie Quillfeather').first()).toBeVisible({ timeout: 15000 });
  await expect(page).toHaveURL(/#\/$/);
  expect(errors).toEqual([]);
});

// A half-typed message (docs/DEVELOPMENT.md §9.112): kept in the tab by the place it was going
test('a half-typed chat message is still there after a look at another page, and only where it was going', async ({ page }) => {
  const { errors } = await open(page);
  await page.goto('/#/chat');
  const box = page.locator('textarea');
  await expect(box).toBeVisible({ timeout: 15000 });
  await box.fill('Northwind for a first and');
  // off to check something, and back
  await page.goto('/#/standings');
  await expect(page.getByText('Blue Liners').first()).toBeVisible({ timeout: 15000 });
  await page.goto('/#/chat');
  await expect(box).toHaveValue('Northwind for a first and', { timeout: 15000 });
  // a reload keeps it too (the tab holds it)
  await page.reload();
  await expect(box).toHaveValue('Northwind for a first and', { timeout: 15000 });

  // words on the voice's private line stay on that line: the league's room never gets them back
  await box.fill('');
  await sendTo(page, 'Garry').click();
  await box.fill('be honest, is my team any good');
  await page.goto('/#/standings');
  await expect(page.getByText('Blue Liners').first()).toBeVisible({ timeout: 15000 });
  await page.goto('/#/chat');
  await expect(sendTo(page, 'Everyone')).toBeVisible({ timeout: 15000 });
  await expect(box).toHaveValue('');
  await sendTo(page, 'Garry').click();
  await expect(box).toHaveValue('be honest, is my team any good');
  // cleared, it is gone for good
  await box.fill('');
  await page.reload();
  await expect(box).toBeVisible({ timeout: 15000 });
  await sendTo(page, 'Garry').click();
  await expect(box).toHaveValue('');
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('sp-chat-draft:')))).toEqual([]);
  expect(errors).toEqual([]);
});

// A player named in the chat (docs/DEVELOPMENT.md §9.113) is a tap that opens his card where the GM is
test('a player named in a chat message opens his card over the chat', async ({ page }) => {
  const { errors } = await open(page);
  const w = Number(process.env.W ?? 390);
  await page.setViewportSize({ width: w, height: 844 });
  await page.goto('/#/chat');
  const name = page.getByRole('button', { name: 'Northwind', exact: true });
  await expect(name).toBeVisible({ timeout: 15000 });
  // the rest of the sentence is still there, as it was written
  await expect(page.getByText('Northwind is carrying that team')).toBeVisible();
  if (process.env.SHOT) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOT}/chat-name-${w}.png` }); }
  await name.click();
  await expect(page.locator('[data-sheet]').getByText('Casey Northwind').first()).toBeVisible({ timeout: 15000 });
  await expect(page).toHaveURL(/#\/chat$/);
  expect(errors).toEqual([]);
});

// Two of a GM's own players side by side on My Team (docs/DEVELOPMENT.md §9.158): each by his face and his whole name, the
// phone's own list behind a small button. A list drawn as a box cut the name of whoever was picked, on every phone.
test('two players are weighed by their whole names, each picked from the phone’s own list', async ({ page }) => {
  const { errors } = await open(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.route('**/rest/v1/league_players**', (route) => route.fulfill(json([player(11, 'Bartholomew Quillfeather-Northwind', 'C', 'EDM'), player(12, 'Maximiliano Halloway', 'D', 'VAN'), player(13, 'Jamie Stone', 'G', 'TOR')])));
  // the clubs' logos arrive, as they do for a member: the crest on a face is a picture, and his name is what is read out first
  await page.route('https://assets.nhle.com/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><circle cx="4" cy="4" r="4"/></svg>' }));
  await page.goto('/#/team');
  const card = page.locator('#sit-start'), first = card.getByLabel('First player'), second = card.getByLabel('Second player');
  // it opens on two of them, with nobody on the bench and no games tonight
  await expect(first).toHaveValue('11', { timeout: 30_000 });
  await expect(second).toHaveValue('13');
  await second.selectOption('12');
  await expect(card.getByText('Expected this week')).toBeVisible();
  for (const who of ['Bartholomew Quillfeather-Northwind', 'Maximiliano Halloway']) {
    const name = card.getByRole('button').getByText(who, { exact: true });
    await expect(name).toBeVisible();
    expect(await name.evaluate((e) => [e.scrollWidth - e.clientWidth, getComputedStyle(e).textOverflow]), `${who} is written whole`).toEqual([0, 'clip']);
  }
  // nobody is weighed against himself
  await expect(second.locator('option[value="11"]')).toHaveCount(0);
  await expect(first.locator('option[value="12"]')).toHaveCount(0);
  await second.selectOption('13');
  await expect(card.getByRole('button').getByText('Jamie Stone', { exact: true })).toBeVisible();
  // his face is the way to his card, as everywhere else
  await card.getByRole('button', { name: /^Bartholomew/ }).click();
  await expect(page.locator('[data-sheet]').getByText('Bartholomew Quillfeather-Northwind').first()).toBeVisible({ timeout: 15_000 });
  expect(errors).toEqual([]);
});

// The chat's search needs the width more than the way to another room does: on a small phone it had 143 points of 360
test('the chat’s search has the row on a small phone, and opens the message it finds', async ({ page }) => {
  const { errors } = await open(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/#/chat');
  await expect(page.getByText('Northwind is carrying that team')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Search the chat' }).click();
  const box = page.getByPlaceholder('Search the chat…');
  await expect(box).toBeFocused();
  expect((await box.boundingBox())!.width).toBeGreaterThan(200);
  await box.fill('carrying');
  await page.getByRole('button', { name: /Northwind is carrying that team/ }).click();
  await expect(box).toHaveCount(0);
  await expect(page.getByText('Northwind is carrying that team').first()).toBeVisible();
  expect(errors).toEqual([]);
});

// Fixing a message (docs/DEVELOPMENT.md §9.114): the writer's own words, for fifteen minutes
test('a GM fixes a typo in a message just sent, and an old message stays as it is', async ({ page }) => {
  const { errors } = await open(page);
  const msg = (id: number, team_id: number, body: string, minsAgo: number) => ({ id, league_id: 5, channel: 'general', team_id, body, kind: 'user', meta: null, reply_to: null, deleted: false, edited_at: null, created_at: new Date(Date.now() - minsAgo * 60_000).toISOString() });
  const patches: { url: string; body: Record<string, unknown> }[] = [];
  await page.route('**/rest/v1/messages**', (route) => {
    const r = route.request();
    if (r.method() === 'PATCH') { patches.push({ url: r.url(), body: r.postDataJSON() }); return route.fulfill(json([])); }
    if (r.method() !== 'GET') return route.fulfill(json([]));
    return route.fulfill(json([msg(5, 1, 'An old take that aged badly', 180), msg(7, 2, 'One line is carrying that team', 5), msg(8, 1, 'See you at the drft tonight?', 2)]));
  });
  const w = Number(process.env.W ?? 390);
  await page.setViewportSize({ width: w, height: 844 });
  await page.goto('/#/chat');
  const box = page.locator('textarea');
  await expect(page.getByText('See you at the drft tonight?')).toBeVisible({ timeout: 15000 });
  // something half typed first: it has to be back in the box when the fix is done
  await box.fill('and another thing');

  // an old message of mine can be taken down but not changed; someone else's can be neither
  await page.getByText('An old take that aged badly').click();
  await expect(page.getByRole('button', { name: 'Delete' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await page.getByText('One line is carrying that team').click();
  await expect(page.getByRole('button', { name: 'Reply' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0);

  // the one just sent: Edit puts its words in the box, with a bar that says so
  await page.getByText('See you at the drft tonight?').click();
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByText('Fixing your message')).toBeVisible();
  await expect(box).toHaveValue('See you at the drft tonight?');
  await expect(sendTo(page, 'Everyone')).toHaveCount(0);   // where it goes isn't in question
  if (process.env.SHOT) { await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.SHOT}/chat-edit-${w}.png` }); }
  await box.fill('See you at the draft tonight?');
  await page.getByRole('button', { name: 'Save the change' }).click();
  await expect(page.getByText('See you at the draft tonight?')).toBeVisible();
  await expect(page.getByText('edited', { exact: true })).toBeVisible();
  await expect(page.getByText('Fixing your message')).toHaveCount(0);
  expect(patches).toHaveLength(1);
  expect(patches[0].url).toContain('id=eq.8');
  expect(Object.keys(patches[0].body).sort()).toEqual(['body', 'edited_at']);
  expect(patches[0].body.body).toBe('See you at the draft tonight?');
  // what was being typed is back, and it was never kept as the message's words
  await expect(box).toHaveValue('and another thing');
  expect(await page.evaluate(() => Object.entries(sessionStorage).filter(([k]) => k.startsWith('sp-chat-draft:')).map(([, v]) => v))).toEqual(['and another thing']);
  if (process.env.SHOT) { await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.SHOT}/chat-edited-${w}.png` }); }

  // on a keyboard: the up arrow in an empty box takes the last message back, and Escape leaves it as it was
  await box.fill('');
  await box.press('ArrowUp');
  await expect(page.getByText('Fixing your message')).toBeVisible();
  await expect(box).toHaveValue('See you at the draft tonight?');
  await box.fill('never mind');
  await box.press('Escape');
  await expect(page.getByText('Fixing your message')).toHaveCount(0);
  await expect(box).toHaveValue('');
  await expect(page.getByText('See you at the draft tonight?')).toBeVisible();
  expect(patches).toHaveLength(1);
  expect(errors).toEqual([]);
});

// The store app, once it is released (docs/DEVELOPMENT.md §9.118): an iPhone in Safari is offered the App Store first,
// with the Home Screen steps a tap away. Until the switch is set the prompt is the one it has always been.
for (const released of [false, true]) {
  test(`an iPhone browser is offered ${released ? 'the App Store once the app is released' : 'the Home Screen steps until the app is released'}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
    const page = await context.newPage();
    if (released) await page.addInitScript(() => { (window as unknown as { __spIosAppIdTest?: string }).__spIosAppIdTest = '6849899137'; });
    const { errors } = await open(page);
    await page.goto('./#/profile');
    if (released) {
      await expect(page.getByText('Get the iPhone app')).toBeVisible({ timeout: 15000 });
      const go = page.getByRole('link', { name: 'Open the App Store' });
      await expect(go).toHaveAttribute('href', 'https://apps.apple.com/app/id6849899137');
      await expect(go).toHaveAttribute('target', '_blank');
      // the web app is still there for a member who would rather keep the site
      await expect(page.getByText('leave Open as Web App on')).toHaveCount(0);
      await page.getByRole('button', { name: 'Or add this site to your Home Screen instead' }).click();
      await expect(page.getByText('leave Open as Web App on')).toBeVisible();
      if (process.env.SHOT) { await page.getByText('Get the iPhone app').scrollIntoViewIfNeeded(); await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.SHOT}/get-the-app-390.png` }); }
    } else {
      await expect(page.getByText('Get the full-screen app')).toBeVisible({ timeout: 15000 });
      await expect(page.getByText('leave Open as Web App on')).toBeVisible();
      await expect(page.getByRole('link', { name: 'Open the App Store' })).toHaveCount(0);
      if (process.env.SHOT) { await page.getByText('Get the full-screen app').scrollIntoViewIfNeeded(); await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.SHOT}/home-screen-icon-390.png` }); }
    }
    // what lands on the phone is the Super Pools mark, on the card and in the page's own links: the crest is SaK's alone
    await expect(page.locator('img[src="./app-180.png"]')).toBeVisible();
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', './app-180.png');
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', './app.svg');
    expect(errors).toEqual([]);
    await context.close();
  });
}

// A league that hasn't named its regular-season prize or its coins reads in the product's plain words, never SaK's own
// (docs/DEVELOPMENT.md §9.121): the stand-in league's brand names neither
test('a league that named no prizes never borrows SaK\u2019s own names', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { errors } = await open(page);
  await page.goto('./#/league');
  await expect(page.getByText('The Regular Season Title').first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('Supercoins').first()).toBeVisible();
  const words = await page.locator('body').innerText();
  expect(words).not.toMatch(/Johnson|St\. Patrick|SAK Cup|The Peter|SUPERLEAGUE/);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/league-plain-names-390.png`, fullPage: true });
  // the built tour is the founding league's own story: here the page is what's new and the league's ideas board
  await page.goto('./#/features');
  await expect(page.getByRole('button', { name: /What’s new/ })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole('button', { name: /Ideas/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /What’s built/ })).toHaveCount(0);
  await expect(page.getByText('What’s new in the app, and your league’s ideas board')).toBeVisible();
  expect(await page.locator('main, body').first().innerText()).not.toMatch(/Johnson|St\. Patrick|SAK Cup|The Peter|the Peter/);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/features-other-league-390.png` });
  expect(errors).toEqual([]);
});

// A seat joined with just a name lives in the browser it joined in. An iPhone's Home Screen copy has its own storage
// and opens signed out, so the steps and the alerts card send such a member to add an email first (§9.119)
test('a name-only member on an iPhone is told to add an email before the Home Screen', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  const page = await context.newPage();
  const { errors } = await open(page);
  await page.addInitScript(() => {
    const s = JSON.parse(localStorage.getItem('sak-auth') ?? '{}');
    s.user = { ...s.user, email: 'g-1234@guest.superpoolsai.com' };
    localStorage.setItem('sak-auth', JSON.stringify(s));
  });
  await page.goto('./#/profile');
  await expect(page.getByText('You joined with just a name, and the Home Screen copy opens signed out.')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('Keep your place, just above, is where the email goes.')).toBeVisible();
  // the steps wait behind a tap, for once the email is in
  await expect(page.getByText('leave Open as Web App on')).toHaveCount(0);
  await page.getByRole('button', { name: 'Email added? Show the Home Screen steps' }).click();
  await expect(page.getByText('leave Open as Web App on')).toBeVisible();
  // the alerts card says the same before its own steps
  await expect(page.getByText(/alerts come from the Home Screen copy of .*, and it opens signed out\. Add an email first/)).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/guest-home-screen-390.png`, fullPage: true });
  expect(errors).toEqual([]);
  await context.close();
});

// A seat joined with just a name lives in the browser: the app would ask for a sign-in it doesn't have (§9.118)
test('a member who joined with just a name is pointed at adding an email before the app', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  const page = await context.newPage();
  await page.addInitScript(() => { (window as unknown as { __spIosAppIdTest?: string }).__spIosAppIdTest = '6849899137'; });
  const { errors } = await open(page);
  // the same sign-in, on the placeholder address a name-only seat is given
  await page.addInitScript(() => {
    const s = JSON.parse(localStorage.getItem('sak-auth') ?? '{}');
    s.user = { ...s.user, email: 'g-1234@guest.superpoolsai.com' };
    localStorage.setItem('sak-auth', JSON.stringify(s));
  });
  await page.goto('./#/profile');
  await expect(page.getByText('Get the iPhone app')).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('You joined with just a name, and the app asks you to sign in.')).toBeVisible();
  await expect(page.getByText('Keep your place, just above, is where the email goes.')).toBeVisible();
  // the App Store is still there, as the second thing
  await expect(page.getByRole('link', { name: 'Open the App Store' })).toHaveClass(/btn-ghost/);
  expect(errors).toEqual([]);
  await context.close();
});

// A question typed into the finder is offered to the voice (docs/DEVELOPMENT.md §9.117): written on the private line, never sent
test('a question typed into the finder is written on the voice’s private line for the GM to send', async ({ page }) => {
  const { errors } = await open(page);
  const w = Number(process.env.W ?? 390);
  await page.setViewportSize({ width: w, height: 844 });
  const posts: string[] = [];
  page.on('request', (r) => { if (r.method() === 'POST' && /rest\/v1\/messages|functions\/v1\/garry/.test(r.url())) posts.push(r.url()); });
  await page.goto('./#/');
  await expect(page.locator('[data-dock]')).toBeVisible({ timeout: 15000 });
  await openFinder(page);
  const box = page.getByRole('dialog', { name: 'Find anything' });
  const input = box.getByRole('searchbox');
  await expect(input).toBeFocused({ timeout: 15000 });
  // a name is a search, with no offer under it
  await input.fill('casey northwind');
  await expect(box.getByText('Casey Northwind')).toBeVisible();
  await expect(box.getByText('Ask Garry')).toHaveCount(0);
  // a question: the offer to ask, with the words as they were typed
  await input.fill('should I start Northwind tonight?');
  await expect(box.getByText('Ask Garry')).toBeVisible();
  await expect(box.getByText('“should I start Northwind tonight?”')).toBeVisible();
  await expect(box.getByText('Written on your private line to Garry. You send it.')).toBeVisible();
  if (process.env.SHOT) { await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.SHOT}/find-ask-${w}.png` }); }
  // a question that finds nothing: the offer is the only row, and Enter takes it
  await input.fill('who wins the league this year');
  await expect(box.getByText('Nothing here is called')).toHaveCount(0);
  await expect(box.getByText('“who wins the league this year”')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(box).toHaveCount(0);
  await expect(page).toHaveURL(/#\/chat\?f=garry/);
  await expect(page.locator('textarea')).toHaveValue('who wins the league this year', { timeout: 15000 });
  // on the private line, and nothing was asked, paid for or posted
  await expect(sendTo(page, 'Garry')).toBeVisible();
  expect(posts).toEqual([]);
  expect(errors).toEqual([]);
});

// The chat draws a line where a member left off, and opens on it when the new ones don't fit (docs/DEVELOPMENT.md §9.115)
test('the chat opens on the line where the GM left off, and the line is gone the next time', async ({ page }) => {
  const { errors } = await open(page);
  const w = Number(process.env.W ?? 390);
  await page.setViewportSize({ width: w, height: 844 });
  const msg = (id: number, team_id: number, body: string) => ({ id, league_id: 5, channel: 'general', team_id, body, kind: 'user', meta: null, reply_to: null, deleted: false, edited_at: null, created_at: new Date(Date.now() - (60 - id) * 60_000).toISOString() });
  // four read, then eighteen from the others with one of my own in the middle
  const posts = [msg(1, 2, 'Morning all'), msg(2, 1, 'Morning'), msg(3, 3, 'Who has the early game?'), msg(4, 2, 'Not me'),
    ...Array.from({ length: 19 }, (_, i) => msg(5 + i, i === 6 ? 1 : 2 + (i % 2), i === 6 ? 'I was at the rink for that one' : i === 12 ? 'Take number 13 on last night, https://example.com/clip' : `Take number ${i + 1} on last night`))];
  let mark = 4;
  await page.route('**/rest/v1/messages**', (route) => route.fulfill(json(route.request().method() === 'GET' ? [...posts].reverse() : [])));
  await page.route('**/rest/v1/chat_reads**', (route) => {
    const r = route.request();
    if (r.method() === 'GET') return route.fulfill(json([{ channel: 'general', last_read_id: mark }]));
    const rows = r.postDataJSON() as { channel: string; last_read_id: number }[];
    for (const x of Array.isArray(rows) ? rows : [rows]) if (x.channel === 'general') mark = Math.max(mark, x.last_read_id);
    return route.fulfill(json([]));
  });
  await page.goto('./#/chat');
  const line = page.getByRole('separator', { name: '18 new since you were here' });
  await expect(line).toBeVisible({ timeout: 15000 });
  await expect(line).toHaveText('18 new since you were here');
  // opened on the line, near the top of the messages, with the last one read still in sight above it
  const scroller = page.locator('div.overflow-y-auto', { has: line }).last();
  const top = async () => (await line.boundingBox())!.y - (await scroller.boundingBox())!.y;
  await expect.poll(top).toBeLessThan(60);
  expect(await top()).toBeGreaterThanOrEqual(0);
  await expect(page.getByText('Take number 1 on last night')).toBeInViewport();
  await expect(page.getByText('Take number 19 on last night')).not.toBeInViewport();
  // only the messages scroll: a message with a link has a button of its own for a screen reader, and one laid out below the
  // screen let the page itself be pushed up, composer and all (28 December 2026)
  expect(await page.getByRole('button', { name: 'Answer or react' }).count()).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBe(0);
  // the way down says how many there are
  const down = page.getByRole('button', { name: '18 new' });
  await expect(down).toBeVisible();
  if (process.env.SHOT) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOT}/chat-new-line-${w}.png` }); }
  await down.click();
  await expect(page.getByText('Take number 19 on last night')).toBeInViewport();
  await expect(down).toHaveCount(0);
  // the line stays where it was while they read, and the page was marked read
  await expect(line).toHaveCount(1);
  await expect.poll(() => mark).toBe(23);

  // away and back with nothing new: no line
  await page.locator('[data-dock]').getByRole('link', { name: 'Home' }).click();
  await expect(page).toHaveURL(/#\/$/);
  await page.locator('[data-dock]').getByRole('link', { name: 'Chat' }).click();
  await expect(page.getByText('Take number 19 on last night')).toBeVisible();
  await page.waitForTimeout(600);
  await expect(page.getByRole('separator')).toHaveCount(0);

  // two new that fit on the screen: the line is there and the chat stays on the newest
  posts.push(msg(24, 3, 'One more thing'), msg(25, 2, 'And another'));
  await page.locator('[data-dock]').getByRole('link', { name: 'Home' }).click();
  await expect(page).toHaveURL(/#\/$/);
  await page.locator('[data-dock]').getByRole('link', { name: 'Chat' }).click();
  await expect(page.getByRole('separator', { name: '2 new since you were here' })).toBeVisible();
  await expect(page.getByText('And another')).toBeInViewport();
  await expect(page.getByRole('button', { name: /^\d+ new$/ })).toHaveCount(0);
  if (process.env.SHOT) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOT}/chat-new-few-${w}.png` }); }
  expect(errors).toEqual([]);
});

// For its first few seconds the chat is still finding where to open, as a trade's card or a poll above comes in. What the
// GM does by then is where it goes: a word sent at once is at the foot, not back up at the line (28 December 2026)
test('a message sent the moment the chat opens is on the screen, whatever comes in above it', async ({ page }) => {
  const { errors } = await open(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const msg = (id: number, team_id: number, body: string) => ({ id, league_id: 5, channel: 'general', team_id, body, kind: 'user', meta: null, reply_to: null, deleted: false, edited_at: null, created_at: new Date(Date.now() - (60 - id) * 60_000).toISOString() });
  const posts = Array.from({ length: 24 }, (_, i) => msg(1 + i, 2 + (i % 2), `Take number ${i + 1} on last night`));
  await page.route('**/rest/v1/chat_reads**', (route) => route.fulfill(json(route.request().method() === 'GET' ? [{ channel: 'general', last_read_id: 4 }] : [])));
  await page.route('**/rest/v1/messages**', (route) => {
    const r = route.request();
    if (r.method() === 'GET') return route.fulfill(json([...posts].reverse()));
    const said = { ...msg(90, 1, r.postDataJSON().body), created_at: new Date().toISOString() };
    posts.push(said);
    return route.fulfill(json(said));
  });
  await page.goto('./#/chat');
  await expect(page.getByRole('separator', { name: '20 new since you were here' })).toBeInViewport({ timeout: 15000 });
  await expect(page.getByText('Take number 24 on last night')).not.toBeInViewport();
  await page.locator('textarea').fill('Morning, I am in');
  await page.locator('textarea').press('Enter');
  const mine = page.getByText('Morning, I am in');
  await expect(mine).toBeInViewport();
  // something above it grows, as a card does when its votes come in
  await page.getByText('Take number 12 on last night').evaluate((el) => { (el as HTMLElement).style.paddingBottom = '180px'; });
  await page.waitForTimeout(400);
  await expect(mine).toBeInViewport();
  expect(errors).toEqual([]);
});

// An alert's "Set my lineup" button and the widget's warning open My Team on the fix itself (docs/DEVELOPMENT.md §9.110)
test('a lineup alert’s button lands on the Best lineup sheet, and nothing is saved until the GM says so', async ({ page }) => {
  const { errors } = await open(page);
  const writes: string[] = [];
  page.on('request', (r) => { if (/rpc\/(set_lineup|set_lineup_plans|move_player)/.test(r.url())) writes.push(r.url()); });
  await page.goto('/#/team?best=1');
  await expect(page.getByText('Projected gain')).toBeVisible({ timeout: 15000 });
  // the mark comes off the address, so a refresh or going back doesn't open the sheet again
  await expect.poll(() => page.url()).not.toContain('best=1');
  expect(writes).toEqual([]);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/best-from-alert-390.png` });
  await page.reload();
  await expect(page.getByText('Tonight', { exact: false }).first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText('Projected gain')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a head-to-head league’s home tells its last week of matchups', async ({ page }) => {
  const league = await open(page);
  const day = (ago: number) => new Date(Date.now() - ago * 864e5).toISOString().slice(0, 10);
  const four = [...TEAMS, { ...team(3, 'Deep Sixers', 'Lee'), id: 4, color: '#34d399', user_id: 'other-4' }];
  await page.route('**/rest/v1/teams**', (route) => route.fulfill(json(four)));
  await page.route('**/rest/v1/league?**', (route) => route.fulfill(json({ league_id: 5, id: 5, name: 'Test League', season: '2026', phase: 'season', format: 'h2h', h2h_playoffs: 0, features: {}, roster: { C: 2, LW: 2, RW: 2, D: 4, G: 2, UTIL: 1, BN: 5, IR: 2 } })));
  const m = (id: number, week: number, from: number, to: number, a: number, b: number | null, ap: number, bp: number | null, status: string) =>
    ({ id, week, starts: day(from), ends: day(to), home_team: a, away_team: b, home_pts: ap, away_pts: bp, status, cats: null });
  await page.route('**/rest/v1/rpc/h2h_scores**', (route) => route.fulfill(json([
    m(1, 8, 14, 8, 1, 2, 150, 160, 'final'), m(2, 8, 14, 8, 3, 4, 140, 120, 'final'),
    // last week: Test Pilots win big over Net Minders, whose 150 would have beaten Blue Liners' winning 141
    m(3, 9, 7, 1, 1, 3, 212.5, 150, 'final'), m(4, 9, 7, 1, 2, 4, 141, 139.5, 'final'),
    m(5, 10, 0, -6, 1, 4, 20, 31, 'live'), m(6, 10, 0, -6, 2, 3, 12, 9, 'live')])));
  const row = (team_id: number, w: number, l: number, pf: number, rank: number) => ({ team_id, w, l, t: 0, pf, pa: 0, rank, seed: rank });
  await page.route('**/rest/v1/rpc/h2h_standings**', (route) => route.fulfill(json([row(2, 2, 0, 301, 1), row(1, 1, 1, 362.5, 2), row(3, 1, 1, 290, 3), row(4, 0, 2, 299.5, 4)])));
  let asked = '';
  await page.route('**/rest/v1/rpc/performance_players**', (route) => {
    asked = route.request().postData() ?? '';
    return route.fulfill(json([{ team_id: 1, player_id: 11, started: 4, benched: 0, points: 31, bench: 0, stats: {} }, { team_id: 2, player_id: 12, started: 0, benched: 3, points: 50, bench: 50, stats: {} }]));
  });

  await page.goto('./#/');
  await expect(page.getByRole('heading', { name: 'The week' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/^Week 9, \w+ \d+ to (\w+ )?\d+$/)).toBeVisible();
  await expect(page.getByText('Top of the table at 2-0-0, with 301.0 pts scored.')).toBeVisible();
  await expect(page.getByText('Beat Net Minders 212.5 to 150.0, the biggest win of week 9.')).toBeVisible();
  await expect(page.getByText('Edged Deep Sixers by 1.5 pts, 141.0 to 139.5.')).toBeVisible();
  // the week's top score is the big win's, already told, so there is no team of the week line
  await expect(page.getByText('Team of the week')).toHaveCount(0);
  await expect(page.getByText('Lost with 150.0 pts, more than one of the week’s winners scored.')).toBeVisible();
  if (process.env.SHOT) for (const w of [360, 390]) { await page.setViewportSize({ width: w, height: 900 }); await page.getByRole('heading', { name: 'The week' }).scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOT}/h2h-week-${w}.png` }); }
  await expect(page.getByText('Casey Northwind: 31.0 pts in 4 starts.')).toBeVisible();
  // the player of the week is read over the week's own days
  expect(JSON.parse(asked)).toMatchObject({ p_from: day(7), p_to: day(1) });
  await page.getByRole('button', { name: 'Share the week' }).click();
  await expect(page.getByRole('button', { name: 'Save the picture' })).toBeVisible();
  expect(league.errors, `page errors: ${league.errors.join(' | ')}`).toEqual([]);
});

// "What did I miss?" written on the phone (docs/DEVELOPMENT.md §9.102): in the iPhone app, on a phone whose own model
// is ready, the catch-up is written there and the server is never asked; a line that points at no real message is
// dropped as the server's would be; and when the phone can't, the server writes it as before. The phone's bridge is
// stood in for the way a phone presents it (see e2e/app-lock.spec.ts).
for (const phoneAnswers of [true, false]) {
  test(phoneAnswers ? 'the catch-up is written on the phone when its model is ready' : 'the catch-up falls back to the server when the phone can’t write it', async ({ page }) => {
    const league = await open(page);
    await page.addInitScript((answers) => {
      const w = window as unknown as Record<string, unknown>;
      const asked: unknown[] = [];
      w.__modelAsked = asked;
      w.CapacitorCustomPlatform = { name: 'ios' };
      w.Capacitor = {
        isNativePlatform: () => true, getPlatform: () => 'ios',
        PluginHeaders: [{ name: 'OnDeviceModel', methods: [{ name: 'available', rtype: 'promise' }, { name: 'catchUp', rtype: 'promise' }] }],
        nativePromise: (plugin: string, method: string, options?: unknown) => {
          if (plugin !== 'OnDeviceModel') return Promise.reject(new Error('not implemented'));
          if (method === 'available') return Promise.resolve({ ok: true, context: 4096 });
          asked.push(options);
          return answers ? Promise.resolve({ headline: 'Sam has thoughts on Northwind', forYou: [{ text: 'Sam asked Alex whether Northwind is for sale', ids: [109] }],
            points: [{ text: 'Sam says Northwind is carrying that team', ids: [103, 104] }, { text: 'Jo traded for a goalie nobody has heard of', ids: [999] }] })
            : Promise.reject(new Error('The phone’s model didn’t answer'));
        },
        nativeCallback: () => undefined,
      };
    }, phoneAnswers);
    // the last of them is kept from the AI by whoever wrote it (§9.164)
    const posts = Array.from({ length: 11 }, (_, i) => ({ id: 101 + i, league_id: 5, channel: 'general', team_id: 2, body: i === 8 ? 'Alex, is Northwind for sale?' : i === 10 ? 'This one is for people' : `Northwind is carrying that team, take ${i + 1}`, kind: 'user', meta: i === 10 ? { no_ai: true } : null, reply_to: null, deleted: false,
      created_at: new Date(Date.now() - (20 - i) * 60_000).toISOString() }));
    await page.route('**/rest/v1/messages**', (route) => route.fulfill(json([...posts].reverse())));
    await page.route('**/rest/v1/chat_reads**', (route) => route.fulfill(json(route.request().method() === 'GET' ? [{ channel: 'general', last_read_id: 100 }] : [])));
    let server = 0;
    await page.route('**/functions/v1/garry**', (route) => {
      if (!/task=catchup/.test(route.request().url())) return route.fulfill(json({}));
      server++;
      return route.fulfill(json({ task: 'catchup', ok: true, league: 5, read: 10, kept: [111], result: { headline: 'The voice read it', forYou: [], points: [{ text: 'Sam went on about Northwind all night', ids: [105] }] } }));
    });

    await page.goto('./#/chat');
    await expect(page.getByText('11 messages since you were last here')).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Catch me up' }).click();
    if (phoneAnswers) {
      await expect(page.getByText('Sam has thoughts on Northwind')).toBeVisible();
      await expect(page.getByText('Sam asked Alex whether Northwind is for sale')).toBeVisible();
      await expect(page.getByText('Sam says Northwind is carrying that team')).toBeVisible();
      // it pointed at a message that isn't there: made up, so never shown
      await expect(page.getByText('Jo traded for a goalie nobody has heard of')).toHaveCount(0);
      await expect(page.getByText('Written on your phone from the messages, which went nowhere.')).toBeVisible();
      expect(server).toBe(0);
      // the phone read the stretch as the server would have: every line with its id and its writer, in order
      const asked = await page.evaluate(() => (window as unknown as { __modelAsked: { instructions: string; prompt: string }[] }).__modelAsked);
      expect(asked).toHaveLength(1);
      expect(asked[0].instructions).toContain('You catch Alex up');
      expect(asked[0].prompt.split('\n')).toHaveLength(10);
      expect(asked[0].prompt.split('\n')[8]).toBe('[109] Sam (post): Alex, is Northwind for sale?');
      expect(asked[0].prompt).not.toContain('This one is for people');
    } else {
      // the server's writer is another company's AI: named and allowed once before the first read (§9.130)
      await expect(page.getByText('Can the AI read this?')).toBeVisible();
      expect(server).toBe(0);
      await page.getByRole('button', { name: 'Allow' }).click();
      await expect(page.getByText('The voice read it')).toBeVisible();
      await expect(page.getByText('Written from the messages by the league’s voice.')).toBeVisible();
      expect(server).toBe(1);
    }
    await expect(page.getByText('One message isn’t in here: whoever wrote it keeps theirs from the AI.')).toBeVisible();
    if (process.env.SHOT) { await expect(page.getByText('Can the AI read this?')).toHaveCount(0); await page.screenshot({ path: `${process.env.SHOT}/catch-up-kept-${phoneAnswers ? 'phone' : 'server'}.png` }); }
    expect(league.errors, `page errors: ${league.errors.join(' | ')}`).toEqual([]);
  });
}

// Game night on a screen with room (an iPad on its side, a laptop): the chat sits beside the scoreboard, can be put
// away and brought back, and stays away on that device. On a phone it is never loaded (docs/DEVELOPMENT.md §9.100).
test('on a wide screen the chat sits beside the scoreboard, and a phone never loads it', async ({ page }) => {
  const league = await open(page);
  await page.setViewportSize({ width: 1366, height: 1024 });
  await page.goto('./#/scoreboard');
  const chat = page.getByRole('complementary', { name: 'League chat' });
  await expect(chat).toBeVisible({ timeout: 30_000 });
  await expect(chat.getByText('Northwind is carrying that team')).toBeVisible();
  // beside the page, not under it, and the page keeps room to read
  const side = (await chat.boundingBox())!;
  const head = (await page.getByRole('heading', { name: 'Live scoreboard' }).boundingBox())!;
  expect(side.x).toBeGreaterThan(head.x + 500);
  expect(side.x + side.width).toBeLessThanOrEqual(1366);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/side-chat-1366.png` });

  await chat.getByRole('button', { name: 'Hide the chat' }).click();
  await expect(chat).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Live scoreboard' })).toBeVisible({ timeout: 30_000 });
  await expect(chat).toHaveCount(0);
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  await expect(chat).toBeVisible();

  // a night someone stepped back to has no chat beside it
  await page.getByRole('button', { name: 'Previous day' }).click();
  await expect(chat).toHaveCount(0);

  // a phone: no column, and its code is never asked for
  let asked = 0;
  page.on('request', (r) => { if (/SideChat/.test(r.url())) asked++; });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#/standings');
  await page.goto('./#/scoreboard');
  await expect(page.getByRole('heading', { name: 'Live scoreboard' })).toBeVisible({ timeout: 30_000 });
  await expect(chat).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Chat', exact: true })).toHaveCount(0);
  expect(asked).toBe(0);
  expect(league.errors, `page errors: ${league.errors.join(' | ')}`).toEqual([]);
});

// Every page a GM can reach from the dock and More draws without an error the screen has to catch. The league here is
// thin (three teams, three players, no games), so this proves each page stands up on little, not that its numbers are right.
const PAGES = ['/', '/team', '/scoreboard', '/chat', '/nhl', '/players', '/trades', '/performance', '/standings', '/league', '/bets', '/draft', '/keepers', '/news', '/rink', '/rod', '/sports', '/pools', '/profile', '/features'];
for (const inApp of ['', 'ios', 'android'] as const) {
  test(`every page of a thin fantasy league draws without an error${inApp ? `, inside the ${inApp === 'ios' ? 'iPhone' : 'Android'} app` : ''}`, async ({ page }) => {
    const league = await open(page, inApp);
    for (const path of PAGES) {
      await page.goto(`./#${path}`);
      await page.waitForTimeout(1200);
      await expect(page.getByText('Something hit the post'), `the error screen on ${path}`).toHaveCount(0);
      expect(league.errors, `errors on ${path}: ${league.errors.join(' | ')}`).toEqual([]);
      expect(await unsaid(page), `nothing to read aloud on ${path}`).toEqual([]);
      if (process.env.SHOT && !inApp && path === '/bets') { await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: `${process.env.SHOT}/bets-plain-coin-390.png` }); }
      // the stand-in league names no prizes, coins or wordmark of its own: no page may fill them in with SaK's (§9.121)
      // (what's new is the product's own changelog, which may speak of the founding league by name)
      // SaK's shamrock too: the coin drawn beside every stake was hard-coded until 22 December 2026
      const names = path === '/features' ? /[^\n]*(Johnson|St\. Patrick|SAK Cup|The Peter|the Peter|Peters|SUPERLEAGUE|She’s A Keeper|☘)[^\n]*/g
        : /[^\n]*(Johnson|St\. Patrick|SAK Cup|The Peter|the Peter|Peters|SUPERLEAGUE|She’s A Keeper|SaK\b|☘)[^\n]*/g;
      const own = (await page.locator('body').innerText()).match(names) ?? [];
      expect(own, `SaK's own names on ${path}`).toEqual([]);
    }
  });
}

// After a deploy, a phone with the old page open asks for a page's file that no longer exists (ErrorBoundary.tsx).
// The site reloads once onto the new version; until 22 December 2026 the old page drew the error screen for a blink
// first and logged a fault, because the missing file hands React nothing. Here the file stays missing, so after the
// one reload the screen that says a new version is out is the honest end.
test('a page the new version replaced reloads without flashing the error screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const look = () => { if (/This screen hit an error/.test(document.body?.textContent ?? '')) sessionStorage.setItem('e2e-saw-error', '1'); };
    new MutationObserver(look).observe(document, { childList: true, subtree: true, characterData: true });
  });
  const league = await open(page);
  await page.goto('./#/');
  await expect(page.getByText('Blue Liners').first()).toBeVisible({ timeout: 30_000 });
  let loads = 0;
  page.on('load', () => { loads++; });
  // kept from the site's own worker too, which asks for the page's files since 29 December 2026 (public/sw.js)
  await page.context().route('**/assets/Standings-*.js', (route) => route.abort());
  await page.evaluate(() => { window.location.hash = '#/standings'; });
  await expect(page.getByText('A new version of the site is out. Reload to get it.')).toBeVisible({ timeout: 30_000 });
  expect(loads, 'one reload, not a loop').toBe(1);
  expect(await page.evaluate(() => sessionStorage.getItem('e2e-saw-error')), 'the error screen never showed').toBeNull();
  expect(league.errors.filter((e) => /reading 'default'/.test(e)), 'nothing logged as a fault').toEqual([]);
});

// A new league has seats nobody has taken, each with the GM name "Open seat" (docs/DEVELOPMENT.md §9.127 and §9.147).
// Nobody sits there to take a bet, so none is offered to call out; the team was drafted and plays, so it can be picked in
// a pool on the week's best team, and is called by its own name there, where three "Open seat"s would read the same.
test('a seat nobody has taken can’t be called out, and is picked by its team’s own name', async ({ page }) => {
  await open(page);
  const seats = [TEAMS[0], { ...TEAMS[1], gm_name: 'Open seat', user_id: null }, { ...TEAMS[2], gm_name: 'Open seat', user_id: null }];
  await page.route('**/rest/v1/teams**', (route) => route.fulfill(json(seats)));
  await page.goto('./#/bets');
  await page.getByRole('button', { name: 'New bet' }).first().click();
  const sheet = page.getByRole('dialog', { name: 'New side bet' });
  await expect(sheet.getByText('Who are you calling out?')).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Anyone (open)' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: /Blue Liners|Net Minders|Open seat/ })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Pool: top team' }).click();
  await expect(sheet.getByRole('button', { name: /Blue Liners/ })).toBeVisible();
  await expect(sheet.getByRole('button', { name: /Net Minders/ })).toBeVisible();
  await expect(page.getByText('Open seat')).toHaveCount(0);
  await expect(page.getByText('Call someone out')).toHaveCount(0);
  if (process.env.SHOT) { await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: `${process.env.SHOT}/open-seat-bets-390.png` }); }
});

// ───────────── how the app looks and moves (28 December 2026, docs/DEVELOPMENT.md §9.144) ─────────────
const etDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
const game = (id: number, away: string, home: string, state: string, more: Record<string, unknown> = {}) => ({ id, date: etDay(), start_utc: new Date(Date.now() - 40 * 60_000 + id * 60_000).toISOString(),
  state, home, away, home_score: null, away_score: null, period: null, clock: null, ...more });

test('a game night opens the home on the scores, in the clubs’ crests, and a tile opens the game', async ({ page }) => {
  const league = await open(page, 'ios');
  await page.route('https://assets.nhle.com/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><circle cx="4" cy="4" r="4"/></svg>' }));
  await page.route(/\/rest\/v1\/games(\?|$)/, (route) => route.fulfill(json([
    game(1, 'VAN', 'EDM', 'LIVE', { away_score: 1, home_score: 3, period: '2', clock: '10:36' }), game(2, 'TOR', 'MTL', 'OFF', { away_score: 2, home_score: 5, period: '3', clock: '00:00' }),
    game(3, 'BOS', 'NYR', 'FUT', { start_utc: new Date(Date.now() + 3 * 3_600_000).toISOString() })])));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#/');
  const live = page.locator('[data-game="1"]').first();
  await expect(live).toBeVisible({ timeout: 30_000 });
  // the score, the period in words, and each club's own crest (in the app too since 30 December 2026, §9.177): never a P2
  await expect(live).toContainText('2nd 10:36');
  await expect(live).toContainText('VAN');
  for (const club of ['VAN', 'EDM']) {
    await expect(live.locator(`img[src*="/logos/nhl/svg/${club}_"]`)).toBeVisible();
    await expect(live.locator(`[data-club="${club}"]`)).toHaveCount(0);
  }
  await expect(page.locator('[data-game="2"]').first()).toContainText('Final');
  // the one under way is first in the strip, the final last
  expect(await page.locator('[data-game]').evaluateAll((els) => els.slice(0, 3).map((e) => e.getAttribute('data-game')))).toEqual(['1', '3', '2']);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/home-game-night-390.png` });
  await live.click();
  await expect(page.locator('[data-sheet]').last()).toBeVisible();
  await expect(page.locator('[data-sheet]').last()).toContainText('2nd 10:36');
  expect(league.errors).toEqual([]);
});

// a game the feed answers badly used to take the whole app down to a black screen: its sheet sat outside every page's
// own error screen
test('a game that can’t be drawn says so and leaves the page where it was', async ({ page }) => {
  await open(page, 'ios');
  await page.route(/\/rest\/v1\/games(\?|$)/, (route) => route.fulfill(json([game(1, 'VAN', 'EDM', 'LIVE', { away_score: 1, home_score: 3, period: '2', clock: '10:36' })])));
  const bad = { id: 1, state: 'LIVE', home: { abbrev: 'EDM' }, away: { abbrev: 'VAN' } };   // no goals, no channels, no periods
  await page.route(/(\/functions\/v1\/nhl-hub|\/api\/hub)\?.*task=game/, (route) => route.fulfill(json(bad)));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#/');
  await page.locator('[data-game="1"]').first().click({ timeout: 30_000 });
  await expect(page.getByRole('alert').filter({ hasText: 'That game didn’t open' })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-game="1"]').first()).toBeVisible();
  await page.getByRole('alert').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText('That game didn’t open')).toHaveCount(0);
  await expect(page.locator('[data-dock]')).toBeVisible();
});

test('the dock gives its room back while a page is read, and comes back on the way up', async ({ page }) => {
  await open(page);
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('./#/features');
  const dock = page.locator('[data-dock]');
  await expect(dock).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('heading').first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(1600);
  await expect(dock).not.toHaveAttribute('data-folded', /.*/);
  const tall = (await dock.boundingBox())!.height;
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 90); await page.waitForTimeout(40); }
  await expect(dock).toHaveAttribute('data-folded', 'true');
  await expect.poll(async () => (await dock.boundingBox())!.height).toBeLessThan(tall - 8);
  // every place in it can still be reached by name
  await expect(dock.getByRole('link', { name: 'Chat' })).toBeVisible();
  for (let i = 0; i < 2; i++) { await page.mouse.wheel(0, -60); await page.waitForTimeout(40); }
  await expect(dock).not.toHaveAttribute('data-folded', /.*/);
});

// A folding iPhone keeps a strip down one side of its screen for its clock and camera, closed and open on its side
// (src/lib/strip.ts, docs/DEVELOPMENT.md §9.145): the dock stands in it, and nothing else a GM reads or taps is there.
test('on a folding iPhone the dock stands in the clock’s strip and the page keeps out of it', async ({ page }) => {
  test.setTimeout(120_000);
  const league = await open(page, 'ios');
  const cdp = await page.context().newCDPSession(page), dock = page.locator('[data-dock]');
  const pose = async (width: number, height: number, top: number, right: number, bottom: number, left: number) => {
    await page.setViewportSize({ width, height });
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, right, bottom, left } });
  };
  // what is written or tapped past the clear part of the screen, the dock aside (a row that ends at a card's edge doesn't reach it)
  const under = () => page.evaluate(() => {
    const probe = document.createElement('i');
    probe.style.cssText = 'position:fixed;visibility:hidden;padding:0 env(safe-area-inset-right) 0 env(safe-area-inset-left)';
    document.body.append(probe);
    const from = parseFloat(getComputedStyle(probe).paddingLeft), to = innerWidth - parseFloat(getComputedStyle(probe).paddingRight), out: string[] = [];
    probe.remove();
    if (document.documentElement.scrollWidth > innerWidth) out.push(`the page slides sideways, ${document.documentElement.scrollWidth} in ${innerWidth}`);
    for (const el of document.querySelectorAll<HTMLElement>('#root *, [data-sheet] *')) {
      const tap = el.matches('a, button, input, select, textarea'), words = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      if (!(tap || words) || el.closest('[data-dock]') || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const range = document.createRange(); range.selectNodeContents(el);
      for (const box of tap ? [el.getBoundingClientRect()] : range.getClientRects()) {
        let a = box.left, b = box.right;
        for (let n = el.parentElement; n && n.id !== 'root'; n = n.parentElement) if (getComputedStyle(n).overflowX !== 'visible') { const r = n.getBoundingClientRect(); a = Math.max(a, r.left); b = Math.min(b, r.right); }
        if (b - a > 1 && box.height > 0 && (a < from - 1 || b > to + 1)) { out.push(`${el.tagName} ${(el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 40)} ${Math.round(a)}-${Math.round(b)}`); break; }
      }
    }
    return out;
  });
  const box = async (what = dock) => (await what.boundingBox())!;

  await pose(466, 678, 0, 84, 34, 0);   // closed
  await page.goto('./#/');
  await expect(dock).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('html')).toHaveAttribute('data-strip', 'right');
  await expect.poll(async () => (await box()).width).toBeLessThanOrEqual(84);
  const stood = await box();
  expect(stood.x).toBeGreaterThanOrEqual(382);
  expect(stood.height).toBeGreaterThan(300);
  expect(stood.y + stood.height).toBeLessThanOrEqual(678 - 34);
  expect(stood.y).toBeGreaterThan(190);   // under the camera and the clock
  await page.waitForTimeout(700);
  expect(await under()).toEqual([]);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/folding-closed.png` });

  await dock.getByRole('button', { name: 'More' }).click();
  const sheet = page.locator('[data-sheet]').last();
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(400);
  expect(await under()).toEqual([]);
  await sheet.getByRole('button', { name: 'Close' }).first().click();
  await expect(page.locator('[data-sheet]')).toHaveCount(0);

  await dock.getByRole('link', { name: 'Chat' }).click();
  const write = page.locator('textarea');
  await expect(write).toBeVisible();
  // the chat has the whole height: its box is on the home bar, not above a dock that isn't there
  await expect.poll(async () => { const b = await box(write); return b.y + b.height; }).toBeGreaterThan(678 - 34 - 40);
  expect(await under()).toEqual([]);

  await pose(469, 669, 0, 0, 34, 84);   // open, on the left of another app
  await expect(page.locator('html')).toHaveAttribute('data-strip', 'left');
  await expect.poll(async () => { const b = await box(); return b.x + b.width; }).toBeLessThanOrEqual(84);
  expect(await under()).toEqual([]);
  await pose(951, 669, 0, 84, 34, 0);   // open, on its side
  await dock.getByRole('link', { name: 'Lineup' }).click();
  await expect(page.locator('main').getByText('Tonight').first()).toBeVisible();
  await expect.poll(async () => (await box()).x).toBeGreaterThanOrEqual(951 - 84);
  expect(await under()).toEqual([]);

  // open and upright its clock is along the top, like any phone's: the dock lies down again
  await pose(669, 951, 82, 0, 34, 0);
  await expect(page.locator('html')).not.toHaveAttribute('data-strip', /.*/);
  await expect.poll(async () => { const b = await box(); return b.width > b.height * 5 && b.y > 951 - 130; }).toBe(true);
  expect(await under()).toEqual([]);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/folding-open.png` });
  expect(league.errors).toEqual([]);
});

test('a sheet is dragged away by its top, and a small pull lets it spring back', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await open(page, 'ios');
  await page.goto('./#/');
  await page.locator('[data-dock]').getByRole('button', { name: 'More' }).click({ timeout: 30_000 });
  const sheet = page.locator('[data-sheet]').last();
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(400);
  const cdp = await ctx.newCDPSession(page);
  const pull = async (by: number, ms: number) => {
    const b = (await sheet.locator('[data-sheet-head]').boundingBox())!;
    const x = b.x + b.width / 2, y = b.y + 10;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + (by * i) / 8 }] }); await page.waitForTimeout(ms / 8); }
    await page.waitForTimeout(120);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await pull(30, 300);
  await page.waitForTimeout(500);
  await expect(sheet).toBeVisible();
  await pull(420, 320);
  await expect(page.locator('[data-sheet]')).toHaveCount(0);
  await ctx.close();
});

// In the iPhone app the keyboard slides over the page (src/lib/keyboard.ts): the dock steps aside and the chat's box sits
// on the keys. A desktop browser has no keyboard, so its two marks are set the way the app sets them.
test('while the keyboard is up the dock steps aside and the chat’s box sits above the keys', async ({ page }) => {
  await open(page, 'ios');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#/chat');
  const box = page.locator('textarea');
  await expect(box).toBeVisible({ timeout: 30_000 });
  const typing = (up: boolean) => page.evaluate((on) => { document.documentElement.toggleAttribute('data-typing', on); document.documentElement.style.setProperty('--kb', on ? '336px' : '0px'); }, up);
  await typing(true);
  await expect.poll(async () => (await page.locator('[data-dock]').boundingBox())!.y).toBeGreaterThan(844 - 20);
  await expect.poll(async () => { const b = (await box.boundingBox())!; return b.y + b.height; }).toBeLessThanOrEqual(844 - 336);
  await expect(page.locator('header').first()).toBeVisible();
  await typing(false);
  await expect.poll(async () => { const b = (await page.locator('[data-dock]').boundingBox())!; return b.y + b.height; }).toBeLessThanOrEqual(845);
});

// Opened from a Home Screen, an iPhone on iOS 26 or 27 can end the page a clock's height above the foot of its screen, and says to
// keep clear of the home bar all the same (docs/DEVELOPMENT.md §9.170). No other browser does, so the page here is as short as that
// phone's (894 of 956) and is told how much is cut off, as the stylesheet works it out there.
test('where a Home Screen’s page ends above the home bar, nothing on it keeps clear of that bar', async ({ page }) => {
  await open(page);
  await page.setViewportSize({ width: 440, height: 894 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 62, right: 0, bottom: 34, left: 0 } });
  const said = (name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
  const cut = (by: number) => page.evaluate((n) => document.documentElement.style.setProperty('--cut', `${n}px`), by);
  const box = async (what: Locator) => (await what.boundingBox())!, foot = async (what: Locator) => { const b = await box(what); return Math.round(b.y + b.height); };
  await page.goto('./#/chat');
  const dock = page.locator('[data-dock] > div'), col = page.locator('.chat-col'), sheet = page.locator('[role=dialog].sheet-panel');
  await expect(page.locator('[data-chat] textarea')).toBeVisible({ timeout: 30_000 });
  // the home bar is over the page: the dock stands clear of it, and the chat ends above the dock
  expect(await said('--cut')).toBe('0px');
  await expect.poll(() => foot(dock)).toBe(894 - 34 - 8);
  // measured once the page has stopped sliding in: half a pixel of the way still to go made this 10 on one run and 11 on another
  let was = -1;
  await expect.poll(async () => { const { y } = await box(col), still = y === was; was = y; return still; }).toBe(true);
  const between = (await box(dock)).y - await foot(col);
  await cut(62);
  await expect.poll(() => foot(dock)).toBe(894 - 8);
  await expect.poll(async () => (await box(dock)).y - await foot(col), { message: 'the chat goes down with it' }).toBeCloseTo(between, 0);
  await page.getByRole('navigation', { name: 'Main pages' }).getByRole('button', { name: 'More' }).click();
  await expect.poll(() => foot(sheet)).toBe(894 - 8);
  await cut(0);
  await expect.poll(() => foot(sheet)).toBe(894 - 18);
  // what is cut off is worked out from a Home Screen only, and on an iPhone the dock stands as low as Apple's own bars do, the home
  // bar passing under it. No browser here can be told it is either, so the two rules are read as they were built
  const rules = await page.evaluate(() => [...document.styleSheets].flatMap((x) => [...x.cssRules]).filter((r): r is CSSConditionRule => r instanceof CSSConditionRule).map((r) => r.cssText.replace(/\s+/g, ' ')));
  expect(rules.some((r) => /display-mode: ?standalone.*--cut: ?max\(0px, ?100lvh - 100dvh\)/.test(r))).toBe(true);
  expect(rules.some((r) => /-webkit-touch-callout: ?none.*--under: ?min\(var\(--sab\) \+ 8px, ?21px\)/.test(r))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await page.evaluate(() => document.documentElement.style.setProperty('--under', '21px'));
  await expect.poll(() => foot(dock)).toBe(894 - 21);
  await expect.poll(async () => (await box(dock)).y - await foot(col), { message: 'and so does what stands on it' }).toBeCloseTo(between, 0);
});

// Safari's keyboard as it was measured in a simulator (an iPhone 17 Pro Max, iOS 27.2, docs/DEVELOPMENT.md §9.159 and §9.161).
// It brings the box to the middle of what the keys leave, up or down, by moving what is seen of the page (`see`), and while
// it does the window says it has got shorter. What is seen moves inside the browser's own window on the page, where fixed
// things stand, and takes that window along only when it gets to its edge. `keys(true)` brings the keyboard up on the box
// being typed in and answers how far down that window what is seen now starts; `keys()` answers it again.
const KEYS = 336;
type Phone = { __keys: (up?: boolean) => number; __see: (y: number) => void };
async function inSafari(page: Page) {
  await page.addInitScript((high) => {
    const own = (name: 'innerHeight' | 'scrollY') => { const d = Object.getOwnPropertyDescriptor(window, name)!; return () => d.get!.call(window) as number; };
    const tall = own('innerHeight'), down = own('scrollY'), to = window.scrollTo.bind(window), media = window.matchMedia.bind(window), rect = Element.prototype.getBoundingClientRect;
    let up = false, by = 0, says = 0;
    const seen = new EventTarget();
    Object.defineProperties(seen, { height: { get: () => tall() - (up ? high : 0) }, width: { get: () => document.documentElement.clientWidth }, scale: { value: 1 }, offsetTop: { get: () => by }, offsetLeft: { value: 0 } });
    Object.defineProperty(window, 'visualViewport', { get: () => seen });
    Object.defineProperty(window, 'innerHeight', { get: () => tall() - says });
    Object.defineProperty(window, 'scrollY', { get: () => down() + by });
    window.matchMedia = (q: string) => (q === '(pointer: coarse)' ? { matches: true, media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false } : media(q));
    Element.prototype.getBoundingClientRect = function () { const r = rect.call(this); return new DOMRect(r.x, r.y - by, r.width, r.height); };
    const see = (y: number) => {
      const less = up ? high : 0, top = down(), was = top + by;
      to({ top: Math.max(0, y < top ? y : y > top + less ? y - less : top), behavior: 'instant' });
      by = Math.min(less, Math.max(0, y - down()));
      if (down() + by !== was) seen.dispatchEvent(new Event('scroll'));
    };
    window.scrollTo = ((a: number | ScrollToOptions, b?: number) => see(typeof a === 'number' ? b! : a.top ?? down() + by)) as typeof window.scrollTo;
    const phone = window as unknown as { __keys: (on?: boolean) => number; __see: (y: number) => void };
    phone.__keys = (on) => {
      if (on === undefined || on === up) return by;
      up = on; says = on ? high : 0;
      const box = rect.call(document.activeElement!), left = tall() - high;
      see(down() + by + (on ? Math.round((box.top + box.bottom - left) / 2) : 0));
      if (on) setTimeout(() => { says = 0; }, 900);
      const came = by;
      seen.dispatchEvent(new Event('resize')); seen.dispatchEvent(new Event('scroll'));
      return came;
    };
    // a panel of the phone's own over the keys goes away: the page is where it was before the box was shown
    phone.__see = (y) => { see(y); seen.dispatchEvent(new Event('resize')); };
  }, KEYS);
}

test('typing in the chat or a sheet in Safari keeps the head of the page on the screen, with the box above the keys', async ({ page }) => {
  await inSafari(page);
  const { errors } = await open(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const keys = (on?: boolean) => page.evaluate((x) => (window as unknown as Phone).__keys(x), on);
  const covered = () => page.evaluate(() => document.documentElement.style.getPropertyValue('--kb'));
  const foot = async (what: Locator) => { const b = (await what.boundingBox())!; return b.y + b.height; };
  await page.goto('./#/chat');
  const box = page.locator('[data-chat] textarea');
  await expect(box).toBeVisible({ timeout: 30_000 });
  await box.click();
  expect(await keys(true), 'Safari slides the page up').toBeGreaterThan(200);
  await expect.poll(covered).toBe(`${KEYS}px`);
  await expect.poll(() => keys(), { message: 'and the page is put back' }).toBe(0);
  await expect.poll(() => foot(box)).toBeLessThanOrEqual(844 - KEYS);
  // still so once Safari has stopped saying the window is shorter, and with something typed
  await page.waitForTimeout(1000);
  await box.fill('Two goals already');
  expect([await covered(), await keys()]).toEqual([`${KEYS}px`, 0]);
  expect(await foot(box)).toBeLessThanOrEqual(844 - KEYS);

  // a sheet over the chat ends above the keys too, with the box being typed in in sight
  await page.getByRole('button', { name: 'Chirps and polls' }).click();
  await page.getByRole('button', { name: 'Start a poll' }).click();
  await page.getByRole('button', { name: 'Another answer' }).click();
  const last = page.getByRole('textbox', { name: 'Answer 3' });
  await expect(last).toBeFocused();
  await expect.poll(() => foot(page.getByRole('dialog', { name: 'Start a poll' }))).toBeLessThanOrEqual(844 - KEYS);
  await expect.poll(() => foot(last)).toBeLessThanOrEqual(844 - KEYS);
  expect(await keys()).toBe(0);
  await page.keyboard.press('Escape');
  await keys(false);
  await expect.poll(covered).toBe('0px');

  // on a page that scrolls the box is Safari's to show
  await page.goto('./#/profile');
  await page.getByLabel('Team name').click({ timeout: 30_000 });
  const by = await keys(true);
  await page.waitForTimeout(900);
  expect([await covered(), await keys()]).toEqual(['0px', by]);
  await keys(false);

  // unless it is left behind the keys: Safari's own offer of a strong password takes the page back with it
  const password = page.getByPlaceholder(/^New password/), middle = () => password.evaluate((el) => { const b = el.getBoundingClientRect(); return (b.top + b.bottom) / 2; });
  await password.scrollIntoViewIfNeeded();
  await password.evaluate((el) => window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - 700));
  const rest = await page.evaluate(() => window.scrollY);
  await password.click();
  await keys(true);
  expect(await middle(), 'Safari shows it').toBeLessThan(844 - KEYS);
  await page.evaluate((y) => (window as unknown as Phone).__see(y), rest);
  expect(await middle(), 'and its panel takes it away').toBeGreaterThan(844 - KEYS);
  await expect.poll(middle, { message: 'so the page shows it' }).toBeLessThan(844 - KEYS);
  expect(errors).toEqual([]);
});

// Over a page that has been scrolled Safari moves its window on the page too, for a box that stands high on the screen: a
// sheet stays on the screen, and the page under it goes back to its place (docs/DEVELOPMENT.md §9.161)
test('a sheet opened far down a page stays on the screen while it is typed in, and the page is where it was after', async ({ page }) => {
  await inSafari(page);
  const { errors } = await open(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const keys = (on?: boolean) => page.evaluate((x) => (window as unknown as Phone).__keys(x), on);
  await page.goto('./#/profile');
  await expect(page.getByPlaceholder(/^New password/)).toBeVisible({ timeout: 30_000 });
  const down = () => page.evaluate(() => window.scrollY);
  await expect.poll(() => page.evaluate(() => { window.scrollTo(0, 1e6); return window.scrollY; })).toBeGreaterThan(500);
  const rest = await down();
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('button', { name: 'Find a player, a GM, a page' }).click();
  const box = page.getByRole('searchbox', { name: 'Find anything' }), at = () => box.evaluate((el) => Math.round(el.getBoundingClientRect().top));
  await expect(box).toBeFocused();
  await box.evaluate((el) => Promise.all(el.closest('[role="dialog"]')!.getAnimations().map((x) => x.finished)));
  const top = await at();
  await keys(true);
  expect(await down(), 'Safari moves the page to bring the box to the middle').toBeLessThan(rest);
  await page.waitForTimeout(1000);
  expect([await at(), await keys()], 'and the box is where it was').toEqual([top, 0]);
  await box.fill('chat');
  await expect.poll(() => page.locator('.find-list').evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(844 - KEYS);
  await keys(false);
  await expect.poll(down, { message: 'the page is back in its place' }).toBe(rest);
  await expect(box).toBeVisible();

  // somewhere else picked in it is a page of its own, at its top
  await keys(true);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/chat/);
  await keys(false);
  await page.waitForTimeout(400);
  expect(await down()).toBe(0);
  expect(errors).toEqual([]);
});

// A poll is started in a sheet of its own and voted on in the chat (docs/DEVELOPMENT.md §9.159)
test('a poll is started, read again after a lost read, and voted on, with the chat still on its newest message', async ({ page }) => {
  const { errors } = await open(page);
  await page.setViewportSize({ width: 360, height: 740 });
  const line = (id: number, body: string, meta: unknown = null) => ({ id, league_id: 5, channel: 'general', team_id: meta ? null : 2, body, kind: meta ? 'system' : 'user', meta, reply_to: null, deleted: false, created_at: new Date(Date.now() - (60 - id) * 60_000).toISOString() });
  await page.route('**/rest/v1/messages**', (route) => route.fulfill(json([line(40, '📊 Blue Liners started a poll: Who wins on Saturday?', { poll: 3 }), ...Array.from({ length: 20 }, (_, i) => line(39 - i, `Line ${39 - i}`))])));
  const sent: Record<string, unknown>[] = [], votes: Record<string, unknown>[] = [{ poll_id: 3, team_id: 2, choice: 1 }];
  let lost = true;
  await page.route('**/rest/v1/polls**', async (route) => {
    if (route.request().method() === 'POST') { sent.push(route.request().postDataJSON() as Record<string, unknown>); return route.fulfill(json(null, 201)); }
    if (lost) return route.abort('internetdisconnected');
    await new Promise((ok) => setTimeout(ok, 600));
    return route.fulfill(json({ id: 3, channel: 'general', team_id: 2, question: 'Who wins on Saturday?', options: ['Edmonton, and it is not even going to be close', 'Calgary'], closes_at: null, closed: false, created_at: new Date().toISOString() }));
  });
  await page.route('**/rest/v1/poll_votes**', (route) => {
    if (route.request().method() === 'POST') { votes.push(route.request().postDataJSON() as Record<string, unknown>); return route.fulfill(json(null, 201)); }
    return route.fulfill(json(votes));
  });
  await page.goto('./#/chat');
  // the league's own line stands in for it, and it can be asked for again
  const again = page.getByRole('button', { name: 'The votes couldn’t be read. Try again' });
  await expect(again).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Blue Liners started a poll: Who wins on Saturday?')).toBeVisible();
  lost = false;
  await again.click();
  const mine = page.getByRole('button', { name: /^Edmonton, and it is not even going to be close/ });
  await expect(mine).toBeVisible();
  await expect(page.getByText('Blue Liners started a poll')).toHaveCount(0);
  // the card is taller than its line was, and all of it is above the message box
  const under = async (what: Locator) => { const a = (await what.boundingBox())!, b = (await page.locator('[data-chat] textarea').boundingBox())!; return b.y - (a.y + a.height); };
  await expect.poll(() => under(page.getByRole('button', { name: /^Calgary/ }))).toBeGreaterThan(0);
  await mine.click();
  await expect(mine).toHaveAttribute('aria-pressed', 'true');
  expect(votes[1]).toMatchObject({ poll_id: 3, team_id: 1, choice: 0 });

  // a new one: what is missing is on the button, Return goes from box to box, and an empty answer is left out
  await page.getByRole('button', { name: 'Chirps and polls' }).click();
  await page.getByRole('button', { name: 'Start a poll' }).click();
  const sheet = page.getByRole('dialog', { name: 'Start a poll' });
  await expect(sheet.getByRole('button', { name: 'Write the question' })).toBeDisabled();
  await sheet.getByLabel('The question').fill('Should the draft be in person next year?');
  await page.keyboard.press('Enter');
  await expect(sheet.getByRole('textbox', { name: 'Answer 1' })).toBeFocused();
  await page.keyboard.type('Yes');
  await page.keyboard.press('Enter');
  await page.keyboard.type('yes');
  await expect(sheet.getByRole('button', { name: 'Two answers say the same thing' })).toBeDisabled();
  await sheet.getByRole('textbox', { name: 'Answer 2' }).fill('Only if somebody else drives');
  await page.keyboard.press('Enter');
  await expect(sheet.getByRole('textbox', { name: 'Answer 3' })).toBeFocused();
  await sheet.getByRole('button', { name: 'In a day' }).click();
  await sheet.getByRole('button', { name: 'Start the poll' }).click();
  await expect(sheet).toHaveCount(0);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ channel: 'general', team_id: 1, question: 'Should the draft be in person next year?', options: ['Yes', 'Only if somebody else drives'] });
  expect(Math.round((Date.parse(String(sent[0].closes_at)) - Date.now()) / 3_600_000)).toBe(24);

  // a long message is read whole while it is written, and the newest one stays above it
  const box = page.locator('[data-chat] textarea'), small = (await box.boundingBox())!.height;
  await box.fill('I have looked at this from every side and I still can’t see how anybody turns that trade down, never mind twice.');
  await expect.poll(async () => (await box.boundingBox())!.height).toBeGreaterThan(small * 2);
  await expect.poll(() => under(page.getByRole('button', { name: /^Calgary/ }))).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

// The iPhone app has no bar over the keys with a Done on it, so the page puts the keyboard away (the simulator, 28
// December 2026). The touches are made by hand: a real tap in a desktop browser takes the focus away by itself.
test('a tap on the page or a list pulled down puts the keyboard away, a tap on a button leaves it', async ({ page }) => {
  await open(page, 'ios');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#/chat');
  const box = page.locator('textarea');
  await expect(box).toBeVisible({ timeout: 30_000 });
  const touch = (on: string, down: number) => page.evaluate(([where, dy]) => {
    const el = document.querySelector(where as string)!, r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const at = (n: number) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y + n });
    const fire = (type: string, n: number, held: boolean) => el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: held ? [at(n)] : [], changedTouches: [at(n)] }));
    fire('touchstart', 0, true);
    if (dy) fire('touchmove', dy as number, true);
    fire('touchend', dy as number, false);
  }, [on, down] as const);
  const feed = '[data-chat] [role="log"], [data-chat] .overflow-y-auto';
  await box.focus();
  await touch('textarea', 0);
  await expect(box).toBeFocused();
  await touch('header button', 0);
  await expect(box).toBeFocused();
  await touch(feed, 0);
  await expect(box).not.toBeFocused();
  await box.focus();
  await touch(feed, 30);
  await expect(box).toBeFocused();
  await touch(feed, 120);
  await expect(box).not.toBeFocused();
});

// 28 December 2026 (§9.165): on an iPhone the keyboard went down after every message, since a tap on Send took the cursor
// out of the box. What stands round the box leaves it there, and a message picked to be answered or fixed puts it there
test('the cursor stays in the chat’s box from one message to the next, and a reply or a fix puts it there', async ({ page }) => {
  await open(page);
  const msg = (id: number, team_id: number, body: string) => ({ id, league_id: 5, channel: 'general', team_id, body, kind: 'user', meta: null, reply_to: null as number | null, deleted: false, edited_at: null, created_at: new Date(Date.now() - (20 - id) * 1000).toISOString() });
  const rows = [msg(7, 2, 'One line is carrying that team'), msg(8, 1, 'See you at the drft tonight?')];
  await page.route('**/rest/v1/messages**', (route) => {
    const r = route.request();
    if (r.method() !== 'POST') return route.fulfill(json(r.method() === 'GET' ? [...rows].reverse() : []));
    rows.push({ ...msg(rows.length + 7, 1, ''), ...(r.postDataJSON() as { body: string }) });
    return route.fulfill({ ...json(rows[rows.length - 1]), status: 201 });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#/chat');
  const box = page.locator('textarea');
  await expect(page.getByText('One line is carrying that team')).toBeVisible({ timeout: 30_000 });
  await box.click();
  await page.keyboard.type('First');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(box).toHaveValue('');
  await expect(box).toBeFocused();
  // so the next one is typed straight on, and a name offered over the box goes in without leaving it
  await page.keyboard.type('Second, @Sa');
  await page.getByRole('button', { name: '@Sam' }).click();
  await expect(box).toBeFocused();
  await expect(box).toHaveValue('Second, @Sam ');
  await page.getByRole('button', { name: 'Chirps and polls' }).click();
  await expect(box).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => rows.map((m) => m.body)).toEqual(['One line is carrying that team', 'See you at the drft tonight?', 'First', 'Second, @Sam']);

  // a tap on the talk itself lets go of it
  await page.getByText('One line is carrying that team').click();
  await expect(box).not.toBeFocused();
  await page.getByRole('button', { name: 'Reply' }).click();
  await expect(box).toBeFocused();
  await page.getByRole('button', { name: 'Not a reply after all' }).click();
  await expect(box).toBeFocused();
  await page.getByText('See you at the drft tonight?').click();
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(box).toBeFocused();
  await expect(box).toHaveValue('See you at the drft tonight?');
});

test('a team name nobody may post is refused where it’s typed, and a good one is saved', async ({ page }) => {
  await open(page);
  const saved: string[] = [];
  await page.route('**/rest/v1/rpc/update_my_team', (route) => { saved.push((route.request().postDataJSON() as { p_name: string }).p_name); return route.fulfill(json(null)); });
  await page.goto('./#/profile');
  const name = page.getByLabel('Team name');
  // the word is kept turned thirteen letters along, as the filter's own list is (src/lib/postGuard.ts)
  await name.fill(`The ${'snttbg'.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97))}s`, { timeout: 30_000 });
  const save = page.getByRole('button', { name: 'Save', exact: true }).first();
  await save.click();
  await expect(page.getByText('nobody may post in Super Pools')).toBeVisible();
  expect(saved).toEqual([]);
  await name.fill('Test Captains');
  await save.click();
  await expect(page.getByText('Profile saved')).toBeVisible();
  expect(saved).toEqual(['Test Captains']);
});

// 30 December 2026 (docs/DEVELOPMENT.md §9.174, Patrick: "Take them out"): the store app shows no player's photo, no news
// picture and no betting word, on any page a reviewer can reach in a fantasy league. The site shows what it always has.
const BETTING = /\b(bets?|betting|wager|bookmakers?|sportsbook|the book|odds|parlay|moneylines?|stakes?|staked|pots?|payouts?|tickets?|props?|over\/under|even money|riding)\b|[’']s book\b|🎰/i;
for (const inApp of ['ios', ''] as const) {
  test(`a fantasy league ${inApp ? 'in the app has no photo, no news picture and no betting word' : 'on the site has its photos, its news pictures and its Book'}`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const league = await open(page, inApp);
    const pictures: string[] = [];
    await page.route(/^https:\/\/(assets\.nhle\.com|cms\.nhl\.bamgrid\.com|media\.d3\.nhle\.com|a\.espncdn\.com|pictures\.example)\//, (route) => {
      // a club's logo, the NHL's or ESPN's, is no photo: the app draws those too since 30 December 2026 (§9.177)
      if (!/\/(team)?logos?\//.test(route.request().url())) pictures.push(route.request().url());
      return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>' });
    });
    const at = new Date().toISOString(), soon = new Date(Date.now() + 5 * 3600_000).toISOString(), today = at.slice(0, 10);
    const face = (id: number) => `https://assets.nhle.com/mugs/nhl/20262027/EDM/${id}.png`;
    await page.route('**/rest/v1/league_players**', (route) => route.fulfill(json(PLAYERS.map((p) => ({ ...p, headshot: face(p.id) })))));
    const market = (id: number, kind: string, title: string, options: { key: string; label: string; odds: number }[], more = {}) => ({ id, league_id: 5, kind, title, game_id: null, date: today, subject: {}, options, closes_at: soon, status: 'open', winner_key: null, result: null, created_by: null, settled_at: null, created_at: at, ...more });
    await page.route('**/rest/v1/markets**', (route) => route.fulfill(json([
      market(1, 'winner', 'VAN at EDM: moneyline', [{ key: 'home', label: 'EDM', odds: 1.8 }, { key: 'away', label: 'VAN', odds: 2.1 }]),
      market(2, 'race', 'Who scores more', [{ key: '11', label: 'Northwind', odds: 1.9 }, { key: '12', label: 'Halloway', odds: 1.9 }], { subject: { terms: 'The Book expects 4.1 over 3 games; a ticket keeps the price it was bought at.' }, created_by: 2 }),
      market(3, 'winner', 'TOR at MTL: moneyline', [{ key: 'home', label: 'MTL', odds: 1.8 }], { status: 'settled', winner_key: 'home', closes_at: at, settled_at: at, result: { home: 3, away: 1 } })])));
    await page.route('**/rest/v1/market_bets**', (route) => route.fulfill(json([1, 2].map((team_id) => ({ id: team_id, league_id: 5, market_id: 1, team_id, pick: 'home', coins: 50, odds: 1.8, payout: null, created_at: at })))));
    await page.route('**/rest/v1/book_standings**', (route) => route.fulfill(json([{ team_id: 1, bets: 4, wins: 3, staked: 400, returned: 700, net: 300, open_coins: 50, best_win: 250 }])));
    const bet = (id: number, status: string, more = {}) => ({ id, league_id: 5, creator_team: 2, opponent_team: 1, title: 'Loser wears the other jersey', terms: null, kind: 'custom', stake: null, amount: null, start_date: null, end_date: null, status, proposed_winner: null, proposed_by: null, winner_team: null, paid: false, coins: 100, created_at: at, accepted_at: at, settled_at: null, subject: null, entry_close: null, result: null, push: false, odds: 2, ...more });
    await page.route('**/rest/v1/bets**', (route) => route.fulfill(json([bet(1, 'open'), bet(2, 'accepted'), bet(3, 'settled', { winner_team: 1, settled_at: at }), bet(4, 'open', { kind: 'pool_team', opponent_team: null, entry_close: soon, odds: 1 })])));
    await page.route('**/rest/v1/messages**', (route) => route.fulfill(json([
      { id: 7, league_id: 5, channel: 'general', team_id: 2, body: 'Northwind is carrying that team', kind: 'user', meta: null, reply_to: null, deleted: false, created_at: at },
      { id: 8, league_id: 5, channel: 'general', team_id: null, body: '📖 Garry’s Book is open: 2 games tonight, 8 markets. Moneylines, totals, overtime and player props. 👉 #/bets?t=book', kind: 'system', meta: null, reply_to: null, deleted: false, created_at: at }])));
    await page.route('**/rest/v1/notifications**', (route) => route.fulfill(json([{ id: 1, team_id: 1, kind: 'bet', body: 'Sam accepted your bet: "Loser wears the other jersey"', link: '/bets', read: false, created_at: at }])));
    const item = (id: number) => ({ id: `n${id}`, source: 'Example Desk', headline: `Northwind skates at practice, day ${id}`, summary: 'He is expected to play.', date: at, url: 'https://news.example/1', image: `https://pictures.example/${id}.jpg`, tags: [] });
    const lead = { id: 11, name: 'Casey Northwind', num: 9, pos: 'C', team: 'EDM', logo: null, headshot: face(11), value: 40 };
    await page.route(/functions\/v1\/nhl-hub.*task=news/, (route) => route.fulfill(json({ items: [1, 2, 3].map(item) })));
    await page.route(/functions\/v1\/nhl-hub.*task=sport-news/, (route) => route.fulfill(json({ items: [1, 2].map((n) => ({ ...item(n), blurb: 'He is expected to play.', link: 'https://news.example/1', at })) })));
    await page.route(/functions\/v1\/nhl-hub.*task=leaders/, (route) => route.fulfill(json({ skaters: { points: [lead], goals: [lead], assists: [lead] }, goalies: {} })));
    await page.route(/functions\/v1\/player-info/, (route) => route.fulfill(json({ bio: { hero: 'https://pictures.example/hero.jpg' } })));
    await page.route('**/rest/v1/news**', (route) => route.fulfill(json([{ id: 1, headline: 'Northwind skates', image: 'https://pictures.example/n.jpg', player_ids: [11], published: at, source: 'Example Desk', url: 'https://news.example/2' }])));

    const found: string[] = [];
    let words = '';
    for (const at of ['/', '/bets', '/bets?t=book', '/bets?t=leaders', '/chat', '/team', '/players', '/player/11', '/standings', '/league', '/nhl?t=scores', '/nhl?t=news', '/nhl?t=leaders', '/sports', '/features', '/features?t=new', '/draft', '/draft?t=sheet', '/draft?t=analysis', '/trades', '/news', '/profile', '/calibration', '/pools', '/new', '/performance', '/scoreboard']) {
      await page.goto(`./#${at}`);
      await expect(page.locator('main, #root > div').first()).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(600);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(150);
      // what is read and what is read aloud
      const said = await page.evaluate(() => [document.body.innerText, ...[...document.querySelectorAll('[aria-label],[placeholder],[title]')].flatMap((e) => ['aria-label', 'placeholder', 'title'].map((a) => e.getAttribute(a) ?? ''))].join('\n'));
      words += `\n${said}`;
      for (const l of said.split('\n')) if (BETTING.test(l)) found.push(`${at}: ${l.trim().slice(0, 160)}`);
      if (process.env.SHOT && inApp && ['/', '/bets', '/bets?t=book', '/nhl?t=news', '/player/11'].includes(at)) { await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200); await page.screenshot({ path: `${process.env.SHOT}/own${at.replace(/\W+/g, '-')}.png` }); }
    }
    if (inApp) {
      expect([...new Set(found)], 'betting words in the app').toEqual([]);
      expect(words, 'a price the American way').not.toMatch(/^-125$|\s-125\b/m);
      expect([...new Set(pictures)], 'photos asked for in the app').toEqual([]);
      for (const x of ['Challenges', 'Board', 'Loser wears the other jersey', 'Northwind skates']) expect(words).toContain(x);
    } else {
      for (const x of ['Side Bets', 'Book', 'odds']) expect(words).toContain(x);
      expect(words).toContain('-125');
      expect(pictures).toContain(face(11));
      expect(pictures.some((x) => x.startsWith('https://pictures.example/'))).toBe(true);
    }
    expect(league.errors, `page errors: ${league.errors.join(' | ')}`).toEqual([]);
  });
}
