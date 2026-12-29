// Where a page opens (28 December 2026, docs/DEVELOPMENT.md §9.153). A page you go to opens at its top, and going back (the
// phone's edge swipe, Android's back, a link that says Back) puts you where you were on the one before. Neither was sure
// until now: a page opened for the second time in a visit was drawn at once, as far down as the page you had come from; and
// going back to a page still reading its numbers left you at its top, since the browser only tries once.
// One rule for every page, in here: a page never scrolls the window to its own top itself.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

const KEEP = 'sp-places', MOST = 60;
const LONGEST = 4000;   // a page held for its numbers shows itself after three seconds (src/components/Held.tsx)
const SETTLE = 1000;    // once there, held there while the page's last parts come in
const NEAR = 120;       // a page's end moves by a browser's own bar, or a line fewer than before

// how far down each entry of this tab's history was left, by the key the router gives it; kept through a reload
const places = new Map<string, number>(read());
let here = '';
let stop: (() => void) | null = null;   // a return still under way

function read(): [string, number][] {
  try { return JSON.parse(sessionStorage.getItem(KEEP) ?? '[]') as [string, number][]; } catch { return []; }
}
// The page is going (loaded again, put away). Where it is now is asked for once more: the browser tells of a scroll a moment
// after it, and one made in the last of them was never heard, so the page came back at its top (§9.163)
function keep() {
  if (here && !stop) places.set(here, window.scrollY);
  try { sessionStorage.setItem(KEEP, JSON.stringify([...places].slice(-MOST))); } catch { /* nowhere to keep them */ }
}

// the entry's own key; one the router didn't make (the first page of a visit, an address set by an alert) is given one
let named = 0;
export function entryKey(key: string): string {
  const now = (history.state as { key?: string } | null)?.key;
  if (key !== 'default') return key;
  if (now) return now;
  const mine = `p${Date.now().toString(36)}${named++}`;
  try { history.replaceState({ ...(history.state as object | null), key: mine }, ''); } catch { /* the browser limits these */ }
  return mine;
}

// the step of the visit an address belongs to, for what is kept beside its place (the dock's names)
export const stepOf = (key: string) => (key !== 'default' ? key : (history.state as { key?: string } | null)?.key ?? key);
// the page is being put in its place, so its scrolling is not the reader's
export const placing = () => stop !== null;

// To a spot on the page as soon as the page has it (`put` says whether it did), and held there while the page's last parts
// come in. A finger, a wheel or a key says the reader has taken over.
const TAKEN = ['pointerdown', 'touchstart', 'wheel', 'keydown'] as const;
function arrive(put: () => boolean, never?: () => void) {
  stop?.();
  let there = false, t = 0;
  const done = () => {
    grown.disconnect();
    clearTimeout(t);
    for (const e of TAKEN) window.removeEventListener(e, done, true);
    stop = null;
    places.set(here, window.scrollY);
  };
  const look = () => {
    if (!put() || there) return;
    there = true;
    clearTimeout(t);
    t = window.setTimeout(done, SETTLE);
  };
  const grown = new ResizeObserver(look);
  t = window.setTimeout(() => { never?.(); done(); }, LONGEST);
  for (const e of TAKEN) window.addEventListener(e, done, { capture: true, passive: true });
  stop = done;
  grown.observe(document.body);
  look();
}

// back to where the reader was, once the page is as tall as it was then
function returnTo(y: number) {
  const most = () => document.documentElement.scrollHeight - window.innerHeight;
  const go = () => { const to = Math.min(y, most()); if (Math.abs(window.scrollY - to) > 1) window.scrollTo(0, to); };
  // shorter than it was (a list no longer opened out): its end is the nearest there is
  arrive(() => { if (most() < y - NEAR) return false; go(); return true; }, go);
}

// to a part of the page that is open, by its id: a page held for its numbers has its parts, and shows none of them yet
export function goToPart(id: string, { block = 'start', smooth = true }: { block?: ScrollLogicalPosition; smooth?: boolean } = {}) {
  const glide = smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  arrive(() => {
    const part = document.getElementById(id);
    if (!part?.getClientRects().length) return false;
    part.scrollIntoView({ block, behavior: glide ? 'smooth' : 'auto' });
    return true;
  });
}

// Whose try it is to put a page back. The browser's own comes before the page has anything on it, so it is called off. But an
// iPhone draws the page behind a swipe back from a picture it took of it, and only of a page the browser may put back itself:
// any other is an empty sheet, while the finger moves and for half a second after (WebKit's ViewGestureController). So on
// Apple's browsers every step of the visit is left to the browser, and taken from it for the one moment it would act, which
// is straight after popstate.
const PICTURES = typeof navigator !== 'undefined' && navigator.vendor.startsWith('Apple');
const restores = (who: ScrollRestoration) => { if ('scrollRestoration' in history) history.scrollRestoration = who; };

export function PagePlace() {
  const loc = useLocation();
  const page = useRef<string | null>(null);
  useLayoutEffect(() => {
    const from = page.current, id = entryKey(loc.key);
    page.current = loc.pathname;
    if (id === here) return;
    stop?.();
    here = id;
    const was = places.get(id);
    if (was != null) { if (was > 0) returnTo(was); else window.scrollTo(0, 0); return; }
    // the same page with something else picked on it (a tab, a filter) stays where it is
    if (from != null && from !== loc.pathname) window.scrollTo(0, 0);
    places.set(id, window.scrollY);
  }, [loc]);
  useEffect(() => {
    restores(PICTURES ? 'auto' : 'manual');
    const popped = () => { restores('manual'); window.setTimeout(() => restores('auto')); };
    if (PICTURES) window.addEventListener('popstate', popped);
    const moved = () => { if (!stop) places.set(here, window.scrollY); };
    const away = () => { if (document.visibilityState === 'hidden') keep(); };
    // asked for by hand (the chip in the top bar, a pull): the page is drawn again, in the same place
    const again = () => { const y = window.scrollY; if (y > 0) returnTo(y); };
    window.addEventListener('scroll', moved, { passive: true });
    window.addEventListener('sak:remount', again);
    window.addEventListener('pagehide', keep);
    document.addEventListener('visibilitychange', away);
    return () => {
      window.removeEventListener('popstate', popped);
      window.removeEventListener('scroll', moved);
      window.removeEventListener('sak:remount', again);
      window.removeEventListener('pagehide', keep);
      document.removeEventListener('visibilitychange', away);
    };
  }, []);
  return null;
}

// a tap on the page already open takes it back to its top, as the phone's own tabs do
export function toTopIfOpen(to: string) {
  if ((location.hash.slice(1).split('?')[0] || '/') !== to || !window.scrollY) return;
  window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
