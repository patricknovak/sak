// The number on the installed web app's icon (docs/DEVELOPMENT.md §9.109): the store app's icon has carried the
// unread count since §9.68, and a web app on a Home Screen can too (the Badging API: an iPhone's Home Screen web app
// with alerts on, an installed app on a computer; Android draws a dot). The service worker sets it as an alert
// arrives (public/sw.js, the count sent by the push function); this keeps it true while the app is open, so reading
// the alerts takes the number off. Where the phone has no such thing, nothing happens.
import { isNativeApp } from './platform';

type Badged = Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };

export function setIconBadge(n: number) {
  if (isNativeApp() || typeof navigator === 'undefined') return;   // the store app keeps its own (src/lib/native.ts)
  const nav = navigator as Badged;
  try {
    if (n > 0) void nav.setAppBadge?.(Math.min(n, 99))?.catch(() => undefined);
    else void nav.clearAppBadge?.()?.catch(() => undefined);
  } catch { /* not this browser */ }
}
