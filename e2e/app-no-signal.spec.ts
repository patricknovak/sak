import { expect, type Page, test } from './fixtures';
import { liveLine } from './liveLine';
import { fantasy, json, open, PLAYERS, pool, seat, SEATS, USER } from './member';

// The app with no way through to the server (28 December 2026, docs/DEVELOPMENT.md §9.156), with Supabase mocked: it opens
// on what the phone last had, says in plain words what it couldn't read, never that there is nothing there, and picks up
// by itself when the signal is back, with nobody touching it.

const stand = (team_id: number, points: number, rank: number) => ({ team_id, points, today: 0, yesterday: 12.5, last7: 80, games: 120, rank, moves: 3, bench: 40, bench_today: 0, league_id: 5 });
const season = (more: Record<string, unknown> = {}) => ({
  ...fantasy({ phase: 'season' }),
  teams: SEATS.map((t) => ({ ...t, user_id: t.user_id ?? `other-${t.id}`, gm_name: t.gm_name || `GM ${t.id}` })),
  rosters: PLAYERS.slice(0, 24).map((p, i) => ({ player_id: p.id, team_id: (i % 4) + 1, slot: i < 8 ? 'C' : 'BN', acquired: 'draft', acquired_at: '2026-10-01T00:00:00Z', keeper: false, prev_fp: null, pin: null, league_id: 5 })),
  standings: [stand(2, 512.5, 1), stand(1, 498, 2), stand(3, 401.25, 3), stand(4, 388, 4)],
  ...more,
});

// The way through, cut and given back. `knows`: the phone can tell (a tunnel). Without it the phone thinks it is connected
// (an arena's Wi-Fi) and nobody will say when it is over. Asked for after `open`, so it is what answers first.
async function line(page: Page) {
  const at = { down: false, renewed: 0 };
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => !localStorage.getItem('e2e-cut') });
    // a sign-in is good for an hour: this one ran out while the app was closed
    if (localStorage.getItem('e2e-ran-out')) { const s = JSON.parse(localStorage.getItem('sak-auth')!); s.expires_at = Math.floor(Date.now() / 1000) - 7200; localStorage.setItem('sak-auth', JSON.stringify(s)); }
  });
  await page.route(/supabase\.co\/|app\.superpoolsai\.com\/api\//, (route) => {
    if (at.down) return route.abort('internetdisconnected');
    if (!route.request().url().includes('/auth/v1/token')) return route.fallback();
    at.renewed++;
    return route.fulfill(json({ access_token: `b${at.renewed}`, refresh_token: 'r2', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: USER }));
  });
  return {
    at,
    cut: async (knows = true) => { at.down = true; if (knows) await page.evaluate(() => { localStorage.setItem('e2e-cut', '1'); window.dispatchEvent(new Event('offline')); }); },
    back: async () => { at.down = false; await page.evaluate(() => { if (!localStorage.getItem('e2e-cut')) return; localStorage.removeItem('e2e-cut'); window.dispatchEvent(new Event('online')); }); },
  };
}
// how much this phone keeps, once the league's own copy is there: a page's is written a moment sooner, and counts for nothing alone
const kept = (page: Page) => page.evaluate(() => new Promise<number>((done) => {
  const req = indexedDB.open('sp-keep', 1);
  req.onupgradeneeded = () => { req.result.createObjectStore('league'); };
  req.onsuccess = () => { const k = req.result.transaction('league').objectStore('league').getAllKeys(); k.onsuccess = () => done(k.result.some((x) => /^[^:]+:\d+$/.test(String(x))) ? k.result.length : 0); k.onerror = () => done(-1); };
  req.onerror = () => done(-1);
}));

test('opened hours later with no signal, the league is there at once, and comes up to date by itself', async ({ page }) => {
  let points = 512.5;
  await open(page, season({ standings: () => [stand(2, points, 1), stand(1, 498, 2), stand(3, 401.25, 3), stand(4, 388, 4)] }));
  const signal = await line(page);
  await page.goto('./#/');
  await expect(page.getByText('512.5').first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => kept(page), { timeout: 15_000 }).toBeGreaterThan(0);

  // in a tunnel, with a sign-in that has run out: this used to stand on the opening picture for half a minute, then ask
  // the member to sign in
  await signal.cut();
  await page.evaluate(() => localStorage.setItem('e2e-ran-out', '1'));
  await page.reload();
  await expect(page.getByText('512.5').first()).toBeVisible({ timeout: 6000 });
  await expect(page.getByRole('button', { name: /^Offline/ }).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Can’t reach Super Pools' })).toHaveCount(0);
  await expect(page.getByLabel('Password')).toHaveCount(0);

  // out the other side: the sign-in is renewed and the numbers move, with nobody touching anything
  points = 530;
  await signal.back();
  await expect(page.getByText('530.0').first()).toBeVisible({ timeout: 20_000 });
  expect(signal.at.renewed).toBeGreaterThan(0);
  await expect(page.getByText('512.5')).toHaveCount(0);
});

test('a phone whose storage takes its time opens on the league it kept all the same', async ({ page }) => {
  let points = 512.5, wait = 0;
  await open(page, season({ standings: () => [stand(2, points, 1), stand(1, 498, 2), stand(3, 401.25, 3), stand(4, 388, 4)] }));
  await page.addInitScript(() => {
    if (!localStorage.getItem('e2e-slow')) return;
    const real = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...a: Parameters<IDBFactory['open']>) {
      const req = real.apply(this, a), late = { get result() { return req.result; } } as IDBOpenDBRequest;
      req.onsuccess = (e) => setTimeout(() => late.onsuccess?.(e), 1200);
      return late;
    };
  });
  await page.route(/supabase\.co\/rest/, async (route) => { await new Promise((ok) => setTimeout(ok, wait)); await route.fallback(); });
  const signal = await line(page);
  await page.goto('./#/');
  await expect(page.getByText('512.5').first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => kept(page), { timeout: 15_000 }).toBeGreaterThan(0);
  await page.evaluate(() => localStorage.setItem('e2e-slow', '1'));

  // with no signal it is all there is: it was shown the door, with its league in its pocket
  await signal.cut();
  await page.reload();
  await expect(page.getByText('512.5').first()).toBeVisible({ timeout: 6000 });
  await expect(page.getByRole('heading', { name: 'Can’t reach Super Pools' })).toHaveCount(0);

  // and when it is the server that is slower still, its numbers come in behind what was kept
  await signal.back();
  points = 530; wait = 5000;
  await page.reload();
  await expect(page.getByText('512.5').first()).toBeVisible({ timeout: 4000 });
  await expect(page.getByText('530.0').first()).toBeVisible({ timeout: 20_000 });
});

