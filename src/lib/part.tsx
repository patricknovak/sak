// A page, a tab or a sheet keeps its code in a file of its own, so the app opens on little of it. The first time each was
// opened its file was fetched then, and React's `lazy` holds the spinner it puts up for 300 ms however soon the file comes
// (its FALLBACK_THROTTLE), so every page's first opening blinked (28 December 2026, docs/DEVELOPMENT.md §9.153). `part` is
// `lazy` without that: its file can be fetched before it is asked for, when it is drawn at once with nothing in between,
// and where it wasn't, `wait` stands in for exactly as long as the file takes. Pages are listed in pages.tsx.
import { startTransition, useEffect, useLayoutEffect, useReducer, useState, type ComponentType, type ReactNode } from 'react';
import { reloadForNewVersion } from '../components/ErrorBoundary';
import { LoadError, PageLost } from '../components/ui';
import { fetched } from './fetched';
import { NO_LINE } from './line';

type Fetch = () => Promise<unknown>;
// `fetch` has it ready before it is asked for, with what it opens with
export type Part<P = object> = ComponentType<P> & { fetch: () => Promise<void> };
// a file may name the parts it draws as it opens: whoever fetches it early has them come along
interface File<P> { default: ComponentType<P>; opensWith?: Fetch[] }

// whether the site itself answers: then a file that didn't come was replaced by a new version, and isn't out of reach
const there = () => fetch(location.pathname, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(8000) }).then((r) => r.ok, () => false);
// a file somebody is waiting for (fetched.ts)
export const needed = <T,>(load: () => Promise<T>) => fetched(load, { there, reload: reloadForNewVersion });
// this long with no answer and the page says so; its file is drawn whenever it comes
const PATIENCE = 12_000;

// `what` is the part's name in "Couldn’t load the week just now", said where it would have been when there is no way
// through to its file (a whole page is A_PAGE). What opens over a page has none: its SheetBoundary closes it and says it
// didn’t open.
export const A_PAGE = 'this page';
export function part<P extends object = object>(load: () => Promise<File<P>>, wait: ReactNode = null, what?: string, onDrawn?: () => void): Part<P> {
  let here: File<P> | null = null;
  const get = async () => { here ??= await load(); };
  function Part(props: P) {
    const [It, setIt] = useState<ComponentType<P> | null>(() => here?.default ?? null);
    const [lost, setLost] = useState<{ why: unknown } | null>(null);
    const [asked, again] = useReducer((n: number) => n + 1, 0);
    useLayoutEffect(() => {
      if (It) return;
      let gone = false;
      const slow = what ? setTimeout(() => setLost({ why: null }), PATIENCE) : undefined;
      needed(get)
        // drawn as a transition: a big page (a draft's board) is built a little at a time, and a finger is answered in between
        .then(() => { if (!gone) startTransition(() => setIt(() => here!.default)); }, (why) => { if (!gone) setLost({ why }); })
        .finally(() => clearTimeout(slow));
      return () => { gone = true; clearTimeout(slow); };
    }, [It, asked]);
    useEffect(() => { if (It) onDrawn?.(); }, [It]);
    if (It) return <It {...props} />;
    if (!lost) return <>{wait}</>;
    const noLine = !lost.why || (lost.why as Error).message === NO_LINE;
    if (what && noLine) return what === A_PAGE ? <PageLost onRetry={again} /> : <LoadError what={what} onRetry={again} />;
    throw lost.why;
  }
  return Object.assign(Part, { fetch: async () => { await get(); await Promise.all((here?.opensWith ?? []).map(fetchAhead)); } });
}

// ───────── ahead of time ─────────
// one that couldn't be had early is nobody's trouble yet: it is asked for again when it is opened
export async function fetchAhead(get: Fetch) {
  try { await get(); } catch { /* no line, or a file a deploy replaced */ }
}

const idle = (go: () => void) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(go, { timeout: 2000 }) : setTimeout(go, 200));
const queue: Fetch[] = [];
let busy = false;
function next() {
  const get = queue.shift();
  if (!get) { busy = false; return; }
  busy = true;
  idle(() => { void fetchAhead(get).then(next); });
}

// what is likely to be opened next, fetched one file at a time while the phone has nothing else to do, once what is on the
// screen has had `after` to settle. A member who asked their phone to spare data is spared it.
export function useAhead(gets: Fetch[], about = '', after = 1500) {
  useEffect(() => {
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const t = setTimeout(() => { queue.push(...gets); if (!busy) next(); }, after);
    return () => clearTimeout(t);
  }, [about]); // eslint-disable-line react-hooks/exhaustive-deps
}
