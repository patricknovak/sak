// What the store app does that a browser can't (docs/DEVELOPMENT.md §9.66). Every native piece is loaded only inside
// the app (isNativeApp), so the website never downloads a byte of it.
//  - a link that opens the app (an invite, a pool, a fan zone) lands on its page
//  - Android's back gesture walks back through the app's pages, and closes the app only from home
//  - the status bar sits over the app's own dark top bar
//  - a tap you can feel (haptic) where the app confirms something: a lineup saved, a goal for your starters
//  - press and hold the app's icon for the places this member has (src/lib/iconActions.ts, ios SceneDelegate.swift)
//  - the icon carries how many alerts are unread, cleared when the app opens
//  - the phone's own share sheet with the picture in it, which Android's web view doesn't offer
import { isNativeApp, linkToRoute, nativePlatform, thisDevice } from './platform';
import { loadCrests } from './crestLoad';
import { followTextSize } from './textSize';
import { closeFront } from './inFront';
import { actionPath } from '../../supabase/functions/_shared/alertActions';
import { ringsNext, type Rings } from './alertSeat';

let started = false;
const FOLLOWED = 'sp-link-followed';

const go = (route: string) => {
  const next = `#${route}`;
  if (location.hash !== next) location.hash = next;
};

export async function startNative() {
  if (started || !isNativeApp()) return;
  started = true;
  document.documentElement.classList.add('native-app');
  // our own crests (src/lib/crest.ts) stand in when a club's logo doesn't come, as with no signal: in hand before the
  // first page needs one
  void loadCrests();
  followTextSize();
  const [{ App }, { StatusBar, Style }] = await Promise.all([import('@capacitor/app'), import('@capacitor/status-bar')]);

  // the link that started the app, then every link that brings it to the front. The phone keeps naming the last link
  // for as long as the app runs, and the page reloads on its own (into a pool, after a join), so a link already
  // followed is remembered here: followed again it would undo the reload, and an invite would go round for good
  const open = (url: string) => {
    try { sessionStorage.setItem(FOLLOWED, url); } catch { /* no storage */ }
    const r = linkToRoute(url);
    if (r) go(r);
  };
  const followed = () => { try { return sessionStorage.getItem(FOLLOWED); } catch { return null; } };
  App.getLaunchUrl().then((l) => { if (l?.url && l.url !== followed()) open(l.url); }).catch(() => undefined);
  App.addListener('appUrlOpen', (e) => open(e.url));

  // Android's back: what stands in front of the page goes first, then one page back, or out of the app from home (the
  // hash router keeps the pages in history)
  App.addListener('backButton', ({ canGoBack }) => {
    if (closeFront()) return;
    const home = !location.hash || location.hash === '#/' || location.hash === '#';
    if (canGoBack && !home) history.back();
    else App.minimizeApp().catch(() => App.exitApp());
  });

  // back in the app: the alerts on the lock screen have done their job, and the number on the icon goes with them
  const seen = () => { void clearDelivered(); };
  App.addListener('appStateChange', ({ isActive }) => { if (isActive) seen(); });
  seen();

  StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
  // alerts already allowed: this device is signed up again for whoever is signed in, now and whenever that changes
  const { supabase } = await import('./supabase');
  supabase.auth.onAuthStateChange((_e, s) => alertsFor(s?.user?.id ?? null));
}

// The launch picture stays up until there is a page behind it (28 December 2026). It used to go on a timer, and a phone
// that took longer showed a blank night-coloured screen in between. main.tsx calls this when the first page is in place;
// the letters and the crests get a moment to be ready, so nothing changes shape as it fades. index.html takes the picture
// down after six seconds whatever happens, so a page that fails to start is never hidden behind it.
let revealed = false;
export function firstPage() {
  if (revealed || !isNativeApp()) return;
  revealed = true;
  const ready = Promise.all([document.fonts?.ready, loadCrests()]).catch(() => undefined);
  void Promise.race([ready, new Promise((r) => setTimeout(r, 500))]).then(() => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      void import('@capacitor/splash-screen').then(({ SplashScreen }) => SplashScreen.hide({ fadeOutDuration: 260 })).catch(() => undefined);
    }));
  });
}

