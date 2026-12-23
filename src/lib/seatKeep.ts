// A seat joined with just a name is kept twice (22 December 2026, docs/DEVELOPMENT.md §9.131): in this browser's
// storage, as every sign-in is, and in a cookie the Worker sets (worker/seat.ts). Safari on an iPhone clears a site's
// storage after seven days without a visit, so a friend who joined before Christmas and came back the night the
// brackets opened was a stranger again, with no email to sign in with. Now the page asks the Worker for the seat when it
// finds itself signed out. Only a name-only seat is kept: an account with an email signs in again. A site with no
// Worker (a preview, a test) answers something else, and nothing changes.
import { remembered, supabase } from './supabase';
import { isGuestEmail } from './guest';
import { isNativeApp } from './platform';

// whether this phone has a cookie to forget, so nobody else's visits ask about one
const FLAG = 'sp-seat-kept';
const flag = (on?: boolean) => { try { if (on === true) localStorage.setItem(FLAG, '1'); if (on === false) localStorage.removeItem(FLAG); return localStorage.getItem(FLAG) === '1'; } catch { return false; } };

const ask = (method: 'PUT' | 'POST' | 'DELETE', body?: unknown) => fetch('/api/seat', {
  method, keepalive: method !== 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
}).then((r) => (r.ok ? r.json() as Promise<{ t?: string | null }> : null)).catch(() => null);

let started = false;
export function startSeatKeep() {
  // the store app's storage isn't Safari's: it stays until the app is deleted, and there is no Worker beside it
  if (started || isNativeApp()) return;
  started = true;
  let kept = '';
  // one after another, so a sign-out right after a sign-in is the one that stands
  let line: Promise<unknown> = Promise.resolve();
  const next = (f: () => Promise<unknown>) => { line = line.then(f, f); };
  const forget = () => { kept = ''; flag(false); next(() => ask('DELETE')); };

  supabase.auth.onAuthStateChange((e, s) => {
    if (e === 'SIGNED_OUT') { if (flag()) forget(); return; }
    if (s) {
      if (!isGuestEmail(s.user?.email) || !remembered()) { if (flag()) forget(); return; }
      if (s.refresh_token === kept) return;
      kept = s.refresh_token;
      flag(true);
      next(() => ask('PUT', { t: s.refresh_token }));
      return;
    }
    if (e !== 'INITIAL_SESSION') return;
    next(async () => {
      const t = (await ask('POST'))?.t;
      if (!t) return;
      // someone who signed in while it was asked keeps the sign-in they made
      if ((await supabase.auth.getSession()).data.session) return;
      const { error } = await supabase.auth.refreshSession({ refresh_token: t });
      // a seat that is gone is forgotten; a connection that dropped is not a reason to
      if (error?.status && error.status >= 400 && error.status < 500 && error.status !== 429) await ask('DELETE');
    });
  });
}
