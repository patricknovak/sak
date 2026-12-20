import { expect, type Page, test } from './fixtures';

// Sign in with Google or Apple (src/lib/oauth.ts, oauthReturn.ts): the buttons show only for a provider Supabase Auth
// says is on, and the provider's return (the session in the address's fragment) is taken out of the address before
// anything reads it, landing the member on the page they left. Supabase is mocked; no provider is contacted.

const USER = { id: 'e2e-oauth-user', aud: 'authenticated', role: 'authenticated', email: 'dana@example.com', email_confirmed_at: '2026-12-20T00:00:00Z', app_metadata: { provider: 'google' }, user_metadata: { full_name: 'Dana Whitfield' }, created_at: '2026-12-20T00:00:00Z' };

function json(data: unknown, status = 200) {
  return { status, contentType: 'application/json', headers: { 'content-range': '0-0/1' }, body: JSON.stringify(data) };
}

async function mock(page: Page, external: Record<string, boolean>, seen: { door?: Record<string, unknown>; authorize?: string }) {
  await page.route('**/*googletagmanager.com/**', (route) => route.fulfill({ status: 204, body: '' }));
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/auth/v1/settings')) return route.fulfill(json({ external }));
    if (url.includes('/auth/v1/authorize')) { seen.authorize = url; return route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>provider</body></html>' }); }
    if (url.includes('/auth/v1/user')) return route.fulfill(json(USER));
    if (url.includes('/auth/v1/')) return route.fulfill(json({}));
    if (url.includes('/functions/v1/join')) {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      if (body.config) return route.fulfill(json({ ok: true, turnstile: '', human: false, codes: false }));
      seen.door = body;
      return route.fulfill(json({ ok: true, league: 7 }));
    }
    if (url.includes('/rest/v1/rpc/invite_preview')) return route.fulfill(json({ ok: true, league: 'Oscars Night', short: 'Oscars', kind: 'predict', league_id: 7, brand: {}, role: 'gm' }));
    if (url.includes('/rest/v1/rpc/')) return route.fulfill(json(null));
    if (url.includes('/rest/v1/')) return route.fulfill(json([]));
    return route.fulfill({ status: 204, body: '' });
  });
}

const fragment = () => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const body = Buffer.from(JSON.stringify({ sub: USER.id, exp, role: 'authenticated', email: USER.email })).toString('base64url');
  return `access_token=eyJhbGciOiJIUzI1NiJ9.${body}.sig&expires_at=${exp}&expires_in=3600&refresh_token=e2e-refresh&token_type=bearer`;
};

test.describe('Sign in with Google or Apple', () => {
  test('no provider switched on: no buttons', async ({ page }) => {
    await mock(page, { google: false, apple: false, email: true }, {});
    await page.goto('./#/');
    await expect(page.getByLabel('Email')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: /with Google/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /with Apple/ })).toHaveCount(0);
  });

  test('a provider that is on shows its button, and the button leaves for it with this address to come back to', async ({ page }) => {
    const seen: { authorize?: string } = {};
    await mock(page, { google: true, apple: false }, seen);
    await page.goto('./#/');
    await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: /with Apple/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Sign in with Google' }).click();
    await expect.poll(() => seen.authorize ?? '').toContain('provider=google');
    expect(new URL(seen.authorize!).searchParams.get('redirect_to')).toMatch(/^http:\/\/(127\.0\.0\.1|localhost):\d+\/$/);
  });

  test('the return lands on the page left, with the session kept and out of the address, and a first seat takes the provider name', async ({ page }) => {
    const seen: { door?: Record<string, unknown> } = {};
    await mock(page, { google: true, apple: true }, seen);
    await page.goto('./#/join/abc123xyz');
    await expect(page.getByText('Oscars Night').first()).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => sessionStorage.setItem('sp-oauth-after', JSON.stringify({ route: '/join/abc123xyz', provider: 'google', at: Date.now() })));
    const origin = new URL(page.url()).origin;
    await page.goto('about:blank');
    await page.goto(`${origin}/#${fragment()}`);
    await expect(page).toHaveURL(/#\/join\/abc123xyz$/, { timeout: 30_000 });
    expect(page.url()).not.toContain('access_token');
    await expect(page.locator('#jname3')).toHaveValue('Dana Whitfield', { timeout: 30_000 });
    expect(await page.evaluate(() => !!localStorage.getItem('sak-auth'))).toBe(true);
    await page.getByRole('button', { name: /^Join Oscars/ }).click();
    await expect.poll(() => seen.door?.name).toBe('Dana Whitfield');
    expect(seen.door?.email).toBe('dana@example.com');
    expect(seen.door?.code).toBe('abc123xyz');
  });

  test('a cancelled sign-in comes back to the page with a line saying so', async ({ page }) => {
    await mock(page, { google: true, apple: false }, {});
    await page.goto('./#/');
    await expect(page.getByLabel('Email')).toBeVisible({ timeout: 30_000 });
    await page.evaluate(() => sessionStorage.setItem('sp-oauth-after', JSON.stringify({ route: '/', provider: 'google', at: Date.now() })));
    const origin = new URL(page.url()).origin;
    await page.goto('about:blank');
    await page.goto(`${origin}/#error=access_denied&error_description=The+user+cancelled`);
    await expect(page.getByText('That sign-in was cancelled.')).toBeVisible({ timeout: 30_000 });
    expect(page.url()).not.toContain('error=');
  });

  test('a fragment this tab did not ask for is left to Supabase, as before', async ({ page }) => {
    await mock(page, { google: true, apple: false }, {});
    await page.goto(`./#${fragment()}`);
    // no note in this tab: oauthReturn takes nothing, and the client's own reading signs the phone in as it always did
    await expect.poll(() => page.evaluate(() => !!localStorage.getItem('sak-auth') || !!sessionStorage.getItem('sak-auth')), { timeout: 30_000 }).toBe(true);
    expect(await page.evaluate(() => sessionStorage.getItem('sp-oauth-failed'))).toBeNull();
  });
});
