// The website opens with no signal (public/sw.js, docs/DEVELOPMENT.md §9.166): the service worker's own rules, run on the
// real file with a stand-in browser: what opens when the site answers, when it doesn't, when it is slow and when an update
// is half out; what is kept, and what is never touched. e2e/app-no-connection.spec.ts does the same in Chromium.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const CODE = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
const HOME = 'https://app.superpoolsai.com/';
const DAY = 864e5;
const tick = () => new Promise((ok) => setImmediate(ok));
const settle = async () => { for (let i = 0; i < 60; i++) await tick(); };
// the page as the build leaves it (drawsFirst in vite.config.ts): its links asleep, its first script and then the ones that needs
const html = (v, extra = '') => `<!doctype html><link data-rel="stylesheet" crossorigin href="./assets/index-${v}.css"><div id="root"></div><script type="module" crossorigin src="./assets/index-${v}.js"></script><script type="module" crossorigin src="./assets/react-AAAAAAAA.js"></script>${extra}`;

function browser() {
  let now = Date.parse('2026-12-29T12:00:00Z');
  const stores = new Map(), asked = [], heard = {}, timers = [];
  const urlOf = (r) => (typeof r === 'string' ? new URL(r, HOME).href : r.url);
  const open = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    return {
      match: async (r) => { const x = m.get(urlOf(r)); return x && new Response(x.body, { status: x.status, headers: x.headers }); },
      put: async (r, res) => { m.set(urlOf(r), { body: Buffer.from(await res.arrayBuffer()), status: res.status, headers: [...res.headers] }); },
      keys: async () => [...m.keys()].map((url) => ({ url })),
    };
  };
  const it = {
    asked, stores,
    site: {}, // what the site answers, by address: a function given how it was asked, or nothing for no way through
    late: (ms) => { now += ms; for (const t of timers.splice(0)) if (t.at <= now) t.go(); else timers.push(t); },
    has: (name) => [...(stores.get(name)?.keys() ?? [])],
    kept: () => [...stores.keys()].filter((n) => stores.get(n).has(HOME)).map((n) => n.replace('sp-site:', '')),
  };
  class Clock extends Date { static now() { return now; } }
  const self = {
    registration: { scope: HOME }, location: { origin: HOME.slice(0, -1) }, clients: { claim: async () => {} }, skipWaiting: () => {},
    addEventListener: (k, f) => { (heard[k] ??= []).push(f); },
  };
  const ctx = {
    self, URL, Response, Date: Clock, console, Promise,
    setTimeout: (go, ms) => { timers.push({ go, at: now + ms }); return timers.length; }, clearTimeout: () => {},
    caches: {
      open: async (n) => open(n), has: async (n) => stores.has(n), keys: async () => [...stores.keys()], delete: async (n) => stores.delete(n),
      match: async (r) => { for (const n of stores.keys()) { const x = await open(n).match(r); if (x) return x; } return undefined; },
    },
    fetch: async (r, how) => {
      const url = urlOf(r);
      asked.push(`${how?.cache ? `${how.cache} ` : ''}${url.replace(HOME, '/')}`);
      const say = it.site[url.replace(HOME, '/')];
      if (!say) throw new TypeError('Failed to fetch');
      return say(how?.cache);
    },
  };
  vm.runInNewContext(CODE, ctx);
  const page = (body, status = 200) => () => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', date: new Date(now).toUTCString() } });
  const script = (body = 'x') => () => new Response(body, { headers: { 'content-type': 'text/javascript', date: new Date(now).toUTCString() } });
  it.page = page; it.script = script;
  // the site moves on to version v, with its files unless told otherwise
  it.release = (v, { files = true } = {}) => {
    for (const k of Object.keys(it.site)) delete it.site[k];
    it.site['/'] = page(html(v));
    if (files) for (const f of [`index-${v}.js`, `index-${v}.css`, 'react-AAAAAAAA.js']) it.site[`/assets/${f}`] = script(f);
  };
  it.gone = () => { for (const k of Object.keys(it.site)) delete it.site[k]; };
  // a request, as the browser hands it over: undefined when the worker leaves it alone
  it.ask = (path, { mode = 'navigate', method = 'GET', cache = 'default', headers = {} } = {}) => {
    let said;
    const r = { url: path.startsWith('http') ? path : HOME + path.slice(1), mode, method, cache, headers: new Headers(headers) };
    for (const f of heard.fetch) f({ request: r, respondWith: (p) => { said = p; p.catch(() => {}); }, waitUntil: () => {} });
    return said;
  };
  it.tell = async (data) => { for (const f of heard.message) f({ data, waitUntil: () => {} }); await settle(); };
  it.keep = (v, files = []) => it.tell({ keep: { version: `index-${v}`, files: files.map((f) => HOME + f) } });
  it.opens = async (path = '/', how) => { const r = await it.ask(path, how); return (await r.text()).match(/index-(\w+)\.js/)?.[1] ?? r.status; };
  return it;
}

