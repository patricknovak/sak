import { expect, type Page, test } from './fixtures';

// Hash-query change on the same /new route must re-select the template without a full reload
// (NHL #/new?comp=… then a Love Is Blind pack link must not keep the NHL setup).

const NHL = {
  competition: 'nhl-2026-27',
  name: 'NHL 2026-27',
  sport: 'nhl',
  kinds: ['players', 'pickem', 'streak'],
  pack: null as string | null,
  open_label: 'Oct',
  final_label: 'Jun',
  club_word: 'club',
  word: 'week',
  sheets: [] as unknown[],
};

const PACK = {
  slug: 'love-is-blind-s11',
  name: 'Love Is Blind · Season 11',
  questions: 12,
  color: '#fb7185',
  icon: '📺',
  blurb: 'Pods',
  next_close: new Date(Date.now() + 3 * 864e5).toISOString(),
  last_close: new Date(Date.now() + 30 * 864e5).toISOString(),
};

function json(data: unknown, status = 200) {
  return {
    status,
    contentType: 'application/json',
    headers: { 'content-range': Array.isArray(data) ? `0-${Math.max(data.length - 1, 0)}/${data.length}` : '0-0/1' },
    body: JSON.stringify(data),
  };
}

async function mockNewPoolApis(page: Page) {
  await page.route('**/*googletagmanager.com/**', (route) => route.fulfill({ status: 204, body: '' }));
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/auth/v1/')) return route.fulfill(json({}));
    if (url.includes('/rest/v1/rpc/pool_pack_list')) return route.fulfill(json([PACK]));
    if (url.includes('/rest/v1/rpc/pool_event_list')) return route.fulfill(json([NHL]));
    if (url.includes('/rest/v1/rpc/')) return route.fulfill(json(null));
    if (url.includes('/rest/v1/')) return route.fulfill(json([]));
    return route.fulfill({ status: 204, body: '' });
  });
}

