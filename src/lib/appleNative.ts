// Sign in with Apple inside the iPhone app (docs/DEVELOPMENT.md §9.80): the phone's own sheet instead of a trip to a
// browser. Apple signs a token that carries a nonce we made; Supabase Auth checks the token against that nonce and the
// app's id, and the member is signed in where they stand, with no page load. The plugin is ios/App/App/
// AppleSignInPlugin.swift.
import { supabase, setRemember } from './supabase';

type Plugin = { signIn: (o: { nonce: string }) => Promise<{ token?: string; name?: string; cancelled?: boolean }> };

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b instanceof Uint8Array ? b.buffer : b)].map((x) => x.toString(16).padStart(2, '0')).join('');

// 'in': signed in; 'cancelled': the member closed the sheet
export async function appleSignIn(): Promise<'in' | 'cancelled'> {
  const { registerPlugin } = await import('@capacitor/core');
  const apple = registerPlugin<Plugin>('AppleSignIn');
  // Apple is shown the nonce's hash and puts that in the token; Supabase is given the nonce itself and hashes it to compare
  const raw = hex(crypto.getRandomValues(new Uint8Array(24)));
  const hashed = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)));
  const r = await apple.signIn({ nonce: hashed });
  if (r.cancelled || !r.token) return 'cancelled';
  setRemember(true);
  const { error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: r.token, nonce: raw });
  if (error) throw error;
  // Apple hands the name over only the first time, and never inside the token: keep it for the first seat
  if (r.name) await supabase.auth.updateUser({ data: { full_name: r.name.slice(0, 40) } }).catch(() => {});
  return 'in';
}