// each page's own read lost for want of a signal: what it says then, what it must never say, and what is there once it is back
const ago = (h: number) => new Date(Date.now() - h * 36e5).toISOString();
const item = (id: number, from_team: number, to_team: number, player_id: number) => ({ id, trade_id: 31, from_team, to_team, player_id, pick_id: null, pickups: null, coins: null });
const FULL = season({
  trades: [{ id: 31, season: '2026-27', from_team: 2, to_team: 3, status: 'proposed', counter_of: null, note: null, review_note: null, created_at: ago(1), responded_at: null, decided_at: null, parties: null, accepted_by: [], trade_items: [item(1, 2, 3, 101), item(2, 3, 2, 102)] }],
  bets: [{ id: 41, creator_team: 3, opponent_team: 2, title: 'Loser wears the jersey', terms: null, kind: 'custom', stake: 'A jersey', amount: null, start_date: null, end_date: null, status: 'accepted', proposed_winner: null, proposed_by: null, winner_team: null, paid: false, coins: 0, created_at: ago(9), accepted_at: ago(8), settled_at: null, subject: null, entry_close: null, result: null, push: false, odds: 1 }],
  proposals: [{ id: 51, title: 'Two more bench spots', body: 'Everyone is hurt.', sponsor_team: 2, cosponsor_team: 3, status: 'open', created_at: ago(30) }],
  proposal_votes: [],
});
const TABLE = { crown: null, games: [{ key: 'game:40', kind: 'pickem', title: 'Sunday pick’em', status: 'open', link: '/picks?g=40', members: 2, crown: true, mine: null, rows: [{ team_id: 1, score: 31, rank: 1, was: 1 }, { team_id: 2, score: 27, rank: 2, was: 2 }] }] };
const POOL = pool([seat(1, 'Theo', 'Theo', 'mine', { is_commish: true }), seat(2, 'Jo', 'Jo', 'taken')]);
const PAGES: { name: string; to: string; in: Record<string, unknown>; calls?: Record<string, unknown>; lost: RegExp; never: RegExp; back: RegExp }[] = [
  { name: 'the trades', to: 'trades', in: FULL, lost: /Couldn’t load the league’s trades just now/, never: /Nothing on the table|No open trades/, back: /Casey WingerB1/ },
  { name: 'the challenges', to: 'bets', in: FULL, lost: /Couldn’t load the challenges just now/, never: /No live (bets|challenges)/, back: /Loser wears the jersey/ },
  { name: 'the rule changes', to: 'league?t=votes', in: FULL, lost: /Couldn’t load the proposals just now/, never: /Nothing has been proposed/, back: /Two more bench spots/ },
  { name: 'a pool’s table', to: 'leaders', in: POOL, calls: { pool_scoreboard: TABLE }, lost: /Couldn’t load the table just now/, never: /Nothing to rank yet/, back: /Sunday pick’em/ },
];
for (const p of PAGES) {
  test(`${p.name}: what couldn’t be read says so, and is there by itself once there is a way through`, async ({ page }) => {
    await open(page, p.in, p.calls);
    const signal = await line(page);
    // straight from another page of the app, so nothing of this one is in hand
    await page.goto('./#/profile');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 });
    // a Wi-Fi with nothing behind it: the phone thinks it is connected, and nobody will say when it is over
    await signal.cut(false);
    await page.evaluate((to) => { location.hash = `#/${to}`; }, p.to);
    await expect(page.getByText(p.lost).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(p.never)).toHaveCount(0);
    await signal.back();
    await expect(page.getByText(p.back).first()).toBeVisible({ timeout: 25_000 });
    await expect(page.getByText(p.lost)).toHaveCount(0);
  });
}

// ---- what is saved whole is never written over what couldn't be read
const DAY = (n: number) => { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' })); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const MINE = [100, 104, 108, 112, 116, 120];
const GAMES = Array.from({ length: 12 }, (_, i) => ({ id: 9000 + i, date: DAY(i), start_utc: `${DAY(i + 1)}T02:00:00Z`, home: 'EDM', away: 'CGY', state: 'FUT', home_score: null, away_score: null, period: null, clock: null }));
const plan = (d: string, slots: Record<number, string>) => MINE.map((id) => ({ team_id: 1, date: d, player_id: id, slot: slots[id] ?? 'BN' }));

test('a day ahead waits until what was saved for it has been read, a move keeps the rest of it, and Undo puts it back', async ({ page }) => {
  // tomorrow has a lineup of its own, unlike today's: A0 sits and I8 starts
  const own = { 100: 'BN', 104: 'C', 108: 'C', 112: 'BN', 116: 'BN', 120: 'BN' };
  await open(page, season({ games: GAMES, lineup_plans: plan(DAY(1), own) }));
  const sent: Record<string, Record<string, string>>[] = [];
  let lost = true;
  await page.route(/rest\/v1\/lineup_plans\b/, (route) => (lost ? route.abort('internetdisconnected') : route.fallback()));
  await page.route(/rpc\/set_lineup_plans/, (route) => { sent.push(route.request().postDataJSON().p_plans); return route.fulfill(json(null)); });
  await page.goto('./#/team');
  await expect(page.getByText('The live lineup')).toBeVisible({ timeout: 30_000 });
  const strip = page.getByRole('button', { pressed: false }).filter({ hasText: new RegExp(`${Number(DAY(1).slice(8))}`) });
  await strip.first().click();

  // it couldn't be read: the day says so, and today's lineup is not passed off as tomorrow's
  await expect(page.getByText('Waiting for what you saved for it')).toBeVisible();
  await expect(page.getByText(/Couldn’t load the lineups you saved just now/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: /Best lineup/ })).toBeDisabled();

  // back by itself, as it was saved
  lost = false;
  await expect(page.getByText('Its own lineup, saved')).toBeVisible({ timeout: 25_000 });

  // one move: I8 out, A0 in. What goes to the server is the whole of tomorrow with that one change
  await page.getByText('Casey WingerA0').last().click();
  const sheet = page.locator('[data-sheet]');
  await sheet.getByRole('button', { name: /Casey WingerI8/ }).first().click();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
  expect(sent).toEqual([{ [DAY(1)]: { ...own, 100: 'C', 108: 'BN' } }]);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toEqual({ [DAY(1)]: own });

  // a stretch set at once: the days after take tomorrow's lineup, and Undo hands each back what it had of its own, or nothing
  await page.getByRole('button', { name: /Daily lineups/ }).first().click();
  await page.getByLabel('Copy to how many days').selectOption('3');
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(page.getByText('Copied to the next 3 days')).toBeVisible();
  expect(sent[2]).toEqual({ [DAY(2)]: own, [DAY(3)]: own, [DAY(4)]: own });
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => sent.length).toBe(4);
  expect(sent[3]).toEqual({ [DAY(2)]: {}, [DAY(3)]: {}, [DAY(4)]: {} });
});

