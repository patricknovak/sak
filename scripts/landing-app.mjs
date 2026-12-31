#!/usr/bin/env node
// The marketing site's App Store offer (docs/DEVELOPMENT.md §9.191), dark until the day the app is released.
//
//   node scripts/landing-app.mjs           puts every page of landing/ in step with .env.production
//   node scripts/landing-app.mjs --check   changes nothing, and fails if a page is out of step
//
// The switch is the one the app's own site has (§9.118): VITE_IOS_APP_ID in .env.production, empty until the app is on
// sale. With a number there, every page of the marketing site gets three things:
//   - Safari's own banner for the app, a tag in the page's head. It is written into the page, never added by a script:
//     Safari reads it as the page arrives.
//   - a link in the footer's "Your pools", worded as Apple asks: the app's name, then "for iPhone", never the other
//     way round.
//   - Apple's credit line in the footer's fine print, once a page, since the link names its trademarks.
// With none, a page has none of the three, as today. A page stamped for one number can be stamped for another or for
// none, and stamping twice changes nothing. The two generators that write whole pages (landing-changelog.mjs,
// landing/gen_sports.py) end by running this, so a page they write again keeps its offer.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// the pages the site serves: the share cards' sources and the two retired pages are not among them
export const servedPages = (dir) => readdirSync(dir).filter((f) => f.endsWith('.html') && !f.startsWith('og')
  && !['whats-new.html', 'world-series-pools.html'].includes(f)).sort();

// the app's Apple ID as .env.production has it: a public number, or nothing. Read as the app's own build reads it
// (vite.config.ts): quotes and a note after it are let by, and anything that isn't a number is nothing
export const appId = (env) => env.match(/^VITE_IOS_APP_ID=(["']?)(\d*)\1[ \t]*(?:#.*)?$/m)?.[2] ?? '';

// Apple's own form for a notice read outside the United States too (App Store Marketing Guidelines, "Credit Lines"),
// naming the two of its trademarks the link's words name and no other
const CREDIT = 'iPhone and iPad are trademarks of Apple Inc., registered in the U.S. and other countries.';
const BANNER = /\n  <meta name="apple-itunes-app" content="app-id=\d+" \/>/g;
// the link's last three words are held together, so in a narrow column it breaks into two even lines and never leaves
// "iPad" on a line by itself
const WORDS = 'Super Pools for iPhone&nbsp;and&nbsp;iPad';
const LINK = new RegExp(`<li><a href="https://apps\\.apple\\.com/app/id\\d+">${WORDS}</a></li>`, 'g');

// a page as it is with this number, or with none
export function offered(html, id) {
  const bare = html.replace(BANNER, '').replace(LINK, '').replaceAll(`<span>${CREDIT}</span>`, '');
  if (!id) return bare;
  return bare
    .replace(/(\n  <meta name="theme-color" content="[^"]*" \/>)/, `$1\n  <meta name="apple-itunes-app" content="app-id=${id}" />`)
    .replace(/(<h2>Your pools<\/h2><ul><li><a href="https:\/\/app\.superpoolsai\.com\/[^"]*">Sign in<\/a><\/li>)/,
      `$1<li><a href="https://apps.apple.com/app/id${id}">${WORDS}</a></li>`)
    .replace(/(<div class="base">(?:<span>[^<]*<\/span>)+)(<\/div>)/, `$1<span>${CREDIT}</span>$2`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const id = appId(readFileSync(join(root, '.env.production'), 'utf8'));
  const check = process.argv.includes('--check');
  const dir = join(root, 'landing');
  const moved = [];
  for (const name of servedPages(dir)) {
    const html = readFileSync(join(dir, name), 'utf8'), next = offered(html, id);
    if (next === html) continue;
    moved.push(name);
    if (!check) writeFileSync(join(dir, name), next);
  }
  const says = id ? `the App Store offer for app ${id}` : 'no App Store offer';
  if (check && moved.length) { console.error(`landing: ${moved.length} pages are out of step with .env.production (${says}): ${moved.join(', ')}. Run node scripts/landing-app.mjs`); process.exit(1); }
  console.log(`landing: ${says}, ${moved.length} pages ${check ? 'to change' : 'changed'}`);
}
