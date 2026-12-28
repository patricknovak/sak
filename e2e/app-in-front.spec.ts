import { expect, type Page, test } from './fixtures';
import { IN_DAYS, open, pool, seat } from './member';

// What stands in front of the page (docs/DEVELOPMENT.md §9.151): a sheet takes the keyboard in with it and hands it back,
// Escape closes the one on top, and an alert tapped while a sheet is open shows its page rather than turning it unseen
// behind the sheet. And a chart is read by sliding along it, or step by step from a keyboard.

const SEATS = [seat(1, 'Me', 'Me', 'mine', { is_commish: true }), seat(2, 'Dana', 'Dana', 'taken'), seat(3, 'Riley', 'Riley', 'taken')];
const at = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
const QUESTION = {
  id: 1, league_id: 5, title: 'Does the favourite win?', rule: 'Settled by the final score.', category: null, outcomes: [{ key: 'yes', label: 'Yes', note: '' }, { key: 'no', label: 'No', note: '' }],
  q: { yes: 60, no: 0 }, b: 100, max_stake: 500, status: 'open', closes_at: IN_DAYS(3), winner_key: null, note: null, created_by: 1, pack: null, sort: 1, created_at: at(48), resolved_at: null,
};
const call = (id: number, hours: number, yes: number) => ({ id, market_id: 1, league_id: 5, team_id: 2, outcome: 'yes', shares: 10, coins: 6, prices: { yes, no: 1 - yes }, created_at: at(hours) });
const start = (page: Page) => open(page, { ...pool(SEATS), pool_markets: [QUESTION], pool_trades: [call(1, 36, 0.55), call(2, 24, 0.62), call(3, 6, 0.65)] });

test('a sheet takes the keyboard in, gives it back, and Escape closes it', async ({ page }) => {
  await start(page);
  await page.goto('./#/');
  const more = page.getByRole('button', { name: /^More/ });
  await expect(more).toBeVisible({ timeout: 30_000 });
  await more.focus();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  const inside = () => page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'));
  await expect.poll(inside, { message: 'the keyboard is in the sheet' }).toBe(true);
  // Tab goes round what the sheet holds and never out to the page behind it
  for (let i = 0; i < 40; i++) await page.keyboard.press('Tab');
  expect(await inside()).toBe(true);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(more).toBeFocused();
});

test('an alert tapped while a sheet is open shows its page', async ({ page }) => {
  await start(page);
  await page.goto('./#/');
  await page.getByRole('button', { name: /^More/ }).click({ timeout: 30_000 });
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.evaluate(() => { location.hash = '#/questions'; });   // the way the app opens an alert's page
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Does the favourite win?').first()).toBeVisible();
});

test('a chart is read by sliding along it, and step by step from a keyboard', async ({ page }) => {
  await start(page);
  await page.goto('./#/q/1');
  const chart = page.getByRole('slider', { name: 'How the chances moved' });
  await expect(chart).toBeVisible({ timeout: 30_000 });
  await expect(chart).toHaveAttribute('aria-valuemax', '5');   // as it opened, three calls, and now
  await chart.focus();
  await page.keyboard.press('Home');
  await expect(chart).toHaveAttribute('aria-valuetext', 'As it opened: Yes 50%, No 50%');
  await page.keyboard.press('ArrowRight');
  await expect(chart).toHaveAttribute('aria-valuetext', /: Yes 55%, No 45%$/);
  // a finger that slides reads what is under it; one that scrolls the page past the chart reads nothing
  const b = (await chart.boundingBox())!;
  const finger = (type: string, x: number, y: number) => chart.dispatchEvent(type, { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: b.x + b.width * x, clientY: b.y + b.height * y, bubbles: true });
  await finger('pointerdown', 0.1, 0.5); await finger('pointermove', 0.4, 0.5); await finger('pointermove', 0.62, 0.5);
  await expect(chart).toHaveAttribute('aria-valuetext', /: Yes 62%, No 38%$/);
  await finger('pointerup', 0.62, 0.5);
  await expect(chart).toHaveAttribute('aria-valuenow', '5');
  await finger('pointerdown', 0.1, 0.1); await finger('pointermove', 0.11, 0.6); await finger('pointercancel', 0.11, 0.6);
  await expect(chart).toHaveAttribute('aria-valuenow', '5');
});
