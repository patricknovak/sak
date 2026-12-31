// Landing review fixes: LIB share copy, Privacy + Cookie settings on every footer, world-series src=ws_page
// (no hard-coded landing UTMs), and site.js helpers for cookie reopen + UTM pass-through.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const landing = join(root, 'landing');
const read = (name) => readFileSync(join(landing, name), 'utf8');

const pages = [
  'index.html',
  'love-is-blind.html',
  'together.html',
  'world-series-pools.html',
  'football-pools.html',
  'basketball-pools.html',
  'hockey-pools.html',
  'vhl.html',
];

{
  const lib = read('love-is-blind.html');
  assert.match(lib, /Goblets/, 'LIB page mentions Goblets');
  assert.doesNotMatch(lib, /play coins/i, 'no play coins');
  assert.doesNotMatch(lib, /weekly calls on every couple/i, 'no weekly-calls-on-every-couple');
  const desc = lib.match(/meta name="description" content="([^"]+)"/)?.[1] ?? '';
  assert.match(desc, /questions still open/);
  assert.match(desc, /altar and the reunion/);
  assert.doesNotMatch(desc, /Sixteen questions/, 'the sixteen-question claim is false once the pack drains');
  assert.match(desc, /Goblets/);
  assert.match(lib, /twitter:description/);
  assert.match(lib, /application\/ld\+json[^>]*>[^<]*Goblets/, 'JSON-LD uses Goblets');
}

