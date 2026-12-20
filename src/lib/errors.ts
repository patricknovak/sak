// Error reports (18 December 2026): when a screen crashes on someone's phone we hear about it, instead of finding out
// from a GM a week later. Sentry's browser SDK, loaded after the page is up so it never slows the first paint.
// What leaves the phone is the error and where in the code it happened, the page's path and the browser's make. Never
// a name, an email, an account, a cookie, an address or what was typed: no breadcrumbs, no session replay, no tracing,
// and the path is cut to its first part so an invite code or a pool's web name never rides along.
// The key comes from VITE_SENTRY_DSN (.env.production); empty means nothing loads and nothing is sent. Reports only
// leave the product's own addresses, never localhost, a preview, CI or a browser driven by a test.
import { isChunkError } from '../components/ErrorBoundary';
import { siteHostname } from './platform';

const DSN = (import.meta.env.VITE_SENTRY_DSN as string | undefined) ?? '';
const PRODUCT_HOST = /(^|\.)superpoolsai\.com$/i;

export function errorReportsOn(host = siteHostname(), dsn = DSN) {
  if (!dsn) return false;
  if (typeof navigator !== 'undefined' && navigator.webdriver) return false;
  return PRODUCT_HOST.test(host);
}

// '#/join/AB12CD' says only 'join'; '#/p/podsquad/picks' only 'p'. The query string and anything after go too.
export function safePage(url: string) {
  try {
    const u = new URL(url);
    const first = u.hash.replace(/^#\/?/, '').split(/[/?&]/)[0] ?? '';
    return `${u.origin}${u.pathname}${first ? `#/${first}` : ''}`;
  } catch { return ''; }
}

type Sdk = typeof import('@sentry/browser');
let sdk: Promise<Sdk | null> | null = null;

export function initErrorReports() {
  if (sdk || !errorReportsOn()) return;
  sdk = import('@sentry/browser').then((S) => {
    S.init({
      dsn: DSN,
      environment: 'production',
      dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false, stackFrameVariables: false },
      maxBreadcrumbs: 0,
      tracesSampleRate: 0,
      // a phone still on yesterday's build asking for a chunk that is gone is handled by the reload, not a bug
      beforeSend(event, hint) {
        if (isChunkError(hint?.originalException)) return null;
        delete event.user;
        if (event.request) {
          event.request = { url: safePage(event.request.url ?? ''), headers: { 'User-Agent': event.request.headers?.['User-Agent'] ?? '' } };
        }
        return event;
      },
    });
    return S;
  }).catch(() => null);
}

// A crash a React boundary caught never reaches the browser's own error event, so the boundary hands it over.
export function reportError(error: unknown) {
  void sdk?.then((S) => { S?.captureException(error); });
}