// ── what opens
{
  const b = browser();
  b.release('AAAAAAA1');
  await assert.doesNotReject(async () => assert.equal(await b.opens(), 'AAAAAAA1'));
  await b.keep('AAAAAAA1', ['assets/Home-BBBBBBBB.js', 'icon.svg']);
  assert.deepEqual(b.kept(), ['index-AAAAAAA1'], 'once the page has settled its version is kept');
  assert.ok(b.has('sp-site:index-AAAAAAA1').includes(`${HOME}assets/react-AAAAAAAA.js`), 'with every file the page names');

  b.release('AAAAAAA2');
  assert.equal(await b.opens(), 'AAAAAAA2', 'with a way through, the page is the site’s, so an update is there at the next opening');
  b.gone();
  assert.equal(await b.opens(), 'AAAAAAA1', 'with none, what is kept opens');
  assert.equal(await b.opens('/?utm_source=x'), 'AAAAAAA1', 'whatever rides in the address');

  // slow
  b.site['/'] = () => new Promise(() => {});
  let p = b.opens(); await settle();
  let done = false; p.then(() => { done = true; });
  b.late(2900); await settle(); assert.equal(done, false, 'under three seconds it is waited for');
  b.late(200); assert.equal(await p, 'AAAAAAA1', 'after three what is kept opens');
  p = b.opens('/', { cache: 'no-cache' }); done = false; p.then(() => { done = true; }); await settle();
  b.late(5000); await settle(); assert.equal(done, false, 'somebody who loads the page again gives it longer');
  b.late(3100); assert.equal(await p, 'AAAAAAA1');

  // a site in trouble
  b.site['/'] = b.page('Bad gateway', 502);
  assert.equal(await b.opens(), 'AAAAAAA1', 'an error page is no page');

  // an old copy: only when there is no way through at all
  b.late(15 * DAY);
  let say; b.site['/'] = () => new Promise((ok) => { say = ok; });
  p = b.opens(); await settle(); b.late(3100); await settle();
  say(b.page(html('AAAAAAA9'))()); assert.equal(await p, 'AAAAAAA9', 'a slow site is waited for when all there is here is two weeks old');
  b.gone(); assert.equal(await b.opens(), 'AAAAAAA1', 'and with no way through even that opens');
}
{
  const b = browser();
  await assert.rejects(b.ask('/'), /Failed to fetch/, 'nothing kept: the browser says there is no connection, as it always did');
  b.site['/'] = b.page('Bad gateway', 502);
  assert.equal((await b.ask('/')).status, 502);
}

