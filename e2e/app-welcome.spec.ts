import { expect, test } from './fixtures';
import type { Page } from '@playwright/test';

// The first screen for someone who has never signed in on this phone (docs/DEVELOPMENT.md §9.116): what Super Pools is
// and the three ways in, with the sign-in form under them. A member who has signed in here before gets the form first.
const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

async function open(page: Page, opts: { lastEmail?: string; inApp?: boolean } = {}) {
  await page.addInitScript((o) => {
    localStorage.setItem('sp_analytics_consent', 'denied');
    localStorage.setItem('sp_ads_consent', 'denied');
    if (o.lastEmail) localStorage.setItem('sak-last-email', o.lastEmail);
    if (o.inApp) {
      const w = window as unknown as Record<string, unknown>;
      w.CapacitorCustomPlatform = { name: 'ios', plugins: {} };
      w.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' };
    }
  }, opts);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', (route) => {
    const u = route.request().url();
    if (u.includes('rpc/pool_event_list')) return route.fulfill(json([
      { competition: 'nfl-2026', sport: 'nfl', name: 'NFL 2026', next_lock: new Date(Date.now() + 2 * 864e5).toISOString(), format: 'rounds', kinds: ['pickem'] }]));
    if (u.includes('rpc/invite_preview')) return route.fulfill(json({ ok: false, reason: 'gone' }));
    return route.fulfill(json([]));
  });
  return { errors };
}

for (const w of [390, 360]) {
  test(`someone new is welcomed before they are asked to sign in (${w})`, async ({ page }) => {
    const { errors } = await open(page);
    await page.setViewportSize({ width: w, height: 844 });
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'Run a pool for your group' })).toBeVisible({ timeout: 30_000 });
    // the way in that needs nothing from them is the first button, on the first screen
    const start = page.getByRole('link', { name: 'Start a pool, free' });
    await expect(start).toBeInViewport();
    await expect(start).toHaveAttribute('href', '#/new');
    await expect(page.getByText('Just your name to begin.')).toBeVisible();
    await expect(page.getByLabel('Got an invite?')).toBeInViewport();
    // nothing took the keyboard: the form is there, under the welcome, and not focused
    await expect(page.getByLabel('Email')).toBeVisible();
    expect(await page.evaluate(() => document.activeElement?.id ?? '')).not.toBe('email');
    await expect(page.getByRole('link', { name: 'Just looking? Open the fan zones' })).toHaveAttribute('href', '#/fans');
    // someone who joined with just a name has no email to sign in with: the page says where their place is
    await expect(page.getByText('Joined a pool with just your name?')).toBeVisible();
    // nothing runs off the side of a small phone
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (process.env.SHOT) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOT}/welcome-${w}.png` }); await page.screenshot({ path: `${process.env.SHOT}/welcome-${w}-full.png`, fullPage: true }); }

    // a member on a new phone: Sign in at the top goes to the form and puts them in it
    await page.getByRole('button', { name: 'Sign in', exact: true }).first().click();
    await expect.poll(() => page.evaluate(() => document.activeElement?.id ?? '')).toBe('email');
    await expect(page.getByLabel('Email')).toBeInViewport();

    // an invite: words that aren't one are told so, and nothing opens
    const box = page.getByLabel('Got an invite?');
    await box.fill('my friend said to join');
    await page.getByRole('button', { name: 'Join' }).click();
    await expect(page.getByRole('alert')).toContainText('doesn’t look like an invite');
    expect(page.url()).not.toContain('/join/');
    // the link as it is shared, with what the share added on the end
    await box.fill('https://app.superpoolsai.com/j/3f9a1c22b7d0?src=share');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.getByRole('button', { name: 'Join' }).click();
    await expect(page).toHaveURL(/#\/join\/3f9a1c22b7d0$/);
    // an invite that doesn't open is never a dead end, in an app with no Back button least of all
    await expect(page.getByRole('heading', { name: 'This invite didn’t open' })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('link', { name: 'Back to the start' }).click();
    await expect(page.getByRole('heading', { name: 'Run a pool for your group' })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('a member who has signed in on this phone before gets the form first', async ({ page }) => {
  const { errors } = await open(page, { lastEmail: 'sam@example.com' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await expect(page.getByLabel('Email')).toHaveValue('sam@example.com', { timeout: 30_000 });
  await expect(page.getByLabel('Email')).toBeInViewport();
  await expect(page.getByRole('heading', { name: 'Run a pool for your group' })).toHaveCount(0);
  await expect(page.getByLabel('Got an invite?')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /start a pool of your own/i })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the welcome is the first screen inside the store app too', async ({ page }) => {
  const { errors } = await open(page, { inApp: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Run a pool for your group' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('link', { name: 'Start a pool, free' })).toBeInViewport();
  // forgot your password is still a tap away, and coming back from it shows the welcome again
  await page.getByRole('button', { name: 'Forgot your password?' }).click();
  await expect(page.getByRole('heading', { name: 'Run a pool for your group' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Email me a code' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Run a pool for your group' })).toBeVisible();
  expect(errors).toEqual([]);
});

// Set on <html> the words' size also changed what an iPhone counts as a rem, and every gap, row and column with it
// (docs/DEVELOPMENT.md §9.157). The sample letter is given the sizes an iPhone answers with, which Chromium doesn't know.
test('inside the app the words follow the phone’s text size, and the page around them keeps its own', async ({ page }) => {
  await open(page, { inApp: true });
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    const s = document.createElement('style');
    s.id = 'phone-text';
    s.textContent = '[data-text-size] { font-size: 15.3px !important }';
    document.head.append(s);
  }));
  await page.setViewportSize({ width: 440, height: 956 });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Run a pool for your group' })).toBeVisible({ timeout: 30_000 });
  const set = () => page.evaluate(() => [document.body, document.documentElement].map((e) => e.style.getPropertyValue('-webkit-text-size-adjust')).concat(document.documentElement.style.getPropertyValue('--tz')));
  expect(await set()).toEqual(['90%', '', '0.9']);
  // moved in Settings with the app open
  await page.evaluate(() => { document.getElementById('phone-text')!.textContent = '[data-text-size] { font-size: 23px !important }'; });
  await expect.poll(set).toEqual(['130%', '', '1.3']);
});
