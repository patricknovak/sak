import { expect, test } from './fixtures';

// Face ID to open the app (src/lib/appLock.ts, src/components/AppLock.tsx, docs/DEVELOPMENT.md §9.88), with the
// phone stood in for: the switch on Profile asks the phone first, the app opens behind a cover, and the cover comes
// down only when the phone says yes. On the web there is no switch at all. Supabase is mocked.

const USER = { id: 'e2e-lock-user', aud: 'authenticated', role: 'authenticated', email: 'host@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };
function json(data: unknown) {
  const n = Array.isArray(data) ? data.length : 1;
  return { status: 200, contentType: 'application/json', headers: { 'content-range': `0-${Math.max(n - 1, 0)}/${n}` }, body: JSON.stringify(data) };
}

async function mock(page: import('@playwright/test').Page, phone: boolean) {
  const session = { access_token: 'a', refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: USER };
  await page.addInitScript(([s, withPhone]) => {
    localStorage.setItem('sak-remember', '1');
    localStorage.setItem('sak-auth', JSON.stringify(s));
    localStorage.setItem('sp_analytics_consent', 'denied');
    localStorage.setItem('sp_ads_consent', 'denied');
    if (withPhone) {
      // the phone says yes only once the test lets it
      (window as unknown as { __spAppLockTest: unknown }).__spAppLockTest = {
        available: async () => ({ ok: true, kind: 'face' }),
        verify: async () => ({ ok: sessionStorage.getItem('e2e-face') !== 'no' }),
      };
    }
  }, [session, phone] as const);
  await page.routeWebSocket(/realtime/, (ws) => {
    ws.onMessage((m) => {
      try {
        const j = JSON.parse(String(m));
        if (Array.isArray(j)) ws.send(JSON.stringify([j[0], j[1], j[2], 'phx_reply', { status: 'ok', response: {} }]));
        else ws.send(JSON.stringify({ ...j, event: 'phx_reply', payload: { status: 'ok', response: {} } }));
      } catch { /* not ours */ }
    });
  });
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const u = route.request().url();
    if (u.includes('/auth/v1/user')) return route.fulfill(json(USER));
    if (u.includes('/auth/v1/') || u.includes('/functions/v1/')) return route.fulfill(json({}));
    if (u.includes('/rest/v1/rpc/')) return route.fulfill(json(null));
    if (u.includes('/rest/v1/teams')) {
      return route.fulfill(json([{ id: 1, name: 'Patrick', abbrev: 'PAT', gm_name: 'Patrick', login_email: USER.email, user_id: USER.id, color: '#fb7185', emoji: '🎬', is_commish: true, auto_lineup: false, autodraft: false, keepers_submitted: false, auto_mode: 'off', auto_basis: 'proj', role: 'gm', perms: {}, tv: {}, league_id: 5 }]));
    }
    if (u.includes('/rest/v1/leagues')) return route.fulfill(json({ brand: { name: 'Oscars Night', short: 'Oscars', colors: { gold: '#fb7185' } }, short_name: 'Oscars', sport: 'nhl', kind: 'predict', slug: 'oscars' }));
    if (u.includes('/rest/v1/league')) return route.fulfill(json({ league_id: 5, id: 5, name: 'Oscars Night', season: '2026', phase: 'season', format: 'season', features: {} }));
    if (u.includes('/rest/v1/draft_state')) return route.fulfill(json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null }));
    return route.fulfill(json([]));
  });
}

test('on the web there is no lock switch', async ({ page }) => {
  await mock(page, false);
  await page.goto('./#/profile');
  await expect(page.getByText('Team identity')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('switch', { name: /to open the app/ })).toHaveCount(0);
});

test('switched on, the app opens behind a cover until the phone says yes', async ({ page }) => {
  await mock(page, true);
  await page.goto('./#/profile');
  const sw = page.getByRole('switch', { name: 'Ask for Face ID to open the app' });
  await expect(sw).toHaveAttribute('aria-checked', 'false', { timeout: 30_000 });
  // the phone refuses: nothing changes
  await page.evaluate(() => sessionStorage.setItem('e2e-face', 'no'));
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await page.evaluate(() => sessionStorage.removeItem('e2e-face'));
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');

  // the next opening, with a face the phone doesn't know: the cover stays up over everything
  await page.evaluate(() => sessionStorage.setItem('e2e-face', 'no'));
  await page.reload();
  const cover = page.getByRole('dialog', { name: 'Super Pools is locked' });
  await expect(cover).toBeVisible({ timeout: 30_000 });
  await cover.getByRole('button', { name: 'Unlock' }).click();
  await expect(cover).toBeVisible();
  // and the owner's: it comes down
  await page.evaluate(() => sessionStorage.removeItem('e2e-face'));
  await cover.getByRole('button', { name: 'Unlock' }).click();
  await expect(cover).toHaveCount(0);
  await expect(page.getByText('Team identity')).toBeVisible();
});
