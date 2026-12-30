// The made-up world sends nothing out (scripts/store/demo.mjs, docs/DEVELOPMENT.md §9.178): the app inside it runs with
// nobody signed in and its requests answered from an invented league, to be looked at and photographed for the App
// Store. A page that came down in it was reported to the live project: the reports' sender keeps the browser's own fetch,
// so answering the app's fetch doesn't stop it. What the app sends about itself stands down for a scripted browser, and
// the made-up world says it is one.
//   node --experimental-strip-types supabase/tests/made-up-world.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const demo = read('scripts/store/demo.mjs');

// it says so itself, before it does anything else that the app could see
const says = demo.indexOf("Object.defineProperty(navigator, 'webdriver', { configurable: true, get: () => true });");
assert.ok(says > 0, 'the made-up world says a script is driving it');
for (const later of ['localStorage.clear()', 'window.fetch =', 'window.WebSocket =', 'location.hash =']) {
  assert.ok(demo.indexOf(later) > says, `before ${later}`);
}

// and each of the app's senders stands down for that
for (const [file, rule, what] of [
  ['src/lib/errors.ts', /if \(typeof navigator !== 'undefined' && navigator\.webdriver\) return false;/, 'error reports'],
  ['src/lib/analytics.ts', /if \(typeof navigator !== 'undefined' && navigator\.webdriver\) return false;/, 'analytics'],
  ['src/lib/funnel.ts', /countsHere\(siteHostname\(\), !!navigator\.webdriver, test\)/, 'the front door’s counts'],
]) assert.match(read(file), rule, `${what} stand down for a scripted browser (${file})`);
// error reports ask that one question before the sender is even loaded, and nothing is reported but through it
const errors = read('src/lib/errors.ts');
assert.match(errors, /if \(sdk \|\| !errorReportsOn\(\)\) return;\s+sdk = import\('@sentry\/browser'\)/, 'the sender is loaded only where reports are on');
assert.match(errors, /export function reportError\(error: unknown\) \{\s+void sdk\?\.then\(/, 'and an error is handed only to a sender that was loaded');
assert.equal((errors.match(/@sentry\/browser/g) ?? []).length, 2, 'the sender is named in its type and loaded in one place');

// done as the page would do it: a browser that says nothing is one that reports, and the same line changes its mind
{
  const navigator = {};
  Object.defineProperty(Object.getPrototypeOf(navigator), 'webdriver', { configurable: true, get: () => false });
  assert.equal(navigator.webdriver, false);
  const line = demo.slice(says, demo.indexOf('\n', says));
  new Function('navigator', line)(navigator);
  assert.equal(navigator.webdriver, true, 'the page’s own answer wins over the browser’s');
  delete Object.prototype.webdriver;
}

console.log('made-up world: says a script is driving it, so nothing is reported from it');
