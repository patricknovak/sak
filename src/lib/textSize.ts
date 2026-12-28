// The words follow the size the member chose for their phone (Settings > Display & Brightness > Text Size, or the larger
// accessibility sizes), as they do in every other app (28 December 2026, docs/DEVELOPMENT.md §9.144). A page inside an
// iPhone app ignores that setting unless it asks: `-apple-system-body` answers with the size of body text now, and 17
// points is what a phone comes with. Between nine tenths and a third larger the pages hold together; past that they
// would cut words off, so it stops there. Android scales a page inside an app by itself.
import { isNativeApp, nativePlatform } from './platform';

// The sample letter stays on the page, out of sight and at its own true size: it changes size when the member moves the
// slider, in Settings or in Control Center with the app open, and the pages follow at once.
let sample: HTMLElement | null = null;

export function followTextSize() {
  if (sample || !isNativeApp() || nativePlatform() !== 'ios' || !document.body) return;
  sample = document.createElement('span');
  sample.setAttribute('aria-hidden', 'true');
  sample.style.cssText = 'font:-apple-system-body;-webkit-text-size-adjust:100%;position:fixed;top:0;left:0;visibility:hidden;pointer-events:none';
  sample.textContent = 'A';
  document.body.append(sample);
  const read = () => {
    const px = sample ? parseFloat(getComputedStyle(sample).fontSize) : 0;
    if (px) document.documentElement.style.setProperty('-webkit-text-size-adjust', `${Math.round(Math.min(1.3, Math.max(0.9, px / 17)) * 100)}%`);
  };
  read();
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(read).observe(sample);
}
