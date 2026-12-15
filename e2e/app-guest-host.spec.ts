import { expect, type Page, test } from './fixtures';

// Starting a pool with just a name (15 December 2026): someone new gives their name and the pool's, and the join
// function makes the host's account (guest: true, no email, no password). A join function from before that door
// answers with its email error, and the page then asks for an email and a password instead of failing.

const NFL = {
  competition: 'nfl', name: 'NFL', sport: 'nfl', kinds: ['pickem', 'survivor'], pack: null as string | null,
  word: 'Week', open_label: 'Week 15', open_round: 15, final_label: 'Week 18', final_round: 18, club_word: 'team',
  stage: 'Week 15 next', next_lock: new Date(Date.now() + 3 * 864e5).toISOString(), sheets: [] as unknown[], grids: [] as unknown[], game_grids: [] as unknown[],
};

function json(data: unknown, status = 200) {
  return { status, contentType: 'application/json', headers: { 'content-range': '0-0/1' }, body: JSON.stringify(data) };
}

async function mock(page: Page, door: 'new' | 'old', bodies: Record<string, unknown>[]) {
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/functions/v1/join')) {
      const body = JSON.parse(route.request().postData() || '{}');
      if (body.config) return route.fulfill(json({ ok: true, turnstile: '', human: false, codes: false }));
      bodies.push(body);
      if (door === 'old') return route.fulfill(json({ error: 'That doesn’t look like an email address.' }, 400));
      return route.fulfill(json({ error: 'stop here' }, 500));
    }
    if (url.includes('/auth/v1/')) return route.fulfill(json({}));
    if (url.includes('/rest/v1/rpc/pool_event_list')) return route.fulfill(json([NFL]));
    if (url.includes('/rest/v1/rpc/pool_pack_list')) return route.fulfill(json([]));
    if (url.includes('/rest/v1/rpc/')) return route.fulfill(json(null));
    return route.fulfill(json([]));
  });
}

test('a new host starts with just a name: no email or password asked', async ({ page }) => {
  const bodies: Record<string, unknown>[] = [];
  await mock(page, 'new', bodies);
  await page.goto('./#/new?comp=nfl&kind=pickem&src=e2e_guest_host');
  await expect(page.getByLabel(/Name your pool/i)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByPlaceholder(/you@example.com/i)).toHaveCount(0);
  await page.getByPlaceholder(/Your name/i).fill('Guest Host');
  await page.getByRole('button', { name: /Start my pool/i }).click();
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0]).toMatchObject({ guest: true, name: 'Guest Host' });
  expect(bodies[0].email).toBeUndefined();
  expect(bodies[0].password).toBeUndefined();
  expect((bodies[0].pool as { name: string }).name.length).toBeGreaterThan(2);
});

test('a join function without the name-only door falls back to email and password', async ({ page }) => {
  const bodies: Record<string, unknown>[] = [];
  await mock(page, 'old', bodies);
  await page.goto('./#/new?comp=nfl&kind=pickem&src=e2e_guest_host');
  await expect(page.getByLabel(/Name your pool/i)).toBeVisible({ timeout: 30_000 });
  await page.getByPlaceholder(/Your name/i).fill('Guest Host');
  await page.getByRole('button', { name: /Start my pool/i }).click();
  await expect(page.getByPlaceholder(/you@example.com/i)).toBeVisible();
  await expect(page.locator('#np-err')).toContainText(/email/i);
});
