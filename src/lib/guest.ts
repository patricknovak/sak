// A seat joined with just a name (migration 332): the account sits on a placeholder address on this domain, kept on the
// phone that joined until its member adds an email (KeepSeat). The join function owns the domain; this only reads it.
import { supabase } from './supabase';
import { letAlertsGo } from './native';
import { letBrowserGo } from './push';

export const GUEST_DOMAIN = 'guest.superpoolsai.com';
export const isGuestEmail = (email?: string | null) => (email ?? '').toLowerCase().endsWith(`@${GUEST_DOMAIN}`);

// signing a guest out loses the seat on this phone for good, so it asks first (a fan zone's own words for a fan)
export async function signOut(ask = 'You joined without an email, so signing out loses your place for good. Add an email on the pool’s home first to keep it. Sign out anyway?') {
  const { data } = await supabase.auth.getSession();
  if (isGuestEmail(data.session?.user?.email) && !window.confirm(ask)) return;
  // this device's alerts go with the member (docs/DEVELOPMENT.md §9.188, and a browser's §9.189): asked while there is
  // still a sign-in to ask with, and never for longer than a sign-out should take
  await letAlertsGo().catch(() => undefined);
  await Promise.race([letBrowserGo().catch(() => undefined), new Promise<void>((done) => setTimeout(done, 4000))]);
  // This device only (§9.189). The library's own default ends every sign-in the member has, so signing out of a browser
  // signed their phone out too, an hour later and without a word. A new password is what signs out everywhere else
  // (Profile).
  await supabase.auth.signOut({ scope: 'local' });
}