test.describe('NewPool hash query re-selects template', () => {
  test('a link that says what the pool is about opens on your own questions, and the sentence leaves the address', async ({ page }) => {
    await mockNewPoolApis(page);
    await page.goto('./#/new?type=questions&src=home-write&about=' + encodeURIComponent('Oscars night with my family, eight of us'));
    await expect(page.locator('#np-about')).toHaveValue('Oscars night with my family, eight of us', { timeout: 30_000 });
    await expect(page.getByText(/Your own questions/i).first()).toBeVisible();
    expect(page.url()).not.toContain('about=');
    expect(page.url()).toContain('src=home-write');
  });

  test('navigating #/new?comp=nhl… then a pack link shows the pack, not NHL', async ({ page }) => {
    await mockNewPoolApis(page);
    await page.goto('./#/new?comp=nhl-2026-27&kind=players&src=e2e_nhl');
    await expect(page.getByText(/NHL 2026-27/i).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/What are you starting/i)).toBeHidden();

    // Same SPA document: only the hash query changes (reproduces the stuck-template bug).
    await page.evaluate(() => { window.location.hash = '#/new?pack=love-is-blind-s11&src=e2e_lib'; });

    await expect(page.getByText(/Love Is Blind/i).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/NHL 2026-27/i)).toHaveCount(0);
    await expect(page.getByLabel(/Name your pool/i)).toBeVisible();
    await expect.poll(async () => page.getByLabel(/Name your pool/i).inputValue()).toMatch(/Pod Squad|Group Chat|Love/i);
  });

  test('bare #/new then sports is not wiped when lists finish loading', async ({ page }) => {
    let releaseEvents: (() => void) | undefined;
    const eventsReady = new Promise<void>((r) => { releaseEvents = r; });
    await page.route('**/*googletagmanager.com/**', (route) => route.fulfill({ status: 204, body: '' }));
    await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
      const url = route.request().url();
      if (url.includes('/auth/v1/')) return route.fulfill(json({}));
      if (url.includes('/rest/v1/rpc/pool_pack_list')) return route.fulfill(json([PACK]));
      if (url.includes('/rest/v1/rpc/pool_event_list')) {
        await eventsReady;
        return route.fulfill(json([NHL]));
      }
      if (url.includes('/rest/v1/rpc/')) return route.fulfill(json(null));
      if (url.includes('/rest/v1/')) return route.fulfill(json([]));
      return route.fulfill({ status: 204, body: '' });
    });
    await page.goto('./#/new');
    await expect(page.getByText(/What are you starting/i)).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: /A sports pool/i }).click();
    await expect(page.getByText(/What are you following/i)).toBeVisible();
    releaseEvents?.();
    await expect(page.getByText(/Live now|NHL 2026-27/i).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/What are you starting/i)).toHaveCount(0);
  });

  test('same template keeps a typed pool name; host email is kept across template switch', async ({ page }) => {
    await mockNewPoolApis(page);
    await page.goto('./#/new?pack=love-is-blind-s11&src=e2e_keep');
    await expect(page.getByLabel(/Name your pool/i)).toBeVisible({ timeout: 30_000 });
    await page.getByLabel(/Name your pool/i).fill('My Typed Pool');
    await page.getByPlaceholder(/Your name/i).fill('Alex');
    await page.getByRole('button', { name: /Use my email now/i }).click();
    await page.getByPlaceholder(/you@example.com/i).fill('alex@example.com');

    // Identical template query (src only): must not wipe the typed pool name.
    await page.evaluate(() => { window.location.hash = '#/new?pack=love-is-blind-s11&src=e2e_keep2'; });
    await expect.poll(async () => page.getByLabel(/Name your pool/i).inputValue()).toBe('My Typed Pool');
    await expect(page.getByPlaceholder(/you@example.com/i)).toHaveValue('alex@example.com');

    // Different template: default pool name refreshes; host fields stay.
    await page.evaluate(() => { window.location.hash = '#/new?comp=nhl-2026-27&kind=players&src=e2e_nhl2'; });
    await expect(page.getByText(/NHL 2026-27/i).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByPlaceholder(/you@example.com/i)).toHaveValue('alex@example.com');
    await expect(page.getByPlaceholder(/Your name/i)).toHaveValue('Alex');
  });

  // A playoff landing page's link weeks before the field is set (src/lib/comingEvents.ts): the event isn't in the
  // list, so the start page opens on the league as it stands and says when the playoff pool opens.
  test('a link to a postseason that has not opened starts on the season, with a line saying when', async ({ page }) => {
    const NFL = { ...NHL, competition: 'nfl', name: 'NFL', sport: 'nfl', kinds: ['pickem', 'survivor'], word: 'Week', open_label: 'Week 12', final_label: 'Week 18' };
    // the line is only for the weeks before the event's first game, so the page's date is fixed
    await page.clock.setFixedTime(new Date('2026-12-22T19:00:00Z'));
    await mockNewPoolApis(page);
    await page.route('**/rest/v1/rpc/pool_event_list', (route) => route.fulfill(json([NHL, NFL])));
    await page.goto('./#/new?comp=nfl-post-2026&kind=bracket&src=nfl-playoffs');
    await expect(page.getByText(/The playoff bracket opens the night the field is set/i)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/What are you starting/i)).toBeHidden();
    // the prop sheet's link says the same of the sheets, and when the Super Bowl's own opens
    await page.goto('./#/new?comp=nfl-post-2026&kind=props&src=super-bowl-props');
    await expect(page.getByText(/Playoff prop sheets open the night the field is set/i)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/The Super Bowl’s own sheet opens a week before the game, Sunday February 7/i)).toBeVisible();
    // the Super Bowl squares link, in a week whose games can each carry a grid: the pool starts on the week's picks,
    // never on a grid for whichever game is next, which the line above it says nothing about
    const GAME = { id: 71, kickoff: '2026-12-25T01:15:00Z', game_no: null, label: 'Week 16', home: 'Herons', away: 'Foxes' };
    await page.unroute('**/rest/v1/rpc/pool_event_list');
    await page.route('**/rest/v1/rpc/pool_event_list', (route) => route.fulfill(json([NHL, { ...NFL, game_grids: [GAME] }])));
    await page.goto('./#/new?comp=nfl-post-2026&kind=squares&src=super-bowl');
    await expect(page.getByText(/The Super Bowl grid opens the night the field is set/i)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/Pick.em \+ The questions|Pick.em · /i).first()).toBeVisible();
    await expect(page.getByText(/^Squares/)).toHaveCount(0);
    // a grid on this week's game is still there for the host who asks for the week itself
    await page.goto('./#/new?comp=nfl&kind=squares&src=football');
    await expect(page.getByText(/^Squares/).first()).toBeVisible({ timeout: 30_000 });
    await page.goto('./#/new?comp=nfl-post-2026&kind=bracket&src=nfl-playoffs');
    await expect(page.getByLabel(/Name your pool/i)).toBeVisible();
    await expect.poll(async () => page.getByLabel(/Name your pool/i).inputValue()).toMatch(/NFL/i);

    // once the postseason is in the list the same link opens on it, and the line is gone
    const POST = { ...NFL, competition: 'nfl-post-2026', name: 'NFL Playoffs', kinds: ['series', 'bracket'], word: null, open_round: 1, final_round: 4 };
    await page.unroute('**/rest/v1/rpc/pool_event_list');
    await page.route('**/rest/v1/rpc/pool_event_list', (route) => route.fulfill(json([NFL, POST])));
    await page.goto('./#/new?comp=nfl-post-2026&kind=bracket&src=nfl-playoffs2');
    await page.reload();
    await expect(page.getByText(/NFL Playoffs/i).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/opens the night the field is set/i)).toHaveCount(0);
  });

  // The last Sunday night of the season (the playoff rehearsal, 22 December 2026): the season has no week left to start
  // on and the playoffs aren't in the list yet. The link says so, and stops saying it once the playoffs have begun.
  test('a playoff link while the last games finish says to come back, and says nothing once the playoffs are on', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2027-01-11T04:00:00Z'));
    await mockNewPoolApis(page);
    await page.route('**/rest/v1/rpc/pool_event_list', (route) => route.fulfill(json([NHL])));
    await page.goto('./#/new?comp=nfl-post-2026&kind=bracket&src=nfl-playoffs');
    await expect(page.getByText(/The playoff bracket opens the night the field is set, Sunday January 10/i)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/Come back a little later and this link opens right on it/i)).toBeVisible();
    await expect(page.getByText(/What are you starting/i)).toBeVisible();
    await page.clock.setFixedTime(new Date('2027-02-20T04:00:00Z'));
    await page.reload();
    await expect(page.getByText(/What are you starting/i)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/opens the night the field is set/i)).toHaveCount(0);
  });

  // The hosts' page links March Madness from December (landing/host.html): until Selection Sunday the start page opens
  // on the NBA's weeks and says when the bracket opens.
  test('a March Madness link before Selection Sunday starts on the NBA, with a line saying when', async ({ page }) => {
    const NBA = { ...NHL, competition: 'nba-2026-27', name: 'NBA 2026-27', sport: 'nba', kinds: ['pickem', 'survivor', 'streak'], word: 'Week', open_label: 'Week 7', final_label: 'Week 25' };
    await page.clock.setFixedTime(new Date('2026-12-22T19:00:00Z'));
    await mockNewPoolApis(page);
    await page.route('**/rest/v1/rpc/pool_event_list', (route) => route.fulfill(json([NHL, NBA])));
    await page.goto('./#/new?comp=ncaam-2027&kind=bracket&src=hosts');
    await expect(page.getByText(/The March Madness bracket opens the night the field is set, Selection Sunday, March 14/i)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel(/Name your pool/i)).toBeVisible();
    await expect.poll(async () => page.getByLabel(/Name your pool/i).inputValue()).toMatch(/NBA/i);
  });

  // The Super Bowl prop sheet's link (landing/super-bowl-prop-sheet.html), shared for weeks: a sheet goes on a game in the
  // week before it, so from the conference finals to 7 February there is none to start, and the link opened on Pick the
  // series without a word about the sheet.
  test('a prop sheet link before its game’s week says what it is and when it opens', async ({ page }) => {
    const POST = { ...NHL, competition: 'nfl-post-2026', name: 'NFL Playoffs', sport: 'nfl', kinds: ['series'], word: null, club_word: 'team', stage: 'Super Bowl next', open_round: 4, open_label: 'Super Bowl', final_round: 4, final_label: 'Super Bowl',
      next_lock: '2027-02-14T23:30:00Z', final_starts: '2027-02-14T23:30:00Z', grids: [{ id: 1, round: 4, label: 'Super Bowl', short: 'SB', best_of: 1, starts_at: '2027-02-14T23:30:00Z', tbd: false, high: 'Herons', low: 'Foxes' }] };
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.setFixedTime(new Date('2027-02-02T19:00:00Z'));
    await mockNewPoolApis(page);
    let list: unknown[] = [NHL, POST];
    await page.route('**/rest/v1/rpc/pool_event_list', (route) => route.fulfill(json(list)));
    await page.goto('./#/new?comp=nfl-post-2026&kind=props&src=super-bowl-props');
    await expect(page.getByText('The Super Bowl prop sheet opens Sunday, February 7.')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/eight calls on one game.*add the sheet from the Host page/i)).toBeVisible();
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/props-early.png` });

    // while the sheets are on the earlier rounds it opens on one, and says when the Super Bowl's is
    await page.clock.setFixedTime(new Date('2027-01-12T19:00:00Z'));
    list = [NHL, { ...POST, kinds: ['series', 'bracket', 'props'], stage: 'Wild Card next', open_round: 1, open_label: 'Wild Card', next_lock: '2027-01-16T21:30:00Z',
      sheets: [{ id: 7, kickoff: '2027-01-16T21:30:00Z', game_no: null, label: 'Wild Card', home: 'Herons', away: 'Foxes' }] }];
    await page.reload();
    await expect(page.getByText('The Super Bowl prop sheet opens Sunday, February 7.')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/a sheet on each playoff game, starting with the next one/i)).toBeVisible();
    await expect(page.getByLabel(/Name your pool/i)).toBeVisible();

    // the week of the game there is nothing left to say, and the link is on the sheet
    await page.clock.setFixedTime(new Date('2027-02-08T19:00:00Z'));
    list = [NHL, { ...POST, kinds: ['series', 'props'], sheets: [{ id: 9, kickoff: '2027-02-14T23:30:00Z', game_no: null, label: 'Super Bowl', home: 'Herons', away: 'Foxes' }] }];
    await page.reload();
    await expect(page.getByLabel(/Name your pool/i)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/The prop sheet/).first()).toBeVisible();
    await expect(page.getByText(/prop sheet opens/i)).toHaveCount(0);
  });
});
