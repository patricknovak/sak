import { expect, test } from './fixtures';

// Instant open (src/lib/keep.ts, src/lib/store.tsx, docs/DEVELOPMENT.md §9.87): the league as this phone last saw it is
// kept on the phone, so a second visit opens on it at once, with no connection too, and signing out clears it.
// Supabase is mocked.

const USER = { id: 'e2e-keep-user', aud: 'authenticated', role: 'authenticated', email: 'host@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };
function json(data: unknown) {
  const n = Array.isArray(data) ? data.length : 1;
  return { status: 200, contentType: 'application/json', headers: { 'content-range': `0-${Math.max(n - 1, 0)}/${n}` }, body: JSON.stringify(data) };
}
const kept = (page: import('@playwright/test').Page) => page.evaluate(() => new Promise<number>((done) => {
  const req = indexedDB.open('sp-keep', 1);
  req.onupgradeneeded = () => { req.result.createObjectStore('league'); };
  req.onsuccess = () => { const c = req.result.transaction('league').objectStore('league').count(); c.onsuccess = () => done(c.result); c.onerror = () => done(-1); };
  req.onerror = () => done(-1);
}));

test('a second visit opens on what the phone kept, even with no connection, and signing out clears it', async ({ page }) => {
  const session = { access_token: 'a', refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: USER };
  await page.addInitScript((s) => {
    // only on the first visit: the later ones keep what the app itself left (a sign-out included)
    if (sessionStorage.getItem('e2e-seeded')) return;
    sessionStorage.setItem('e2e-seeded', '1');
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
  let down = false;
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const u = route.request().url();
    if (down) return route.abort('internetdisconnected');
    if (u.includes('/auth/v1/user')) return route.fulfill(json(USER));
    if (u.includes('/auth/v1/logout')) return route.fulfill({ status: 204, body: '' });
    if (u.includes('/auth/v1/') || u.includes('/functions/v1/')) return route.fulfill(json({}));
    if (u.includes('/rest/v1/rpc/')) return route.fulfill(json(null));
    if (u.includes('/rest/v1/pool_markets')) {
      return route.fulfill(json([{ id: 1, league_id: 5, title: 'Which film wins Best Picture?', category: 'The big one', outcomes: [{ key: 'a', label: 'Hamnet' }, { key: 'b', label: 'Sinners' }], q: { a: 0, b: 0 }, b: 50, max_stake: 100, status: 'open', closes_at: new Date(Date.now() + 72 * 36e5).toISOString(), winner_key: null, note: null, sort: 1, created_at: new Date().toISOString() }]));
    }
    if (u.includes('/rest/v1/messages')) {
      return route.fulfill(json([{ id: 7, league_id: 5, channel: 'general', team_id: 1, body: 'Sinners got sixteen nominations', kind: 'user', meta: null, reply_to: null, deleted: false, created_at: new Date(Date.now() - 60_000).toISOString() }]));
    }
    if (u.includes('/rest/v1/teams')) {
      return route.fulfill(json([{ id: 1, name: 'Patrick', abbrev: 'PAT', gm_name: 'Patrick', login_email: USER.email, user_id: USER.id, color: '#fb7185', emoji: '🎬', is_commish: true, auto_lineup: false, autodraft: false, keepers_submitted: false, auto_mode: 'off', auto_basis: 'proj', role: 'gm', perms: {}, tv: {}, league_id: 5 }]));
    }
    if (u.includes('/rest/v1/leagues')) return route.fulfill(json({ brand: { name: 'Oscars Night', short: 'Oscars', colors: { gold: '#fb7185' } }, short_name: 'Oscars', sport: 'nhl', kind: 'predict', slug: 'oscars' }));
    if (u.includes('/rest/v1/league')) return route.fulfill(json({ league_id: 5, id: 5, name: 'Oscars Night', season: '2026', phase: 'season', format: 'season', features: {} }));
    if (u.includes('/rest/v1/draft_state')) return route.fulfill(json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null }));
    return route.fulfill(json([]));
  });

  await page.goto('./#/');
  await expect(page.getByText('Which film wins Best Picture?').first()).toBeVisible({ timeout: 30_000 });
  // the first whole read is kept a moment after it lands, and the home's own data beside it
  await expect.poll(() => kept(page), { timeout: 15_000 }).toBeGreaterThan(1);
  // the chat's newest page is kept once it has been read
  await page.goto('./#/chat');
  await expect(page.getByText('Sinners got sixteen nominations').first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(2000);

  // no connection at all: the pool still opens, on the kept copy, and never on the "can't reach" door
  down = true;
  await page.goto('./#/profile');
  await page.reload();
  await expect(page.getByRole('link', { name: 'My pools' }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Can’t reach Super Pools' })).toHaveCount(0);

  // a page's own data too: the pool's home shows its question from the copy, with nothing coming down the line
  await page.goto('./#/');
  await expect(page.getByText('Which film wins Best Picture?').first()).toBeVisible({ timeout: 30_000 });

  await page.goto('./#/chat');
  await expect(page.getByText('Sinners got sixteen nominations').first()).toBeVisible({ timeout: 30_000 });

  // signing out takes the copy with it
  down = false;
  await page.reload();
  await expect(page.getByRole('link', { name: 'My pools' }).first()).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('sak-auth')) localStorage.removeItem(k); });
  await page.getByRole('button', { name: 'Sign out' }).first().click().catch(() => {});
  await expect.poll(() => kept(page), { timeout: 15_000 }).toBe(0);
});
