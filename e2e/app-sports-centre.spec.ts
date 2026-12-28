import { expect, type Page, test } from './fixtures';

// The Sports centre (#/sports, docs/DEVELOPMENT.md §9.143): a game opens on its own page, a club can be followed and
// then leads My sports, a football board says which day each game is on, and a golf leaderboard draws. ESPN's answers
// are stand-ins in the shapes nhl-hub sends.
const USER = { id: 'e2e-sports-user', aud: 'authenticated', role: 'authenticated', email: 'host@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };
const json = (data: unknown) => { const n = Array.isArray(data) ? data.length : 1; return { status: 200, contentType: 'application/json', headers: { 'content-range': `0-${Math.max(n - 1, 0)}/${n}` }, body: JSON.stringify(data) }; };
const NOW = new Date('2026-12-28T03:30:00Z'); // a Sunday night in the East
const side = (id: string, abbrev: string, short: string, color: string, score: string | null, winner = false, more = {}) => ({ id, abbrev, name: `${short} Club`, short, logo: null, color, score, winner, record: '10-5', rank: null, lines: score ? ['7', '3', '7', '3'] : [], star: null, ...more });
const game = (id: string, at: string, state: string, detail: string, away: unknown, home: unknown, more = {}) => ({ id, at, state, detail, clock: null, period: 4, postponed: false, away, home, venue: 'The Stadium', city: 'Town', tv: ['NBC'], note: null, odds: null, situation: null, link: null, moments: [], recap: null, ...more });
const DAL = side('6', 'DAL', 'Cowboys', '#002a5c', '17'), JAX = side('30', 'JAX', 'Jaguars', '#006778', '20');
const BOARDS: Record<string, unknown[]> = {
  'football/nfl': [game('11', '2026-12-28T01:20Z', 'in', '4:10 - 4th', DAL, JAX, { situation: '2nd & 7 at DAL 34' }), game('12', '2026-12-27T18:00Z', 'post', 'Final', side('12', 'KC', 'Chiefs', '#e31837', '27', true), side('2', 'BUF', 'Bills', '#00338d', '20'), { recap: 'Mahomes throws for three as the Chiefs hold off Buffalo' }), game('13', '2026-12-29T01:15Z', 'pre', '12/28 - 8:15 PM EST', side('8', 'DET', 'Lions', '#0076b6', null), side('25', 'SF', '49ers', '#aa0000', null))],
  'soccer/eng.1': [game('21', '2026-12-27T17:30Z', 'post', 'FT', side('360', 'MUN', 'Man United', '#da020e', '2', true), side('393', 'NFO', 'Forest', '#c8102e', '0'), { moments: [{ clock: "31'", who: 'M. Rashford', home: false, kind: 'goal' }, { clock: "78'", who: 'M. Rashford', home: false, kind: 'pen' }] })],
};
const LINE = Array.from({ length: 60 }, (_, i) => Math.round(50 + 22 * Math.sin(i / 7) + i / 4));
const GAME = { id: '11', state: 'in', detail: '4:10 - 4th', clock: '4:10', period: 4, start: '2026-12-28T01:20Z', at: NOW.toISOString(), away: { ...DAL, shootout: null }, home: { ...JAX, shootout: null }, venue: 'EverBank Stadium', city: 'Jacksonville', attendance: 67814, weather: 'Clear, 58°F', tv: ['NBC'], note: 'Sunday Night Football',
  recap: { headline: 'Cowboys and Jaguars trade scores into the fourth', text: 'A late drive decides it.', image: null, link: 'https://www.espn.com/x' }, clips: ['v', 'w', 'x', 'y'].map((k) => ({ headline: 'Lawrence finds the corner', image: null, secs: 42, link: `https://www.espn.com/${k}` })),
  stats: [{ label: 'Total yards', away: '311', home: '342' }, { label: 'Third downs', away: '5-12', home: '6-11' }, { label: 'Turnovers', away: '1', home: '0' }, { label: 'Possession', away: '27:10', home: '28:40' }],
  leaders: [{ cat: 'Passing Yards', away: { name: 'D. Prescott', line: '21/33, 241 YDS, 2 TD', headshot: null }, home: { name: 'T. Lawrence', line: '24/35, 266 YDS, 2 TD', headshot: null } }],
  scoring: [{ when: 'Q1 9:01', text: 'Brandon Aubrey 48 Yd Field Goal', home: false, score: '3-0', tag: 'FG' }, { when: 'Q2 2:14', text: 'Brian Thomas Jr. 22 Yd pass from Trevor Lawrence (Cam Little Kick)', home: true, score: '10-7', tag: 'TD' }],
  recent: [{ when: 'Q4 4:10', text: 'J. Williams up the middle for 3 yards' }, { when: 'Q4 4:48', text: 'D. Prescott pass complete to C. Lamb for 12 yards' }],
  box: [{ home: false, groups: [{ name: 'Passing', cols: ['C/ATT', 'YDS', 'AVG', 'TD', 'INT', 'SACKS', 'QBR', 'RTG'], rows: [{ name: 'D. Prescott', pos: 'QB', cells: ['21/33', '241', '7.3', '2', '1', '2-14', '61.0', '95.1'], bench: false }], totals: ['21/33', '241', '7.3', '2', '1', '2-14', '', '95.1'] }] }], lineups: [], chance: { home: 71, line: LINE },
  form: [{ home: false, games: [{ won: 'W', opp: 'NYG', score: '24-10', at: null, away: true }, { won: 'L', opp: 'PHI', score: '31-20', at: null, away: false }] }], meetings: null, out: [{ home: true, rows: [{ name: 'Travis Hunter', pos: 'WR', status: 'Out', part: 'Knee' }] }], odds: null, link: 'https://www.espn.com/g' };
const cg = (id: string, at: string, state: string, us: string | null, them: string | null, won: string | null, opp: string) => ({ id, at, state, detail: state === 'post' ? 'Final' : '', home: true, opp: { id: '9', abbrev: opp.slice(0, 3).toUpperCase(), name: opp, logo: null, color: '#203731' }, us, them, won, tv: ['FOX'] });
const CLUB = { club: { id: '12', abbrev: 'KC', name: 'Chiefs Club', short: 'Chiefs', logo: null, color: '#e31837', record: '11-4', standing: '1st in AFC West', venue: null }, games: [cg('12', '2026-12-27T18:00Z', 'post', '27', '20', 'W', 'Bills'), cg('31', '2027-01-03T18:00Z', 'pre', null, null, null, 'Raiders')],
  roster: [{ name: 'offense', rows: [{ id: '1', name: 'Patrick Mahomes', num: '15', pos: 'QB', age: 31, headshot: null, hurt: null }] }], news: [], injuries: [{ name: 'A Tackle', pos: 'OT', status: 'Questionable', part: 'Ankle', back: '2027-01-03', note: null }], at: NOW.toISOString() };
const GOLF = { events: [{ id: '1', name: 'The Winter Open', at: '2026-12-24T12:00Z', end: '2026-12-27T23:00Z', state: 'post', detail: 'Final', venue: 'Pebble', city: 'Monterey', tv: [], link: null, parts: [{ title: 'Leaderboard', at: null, state: 'post', detail: 'Final', cols: ['R1', 'R2', 'R3', 'R4'], rows: [['1', 'Casey North', '-18'], ['T2', 'Sam West', '-15'], ['T2', 'Lee South', '-15']].map(([pos, name, value], i) => ({ pos, name, flag: null, sub: null, value, cells: ['66', '68', '69', '67'], winner: i === 0 })), matches: [] }] }], calendar: [{ name: 'The Sentry', at: '2027-01-07T12:00Z', end: '2027-01-10T23:00Z' }], at: NOW.toISOString() };
const row = (id: string, short: string, cells: string[]) => ({ id, abbrev: short.slice(0, 3).toUpperCase(), name: `${short} Club`, short, logo: null, color: '#041e42', seed: null, cells, note: null });
const NHL_ROWS = [row('1', 'Hurricanes', ['37', '28', '6', '3', '59', '+41', 'W1', '8-1-1', '15-2-1', '13-4-2']), row('2', 'Devils', ['41', '27', '12', '2', '56', '+20', 'L3', '5-4-1', '14-5-1', '13-7-1'])];
const TABLE = { season: '2026-27', cols: ['GP', 'W', 'L', 'OTL', 'Pts', 'Diff', 'Strk', 'L10', 'Home', 'Away'], groups: [{ name: 'Eastern Conference', rows: NHL_ROWS }], divisions: [{ name: 'Metropolitan', rows: NHL_ROWS }], overall: [{ name: 'Whole league', rows: NHL_ROWS }], at: NOW.toISOString() };
const NEWS = { items: [{ id: '1', headline: 'Chiefs lock up the top seed', blurb: 'Kansas City has the bye.', image: null, link: 'https://www.espn.com/a', at: '2026-12-28T02:00Z', premium: false, tags: ['Chiefs Club'], video: false, game: null }, { id: '2', headline: 'Mahomes throws for three', blurb: 'A recap.', image: null, link: 'https://www.espn.com/b', at: '2026-12-28T01:00Z', premium: false, tags: [], video: true, game: '12' }], at: NOW.toISOString() };

async function open(page: Page, follow: string[], width = 390) {
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize({ width, height: 844 });
  const session = { access_token: 'a', refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(NOW.getTime() / 1000) + 3600, token_type: 'bearer', user: USER };
  await page.addInitScript(([s, f]) => {
    localStorage.setItem('sak-remember', '1');
    localStorage.setItem('sak-auth', JSON.stringify(s));
    localStorage.setItem('sp_analytics_consent', 'denied');
    localStorage.setItem('sp_ads_consent', 'denied');
    if (!localStorage.getItem('sp_sports_follow')) localStorage.setItem('sp_sports_follow', JSON.stringify(f));
  }, [session, follow] as const);
  await page.routeWebSocket(/realtime/, () => {});
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const u = new URL(route.request().url());
    const table = (u.pathname.split('/rest/v1/')[1] ?? '');
    if (u.pathname.endsWith('/auth/v1/user')) return route.fulfill(json(USER));
    if (u.pathname.endsWith('/nhl-hub')) {
      const task = u.searchParams.get('task'), sport = u.searchParams.get('sport') ?? '';
      if (task === 'sport-scores') return route.fulfill(json({ league: null, day: null, calendar: [], weeks: sport === 'football/nfl' ? [{ key: '2026-2-15', label: 'Week 15', from: '2026-12-16', to: '2026-12-22' }, { key: '2026-2-16', label: 'Week 16', from: '2026-12-23', to: '2026-12-29' }, { key: '2026-2-17', label: 'Week 17', from: '2026-12-30', to: '2027-01-05' }] : [], games: BOARDS[sport] ?? [], at: NOW.toISOString() }));
      if (task === 'sport-game') return route.fulfill(json(GAME));
      if (task === 'sport-team') return route.fulfill(json(CLUB));
      if (task === 'sport-event') return route.fulfill(json(GOLF));
      if (task === 'sport-news') return route.fulfill(json(sport === 'football/nfl' ? NEWS : { items: [] }));
      if (task === 'sport-standings') return route.fulfill(json(TABLE));
      if (task === 'sport-teams') return route.fulfill(json({ teams: [{ id: '12', abbrev: 'KC', name: 'Chiefs Club', short: 'Chiefs', logo: null, color: '#e31837' }, { id: '2', abbrev: 'BUF', name: 'Bills Club', short: 'Bills', logo: null, color: '#00338d' }] }));
    }
    if (u.pathname.includes('/auth/v1/') || u.pathname.includes('/functions/v1/')) return route.fulfill(json({}));
    if (table.startsWith('rpc/')) return route.fulfill(json(/rows|list|leaders|competitions|rounds|feed/.test(table) ? [] : null));
    if (table === 'teams') return route.fulfill(json([{ id: 1, name: 'Alex', abbrev: 'ALE', gm_name: 'Alex', login_email: USER.email, user_id: USER.id, color: '#fb7185', emoji: '⭐', role: 'gm', is_commish: true, tv: null, joined_season: 2026 }]));
    if (table === 'leagues') return route.fulfill(json({ brand: { name: 'Test Pool', short: 'Test', colors: { gold: '#f7c548' } }, short_name: 'Test', sport: 'nhl', kind: 'predict', slug: 'test-pool' }));
    if (table === 'league') return route.fulfill(json({ league_id: 5, id: 5, name: 'Test Pool', season: '2026', phase: 'season', format: 'season', features: {} }));
    if (table === 'draft_state') return route.fulfill(json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null }));
    return route.fulfill(json([]));
  });
}
const shot = async (page: Page, name: string, fullPage = true) => { if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${name}.png`, fullPage }); };
// the page clips what runs past its edge, so its scroll width never tells: how far any block outside a sideways row does
const wide = (page: Page) => page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('main section, main .card')].filter((e) => !e.parentElement?.closest('.scroll-x, .overflow-x-auto')).map((e) => Math.round(e.getBoundingClientRect().right - document.documentElement.clientWidth))));

test('a football board names its days, and a game opens on its own page', async ({ page }) => {
  await open(page, ['nfl']);
  await page.goto('./#/sports/nfl');
  await expect(page.getByText('2nd & 7 at DAL 34')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Week 16' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Tomorrow' })).toBeVisible();
  await expect(page.getByText('Mahomes throws for three as')).toBeVisible();
  await shot(page, 'week');
  await page.getByRole('link', { name: /Cowboys/ }).first().click();
  await expect(page.getByText('J. Williams up the middle')).toBeVisible();
  await expect(page.getByText('JAX 71%')).toBeVisible();
  expect(await wide(page)).toBeLessThanOrEqual(0);
  await shot(page, 'game');
  await page.getByRole('tab', { name: 'Box score' }).click();
  await expect(page.getByText('21/33').first()).toBeVisible();
  await shot(page, 'box');
});

test('a club followed leads My sports, and its stories have their own filter', async ({ page }) => {
  await open(page, ['nfl', 'epl', 'pga']);
  await page.goto('./#/sports/nfl?tab=clubs');
  await page.getByRole('button', { name: 'Follow Chiefs Club' }).click({ timeout: 30_000 });
  await shot(page, 'clubs');
  await page.getByRole('link', { name: 'My sports' }).click();
  await expect(page.getByRole('heading', { name: 'Your clubs' })).toBeVisible();
  await expect(page.getByText('at Raiders').or(page.getByText('v Raiders'))).toBeVisible();
  await expect(page.getByText("M. Rashford 31', 78' (pen)")).toBeVisible();
  // soccer names the home side first, football the visitors
  await expect(page.getByRole('link', { name: /Forest.*Man United/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Cowboys.*Jaguars/ })).toBeVisible();
  await expect(page.getByText('The Winter Open')).toBeVisible();
  await page.getByRole('button', { name: 'Your clubs · 1' }).click();
  await expect(page.getByText('Chiefs lock up the top seed')).toBeVisible();
  await expect(page.getByRole('link', { name: /Game page/ })).toHaveCount(0);
  expect(await wide(page)).toBeLessThanOrEqual(0);
  await shot(page, 'mine');
  await page.getByRole('link', { name: /Chiefs.*11-4/ }).click();
  await expect(page.getByText('1st in AFC West', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Fan zone' })).toHaveAttribute('href', '#/fans/nfl/KC');
  await shot(page, 'club');
});

// every page is dark, and the feeds name the logo drawn for white paper: on the live site the Giants were navy letters on
// navy (28 December 2026). The Lions here have both drawings, the Giants only the plain one, the Chiefs neither
test('a club’s logo is the one drawn for a dark page, then the plain one, then our own crest', async ({ page }) => {
  await open(page, ['nfl']);
  const at = 'https://a.espncdn.com/i/teamlogos/nfl';
  const dot = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await page.route(/nhl-hub\?.*task=sport-teams/, (route) => route.fulfill(json({ teams: [['8', 'DET', 'Lions'], ['19', 'NYG', 'Giants'], ['12', 'KC', 'Chiefs']].map(([id, abbrev, short]) => ({ id, abbrev, name: `${short} Club`, short, logo: `${at}/500/${abbrev.toLowerCase()}.png`, color: null })) })));
  await page.route('https://a.espncdn.com/**', (route) => (/det\.png$|\/500\/nyg\.png$/.test(route.request().url()) ? route.fulfill({ status: 200, contentType: 'image/png', body: dot }) : route.fulfill({ status: 404, body: '' })));
  await page.goto('./#/sports/nfl?tab=clubs');
  await expect(page.locator(`img[src="${at}/500-dark/det.png"]`)).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(`img[src="${at}/500/nyg.png"]`)).toBeVisible();
  await expect(page.locator('img[data-crest="KC"]')).toBeVisible();
});

test('hockey’s table has points, by division too; golf has a leaderboard', async ({ page }) => {
  await open(page, ['nhl', 'pga'], 360);
  await page.goto('./#/sports/nhl?tab=standings');
  await expect(page.getByText('Eastern Conference')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('columnheader', { name: 'OTL' })).toBeVisible();
  await page.getByRole('button', { name: 'Division' }).click();
  await expect(page.getByText('Metropolitan')).toBeVisible();
  expect(await wide(page)).toBeLessThanOrEqual(0);
  await shot(page, 'table');
  await page.goto('./#/sports/pga');
  await expect(page.getByText('Casey North')).toBeVisible();
  await expect(page.getByText('The Sentry')).toBeVisible();
  await shot(page, 'golf');
});

test('on a wide screen the board and a game use the room', async ({ page }) => {
  test.skip(!process.env.SHOT, 'pictures only');
  await open(page, ['nfl', 'epl', 'pga'], 1280);
  await page.goto('./#/sports');
  await expect(page.getByText('2nd & 7 at DAL 34')).toBeVisible({ timeout: 30_000 });
  await shot(page, 'mine-1280');
  await page.goto('./#/sports/nfl/game/11');
  await expect(page.getByText('JAX 71%')).toBeVisible();
  await shot(page, 'game-1280');
});

test('a page whose feed can’t be reached says so, and asks again when told to', async ({ page }) => {
  await open(page, ['nfl']);
  let down = true;
  await page.route(/\/functions\/v1\/nhl-hub/, (route) => (down ? route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"down"}' }) : route.fallback()));
  await page.goto('./#/sports/nfl');
  await expect(page.getByText('Couldn’t reach ESPN').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Loading…')).toHaveCount(0);
  down = false;
  await page.getByRole('button', { name: /Refresh/ }).first().click();
  await expect(page.getByText('2nd & 7 at DAL 34')).toBeVisible();
  await expect(page.getByText('Couldn’t reach ESPN')).toHaveCount(0);
});
