import { expect, type Page, test } from './fixtures';

// Passkeys (src/lib/passkeys.ts, src/components/Passkeys.tsx): nothing shows until Supabase Auth's settings say they
// are on; then the sign-in page has "Sign in with a passkey" and Profile a card to add and remove them. Supabase is
// mocked and the browser's own passkey sheet is stood in for, so no authenticator is needed.

const USER = { id: 'e2e-passkey-user', aud: 'authenticated', role: 'authenticated', email: 'dana@example.com', email_confirmed_at: '2026-12-20T00:00:00Z', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };
const SESSION = () => ({ access_token: 'a', refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: USER });
const json = (data: unknown, status = 200) => ({ status, contentType: 'application/json', headers: { 'content-range': '0-0/1' }, body: JSON.stringify(data) });

type Seen = { verified?: string; removed?: string; asserted?: string };

async function mock(page: Page, on: boolean, seen: Seen, keys: { id: string; friendly_name: string; created_at: string }[] = []) {
  // the phone's passkey sheet: a credential the page's own checks accept, saying which ceremony made it
  await page.addInitScript(() => {
    const fake = (kind: string) => Object.assign(Object.create(PublicKeyCredential.prototype), { toJSON: () => ({ id: `cred-${kind}`, rawId: `cred-${kind}`, type: 'public-key', response: {}, clientExtensionResults: {} }) });
    Object.defineProperty(navigator, 'credentials', { configurable: true, value: { create: async () => fake('made'), get: async () => fake('used') } });
  });
  // a seat in a pool once signed in (the Profile test starts signed in and holding a passkey)
  const member = () => !!seen.asserted || keys.length > 0;
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const u = route.request().url(), method = route.request().method();
    if (u.includes('/auth/v1/settings')) return route.fulfill(json({ external: {}, passkey_enabled: on }));
    if (u.includes('/auth/v1/passkeys/registration/options')) return route.fulfill(json({ challenge_id: 'c1', options: { rp: { id: 'localhost', name: 'Super Pools' }, user: { id: 'dXNlcg', name: USER.email, displayName: 'Dana' }, challenge: 'Y2hhbGxlbmdl', pubKeyCredParams: [{ type: 'public-key', alg: -7 }] } }));
    if (u.includes('/auth/v1/passkeys/registration/verify')) {
      seen.verified = (route.request().postDataJSON() as { credential: { id: string } }).credential.id;
      const made = { id: 'pk-new', friendly_name: 'iCloud Keychain', created_at: '2026-12-20T22:00:00Z' };
      keys.push(made);
      return route.fulfill(json(made));
    }
    if (u.includes('/auth/v1/passkeys/authentication/options')) return route.fulfill(json({ challenge_id: 'c2', options: { rpId: 'localhost', challenge: 'Y2hhbGxlbmdl' } }));
    if (u.includes('/auth/v1/passkeys/authentication/verify')) {
      seen.asserted = (route.request().postDataJSON() as { credential: { id: string } }).credential.id;
      return route.fulfill(json(SESSION()));
    }
    const one = u.match(/\/auth\/v1\/passkeys\/([\w-]+)$/);
    if (one && method === 'DELETE') { seen.removed = one[1]; keys.splice(keys.findIndex((k) => k.id === one[1]), 1); return route.fulfill(json({})); }
    if (/\/auth\/v1\/passkeys$/.test(u)) return route.fulfill(json(keys));
    if (u.includes('/auth/v1/user')) return route.fulfill(json(USER));
    if (u.includes('/auth/v1/') || u.includes('/functions/v1/')) return route.fulfill(json({}));
    if (u.includes('/rest/v1/rpc/')) return route.fulfill(json(null));
    if (u.includes('/rest/v1/teams')) return route.fulfill(json(member() ? [{ id: 1, name: 'Dana', abbrev: 'DAN', gm_name: 'Dana', login_email: USER.email, user_id: USER.id, color: '#fb7185', emoji: '🎬', is_commish: false, auto_lineup: false, autodraft: false, keepers_submitted: false, auto_mode: 'off', auto_basis: 'proj', role: 'gm', perms: {}, tv: {}, league_id: 5 }] : []));
    if (u.includes('/rest/v1/leagues')) return route.fulfill(json({ brand: { name: 'Oscars Night', short: 'Oscars', colors: { gold: '#fb7185' } }, short_name: 'Oscars', sport: 'nhl', kind: 'predict', slug: 'oscars' }));
    if (u.includes('/rest/v1/league')) return route.fulfill(json({ league_id: 5, id: 5, name: 'Oscars Night', season: '2026', phase: 'season', format: 'season', features: {} }));
    if (u.includes('/rest/v1/draft_state')) return route.fulfill(json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null }));
    return route.fulfill(json([]));
  });
}

const signedIn = (page: Page) => page.addInitScript((s) => {
  localStorage.setItem('sak-remember', '1');
  localStorage.setItem('sak-auth', JSON.stringify(s));
  localStorage.setItem('sp_analytics_consent', 'denied');
}, SESSION());

test.describe('Passkeys', () => {
  test('switched off: no button on the sign-in page', async ({ page }) => {
    await mock(page, false, {});
    await page.goto('./#/');
    await expect(page.getByLabel('Email')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Sign in with a passkey' })).toHaveCount(0);
  });

  test('switched on: the sign-in page signs a member in with one', async ({ page }) => {
    const seen: Seen = {};
    await mock(page, true, seen);
    await page.goto('./#/');
    const button = page.getByRole('button', { name: 'Sign in with a passkey' });
    await expect(button).toBeVisible({ timeout: 30_000 });
    await button.click();
    await expect.poll(() => seen.asserted ?? '').toBe('cred-used');
    // signed in: the sign-in form is gone
    await expect(page.getByLabel('Email')).toHaveCount(0, { timeout: 30_000 });
  });

  test('Profile: set one up on this device, see it listed, remove it', async ({ page }) => {
    const seen: Seen = {};
    const keys = [{ id: 'pk-old', friendly_name: 'Google Password Manager', created_at: '2026-11-02T10:00:00Z' }];
    await signedIn(page);
    await mock(page, true, seen, keys);
    await page.goto('./#/profile');
    await expect(page.getByText('Google Password Manager')).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Add a passkey on this device' }).click();
    await expect.poll(() => seen.verified ?? '').toBe('cred-made');
    await expect(page.getByText('iCloud Keychain')).toBeVisible();
    await page.getByRole('button', { name: 'Remove Google Password Manager' }).click();
    await expect.poll(() => seen.removed ?? '').toBe('pk-old');
    await expect(page.getByText('Google Password Manager')).toHaveCount(0);
    await expect(page.getByText('iCloud Keychain')).toBeVisible();
  });
});
