// Passkeys (docs/DEVELOPMENT.md §9.85): sign in with Face ID, Touch ID, a fingerprint or the phone's screen lock, no
// password. Supabase Auth keeps the public half of the key and checks each sign-in; the private half never leaves the
// member's phone or password manager. Dark until passkeys are switched on for the project (Authentication, Passkeys,
// with superpoolsai.com as the relying party): the button and the card show only when Auth's public settings say so,
// or the build was told to (`VITE_PASSKEYS=on`, for a project whose settings don't carry the answer).
// On the product's own addresses only: a passkey belongs to superpoolsai.com, so another address can't use one, and
// inside the store app the page's address is the app's own (a native sheet would be its own piece of work).
import { SUPABASE_URL, setRemember, supabase } from './supabase';
import { isNativeApp, thisDevice } from './platform';

export type Passkey = { id: string; friendly_name?: string; created_at: string; last_used_at?: string };

const HOSTS = /(^|\.)superpoolsai\.com$|^localhost$|^127\.0\.0\.1$/;
export const passkeysHere = () => typeof window !== 'undefined' && !isNativeApp() && HOSTS.test(location.hostname)
  && 'PublicKeyCredential' in window && typeof navigator.credentials?.get === 'function';

let asked: Promise<boolean> | null = null;
export function passkeysOn(): Promise<boolean> {
  if (!SUPABASE_URL || !passkeysHere()) return Promise.resolve(false);
  if (import.meta.env.VITE_PASSKEYS === 'on') return Promise.resolve(true);
  asked ??= fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY as string } })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { passkey?: unknown; passkey_enabled?: unknown } | null) => j?.passkey === true || j?.passkey_enabled === true)
    .catch(() => { asked = null; return false; });
  return asked;
}

// the member closed the phone's sheet, or it timed out: not an error to show
const backedOut = (e: unknown) => /NotAllowed|AbortError|cancel|aborted|timed out/i.test(`${(e as { name?: string })?.name ?? ''} ${(e as Error)?.message ?? ''} ${(e as { code?: string })?.code ?? ''}`);
const say = (e: unknown, fallback: string) => {
  const code = (e as { code?: string })?.code ?? '';
  if (code === 'webauthn_credential_not_found') return 'That passkey isn’t on a Super Pools account. Sign in with your email, then add it on your profile.';
  if (code === 'webauthn_credential_exists') return `This ${thisDevice()}’s passkey is already on your account.`;
  if (code === 'too_many_passkeys') return 'That’s as many passkeys as an account can hold. Remove one first.';
  if (code === 'passkey_disabled') return 'Passkeys aren’t switched on yet.';
  if (code === 'email_not_confirmed') return 'Confirm your email first, then add a passkey.';
  return fallback;
};

// 'in' signed in where the member stands, 'cancelled' they closed the sheet; anything else throws words to show
export async function passkeySignIn(): Promise<'in' | 'cancelled'> {
  setRemember(true);
  const { data, error } = await supabase.auth.signInWithPasskey();
  if (error) { if (backedOut(error)) return 'cancelled'; throw new Error(say(error, 'That passkey didn’t work. Try again, or use your email.')); }
  if (!data?.session) throw new Error('That passkey didn’t work. Try again, or use your email.');
  return 'in';
}

export async function passkeyAdd(): Promise<Passkey | null> {
  const { data, error } = await supabase.auth.registerPasskey();
  if (error) { if (backedOut(error)) return null; throw new Error(say(error, 'Couldn’t add a passkey here. Try again.')); }
  return (data ?? null) as Passkey | null;
}

export async function passkeyList(): Promise<Passkey[]> {
  const { data, error } = await supabase.auth.passkey.list();
  if (error) throw new Error(say(error, 'Couldn’t read your passkeys.'));
  return (data ?? []) as Passkey[];
}

export async function passkeyRemove(id: string) {
  const { error } = await supabase.auth.passkey.delete({ passkeyId: id });
  if (error) throw new Error(say(error, 'Couldn’t remove that passkey.'));
}
