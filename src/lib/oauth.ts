// Sign in with Google or Apple (docs/DEVELOPMENT.md §9.73). Nothing is built in: the buttons show for whichever of the
// two Supabase Auth says is switched on (its public settings), so turning a provider on in the dashboard is the whole
// switch. The browser leaves for the provider and comes back to this address with the session in the fragment; that
// return is taken in oauthReturn.ts, before anything can read the address, and the member lands on the page they left. An account that already uses the same confirmed email is the same account.
// Not in the store app yet: there Apple wants its own sheet, which needs a native piece.
import { SUPABASE_URL, setRemember, supabase } from './supabase';
import { isNativeApp } from './platform';
import { OAUTH_AFTER as AFTER, OAUTH_FAILED as FAILED } from './oauthReturn';

export type Provider = 'google' | 'apple';

let asked: Promise<Provider[]> | null = null;
export function oauthProviders(): Promise<Provider[]> {
  if (isNativeApp() || !SUPABASE_URL) return Promise.resolve([]);
  asked ??= fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY as string } })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { external?: Record<string, unknown> } | null) => (['google', 'apple'] as Provider[]).filter((p) => j?.external?.[p] === true))
    .catch(() => { asked = null; return [] as Provider[]; });
  return asked;
}

// leave for the provider; `route` is the page to land on after (the one open now unless said)
export async function continueWith(provider: Provider, route?: string) {
  const here = route ?? (location.hash.startsWith('#/') ? location.hash.slice(1) : '/');
  try { sessionStorage.setItem(AFTER, JSON.stringify({ route: here, provider, at: Date.now() })); } catch { /* the return lands on the front page */ }
  setRemember(true);
  const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: `${location.origin}${location.pathname}` } });
  if (error) { try { sessionStorage.removeItem(AFTER); } catch { /* nothing kept */ } throw error; }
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
