// A row of tabs or chips wider than the phone opens with the one that is on in view, and a tap brings it to the middle
// (28 December 2026, docs/DEVELOPMENT.md §9.144). A link to NHL centre's standings used to open on a row that showed
// Top, Scores and News, none of them lit. One listener for the whole app, run by the layout: a strip needs only the
// `scroll-x` class and a mark on the tab that is on.
import { useEffect } from 'react';

const FADE = 24;
const ON = '.tab-on, [data-on="1"], [aria-selected="true"], [aria-current="page"]';
function centre(strip: Element, smooth: boolean) {
  const on = strip.querySelector<HTMLElement>(ON);
  if (!on || strip.scrollWidth <= strip.clientWidth) return;
  const s = strip.getBoundingClientRect(), b = on.getBoundingClientRect();
  // whole, and not under the fade at a side there is more on (src/index.css)
  const l = strip.scrollLeft > 0 ? FADE : 0, r = strip.scrollLeft < strip.scrollWidth - strip.clientWidth - 1 ? FADE : 0;
  if (!smooth && b.left >= s.left + l && b.right <= s.right - r) return;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  strip.scrollBy({ left: b.left - s.left - (s.width - b.width) / 2, behavior: smooth && !still ? 'smooth' : 'instant' });
}

// the same for a row that lights its own chip as the page moves (src/components/JumpRow.tsx)
export const bringIn = (strip: Element) => centre(strip, true);

export function useTabsInView(at: string) {
  useEffect(() => {
    // a page can arrive after its address does, so it looks again; a finger on the page ends that
    const looks = [60, 400, 1200].map((ms) => window.setTimeout(() => document.querySelectorAll('.scroll-x').forEach((s) => centre(s, false)), ms));
    const stop = () => looks.forEach(clearTimeout);
    const tap = (e: MouseEvent) => {
      const s = (e.target as Element | null)?.closest?.('.scroll-x');
      if (s) requestAnimationFrame(() => requestAnimationFrame(() => centre(s, true)));
    };
    document.addEventListener('pointerdown', stop, { once: true, passive: true });
    document.addEventListener('click', tap);
    return () => { stop(); document.removeEventListener('pointerdown', stop); document.removeEventListener('click', tap); };
  }, [at]);
}
