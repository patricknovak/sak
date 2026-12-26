import { expect, type Page, test } from './fixtures';

// The NHL closed its statistics reports in December 2026 (docs/DEVELOPMENT.md §9.138). What a page can't have a number
// for it doesn't draw, and says nothing false about: no "NaN", no empty boards, no zero for a figure nobody publishes.
const USER = { id: 'e2e-reports-user', aud: 'authenticated', role: 'authenticated', email: 'host@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };
const json = (data: unknown, status = 200) => { const n = Array.isArray(data) ? data.length : 1; return { status, contentType: 'application/json', headers: { 'content-range': `0-${Math.max(n - 1, 0)}/${n}` }, body: JSON.stringify(data) }; };
const DIVS: [conf: string, div: string, clubs: string][] = [['W', 'P', 'EDM VAN CGY SEA VGK LAK ANA SJS'], ['W', 'C', 'COL DAL MIN WPG STL NSH UTA CHI'], ['E', 'A', 'TOR BOS TBL FLA OTT MTL DET BUF'], ['E', 'M', 'CAR NJD NYR WSH NYI PIT PHI CBJ']];
const TABLE = DIVS.flatMap(([conf, div, clubs]) => clubs.split(' ').map((abbrev, i) => ({ abbrev, name: abbrev, conf, div, divName: div, gp: 30, w: 20 - i, l: 8 + i, otl: 2, pts: 42 - 2 * i, ptsPct: 0.7 - i * 0.03, gd: 20 - i * 5, rw: 15 - i, l10: '6-3-1', streak: 'W1' })));
const SKATER = (id: number, name: string, g: number, a: number) => ({ id, name, pos: 'C', gp: 30, g, a, pts: g + a, pm: 5, pim: 4, ppg: 3, sog: 90, pct: 0.12, toi: 1200, fo: 0.5, headshot: null });
const usage = (id: number) => ({ id, ev: null, pp: null, sh: null, shifts: null, sat: null, satRel: null, zs: null, pdo: null, p60: null, toi5: null, hits: 30, blocks: 10, career: null });
// a club's fan zone as nhl-hub builds it without the reports: the table's goals and our box scores' shots, and no more
const FAN = { abbrev: 'EDM', name: 'Edmonton Oilers', season: 20262027, prevSeason: 20252026, reports: false, standing: { ...TABLE[0], divRank: 1, confRank: 1, leagueRank: 1, wildRank: 0, div: 'Pacific', home: '10-4-1', road: '10-4-1' },
  league: TABLE.map((t, i) => ({ abbrev: t.abbrev, name: t.name, gp: 30, w: t.w, l: t.l, otl: 2, pts: t.pts, ptsPct: t.ptsPct, gf: 3.6 - i * 0.03, ga: 2.6 + i * 0.03, rw: 12, shw: 1, sf: 30 - i * 0.2, sa: 28 })), leaguePrev: [],
  skaters: [SKATER(21, 'Casey Northwind', 20, 30), SKATER(23, 'Jamie Quill', 15, 15), SKATER(24, 'Sam Rowe', 8, 12)], goalies: [{ id: 25, name: 'Lee Post', gp: 25, gs: 25, w: 17, l: 6, otl: 2, gaa: 2.5, svp: 0.91, so: 2, headshot: null }], skatersPrev: [], goaliesPrev: [],
  usage: [21, 23, 24].map(usage), roster: [], prospects: [], recent: [], upcoming: [], schedule: [], playoffs: [], news: [], table: TABLE, at: '2026-12-26T12:00:00Z' };
const ALL_TIME = { gp: 82, w: 41, l: 30, t: 0, otl: 11, pts: 93, gf: 280, ga: 270, ptsPct: 0.567, cups: 0, playoffSeasons: 1, seriesW: 0, seriesL: 1, so: 4, first: 20252026 };
const HISTORY = { abbrev: 'EDM', franchise: 25, first: 20252026, seasons: [{ season: 20252026, gp: 82, w: 41, l: 30, t: 0, otl: 11, pts: 93, gf: 280, ga: 270, div: 'Pacific', divRank: 2, confRank: 5, leagueRank: 14, team: 'EDM', po: null }],
  totals: { regular: ALL_TIME, playoffs: ALL_TIME }, captains: [], coaches: [], gms: [], retired: [], vs: [], vsPlayoffs: [], awards: [], firsts: [], steals: [], at: '2026-12-26T12:00:00Z',
  leaders: { points: [], goals: [], assists: [], games: [], poPoints: [], poGoals: [], wins: [], shutouts: [], poWins: [] }, best: { points: [], goals: [], assists: [], wins: [], svp: [] } };
const season = (s: number, o: object = {}) => ({ season: s, team: 'EDM', gp: 80, g: 30, a: 50, pts: 80, pm: 10, ppp: 20, sog: 200, hit: 60, blk: 40, fow: 300, fol: 310, ...o });
const CARD = { bio: { number: 9 }, cached: false, seasons: [season(20262027, { gp: 30, fow: '–', fol: '–' }), season(20252026)], partial: [season(20242025, { hit: null, blk: null, fow: null, fol: null })] };

async function open(page: Page, card: { status: number; body: unknown } = { status: 200, body: CARD }) {
  await page.setViewportSize({ width: 390, height: 844 });
  const session = { access_token: 'a', refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: USER };
  await page.addInitScript((s) => {
    localStorage.setItem('sak-remember', '1');
    localStorage.setItem('sak-auth', JSON.stringify(s));
    localStorage.setItem('sp_analytics_consent', 'denied');
    localStorage.setItem('sp_ads_consent', 'denied');
  }, session);
  await page.routeWebSocket(/realtime/, () => {});
  await page.route('https://app.superpoolsai.com/api/**', (route) => route.fulfill(json({ error: 'not found' }, 404)));
  const rows: Record<string, unknown> = {
    teams: [{ id: 1, name: 'Alex', abbrev: 'ALE', gm_name: 'Alex', login_email: USER.email, user_id: USER.id, color: '#fb7185', emoji: '⭐', role: 'gm', is_commish: true, tv: null, joined_season: 2026 }],
    leagues: { brand: { name: 'Test League', short: 'Test', colors: { gold: '#f7c548' } }, short_name: 'Test', sport: 'nhl', kind: 'fantasy', slug: 'test-league' },
    league: { league_id: 5, id: 5, name: 'Test League', season: '2026', phase: 'season', format: 'season', features: {}, scoring: { skater: { g: 2, a: 1, hit: 0.5 }, goalie: { w: 4 } }, roster: { C: 2, G: 2, BN: 5 } },
    league_players: [{ id: 21, name: 'Casey Northwind', first: 'Casey', last_name: 'Northwind', pos: 'C', elig: ['C'], nhl_team: 'EDM', num: 9, headshot: null, last_fp: 3.5, proj: 300, proj_gp: 82, rank: 1, status: 'active', last_stats: null, injury_note: null, injury_status: null }],
    draft_state: { status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null },
  };
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', (route) => {
    const u = route.request().url(), table = (u.split('/rest/v1/')[1] ?? '').split('?')[0], task = new URL(u).searchParams.get('task');
    if (u.includes('/auth/v1/user')) return route.fulfill(json(USER));
    if (u.includes('/functions/v1/player-info')) return route.fulfill(json(card.body, card.status));
    if (u.includes('/functions/v1/nhl-hub')) return route.fulfill(task === 'fan' ? json(FAN) : task === 'fan-history' ? json(HISTORY) : json({ error: 'nothing here' }, 500));
    if (u.includes('/functions/v1/') || u.includes('/auth/v1/')) return route.fulfill(json({}));
    if (/^rpc\/fan_\w*index/.test(table)) return route.fulfill(json({}));
    if (table.startsWith('rpc/')) return route.fulfill(json(/^rpc\/fan_pulse$/.test(table) ? null : []));
    return route.fulfill(json(rows[table] ?? []));
  });
}
const shot = async (page: Page, name: string) => { if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/closed-${name}.png`, fullPage: true }); };

test('a club’s outlook leaves out the power play and the penalty kill when nobody publishes them', async ({ page }) => {
  await open(page);
  await page.goto('./#/fans/EDM/outlook');
  const table = page.locator('table').filter({ hasText: 'L10' }).first();
  await expect(table).toContainText('VAN', { timeout: 30_000 });
  await shot(page, 'outlook');
  await expect(page.getByText('NaN')).toHaveCount(0);
  await expect(table).not.toContainText('PK');
  await expect(page.getByText(/In December 2026 the NHL stopped publishing/)).toBeVisible();
});

test('a club’s analysis draws only the player columns somebody has a number in', async ({ page }) => {
  await open(page);
  await page.goto('./#/fans/EDM/analysis');
  const table = page.locator('table').filter({ hasText: 'Northwind' }).first();
  await expect(table).toContainText('Pace', { timeout: 30_000 });
  await expect(table).not.toContainText('CF%');
  await expect(page.getByText('NaN')).toHaveCount(0);
});

test('a club’s record books don’t head a board with nobody on it', async ({ page }) => {
  await open(page);
  await page.goto('./#/fans/EDM/history');
  await expect(page.getByText('Records that still stand', { exact: true })).toBeVisible({ timeout: 30_000 });
  await shot(page, 'history');
  await expect(page.getByText('All-time leaders')).toHaveCount(0);
  await expect(page.getByText('The best single seasons')).toHaveCount(0);
});

test('a player’s season without hits and blocks shows dashes and no points total', async ({ page }) => {
  await open(page);
  await page.goto('./#/player/21');
  await page.getByRole('button', { name: 'Career' }).click({ timeout: 30_000 });
  const row = (s: string) => page.locator('tr').filter({ hasText: s }).first();
  await expect(row('2025-26')).toContainText('140');
  await shot(page, 'career');
  await expect(row('2024-25').locator('td')).toHaveText(['2024-25', '—', 'EDM', '80', '30', '50', '80', '10', '20', '200', '–', '–', '–']);
  await expect(page.getByText(/A dash is a figure the NHL no longer publishes/)).toBeVisible();
});

test('a player’s seasons that can’t be read are not called a man with none', async ({ page }) => {
  await open(page, { status: 500, body: { error: 'the NHL is not answering' } });
  await page.goto('./#/player/21');
  await page.getByRole('button', { name: 'Career' }).click({ timeout: 30_000 });
  await expect(page.getByText(/can’t be read right now/)).toBeVisible();
  await expect(page.getByText(/No NHL regular-season stats yet/)).toHaveCount(0);
});
