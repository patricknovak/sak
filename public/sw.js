// The site's service worker: shows alerts and opens the right page when one is tapped, and keeps the site's own files on
// the phone, so it opens with no signal (docs/DEVELOPMENT.md §9.166). The browser asks the site for this file at every
// opening and never keeps it, so a fault in here is put right by the next deploy.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// ───────── opening with no signal ─────────
// Online the page always comes from the site, so an update is on every phone the next time it is opened. What is kept is
// for when the site can't be reached, or takes longer than anyone waits. One cache for each version of the site, named by
// its first script: the page, the files it names, and those this phone has used, of this version or the one before. The
// page goes in last, so a version is there whole or it isn't there. Only the site's own files are in it, the same for
// everybody: what a member last saw of their league is the page's business (src/lib/keep.ts), and what is asked of
// anywhere else goes by untouched.
const HOME = self.registration.scope;
const KEPT = 'sp-site:';
const PATIENCE = 3000; // with no answer from the site by then, what is kept opens
const RELOADED = 8000; // whoever loads the page again wants the newest, and gives it longer
const DAY = 864e5;
const OLD = 14 * DAY; // a page this old opens only with no way through at all: the leagues it reads may have moved on

const versions = async () => (await caches.keys()).filter((n) => n.startsWith(KEPT));
const pageIn = async (name) => (await caches.open(name)).match(HOME);
const LOOSE = { ignoreVary: true };
const here = (r) => caches.match(r, LOOSE).catch(() => undefined);
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const age = (r) => Date.now() - (Date.parse(r.headers.get('date')) || 0);
const isPage = (r) => (r.headers.get('content-type') || '').startsWith('text/html');

async function newest() {
  for (const n of (await versions()).reverse()) {
    const page = await pageIn(n);
    if (page) return page;
  }
  return undefined;
}

// the site's answer when it comes in time, else what this phone has, else whatever comes of asking
async function siteFirst(r, patience, mine) {
  const site = fetch(r);
  site.catch(() => {}); // it can still fail long after the kept one has opened
  let got, dead = false;
  try { got = await Promise.race([site, pause(patience)]); } catch { dead = true; }
  if (got && got.status < 500) return got;
  const had = await mine().catch(() => undefined);
  return had && (dead || got || age(had) < OLD) ? had : site;
}

let stay = 0; // when the page last said that the new version's files weren't coming
async function openPage(e) {
  const again = e.request.cache === 'reload' || e.request.cache === 'no-cache';
  if (Date.now() - stay < 20_000) {
    stay = 0;
    const had = await newest().catch(() => undefined);
    if (had) return had;
  }
  return siteFirst(e.request, again ? RELOADED : PATIENCE, async () => {
    const had = await newest();
    // too slow to wait for, but perhaps not out of reach: what the site is on now comes in behind the one that opens
    if (had) e.waitUntil(inTurn(() => keepNewest()));
    return had;
  });
}

// The page under a file's name is no file. The site answered so while it hadn't the file (an update on its way out), and
// told the browser to keep that answer for a year: it is asked for again, past what the browser kept.
async function bring(r, how) {
  const got = await fetch(r, how);
  return isPage(got) ? fetch(r.url || r, { cache: 'reload' }) : got;
}

self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || !r.url.startsWith(HOME) || r.headers.has('range')) return;
  const path = r.url.slice(HOME.length).split(/[?#]/)[0];
  if (r.mode === 'navigate') { if (path === '' || path === 'index.html') e.respondWith(openPage(e)); }
  // a build file never changes under its name, so the one on the phone is the one
  else if (path.startsWith('assets/')) e.respondWith(here(r).then((had) => had || bring(r)));
  // a picture beside the page can change under its name, so the site's comes first
  else if (/^[\w-]+\.(svg|png)$/.test(path)) e.respondWith(siteFirst(r, PATIENCE, () => here(r)));
});

