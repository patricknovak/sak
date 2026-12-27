import { expect, type Page, test } from './fixtures';

// The sheet a host prints for the wall (src/pages/BracketSheet.tsx, docs/DEVELOPMENT.md §9.140): the pool's name, the NFL
// playoff bracket and its invite as a code and a short link, on one landscape page. Blank before the field is set, with
// the pool's own fourteen teams after, and nothing to hand out once brackets lock.

const json = (data: unknown) => ({ status: 200, contentType: 'application/json', headers: { 'content-range': Array.isArray(data) ? `0-${Math.max(data.length - 1, 0)}/${data.length}` : '0-0/1' }, body: JSON.stringify(data) });
const LOCK = '2027-01-16T21:30:00Z';
const TEAMS = {
  AFC: ['Buffalo Bills', 'Denver Broncos', 'Jacksonville Jaguars', 'Cincinnati Bengals', 'Kansas City Chiefs', 'Pittsburgh Steelers', 'New England Patriots'],
  NFC: ['San Francisco 49ers', 'Chicago Bears', 'New York Giants', 'Tampa Bay Buccaneers', 'Detroit Lions', 'Washington Commanders', 'Seattle Seahawks'],
};
type Conf = 'AFC' | 'NFC';
const club = (c: Conf, seed: number) => ({ id: (c === 'AFC' ? 100 : 200) + seed, name: TEAMS[c][seed - 1], short: 'X', logo: 'https://a.espncdn.com/i/teamlogos/nfl/500/buf.png', color: '#00338d' });
const wild = (['AFC', 'NFC'] as Conf[]).flatMap((c, k) => [[2, 7], [3, 6], [4, 5]].map(([h, l], i) => ({ id: 10 + k * 3 + i, round: 1, pos: k * 3 + i, conf: c, label: 'Wild Card', short: `${c} WC`, best_of: 1, next: 20 + k * 2,
  high: club(c, h), low: club(c, l), high_wins: 0, low_wins: 0, winner: null, state: 'scheduled', starts_at: LOCK, points: 1 })));
const seeds = Object.fromEntries((['AFC', 'NFC'] as Conf[]).flatMap((c) => [1, 2, 3, 4, 5, 6, 7].map((s) => [String(club(c, s).id), s])));
const board = { bracket: { locks_at: LOCK, locked: false, series: wild, mine: null, picked: 0, champions: null, tiebreak: { locks_at: LOCK, locked: false, mine: null, label: 'Super Bowl LXI' },
  reseed: { seeds, byes: [{ conf: 'AFC', club: club('AFC', 1) }, { conf: 'NFC', club: club('NFC', 1) }] } } };
const PICKEM = { id: 40, kind: 'pickem', title: 'Pick\'em', status: 'open', competition: 'nfl', from_round: 17, locked: false, to_pick: 0, next_lock: '2027-01-03T18:00:00Z' };
const BRACKET = { id: 41, kind: 'bracket', title: 'The bracket', status: 'open', competition: 'nfl-post-2026', from_round: 1, locked: false, to_pick: 1, next_lock: LOCK };

async function pool(page: Page, now: string, o: { games?: unknown[]; comps?: string[]; me?: number; name?: string; app?: boolean } = {}) {
  const { games = [PICKEM], comps = ['nfl'], me = 1, name = 'The Red Zone', app = false } = o;
  const asked: string[] = [];
  await page.clock.setFixedTime(new Date(now));
  const user = { id: `u${me}`, aud: 'authenticated', role: 'authenticated', email: `u${me}@example.com`, app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };
  await page.addInitScript(([u, at, inApp]) => {
    localStorage.setItem('sak-remember', '1');
    localStorage.setItem('sp_analytics_consent', 'denied');
    localStorage.setItem('sp_ads_consent', 'denied');
    localStorage.setItem('sak-auth', JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_in: 360000, expires_at: Math.floor(Date.parse(at as string) / 1000) + 360000, token_type: 'bearer', user: u }));
    if (inApp) {
      const w = window as any;
      w.CapacitorCustomPlatform = { name: 'ios', plugins: {} };
      w.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' };
    }
    (window as any).printed = 0;
    window.print = () => { (window as any).printed += 1; };
  }, [user, now, app] as const);
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/auth/v1/user')) return route.fulfill(json(user));
    if (url.includes('/auth/v1/') || url.includes('/functions/v1/')) return route.fulfill(json({}));
    if (url.includes('/rest/v1/rpc/')) {
      const fn = url.split('/rest/v1/rpc/')[1]?.split('?')[0] ?? '';
      asked.push(fn);
      if (fn === 'pool_competitions') return route.fulfill(json(comps.map((id) => ({ id, name: id, short: 'NFL', sport: 'nfl', format: id === 'nfl' ? 'rounds' : 'series', ext_id: null }))));
      if (fn === 'pool_games_list') return route.fulfill(json(games));
      if (fn === 'pool_game_board') return route.fulfill(json(board));
      if (fn === 'pool_share_link') return route.fulfill(json('4f0c9a1be27d'));
      if (['pool_event_list', 'pool_invite_candidates', 'my_pools', 'pool_leaders'].includes(fn)) return route.fulfill(json([]));
      return route.fulfill(json(null));
    }
    if (url.includes('/rest/v1/teams')) return route.fulfill(json(['Dana', 'Sam'].map((n, i) => ({ id: i + 1, name: n, abbrev: n.toUpperCase(), gm_name: n, login_email: null, user_id: `u${i + 1}`, color: '#4ade80', emoji: '🏈', is_commish: i === 0, role: 'gm', perms: {}, tv: {} }))));
    if (url.includes('/rest/v1/league') && !url.includes('leagues')) return route.fulfill(json({ league_id: 7, name, season: '2026', phase: 'season', format: 'season' }));
    if (url.includes('/rest/v1/leagues')) return route.fulfill(json({ brand: null, short_name: 'RZ', sport: 'nfl', kind: 'predict' }));
    if (url.includes('/rest/v1/draft_state')) return route.fulfill(json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null }));
    if (url.includes('/rest/v1/')) return route.fulfill(json([]));
    return route.fulfill({ status: 204, body: '' });
  });
  return asked;
}
const print = (page: Page) => page.getByRole('button', { name: 'Print it' });
const link = (page: Page) => page.getByRole('link', { name: 'Print the bracket with a code to join' });
const pages = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length;
// SHOTS=<folder> keeps the paper and the screens to look at
const keep = async (page: Page, name: string, pdf?: Buffer) => {
  if (!process.env.SHOTS) return;
  const { writeFileSync } = await import('node:fs');
  if (pdf) writeFileSync(`${process.env.SHOTS}/${name}.pdf`, pdf);
  await page.waitForTimeout(900);   // the page fades in again after a print
  await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
};

