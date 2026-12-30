// The website opens with no signal (29 December 2026, docs/DEVELOPMENT.md §9.166). The store app carries the site's files
// inside it. A browser, and the copy of the site on a Home Screen, asked for the page again at every opening, so with no
// signal they showed the browser's own error, whatever this phone had kept of the league (keep.ts). Now the service
// worker (public/sw.js) keeps the site's own files as well. This is the page's half: once it has settled it tells the
// worker which version of the site it is and which files it used, the ones it has gone on to open included.
//
// For members, on the product's own addresses: somebody reading an invite is asked for nothing, and a browser driven by a
// script keeps nothing. A test that wants to see it work sets the session key below (e2e/app-no-connection.spec.ts).
import { isNativeApp } from './platform';
import { swReg } from './push';

const TEST_KEY = 'sp-keep-site';
function keepsHere() {
  if (isNativeApp()) return false;
  try { if (sessionStorage.getItem(TEST_KEY) === '1') return true; } catch { /* no storage */ }
  return /(^|\.)superpoolsai\.com$/i.test(location.hostname) && !navigator.webdriver;
}

// the version is the name of the first script in the page, the same name the worker reads in it
const version = () => document.querySelector<HTMLScriptElement>('script[type="module"][src*="assets/"]')?.src.match(/([^/]+)\.js$/)?.[1];
const SETTLED = 4000; // this long after the last file it asked for, so none of it slows the page down

let started = false;
export function keepSite() {
  if (started || !keepsHere()) return;
  const v = version();
  if (!v) return;
  started = true;
  const home = new URL('./', location.href).href;
  // the build's files, and the few pictures that stand beside the page (SaK's crest)
  const ours = (url: string) => url.startsWith(home) && /^(assets\/[^?#]+|[\w-]+\.(svg|png))$/.test(url.slice(home.length));
  const seen = new Set<string>();
  let fresh: string[] = [], t: ReturnType<typeof setTimeout> | undefined;
  const tell = async () => {
    if (!(await swReg())) return;
    const { active } = await navigator.serviceWorker.ready;
    active?.postMessage({ keep: { version: v, files: fresh.splice(0) } });
  };
  const saw = (list: PerformanceEntryList) => {
    const more = list.map((e) => e.name).filter((url) => ours(url) && !seen.has(url));
    if (!more.length) return;
    for (const url of more) seen.add(url);
    fresh = [...fresh, ...new Set(more)];
    clearTimeout(t);
    t = setTimeout(() => { void tell().catch(() => { /* no worker to be had: it opens as any website does */ }); }, SETTLED);
  };
  saw(performance.getEntriesByType('resource'));
  try { new PerformanceObserver((l) => saw(l.getEntries())).observe({ entryTypes: ['resource'] }); } catch { /* what it opened with is kept */ }
}
