import { expect, type Page, test } from './fixtures';

// Two things a pool member does from their own seat, with Supabase mocked:
// "What rings your phone" on Profile (src/components/AlertKinds.tsx, migration 400): a switch per group of alert, saved
// through push_prefs_set, and no card at all on a database that doesn't have the table yet;
// "Add the deadlines to my calendar" on the pool's home (src/components/AddToCalendar.tsx): one calendar file with an
// event per lock and per closing question.

const USER = { id: 'e2e-alerts-user', aud: 'authenticated', role: 'authenticated', email: 'host@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };
const SOON = (hours: number) => new Date(Date.now() + hours * 36e5).toISOString();

function json(data: unknown, status = 200) {
  const n = Array.isArray(data) ? data.length : 1;
  return { status, contentType: 'application/json', headers: { 'content-range': `0-${Math.max(n - 1, 0)}/${n}` }, body: JSON.stringify(data) };
}

async function mock(page: Page, opts: { prefs: 'missing' | string[]; cal?: 'missing' | 'has' }, seen: { muted?: string[]; reset?: number }) {
  const session = { access_token: 'a', refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: USER };
  await page.addInitScript((s) => {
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
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const u = route.request().url();
    if (u.includes('/auth/v1/user')) return route.fulfill(json(USER));
    if (u.includes('/auth/v1/')) return route.fulfill(json({}));
    if (u.includes('/functions/v1/')) return route.fulfill(json({}));
    if (u.includes('/rest/v1/rpc/push_prefs_set')) {
      seen.muted = (route.request().postDataJSON() as { p_muted: string[] }).p_muted;
      return route.fulfill(json(seen.muted));
    }
    if (u.includes('/rest/v1/rpc/calendar_link_reset')) { seen.reset = (seen.reset ?? 0) + 1; return route.fulfill(json('cd'.repeat(32))); }
    if (u.includes('/rest/v1/rpc/calendar_link')) {
      if (opts.cal === 'missing') return route.fulfill(json({ code: 'PGRST202', message: 'Could not find the function public.calendar_link' }, 404));
      const peek = (route.request().postDataJSON() as { p_peek?: boolean }).p_peek;
      return route.fulfill(json(peek && opts.cal !== 'has' ? null : 'ab'.repeat(32)));
    }
    if (u.includes('/rest/v1/rpc/pool_ahead')) {
      return route.fulfill(json({ games: [], members: 4, locks: [{ game: 3, kind: 'pickem', title: 'NFL pick’em', round: 'week 16', at: SOON(20), matches: 16, still_to_pick: ['Patrick'], of: 4 }] }));
    }
    if (u.includes('/rest/v1/rpc/')) return route.fulfill(json(null));
    if (u.includes('/rest/v1/push_prefs')) {
      if (opts.prefs === 'missing') return route.fulfill(json({ code: 'PGRST205', message: "Could not find the table 'public.push_prefs' in the schema cache" }, 404));
      return route.fulfill(json({ muted: opts.prefs }));
    }
    if (u.includes('/rest/v1/pool_markets')) {
      return route.fulfill(json([{ id: 1, league_id: 5, title: 'Which film wins Best Picture?', category: 'The big one', outcomes: [{ key: 'a', label: 'Hamnet' }, { key: 'b', label: 'Sinners' }], q: { a: 0, b: 0 }, b: 50, max_stake: 100, status: 'open', closes_at: SOON(72), winner_key: null, note: null, sort: 1, created_at: new Date().toISOString() }]));
    }
    if (u.includes('/rest/v1/teams')) {
      return route.fulfill(json([{ id: 1, name: 'Patrick', abbrev: 'PAT', gm_name: 'Patrick', login_email: USER.email, user_id: USER.id, color: '#fb7185', emoji: '🎬', is_commish: true, auto_lineup: false, autodraft: false, keepers_submitted: false, auto_mode: 'off', auto_basis: 'proj', role: 'gm', perms: {}, tv: {}, league_id: 5 }]));
    }
    if (u.includes('/rest/v1/leagues')) return route.fulfill(json({ brand: { name: 'Oscars Night', short: 'Oscars', colors: { gold: '#fb7185' } }, short_name: 'Oscars', sport: 'nhl', kind: 'predict', slug: 'oscars' }));
    if (u.includes('/rest/v1/league')) return route.fulfill(json({ league_id: 5, id: 5, name: 'Oscars Night', season: '2026', phase: 'season', format: 'season', features: {} }));
    if (u.includes('/rest/v1/draft_state')) return route.fulfill(json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null }));
    return route.fulfill(json([]));
  });
}