const firstScript = (html) => (html.match(/<script[^>]*\ssrc="[^"]*\bassets\/([^"/]+)\.js"/) || [])[1];
const named = (html) => [...html.matchAll(/\s(?:src|href)="([^"]*\bassets\/[^"]+)"/g)].map((m) => new URL(m[1], HOME).href);
// a build file's name ends in letters that change with what is in it. Without them it is the same file in every version
const plain = (url) => url.slice(HOME.length).replace(/-[\w-]{8}(?=\.\w+$)/, '');
// how a script or a stylesheet speaks of another file of the build: from"./x.js" is one it can't start without, and any
// other mention is of a page or a part it may come to open
const SPEAKS = /(from|import)?(?:["'`]|url\()\.\/([\w.-]+\.(?:js|css|woff2))/g;

// The browser has just loaded it, and an unchanged one is in the version before: nothing comes down the line twice
async function put(cache, url) {
  if (await cache.match(url, LOOSE)) return;
  const got = (url.startsWith(`${HOME}assets/`) && await here(url)) || await bring(url, { cache: 'force-cache', priority: 'low' });
  if (!got.ok || isPage(got)) throw new Error(`not a file: ${url}`);
  await cache.put(url, got);
}

// The version the site is on now, whole: a tab left open since before an update has nothing to say about what is newest.
// `used` is what the page that asks has used. What this phone has used of the site so far comes along in the new names,
// or the pages opened yesterday wouldn't open on a train today, after an update nobody noticed.
async function keepNewest(used = []) {
  const page = await fetch(HOME, { cache: 'no-cache' });
  const html = page.ok && !page.redirected ? await page.clone().text() : '';
  const version = firstScript(html);
  if (!version) return;
  const name = KEPT + version, all = await versions();
  // the one that is here already: the day it was last asked after is new, and perhaps a file it names
  if (all[all.length - 1] === name && await pageIn(name)) {
    const cache = await caches.open(name);
    for (const url of named(html)) await put(cache, url);
    await cache.put(HOME, page);
    return;
  }
  const had = new Set(used.map(plain));
  for (const n of all) for (const r of await (await caches.open(n)).keys()) had.add(plain(r.url));
  // begun and never finished, or an update that was taken back: it goes to the front
  await caches.delete(name);
  const cache = await caches.open(name);
  try {
    const files = new Set(named(html));
    for (const url of files) {   // and those they speak of, as they are found
      await put(cache, url);
      if (!/\.(js|css)$/.test(url)) continue;
      const text = await (await cache.match(url, LOOSE)).text();
      for (const [, needed, file] of text.matchAll(SPEAKS)) {
        const f = `${HOME}assets/${file}`;
        if (needed || had.has(plain(f))) files.add(f);
      }
    }
    await cache.put(HOME, page);
  } catch (err) {
    await caches.delete(name);
    throw err;
  }
  // this one and the one before it, which another tab may still be running
  for (const n of (await versions()).slice(0, -2)) await caches.delete(n);
}

// a page says which version it is and which of the site's files this phone has used, once it has settled (src/lib/keepSite.ts)
async function keep(version, files) {
  const name = KEPT + version, all = await versions();
  const page = all[all.length - 1] === name ? await pageIn(name) : undefined;
  if (!page || age(page) > DAY) await keepNewest(files);
  if (!(await caches.has(name))) return;
  const cache = await caches.open(name);
  for (const f of files) await put(cache, f).catch(() => {});
}

// one at a time: two at once would fetch the same things twice
let last = Promise.resolve();
const inTurn = (work) => (last = last.then(work).catch(() => {}));

self.addEventListener('message', (e) => {
  const { keep: k, stay: s } = e.data || {};
  // the page's own files didn't come (index.html): the kept version opens in its place, and the new one is brought in behind it
  if (s) { stay = Date.now(); e.waitUntil(inTurn(() => keepNewest())); }
  if (k && typeof k.version === 'string' && Array.isArray(k.files)) {
    e.waitUntil(inTurn(() => keep(k.version, k.files.filter((f) => typeof f === 'string' && f.startsWith(HOME)))));
  }
});

// ───────── alerts ─────────
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  const title = d.title || 'Super Pools';
  // the number on the installed app's icon: the unread alerts, counted by the push function (where the phone has
  // the Badging API: a Home Screen web app on an iPhone, an installed one on a computer)
  if (typeof d.badge === 'number' && self.navigator && self.navigator.setAppBadge) {
    e.waitUntil((d.badge > 0 ? self.navigator.setAppBadge(d.badge) : self.navigator.clearAppBadge()).catch(() => {}));
  }
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    // the Super Pools mark, or the crest the push function names for a league that has one; the small one is the
    // mark in plain white, which is all Android keeps of it in the status bar
    icon: d.icon || './app-192.png',
    badge: './alert-96.png',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    requireInteraction: !!d.urgent,
    vibrate: d.urgent ? [200, 100, 200, 100, 400] : [120],
    // up to two buttons under the alert (the push function names them): each opens its own page
    actions: Array.isArray(d.actions) ? d.actions.slice(0, 2).map((a) => ({ action: String(a.action), title: String(a.title) })) : [],
    data: { url: d.url || './', actions: Array.isArray(d.actions) ? d.actions : [] },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const data = e.notification.data || {};
  const picked = e.action && (data.actions || []).find((a) => String(a.action) === e.action);
  const url = (picked && picked.url) || data.url || './';
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope)) { await w.focus(); w.navigate(url).catch(() => {}); return; }
    }
    await self.clients.openWindow(url);
  })());
});
