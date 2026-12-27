import { devices } from '@playwright/test';
import { expect, type Page, test } from './fixtures';

// Someone who has never heard of Super Pools scans the sheet on a wall (docs/DEVELOPMENT.md §9.141): they are in no group
// chat and give no email, so what brings them back is the reminder they put in their own calendar on the day they join,
// and the link inside it. Walked on a clock: 29 December, the day after the field is set, and hours before the lock.

const { defaultBrowserType: _engine, ...phone } = devices['iPhone 13'];
test.use({ ...phone });

const json = (data: unknown, status = 200) => ({ status, contentType: 'application/json', headers: { 'content-range': '0-0/1' }, body: JSON.stringify(data) });
const GUEST = 'guest-e2e@guest.superpoolsai.com';
const user = { id: 'e2e-guest', aud: 'authenticated', role: 'authenticated', email: GUEST, email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: { provider: 'email' }, user_metadata: { guest: true }, created_at: '2026-01-01T00:00:00Z' };
const LOCK = '2027-01-16T21:30:00Z';
const PICKEM = { id: 40, kind: 'pickem', title: 'Pick\'em', status: 'open', competition: 'nfl', from_round: 17, locked: false, to_pick: 16, next_lock: '2027-01-01T01:15:00Z' };
const BRACKET = { id: 61, kind: 'bracket', title: 'The bracket', status: 'open', competition: 'nfl-post-2026', from_round: 1, locked: false, to_pick: 1, next_lock: LOCK };
const comp = (id: string, format: string) => ({ id, name: 'NFL', short: 'NFL', sport: 'nfl', format, ext_id: null });

// the pool as it stands: its people, and whether the host has added the bracket
async function pool(page: Page, now: string) {
  const world = { names: ['Dana', 'Jo'], bracket: false, joins: 0 };
  await page.clock.setFixedTime(new Date(now));
  await page.addInitScript(() => { localStorage.setItem('sp_analytics_consent', 'denied'); localStorage.setItem('sp_ads_consent', 'denied'); });
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const req = route.request(), url = req.url();
    const inside = (req.headers()['authorization'] ?? '').includes('e2e-guest-access');
    if (url.includes('/auth/v1/token')) return route.fulfill(json({ access_token: 'e2e-guest-access', refresh_token: 'r', expires_in: 9e6, token_type: 'bearer', user }));
    if (url.includes('/auth/v1/user')) return route.fulfill(json(user));
    if (url.includes('/functions/v1/join')) {
      if ((req.postDataJSON() as { config?: boolean } | null)?.config) return route.fulfill(json({ ok: true, turnstile: '', human: false, codes: true }));
      world.joins += 1;
      return route.fulfill(json({ ok: true, league: 77, email: GUEST, password: 'pw-e2e-guest' }));
    }
    if (url.includes('/auth/v1/') || url.includes('/functions/v1/')) return route.fulfill(json({}));
    const fn = url.split('/rest/v1/rpc/')[1]?.split('?')[0];
    if (fn === 'invite_preview') return route.fulfill(json({ ok: true, reason: null, league_id: 77, league: 'Third Floor Pool', short: 'TFP', kind: 'predict', role: 'gm', team: null, brand: null, host: 'Dana', members: world.names.length, open_questions: 0 }));
    if (fn === 'invite_seat') return route.fulfill(json(inside ? 77 : null));
    if (fn === 'pool_competitions') return route.fulfill(json([comp('nfl', 'rounds'), ...(world.bracket ? [comp('nfl-post-2026', 'series')] : [])]));
    if (fn === 'pool_games_list') return route.fulfill(json(world.bracket ? [BRACKET] : [PICKEM]));
    if (fn) return route.fulfill(json(['pool_event_list', 'my_pools', 'pool_leaders', 'pool_invite_candidates'].includes(fn) ? [] : null));
    if (url.includes('/rest/v1/teams')) return route.fulfill(json(inside ? [...world.names, 'Pat'].map((n, i, all) => ({ id: i + 1, name: n, abbrev: n.toUpperCase(), gm_name: n, user_id: i === all.length - 1 ? user.id : `u${i}`, color: '#4ade80', emoji: '🏈', is_commish: i === 0, role: 'gm', perms: {}, tv: {} })) : []));
    if (/\/rest\/v1\/league(\?|$)/.test(url)) return route.fulfill(inside ? json({ league_id: 77, name: 'Third Floor Pool', season: '2026', phase: 'season', format: 'season' }) : json({ code: 'PGRST116', message: 'no rows' }, 406));
    if (url.includes('/rest/v1/leagues')) return route.fulfill(json({ brand: null, short_name: 'TFP', sport: 'nfl', kind: 'predict' }));
    if (url.includes('/rest/v1/draft_state')) return route.fulfill(json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null }));
    return route.fulfill(json([]));
  });
  return world;
}