test.describe('What rings your phone, or whatever it is read on', () => {
  test('a pool member sees the pool’s groups, and a switch saves the list of what is off', async ({ page }) => {
    const seen: { muted?: string[] } = {};
    await mock(page, { prefs: ['results'] }, seen);
    await page.goto('./#/profile');
    // it names what it is read on, and these journeys run in a computer's browser
    await expect(page.getByText('What rings your computer')).toBeVisible({ timeout: 30_000 });
    const results = page.getByRole('switch', { name: 'Results' });
    const chat = page.getByRole('switch', { name: 'Mentions' });
    await expect(results).toHaveAttribute('aria-checked', 'false');
    await expect(chat).toHaveAttribute('aria-checked', 'true');
    // a pool has no lineup, trades or draft to ring about
    await expect(page.getByRole('switch', { name: /Trade/ })).toHaveCount(0);
    await chat.click();
    await expect.poll(() => seen.muted ?? []).toEqual(['results', 'chat']);
    await expect(chat).toHaveAttribute('aria-checked', 'false');
    await results.click();
    await expect.poll(() => seen.muted ?? []).toEqual(['chat']);
  });

  test('a database without the table shows no card', async ({ page }) => {
    await mock(page, { prefs: 'missing' }, {});
    await page.goto('./#/profile');
    await expect(page.getByText('Sign out').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/What rings your/)).toHaveCount(0);
  });
});

test.describe('Deadlines to the calendar', () => {
  test('the pool’s home hands over one file with the lock and the closing question', async ({ page }) => {
    await mock(page, { prefs: [] }, {});
    await page.goto('./#/');
    const button = page.getByRole('button', { name: 'Add the deadlines to my calendar' });
    await expect(button).toBeVisible({ timeout: 30_000 });
    const [download] = await Promise.all([page.waitForEvent('download'), button.click()]);
    expect(download.suggestedFilename()).toBe('oscars-night-deadlines.ics');
    const stream = await download.createReadStream();
    let text = '';
    for await (const chunk of stream) text += chunk.toString();
    expect(text).toContain('BEGIN:VCALENDAR');
    expect(text.match(/BEGIN:VEVENT/g)?.length).toBe(2);
    expect(text).toContain('Best Picture');
    expect(text).toContain('BEGIN:VALARM');
    await expect(page.getByText('2 deadlines, ready for your calendar')).toBeVisible();
  });

  test('"Keep my calendar up to date" hands the calendar app the seat’s own address', async ({ page }) => {
    await mock(page, { prefs: [] }, {});
    await page.goto('./#/');
    const button = page.getByRole('button', { name: 'Keep my calendar up to date' });
    await expect(button).toBeVisible({ timeout: 30_000 });
    // off an Apple device the address goes to Google Calendar's "add by address" page; note where instead of opening it
    await page.evaluate(() => { window.open = ((u: string) => { (window as unknown as { __opened: string }).__opened = String(u); return null; }) as typeof window.open; });
    await button.click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __opened?: string }).__opened ?? '')).toContain('calendar.google.com');
    const cid = new URL(await page.evaluate(() => (window as unknown as { __opened: string }).__opened)).searchParams.get('cid');
    expect(cid).toBe(`webcal://app.superpoolsai.com/cal/${'ab'.repeat(32)}.ics`);
    await expect(page.getByText('Your calendar will ask to subscribe.')).toBeVisible();
  });

  test('an address that can’t be made says so, and the file is still there', async ({ page }) => {
    await mock(page, { prefs: [], cal: 'missing' }, {});
    await page.goto('./#/');
    await page.getByRole('button', { name: 'Keep my calendar up to date' }).click({ timeout: 30_000 });
    await expect(page.getByText('Couldn’t set up the calendar.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add the deadlines to my calendar' })).toBeVisible();
  });

  test('Profile offers a new address only to a member who has one, and asks twice', async ({ page }) => {
    const seen: { reset?: number } = {};
    await mock(page, { prefs: [], cal: 'has' }, seen);
    await page.goto('./#/profile');
    const row = page.getByRole('button', { name: 'New address' });
    await expect(row).toBeVisible({ timeout: 30_000 });
    await row.click();
    expect(seen.reset ?? 0).toBe(0);
    await page.getByRole('button', { name: 'Yes, new address' }).click();
    await expect.poll(() => seen.reset ?? 0).toBe(1);
    await expect(page.getByText('The old address is shut.')).toBeVisible();
  });
});
