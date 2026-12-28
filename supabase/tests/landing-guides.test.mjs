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
  // the file itself is the blank sheet: the Worker writes the teams in (worker/landing.ts), a place for each of the 14 and
  // for each 1 seed again in the round it comes in, and until it does nothing offers a sheet with teams
  assert.equal((b.match(/<em class="pb-t" data-seed="[AN]FC-[1-7]"><\/em>/g) || []).length, 16);
  assert.match(b, /id="bracket-pick" hidden>/); assert.match(b, /class="pb printable" id="bracket-sheet"/);
  assert.match(b, /Not affiliated with the NFL or any team<\/span>/);
  assert.match(readFileSync(join(landing, 'wrangler.jsonc'), 'utf8'), /"\/printable-nfl-playoff-bracket"/, 'the Worker answers the page');
  const s = read('football-squares-generator.html');
  for (const id of ['sqg-grid', 'sqg-names', 'sqg-fill', 'sqg-draw', 'sqg-size']) assert.match(s, new RegExp(`id="${id}"`), `squares tool has #${id}`);
  assert.match(s, /"@type":"WebApplication"/);
  const js = read('guide-tools.js');
  assert.doesNotMatch(js, /fetch\(|XMLHttpRequest|sendBeacon/, 'the squares tool sends nothing anywhere');
  const css = read('site-guides.css');
  assert.match(css, /@media print/); assert.match(css, /size: landscape/);
}

// the March Madness sheet (27 December 2026): the bracket of 64 with the twelve Opening Round games, blank, and nothing
// on it that the committee has yet to announce (no region is named, no Opening Round seed line is printed)
{
  const m = read('printable-march-madness-bracket.html');
  const sheet = m.match(/<div class="pb mb printable" id="madness-sheet">[\s\S]*?<p class="gactions/)[0];
  assert.match(m, /data-print/); assert.match(m, /guide-tools\.js/);
  assert.equal((sheet.match(/class="mb-g"/g) || []).length, 63 + 12, 'the sheet has the 63 bracket games and the 12 Opening Round games');
  assert.equal((sheet.match(/class="mb-reg"/g) || []).length, 4, 'four regions');
  for (let seed = 1; seed <= 16; seed++) assert.equal((sheet.match(new RegExp(`<b>${seed}</b>`, 'g')) || []).length, 4, `seed ${seed} is printed once a region`);
  assert.equal((sheet.match(/To seed <u><\/u> in <u class="l"><\/u>/g) || []).length, 12, 'each Opening Round game leaves its seed line to write in');
  assert.doesNotMatch(sheet, /\b(East|West|South|Midwest)\b/, 'no region is named before Selection Sunday');
  assert.match(sheet, /Not affiliated with the NCAA or any school<\/span>/);
  assert.match(read('site-guides.css'), /\.pb\.mb \{ font-size: 8\.5px !important; \}/, 'the sheet keeps its print size');
  for (const name of ['march-madness-pools', 'basketball-pools', 'office-pool', 'guides']) assert.match(read(`${name}.html`), /href="\/printable-march-madness-bracket"/, `${name} links the March Madness sheet`);
}

// the shows page sends its Traitors card to the Traitors page, not back to itself (27 December 2026)
assert.match(read('together.html'), /<article class="show-t rv" id="traitors">[\s\S]*?href="\/traitors">The Traitors pool<\/a>/);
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

// 22 December 2026: what the playoff pages promise is what the app does. The Eliminator needs a pick in every round from
// the start (`_survivor_alive`), so no page offers it to a late joiner; and a bracket, a grid or a prop sheet can't be
// settled by a host (`pool_fixture_result_set` refuses them), only on the Platform page for every pool.
for (const name of ['nfl-playoff-pools', 'nfl-playoff-bracket', 'super-bowl-squares', 'super-bowl-prop-sheet', 'march-madness-pools', 'stanley-cup-playoff-pools', 'how-to-run-an-nfl-playoff-pool', 'nfl-playoff-survivor-pool']) {
  const html = read(`${name}.html`);
  assert.doesNotMatch(html, /host can set (a|for)|your host's to set/, `${name}: a host can't set a playoff result`);
  assert.doesNotMatch(html, /Eliminator and the prop sheets all take a late joiner/, `${name}: the Eliminator takes no late joiner`);
}
// a link to the NFL's regular season is gone the night the playoff field is set, on every page: after that the app has no
// such event and the link opens a bare start page
for (const name of ['index', 'football-pools', 'host', ...slugs]) {
  for (const [tag] of read(`${name}.html`).matchAll(/<(?:a|li)\b[^>]*>(?:<a\b[^>]*>)?/g)) {
    if (/comp=nfl&amp;/.test(tag)) assert.match(tag, /data-until="2027-01-1[01]T/, `${name}: a regular-season NFL link that never ends: ${tag.slice(0, 160)}`);
  }
}
// and the start buttons always leave one standing, whatever the day
for (const slug of slugs) {
  const hero = read(`${slug}.html`).match(/<section class="hero2 ghero"[\s\S]*?<\/section>/)[0];
  const ctas = [...hero.matchAll(/<a class="btn[^>]*>/g)].map(([t]) => [t.match(/data-from="([^"]+)"/)?.[1], t.match(/data-until="([^"]+)"/)?.[1]]);
  for (const day of ['2026-12-22', '2027-01-12', '2027-01-20', '2027-02-05', '2027-02-20', '2027-06-01']) {
    const at = Date.parse(`${day}T12:00:00Z`);
    assert.equal(ctas.filter(([f, u]) => (!f || Date.parse(f) <= at) && (!u || Date.parse(u) > at)).length, 1, `${slug} shows one start button on ${day}`);
  }
}
{
  const s = read('nfl-playoff-survivor-pool.html');
  assert.match(s, /class="pb printable ps"/); assert.match(s, /data-print/); assert.match(s, /guide-tools\.js/);
}

console.log('landing guides tests passed');
