// A page's files are fetched before it is asked for as code (src/lib/filesFirst.ts, docs/DEVELOPMENT.md §9.163), so an iPhone's
// browser has no failed script to remember. The build must really use it: that is held by vite.config.ts, which won't build
// without it, and by e2e/app-no-signal.spec.ts in a browser.
//   node --experimental-strip-types supabase/tests/files-first.test.mjs
import assert from 'node:assert/strict';

const HOME = 'https://app.superpoolsai.com/assets/';
const asked = [], links = [];
let site = {};
const script = (body = 'x') => new Response(body, { headers: { 'content-type': 'text/javascript' } });
const page = () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
globalThis.fetch = async (url, how) => {
  asked.push(`${how?.cache ? `${how.cache} ` : ''}${url.replace(HOME, '')}`);
  const say = site[url.replace(HOME, '')];
  if (!say) throw new TypeError('Load failed');
  return say(how?.cache);
};
globalThis.document = {
  querySelectorAll: () => [{ href: `${HOME}react-AAAAAAAA.js` }, { src: `${HOME}index-BBBBBBBB.js` }],
  createElement: () => ({ remove() { links.splice(links.indexOf(this), 1); } }),
  head: { append: (l) => { links.push(l); setTimeout(() => (site[l.href.replace(HOME, '')] ? l.onload() : l.onerror())); } },
};
const { filesFirst } = await import('../../src/lib/filesFirst.ts');
const from = `${HOME}index-BBBBBBBB.js`;
let opened = 0;
const open = async () => { opened++; return 'the page'; };

// everything it needs is fetched, but not what the page came with; then it is opened
site = { 'Table-1.js': () => script(), 'rows-1.js': () => script() };
assert.equal(await filesFirst(open, ['./Table-1.js', './react-AAAAAAAA.js', './rows-1.js', './index-BBBBBBBB.js'], from), 'the page');
assert.deepEqual([asked.splice(0), opened], [['Table-1.js', 'rows-1.js'], 1]);
// once: the next page that needs one of them has it
site['Money-1.js'] = () => script();
await filesFirst(open, ['./Money-1.js', './rows-1.js'], from);
assert.deepEqual(asked.splice(0), ['Money-1.js']);

// one that can't be had: the browser is never asked to run the page, so it has nothing to remember, and the next time asks again
opened = 0;
await assert.rejects(filesFirst(open, ['./Trades-1.js', './offers-1.js'], from), /Load failed/);
assert.equal(opened, 0);
site = { 'Trades-1.js': () => script(), 'offers-1.js': () => script() };
asked.length = 0;
assert.equal(await filesFirst(open, ['./Trades-1.js', './offers-1.js'], from), 'the page');
assert.deepEqual([asked.splice(0).sort(), opened], [['Trades-1.js', 'offers-1.js'], 1]);

// a page that is one file is named only in the code that opens it, as the build writes it
site = { 'News-1.js': () => script() };
assert.match(await filesFirst(() => import(`./News-1.js`).catch(() => 'asked for'), [], from), /asked for/);
assert.deepEqual(asked.splice(0), ['News-1.js']);
site = {};
opened = 0;
await assert.rejects(filesFirst(async () => { opened++; return import(`./Rules-1.js`); }, undefined, from), /Load failed/);
assert.equal(opened, 0);

// a new version took it away: said in a browser's own words for that, which the error screen knows
site = { 'Old-1.js': () => new Response('Not found', { status: 404 }) };
await assert.rejects(filesFirst(open, ['./Old-1.js'], from), /dynamically imported module: .*Old-1\.js/);
// the site's page under a file's name, kept by this browser: asked for again past that, and never taken for the file
site = { 'Kept-1.js': (how) => (how === 'reload' ? script() : page()), 'Gone-1.js': page };
asked.length = 0;
assert.equal(await filesFirst(open, ['./Kept-1.js'], from), 'the page');
assert.deepEqual(asked.splice(0), ['Kept-1.js', 'reload Kept-1.js']);
await assert.rejects(filesFirst(open, ['./Gone-1.js'], from), /dynamically imported module/);

// a page with a stylesheet of its own waits for it, and one that didn't come is asked for again
opened = 0; site = {};
await assert.rejects(filesFirst(open, ['./Sheet-1.css'], from), /Sheet-1\.css/);
assert.deepEqual([opened, links.length], [0, 0]);
site = { 'Sheet-1.css': () => null };
assert.equal(await filesFirst(open, ['./Sheet-1.css'], from), 'the page');
assert.deepEqual(links.map((l) => [l.rel, l.href]), [['stylesheet', `${HOME}Sheet-1.css`]]);

// the store app carries every file, so there it opens at once
globalThis.Capacitor = { isNativePlatform: () => true };
asked.length = 0;
assert.equal(await filesFirst(open, ['./Bets-1.js'], 'capacitor://localhost/assets/index-BBBBBBBB.js'), 'the page');
assert.deepEqual(asked, []);

console.log('a page’s files come before its code: ok');
