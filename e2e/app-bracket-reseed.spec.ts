import { expect, type Page, test } from './fixtures';

// The NFL bracket from wild card weekend (migration 375, src/components/Bracket.tsx): the 1 seed sits out the wild card
// round, then meets the lowest seed left; the other two meet. A divisional game offers the pair the member's own wild
// card picks make, and changing a wild card pick re-pairs the round and drops a later pick it no longer offers.

const USER_ID = 'e2e-reseed-host';
const later = new Date(Date.now() + 6 * 864e5).toISOString();
type Conf = 'AFC' | 'NFC';
const club = (conf: Conf, seed: number) => ({ id: (conf === 'AFC' ? 100 : 200) + seed, name: `${conf} Seed ${seed}`, short: `${conf[0]}S${seed}`, logo: null, color: null });
const blank = { high_wins: 0, low_wins: 0, winner: null, state: 'scheduled', starts_at: later, best_of: 1 };
// the 13 slots as the board sends them: each conference's games together, the AFC's first
const series = [
  ...(['AFC', 'NFC'] as Conf[]).flatMap((c, k) => [[2, 7], [3, 6], [4, 5]].map(([h, l], i) => ({ ...blank, id: 10 + k * 3 + i, round: 1, pos: k * 3 + i, conf: c,
    label: 'Wild Card', short: `${c} WC`, points: 1, next: 20 + k * 2, high: club(c, h), low: club(c, l) }))),
  ...(['AFC', 'NFC'] as Conf[]).flatMap((c, k) => [0, 1].map((i) => ({ ...blank, id: 20 + k * 2 + i, round: 2, pos: k * 2 + i, conf: c,
    label: 'Divisional', short: `${c} DIV`, points: 2, next: 30 + k, high: null, low: null }))),
  ...(['AFC', 'NFC'] as Conf[]).map((c, k) => ({ ...blank, id: 30 + k, round: 3, pos: k, conf: c, label: 'Championship', short: `${c} CC`, points: 4, next: 40, high: null, low: null })),
  { ...blank, id: 40, round: 4, pos: 0, conf: null, label: 'Super Bowl LXI', short: 'SB', points: 8, next: null, high: null, low: null },
];
const seeds = Object.fromEntries((['AFC', 'NFC'] as Conf[]).flatMap((c) => [1, 2, 3, 4, 5, 6, 7].map((s) => [String(club(c, s).id), s])));
const BOARD = {
  id: 61, me: 1, kind: 'bracket', title: 'The bracket', status: 'open', winners: null, competition: 'nfl-post-2026', competition_name: 'NFL Playoffs',
  words: { cap: 150, score: 'points', start: 'kickoff' },
  rules: { points: { 1: 1, 2: 2, 3: 4, 4: 8 }, preset: 'classic', tiebreak: true, from_round: 1, games_bonus: 0 },
  rounds: [{ label: 'Wild Card', round: 1, best_of: 1 }, { label: 'Divisional', round: 2, best_of: 1 }, { label: 'Championship', round: 3, best_of: 1 }, { label: 'Super Bowl LXI', round: 4, best_of: 1 }],
  table: [{ team_id: 1, points: 0, possible: 30, right: 0, exact: 0, picked: 0, tiebreak: null }],
  bracket: { locks_at: later, locked: false, series, mine: null, picked: 0, lengths: null, games_bonus: 0, champions: null,
    tiebreak: { locks_at: later, locked: false, mine: null, label: 'Super Bowl LXI' },
    reseed: { seeds, byes: [{ conf: 'AFC', club: club('AFC', 1) }, { conf: 'NFC', club: club('NFC', 1) }] } },
};
const LIST = [{ id: 61, kind: 'bracket', title: 'The bracket', status: 'open', locked: false, to_pick: 1, next_lock: later, from_round: 1, competition: 'nfl-post-2026', series: null, fixture: null, drawn: null }];