test('the draft queue: a star before it has loaded wipes nothing, and one tapped in a tunnel is saved at the other end', async ({ page }) => {
  // the queue as the server has it, and every write made to it
  let there = [105, 106];
  const wrote: string[] = [];
  await open(page, fantasy());
  await page.route(/rest\/v1\/draft_queue\b/, (route) => {
    const r = route.request(), how = r.method();
    if (how === 'GET') return route.fulfill(json(there.map((player_id, pos) => ({ player_id, pos }))));
    wrote.push(how);
    if (how === 'POST') { const rows = r.postDataJSON() as { player_id: number }[]; there = [...rows.map((x) => x.player_id), ...there.filter((id) => !rows.some((x) => x.player_id === id))]; }
    if (how === 'DELETE') { const keep = /not\.in\.\(([^)]*)\)/.exec(decodeURIComponent(r.url())); there = there.filter((id) => keep?.[1].split(',').includes(String(id))); }
    return route.fulfill(json([]));
  });
  const signal = await line(page);
  // only the queue is lost to begin with: the draft room itself is there
  let queueLost = true;
  await page.route(/rest\/v1\/draft_queue\b/, (route) => (queueLost ? route.abort('internetdisconnected') : route.fallback()));
  await page.goto('./#/draft');
  const star = page.getByRole('button', { name: 'Casey WingerB1 on my queue' }).first();
  await star.click({ timeout: 30_000 });
  await expect(page.getByText('Your queue hasn’t loaded yet. Try again in a moment.')).toBeVisible();
  expect(wrote).toEqual([]);

  // it is there by itself
  queueLost = false;
  await expect(page.getByRole('button', { name: 'Queue (2)' }).first()).toBeVisible({ timeout: 25_000 });

  // in a tunnel: the star stays lit, the member is told, and nothing on the server has been taken away
  await signal.cut();
  await star.click();
  await expect(page.getByText('No signal. Your queue is saved as soon as there is one.')).toBeVisible();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Queue (3)' }).first()).toBeVisible();
  expect(there).toEqual([105, 106]);
  // the other end: saved, in its order, with nothing left out
  await signal.back();
  await expect.poll(() => there, { timeout: 25_000 }).toEqual([105, 106, 101]);
  expect(wrote[0], 'what is new goes in before anything comes out').toBe('POST');
});

// ---- the live line itself (30 December 2026, docs/DEVELOPMENT.md §9.168)
const ON_NOW = { id: 9100, date: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date()), start_utc: new Date(Date.now() - 45 * 60_000).toISOString(), home: 'EDM', away: 'VAN', state: 'LIVE', home_score: 3, away_score: 1, period: '2', clock: '10:36' };
const chip = (page: Page) => page.locator('button[aria-label*="numbers update"], button[aria-label*="live line"], button[aria-label*="update by themselves"]').first();

test('the live line goes out as the member, says Live once the database is listening, and a score then moves with nothing read again', async ({ page }) => {
  // opened hours later: the sign-in this phone holds has run out, and is renewed as the page opens
  await page.addInitScript(() => localStorage.setItem('e2e-ran-out', '1'));
  let read = 0;
  await open(page, season({ games: () => { read++; return [ON_NOW]; } }));
  const signal = await line(page);
  const wire = await liveLine(page, { member: (token) => /^b\d+$/.test(token ?? '') });
  wire.at.waits = true;
  await page.goto('./#/scoreboard');
  const tile = page.locator('[data-game="9100"]').first();
  await expect(tile).toContainText('2nd 10:36', { timeout: 30_000 });
  // the line is asked for, and nobody has answered: nothing says Live
  await expect.poll(() => wire.at.joins.length, { timeout: 15_000 }).toBeGreaterThan(1);
  await expect(chip(page)).toHaveAttribute('aria-label', /^Connecting/);
  wire.answer();
  await expect(chip(page)).toHaveAttribute('aria-label', /^Live\./);
  // every line went out on the sign-in that was renewed, and none was turned down
  expect(signal.at.renewed).toBe(1);
  expect(wire.at.joins.map((j) => [j.token, j.said])).toEqual(wire.at.joins.map(() => ['b1', 'yes']));

  // a goal: the rows come down the line, and the slate isn't asked for
  const before = read;
  expect(wire.tell('games', 'UPDATE', { ...ON_NOW, home_score: 4, clock: '09:58' })).toBe(1);
  await expect(tile).toContainText('2nd 09:58');
  await expect(tile).toContainText('4');
  expect(read).toBe(before);
});