// ── what is kept
{
  const b = browser();
  b.release('AAAAAAA1', { files: false });
  b.site['/assets/index-AAAAAAA1.js'] = b.script(); b.site['/assets/react-AAAAAAAA.js'] = b.script(); // its stylesheet doesn't come
  await b.keep('AAAAAAA1');
  assert.deepEqual([...b.stores.keys()], [], 'a version with a file missing isn’t kept at all');
  // Cloudflare's old answer for a file that wasn't there: the page, kept by the browser for a year
  b.site['/assets/index-AAAAAAA1.css'] = (how) => (how === 'reload' ? b.script('css')() : b.page(html('AAAAAAA1'))());
  await b.keep('AAAAAAA1');
  assert.deepEqual(b.kept(), ['index-AAAAAAA1'], 'the page under a file’s name is asked for again, past what the browser kept');
  assert.equal(await (await b.ask('/assets/index-AAAAAAA1.css', { mode: 'cors' })).text(), 'css');
  b.site['/assets/Late-CCCCCCCC.js'] = (how) => (how === 'reload' ? b.script('late')() : b.page(html('AAAAAAA1'))());
  assert.equal(await (await b.ask('/assets/Late-CCCCCCCC.js', { mode: 'cors' })).text(), 'late', 'for the page too');
  b.site['/assets/Never-DDDDDDDD.js'] = b.page(html('AAAAAAA1'));
  await b.keep('AAAAAAA1', ['assets/Never-DDDDDDDD.js']);
  assert.ok(!b.has('sp-site:index-AAAAAAA1').some((u) => u.includes('Never')), 'and never kept as one');
}
{
  const b = browser();
  b.release('AAAAAAA1'); b.site['/assets/Home-BBBBBBBB.js'] = b.script('home'); b.site['/icon.svg'] = () => new Response('<svg/>', { headers: { 'content-type': 'image/svg+xml' } });
  await b.keep('AAAAAAA1', ['assets/Home-BBBBBBBB.js', 'icon.svg']);
  b.asked.length = 0;
  assert.equal(await (await b.ask('/assets/Home-BBBBBBBB.js', { mode: 'cors' })).text(), 'home');
  assert.deepEqual(b.asked, [], 'a build file that is here is asked of nobody');
  b.site['/icon.svg'] = () => new Response('<svg>new</svg>', { headers: { 'content-type': 'image/svg+xml' } });
  assert.equal(await (await b.ask('/icon.svg', { mode: 'no-cors' })).text(), '<svg>new</svg>', 'a picture beside the page can change, so the site’s comes first');
  b.gone();
  assert.equal(await (await b.ask('/icon.svg', { mode: 'no-cors' })).text(), '<svg/>');

  // the next version: what didn't change isn't fetched again
  b.release('AAAAAAA2'); b.asked.length = 0;
  await b.keep('AAAAAAA2');
  assert.deepEqual(b.kept(), ['index-AAAAAAA1', 'index-AAAAAAA2']);
  assert.ok(!b.asked.some((u) => u.includes('react-')), 'a file both versions have comes from the one before');
  // a tab open since before it has nothing to say about what is newest
  await b.keep('AAAAAAA1', ['assets/Home-BBBBBBBB.js']);
  assert.deepEqual(b.kept(), ['index-AAAAAAA1', 'index-AAAAAAA2']);
  b.release('AAAAAAA3'); await b.keep('AAAAAAA3');
  assert.deepEqual(b.kept(), ['index-AAAAAAA2', 'index-AAAAAAA3'], 'the last two versions, no more');
  await b.keep('AAAAAAA1', ['assets/Home-BBBBBBBB.js']);
  assert.deepEqual([...b.stores.keys()], ['sp-site:index-AAAAAAA2', 'sp-site:index-AAAAAAA3'], 'an old tab doesn’t bring its own back');
  // an update taken back: what the site is on is what opens
  b.release('AAAAAAA2'); await b.keep('AAAAAAA2');
  assert.deepEqual(b.kept(), ['index-AAAAAAA3', 'index-AAAAAAA2']);
  b.gone(); assert.equal(await b.opens(), 'AAAAAAA2');
}
{
  // what this phone used comes along with an update, in its new names, with whatever that can't start without; what it
  // never opened doesn't
  const b = browser();
  b.release('AAAAAAA1');
  const entry = (n) => `const d=["./Standings-SSSSSSS${n}.js","./shared-HHHHHHH${n}.js","./Money-MMMMMMM${n}.js","./sheet-CCCCCCC${n}.css"];a(()=>import(\`./Standings-SSSSSSS${n}.js\`));a(()=>import(\`./Money-MMMMMMM${n}.js\`))`;
  const standings = (n) => `import{r as e}from"./shared-HHHHHHH${n}.js";import"./also-LLLLLLL${n}.js";b(()=>import(\`./part-PPPPPPP${n}.js\`))`;
  const world = (n) => {
    Object.assign(b.site, { [`/assets/index-AAAAAAA${n}.js`]: b.script(entry(n)), [`/assets/Standings-SSSSSSS${n}.js`]: b.script(standings(n)), [`/assets/Money-MMMMMMM${n}.js`]: b.script('money'),
      [`/assets/shared-HHHHHHH${n}.js`]: b.script('shared'), [`/assets/also-LLLLLLL${n}.js`]: b.script('also'), [`/assets/part-PPPPPPP${n}.js`]: b.script('part'),
      [`/assets/index-AAAAAAA${n}.css`]: b.script('@font-face{src:url(./oswald-FFFFFFFF.woff2)}@font-face{src:url(./never-NNNNNNNN.woff2)}'), '/assets/oswald-FFFFFFFF.woff2': b.script('font'), '/assets/never-NNNNNNNN.woff2': b.script('font') });
  };
  world(1);
  await b.keep('AAAAAAA1', ['assets/Standings-SSSSSSS1.js', 'assets/shared-HHHHHHH1.js', 'assets/also-LLLLLLL1.js', 'assets/oswald-FFFFFFFF.woff2']);
  b.release('AAAAAAA2'); world(2); b.asked.length = 0;
  await b.keep('AAAAAAA2');
  const has = b.has('sp-site:index-AAAAAAA2').map((u) => u.replace(HOME, '/')).sort();
  assert.deepEqual(has, ['/', '/assets/Standings-SSSSSSS2.js', '/assets/also-LLLLLLL2.js', '/assets/index-AAAAAAA2.css', '/assets/index-AAAAAAA2.js', '/assets/oswald-FFFFFFFF.woff2', '/assets/react-AAAAAAAA.js', '/assets/shared-HHHHHHH2.js']);
  assert.ok(!b.asked.some((u) => /Money|part|never|oswald/.test(u)), 'nothing it never opened is fetched, nor what it has');
  // and it is there with them or not at all: the version before goes on opening
  b.release('AAAAAAA3'); world(3); delete b.site['/assets/also-LLLLLLL3.js'];
  await b.keep('AAAAAAA3');
  assert.deepEqual(b.kept(), ['index-AAAAAAA1', 'index-AAAAAAA2']);
  world(3); await b.keep('AAAAAAA3');
  assert.deepEqual(b.kept(), ['index-AAAAAAA2', 'index-AAAAAAA3']);
}
{
  // the first page this phone opens is kept with what it opened on, or with no signal it would open on an error
  const b = browser();
  b.release('AAAAAAA1');
  b.site['/assets/index-AAAAAAA1.js'] = b.script('a(()=>import(`./Pool-PPPPPPPP.js`))'); b.site['/assets/Pool-PPPPPPPP.js'] = () => new Promise(() => {});
  await b.keep('AAAAAAA1', ['assets/Pool-PPPPPPPP.js']);
  assert.deepEqual(b.kept(), [], 'not whole until that is here too');
}
{
  // a version on its way in isn't there until it is whole, however the worker is stopped
  const b = browser();
  b.release('AAAAAAA1'); await b.keep('AAAAAAA1');
  b.release('AAAAAAA2'); b.site['/assets/index-AAAAAAA2.js'] = () => new Promise(() => {});
  await b.keep('AAAAAAA2');
  assert.deepEqual(b.kept(), ['index-AAAAAAA1']);
  b.gone(); assert.equal(await b.opens(), 'AAAAAAA1');
}
{
  // opened every day with no update for weeks, it isn't old: the page is asked after once a day
  const b = browser();
  b.release('AAAAAAA1'); await b.keep('AAAAAAA1');
  b.asked.length = 0; await b.keep('AAAAAAA1');
  assert.deepEqual(b.asked, [], 'the same day, nothing is asked');
  for (let d = 0; d < 20; d++) { b.late(DAY + 1000); await b.keep('AAAAAAA1'); }
  assert.equal(b.asked.filter((u) => u === 'no-cache /').length, 20);
  b.site['/'] = () => new Promise(() => {});
  const p = b.opens(); await settle(); b.late(3100);
  assert.equal(await p, 'AAAAAAA1', 'so a slow line still opens it at once');
}

