// Sign in with Google or Apple (docs/DEVELOPMENT.md §9.73). Nothing is built in: the buttons show for whichever of the
// two Supabase Auth says is switched on (its public settings), so turning a provider on in the dashboard is the whole
// switch. The browser leaves for the provider and comes back to this address with the session in the fragment; that
// return is taken in oauthReturn.ts, before anything can read the address, and the member lands on the page they left. An account that already uses the same confirmed email is the same account.
// In the iPhone app Apple is the phone's own sheet (appleNative.ts, §9.80) and the member is signed in without leaving.
import { SUPABASE_URL, setRemember, supabase } from './supabase';
import { isNativeApp, nativePlatform } from './platform';
import { OAUTH_AFTER as AFTER, OAUTH_FAILED as FAILED } from './oauthReturn';

export type Provider = 'google' | 'apple';

let asked: Promise<Provider[]> | null = null;
export function oauthProviders(): Promise<Provider[]> {
  // in the store app only what has a sheet of the phone's own: Apple on an iPhone (appleNative.ts). Google waits for
  // its native piece, and Apple's rule 4.8 is met by Apple being there.
  const native = isNativeApp();
  if (!SUPABASE_URL || (native && nativePlatform() !== 'ios')) return Promise.resolve([]);
  asked ??= fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY as string } })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { external?: Record<string, unknown> } | null) => (native ? ['apple'] as Provider[] : ['google', 'apple'] as Provider[]).filter((p) => j?.external?.[p] === true))
    .catch(() => { asked = null; return [] as Provider[]; });
  return asked;
}

// leave for the provider; `route` is the page to land on after (the one open now unless said)
// Answers 'left' when the browser is on its way to the provider, 'in' when the member is signed in where they stand
// (the iPhone app's Apple sheet), 'cancelled' when they closed that sheet.
export async function continueWith(provider: Provider, route?: string): Promise<'left' | 'in' | 'cancelled'> {
  if (isNativeApp()) {
    if (provider !== 'apple') throw new Error('Not in the app yet');
    return (await import('./appleNative')).appleSignIn();
  }
  const here = route ?? (location.hash.startsWith('#/') ? location.hash.slice(1) : '/');
  try { sessionStorage.setItem(AFTER, JSON.stringify({ route: here, provider, at: Date.now() })); } catch { /* the return lands on the front page */ }
  setRemember(true);
  const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: `${location.origin}${location.pathname}` } });
  if (error) { try { sessionStorage.removeItem(AFTER); } catch { /* nothing kept */ } throw error; }
  return 'left';
}

// what the last return said went wrong, once (the sign-in page shows it)
export function oauthFailure(): string | null {
  try { const v = sessionStorage.getItem(FAILED); sessionStorage.removeItem(FAILED); return v; } catch { return null; }
}

// the name the provider gave, for a first seat
export function providerName(meta: Record<string, unknown> | null | undefined): string {
  const v = meta?.full_name ?? meta?.name ?? '';
  return typeof v === 'string' ? v.trim().slice(0, 40) : '';
}
