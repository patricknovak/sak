// What the store app does that a browser can't (docs/DEVELOPMENT.md §9.66). Every native piece is loaded only inside
// the app (isNativeApp), so the website never downloads a byte of it.
//  - a link that opens the app (an invite, a pool, a fan zone) lands on its page
//  - Android's back gesture walks back through the app's pages, and closes the app only from home
//  - the status bar sits over the app's own dark top bar
//  - a tap you can feel (haptic) where the app confirms something: a lineup saved, a goal for your starters
//  - the phone's own share sheet with the picture in it, which Android's web view doesn't offer
import { isNativeApp, linkToRoute } from './platform';

let started = false;

const go = (route: string) => {
  const next = `#${route}`;
  if (location.hash !== next) location.hash = next;
};

export async function startNative() {
  if (started || !isNativeApp()) return;
  started = true;
  document.documentElement.classList.add('native-app');
  const [{ App }, { StatusBar, Style }, { SplashScreen }] = await Promise.all([
    import('@capacitor/app'), import('@capacitor/status-bar'), import('@capacitor/splash-screen'),
  ]);

  // the link that started the app, then every link that brings it to the front
  const open = (url: string) => { const r = linkToRoute(url); if (r) go(r); };
  App.getLaunchUrl().then((l) => { if (l?.url) open(l.url); }).catch(() => undefined);
  App.addListener('appUrlOpen', (e) => open(e.url));

  // Android's back: one page back, or out of the app from home (the hash router keeps the pages in history)
  App.addListener('backButton', ({ canGoBack }) => {
    const home = !location.hash || location.hash === '#/' || location.hash === '#';
    if (canGoBack && !home) history.back();
    else App.minimizeApp().catch(() => App.exitApp());
  });

  StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
  SplashScreen.hide().catch(() => undefined);
}

// a light tap you can feel; nothing on the web
export function haptic(kind: 'light' | 'success' | 'heavy' = 'light') {
  if (!isNativeApp()) return;
  void import('@capacitor/haptics').then(({ Haptics, ImpactStyle, NotificationType }) => {
    if (kind === 'success') return Haptics.notification({ type: NotificationType.Success });
    return Haptics.impact({ style: kind === 'heavy' ? ImpactStyle.Heavy : ImpactStyle.Light });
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