{
  // the build renames the first script with every change. Should a page ever name a new file and the same first script, it is kept
  // with that file or not at all
  const b = browser(), restyled = html('AAAAAAA1').replace('index-AAAAAAA1.css', 'index-CCCCCCC2.css');
  b.release('AAAAAAA1'); await b.keep('AAAAAAA1');
  b.site['/'] = b.page(restyled);
  await b.tell({ stay: true });
  b.site['/assets/index-CCCCCCC2.css'] = b.script('css');
  const named = async () => (await (await b.ask('/')).text()).match(/index-\w+\.css/)[0];
  b.gone(); assert.equal(await named(), 'index-AAAAAAA1.css', 'not before that has come');
  b.site['/'] = b.page(restyled); b.site['/assets/index-CCCCCCC2.css'] = b.script('css');
  b.late(DAY + 1000); await b.tell({ stay: true });
  b.gone(); assert.equal(await named(), 'index-CCCCCCC2.css');
  assert.equal(await (await b.ask('/assets/index-CCCCCCC2.css', { mode: 'cors' })).text(), 'css');
}

// ── an update whose files don't come (index.html says so)
{
  const b = browser();
  b.release('AAAAAAA1'); await b.keep('AAAAAAA1');
  b.release('AAAAAAA2', { files: false });
  assert.equal(await b.opens(), 'AAAAAAA2');
  await b.tell({ stay: true });
  assert.equal(await b.opens('/', { cache: 'no-cache' }), 'AAAAAAA1', 'the version before opens in its place');
  assert.equal(await b.opens(), 'AAAAAAA2', 'once: the next opening asks the site again');
  b.release('AAAAAAA2');
  await b.tell({ stay: true });
  assert.deepEqual(b.kept(), ['index-AAAAAAA1', 'index-AAAAAAA2'], 'and the new one is brought in behind it as soon as its files are there');
}