for (const name of pages) {
  const html = read(name);
  const foot = html.split(/<footer[^>]*>/)[1] ?? ''; // <footer class="site-foot"> since 4 November 2026
  assert.match(foot, /Privacy/, `${name} footer has Privacy`);
  assert.match(foot, /data-cookie-settings/, `${name} footer has Cookie settings`);
  assert.match(foot, /#\/privacy/, `${name} Privacy points at the app page`);
}

{
  const ws = read('world-series-pools.html');
  assert.doesNotMatch(ws, /utm_source=landing/, 'no hard-coded utm_source=landing');
  assert.doesNotMatch(ws, /utm_campaign=world_series/, 'no hard-coded utm_campaign=world_series');
  assert.ok((ws.match(/src=ws_page/g) || []).length >= 8, 'app links carry src=ws_page');
}

{
  const js = read('site.js');
  assert.match(js, /spOpenCookieSettings|data-cookie-settings/, 'cookie settings reopen');
  assert.match(js, /spDecorateAppHref/, 'UTM pass-through helper');
  assert.match(js, /utm_source/, 'passes visitor UTMs');
  assert.match(js, /app\.superpoolsai\.com\/#\/privacy/, 'banner Privacy link');
  // Consent still gated: gtag script only after Accept / granted path
  assert.match(js, /spStoreGet\(CONSENT_KEY\) === 'granted'/);
  assert.match(js, /loadTag\(\)/);
}

{
  // World Series marketing page is kept on disk for a licensed feed, but unserved until then
  assert.ok(existsSync(join(landing, 'world-series-pools.html')), 'world-series-pools.html stays in the repo');
  const ignore = read('.assetsignore');
  assert.match(ignore, /^world-series-pools\.html$/m, '.assetsignore lists the page');
  assert.match(ignore, /^og-world-series\.html$/m, '.assetsignore lists the OG HTML');
  assert.match(ignore, /^og-world-series\.png$/m, '.assetsignore lists the OG PNG');
  const redirects = read('_redirects');
  assert.match(redirects, /\/world-series-pools\s+https:\/\/superpoolsai\.com\/\s+302/, '_redirects sends old links home');
  assert.doesNotMatch(read('index.html'), /world-series-pools/, 'home page has no World Series route');
  assert.doesNotMatch(read('sitemap.xml'), /world-series/, 'sitemap has no World Series URL');
}

console.log('landing review tests passed');

// Internal links go to the clean address (14 December 2026). Cloudflare's static assets 307 every /page.html to /page,
// and /page is each page's canonical and its sitemap entry, so a ./page.html link cost every crawl and every click a
// redirect hop. Links point at /page; the retired pages (whats-new, world-series-pools) stay unserved and unlinked.
{
  const { readdirSync } = await import('node:fs');
  const served = readdirSync(landing).filter((f) => f.endsWith('.html') && !f.startsWith('og')
    && !['whats-new.html', 'world-series-pools.html'].includes(f));
  for (const name of served) {
    const bad = read(name).match(/href="(?:\.\/)?[a-z0-9-]+\.html/g);
    assert.equal(bad, null, `${name} links an internal page by .html (link /page instead): ${bad}`);
  }
  for (const src of ['scripts/landing/gen_sports.py', 'scripts/landing/sports_content.py',
    'scripts/landing/events_content.py', 'scripts/landing/hosts_content.py', 'scripts/landing/guides_content.py', 'scripts/landing-changelog.mjs']) {
    const text = readFileSync(join(root, src), 'utf8');
    assert.doesNotMatch(text, /href="\.\/[a-z0-9-]+\.html|'\.\/[a-z0-9-]+\.html'/, `${src} writes a .html link`);
  }
}

// The letters (30 December 2026, docs/DEVELOPMENT.md §9.169). An iPhone's browser draws nothing while a font named in the
// page's head is on its way, so no page names one there: a line of script names them for every other browser, and the
// stylesheet has something to read the condensed ones in until they are in.
{
  const { readdirSync } = await import('node:fs');
  const line = /\n  <script>\/Apple\/\.test\(navigator\.vendor\) \|\| \[([^\]]+)\]\.forEach\(\(n\) => document\.head\.append\(Object\.assign\(document\.createElement\('link'\), \{ rel: 'preload', as: 'font', type: 'font\/woff2', crossOrigin: '', href: `\.\/fonts\/\$\{n\}\.woff2` \}\)\)\)<\/script>\n  <link rel="stylesheet" href="\.\/site\.css" \/>/;
  for (const name of readdirSync(landing).filter((f) => f.endsWith('.html') && !f.startsWith('og') && !['whats-new.html', 'world-series-pools.html'].includes(f))) {
    const html = read(name), named = html.match(line);
    assert.doesNotMatch(html, /<link[^>]*as="font"/, `${name} names a font an iPhone waits for`);
    assert.ok(named, `${name} names its fonts for the other browsers, above the stylesheet`);
    for (const [, file] of named[1].matchAll(/'([\w-]+)'/g)) assert.ok(existsSync(join(landing, `fonts/${file}.woff2`)), `${name}: ${file}`);
  }
  const css = read('site.css');
  assert.equal((css.match(/font-family: 'Barlow Stand-in'/g) ?? []).length, 3);
  for (const f of [...readdirSync(landing).filter((f) => f.endsWith('.css')).map((f) => `landing/${f}`), 'scripts/landing-changelog.mjs'])
    assert.doesNotMatch(readFileSync(join(root, f), 'utf8'), /'Barlow Condensed', (?!'Barlow Stand-in', )/, `${f}: condensed letters with nothing to stand in for them`);
}

// The App Store offer (docs/DEVELOPMENT.md §9.191), dark until the day the app is released. One switch, the app's own
// (VITE_IOS_APP_ID in .env.production), and scripts/landing-app.mjs puts every page in step with it: Safari's banner in
// the head, a link in the footer and Apple's credit line. Today the switch is empty and no page has any of them. With a
// number, every page the site serves takes all three, once each, and gives them back.
{
  const { appId, offered, servedPages } = await import('../../scripts/landing-app.mjs');
  const id = appId(readFileSync(join(root, '.env.production'), 'utf8'));
  assert.equal(appId('A=1\nVITE_IOS_APP_ID=6849899137\nB=2\n'), '6849899137');
  assert.equal(appId('VITE_IOS_APP_ID=\n'), '');
  assert.equal(appId('# VITE_IOS_APP_ID=6849899137\n'), '', 'a line that is only a note switches nothing on');
  assert.equal(appId('VITE_IOS_APP_ID="6849899137"  # on sale\n'), '6849899137', 'read as the app\'s own build reads it');
  assert.equal(appId('VITE_IOS_APP_ID=soon\n'), '', 'anything that is not a number is nothing, as in vite.config.ts');
  assert.match(readFileSync(join(root, 'vite.config.ts'), 'utf8'), /\/\^\\d\+\$\/\.test\(id\) \? html\.replace\('<\/title>', `<\/title>\\n    <meta name="apple-itunes-app" content="app-id=\$\{id\}" \/>`\)/,
    'the app\'s own site writes the same tag from the same line');
  const served = servedPages(landing);
  assert.ok(served.length >= 36 && served.includes('index.html') && served.includes('changelog.html') && !served.some((f) => f.startsWith('og')));
  const count = (text, re) => (text.match(re) ?? []).length;
  for (const name of served) {
    const html = read(name);
    assert.equal(offered(html, id), html, `${name} is out of step with .env.production: run node scripts/landing-app.mjs`);
    const on = offered(html, '1234567890');
    assert.equal(count(on, /\n  <meta name="theme-color" content="[^"]*" \/>\n  <meta name="apple-itunes-app" content="app-id=1234567890" \/>\n/g), 1, `${name}: Safari's banner, in the head`);
    assert.ok(on.indexOf('apple-itunes-app') < on.indexOf('</head>'), `${name}: the banner's tag is in the head`);
    assert.equal(count(on, /Sign in<\/a><\/li><li><a href="https:\/\/apps\.apple\.com\/app\/id1234567890">Super Pools for iPhone&nbsp;and&nbsp;iPad<\/a><\/li>/g), 1, `${name}: the footer's link`);
    assert.equal(count(on, /<span>iPhone and iPad are trademarks of Apple Inc\., registered in the U\.S\. and other countries\.<\/span><\/div>/g), 1, `${name}: Apple's credit line, once`);
    assert.equal(count(on, /apple-itunes-app|apps\.apple\.com|trademarks of Apple/g), 3, `${name}: three things and no more`);
    assert.equal(offered(on, '1234567890'), on, `${name}: stamping twice changes nothing`);
    assert.equal(offered(on, '987654321'), offered(html, '987654321'), `${name}: another number takes the first one's place`);
    assert.equal(offered(on, ''), offered(html, ''), `${name}: and all of it comes off again`);
  }
  // Apple's words for it (App Store Marketing Guidelines): "app name for iPhone", never "iPhone app name"; the credit
  // line names what the link names, in Apple's form; and nothing here draws a badge of its own
  const app = readFileSync(join(root, 'scripts/landing-app.mjs'), 'utf8');
  assert.doesNotMatch(app, /iPhone app\b|iPad app\b|Apple App Store|iTunes App Store|<svg|<img/);
  assert.match(app, /const WORDS = 'Super Pools for iPhone&nbsp;and&nbsp;iPad';/);
  assert.match(app, /const CREDIT = 'iPhone and iPad are trademarks of Apple Inc\., registered in the U\.S\. and other countries\.';/);
  // a page a generator writes whole keeps its offer: both end by asking the same script
  assert.match(readFileSync(join(root, 'scripts/landing-changelog.mjs'), 'utf8'), /offered\(html, appId\(/);
  assert.match(readFileSync(join(root, 'scripts/landing/gen_sports.py'), 'utf8'), /subprocess\.run\(\['node', str\(OUT\.parent \/ 'scripts' \/ 'landing-app\.mjs'\)\], check=True\)\n$/);
}
