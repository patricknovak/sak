import type { CapacitorConfig } from '@capacitor/cli';

// The Super Pools app for iPhone, iPad and Android (20 December 2026, docs/DEVELOPMENT.md §9.66): the same site, built
// by `npm run build` into dist/ and carried inside the app, so it opens with no signal and reads as an app to a store
// reviewer. Everything native is in ios/ and android/; src/lib/platform.ts tells the site it is inside the app.
const config: CapacitorConfig = {
  appId: 'com.superpoolsai.app',
  appName: 'Super Pools',
  webDir: 'dist-app',
  // the app's own address stays capacitor://localhost on iPhone and https://localhost on Android; the site acts as
  // app.superpoolsai.com wherever it builds a link or opens a live room (siteHostname, liveOrigin)
  // no link previews: a long press on a link inside the app would float a small copy of the page, which no app does
  ios: { contentInset: 'never', backgroundColor: '#05080f', limitsNavigationsToAppBoundDomains: false, allowsLinkPreview: false },
  android: { backgroundColor: '#05080f' },
  plugins: {
    // up until the first page is drawn (firstPage in src/lib/native.ts), not for a set time
    SplashScreen: { launchAutoHide: false, backgroundColor: '#05080f', showSpinner: false },
    // the keyboard slides over the page and the page makes room itself, at the same speed (src/lib/keyboard.ts)
    Keyboard: { resize: 'none', style: 'DARK' },
    StatusBar: { style: 'DARK', overlaysWebView: true },
    // an alert that lands while the app is open still shows, rings and badges
    PushNotifications: { presentationOptions: ['badge', 'sound', 'banner', 'list'] },
  },
};

export default config;
