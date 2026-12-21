import { expect, type Page, test } from './fixtures';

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
    if (table === 'league') return route.fulfill(json({ league_id: 5, id: 5, name: 'Test League', season: '2026', phase: 'season', format: 'season', features: {}, roster: { C: 2, LW: 2, RW: 2, D: 4, G: 2, UTIL: 1, BN: 5, IR: 2 } }));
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

test('a GM’s league opens on its race, standings and roster, and again from the phone’s copy with no connection', async ({ page }) => {
  const league = await open(page);
  // the home: the race with every team in it, and the league's wire
  await page.goto('./#/');
  await expect(page.getByText('Blue Liners').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Test Pilots').first()).toBeVisible();
  await expect(page.getByText('Northwind is carrying that team').first()).toBeVisible();

  // the standings page: the table in order
  await page.goto('./#/standings');
  await expect(page.getByText('512.5').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Net Minders').first()).toBeVisible();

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

// A head-to-head league's week is its matchups (docs/DEVELOPMENT.md §9.101): the last week that finished, told from
// the scores the league already works out.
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
  await page.getByRole('button', { name: '💬 Chat' }).click();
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
  await expect(page.getByRole('button', { name: '💬 Chat' })).toHaveCount(0);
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
    }
  });
}
