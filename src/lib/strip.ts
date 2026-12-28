// The strip a folding iPhone keeps down one side of its screen for its clock and camera, closed and open on its side
// (28 December 2026, docs/DEVELOPMENT.md §9.145). Apple's own apps stand their tabs in it, under the clock, so the page
// has the whole height; while there is one <html> carries data-strip and the dock does the same (src/components/Dock.tsx,
// src/index.css). A phone turned on its side has its camera at one end too, but keeps as much clear at the other end: a
// strip is on one side only. Safari keeps web pages off it altogether, so this is the app's.
import { useSyncExternalStore } from 'react';

export type Strip = 'left' | 'right' | null;
const WIDE = 60, NONE = 24;   // points: the strip is 84 across, a camera at the side of an ordinary phone is on both
export const stripOf = (left: number, right: number): Strip => (right >= WIDE && left < NONE ? 'right' : left >= WIDE && right < NONE ? 'left' : null);

let side: Strip = null;
const subs = new Set<() => void>();

let started = false;
export function startStrip() {
  if (started || typeof document === 'undefined' || typeof ResizeObserver === 'undefined') return;
  started = true;
  // two boxes as wide as what the phone keeps on each side: they change when it is folded, turned, or put beside another app
  const [l, r] = (['left', 'right'] as const).map((s) => {
    const box = document.createElement('div');
    box.style.cssText = `position:fixed;top:0;left:0;height:1px;width:env(safe-area-inset-${s},0px);visibility:hidden;pointer-events:none`;
    box.setAttribute('aria-hidden', 'true');
    return document.body.appendChild(box);
  });
  const read = () => {
    const now = stripOf(l.offsetWidth, r.offsetWidth);
    if (now === side) return;
    side = now;
    if (now) document.documentElement.dataset.strip = now; else delete document.documentElement.dataset.strip;
    subs.forEach((f) => f());
  };
  const watch = new ResizeObserver(read);
  watch.observe(l); watch.observe(r);
  read();
}
export const useStrip = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => side);
