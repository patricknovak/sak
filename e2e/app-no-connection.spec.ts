import { expect, test, type Page } from './fixtures';
import { open, pool, seat } from './member';
import { ownSite } from './ownSite';

// The website opens with no signal (public/sw.js, src/lib/keepSite.ts, index.html, docs/DEVELOPMENT.md §9.166): a member's
// browser keeps the site's own files, as the store app carries them. Chromium against a server the test can take away,
// slow down or move on to a new version (ownSite.ts); the league is made up and Supabase is stood in for.

const QUESTION = { id: 1, league_id: 5, title: 'Which film wins Best Picture?', category: 'The big one', outcomes: [{ key: 'a', label: 'Hamnet' }, { key: 'b', label: 'Sinners' }], q: { a: 0, b: 0 }, b: 50, max_stake: 100, status: 'open', closes_at: new Date(Date.now() + 72 * 36e5).toISOString(), winner_key: null, note: null, sort: 1, created_at: new Date().toISOString() };
const WORLD = { ...pool([seat(1, 'New Face', 'New Face', 'mine'), seat(2, 'Sam', 'Sam', 'taken')]), pool_markets: [QUESTION] };

const version = (page: Page) => page.evaluate(() => document.querySelector<HTMLScriptElement>('script[type="module"][src]')!.src.split('/').pop()!.replace('.js', ''));
// the versions of the site this browser has whole, oldest first
const kept = (page: Page) => page.evaluate(async () => {
  const out: string[] = [];
  for (const n of await caches.keys()) if (await (await caches.open(n)).match(new URL('./', location.href).href)) out.push(n.replace('sp-site:', ''));
  return out;
});
// what the same file is called in the server's second version (ownSite.ts)
const two = (v: string) => `${v.slice(0, -2)}v2`;
const files = (page: Page, name: string) => page.evaluate(async (n) => (await (await caches.open(`sp-site:${n}`)).keys()).map((r) => new URL(r.url).pathname), name);

async function member(page: Page, url: string) {
  await open(page, WORLD, {}, false);
  await page.addInitScript(() => sessionStorage.setItem('sp-keep-site', '1'));
  await page.goto(url);
  await expect(page.getByText(QUESTION.title).first()).toBeVisible({ timeout: 30_000 });
}
const noLine = (page: Page) => page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', (route) => route.abort('internetdisconnected'));

const again = async (page: Page, url: string) => { await page.goto('about:blank'); await page.goto(url, { waitUntil: 'commit' }); };
const opened = (page: Page, ms = 15_000) => expect(page.getByText(QUESTION.title).first()).toBeVisible({ timeout: ms });

test('with no connection at all, a member’s browser opens the site on the pool it last saw', async ({ page }) => {
  const site = await ownSite();
  await member(page, site.url);
  const v = await version(page);
  await expect.poll(() => kept(page), { timeout: 30_000 }).toEqual([v]);
  // the page, its files and what this phone went on to use: the places in the dock are fetched ahead
  await expect.poll(async () => (await files(page, v)).some((f) => /\/Chat-/.test(f)), { timeout: 30_000 }).toBe(true);
  const all = await files(page, v);
  expect(all.filter((f) => !/^\/(assets\/[\w.-]+\.(js|css|woff2)|[\w-]+\.(svg|png))?$/.test(f)), 'the site’s own files and nothing else').toEqual([]);

  site.down = true; await noLine(page);
  await again(page, site.url);
  await opened(page);
  // the rest of the app is there too: a page in the dock opens, and one this phone never had says why it doesn't
  await page.goto(`${site.url}#/chat`);
  await expect(page.getByRole('heading', { name: 'Chat' }).first()).toBeAttached();
  await page.goto(`${site.url}#/calibration`);
  const lost = page.getByRole('heading', { name: 'Couldn’t load this page' });
  await expect(lost).toBeVisible({ timeout: 20_000 });
  site.down = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(lost).toHaveCount(0, { timeout: 20_000 });
  site.close();
});