// a tap you can feel; nothing on the web. Every toast carries one (components/ui.tsx), so an action that also asks for
// its own doesn't thump twice: a second call within a fifth of a second is dropped.
let lastHaptic = 0;
export function haptic(kind: 'light' | 'success' | 'heavy' | 'error' = 'light') {
  if (!isNativeApp()) return;
  const now = Date.now();
  if (now - lastHaptic < 200) return;
  lastHaptic = now;
  void import('@capacitor/haptics').then(({ Haptics, ImpactStyle, NotificationType }) => {
    if (kind === 'success') return Haptics.notification({ type: NotificationType.Success });
    if (kind === 'error') return Haptics.notification({ type: NotificationType.Error });
    return Haptics.impact({ style: kind === 'heavy' ? ImpactStyle.Heavy : ImpactStyle.Light });
  }).catch(() => undefined);
}

// the lighter tick of a wheel turning, for a finger sliding along a chart: no limit on how often, it is made for it
let turning = false;
export function hapticTick() {
  if (!isNativeApp()) return;
  void import('@capacitor/haptics').then(async ({ Haptics }) => {
    if (!turning) { turning = true; await Haptics.selectionStart(); }
    await Haptics.selectionChanged();
  }).catch(() => undefined);
}

const toBase64 = (blob: Blob) => new Promise<string>((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
  r.onerror = () => no(r.error);
  r.readAsDataURL(blob);
});

// the phone's own share sheet from inside the app, a picture written to the app's cache first so it travels as a file
export async function shareInApp(job: { title: string; text: string; url?: string; blob?: Blob | null; file?: string }): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (!isNativeApp()) return 'unsupported';
  try {
    const { Share } = await import('@capacitor/share');
    let files: string[] | undefined;
    if (job.blob) {
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      const name = (job.file ?? 'super-pools.png').replace(/[^\w.-]/g, '-');
      const w = await Filesystem.writeFile({ path: name, data: await toBase64(job.blob), directory: Directory.Cache });
      files = [w.uri];
    }
    await Share.share({ title: job.title, text: job.text, ...(job.url ? { url: job.url } : {}), ...(files ? { files } : {}), dialogTitle: job.title });
    return 'shared';
  } catch (e) {
    return /cancel/i.test(String((e as Error)?.message ?? e)) ? 'cancelled' : 'unsupported';
  }
}

// ───────────── alerts through Apple and Google (migration 397, docs/DEVELOPMENT.md §9.67) ─────────────
// The app asks once, then hands the phone's token to push_device_register, which signs it up for every team the member
// has. The token is kept on the phone so "Turn off" can let it go. Android needs the Firebase project's
// google-services.json in android/app before it can ring; until that is in the build (VITE_ANDROID_PUSH=on) the card
// says alerts come with the next update instead of crashing on a phone with no Firebase.
const TOKEN = 'sp-native-push-token';
export const nativePushAvailable = () => isNativeApp() && (nativePlatform() === 'ios' || import.meta.env.VITE_ANDROID_PUSH === 'on');
export const nativePushToken = () => { try { return localStorage.getItem(TOKEN); } catch { return null; } };

let listening: Promise<void> | null = null;
let waiting: ((token: string) => void) | null = null;
let failed: ((e: Error) => void) | null = null;

async function listen() {
  const { PushNotifications } = await import('@capacitor/push-notifications');
  await PushNotifications.addListener('registration', async ({ value }) => {
    try { localStorage.setItem(TOKEN, value); } catch { /* no storage */ }
    const { rpc } = await import('./supabase');
    const { appVersion } = await appInfo();
    await rpc('push_device_register', { p_platform: nativePlatform(), p_token: value, p_version: appVersion }).catch(() => undefined);
    waiting?.(value); waiting = null; failed = null;
  });
  await PushNotifications.addListener('registrationError', (e) => { failed?.(new Error(e.error || `This ${thisDevice()} wouldn’t sign up for alerts.`)); waiting = null; failed = null; });
  // a tap on an alert opens its page (the push function sends the page as `route`)
  // and a button under it opens that button's page in the same league (supabase/functions/_shared/alertActions.ts)
  await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification, actionId }) => {
    const d = (notification.data ?? {}) as { route?: string; category?: string; base?: string };
    const button = actionId && actionId !== 'tap' ? actionPath(d.category, actionId) : null;
    const route = button ? `${typeof d.base === 'string' && d.base.startsWith('/p/') ? d.base : ''}${button}` : d.route;
    if (route && route.startsWith('/')) go(route);
  });
}
const ready = () => (listening ??= listen());

