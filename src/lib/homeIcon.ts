// The mark on the browser's tab, on a phone's Home Screen and beside "Get the full-screen app" (28 December 2026). The
// site's one icon was drawn for the league it grew out of, so every pool on the product's address went onto a phone as SaK's
// crest under the words Super Pools. The page now opens on the Super Pools mark (index.html), and the founding league has
// its crest back while it is the one open. An iPhone reads these links as Add to Home Screen is pressed; Chrome on Android
// reads the manifest, which is the product's for everybody. A web alert follows the same rule (functions/push).
import { isNativeApp, thisDevice } from './platform.ts';

export interface HomeIcon { tab: string; home: string }
export const PRODUCT_ICON: HomeIcon = { tab: './app.svg', home: './app-180.png' };
const SAK_ICON: HomeIcon = { tab: './icon.svg', home: './icon-192.png' };
export const homeIcon = (leagueId: number | null | undefined): HomeIcon => (leagueId === 1 ? SAK_ICON : PRODUCT_ICON);

export function applyHomeIcon(leagueId: number | null | undefined) {
  const mark = homeIcon(leagueId);
  document.querySelector('link[rel="icon"]')?.setAttribute('href', mark.tab);
  document.querySelector('link[rel="apple-touch-icon"]')?.setAttribute('href', mark.home);
}

// What an iPhone shows from the tap on that icon until the page has drawn (docs/DEVELOPMENT.md §9.167): a picture the page
// named, of exactly the screen's size, or else a white screen. There are some forty sizes with the iPads, so the phone draws
// its own: the opening mark as index.html has it, and the one follows the other without a blink. That mark is gone from the
// page once the app has something to show, so it is taken hold of here.
const mark = typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('#launch svg, #launch img');

async function launchPicture(ways: readonly ('portrait' | 'landscape')[]) {
  const r = window.devicePixelRatio, short = Math.min(screen.width, screen.height), long = Math.max(screen.width, screen.height);
  // as large as index.html draws it; SaK's crest, on SaK's own address, fills its square and stands smaller in it
  const side = Math.min(long * .183, short * .4, 252) * (mark instanceof HTMLImageElement ? .73 : 1);
  const at = new Image();
  if (mark instanceof HTMLImageElement) at.src = mark.src;
  else {
    const svg = mark!.cloneNode(true) as Element;
    for (const way of ['width', 'height']) svg.setAttribute(way, String(side * r));
    at.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
  }
  await at.decode();
  for (const way of ways) {
    const [w, h] = way === 'portrait' ? [short, long] : [long, short];
    const c = document.createElement('canvas');
    c.width = w * r; c.height = h * r;
    const g = c.getContext('2d')!;
    g.fillStyle = '#05080f'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(at, (w - side) / 2 * r, (h - side) / 2 * r, side * r, side * r);
    const png = new FileReader();
    png.onload = () => {
      const l = document.createElement('link');
      l.rel = 'apple-touch-startup-image'; l.media = `(orientation: ${way})`; l.href = String(png.result);
      document.head.append(l);
    };
    // packed away from the page's own thread, which somebody may be scrolling
    c.toBlob((b) => { if (b) png.readAsDataURL(b); c.width = c.height = 0; });
  }
}

// once the page has settled, and only where Add to Home Screen is an iPhone's or an iPad's. An iPhone's Home Screen stands
// upright, an iPad's either way
export function startLaunchPicture() {
  if (!mark || isNativeApp()) return;
  const iPad = thisDevice() === 'iPad';
  if (!iPad && !/iPhone|iPod/.test(navigator.userAgent)) return;
  setTimeout(() => { launchPicture(iPad ? ['portrait', 'landscape'] : ['portrait']).catch(() => { /* a white screen, then, as it was */ }); }, 4000);
}