test('a site too slow to wait for: what is kept opens after three seconds', async ({ page }) => {
  const site = await ownSite();
  await member(page, site.url);
  await expect.poll(() => kept(page), { timeout: 30_000 }).toHaveLength(1);
  site.slow = { files: /^index\.html$/, ms: 25_000 };
  const t = Date.now();
  await again(page, site.url);
  await opened(page);
  expect(Date.now() - t).toBeGreaterThan(2500);
  expect(Date.now() - t).toBeLessThan(9000);
  site.close();
});

test('an update is on the phone the next time the site is opened, and the version before stays until the one after', async ({ page }) => {
  const site = await ownSite();
  await member(page, site.url);
  const v = await version(page);
  await expect.poll(() => kept(page), { timeout: 30_000 }).toEqual([v]);
  site.version = 2;
  await again(page, site.url);
  await opened(page);
  expect(await version(page)).toBe(two(v));
  await expect.poll(() => kept(page), { timeout: 30_000 }).toEqual([v, two(v)]);
  site.down = true; await noLine(page);
  await again(page, site.url);
  await opened(page);
  expect(await version(page), 'the newest of the two').toBe(two(v));
  site.close();
});

test('an update nobody noticed: with no signal after it, the pages this phone opened before it still open', async ({ page }) => {
  const site = await ownSite();
  await member(page, site.url);
  const v = await version(page);
  await expect.poll(() => kept(page), { timeout: 30_000 }).toEqual([v]);
  // a page that isn't in the dock, so nothing fetches it ahead
  await page.goto(`${site.url}#/calibration`);
  await expect.poll(async () => (await files(page, v)).some((f) => /\/Calibration-/.test(f)), { timeout: 30_000 }).toBe(true);
  // the update comes in on a slow line, behind the version that opens (a page with a test on it is opened as one loaded
  // again is, which gives the site eight seconds)
  site.version = 2; site.slow = { files: /^index\.html$/, ms: 9000 };
  await again(page, site.url);
  await opened(page);
  expect(await version(page)).toBe(v);
  await expect.poll(() => kept(page), { timeout: 30_000 }).toEqual([v, two(v)]);
  site.down = true; await noLine(page);
  await again(page, site.url);
  await opened(page);
  expect(await version(page)).toBe(two(v));
  await page.goto(`${site.url}#/calibration`);
  // the page itself is there: these are its own words, about what it reads
  await expect(page.getByText('Couldn’t load the record just now.')).toBeVisible({ timeout: 20_000 });
  site.close();
});

test('an update whose files don’t come: the version before opens in its place, and the new one the next time', async ({ page }) => {
  const site = await ownSite();
  await member(page, site.url);
  const v = await version(page);
  await expect.poll(() => kept(page), { timeout: 30_000 }).toEqual([v]);
  // the new page is out and its first script isn't there yet
  site.version = 2; site.gone = /assets\/index-.*v2\.js$/;
  await again(page, site.url);
  await opened(page);
  expect(await version(page)).toBe(v);
  site.gone = null;
  await again(page, site.url);
  await opened(page);
  expect(await version(page)).toBe(two(v));
  site.close();
});

test('an update on a slow line: the version before opens after eight seconds, with the new one coming in behind it', async ({ page }) => {
  const site = await ownSite();
  await member(page, site.url);
  const v = await version(page);
  await expect.poll(() => kept(page), { timeout: 30_000 }).toEqual([v]);
  site.version = 2; site.slow = { files: /assets\/index-.*v2\.js$/, ms: 14_000 };
  await again(page, site.url);
  await expect(page.locator('#launch')).toBeVisible();
  await opened(page, 20_000);
  expect(await version(page)).toBe(v);
  await expect.poll(() => kept(page), { timeout: 30_000 }).toEqual([v, two(v)]);
  site.close();
});

