// The guides and free tools on superpoolsai.com (scripts/landing/guides_content.py, 15 December 2026): every guide is in
// the sitemap and the hub, answers with real words (not a thin page), carries its structured data, links only to pages
// that exist, and the two printables keep what makes them print.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const landing = join(root, 'landing');
const read = (name) => readFileSync(join(landing, name), 'utf8');

const src = readFileSync(join(root, 'scripts/landing/guides_content.py'), 'utf8');
const slugs = [...src.matchAll(/^\s+slug='([a-z0-9-]+)'/gm)].map((m) => m[1]);
assert.ok(slugs.length >= 11, 'the guides are listed in guides_content.py');

const sitemap = read('sitemap.xml');
const hub = read('guides.html');
const redirects = read('_redirects');
for (const slug of slugs) {
  const name = `${slug}.html`;
  assert.ok(existsSync(join(landing, name)), `${name} was generated (run scripts/landing/gen_sports.py)`);
  const html = read(name);
  assert.match(sitemap, new RegExp(`<loc>https://superpoolsai\\.com/${slug}</loc>`), `${slug} is in the sitemap`);
  if (slug !== 'guides') assert.match(hub, new RegExp(`href="/${slug}"`), `the hub links ${slug}`);
  assert.match(html, new RegExp(`<link rel="canonical" href="https://superpoolsai\\.com/${slug}" />`), `${slug} canonical`);
  const title = html.match(/<title>([^<]+)<\/title>/)[1].replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
  const desc = html.match(/<meta name="description" content="([^"]+)"/)[1].replace(/&#x27;/g, "'");
  assert.ok(title.length <= 65, `${slug} title fits a search result (${title.length})`);
  assert.ok(desc.length >= 110 && desc.length <= 175, `${slug} description length (${desc.length})`);
  assert.equal((html.match(/<h1/g) || []).length, 1, `${slug} has one h1`);
  // structured data: the FAQ, the trail, and the page itself, each valid JSON
  const lds = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const types = lds.map((d) => d['@type']);
  assert.ok(types.includes('FAQPage') && types.includes('BreadcrumbList'), `${slug} has FAQ and breadcrumb data`);
  assert.ok(lds.some((d) => d.headline && d.datePublished), `${slug} has its page data`);
  // not thin: a guide reads as a guide (the hub and the two tools carry less prose by design)
  const words = html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<(header|footer)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  assert.ok(words >= (slug === 'guides' ? 250 : 550), `${slug} has enough to read (${words} words)`);
  // every internal link lands on a page that exists (or a redirect)
  for (const [, href] of html.matchAll(/href="\/([a-z0-9-]*)(?:#[a-z0-9-]*)?"/g)) {
    if (!href) continue;
    assert.ok(existsSync(join(landing, `${href}.html`)) || new RegExp(`^/${href}\\s`, 'm').test(redirects), `${slug} links /${href}, which does not exist`);
  }
  // the start button says which guide sent the visitor
  assert.match(html, /app\.superpoolsai\.com\/#\/new\?[^"]*src=guide/, `${slug} start link carries its src`);
  assert.doesNotMatch(html, /—/, `${slug}: no em dashes`);
}

{
  const b = read('printable-nfl-playoff-bracket.html');
  assert.match(b, /class="pb printable"/); assert.match(b, /data-print/); assert.match(b, /guide-tools\.js/);
  assert.equal((b.match(/class="pb-g"/g) || []).length, 13, 'the printable bracket has all 13 games');
  const s = read('football-squares-generator.html');
  for (const id of ['sqg-grid', 'sqg-names', 'sqg-fill', 'sqg-draw', 'sqg-size']) assert.match(s, new RegExp(`id="${id}"`), `squares tool has #${id}`);
  assert.match(s, /"@type":"WebApplication"/);
  const js = read('guide-tools.js');
  assert.doesNotMatch(js, /fetch\(|XMLHttpRequest|sendBeacon/, 'the squares tool sends nothing anywhere');
  const css = read('site-guides.css');
  assert.match(css, /@media print/); assert.match(css, /size: landscape/);
}

// the sport and event pages point at their guides
assert.match(read('football-pools.html'), /href="\/survivor-pool"/);
assert.match(read('super-bowl-squares.html'), /href="\/football-squares-generator"/);
assert.match(read('nfl-playoff-bracket.html'), /href="\/printable-nfl-playoff-bracket"/);
assert.match(read('index.html'), /href="\/guides"/);
// the Super Bowl ideas guide (21 December 2026) is reached from the two Super Bowl pages and names every game it sells
assert.match(read('super-bowl-squares.html'), /href="\/super-bowl-pool-ideas"/);
assert.match(read('super-bowl-prop-sheet.html'), /href="\/super-bowl-pool-ideas"/);
for (const href of ['/super-bowl-squares', '/super-bowl-prop-sheet', '/football-squares-generator', '/nfl-playoff-pools', '/printable-nfl-playoff-bracket'])
  assert.match(read('super-bowl-pool-ideas.html'), new RegExp(`href="${href}"`), `the Super Bowl ideas guide links ${href}`);

console.log('landing guides tests passed');