async function appInfo() {
  try { const { App } = await import('@capacitor/app'); const i = await App.getInfo(); return { appVersion: `${i.version} (${i.build})` }; } catch { return { appVersion: '' }; }
}

export async function nativePushGranted() {
  if (!nativePushAvailable()) return false;
  const { PushNotifications } = await import('@capacitor/push-notifications');
  return (await PushNotifications.checkPermissions()).receive === 'granted';
}

// ask (the first time), sign the phone up, and wait for its token
export async function enableNativePush() {
  if (!nativePushAvailable()) throw new Error(`Alerts on this ${thisDevice()} come with the next app update.`);
  await ready();
  const { PushNotifications } = await import('@capacitor/push-notifications');
  let p = await PushNotifications.checkPermissions();
  if (p.receive === 'prompt' || p.receive === 'prompt-with-rationale') p = await PushNotifications.requestPermissions();
  if (p.receive !== 'granted') throw new Error('Alerts are off for Super Pools. Turn them on in Settings, under Notifications.');
  const token = new Promise<string>((ok, no) => { waiting = ok; failed = no; setTimeout(() => no(new Error(`This ${thisDevice()} didn’t answer. Try again in a moment.`)), 15_000); });
  await PushNotifications.register();
  return token;
}

export async function disableNativePush() {
  const token = nativePushToken();
  if (token) {
    const { rpc } = await import('./supabase');
    await rpc('push_device_forget', { p_token: token });
  }
  try { localStorage.removeItem(TOKEN); } catch { /* no storage */ }
}

// opening the app clears its delivered alerts and the icon's number (the bell inside keeps what's unread)
async function clearDelivered() {
  if (!(await nativePushGranted().catch(() => false))) return;
  const { PushNotifications } = await import('@capacitor/push-notifications');
  await PushNotifications.removeAllDeliveredNotifications().catch(() => undefined);
}

// With alerts on here, the device is registered again for whoever is signed in: a new seat (a pool joined on the web)
// or a changed token is picked up, and the device answers to the member who has it now. "On here" is the token kept
// when a member turned them on in this copy of the app: "Turn off" takes it away, and until 31 December 2026 the next
// start put the device back anyway, because the phone's own Settings still allowed alerts.
async function refreshNativePush() {
  if (!nativePushToken() || !(await nativePushGranted().catch(() => false))) return;
  await ready();
  const { PushNotifications } = await import('@capacitor/push-notifications');
  await PushNotifications.register().catch(() => undefined);
}

// Whose alerts this device has (31 December 2026, docs/DEVELOPMENT.md §9.188). It used to be signed up once, four
// seconds after the app started, whoever was or wasn't signed in: a start with nobody signed in asked the database for
// something it could only refuse, and somebody who signed in after that had no alerts until the app was next started
// from cold, which on an iPhone can be days. The rule is src/lib/alertSeat.ts; the sign-in is heard in startNative.
let rings: Rings;
function alertsFor(user: string | null) {
  if (!nativePushAvailable()) return;
  const next = ringsNext(rings, user);
  rings = next.rings;
  // the timer may outlast the member: only whoever is still signed in when it goes off is signed up
  if (next.wait !== null) setTimeout(() => { if (rings === user) void refreshNativePush(); }, next.wait);
}

// Signing out lets the device go first (src/lib/guest.ts), while there is still somebody for the database to take it
// from: until then a signed-out phone went on ringing with the alerts of whoever had last used it. It never holds a
// sign-out up: with no way through, the member is signed out all the same and the device is let go by the next person
// to sign in here from the same league, or when Apple or Google says the app is gone.
export async function letAlertsGo() {
  const token = isNativeApp() ? nativePushToken() : null;
  if (!token) return;
  const { supabase } = await import('./supabase');
  const asked = Promise.resolve(supabase.rpc('push_device_forget', { p_token: token })).then(() => undefined, () => undefined);
  await Promise.race([asked, new Promise<void>((done) => setTimeout(done, 2500))]);
}
