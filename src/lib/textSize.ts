// The words follow the size the member chose for their phone (Settings > Display & Brightness > Text Size, or the larger
// accessibility sizes), as they do in every other app (28 December 2026, docs/DEVELOPMENT.md §9.144). A page inside an
// iPhone app ignores that setting unless it asks: `-apple-system-body` answers with the size of body text now, and 17
// points is what a phone comes with. Between nine tenths and a third larger the pages hold together; past that they
// would cut words off, so it stops there. Android scales a page inside an app by itself.
import { isNativeApp, nativePlatform } from './platform';

export function followTextSize() {
  if (!isNativeApp() || nativePlatform() !== 'ios' || !document.body) return;
  const probe = document.createElement('span');
  probe.style.cssText = 'font:-apple-system-body;position:absolute;visibility:hidden;pointer-events:none';
  probe.textContent = 'A';
  document.body.append(probe);
  const px = parseFloat(getComputedStyle(probe).fontSize);
  probe.remove();
  if (!px) return;
  document.documentElement.style.setProperty('-webkit-text-size-adjust', `${Math.round(Math.min(1.3, Math.max(0.9, px / 17)) * 100)}%`);
}