test('a live line the database turns down never says Live, and is on by itself once it is taken', async ({ page }) => {
  await page.addInitScript(() => new MutationObserver(() => { if (document.querySelector('button[aria-label^="Live."]')) document.documentElement.dataset.saidLive = '1'; }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-label'] }));
  await open(page, season({ games: [ON_NOW] }));
  const wire = await liveLine(page);
  wire.at.refuses = true;
  await page.goto('./#/scoreboard');
  const tile = page.locator('[data-game="9100"]').first(), late = page.getByRole('button', { name: /^Not live on this/ });
  await expect(tile).toContainText('2nd 10:36', { timeout: 30_000 });
  await expect(late).toBeVisible({ timeout: 15_000 });
  // asked again, turned down again
  const asked = () => wire.at.joins.filter((j) => j.topic.startsWith('realtime:league-db')).length;
  await expect.poll(asked, { timeout: 15_000 }).toBeGreaterThan(1);
  await expect(chip(page)).not.toHaveAttribute('aria-label', /^(Live|Connecting)/);
  expect(await page.locator('html').getAttribute('data-said-live')).toBeNull();

  wire.at.refuses = false;
  await expect(chip(page)).toHaveAttribute('aria-label', /^Live\./, { timeout: 25_000 });
  await expect(late).toHaveCount(0);
  await expect.poll(() => wire.tell('games', 'UPDATE', { ...ON_NOW, state: 'OFF', home_score: 5, period: '3', clock: '00:00' })).toBe(1);
  await expect(tile).toContainText('Final');
});

test('a pool listens to its own tables and the slate, never to a fantasy league’s', async ({ page }) => {
  await open(page, pool([seat(1, 'Theo', 'Theo', 'mine', { is_commish: true }), seat(2, 'Sam', 'Sam', 'taken')]));
  const wire = await liveLine(page);
  await page.goto('./#/');
  await expect(chip(page)).toHaveAttribute('aria-label', /^Live\./, { timeout: 30_000 });
  const store = wire.at.joins.filter((j) => j.topic.startsWith('realtime:league-db'));
  expect(store.map((j) => j.tables.sort())).toEqual([['games', 'league_rules', 'notifications', 'teams']]);
});

test('a page nobody is looking at lets its live line go after a minute, and comes back up to date on a fresh one', async ({ page }) => {
  await page.clock.install();
  let clock = '10:36', read = 0;
  await open(page, season({ games: () => { read++; return [{ ...ON_NOW, clock }]; } }));
  const wire = await liveLine(page);
  await page.goto('./#/scoreboard');
  const tile = page.locator('[data-game="9100"]').first();
  await expect(chip(page)).toHaveAttribute('aria-label', /^Live\./, { timeout: 30_000 });
  await expect(tile).toContainText('2nd 10:36');
  const look = (at: 'visible' | 'hidden') => page.evaluate((v) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, at);
  const heard = () => wire.tell('games', 'UPDATE', { ...ON_NOW, clock });

  // away for half a minute: the line is kept
  await look('hidden');
  await page.clock.runFor(30_000);
  expect(heard()).toBe(1);
  await look('visible');
  await page.clock.runFor(45_000);
  expect(heard()).toBe(1);

  // away for longer: nobody hears, and what moved meanwhile is read on the way back
  await look('hidden');
  await page.clock.runFor(61_000);
  await expect.poll(heard).toBe(0);
  clock = '04:12';
  const before = read;
  await look('visible');
  await expect(tile).toContainText('2nd 04:12');
  expect(read).toBeGreaterThan(before);
  await expect(chip(page)).toHaveAttribute('aria-label', /^Live\./);
  expect(heard()).toBe(1);
});

// ---- the chat, and what is said in it while the live line is down
const said = (id: number, team_id: number, body: string, more: Record<string, unknown> = {}) => ({ id, league_id: 5, channel: 'general', team_id, body, kind: 'user', meta: null, reply_to: null, deleted: false, edited_at: null, created_at: new Date(Date.now() - (90 - id) * 60_000).toISOString(), ...more });

test('a chat left open shows what was said while the live line was down', async ({ page }) => {
  let posts = [said(1, 2, 'Who has the early game?'), said(2, 3, 'Not me, I am at the rink'), said(3, 2, 'I’ll brng the chips')];
  await open(page, season({ messages: () => [...posts].reverse() }));
  const live = await liveLine(page);
  await page.goto('./#/chat');
  await expect(page.getByText('I’ll brng the chips')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1000);
  // the phone sleeps, or goes through a tunnel: two are posted, one is put right, and none of it comes down the line
  live.drop();
  posts = [posts[0], posts[1], { ...posts[2], body: 'I’ll bring the chips', edited_at: new Date().toISOString() }, said(4, 3, 'Goal, and it is a beauty'), said(5, 2, 'Of course it is')];
  await page.waitForTimeout(1500);
  await expect(page.getByText('Of course it is')).toHaveCount(0);
  live.back();
  await expect(page.getByText('Of course it is')).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText('Goal, and it is a beauty')).toBeVisible();
  await expect(page.getByText('I’ll bring the chips')).toBeVisible();
  await expect(page.getByText('I’ll brng the chips')).toHaveCount(0);
});

// A line that is a stranger's (31 December 2026, docs/DEVELOPMENT.md §9.190). The library hands every open line the site's
// public key whenever it can't have the member's sign-in at that moment (a phone waking before its sign-in is renewed), and
// for every row that then moves in a table a stranger may not read, in any league, the database tells such a line that it may
// not read it. The library hands that on as a row with nothing in it; the chat's badge took one for a message, and the whole
// app went to its error screen.
test('a live line that became a stranger’s stays up, is handed the member’s sign-in, and reads what it missed', async ({ page }) => {
  test.setTimeout(90_000);
  let posts = [said(1, 2, 'Who has the early game?'), said(2, 3, 'Not me, I am at the rink')];
  await open(page, season({ messages: () => [...posts].reverse() }));
  const live = await liveLine(page);
  await page.goto('./#/chat');
  await expect(page.getByText('Not me, I am at the rink')).toBeVisible({ timeout: 30_000 });
  // the badge's line and the chat's own both listen for what is said
  await expect.poll(() => live.at.joins.filter((j) => j.said === 'yes' && j.tables.includes('messages')).length, { timeout: 20_000 }).toBeGreaterThan(1);
  await page.waitForTimeout(1000);
  // somebody says something, and all these lines are told is that they may not read it
  live.estrange();
  posts = [...posts, said(3, 3, 'Goal, and it is a beauty')];
  expect(live.tell('messages', 'INSERT', posts[2])).toBe(0);
  expect(live.at.turned).toBeGreaterThan(1);
  // nothing falls over, and nothing is drawn that isn't a message
  await page.waitForTimeout(1500);
  await expect(page.getByText('This screen hit an error')).toHaveCount(0);
  await expect(page.getByText('Not me, I am at the rink')).toBeVisible();
  await expect(page.locator('textarea')).toBeVisible();
  // each of them is handed the member's own sign-in, by itself
  await expect.poll(() => live.given('messages').length, { timeout: 10_000 }).toBeGreaterThan(1);
  expect([...new Set(live.given('messages'))]).toEqual(['a']);
  // and what it missed is read, the way it is when a line opens again
  await expect(page.getByText('Goal, and it is a beauty')).toBeVisible({ timeout: 20_000 });
  // from here they are the member's again: the next thing said comes down them as a row
  const before = live.at.turned;
  posts = [...posts, said(4, 2, 'Top shelf')];
  expect(live.tell('messages', 'INSERT', posts[3])).toBeGreaterThan(1);
  await expect(page.getByText('Top shelf')).toBeVisible();
  expect(live.at.turned).toBe(before);
  await expect(page.getByText('This screen hit an error')).toHaveCount(0);
});

// The same, against a server that takes no notice of a sign-in handed to a line that is already open. How the real one
// treats it is read from its code and was never tried here, so nothing a member sees rests on it: the league's own line is
// opened afresh, which goes out as the member, and a page's line reads whenever it is told that something moved.
test('a line that can’t be made the member’s again is opened afresh by the league, and a page reads when it is told something moved', async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.install();
  let posts = [said(1, 2, 'Who has the early game?'), said(2, 3, 'Not me, I am at the rink')], clock = '10:36', slate = 0;
  await open(page, season({ messages: () => [...posts].reverse(), games: () => { slate++; return [{ ...ON_NOW, clock }]; } }));
  const live = await liveLine(page);
  live.at.deaf = true;
  await page.goto('./#/chat');
  await expect(page.getByText('Not me, I am at the rink')).toBeVisible({ timeout: 30_000 });
  await expect(chip(page)).toHaveAttribute('aria-label', /^Live\./, { timeout: 30_000 });
  const leagues = () => live.at.joins.filter((j) => j.said === 'yes' && j.topic.startsWith('realtime:league-db'));
  await expect.poll(() => live.at.joins.filter((j) => j.said === 'yes' && j.tables.includes('messages')).length, { timeout: 20_000 }).toBeGreaterThan(1);
  await page.clock.runFor(4000);
  const lines = leagues().length;
  const says = async (id: number, body: string) => {
    posts = [...posts, said(id, 3, body)];
    expect(live.tell('messages', 'INSERT', posts[posts.length - 1])).toBe(0);
    expect(live.tell('games', 'UPDATE', { ...ON_NOW, clock })).toBe(0);
  };

  // told once: each line is handed the sign-in, the server takes no notice, and what moved is read all the same
  live.estrange();
  const read = slate;
  await says(3, 'Goal, and it is a beauty');
  await expect.poll(() => live.given('games').length, { timeout: 10_000 }).toBe(1);
  await page.clock.runFor(7000);
  await expect(page.getByText('Goal, and it is a beauty')).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => slate).toBeGreaterThan(read);
  // told again a moment later: it is not handed the sign-in over and over
  const handed = live.given('messages').length;
  await says(4, 'Top shelf');
  await page.clock.runFor(3000);
  expect(live.given('messages').length).toBe(handed);
  // a quarter of a minute on it is tried once more, and what was said meanwhile is read
  await page.clock.runFor(9000);
  await says(5, 'Wraparound, he never saw it');
  await expect.poll(() => live.given('games').length, { timeout: 10_000 }).toBe(2);
  await page.clock.runFor(7000);
  await expect(page.getByText('Top shelf')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Wraparound, he never saw it')).toBeVisible();

  // twice is enough. The league's line says it is down and a new one is opened, which goes out as the member
  await page.clock.runFor(9000);
  const tried = live.given('messages').length;
  await says(6, 'Empty net, that is the game');
  await expect(page.getByText('Empty net, that is the game')).toBeVisible({ timeout: 15_000 });
  await page.clock.runFor(8000);
  await expect.poll(() => leagues().length, { timeout: 15_000 }).toBe(lines + 1);
  expect(leagues()[lines].token).toBe('a');
  await expect(chip(page)).toHaveAttribute('aria-label', /^Live\./, { timeout: 15_000 });
  clock = '09:58';
  await expect.poll(() => live.tell('games', 'UPDATE', { ...ON_NOW, clock }), { timeout: 10_000 }).toBe(1);
  // and a page's line, which nothing opens afresh, reads whenever it is told that something moved
  await page.clock.runFor(16_000);
  posts = [...posts, said(7, 2, 'See you all Saturday')];
  expect(live.tell('messages', 'INSERT', posts[posts.length - 1])).toBe(0);
  await expect(page.getByText('See you all Saturday')).toBeVisible({ timeout: 15_000 });
  expect(live.given('messages').length).toBe(tried);
  await expect(page.getByText('This screen hit an error')).toHaveCount(0);
});

