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