// ── what goes by untouched
{
  const b = browser();
  for (const [path, how] of [
    ['/', { method: 'POST' }], ['/', { method: 'HEAD', mode: 'same-origin' }], ['/j/AB12CD', {}], ['/p/podsquad', {}], ['/fans/EDM', {}], ['/cal/x.ics', {}], ['/u?e=1', {}],
    ['/api/hub?task=scores', { mode: 'cors' }], ['/og/j/AB12CD.png', { mode: 'no-cors' }], ['/draft-day.mp4', { mode: 'no-cors' }], ['/icon.svg', { mode: 'no-cors', headers: { range: 'bytes=0-1' } }],
    ['https://quakdkzdafzlhgjvmypg.supabase.co/rest/v1/teams', { mode: 'cors' }], ['https://assets.nhle.com/logos/nhl/svg/EDM_dark.svg', { mode: 'no-cors' }],
  ]) assert.equal(b.ask(path, how), undefined, `${how.method ?? 'GET'} ${path}`);
  b.release('AAAAAAA1');
  await b.tell(null); await b.tell({ keep: { version: 7, files: 'x' } }); await b.tell({ keep: { version: 'index-AAAAAAA1', files: ['https://elsewhere.example/x.js', 9] } });
  assert.deepEqual(b.has('sp-site:index-AAAAAAA1').filter((u) => !u.startsWith(HOME)), [], 'nothing from anywhere else is kept');
}

console.log('site worker tests passed');