// How a line becomes a stranger's. The live socket asks whose it is at every heartbeat, and the library answers with the
// site's public key whenever it can't have the sign-in at that moment, then hands the key to every open line.
test('a sign-in that can’t be read for a while leaves every live line the member’s', async ({ page }) => {
  test.setTimeout(90_000);
  await page.clock.install();
  let posts = [said(1, 2, 'Who has the early game?'), said(2, 3, 'Not me, I am at the rink')];
  await open(page, season({ messages: () => [...posts].reverse() }));
  const live = await liveLine(page, { member: (token) => /^[ab]\d*$/.test(token ?? '') });
  await page.goto('./#/chat');
  await expect(page.getByText('Not me, I am at the rink')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => live.at.joins.filter((j) => j.said === 'yes' && j.tables.includes('messages')).length, { timeout: 20_000 }).toBeGreaterThan(1);
  expect(live.at.joins.filter((j) => j.stranger).length).toBe(0);
  // the browser's store can't be read (a tab at the back of an iPhone): as far as the library can tell, nobody is signed in
  await page.evaluate(() => { const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k: string) { return k === 'sak-auth' ? null : get.call(this, k); }; });
  // two heartbeats go by
  await page.clock.runFor(60_000);
  // no line was handed the public key, so what is said next comes down each of them as a row
  expect(live.given('messages')).toEqual([]);
  posts = [...posts, said(3, 3, 'Goal, and it is a beauty')];
  expect(live.tell('messages', 'INSERT', posts[2])).toBeGreaterThan(1);
  expect(live.at.turned).toBe(0);
  await expect(page.getByText('Goal, and it is a beauty')).toBeVisible();
  await expect(page.getByText('This screen hit an error')).toHaveCount(0);
});

// ---- the chat's outbox: what is said is on the screen at once, and goes once, in its turn, whatever the line does (§9.162)
// The server's side of it: the messages it has, what was sent to it, and how it answers. 'lost': it takes the message, and the
// answer never gets back
function chatServer(first: ReturnType<typeof said>[]) {
  const at = { rows: [...first], sent: [] as Record<string, unknown>[], how: 'well' as 'well' | 'lost' | 'no', wait: 0, wrote: (_: Record<string, unknown>) => {} };
  return {
    at,
    on: (page: Page) => page.route(/rest\/v1\/messages\b/, async (route) => {
      const r = route.request();
      if (r.method() === 'GET') {
        const u = decodeURIComponent(r.url()), n = (re: RegExp, none: number) => Number(re.exec(u)?.[1] ?? none), mine = n(/team_id=eq\.(\d+)/, 0), where = /channel=eq\.([^&]+)/.exec(u)?.[1];
        const rows = at.rows.filter((m) => m.id > n(/[?&]id=gt\.(-?\d+)/, 0) && m.id <= n(/[?&]id=lte\.(\d+)/, 1e9) && m.id < n(/[?&]id=lt\.(\d+)/, 1e9) && (!mine || m.team_id === mine) && (!where || m.channel === where));
        if (u.includes('order=id.desc')) rows.reverse();
        return route.fulfill(json(rows.slice(0, n(/limit=(\d+)/, 1000))));
      }
      if (r.method() !== 'POST') return route.fulfill(json([]));
      const row = r.postDataJSON() as Record<string, unknown>;
      at.sent.push(row);
      if (at.how === 'no') return route.fulfill(json({ code: '42501', message: 'new row violates row-level security policy for table "messages"', details: null, hint: null }, 403));
      const whole = { ...said(Math.max(0, ...at.rows.map((m) => m.id)) + 1, 1, ''), ...row, created_at: new Date().toISOString() };
      at.rows.push(whole as ReturnType<typeof said>);
      at.wrote(whole);
      if (at.how === 'lost') return route.abort('connectionreset');
      if (at.wait) await new Promise((f) => setTimeout(f, at.wait));
      return route.fulfill(json(whole, 201));
    }),
  };
}
const aiAllowed = (page: Page) => page.addInitScript((id) => localStorage.setItem('sp-ai-allowed', id), USER.id);
const sendIt = async (page: Page, words: string) => { await page.locator('textarea').fill(words); await page.getByRole('button', { name: 'Send', exact: true }).click(); };

