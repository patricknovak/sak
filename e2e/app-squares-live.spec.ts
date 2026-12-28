import { expect, type Page, test } from './fixtures';
import { cellFor, momentOf, nextScores, seenOf, takerOf, type GridNow } from '../src/lib/squaresLive';

// A squares grid on game day (src/lib/squaresLive.ts, src/components/Squares.tsx): whose square the next score lands on,
// and the moments a member is told about, once. The rules are the database's (_squares_cell and _squares_owner), and the
// made-up game below is read the way pool_game_board sends one.

const SET = { top: [3, 7, 0, 4, 1, 9, 5, 8, 2, 6], side: [0, 4, 7, 1, 3, 8, 2, 6, 9, 5] };
const FOOTBALL = { start: 'kickoff', score: 'points', period: 'quarter' };

test.describe('one score ahead, by the database’s rules', () => {
  test('the square a score names, on a grid of 100 and one of 25', () => {
    // top 17 (a 7, column 1), side 10 (a 0, row 0)
    expect(cellFor(SET, 10, 17, 10)).toBe('sq:0:1');
    expect(cellFor(SET, 5, 17, 10)).toBe('sq:0:0');
    expect(cellFor(SET, 5, 26, 35)).toBe('sq:4:4');
  });
  test('an empty square passes along the row, down, and round to the top', () => {
    const claims = [{ cell: 'sq:0:2', team_id: 1 }, { cell: 'sq:3:0', team_id: 2 }];
    expect(takerOf(claims, 10, 'sq:0:2')?.team_id).toBe(1);
    expect(takerOf(claims, 10, 'sq:0:3')?.team_id).toBe(2);
    expect(takerOf(claims, 10, 'sq:9:9')?.team_id).toBe(1);
    expect(takerOf([], 10, 'sq:0:0')).toBeNull();
  });
  test('each sport’s next score, and none for basketball', () => {
    const claims = [{ cell: 'sq:0:0', team_id: 1 }];
    expect(nextScores(SET, 10, claims, FOOTBALL, 7, 0).map((x) => `${x.club} ${x.top}-${x.side}`)).toEqual(['top 10-0', 'top 14-0', 'side 7-3', 'side 7-7']);
    expect(nextScores(SET, 10, claims, { start: 'puck drop', score: 'goals', period: 'period' }, 2, 1)).toHaveLength(2);
    expect(nextScores(SET, 10, claims, { start: 'tip-off', score: 'points', period: 'quarter' }, 88, 90)).toHaveLength(0);
  });
  test('a moment is told once, and an old grid throws no party', () => {
    const at = new Date().toISOString(), old = new Date(Date.now() - 3 * 864e5).toISOString();
    const grid = (x: Partial<GridNow>): GridNow => ({ drawnAt: at, pays: [], lead: false, ...x });
    const paid = grid({ pays: [{ key: '1:1', coins: 20, mine: true, at }] });
    expect(momentOf(null, grid({}), false)).toEqual({ kind: 'draw' });
    expect(momentOf(seenOf(grid({})), grid({}), true)).toBeNull();
    expect(momentOf(seenOf(grid({})), grid({ lead: true }), true)).toEqual({ kind: 'lead' });
    expect(momentOf(seenOf(grid({})), grid({ lead: true }), false)).toBeNull();
    expect(momentOf(seenOf(grid({})), paid, true)).toEqual({ kind: 'won', coins: 20, keys: ['1:1'] });
    expect(momentOf(seenOf(paid), paid, true)).toBeNull();
    expect(momentOf(null, grid({ drawnAt: old, pays: [{ key: '1:0', coins: 40, mine: true, at: old }] }), false)).toBeNull();
    // someone else's square is their moment
    expect(momentOf(seenOf(grid({})), grid({ pays: [{ key: '1:1', coins: 20, mine: false, at }] }), true)).toBeNull();
  });
});

