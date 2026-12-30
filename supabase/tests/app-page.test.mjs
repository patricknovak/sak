// The page as the store app carries it (scripts/app-web.mjs, docs/DEVELOPMENT.md §9.157). With the phone's text set
// small, an iPhone zoomed the app in by 11 percent when a text box was tapped, and nothing in the app could bring it
// back: the page ran off the right of the screen and took the dock with it. The app's copy may not be zoomed; the
// website's may, since people zoom in to read there.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { awake, heldStill } from '../../scripts/app-web.mjs';

const site = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const viewport = (html) => [...html.matchAll(/<meta name="viewport" content="([^"]*)"/g)].map((m) => m[1]);

assert.deepEqual(viewport(heldStill(site)), ['width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover'], 'the app’s page stays the size of the screen, to its edges');
assert.doesNotMatch(viewport(site)[0], /maximum-scale|user-scalable/, 'the website can still be zoomed');
assert.equal(heldStill(site).replace(', maximum-scale=1', ''), site, 'nothing else in the page is touched');
assert.equal(heldStill(heldStill(site)), heldStill(site), 'once is enough');
// a page whose viewport is written another way stops the build, rather than going to a phone that can zoom it
assert.throws(() => heldStill('<head><title>Super Pools</title></head>'), /no viewport/);
assert.throws(() => heldStill('<meta name="viewport" content="width=device-width, maximum-scale=5" />'), /no viewport/);

// the website's links sleep until the page has fetched their files; the app's files are on the phone, and its links are ordinary ones
const asleep = '<link data-rel="preload" href="./assets/inter-AAAAAAAA.woff2" as="font" crossorigin />\n<link data-rel="stylesheet" crossorigin href="./assets/index-AAAAAAAA.css">\n<script>document.querySelectorAll(\'link[data-rel]\')</script>';
assert.equal(awake(asleep), asleep.replaceAll('<link data-rel=', '<link rel='), 'the links and nothing else');
assert.equal(awake(site), site, 'none is asleep before the build');

console.log('app page tests passed');