test('nobody signed in, and the store app: nothing is kept', async ({ page, browser }) => {
  const site = await ownSite();
  await page.addInitScript(() => sessionStorage.setItem('sp-keep-site', '1'));
  await page.goto(site.url);
  await expect(page.locator('#launch')).toHaveCount(0);
  await page.waitForTimeout(6000);
  expect(await page.evaluate(async () => [(await navigator.serviceWorker.getRegistrations()).length, (await caches.keys()).length])).toEqual([0, 0]);
  const app = await (await browser.newContext()).newPage();
  await open(app, WORLD);
  await app.addInitScript(() => sessionStorage.setItem('sp-keep-site', '1'));
  await app.goto(site.url);
  await opened(app, 30_000);
  await app.waitForTimeout(6000);
  expect(await app.evaluate(async () => [(await navigator.serviceWorker.getRegistrations()).length, (await caches.keys()).length])).toEqual([0, 0]);
  await app.context().close();
  site.close();
});

test('the mark is there before the site’s files are, a slow line is told so, and a file that never comes is asked for again', async ({ page }) => {
  const site = await ownSite();
  site.slow = { files: /\.css$/, ms: 9500 };
  await page.goto(site.url, { waitUntil: 'commit' });
  await expect(page.locator('#launch svg')).toBeVisible();
  await expect.poll(() => page.evaluate(() => performance.getEntriesByName('first-contentful-paint').length), { timeout: 3000 }).toBe(1);
  // an iPhone's browser shows nothing while a stylesheet is on its way, wherever its link stands: it isn't asked for by a link
  expect(await page.locator('link[rel="stylesheet"], link[rel="modulepreload"]').count()).toBe(0);
  await expect(page.getByText('Still loading. Your signal looks slow.')).toBeVisible({ timeout: 12_000 });
  await expect(page.locator('#launch')).toHaveCount(0, { timeout: 15_000 });

  // no worker here, and the first script isn't there: three goes by itself, then it is the reader's to say
  site.slow = null; site.gone = /assets\/index-.*\.js$/; site.asked.length = 0;
  await again(page, site.url);
  await expect(page.getByText('Super Pools didn’t load.')).toBeVisible({ timeout: 30_000 });
  expect(site.asked.filter((x) => x === 'GET /').length).toBe(4);
  site.gone = null;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('#launch')).toHaveCount(0, { timeout: 15_000 });
  site.close();
});

test('a line that goes quiet, with nothing said to have failed: before long there is a button that loads the page again', async ({ page }) => {
  const site = await ownSite();
  site.slow = { files: /assets\/index-.*\.js$/, ms: 90_000 };
  await page.clock.install();
  await page.goto(site.url, { waitUntil: 'commit' });
  await expect(page.locator('#launch svg')).toBeVisible();
  await page.clock.runFor(9000);
  const again = page.getByRole('button', { name: 'Try again' });
  await expect(page.getByText('Still loading. Your signal looks slow.')).toBeVisible();
  await expect(again).toHaveCount(0);
  await page.clock.runFor(12_000);
  await expect(again).toBeVisible();
  site.slow = null; site.asked.length = 0;
  await again.click();
  await expect(page.locator('#launch')).toHaveCount(0, { timeout: 15_000 });
  expect(site.asked.filter((x) => x === 'GET /').length).toBe(1);
  site.close();
});

// The first visit, on a line that drops. An iPhone's browser never looks again for a script the page couldn't have while
// the page is open, and remembers one named in a link through every load after it (WebKit 319492 and 270357): so no such
// link is in the page, and each file is asked for until it is here before the page is loaded again
const loads = (site: { asked: string[] }) => site.asked.filter((x) => x === 'GET /').length;
const asks = (site: { asked: string[] }, file: string) => site.asked.filter((x) => x.includes(file)).length;
// The browser has given a script up when the page hears its error, and not before. Against a line that drops Chromium asks
// again by itself, five to sixteen times here, and a count of asks doesn't say it has stopped: with the line brought back
// on a count, one of the browser's own asks got through about one run in ten, and the page opened in the load it was in,
// with nothing left for the journey to see (31 December 2026, docs/DEVELOPMENT.md §9.192)
const hearsGivenUp = () => window.addEventListener('error', (e) => {
  if (/\/react-/.test((e.target as HTMLScriptElement | null)?.src ?? '')) (window as unknown as { gaveUp: boolean }).gaveUp = true;
}, true);
const givenUp = (page: Page) => page.waitForFunction(() => (window as unknown as { gaveUp?: boolean }).gaveUp, null, { timeout: 15_000 });