const USER = { id: 'e2e-squares-user', aud: 'authenticated', role: 'authenticated', email: 'alex@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };
const seat = (id: number, name: string, emoji: string, color: string) => ({ id, name, abbrev: name.slice(0, 3).toUpperCase(), gm_name: name, login_email: id === 1 ? USER.email : null, user_id: id === 1 ? USER.id : `other-${id}`, color, emoji, is_commish: false, auto_lineup: false, autodraft: false, keepers_submitted: false, auto_mode: 'off', auto_basis: 'proj', role: 'gm', perms: {}, tv: {}, league_id: 5 });
const TEAMS = [seat(1, 'Alex', '🦊', '#fb7185'), seat(2, 'Sam', '🐻', '#4cc3ff'), seat(3, 'Jo', '🦉', '#a78bfa'), seat(4, 'Priya', '🐯', '#34d399')];
const json = (data: unknown) => { const n = Array.isArray(data) ? data.length : 1; return { status: 200, contentType: 'application/json', headers: { 'content-range': `0-${Math.max(n - 1, 0)}/${n}` }, body: JSON.stringify(data) }; };

// seven squares apart are the same friend's: a grid of 100 shared out among four people
const claims = Array.from({ length: 100 }, (_, i) => ({ cell: `sq:${Math.floor(i / 10)}:${i % 10}`, team_id: [1, 2, 3, 4][(i * 7 + Math.floor(i / 10)) % 4] }));
const ownerAt = (top: number, side: number) => takerOf(claims, 10, cellFor(SET, 10, top, side))!;
type Pay = { game_no: number; point: number; top_runs: number; side_runs: number; cell: string; paid_cell: string; team_id: number; coins: number; at: string };
function board(top: number, side: number, pays: Pay[] = []) {
  const cell = cellFor(SET, 10, top, side), o = ownerAt(top, side);
  return { id: 9, kind: 'squares', title: 'Sunday squares', status: 'open', winners: null, competition: 'nfl-test', competition_name: 'Test Football', me: 1, rules: { from_round: 1 }, rounds: [], table: TEAMS.map((t) => ({ team_id: t.id, points: 0, possible: 0, right: 0, exact: 0, picked: 25, tiebreak: null })),
    squares: { series: { id: 1, label: 'The big game', short: 'BG', best_of: 1, state: 'live', starts_at: new Date(Date.now() - 36e5).toISOString(), tbd: false, winner: null, top_wins: 0, side_wins: 0 },
      top: { id: 11, name: 'Harbour Herons', short: 'HAR', logo: null, color: '#0ea5e9' }, side: { id: 12, name: 'Valley Foxes', short: 'VAL', logo: null, color: '#f97316' },
      size: 10, cost: 1, cap: 0, pay_when: 'quarters', digits: 'once', points: [1, 2, 3, 0], weights: [20, 20, 20, 40], words: FOOTBALL, locks_at: new Date(Date.now() - 36e5).toISOString(), locked: true, claimed: 100, pot: 100, claims,
      draw: { seed: 'made-up', at: new Date(Date.now() - 36e5).toISOString(), why: 'full', sets: [SET] },
      games: [{ fixture: 1, game_no: 1, state: 'live', kickoff: new Date(Date.now() - 36e5).toISOString(), top_home: true, top_runs: top, side_runs: side, detail: null, innings: [{ n: 1, top, side }], now: { cell, to: o.cell, team_id: o.team_id } }],
      pays, paid: 0 } };
}

async function open(page: Page, first: unknown, path = '/picks?g=9') {
  let now = first;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((s) => {
    // inside the app's shell with no phone behind it, Capacitor's haptics fall back to the browser's own buzz: keep each one
    const w = window as unknown as Record<string, unknown>;
    const felt: number[][] = []; w.felt = felt;
    Object.defineProperty(navigator, 'vibrate', { value: (p: number | number[]) => { felt.push([p].flat()); return true; } });
    w.CapacitorCustomPlatform = { name: 'ios', plugins: {} };
    w.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' };
    localStorage.setItem('sak-remember', '1'); localStorage.setItem('sp_analytics_consent', 'denied'); localStorage.setItem('sp_ads_consent', 'denied');
    localStorage.setItem('sak-auth', JSON.stringify(s));
  }, { access_token: 'a', refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: USER });
  await page.route('https://app.superpoolsai.com/api/**', (route) => route.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const u = route.request().url(), table = (u.split('/rest/v1/')[1] ?? '').split('?')[0];
    if (u.includes('/auth/v1/user')) return route.fulfill(json(USER));
    if (u.includes('/auth/v1/') || u.includes('/functions/v1/')) return route.fulfill(json({}));
    if (table === 'rpc/pool_games_list') return route.fulfill(json([{ id: 9, kind: 'squares', title: 'Sunday squares', status: 'open', competition: 'nfl-test', to_pick: 0, next_lock: null, drawn: true }]));
    if (table === 'rpc/pool_game_board') return route.fulfill(json(now));
    if (table.startsWith('rpc/')) return route.fulfill(json(null));
    if (table === 'teams') return route.fulfill(json(TEAMS));
    if (table === 'leagues') return route.fulfill(json({ brand: { name: 'Test Pool', short: 'Test', colors: { gold: '#f7c548' } }, short_name: 'Test', sport: 'nfl', kind: 'predict', slug: 'test-pool' }));
    if (table === 'league') return route.fulfill(json({ league_id: 5, id: 5, name: 'Test Pool', season: '2026', phase: 'season', format: 'season', features: {} }));
    if (table === 'draft_state') return route.fulfill(json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null }));
    return route.fulfill(json([]));
  });
  await page.goto(`./#${path}`);
  // the phone is put down and picked up again: the page reads the grid afresh
  return async (next: unknown) => { now = next; await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); };
}
const felt = (page: Page) => page.evaluate(() => (window as unknown as { felt: number[][] }).felt.length);

// a score with a square of mine one play away but not in front, and the play that gets there
const SCORES = Array.from({ length: 40 }, (_, t) => Array.from({ length: 40 }, (_, s) => [t, s])).flat();
const [T, S] = SCORES.find(([t, s]) => ownerAt(t, s).team_id !== 1 && ownerAt(t + 3, s).team_id === 1 && ownerAt(t, s + 7).team_id !== 1)!;

