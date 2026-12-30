// The code of a page, a tab or a sheet is fetched first, every file of it, and only then handed to the browser to run (29
// December 2026, docs/DEVELOPMENT.md §9.163). An iPhone's browser remembers a script that didn't come: asked for again with
// the signal back it fails without looking (https://bugs.webkit.org/show_bug.cgi?id=319492), so a page first tapped with no
// signal cost a new load of the whole site, and took what was on the screen with it. A plain fetch isn't remembered, and
// what it brought is in the browser's own cache when the script is asked for, so nothing comes down the line twice.
//
// The build puts this where Vite has a helper of its own (vite.config.ts), so every `import()` in the site goes through it.
// Vite's names a page's files in links in the page, which an iPhone remembers the same way.
import { isNativeApp } from './platform.ts';

const brought = new Map<string, Promise<unknown>>();
// in the words of a browser that couldn't have a script: the error screen knows them (isChunkError)
const gone = (url: string) => new TypeError(`Failed to fetch dynamically imported module: ${url}`);
const isPage = (r: Response) => (r.headers.get('content-type') ?? '').startsWith('text/html');

// one that has said nothing for this long isn't coming: it is given up on, and the next go starts afresh, on a line of its own.
// Until 29 December 2026 it was waited for as long as the browser would, a minute and more, and Try again waited with it
const QUIET = 10_000;

async function script(url: string) {
  const stop = new AbortController();
  let t: ReturnType<typeof setTimeout> | undefined;
  const heard = () => { clearTimeout(t); t = setTimeout(() => stop.abort(), QUIET); };
  const get = (cache?: RequestCache) => { heard(); return fetch(url, { cache, signal: stop.signal }); };
  try {
    let r = await get();
    // for a file it hasn't got the site has answered with its page, to be kept for a year under the file's name
    if (isPage(r)) r = await get('reload');
    if (!r.ok || isPage(r)) throw gone(url);
    const body = r.body!.getReader(); // to its end, or it isn't in the cache yet
    while (!(await body.read()).done) heard();
  } finally { clearTimeout(t); }
}

const style = (url: string) => new Promise<void>((done, fail) => {
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.crossOrigin = '';
  l.onload = () => done();
  l.onerror = () => { l.remove(); fail(gone(url)); };
  l.href = url;
  document.head.append(l);
});

function bring(url: string) {
  let p = brought.get(url);
  if (!p) {
    p = /\.css$/.test(url) ? style(url) : script(url);
    brought.set(url, p);
    p.catch(() => brought.delete(url));
  }
  return p;
}

// `files` is everything the build says it can't start without, its own file among them; one that stands alone is named only
// in `open` itself. `from` is the file that asks, which they are named from
export function filesFirst<T>(open: () => Promise<T>, files: string[] = [], from: string = import.meta.url): Promise<T> {
  if (isNativeApp()) return open(); // the store app carries them all
  // what the page itself came with
  if (!brought.size) for (const e of document.querySelectorAll<HTMLLinkElement & HTMLScriptElement>('link[href], script[src]')) brought.set(e.href || e.src, Promise.resolve());
  const own = /\bimport\(\s*["'`](\.[^"'`]+)["'`]\s*\)/.exec(String(open))?.[1];
  const all = new Set((own ? [own, ...files] : files).map((f) => new URL(f, from).href));
  return Promise.all([...all].map(bring)).then(open);
}
