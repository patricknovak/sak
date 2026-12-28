// A page, a tab or a sheet keeps its code in a file of its own, so the app opens on little of it. The first time each was
// opened its file was fetched then, and React's `lazy` holds the spinner it puts up for 300 ms however soon the file comes
// (its FALLBACK_THROTTLE), so every page's first opening blinked (28 December 2026, docs/DEVELOPMENT.md §9.153). `part` is
// `lazy` without that: its file can be fetched before it is asked for, when it is drawn at once with nothing in between,
// and where it wasn't, `wait` stands in for exactly as long as the file takes. Pages are listed in pages.tsx.
import { startTransition, useEffect, useLayoutEffect, useState, type ComponentType, type ReactNode } from 'react';

export type Part<P = object> = ComponentType<P> & { fetch: () => Promise<void> };

// files being fetched because somebody opened what is in them, and ahead of that
let asked = 0, early = 0;
// a file fetched ahead that couldn't be had is nobody's trouble yet: the page isn't loaded again for it (main.tsx)
export const onlyAhead = () => early > 0 && asked === 0;

export function part<P extends object = object>(load: () => Promise<{ default: ComponentType<P> }>, wait: ReactNode = null, onDrawn?: () => void): Part<P> {
  let here: ComponentType<P> | null = null;
  const fetch = async () => {
    if (here) return;
    const m = await load();
    // the file is gone after a deploy and the page is being loaded again (vite:preloadError): the error screen says so
    if (!m) throw new Error('Failed to fetch dynamically imported module');
    here = m.default;
  };
  function Part(props: P) {
    const [It, setIt] = useState<ComponentType<P> | null>(() => here);
    const [lost, setLost] = useState<{ why: unknown } | null>(null);
    useLayoutEffect(() => {
      if (It) return;
      let gone = false;
      asked++;
      // drawn as a transition: a big page (a draft's board) is built a little at a time, and a finger is answered in between
      fetch().then(() => { if (!gone) startTransition(() => setIt(() => here)); }, (why) => { if (!gone) setLost({ why }); }).finally(() => { asked--; });
      return () => { gone = true; };
    }, [It]);
    useEffect(() => { if (It) onDrawn?.(); }, [It]);
    if (lost) throw lost.why;
    return It ? <It {...props} /> : <>{wait}</>;
  }
  return Object.assign(Part, { fetch });
}

// ───────── ahead of time ─────────
type Fetch = () => Promise<unknown>;
export async function fetchAhead(get: Fetch) {
  early++;
  try { await get(); } catch { /* no line, or a file a deploy replaced: it is asked for again when it is opened */ } finally { early--; }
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