test('game day on a phone: one score away, in front, then the coins', async ({ page }) => {
  const read = await open(page, board(T, S));
  const away = page.getByRole('region', { name: 'One score away' });
  await expect(away).toBeVisible({ timeout: 30_000 });
  await expect(away.getByText('HAR field goal: that’s your square.')).toBeVisible();
  await expect(away.getByText('You', { exact: true }).first()).toBeVisible();
  // the first look at a drawn grid: the digits turn over, and the squares are read out by their numbers
  await expect(page.getByRole('status').getByText('The digits are in')).toBeVisible();
  await expect(page.locator('.digit-in')).toHaveCount(20);
  await expect.poll(() => felt(page)).toBe(1);
  if (process.env.SHOT) { await page.waitForTimeout(900); await page.screenshot({ path: `${process.env.SHOT}-draw.png` }); }
  await page.getByRole('button', { name: 'Put this away' }).click();
  await page.waitForTimeout(400);
  if (process.env.SHOT) { await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.SHOT}-away.png` }); }

  await read(board(T + 3, S));
  await expect(page.getByRole('status').getByText('Your square is in front')).toBeVisible();
  await expect.poll(() => felt(page)).toBe(2);
  if (process.env.SHOT) { await page.waitForTimeout(600); await page.screenshot({ path: `${process.env.SHOT}-lead.png` }); }

  // haptic() drops a second thump within a fifth of a second, and a real quarter is never that close behind a score
  await page.waitForTimeout(400);
  const cell = ownerAt(T + 3, S).cell;
  const won = board(T + 3, S, [{ game_no: 1, point: 1, top_runs: T + 3, side_runs: S, cell, paid_cell: cell, team_id: 1, coins: 20, at: new Date().toISOString() }]);
  await read(won);
  const card = page.getByRole('status');
  await expect(card.getByText('Your square hit')).toBeVisible();
  await expect(card.getByText(/\+20/)).toBeVisible();
  await expect.poll(() => felt(page)).toBe(3);
  if (process.env.SHOT) { await page.waitForTimeout(700); await page.screenshot({ path: `${process.env.SHOT}-won.png` }); }
  // the picture for the group chat is drawn on the phone
  await card.getByRole('button', { name: 'Share it' }).click();
  const img = page.locator('img[src^="blob:"]').first();
  await expect(img).toBeVisible();
  expect(await img.evaluate((el: HTMLImageElement) => el.decode().then(() => [el.naturalWidth, el.naturalHeight]))).toEqual([1080, 1350]);
  if (process.env.SHOT) {
    const b64 = await img.evaluate(async (el: HTMLImageElement) => { const b = await (await fetch(el.src)).blob(); return new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.readAsDataURL(b); }); });
    (await import('node:fs')).writeFileSync(`${process.env.SHOT}-card.png`, Buffer.from(b64, 'base64'));
  }

  // told once: the page opened again on the same grid says nothing
  await page.reload();
  await expect(page.getByRole('region', { name: 'One score away' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Your square hit')).toHaveCount(0);
});

test('a win already told is not told again off the older board the phone kept', async ({ page }) => {
  const read = await open(page, board(T + 3, S));
  await expect(page.getByRole('region', { name: 'One score away' })).toBeVisible({ timeout: 30_000 });
  // this board is the one the phone keeps (a copy is written a second or so after the last change)
  await page.waitForTimeout(1800);
  const cell = ownerAt(T + 3, S).cell;
  await read(board(T + 3, S, [{ game_no: 1, point: 1, top_runs: T + 3, side_runs: S, cell, paid_cell: cell, team_id: 1, coins: 20, at: new Date().toISOString() }]));
  await expect(page.getByText('Your square hit')).toBeVisible();
  // the app is closed within the second, so it opens on the board from before the win, and reads the new one behind it
  await page.reload();
  const paid = page.getByText('+20');
  await expect(paid.first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);
  await expect(page.getByText('Your square hit')).toHaveCount(0);
});

test('the page never scrolls sideways at 390 px with the game on', async ({ page }) => {
  await open(page, board(T, S));
  await expect(page.getByRole('region', { name: 'One score away' })).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('the pool’s home says where my square stands while the game is on', async ({ page }) => {
  const read = await open(page, board(T, S), '/');
  const card = page.getByRole('link', { name: /Sunday squares/ });
  await expect(card.getByText('HAR field goal and it’s yours')).toBeVisible({ timeout: 30_000 });
  if (process.env.SHOT) { await card.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOT}-home.png` }); }
  await read(board(T + 3, S));
  await expect(card.getByText('Your square is in front')).toBeVisible();
  // between games it reads as it did
  const over = board(T, S);
  await read({ ...over, squares: { ...over.squares, games: [{ ...over.squares.games[0], state: 'final', now: null }] } });
  await expect(card.getByText('Digits drawn: follow the games')).toBeVisible();
});
