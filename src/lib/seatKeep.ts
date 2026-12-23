// A seat joined with just a name is kept twice (22 December 2026, docs/DEVELOPMENT.md §9.131): in this browser's
// storage, as every sign-in is, and in a cookie the Worker sets (worker/seat.ts). Safari clears a site's storage after
// seven days without a visit, so a friend who joined before Christmas and came back the night the brackets opened was a
// stranger again, with no email to sign in with. Now the page asks the Worker for the seat when it finds its storage
// cleared. Only a name-only seat is kept: an account with an email signs in again. A site with no Worker (a preview, a
// test) answers something else, and nothing changes.
//
// The cookie is a spare of the one sign-in, never a second one: two browsers renewing the same sign-in end it for both.
// So it is kept and used only where storage is cleared (Safari, and every browser on an iPhone), never by a copy
// installed on the Home Screen or in the Dock (which starts with Safari's cookies and keeps its own storage for good),
// and only when this browser's storage holds nothing at all.
import type { Session } from '@supabase/supabase-js';
import { remembered, signInStored, supabase } from './supabase';
import { isGuestEmail } from './guest';
import { isNativeApp } from './platform';
import { isStandalone } from './push';

// What the cookie holds, as far as this browser knows: 'kept' this seat; 'forget' something that must go, written down
// before the Worker is asked so a dropped connection can't lose it; 'none' nothing. No answer: storage is new or was
// cleared, the one time the cookie is asked for.
const KEY = 'sp-seat';
type State = 'kept' | 'forget' | 'none';
const state = () => { try { return localStorage.getItem(KEY) as State | null; } catch { return null; } };
const mark = (s: State) => { try { localStorage.setItem(KEY, s); } catch { /* storage blocked: never started */ } };

const installed = () => isStandalone() || ['fullscreen', 'minimal-ui'].some((m) => window.matchMedia(`(display-mode: ${m})`).matches);
const clearsStorage = () => navigator.vendor === 'Apple Computer, Inc.';
const canStore = () => { try { localStorage.setItem('sp-seat-try', '1'); localStorage.removeItem('sp-seat-try'); return true; } catch { return false; } };

const ask = (method: 'PUT' | 'POST' | 'DELETE', body?: unknown) => fetch('/api/seat', {
  method, keepalive: method !== 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
}).then((r) => (r.ok ? r.json() as Promise<{ ok?: boolean; t?: string | null }> : null)).catch(() => null);

// the first version's mark, for the hour or so it was live (22 December): it kept the cookie in every browser
const OLD = 'sp-seat-kept';

let started = false;
export function startSeatKeep() {
  if (started || isNativeApp() || installed() || !canStore()) return;
  started = true;
  const old = localStorage.getItem(OLD) === '1';
  if (!clearsStorage()) {
    if (old) void ask('DELETE').then((r) => { if (r?.ok) localStorage.removeItem(OLD); });
    return;
  }
  if (old) { localStorage.removeItem(OLD); if (state() === null) mark('kept'); }
  let want = ''; // the name-only sign-in this page is on
  let kept = ''; // the one the Worker last said it kept
  let restoring = false;
  let theirs: Session | null = null; // a sign-in made by hand while the cookie's was on its way
  // one after another, so a sign-out right after a sign-in is the one that stands
  let line: Promise<unknown> = Promise.resolve();
  const next = (f: () => Promise<unknown>) => { line = line.then(f, f); };

  const put = () => next(async () => {
    const t = want;
    if (!t || t === kept || !(await ask('PUT', { t }))?.ok) return;
    kept = t;
    if (want) mark('kept');
  });
  const drop = () => next(async () => {
    if (want || state() !== 'forget' || !(await ask('DELETE'))?.ok) return;
    kept = '';
    if (!want) mark('none');
  });
  const forget = () => { want = ''; if (state() === 'none') return; mark('forget'); drop(); };

  const restore = () => next(async () => {
    const a = await ask('POST');
    if (!a?.t) { if (a?.t === null && state() === null) mark('none'); return; }
    // someone who signed in while it was asked keeps the sign-in they made, and theirs is the only one
    if (signInStored() || state() !== null) return;
    restoring = true;
    const { error } = await supabase.auth.refreshSession({ refresh_token: a.t });
    restoring = false;
    // signed in by hand while this one was being renewed, which put it in its place: theirs goes back
    if (theirs) {
      const s = theirs;
      theirs = null;
      // no connection to put it back with: better signed out than left on somebody else's seat
      if ((await supabase.auth.setSession(s)).error) await supabase.auth.signOut({ scope: 'local' });
      return;
    }
    // a seat that is gone is forgotten; a connection that dropped is not a reason to
    if (error?.status && error.status >= 400 && error.status < 500 && error.status !== 429) forget();
  });

  supabase.auth.onAuthStateChange((e, s) => {
    if (restoring) {
      if (e === 'SIGNED_IN' && s) theirs = s;
      else if (theirs) return;
    }
    if (s) {
      if (!isGuestEmail(s.user?.email) || !remembered()) { forget(); return; }
      if (s.refresh_token === want && want === kept) return;
      want = s.refresh_token;
      if (state() !== 'forget') mark('kept');
      put();
      return;
    }
    if (e === 'SIGNED_OUT') { forget(); return; }
    // opened signed out. A sign-in that is stored but couldn't be renewed just now is still this browser's own
    if (e !== 'INITIAL_SESSION' || signInStored()) return;
    if (state() === null) restore();
    // signed out here before, whether or not the Worker heard
    else forget();
  });
  // what a dropped connection held up
  window.addEventListener('online', () => { if (want) put(); else if (state() === 'forget') drop(); });
}
