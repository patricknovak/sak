import { expect, test } from './fixtures';
import { devices } from '@playwright/test';

// Opened from an iPhone's Home Screen the site starts on a picture the page named, or on a white screen (src/lib/homeIcon.ts,
// docs/DEVELOPMENT.md §9.167). The phone draws its own, and it is the page's launch screen to the dot, or the mark would jump
// as one takes the other's place. That an iPhone takes it only a real one shows.
const as = (name: string, width: number, height: number) => { const { defaultBrowserType: _engine, ...d } = devices[name]; return { ...d, viewport: { width, height }, screen: { width, height } }; };
const phone = as('iPhone 13', 390, 844), iPad = as('iPad Pro 11', 834, 1194);
const PICTURES = 'link[rel="apple-touch-startup-image"]';

for (const [name, device, at, sizes] of [
  ['an iPhone', phone, '', [['(orientation: portrait)', '1170x2532']]],
  ['an iPhone, on SaK’s own address', phone, 'sak.', [['(orientation: portrait)', '1170x2532']]],
  ['an iPad', iPad, '', [['(orientation: portrait)', '1668x2388'], ['(orientation: landscape)', '2388x1668']]],
] as const) test.describe(name, () => {
  test.use(device);
  test('starts on a picture of the page as it opens', async ({ page, baseURL }) => {
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true }));
    let go = () => {};
    const held = new Promise<void>((ok) => { go = ok; });
    await page.route('**/assets/index-*.js', async (route) => { await held; await route.continue(); });
    await page.goto(baseURL!.replace(/\/\/[^:/]+/, `//${at}localhost`), { waitUntil: 'commit' });
    await expect(page.locator(at ? '#launch img' : '#launch svg')).toBeVisible();
    if (at) await page.locator('#launch img').evaluate((i: HTMLImageElement) => i.decode()); // a crest has a size before it is here
    const opening = (await page.screenshot({ animations: 'disabled' })).toString('base64'); // past its coming in, and no ring round it
    go();
    await expect(page.locator(PICTURES)).toHaveCount(sizes.length, { timeout: 20_000 });
    const seen = await page.locator(PICTURES).evaluateAll(async (links, shot) => {
      const read = async (src: string) => {
        const i = new Image(); i.src = src; await i.decode();
        const c = document.createElement('canvas'), w = c.width = i.naturalWidth, h = c.height = i.naturalHeight;
        const g = c.getContext('2d')!; g.drawImage(i, 0, 0);
        const dots = g.getImageData(0, 0, w, h).data, box = [w, h, 0, 0]; // where the mark stands on the dark ground
        for (let y = 0, at = 0; y < h; y++) for (let x = 0; x < w; x++, at += 4) if (dots[at] + dots[at + 1] + dots[at + 2] > 90) box.splice(0, 4, Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y));
        return { w, h, dots, box };
      };
      const page = await read(`data:image/png;base64,${shot}`), out = [];
      for (const l of links as HTMLLinkElement[]) {
        const p = await read(l.href);
        let off = 0;
        if (p.w === page.w) for (let i = 0; i < p.dots.length; i++) off += Math.abs(p.dots[i] - page.dots[i]);
        out.push({ media: l.media, size: `${p.w}x${p.h}`, moved: Math.max(...p.box.map((v, i) => Math.abs(v - page.box[i]))), off: off / 4 / ((page.box[2] - page.box[0]) * (page.box[3] - page.box[1])) });
      }
      return out;
    }, opening);
    expect(seen.map((s) => [s.media, s.size]).sort()).toEqual(sizes.map((s) => [...s]).sort());
    const upright = seen.find((s) => s.media.includes('portrait'))!;
    expect(upright.moved, 'dots of the screen the mark moves by').toBeLessThanOrEqual(1);
    expect(upright.off, 'of 255, what a dot of the mark changes by').toBeLessThan(6);
  });
});

// An iPhone lays the page out for its whole screen, and a blink later for what its bars leave of it, or for all but its clock's
// height from a Home Screen: a mark in the middle of the page was seen to jump by half of that
for (const [name, device, home, after, middle] of [
  ['Safari on an iPhone', phone, false, 700, 354], ['an iPhone’s Home Screen', phone, true, 797, 422],
  ['Safari on an iPad', iPad, false, 1100, 549], ['an iPad’s Home Screen', iPad, true, 1162, 597],
] as const) test.describe(name, () => {
  test.use(device);
  test('has the opening mark in one place, whatever the bars take', async ({ page }) => {
    await page.addInitScript((standalone) => Object.defineProperty(Navigator.prototype, 'standalone', { get: () => standalone }), home);
    await page.route('**/assets/index-*.js', () => { /* never answered: the page stays at its opening */ });
    await page.goto('/', { waitUntil: 'commit' });
    const mark = page.locator('#launch svg'), at = async () => { const b = (await mark.boundingBox())!; return [b.width, b.x + b.width / 2, b.y + b.height / 2].map(Math.round); };
    await expect(mark).toBeVisible();
    const first = await at();
    expect(first).toEqual([Math.round(device.screen.height * .183), device.screen.width / 2, middle]);
    await page.setViewportSize({ width: device.viewport.width, height: after });
    expect(await at()).toEqual(first);
    // and with less room than that, it stays in sight and near the middle
    await page.setViewportSize({ width: device.viewport.width, height: 420 });
    expect((await at())[2]).toBeLessThanOrEqual(420 * .56 + 1);
  });
});

test('a computer is given none', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#launch')).toHaveCount(0);
  await page.waitForTimeout(5500);
  await expect(page.locator(PICTURES)).toHaveCount(0);
});