function json(data: unknown) {
  return { status: 200, contentType: 'application/json', headers: { 'content-range': Array.isArray(data) ? `0-${Math.max(data.length - 1, 0)}/${data.length}` : '0-0/1' }, body: JSON.stringify(data) };
}

async function asMember(page: Page, board: () => unknown = () => BOARD, picked: (body: { p_thing: string; p_pick: unknown }) => void = () => {}) {
  await page.addInitScript((id) => {
    localStorage.setItem('sak-remember', '1');
    localStorage.setItem('sp_analytics_consent', 'denied');
    localStorage.setItem('sp_ads_consent', 'denied');
    localStorage.setItem('sak-auth', JSON.stringify({ access_token: 'e2e-access', refresh_token: 'e2e-refresh', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer',
      user: { id, aud: 'authenticated', role: 'authenticated', email: 'e2e-reseed@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' } }));
  }, USER_ID);
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/auth/v1/user')) return route.fulfill(json({ id: USER_ID, email: 'e2e-reseed@example.com', role: 'authenticated', aud: 'authenticated' }));
    if (url.includes('/auth/v1/')) return route.fulfill(json({}));
    if (url.includes('/rest/v1/rpc/')) {
      const name = url.split('/rest/v1/rpc/')[1]?.split('?')[0] ?? '';
      if (name === 'pool_games_list') return route.fulfill(json(LIST));
      if (name === 'pool_game_board') return route.fulfill(json(board()));
      if (name === 'pool_game_pick') { picked(route.request().postDataJSON()); return route.fulfill(json({})); }
      return route.fulfill(json(null));
    }
    if (url.includes('/rest/v1/teams')) return route.fulfill(json([{ id: 1, name: 'Sam', abbrev: 'SAM', gm_name: 'Sam', login_email: 'e2e-reseed@example.com', user_id: USER_ID, color: '#4ade80', emoji: '🏈', motto: null, fav_nhl: null, is_commish: true, joined_season: null, auto_lineup: false, autodraft: false, keepers_submitted: false, last_seen: null, auto_mode: 'off', auto_basis: 'proj', lineup_touched: null, role: 'gm', perms: {}, tv: {} }]));
    if (url.includes('/rest/v1/league') && !url.includes('leagues')) return route.fulfill(json({ league_id: 7, name: 'Wild Card Club', season: '2026', phase: 'season', format: 'season' }));
    if (url.includes('/rest/v1/leagues')) return route.fulfill(json({ brand: null, short_name: 'WCC', sport: 'nfl', kind: 'predict' }));
    if (url.includes('/rest/v1/draft_state')) return route.fulfill(json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null }));
    if (url.includes('/rest/v1/')) return route.fulfill(json([]));
    return route.fulfill({ status: 204, body: '' });
  });
}

// a game's card, by its short name and its place among the cards with that name
const card = (page: Page, short: string, i = 0) => page.locator('div.card', { has: page.getByText(short, { exact: true }) }).nth(i);

