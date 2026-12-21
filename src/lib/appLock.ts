// Face ID to open the app (docs/DEVELOPMENT.md §9.88): a member's own choice, kept on that phone only. The phone does
// the asking (ios/App/App/AppLockPlugin.swift) and falls back to its passcode; the site draws a cover until it says
// yes. On Android the same switch asks for a fingerprint or face (android/.../AppLockPlugin.java), with the phone's
// screen lock behind it. Only inside the store apps is the switch shown.
import { isNativeApp, nativePlatform } from './platform';
import { nativePlugin } from './nativePlugin';

export type LockKind = 'face' | 'touch' | 'bio' | 'code';
type Plugin = { available: () => Promise<{ ok: boolean; kind: LockKind }>; verify: (o: { reason: string }) => Promise<{ ok: boolean }> };

const KEY = 'sp-app-lock';
// the end-to-end tests stand in for the phone here; on a phone nothing can set it
const standIn = () => (globalThis as { __spAppLockTest?: Plugin }).__spAppLockTest ?? null;
export const lockHere = () => !!standIn() || (isNativeApp() && (nativePlatform() === 'ios' || nativePlatform() === 'android'));

let plugin: Promise<Plugin | null> | null = null;
const phone = () => {
  const t = standIn();
  if (t) return Promise.resolve(t);
  if (!lockHere()) return Promise.resolve(null);
  plugin ??= nativePlugin<Plugin>('AppLock', ['available', 'verify']);
  return plugin;
};

export const lockOn = () => { try { return lockHere() && localStorage.getItem(KEY) === '1'; } catch { return false; } };
export const setLockOn = (on: boolean) => { try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* no storage: no lock */ } };

export async function lockAvailable(): Promise<{ ok: boolean; kind: LockKind }> {
  try { return (await (await phone())?.available()) ?? { ok: false, kind: 'code' }; } catch { return { ok: false, kind: 'code' }; }
}
// true once the phone has recognised its owner
export async function lockVerify(reason: string): Promise<boolean> {
  try { return !!(await (await phone())?.verify({ reason }))?.ok; } catch { return false; }
}
// Android doesn't say which it has enrolled, and calls its passcode a screen lock
export const lockWord = (k: LockKind) => (k === 'face' ? 'Face ID' : k === 'touch' ? 'Touch ID' : k === 'bio' ? 'your fingerprint or face' : nativePlatform() === 'android' ? 'your screen lock' : 'your passcode');
