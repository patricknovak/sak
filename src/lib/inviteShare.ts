// Share-after-create and invite URLs with ?src= for growth attribution (join_group / invite_share).
// Kept free of supabase so unit tests can load it under node.
import { siteHostname } from './platform.ts';

const SHARE_AFTER_CREATE = 'sp-share-after-create';
const APP = 'https://app.superpoolsai.com/';
const PRODUCT_DOMAIN = /(^|\.)superpools?ai\.com$/;

export function markShareAfterCreate() {
  try { sessionStorage.setItem(SHARE_AFTER_CREATE, '1'); } catch { /* private mode */ }
  markFreshArrival();
}

// the visit right after a create or a join: the first screen has one job, so the Home Screen sheet waits
const FRESH = 'sp-fresh-arrival';
export function markFreshArrival() {
  try { sessionStorage.setItem(FRESH, String(Date.now())); } catch { /* private mode */ }
}
export function freshArrival(within = 15 * 60_000): boolean {
  try { return Date.now() - Number(sessionStorage.getItem(FRESH) ?? 0) < within; } catch { return false; }
}

export function consumeShareAfterCreate(): boolean {
  try {
    if (sessionStorage.getItem(SHARE_AFTER_CREATE) !== '1') return false;
    sessionStorage.removeItem(SHARE_AFTER_CREATE);
    return true;
  } catch { return false; }
}

// Short /j/<code> on product hosts (unfurls in chat); elsewhere the app's #/join/<code>.
// Optional src (e.g. share) rides on the query for join_group attribution.
export function inviteLinkWithSrc(code: string, opts?: { src?: string; next?: string | null; hostname?: string; origin?: string; pathname?: string }) {
  const host = (opts?.hostname ?? siteHostname()).toLowerCase();
  const src = (opts?.src || '').trim().slice(0, 40);
  // the event the pool is waiting on (src/lib/comingEvents.ts), so the invite and its preview can say when it opens
  const q = [src && `src=${encodeURIComponent(src)}`, opts?.next && `next=${encodeURIComponent(opts.next)}`].filter(Boolean).map((x, i) => `${i ? '&' : '?'}${x}`).join('');
  if (PRODUCT_DOMAIN.test(host) || host === 'app.superpoolsai.com') return `${APP}j/${code}${q}`;
  const origin = opts?.origin ?? (typeof location !== 'undefined' ? location.origin : 'http://localhost');
  const pathname = opts?.pathname ?? (typeof location !== 'undefined' ? location.pathname : '/');
  return `${origin}${pathname}#/join/${code}${q}`;
}