test('a message is in the chat the moment it is sent, and there only once', async ({ page }) => {
  const chat = chatServer([said(1, 2, 'Who has the early game?')]);
  await open(page, season());
  await aiAllowed(page);
  await chat.on(page);
  const live = await liveLine(page);
  await page.goto('./#/chat');
  await expect(page.getByText('Who has the early game?')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(800);
  // never two of it, and never none, from the tap to the end: counted on every frame
  await page.evaluate(() => {
    const w = window as unknown as { seen: number[] };
    w.seen = [];
    const count = () => { const n = [...document.querySelectorAll('span')].filter((e) => e.textContent === 'I do, and I am nervous').length; if (n || w.seen.length) w.seen.push(n); requestAnimationFrame(count); };
    count();
  });
  // a slow server, and the live line hears of the message before its answer comes
  chat.at.wait = 2500;
  chat.at.wrote = (row) => { setTimeout(() => live.tell('messages', 'INSERT', row), 1900); };
  // an impatient thumb is on the button twice
  await page.locator('textarea').fill('I do, and I am nervous');
  await page.getByRole('button', { name: 'Send', exact: true }).evaluate((b: HTMLElement) => { b.click(); b.click(); });
  await expect(page.getByText('I do, and I am nervous')).toBeVisible({ timeout: 400 });
  await expect(page.locator('textarea')).toHaveValue('');
  // a wait long enough to notice has a clock beside it; nothing to answer or react to until it is there
  await expect(page.getByRole('img', { name: 'Sending' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'I do, and I am nervous' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'I do, and I am nervous' })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('img', { name: 'Sending' })).toHaveCount(0);
  await page.waitForTimeout(1200);
  expect(new Set(await page.evaluate(() => (window as unknown as { seen: number[] }).seen))).toEqual(new Set([1]));
  expect(chat.at.sent.length).toBe(1);
});

test('said in a tunnel, it waits in the chat, through a closed app, and goes by itself in its turn', async ({ page }) => {
  const chat = chatServer([said(1, 2, 'Who has the early game?')]);
  await open(page, season());
  await aiAllowed(page);
  await chat.on(page);
  const signal = await line(page);
  await page.goto('./#/chat');
  await expect(page.getByText('Who has the early game?')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => kept(page), { timeout: 15_000 }).toBeGreaterThan(1);
  await signal.cut();
  await sendIt(page, 'Me, from a tunnel');
  await expect(page.getByText('Waiting for a signal')).toBeVisible({ timeout: 10_000 });
  await sendIt(page, 'Somebody start my goalie');
  await sendIt(page, 'And save me a seat');
  // what they are waiting for is said once, under the last of them
  await expect(page.getByRole('button', { name: 'Take it back' })).toHaveCount(3);
  await expect(page.getByText('Waiting for a signal')).toHaveCount(1);
  // one thought better of: its words are in the box again, and the others keep their places
  await page.getByRole('button', { name: 'Take it back' }).nth(1).click();
  await expect(page.locator('textarea')).toHaveValue('Somebody start my goalie');
  await page.locator('textarea').fill('');

  // the app is closed in the tunnel and opened again in it: they are still there, waiting
  await page.reload();
  await expect(page.getByText('Me, from a tunnel')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('And save me a seat')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Take it back' })).toHaveCount(2);
  expect(chat.at.rows.length).toBe(1);

  // out the other side, on another page
  await page.evaluate(() => { location.hash = '#/profile'; });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 });
  await signal.back();
  await expect.poll(() => chat.at.sent.map((m) => m.body), { timeout: 25_000 }).toEqual(['Me, from a tunnel', 'And save me a seat']);
  await page.evaluate(() => { location.hash = '#/chat'; });
  await expect(page.getByRole('button', { name: 'And save me a seat' })).toHaveCount(1, { timeout: 15_000 });
  await expect(page.getByText('Me, from a tunnel')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Take it back' })).toHaveCount(0);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('sp-unsent:')))).toEqual([]);
});

test('two tabs of one browser: each message goes once, in the order they were said', async ({ page }) => {
  const chat = chatServer([said(1, 2, 'Who has the early game?')]);
  const other = await page.context().newPage(), signals: Awaited<ReturnType<typeof line>>[] = [];
  for (const p of [page, other]) {
    await open(p, season(), {}, false); // the website: the app has only the one page
    await chat.on(p);
    signals.push(await line(p));
    await p.goto('./#/chat');
    await expect(p.getByText('Who has the early game?')).toBeVisible({ timeout: 30_000 });
  }
  for (const s of signals) await s.cut();
  await sendIt(page, 'First, in the one');
  await sendIt(other, 'Second, in the other');
  await sendIt(page, 'Third, in the one again');
  // what waits, waits in both
  for (const p of [page, other]) await expect(p.getByRole('button', { name: 'Take it back' })).toHaveCount(3, { timeout: 10_000 });
  // and both hear in the same moment that there is a way through
  chat.at.wait = 700;
  for (const s of signals) s.at.down = false;
  await Promise.all([page, other].map((p) => p.evaluate(() => { localStorage.removeItem('e2e-cut'); window.dispatchEvent(new Event('online')); })));
  await expect.poll(() => chat.at.sent.map((m) => m.body), { timeout: 25_000 }).toEqual(['First, in the one', 'Second, in the other', 'Third, in the one again']);
  for (const p of [page, other]) await expect(p.getByRole('button', { name: 'Take it back' })).toHaveCount(0, { timeout: 10_000 });
  await page.waitForTimeout(1500);
  expect(chat.at.sent.length).toBe(3);
});

test('an answer lost on its way back doesn’t send a message twice', async ({ page }) => {
  // the same words were said an hour ago: those are not these
  const chat = chatServer([said(1, 2, 'Who has the early game?'), said(2, 1, 'GG')]);
  await open(page, season());
  await aiAllowed(page);
  await chat.on(page);
  await page.goto('./#/chat');
  await expect(page.getByRole('button', { name: 'GG' })).toBeVisible({ timeout: 30_000 });
  chat.at.how = 'lost';
  await sendIt(page, 'GG');
  await expect(page.getByText('GG', { exact: true })).toHaveCount(2);
  chat.at.how = 'well';
  await expect(page.getByRole('button', { name: 'GG' })).toHaveCount(2, { timeout: 15_000 });
  await page.waitForTimeout(4000);
  expect(chat.at.sent.length).toBe(1);
  await expect(page.getByText('GG', { exact: true })).toHaveCount(2);
});

test('said while reading something from weeks ago, it is at the foot of what is being said now', async ({ page }) => {
  const chat = chatServer(Array.from({ length: 420 }, (_, i) => ({ ...said(i + 1, (i % 2) + 2, `Line ${i + 1}`), created_at: new Date(Date.now() - (420 - i) * 3600_000).toISOString() })));
  await open(page, season());
  await aiAllowed(page);
  await chat.on(page);
  await page.goto('./#/chat?m=40');
  await expect(page.getByText('Line 40', { exact: true })).toBeInViewport({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Latest' })).toBeVisible();
  await expect(page.getByText('Line 420', { exact: true })).toHaveCount(0);
  await sendIt(page, 'Look what I found');
  await expect(page.getByText('Look what I found')).toBeInViewport({ timeout: 2000 });
  await expect(page.getByText('Line 420', { exact: true })).toBeInViewport({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Look what I found' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Look what I found' })).toBeInViewport();
  await expect(page.getByText('Line 40', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Latest' })).toHaveCount(0);
  expect(chat.at.sent.length).toBe(1);
});

test('a message the server turns down is back in the box, with why', async ({ page }) => {
  const chat = chatServer([said(1, 2, 'Who has the early game?')]);
  await open(page, season());
  await aiAllowed(page);
  await chat.on(page);
  await page.goto('./#/chat');
  await expect(page.getByText('Who has the early game?')).toBeVisible({ timeout: 30_000 });
  chat.at.how = 'no';
  await sendIt(page, 'Not from here');
  await expect(page.getByText('You can’t post there just now.')).toBeVisible();
  await expect(page.locator('textarea')).toHaveValue('Not from here');
  await expect(page.locator('main').getByText('Not from here', { exact: true })).toHaveCount(1); // the box
  expect(chat.at.sent.length).toBe(1);
});

test('a private reply said in a tunnel waits, comes back with who it was to, and goes only to them', async ({ page }) => {
  const chat = chatServer([said(8, 3, 'Morning all'), said(9, 2, 'Would you move your goalie? Just between us', { channel: 'dm:1-2' })]);
  await open(page, season());
  await aiAllowed(page);
  await chat.on(page);
  const signal = await line(page);
  await page.goto('./#/chat');
  await page.getByText('Would you move your goalie? Just between us').click({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Reply' }).first().click();
  const box = page.locator('textarea'), to = page.getByRole('button', { name: 'Not a reply after all' });
  await expect(to).toBeVisible();
  // a Wi-Fi with nothing behind it: the phone thinks it is connected
  await signal.cut(false);
  await sendIt(page, 'For the right price');
  await expect(to).toHaveCount(0);
  await expect(page.getByText('Waiting for a signal')).toBeVisible({ timeout: 25_000 });
  // taken back it is still an answer to that message: sent again it doesn't go to the whole league
  await page.getByRole('button', { name: 'Take it back' }).click();
  await expect(box).toHaveValue('For the right price');
  await expect(to).toBeVisible();
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await signal.back();
  await expect.poll(() => chat.at.sent.length, { timeout: 30_000 }).toBe(1);
  expect(chat.at.sent[0]).toMatchObject({ channel: 'dm:1-2', reply_to: 9, body: 'For the right price' });
});

test('a photo is in the chat at once, waits on the phone through a closed app, and goes up once', async ({ page }) => {
  const chat = chatServer([said(1, 2, 'Who has the early game?')]), ups: string[] = [];
  let through: Promise<void> | undefined;
  await open(page, season());
  await aiAllowed(page);
  await chat.on(page);
  await page.route('**/storage/v1/object/**', async (route) => {
    const u = route.request().url(), path = u.split('/object/chat/')[1];
    // nothing to show of one that isn't up
    if (!path) return route.fulfill(json((route.request().postDataJSON() as { paths: string[] }).paths.map((p) => ({ path: p, signedURL: null, error: 'Either the object does not exist or you do not have access to it' }))));
    if (ups.includes(path)) return route.fulfill(json({ statusCode: '409', error: 'Duplicate', message: 'The resource already exists' }, 400));
    ups.push(path);
    await through;
    return route.fulfill(json({ Id: 'a', Key: `chat/${path}` }));
  });
  const signal = await line(page);
  await page.goto('./#/chat');
  await expect(page.getByText('Who has the early game?')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => kept(page), { timeout: 15_000 }).toBeGreaterThan(1);
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d')!; g.fillStyle = '#9ecbff'; g.fillRect(0, 0, 640, 480); g.fillStyle = '#c1121f'; g.fillRect(310, 0, 20, 480); return c.toDataURL('image/png').split(',')[1]; });
  const pick = async () => {
    await page.locator('input[type="file"]').setInputFiles({ name: 'rink.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await expect(page.getByText('Add a caption, or send it as it is')).toBeVisible();
  };
  await pick();
  await signal.cut();
  await sendIt(page, 'My view tonight');
  // drawn from the phone, since there is nothing of it anywhere else
  const picture = page.locator('span:has(> img[src^="blob:"])').filter({ visible: true });
  const drawn = () => page.locator('img[src^="blob:"]').first().evaluate((i: HTMLImageElement) => i.naturalWidth);
  await expect(picture).toHaveCount(1);
  await expect(page.getByText('Add a caption, or send it as it is')).toHaveCount(0);
  await expect(page.getByText('Waiting for a signal')).toBeVisible({ timeout: 10_000 });

  // the app closed in the tunnel, and opened again in it
  await page.reload();
  await expect(page.getByText('My view tonight')).toBeVisible({ timeout: 30_000 });
  await expect.poll(drawn, { timeout: 10_000 }).toBe(640);
  // taken back, the photo and its caption are in the box again, and it goes from there as it did the first time
  await page.getByRole('button', { name: 'Take it back' }).click();
  await expect(page.locator('textarea')).toHaveValue('My view tonight');
  await expect(page.getByText('Add a caption, or send it as it is')).toBeVisible();
  await sendIt(page, 'My view tonight, from row three');
  await expect(page.getByText('Waiting for a signal')).toBeVisible({ timeout: 10_000 });

  // out the other side, and the first answer is lost on its way back
  chat.at.how = 'lost';
  await signal.back();
  await expect.poll(() => chat.at.sent.length, { timeout: 25_000 }).toBe(1);
  chat.at.how = 'well';
  await expect(page.getByRole('button', { name: 'Take it back' })).toHaveCount(0, { timeout: 25_000 });
  await page.waitForTimeout(1500);
  expect([chat.at.sent.length, ups.length]).toEqual([1, 1]);
  expect(chat.at.sent[0]).toMatchObject({ body: 'My view tonight, from row three', meta: { image: { path: ups[0], w: 640, h: 480 } } });
  await expect(page.getByText('My view tonight, from row three')).toHaveCount(1);
  expect(await drawn()).toBe(640);

  // one that takes its time on a thin line lets the words after it go by, and is still at the foot, on its way
  let up = () => {};
  through = new Promise((r) => { up = r; });
  await pick();
  await sendIt(page, 'And the scoreboard');
  await sendIt(page, 'Overtime it is');
  await expect.poll(() => chat.at.sent.length, { timeout: 15_000 }).toBe(2);
  expect(chat.at.sent[1]).toMatchObject({ body: 'Overtime it is' });
  await expect(page.getByText('And the scoreboard')).toBeInViewport();
  await expect(page.getByRole('img', { name: 'Sending' })).toHaveCount(1);
  up();
  await expect.poll(() => chat.at.sent.length).toBe(3);
  await expect(page.getByRole('img', { name: 'Sending' })).toHaveCount(0);
  expect([ups.length, (chat.at.sent[2] as { meta: { image: { path: string } } }).meta.image.path]).toEqual([2, ups[1]]);
  await expect(page.getByText('And the scoreboard')).toHaveCount(1);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('sp-unsent:')))).toEqual([]);
});

test('one market moving at the Book reads that market, not the whole Book again', async ({ page }) => {
  const market = (id: number, title: string, more: Record<string, unknown> = {}) => ({ id, league_id: 5, kind: 'custom', title, game_id: null, date: DAY(1), subject: {}, options: [{ key: 'y', label: 'Yes', odds: 2 }, { key: 'n', label: 'No', odds: 1.8 }], closes_at: `${DAY(3)}T02:00:00Z`, status: 'open', winner_key: null, result: null, created_by: 1, settled_at: null, created_at: ago(9), ...more });
  let there = [market(1, 'A shutout on Saturday'), market(2, 'Somebody scores four')];
  const asked: string[] = [];
  await open(page, season({ market_bets: [{ id: 7, league_id: 5, market_id: 1, team_id: 1, pick: 'y', coins: 25, odds: 2, payout: null, created_at: ago(5) }], book_standings: [] }));
  await page.route(/rest\/v1\/(markets|market_bets)\b/, (route) => {
    const u = decodeURIComponent(route.request().url()), only = /id=in\.\(([^)]*)\)/.exec(u)?.[1].split(',').map(Number);
    asked.push(u.split('/rest/v1/')[1]);
    if (u.includes('/market_bets')) return route.fallback();
    return route.fulfill(json(only ? there.filter((m) => only.includes(m.id)) : there));
  });
  const live = await liveLine(page);
  await page.goto('./#/bets?t=book');
  await expect(page.getByText('Somebody scores four').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('A shutout on Saturday').first()).toBeVisible();
  await page.waitForTimeout(1200);
  asked.length = 0;
  // the commissioner opens another, and one is called
  there = [there[0], market(2, 'Somebody scores four', { status: 'settled', winner_key: 'n', settled_at: new Date().toISOString() }), market(3, 'The rink runs out of hot dogs')];
  live.tell('markets', 'UPDATE', there[1]);
  live.tell('markets', 'INSERT', there[2]);
  await expect(page.getByText('The rink runs out of hot dogs').first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(500);
  expect(asked.filter((u) => u.startsWith('market_bets'))).toEqual([]);
  expect(asked.length).toBeGreaterThan(0);
  for (const u of asked) expect(u).toMatch(/id=in\.\((2,3|3,2)\)/);
});

test('the league’s rules are not edited before they are read, so a save can’t put an old copy over what was added since', async ({ page }) => {
  let there = [{ title: 'Trades', items: ['No take-backs'], sort: 1 }];
  const saved: { title: string; items: string[] }[][] = [];
  await open(page, season({ league_rule_text: () => there }));
  await page.route(/rpc\/commish_set_rules/, (route) => { saved.push(route.request().postDataJSON().p_sections); return route.fulfill(json(null)); });
  let lost = true;
  await page.route(/rest\/v1\/league_rule_text\b/, (route) => (lost ? route.abort('internetdisconnected') : route.fallback()));
  await page.goto('./#/league?t=rules');
  const edit = page.getByRole('button', { name: /Edit the league’s rules/ });
  // not "write the league's rules", from a starter set, over rules that are there
  await expect(page.getByText(/Couldn’t load the league’s own rules just now/)).toBeVisible({ timeout: 40_000 });
  await expect(page.getByRole('button', { name: /Write the league’s rules/ })).toHaveCount(0);
  lost = false;
  await expect(page.getByText('No take-backs')).toBeVisible({ timeout: 25_000 });
  await expect(edit).toBeEnabled();
  await expect.poll(() => kept(page), { timeout: 15_000 }).toBeGreaterThan(1);
  await page.waitForTimeout(1500);

  // a rule was added from another phone; this one opens on the copy it kept, with that read lost
  there = [...there, { title: 'Disputes', items: ['The commissioner decides'], sort: 2 }];
  lost = true;
  await page.reload();
  await expect(page.getByText('No take-backs')).toBeVisible({ timeout: 30_000 });
  await expect(edit).toBeDisabled();
  lost = false;
  await expect(page.getByText('The commissioner decides')).toBeVisible({ timeout: 25_000 });
  await edit.click();
  await page.getByRole('button', { name: /^Save/ }).click();
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toEqual([{ title: 'Trades', items: ['No take-backs'] }, { title: 'Disputes', items: ['The commissioner decides'] }]);
});
