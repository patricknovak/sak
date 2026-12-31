import { supabase } from './supabase';
import { PRODUCT } from './brand';
import { isNativeApp } from './platform';
import { disableNativePush, enableNativePush, nativePushAvailable, nativePushGranted, nativePushToken } from './native';
import { NOBODY, browserKeeps } from './alertSeat';

export const VAPID_PUBLIC = 'BEz86QWfjI0MlV7iV33KCnUSAahyR9UGXZ3O4MbbVil9vzmYXkoG6i_DhhWP8SYhjdwMcjVxCvGeU50IWMW2P20';

// inside the store app alerts come through Apple and Google instead (src/lib/native.ts); every function here answers
// for whichever the phone has, so the alerts card is one card
export const pushSupported = () => (isNativeApp() ? nativePushAvailable() : 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
// iPhones only allow web push once the site is added to the Home Screen
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
export const isStandalone = () => isNativeApp() || window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

const b64ToBytes = (s: string) => {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export async function swReg() {
  if (!('serviceWorker' in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration('./')) ?? navigator.serviceWorker.register('./sw.js', { scope: './' });
}

export async function currentSubscription() {
  const reg = await swReg();
  return reg ? reg.pushManager.getSubscription() : null;
}

// Whose alerts this browser has (31 December 2026, docs/DEVELOPMENT.md §9.189): the account they were turned on for,
// kept beside the subscription. The rule is src/lib/alertSeat.ts. A private window keeps nothing, and is taken as the
// member's who has it, as every browser was before.
const FOR = 'sp-push-for';
const pushFor = () => { try { return localStorage.getItem(FOR); } catch { return null; } };
const setPushFor = (user: string | null) => { try { if (user) localStorage.setItem(FOR, user); else localStorage.removeItem(FOR); } catch { /* a private window */ } };
const signedIn = async () => (await supabase.auth.getSession()).data.session?.user?.id ?? null;
// ended for good: the push service answers "gone" for the address from then on, and the push function takes away
// every seat's row that names it
const endHere = async (sub: PushSubscription) => { if (await sub.unsubscribe().catch(() => false)) setPushFor(null); };

// What can be said with nothing asked: alerts are off wherever the browser was never allowed them, or the app has no token
// of its own. null is "it has to be asked" (`pushOn`). The alerts card draws from this at once, so a member with alerts
// off never sees it come in over the page a moment late (docs/DEVELOPMENT.md §9.192).
export const pushOffAtOnce = (): false | null => {
  if (!pushSupported()) return false;
  if (isNativeApp()) return nativePushToken() ? null : false;
  return Notification.permission === 'granted' ? null : false;
};

// alerts are on for this device: a web push subscription with permission that is this member's, or the app's token
// with permission
export async function pushOn() {
  if (isNativeApp()) return !!nativePushToken() && await nativePushGranted();
  const s = await currentSubscription();
  if (!s || Notification.permission !== 'granted') return false;
  const user = await signedIn();
  return !!user && browserKeeps(pushFor(), user);
}

// A browser that already has alerts on says which seat is open on it, so every league a member opens there is signed up
// as it is opened (the layout asks, once a seat). Alerts that were somebody else's end here instead: until 31 December
// 2026 the next member to sign in on a shared browser was signed up beside them and got both.
export async function pushHere(user: string) {
  if (isNativeApp() || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const sub = await currentSubscription();
  if (!sub) return;
  if (!browserKeeps(pushFor(), user)) { await endHere(sub); return; }
  const j = sub.toJSON();
  if (!j.endpoint) return;
  const { error } = await supabase.rpc('push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth, p_ua: navigator.userAgent });
  if (!error) setPushFor(user);
}

// Signing out of a browser ends its alerts (src/lib/guest.ts): until then it went on ringing for whoever had left. The
// seat of the league that is open is taken off while there is still a sign-in to ask with, and the address itself is
// ended, which ends it for the member's other seats with or without a way through. It never holds a sign-out up.
export async function letBrowserGo() {
  if (isNativeApp() || typeof Notification === 'undefined' || Notification.permission !== 'granted' || !('serviceWorker' in navigator)) return;
  // only what is there: signing out is no time to start the notification service
  const sub = await navigator.serviceWorker.getRegistration('./').then((reg) => reg?.pushManager.getSubscription() ?? null).catch(() => null);
  if (!sub) return;
  setPushFor(NOBODY);
  const asked = Promise.resolve(supabase.rpc('push_unsubscribe', { p_endpoint: sub.endpoint })).then(() => undefined, () => undefined);
  await Promise.race([asked, new Promise<void>((done) => setTimeout(done, 2500))]);
  await endHere(sub);
}

export async function enablePush() {
  if (isNativeApp()) return enableNativePush();
  if (!pushSupported()) throw new Error(isIOS() && !isStandalone() ? `On iPhone, add ${PRODUCT.name} to your Home Screen first, then turn this on from there.` : 'This browser can’t do push notifications.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Notifications are blocked. Allow them for this site in your browser settings.');
  const reg = await swReg();
  if (!reg) throw new Error('Couldn’t start the notification service.');
  await navigator.serviceWorker.ready;
  const user = await signedIn();
  let had = await reg.pushManager.getSubscription();
  // somebody else's, or one a sign-out was ending: this member gets an address of their own
  if (had && user && !browserKeeps(pushFor(), user)) {
    if (!(await had.unsubscribe().catch(() => false))) throw new Error('Couldn’t start alerts on this browser just now. Try again in a moment.');
    had = null;
  }
  const sub = had ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC) });
  const j = sub.toJSON();
  const { error } = await supabase.rpc('push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth, p_ua: navigator.userAgent });
  if (error) throw error;
  setPushFor(user);
  return sub;
}

export async function disablePush() {
  if (isNativeApp()) return disableNativePush();
  const sub = await currentSubscription();
  if (!sub) return;
  await supabase.rpc('push_unsubscribe', { p_endpoint: sub.endpoint });
  await sub.unsubscribe();
  setPushFor(null);
}

export async function sendTestPush() {
  const { data, error } = await supabase.functions.invoke('push', { body: { test: true } });
  if (error) throw error;
  return data as { devices: number; sent: number; gone: number };
}