test('a reseeded bracket pairs the divisional round from the member\'s own wild card picks', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await asMember(page);
  await page.goto('./#/picks?g=61');
  await expect(page.getByText(/The NFL reseeds/)).toBeVisible({ timeout: 30_000 });
  // before the wild card picks: the 1 seed waits in the first divisional game
  await expect(card(page, 'AFC DIV', 0).getByRole('button', { name: /AFC Seed 1/ })).toBeVisible();
  // the AFC's 2, 6 and 4 through: the 1 meets the 6, the 2 the 4
  await card(page, 'AFC WC', 0).getByRole('button', { name: /AFC Seed 2/ }).click();
  await card(page, 'AFC WC', 1).getByRole('button', { name: /AFC Seed 6/ }).click();
  await card(page, 'AFC WC', 2).getByRole('button', { name: /AFC Seed 4/ }).click();
  await expect(card(page, 'AFC DIV', 0).getByRole('button')).toHaveText([/AFC Seed 1/, /AFC Seed 6/]);
  await expect(card(page, 'AFC DIV', 1).getByRole('button')).toHaveText([/AFC Seed 2/, /AFC Seed 4/]);
  await card(page, 'AFC DIV', 0).getByRole('button', { name: /AFC Seed 6/ }).click();
  await card(page, 'AFC DIV', 1).getByRole('button', { name: /AFC Seed 2/ }).click();
  await expect(card(page, 'AFC CC').getByRole('button')).toHaveText([/AFC Seed 6/, /AFC Seed 2/]);
  if (process.env.SHOT) { await card(page, 'AFC DIV', 0).scrollIntoViewIfNeeded(); await page.screenshot({ path: process.env.SHOT }); }
  // the 3 beats the 6 after all: the 4 is now the lowest seed left, so the 1 meets the 4 and the 2 the 3, and the 6's
  // divisional win goes; the 2's stays, since the 2 is still in the second game
  await card(page, 'AFC WC', 1).getByRole('button', { name: /AFC Seed 3/ }).click();
  await expect(card(page, 'AFC DIV', 0).getByRole('button')).toHaveText([/AFC Seed 1/, /AFC Seed 4/]);
  await expect(card(page, 'AFC DIV', 1).getByRole('button')).toHaveText([/AFC Seed 2/, /AFC Seed 3/]);
  await expect(card(page, 'AFC DIV', 0).locator('svg.lucide-check')).toHaveCount(0);
  await expect(card(page, 'AFC DIV', 1).locator('svg.lucide-check')).toHaveCount(1);
  await expect(card(page, 'AFC CC').getByText(/Pick the game before/)).toHaveCount(1);
});

// ───────────── the playoff rehearsal (22 December 2026) ─────────────
const withBracket = (over: Record<string, unknown>) => ({ ...BOARD, bracket: { ...BOARD.bracket, ...over } });
const pickAll = async (page: Page) => {
  for (const [short, n] of [['AFC WC', 3], ['NFC WC', 3], ['AFC DIV', 2], ['NFC DIV', 2], ['AFC CC', 1], ['NFC CC', 1], ['SB', 1]] as const)
    for (let i = 0; i < n; i++) await card(page, short, i).getByRole('button').first().click();
};

test('a half-filled bracket is still there after leaving, and goes in whole with its tiebreak', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const sent: { p_thing: string; p_pick: any }[] = [];
  await asMember(page, () => BOARD, (b) => sent.push(b));
  await page.goto('./#/picks?g=61');
  await expect(page.getByText(/0 of 13 picked/)).toBeVisible({ timeout: 30_000 });
  await card(page, 'AFC WC', 0).getByRole('button', { name: /AFC Seed 2/ }).click();
  await card(page, 'NFC WC', 1).getByRole('button', { name: /NFC Seed 6/ }).click();
  await expect(page.getByText(/Kept on this computer while you finish/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/2 of 13 picked/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: '11 still to pick' })).toBeDisabled();
  await pickAll(page);
  await page.getByRole('button', { name: 'Lock in my bracket' }).click();
  // the 45 on screen is the member's tiebreak, whether they touched it or not
  await expect.poll(() => sent.map((x) => x.p_thing)).toEqual(['bracket', 'tiebreak']);
  expect(Object.keys(sent[0].p_pick.winners)).toHaveLength(13);
  expect(sent[1].p_pick).toEqual({ runs: 45 });
  // in, so nothing is left behind on the phone
  await expect.poll(() => page.evaluate(() => localStorage.getItem('sak-bracket-61-1'))).toBeNull();
});