test('before the field is set the host reaches a blank sheet from the pool’s home', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await pool(page, '2026-12-29T19:00:00Z');
  await page.goto('./#/');
  await expect(link(page)).toBeVisible({ timeout: 30_000 });
  await keep(page, 'app-home');
  await link(page).click();
  await expect(print(page)).toBeVisible();
  const sheet = page.locator('.bs').first();
  await expect(sheet).toContainText('The Red Zone');
  await expect(sheet).toContainText('The playoff bracket opens the night the field is set, Sunday January 10.');
  await expect(sheet).toContainText('join/4f0c9a1be27d');
  await expect(sheet).toContainText('Brackets lock Saturday, January 16 at 4:30 PM Eastern.');
  await expect(sheet).not.toContainText('Bills');
  // the whole page fits a phone
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const pdf = await page.pdf({ preferCSSPageSize: true });
  expect(pages(pdf)).toBe(1);
  await keep(page, 'app-dec29', pdf);
  await print(page).click();
  expect(await page.evaluate(() => (window as any).printed)).toBe(1);
});

test('once the field is set it carries the pool’s own fourteen teams, and still fits one page', async ({ page }) => {
  await pool(page, '2027-01-11T15:00:00Z', { games: [BRACKET], comps: ['nfl', 'nfl-post-2026'], name: 'The Third Floor Marketing Crew and Pals' });
  await page.goto('./#/bracket-sheet');
  await expect(print(page)).toBeVisible({ timeout: 30_000 });
  const sheet = page.locator('.bs').first();
  for (const c of ['AFC', 'NFC'] as Conf[]) for (const t of TEAMS[c]) await expect(sheet).toContainText(t.split(' ').pop()!);
  // the 2 hosts the 7, on its own lines
  await expect(sheet.locator('.bs-side').first().locator('.bs-col').first().locator('.bs-g').nth(1)).toHaveText('2Broncos7Patriots');
  // no crest on it: the only picture is the code
  await expect(sheet.locator('img')).toHaveCount(1);
  expect(await sheet.locator('img').getAttribute('src')).toMatch(/^data:image\/svg/);
  for (const format of ['Letter', 'A4'] as const) {
    const pdf = await page.pdf({ format, landscape: true });
    expect(pages(pdf), format).toBe(1);
    await keep(page, `app-jan11-${format}`, pdf);
  }
});

test('after the lock there is nothing to hand out, and no link is made', async ({ page }) => {
  const asked = await pool(page, '2027-01-17T15:00:00Z', { games: [{ ...BRACKET, locked: true, next_lock: null }], comps: ['nfl', 'nfl-post-2026'] });
  await page.goto('./#/bracket-sheet');
  await expect(page.getByText('There is no NFL playoff bracket to hand out right now.')).toBeVisible({ timeout: 30_000 });
  await expect(print(page)).toHaveCount(0);
  expect(asked).not.toContain('pool_share_link');
  await page.goto('./#/');
  await expect(page.getByRole('region', { name: 'Who’s in' })).toBeVisible();
  await expect(link(page)).toHaveCount(0);
});

test('a friend in the pool, and the store app, are not offered it', async ({ page, context }) => {
  const asked = await pool(page, '2026-12-29T19:00:00Z', { me: 2 });
  await page.goto('./#/');
  await expect(page.getByRole('region', { name: 'Who’s in' })).toBeVisible({ timeout: 30_000 });
  await expect(link(page)).toHaveCount(0);
  await page.goto('./#/bracket-sheet');
  await expect(page.getByText('This page is for the pool’s host.')).toBeVisible();
  expect(asked).not.toContain('pool_share_link');
  const inApp = await context.newPage();
  const askedApp = await pool(inApp, '2026-12-29T19:00:00Z', { app: true });
  await inApp.goto('./#/');
  await expect(inApp.getByRole('region', { name: 'Who’s in' })).toBeVisible({ timeout: 30_000 });
  await expect(link(inApp)).toHaveCount(0);
  await inApp.goto('./#/bracket-sheet');
  await expect(inApp.getByText('Printing works from a browser.')).toBeVisible();
  await expect(print(inApp)).toHaveCount(0);
  expect(askedApp).not.toContain('pool_share_link');
});
