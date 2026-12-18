import { expect, type Page, test } from './fixtures';

// The start page counts how far each visit got (funnel_hit, step start_open, pages new-mode / new-follow / new-kinds /
// new-details / new-ready beside the opening's 'new'), so the front door shows which step loses people.

const NFL = {
  competition: 'nfl', name: 'NFL', sport: 'nfl', kinds: ['pickem', 'survivor'], pack: null as string | null,
  stage: 'Week 15 next', open_round: 15, open_label: 'Week 15', final_label: 'Week 18', club_word: 'team', word: 'Week',
  next_lock: new Date(Date.now() + 2 * 864e5).toISOString(), sheets: [] as unknown[], grids: [] as unknown[],
};

function json(data: unknown) {
  return { status: 200, contentType: 'application/json', body: JSON.stringify(data) };
}

// Counts are sent only from the product's own address, never from a test browser (src/lib/funnel.ts); the session key
// asks for them here, where every request is answered by the test and nothing reaches the live count.
async function mockAndRecord(page: Page, count = true) {
  const hits: string[] = [];
  if (count) await page.addInitScript(() => { try { sessionStorage.setItem('sp-funnel-test', '1'); } catch { /* no storage */ } });
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const req = route.request();
    const url = req.url();
    if (url.includes('/rest/v1/rpc/funnel_hit')) {
      const b = req.postDataJSON() as { p_step: string; p_page: string; p_src: string };
      hits.push(`${b.p_step}:${b.p_page}:${b.p_src}`);
      return route.fulfill(json(null));
    }
    if (url.includes('/auth/v1/')) return route.fulfill(json({}));
    if (url.includes('/rest/v1/rpc/pool_pack_list')) return route.fulfill(json([]));
    if (url.includes('/rest/v1/rpc/pool_event_list')) return route.fulfill(json([NFL]));
    if (url.includes('/rest/v1/rpc/')) return route.fulfill(json(null));
    if (url.includes('/rest/v1/')) return route.fulfill(json([]));
    return route.fulfill({ status: 204, body: '' });
  });
  return hits;
}

test.describe('start page step counts', () => {
  test('each step reached is counted once, with the visit source', async ({ page }) => {
    const hits = await mockAndRecord(page);
    await page.goto('./#/new?src=home');
    await expect(page.getByText(/What are you starting/i)).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => hits).toEqual(['start_open:new:home']);

    await page.getByRole('button', { name: /A sports pool/i }).click();
    await expect.poll(() => hits).toContain('start_open:new-follow:home');
    expect(hits).toContain('start_open:new-mode:home');
    expect(hits).not.toContain('start_open:new-kinds:home');

    await page.getByRole('button', { name: /NFL/ }).first().click();
    await expect.poll(() => hits).toContain('start_open:new-kinds:home');

    await page.getByRole('button', { name: /Next: name your pool/i }).first().click();
    await expect.poll(() => hits).toContain('start_open:new-details:home');
    expect(hits).not.toContain('start_open:new-ready:home');

    await page.locator('#np-name').fill('Pat Host');
    // someone new starts with just a name (name-only start): the form is ready without an email or a password
    await expect.poll(() => hits).toContain('start_open:new-ready:home');
    // nothing is counted twice in one tab
    expect(new Set(hits).size).toBe(hits.length);
  });

  test('a link that names the event and the kind counts the steps it answered', async ({ page }) => {
    const hits = await mockAndRecord(page);
    await page.goto('./#/new?comp=nfl&kind=pickem&src=football-pools');
    await expect.poll(() => hits, { timeout: 30_000 }).toContain('start_open:new-details:football-pools');
    expect(hits).toContain('start_open:new-follow:football-pools');
    expect(hits).toContain('start_open:new-kinds:football-pools');
  });

  test('a preview or a test browser adds nothing to the count', async ({ page }) => {
    const hits = await mockAndRecord(page, false);
    await page.goto('./#/new?src=home');
    await expect(page.getByText(/What are you starting/i)).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: /A sports pool/i }).click();
    await expect(page.getByRole('button', { name: /NFL/ }).first()).toBeVisible();
    expect(hits).toEqual([]);
  });
});