const SHEET = './#/join/redzone1?src=sheet&next=nfl-post-2026';
const remind = (page: Page) => page.getByRole('button', { name: 'Remind me from my calendar' });
async function joinFromSheet(page: Page) {
  await page.goto(SHEET);
  await page.getByLabel('Your name').fill('Pat');
  await page.getByRole('button', { name: 'Join the pool' }).click();
  await expect(page.getByRole('heading', { name: /Hi Pat/ })).toBeVisible({ timeout: 20_000 });
}

test('29 December: the reminder is on the first screen, and its link is the way back the day the bracket is on', async ({ page }) => {
  const world = await pool(page, '2026-12-29T17:30:00Z');
  await joinFromSheet(page);
  // above the dock with nothing scrolled, and before the invite to a group chat they may not be in
  await expect(remind(page)).toBeVisible();
  const b = (await remind(page).boundingBox())!, dock = (await page.getByRole('link', { name: 'Chat' }).last().boundingBox())!, crew = (await page.getByRole('region', { name: 'Who’s in' }).boundingBox())!;
  expect(b.y + b.height).toBeLessThan(dock.y);
  expect(b.y).toBeLessThan(crew.y);
  await expect(page.getByText('We won’t email you when it opens.')).toBeVisible();
  // the file goes to the phone as a data: address on an iPhone; read it there
  await page.evaluate(() => { HTMLAnchorElement.prototype.click = function () { (window as any).handed = this.href; }; });
  await remind(page).click();
  const flat = decodeURIComponent(((await page.evaluate(() => (window as any).handed as string)).split(',').slice(1).join(','))).replace(/\r\n /g, '').replace(/\\([,;])/g, '$1');
  expect(flat).toContain('SUMMARY:Fill in your bracket: Third Floor Pool');
  expect(flat).toContain('DTSTART:20270111T140000Z');
  expect(flat).toContain('DTSTART:20270116T213000Z');
  expect(flat).toContain('Fill it in before the first game, Saturday, January 16 at 4:30 PM Eastern. Not in the pool yet? Dana has to add it first. You are Pat in there');
  // in the words as well as the URL, which some calendars drop
  const back = /DESCRIPTION:[^\r]*\\n(http[^\r]+)\r/.exec(flat)![1];
  expect(back).toMatch(/#\/join\/redzone1\?src=calendar$/);
  // made: it says where to look, on this visit and the next, and can be had again
  await expect(remind(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(/Your calendar should have a reminder on Monday, January 11/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'get it again' })).toBeVisible();
  // 11 January, the host has added the bracket: the calendar's link lands in the pool, on the bracket, as the same Pat
  world.bracket = true;
  await page.clock.setFixedTime(new Date('2027-01-11T14:05:00Z'));
  await page.goto(back);
  await page.reload();
  await expect(page.getByRole('link', { name: /The bracket.*1 to pick/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Your calendar should have/)).toHaveCount(0);
  expect(world.joins).toBe(1);
});

for (const [when, now] of [['the day after the field is set', '2027-01-11T15:00:00Z'], ['hours before the lock', '2027-01-16T17:00:00Z']] as const) {
  test(`the same sheet scanned ${when} says when brackets lock, not when they will open`, async ({ page }) => {
    await pool(page, now);
    await page.goto(SHEET);
    await expect(page.getByText('The playoff bracket locks at the first game, Saturday, January 16 at 4:30 PM Eastern.')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/opens the night/)).toHaveCount(0);
  });
}