test('a seed corrected before the lock asks again for the picks it broke', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const w = (c: Conf, k: number) => ({ [10 + k * 3]: club(c, 2).id, [11 + k * 3]: club(c, 6).id, [12 + k * 3]: club(c, 4).id, [20 + k * 2]: club(c, 1).id, [21 + k * 2]: club(c, 2).id, [30 + k]: club(c, 1).id });
  const mine = { ...w('AFC', 0), ...w('NFC', 1), 40: club('AFC', 1).id };
  const eight = { ...club('AFC', 6), id: 108, name: 'AFC Late Correction' };
  await asMember(page, () => ({ ...withBracket({ mine, series: series.map((s) => (s.id === 11 ? { ...s, low: eight } : s)), reseed: { ...BOARD.bracket.reseed, seeds: { ...seeds, 108: 6 } } }) }));
  await page.goto('./#/picks?g=61');
  await expect(page.getByText(/A matchup changed since you picked/)).toBeVisible({ timeout: 30_000 });
  // the 6 is gone, and with it the 2's divisional game, which needs all three wild card winners
  await expect(page.getByRole('button', { name: '2 still to pick' })).toBeDisabled();
  await card(page, 'AFC WC', 1).getByRole('button', { name: /AFC Late Correction/ }).click();
  await card(page, 'AFC DIV', 1).getByRole('button', { name: /AFC Seed 2/ }).click();
  await expect(page.getByRole('button', { name: 'Save my changes' })).toBeEnabled();
});

test('someone who comes in after the lock is told so, and sees the real games', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const gone = new Date(Date.now() - 36e5).toISOString();
  await asMember(page, () => withBracket({ locks_at: gone, locked: true, champions: [], tiebreak: { ...BOARD.bracket.tiebreak, locks_at: gone, locked: true } }));
  await page.goto('./#/picks?g=61');
  await expect(page.getByText(/The bracket locked at the first game/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('No bracket this time')).toBeVisible();
  await expect(page.getByText(/Pick the game before/)).toHaveCount(0);
  await expect(card(page, 'AFC WC', 0).getByRole('button').first()).toBeDisabled();
  await expect(page.getByRole('button', { name: /still to pick|Lock in/ })).toHaveCount(0);
});

// the first wild card kickoff, Saturday 16 January 2027 at 21:30 UTC, on a phone in each place. British Columbia stays
// at UTC-7 from this winter, so Vancouver is two hours behind Eastern; Seattle and Los Angeles are still three.
for (const [timezoneId, time] of [['America/New_York', '4:30 PM'], ['America/Vancouver', '2:30 PM'], ['America/Los_Angeles', '1:30 PM']] as const) {
  test.describe(timezoneId, () => {
    test.use({ timezoneId, locale: 'en-US' });
    test(`the lock reads ${time} in ${timezoneId}`, async ({ page }) => {
      const kick = '2027-01-16T21:30:00Z';
      await asMember(page, () => withBracket({ locks_at: kick, series: series.map((s) => (s.id === 13 ? { ...s, starts_at: kick } : s)) }));
      await page.goto('./#/picks?g=61');
      await expect(page.getByText(new RegExp(`locks Sat, Jan 16, ${time.replace(' ', '\\s')}`))).toBeVisible({ timeout: 30_000 });
    });
  });
}

test('a bracket that saves without its tiebreak shows as in, and says only the tiebreak is left', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let mine: Record<string, number> | null = null;
  const sent: string[] = [];
  await asMember(page, () => withBracket({ mine, picked: mine ? 13 : 0 }), (b) => { sent.push(b.p_thing); if (b.p_thing === 'bracket') mine = (b.p_pick as { winners: Record<string, number> }).winners; });
  // the connection drops between the two saves
  let down = true;
  await page.route('**/rest/v1/rpc/pool_game_pick', (route) => (down && route.request().postDataJSON().p_thing === 'tiebreak' ? route.abort() : route.fallback()));
  await page.goto('./#/picks?g=61');
  await expect(page.getByText(/0 of 13 picked/)).toBeVisible({ timeout: 30_000 });
  await pickAll(page);
  await page.getByRole('button', { name: 'Lock in my bracket' }).click();
  await expect(page.getByText(/Your picks are saved, but the tiebreaker isn’t/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Your bracket is in' })).toBeVisible();
  await expect(page.getByText(/13 of 13 picked/)).toBeVisible();
  // and the number goes in by itself
  down = false;
  await page.getByRole('button', { name: 'Save 45 points' }).click();
  await expect.poll(() => sent).toEqual(['bracket', 'tiebreak']);
});
