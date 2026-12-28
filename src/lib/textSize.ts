// The words follow the size the member chose for their phone (Settings > Display & Brightness > Text Size, or the larger
// accessibility sizes), as they do in every other app (28 December 2026, docs/DEVELOPMENT.md §9.144). A page inside an
// iPhone app ignores that setting unless it asks: `-apple-system-body` answers with the size of body text now, and 17
// points is what a phone comes with. Between nine tenths and a third larger the pages hold together; past that they
// would cut words off, so it stops there. Android scales a page inside an app by itself, and is only asked by how much.
//
// Two things on <html> say how much room the words have (§9.151): --tz, how large they are set (1 as the phone comes),
// and data-tight, while a line holds fewer of them than on the narrowest phone the pages are drawn for. That is a phone
// set to larger text, and one whose whole screen is zoomed (Display Zoom), where the app is 320 points across. In a class
// it is `tight:`, for a row of tiles that goes to fewer or a table that gives up a column; a figure in a tile of its own
// sizes itself (`Fit` in src/components/ui.tsx).
import { isNativeApp, nativePlatform } from './platform';

const NARROWEST = 350;   // points of page, at the phone's own text size: 360 is roomy enough, 320 isn't
const UNSEEN = 'position:fixed;top:0;left:0;visibility:hidden;pointer-events:none';
let scale = 1;
let ruler: HTMLElement | null = null, sample: HTMLElement | null = null;

const put = (css: string, text = '') => {
  const e = document.createElement(text ? 'span' : 'div');
  e.setAttribute('aria-hidden', 'true');
  e.style.cssText = `${css};${UNSEEN}`;
  e.textContent = text;
  document.body.append(e);
  return e;
};

function fit() {
  if (!ruler) return;
  const root = document.documentElement;
  root.style.setProperty('--tz', String(scale));
  root.toggleAttribute('data-tight', ruler.offsetWidth > 0 && ruler.offsetWidth / scale < NARROWEST);
}

/** Watches how wide the page is, clear of what the phone keeps at its sides: it is folded, turned, put beside another app. */
export function followWidth() {
  if (ruler || typeof document === 'undefined' || !document.body) return;
  ruler = put('height:0;width:calc(100vw - var(--sal) - var(--sar))');
  fit();
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fit).observe(ruler);
}

/** The sample letter stays on the page, out of sight and at its own true size: it changes size when the member moves the
 *  slider, in Settings or in Control Center with the app open, and the pages follow at once. */
export function followTextSize() {
  if (sample || !isNativeApp() || !document.body) return;
  const ios = nativePlatform() === 'ios';
  sample = put(ios ? 'font:-apple-system-body;-webkit-text-size-adjust:100%' : 'font-size:17px', 'A');
  sample.dataset.textSize = '';
  const read = () => {
    const px = sample ? parseFloat(getComputedStyle(sample).fontSize) : 0;
    if (!px) return;
    scale = ios ? Math.round(Math.min(1.3, Math.max(0.9, px / 17)) * 100) / 100 : Math.round((px / 17) * 100) / 100;
    // on the body and never on <html>: there an iPhone counts a rem by the resized letters too, so every gap, row and
    // column went up and down with the words, and a column that already grows with them (`fits-8`) grew twice (§9.157)
    if (ios) document.body.style.setProperty('-webkit-text-size-adjust', `${Math.round(scale * 100)}%`);
    fit();
  };
  read();
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(read).observe(sample);
}
