// The store app (20 December 2026, docs/DEVELOPMENT.md §9.66): Super Pools for iPhone, iPad and Android is this same
// site carried inside a native shell (Capacitor, capacitor.config.ts). Inside it the page's address is
// capacitor://localhost (iPhone) or https://localhost (Android), so anything that reads the address to decide where a
// link points, where a live room is, or whether this is the product's own copy asks here instead: in the app the site
// acts as app.superpoolsai.com. Kept free of imports so node tests and the Worker can load it.

export const APP_HOST = 'app.superpoolsai.com';
export const APP_URL = `https://${APP_HOST}/`;

interface CapGlobal { isNativePlatform?: () => boolean; getPlatform?: () => string }
const cap = () => (globalThis as { Capacitor?: CapGlobal }).Capacitor;

// true only inside the store app (the native shell puts window.Capacitor in place before the page runs)
export const isNativeApp = () => { try { return !!cap()?.isNativePlatform?.(); } catch { return false; } };
export const nativePlatform = (): 'ios' | 'android' | 'web' => {
  const p = isNativeApp() ? cap()?.getPlatform?.() : 'web';
  return p === 'ios' || p === 'android' ? p : 'web';
};

// said beside an invite: on the web there is no app to get first; inside the app that would read as a slight on itself
export const joinNote = () => (isNativeApp() ? 'They can join in a browser too.' : 'No app to download.');

// the address the site acts as: the one app's inside the store app, this page's own everywhere else
export const siteHostname = () => (isNativeApp() ? APP_HOST : typeof location !== 'undefined' ? location.hostname : '');

// where the Worker's live rooms are (worker/live.ts, draft.ts, pool.ts): this page's own host on the web, the one app's
// from inside the store app, which has no Worker of its own
export const liveOrigin = () => {
  if (isNativeApp()) return `wss://${APP_HOST}`;
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
};

// a file the app leaves out of its bundle to stay small (the promo films) is read from the one app's address
export const remoteAsset = (path: string) => (isNativeApp() ? `${APP_URL}${path.replace(/^\.?\//, '')}` : path);

// A link that opened the app (a Universal Link on iPhone, an App Link on Android) as the page inside it: the Worker's
// short forms /j/<code> (an invite) and /p/<web name>/<page> (a pool) and the fan zones' /fans/... are real paths on
// app.superpoolsai.com; inside the app every page lives behind the hash. Anything else on the address opens on its own
// hash, or at home. Null for a link that isn't ours.
export function linkToRoute(link: string): string | null {
  let u: URL;
  try { u = new URL(link); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (!/(^|\.)superpools?ai\.com$/.test(host)) return null;
  const q = u.search;
  const join = u.pathname.match(/^\/j\/([A-Za-z0-9_-]+)\/?$/);
  if (join) return `/join/${join[1]}${q}`;
  const pool = u.pathname.match(/^\/p\/([a-z0-9-]+)(\/.*)?$/i);
  if (pool) return `/p/${pool[1]}${pool[2] && pool[2] !== '/' ? pool[2].replace(/\/$/, '') : ''}${q}`;
  if (u.pathname === '/fans' || u.pathname.startsWith('/fans/')) return `${u.pathname.replace(/\/$/, '')}${q}`;
  const hash = u.hash.replace(/^#/, '');
  if (hash.startsWith('/')) return hash;
  return '/';
}
