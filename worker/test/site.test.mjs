// The site's own files as the app's Worker gives them out (worker/index.ts, wrangler.jsonc, public/_headers;
// docs/DEVELOPMENT.md §9.166), run by worker/test/run.sh under wrangler dev. A browser that asks for a script while an
// update is going out has to hear that it isn't there: until 29 December 2026 it was given the page under the script's
// name, to keep for a year, and opened on a blank screen until that script's name changed.
import { readdirSync } from 'node:fs';
const B = 'http://127.0.0.1:8787';
const check = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } console.log('ok  ', m); };
const get = async (path, headers = {}, method = 'GET') => {
  const r = await fetch(B + path, { headers, method, redirect: 'manual' });
  return { status: r.status, type: r.headers.get('content-type') ?? '', keep: r.headers.get('cache-control') ?? '', to: r.headers.get('location') ?? '', csp: r.headers.get('content-security-policy') ?? '', body: await r.text() };
};
// fetch() sets Sec-Fetch-Mode itself, so an opening is asked for over a plain connection
const opening = async (path) => {
  const { request } = await import('node:http');
  return new Promise((ok, no) => { request(B + path, { headers: { 'sec-fetch-mode': 'navigate' } }, (r) => { r.resume(); ok({ status: r.statusCode, to: r.headers.location ?? '', type: r.headers['content-type'] ?? '' }); }).on('error', no).end(); });
};

const page = await get('/');
check(page.status === 200 && page.type.startsWith('text/html') && /max-age=0|no-cache/.test(page.keep), 'the page is asked for every time');
const first = page.body.match(/<script[^>]*\ssrc="\.\/(assets\/[^"]+\.js)"/)?.[1];
const script = await get(`/${first}`);
check(script.status === 200 && script.type.startsWith('text/javascript') && /immutable/.test(script.keep), 'its files are the browser\'s for a year');
check(page.body.indexOf('id="launch"') > 0 && page.body.indexOf('id="launch"') < page.body.indexOf(first), 'the mark comes first in the page, then the app');
check(/<link data-rel="stylesheet"[^>]*assets\//.test(page.body) && !/<link[^>]*\srel="(stylesheet|preload|modulepreload)"/.test(page.body), 'and no link in it holds the first picture back');
check(readdirSync('dist/assets').includes(first.slice(7)), 'the page names a file of this build');

const name = '/assets/Gone-12345678.js';
for (const [how, r] of [['asked for', await get(name)], ['looked for', await get(name, {}, 'HEAD')], ['opened', await opening(name)]]) {
  check(r.status === 404 && !r.type.startsWith('text/html'), `a build file that isn't there is a 404 when it is ${how}, never the page`);
}
check((await get(name)).keep === 'no-store', 'and nobody keeps that answer');

const typed = await opening('/team/5?x=1');
check(typed.status === 302 && typed.to === `${B}/#/team/5?x=1`, 'an address typed without its hash opens the page it names');
const other = await get('/nothing.here');
check(other.status === 200 && other.type.startsWith('text/html') && /frame-ancestors/.test(other.csp), 'any other path is the app');
const home = await opening('/');
check(home.status === 200, 'and the app\'s own address is itself');
console.log('site tests passed');
