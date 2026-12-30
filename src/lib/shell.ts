// Whether this page stands inside the store app. Alone in its file so that the Worker, which has no page and no address
// of its own, can load what asks (src/lib/plainWords.ts); everything else about the app is in src/lib/platform.ts.
interface CapGlobal { isNativePlatform?: () => boolean; getPlatform?: () => string }
export const cap = () => (globalThis as { Capacitor?: CapGlobal }).Capacitor;

// true only inside the store app (the native shell puts window.Capacitor in place before the page runs)
export const isNativeApp = () => { try { return !!cap()?.isNativePlatform?.(); } catch { return false; } };
