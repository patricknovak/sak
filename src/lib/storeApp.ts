// The store app, once it is on the App Store (docs/DEVELOPMENT.md §9.118). `VITE_IOS_APP_ID` in `.env.production` is
// the switch: empty until the app is released (a link to an app that isn't on sale has nothing to open),
// then the app's Apple ID, a public number. Set, the built page carries Safari's own banner for the app (vite.config.ts)
// and the install prompt offers the App Store before the Home Screen steps.
const test = () => (typeof window !== 'undefined' ? (window as unknown as { __spIosAppIdTest?: string }).__spIosAppIdTest : undefined);
export const iosAppId = (): string => (test() ?? String(import.meta.env.VITE_IOS_APP_ID ?? '')).replace(/\D/g, '');
export const iosAppUrl = (): string | null => (iosAppId() ? `https://apps.apple.com/app/id${iosAppId()}` : null);
