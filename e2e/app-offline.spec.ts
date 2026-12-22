import { expect, test } from './fixtures';

// Opening the app signed in with no connection (src/lib/store.tsx loadFailed, src/main.tsx): the door says it can't
// reach Super Pools, never "you're not in a pool yet", and Try again reads everything again. Supabase is mocked.

const USER = { id: 'e2e-offline-user', aud: 'authenticated', role: 'authenticated', email: 'dana@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };
const json = (data: unknown) => ({ status: 200, contentType: 'application/json', headers: { 'content-range': '0-0/1' }, body: JSON.stringify(data) });

test('no connection on opening: the door says so, and Try again gets through once it is back', async ({ page }) => {
  const session = { access_token: 'a', refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: USER };
  await page.addInitScript((s) => {
    localStorage.setItem('sak-remember', '1');
    localStorage.setItem('sak-auth', JSON.stringify(s));
    localStorage.setItem('sp_analytics_consent', 'denied');
  }, session);
  let down = true;
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    if (down) return route.abort('internetdisconnected');
    const u = route.request().url();
    if (u.includes('/auth/v1/user')) return route.fulfill(json(USER));
    if (u.includes('/auth/v1/') || u.includes('/functions/v1/')) return route.fulfill(json({}));
    if (u.includes('/rest/v1/rpc/')) return route.fulfill(json(null));
    return route.fulfill(json([]));
  });
  await page.goto('./#/');
  await expect(page.getByRole('heading', { name: 'Can’t reach Super Pools' })).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText(/not in a pool yet/)).toHaveCount(0);
  // the connection is back: this account has no pool, and now the door can honestly say so
  down = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText(/not in a pool yet/)).toBeVisible({ timeout: 45_000 });
  // and a place to paste the invite they were sent (docs/DEVELOPMENT.md §9.116)
  await expect(page.getByLabel('Got an invite?')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Can’t reach Super Pools' })).toHaveCount(0);
});
