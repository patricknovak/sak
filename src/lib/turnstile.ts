// The bot check on the open doors (docs/LAUNCH-READINESS-2026-10-28.md item 8): Cloudflare Turnstile, free, asked for
// only when the site was built with a site key (VITE_TURNSTILE_SITE_KEY, public) and only at the moment someone presses
// the button that makes an account (starting a pool or a league, joining with an email or just a name, a fan's name).
// Most people never see it: the widget runs out of sight and shows a box only when Cloudflare wants a click. With no
// site key every door works as before and `humanToken()` answers undefined; the join function checks the token only once
// its secret, TURNSTILE_SECRET, is set, so the order is site key first, secret second.
//
// The key reaches the site one of two ways (24 November 2026): built in (VITE_TURNSTILE_SITE_KEY), or asked of the join
// function, which answers the TURNSTILE_SITE_KEY secret kept beside TURNSTILE_SECRET. The second needs no build: both
// secrets are pasted on one screen and the check is on. `doorSwitches()` is that answer, asked once per visit, and the
// Platform page reads it to show which switches are on.

import { supabase } from './supabase';
import { APP_URL, isNativeApp } from './platform';

const BUILT_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim() ?? '';

export type DoorSwitches = {
  turnstile: string;   // the widget's public key the function holds, '' when it has none
  human: boolean;      // the function checks tokens (its secret is set)
  codes: boolean;      // a new email is confirmed by a 6-digit code
  known: boolean;      // false when the function couldn't be asked, or is a copy from before it answered this
};
let asked: Promise<DoorSwitches> | null = null;
export function doorSwitches(): Promise<DoorSwitches> {
  asked ??= supabase.functions.invoke('join', { body: { config: true } }).then(({ data, error }) => {
    const d = (!error && data?.ok === true ? data : null) as { turnstile?: unknown; human?: unknown; codes?: unknown } | null;
    if (!d) { asked = null; return { turnstile: '', human: false, codes: false, known: false }; }
    return { turnstile: typeof d.turnstile === 'string' ? d.turnstile.trim() : '', human: d.human === true, codes: d.codes === true, known: true };
  }, () => { asked = null; return { turnstile: '', human: false, codes: false, known: false }; });
  return asked;
}
export const builtSiteKey = () => BUILT_KEY;
const siteKey = async () => BUILT_KEY || (await doorSwitches()).turnstile;
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

type Turnstile = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  execute: (id: string) => void;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global { interface Window { turnstile?: Turnstile } }

let loading: Promise<Turnstile> | null = null;
function load(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('turnstile')));
    s.onerror = () => { loading = null; reject(new Error('turnstile')); };
    document.head.appendChild(s);
  });
  return loading;
}

// One token for one press of the button. A token is good once, so each call renders a fresh widget and removes it after.
// The box, when Cloudflare asks for a click, sits at the foot of the screen over the page, in the product's dark card.
export async function humanToken(): Promise<string | undefined> {
  const SITE_KEY = await siteKey();
  if (!SITE_KEY) return undefined;
  if (isNativeApp()) return framedToken(SITE_KEY);
  const ts = await load().catch(() => null);
  if (!ts) return undefined;   // the script didn't load (blocked or offline): the function says so if it needed one
  const box = document.createElement('div');
  box.setAttribute('aria-live', 'polite');
  box.style.cssText = 'position:fixed;left:calc(50% + (var(--sal) - var(--sar)) / 2);bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:80';
  document.body.appendChild(box);
  return new Promise<string | undefined>((resolve) => {
    let id = '';
    const done = (token?: string) => {
      try { if (id) ts.remove(id); } catch { /* already gone */ }
      box.remove();
      resolve(token);
    };
    const timer = window.setTimeout(() => done(undefined), 60_000);
    id = ts.render(box, {
      sitekey: SITE_KEY,
      appearance: 'interaction-only',
      theme: 'dark',
      callback: (token: string) => { window.clearTimeout(timer); done(token); },
      'error-callback': () => { window.clearTimeout(timer); done(undefined); },
      'expired-callback': () => { window.clearTimeout(timer); done(undefined); },
    });
  });
}

// Inside the store app the widget can't run on the page itself: Cloudflare's key allows the product's addresses, and the
// app's own is capacitor://localhost. So the app frames one small page of the product's (public/human.html), which runs
// the widget where it is allowed and hands the token up. Out of sight unless Cloudflare wants a click.
function framedToken(key: string): Promise<string | undefined> {
  const box = document.createElement('div');
  box.setAttribute('aria-live', 'polite');
  box.style.cssText = 'position:fixed;left:calc(50% + (var(--sal) - var(--sar)) / 2);bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:80;width:300px;height:65px;pointer-events:none;opacity:0';
  const frame = document.createElement('iframe');
  frame.title = 'Checking you’re a person';
  // no .html: Cloudflare forwards that address to this one, and only this one carries the headers that let it be framed
  frame.src = `${APP_URL}human?k=${encodeURIComponent(key)}`;
  frame.style.cssText = 'border:0;width:300px;height:65px;background:transparent;color-scheme:dark';
  box.appendChild(frame);
  document.body.appendChild(box);
  const origin = new URL(APP_URL).origin;
  return new Promise<string | undefined>((resolve) => {
    const done = (token?: string) => { window.clearTimeout(timer); window.removeEventListener('message', hear); box.remove(); resolve(token); };
    const hear = (e: MessageEvent) => {
      const m = e.data as { sp?: string; token?: unknown; error?: unknown; show?: unknown } | null;
      if (e.origin !== origin || e.source !== frame.contentWindow || m?.sp !== 'human') return;
      if (typeof m.token === 'string' && m.token) done(m.token);
      else if (m.error) done(undefined);
      // Cloudflare wants a click: the box comes into sight and takes the tap
      else if (m.show) { box.style.opacity = '1'; box.style.pointerEvents = 'auto'; }
    };
    const timer = window.setTimeout(() => done(undefined), 60_000);
    window.addEventListener('message', hear);
  });
}

// The body field the join function reads; empty when the check is off, so the request is the same as before.
export async function humanField(): Promise<{ turnstile?: string }> {
  const t = await humanToken();
  return t ? { turnstile: t } : {};
}