test('a first visit cut off half way: the file is asked for until it is here, and the page is loaded again just once', async ({ page }) => {
  const site = await ownSite();
  site.cut = /assets\/react-/;
  await page.goto(site.url, { waitUntil: 'commit' });
  await expect.poll(() => asks(site, '/react-'), { timeout: 15_000 }).toBeGreaterThan(2);
  const first = await page.locator('script[type="module"][src]').evaluateAll((l) => l.map((s) => (s as HTMLScriptElement).src.split('/').pop()!));
  expect(first[0]).toMatch(/^index-/);
  expect(first.length, 'the files the first script needs are named in the page').toBeGreaterThan(5);
  // a few goes, and it says what is the matter; the mark is still there and so is the page
  await expect(page.getByText('Super Pools didn’t load.')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#launch svg')).toBeVisible();
  const asked = asks(site, '/react-');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Trying again…')).toBeVisible();
  await expect.poll(() => asks(site, '/react-')).toBeGreaterThan(asked);
  expect(loads(site)).toBe(1);
  site.cut = null;
  await expect(page.locator('#launch')).toHaveCount(0, { timeout: 20_000 });
  expect(loads(site)).toBe(2);
  site.close();
});

test('a browser that never says the page is loaded, once a script others lean on has failed, opens as soon', async ({ page }) => {
  // an iPhone on iOS 18 leaves the scripts that lean on it waiting, and its load event with them, for eighty seconds
  const site = await ownSite();
  await page.addInitScript(() => window.addEventListener('load', (e) => e.stopImmediatePropagation()));
  await page.addInitScript(hearsGivenUp);
  site.cut = /assets\/react-/;
  await page.goto(site.url, { waitUntil: 'commit' });
  await givenUp(page);
  site.cut = null;
  await expect(page.locator('#launch')).toHaveCount(0, { timeout: 8000 });
  expect(loads(site)).toBe(2);
  site.close();
});

test('the page asked for again and never answered: the button asks for it once more', async ({ page }) => {
  const site = await ownSite();
  site.cut = /assets\/react-/;
  site.slow = { files: { test: (path: string) => path === 'index.html' && loads(site) === 2 } as RegExp, ms: 90_000 };
  // a page on its way out can't be looked into from here: it presses its own button, and its half minutes are three seconds
  await page.addInitScript(() => {
    const later = window.setTimeout;
    window.setTimeout = ((f: () => void, ms = 0, ...a: []) => later(f, ms > 5000 ? ms / 10 : ms, ...a)) as typeof window.setTimeout;
    const look = setInterval(() => {
      const b = document.querySelector<HTMLButtonElement>('#launch button');
      if (b && sessionStorage.getItem('sp-again')) { clearInterval(look); b.click(); }
    }, 100);
  });
  await page.addInitScript(hearsGivenUp);
  await page.goto(site.url, { waitUntil: 'commit' });
  await givenUp(page);
  site.cut = null;
  await expect.poll(() => loads(site), { timeout: 15_000 }).toBe(3);
  await expect(page.locator('#launch')).toHaveCount(0, { timeout: 15_000 });
  expect(loads(site)).toBe(3);
  site.close();
});

test('a browser that has the worker for its alerts and nothing kept yet gets the same', async ({ page }) => {
  const site = await ownSite();
  await page.goto(site.url);
  await expect(page.locator('#launch')).toHaveCount(0);
  await page.evaluate(() => navigator.serviceWorker.register('./sw.js'));
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  site.cut = /assets\/react-/; site.asked.length = 0;
  await again(page, site.url);
  await expect(page.getByText('Super Pools didn’t load.')).toBeVisible({ timeout: 15_000 });
  expect(loads(site), 'it isn’t loaded again and again for a version that isn’t there').toBe(1);
  site.cut = null;
  await expect(page.locator('#launch')).toHaveCount(0, { timeout: 20_000 });
  expect(loads(site)).toBe(2);
  site.close();
});

test('the stylesheet is the one that didn’t come: nothing is drawn without it, and the page isn’t loaded again for it', async ({ page }) => {
  const site = await ownSite();
  site.cut = /\.css$/;
  // whatever the app draws, or takes the mark away for, while the page has no stylesheet
  await page.addInitScript(() => new MutationObserver(() => {
    const root = document.getElementById('root'), sheet = document.querySelector<HTMLLinkElement>('link[data-rel="stylesheet"]');
    if (root && (root.innerText || !document.getElementById('launch')) && !sheet?.sheet?.cssRules.length) sessionStorage.setItem('bare', '1');
  }).observe(document, { childList: true, subtree: true }));
  await page.goto(site.url, { waitUntil: 'commit' });
  await expect.poll(() => asks(site, '.css'), { timeout: 15_000 }).toBeGreaterThan(2);
  await expect(page.locator('#launch svg')).toBeVisible();
  site.cut = null;
  await expect(page.locator('#launch')).toHaveCount(0, { timeout: 20_000 });
  expect(await page.evaluate(() => sessionStorage.getItem('bare'))).toBeNull();
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain('Inter');
  expect(loads(site)).toBe(1);
  site.close();
});

test('the fonts are the ones that didn’t come: the site opens without them and says nothing, and they come in behind it', async ({ page }) => {
  const site = await ownSite();
  site.cut = /\.woff2$/;
  await page.addInitScript(() => new MutationObserver(() => { if (document.querySelector('#launch button')) sessionStorage.setItem('said', '1'); }).observe(document, { childList: true, subtree: true }));
  await page.goto(site.url, { waitUntil: 'commit' });
  await expect(page.locator('#launch')).toHaveCount(0, { timeout: 15_000 });
  site.cut = null;
  await expect(page.locator('link[data-rel="preload"][rel="preload"]')).toHaveCount(3, { timeout: 20_000 });
  expect(await page.evaluate(() => sessionStorage.getItem('said'))).toBeNull();
  expect(loads(site)).toBe(1);
  site.close();
});

test('a browser that kept the page under a file’s name gets the file, and opens', async ({ browser }) => {
  // a context of its own, with Chromium's cache on
  const site = await ownSite(), page = await (await browser.newContext()).newPage();
  site.page = /assets\/(react-|index-.*\.css)/;
  await page.goto(site.url, { waitUntil: 'commit' });
  await expect.poll(() => asks(site, '/react-') && asks(site, '.css'), { timeout: 15_000 }).toBeGreaterThan(0);
  site.page = null; // the site is put right; the browser still holds the page under both names, for a year
  await expect(page.locator('#launch')).toHaveCount(0, { timeout: 20_000 });
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain('Inter');
  await page.context().close();
  site.close();
});

test('nothing comes down the line twice for being kept', async ({ browser }) => {
  // a context of its own: while a test answers for a page's requests, Chromium's own cache is off
  const site = await ownSite(), page = await (await browser.newContext()).newPage();
  await page.goto(site.url);
  await expect(page.locator('#launch')).toHaveCount(0);
  const v = await version(page);
  await page.evaluate(async (name) => {
    await navigator.serviceWorker.register('./sw.js');
    const used = performance.getEntriesByType('resource').map((e) => e.name);
    (await navigator.serviceWorker.ready).active!.postMessage({ keep: { version: name, files: used } });
  }, v);
  await expect.poll(() => kept(page), { timeout: 30_000 }).toEqual([v]);
  // and a file put here under a name the site doesn't have is not a file
  await page.evaluate(async (name) => (await navigator.serviceWorker.ready).active!.postMessage({ keep: { version: name, files: [new URL('assets/none-12345678.js', location.href).href] } }), v);
  await expect.poll(() => site.asked.filter((x) => x.includes('none-12345678')).length).toBe(1);
  expect((await files(page, v)).filter((f) => f.includes('none'))).toEqual([]);
  const twice = site.asked.filter((x, i, l) => x.includes('/assets/') && l.indexOf(x) !== i);
  expect(twice).toEqual([]);
  await page.context().close();
  site.close();
});
