// Sent to Super Pools from another app (docs/DEVELOPMENT.md §9.96): a screenshot, a photo, a link or some words picked
// in any app's share sheet, with Super Pools chosen as where it goes. The phone holds it (the iPhone's share extension
// writes it to the group the app can read, ios/App/Share/ShareViewController.swift and ShareInPlugin.swift; Android
// hands the app the share itself, android/.../ShareInPlugin.java) and the site takes it once someone is signed in and
// in a pool: a sheet shows it with the chat it will go to (src/components/ShareInSheet.tsx). Nothing is sent until
// the member presses Send, and a share that's dismissed is gone.
import { useSyncExternalStore } from 'react';
import { isNativeApp } from './platform';
import { nativePlugin } from './nativePlugin';

export type SharedIn = { text: string; image: File | null };
// what the phone hands over: the words (a link included), and where the picture is kept on the phone
type Taken = { text?: string | null; path?: string | null; type?: string | null };
type Plugin = { take: () => Promise<Taken | null | undefined> };

// the end-to-end tests stand in for the phone here; on a phone nothing can set it
const standIn = () => (globalThis as { __spShareInTest?: Plugin }).__spShareInTest ?? null;
export const shareInHere = () => !!standIn() || isNativeApp();

let held: SharedIn | null = null;
const subs = new Set<() => void>();
const set = (next: SharedIn | null) => { held = next; subs.forEach((f) => f()); };
export const useSharedIn = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => held);
export const dropShared = () => set(null);

// the picture, read from where the phone kept it (the app's own files, served to the page by the shell)
async function picture(path: string, type?: string | null): Promise<File | null> {
  try {
    const src = /^(data|blob):/.test(path) ? path : (await import('@capacitor/core')).Capacitor.convertFileSrc(path);
    const blob = await (await fetch(src)).blob();
    if (!blob.size) return null;
    const mime = type || blob.type || 'image/jpeg';
    return new File([blob], `shared.${mime.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg'}`, { type: mime });
  } catch { return null; }
}

let plugin: Promise<Plugin | null> | null = null;
let asking = false;
// ask the phone whether something was shared to the app; taking it clears it there, so it is offered once
export async function checkShareIn() {
  if (!shareInHere() || asking) return;
  asking = true;
  try {
    const phone = standIn() ?? await (plugin ??= nativePlugin<Plugin>('ShareIn', ['take']));
    const got = await phone?.take();
    const text = (got?.text ?? '').trim().slice(0, 2000);
    const image = got?.path ? await picture(got.path, got.type) : null;
    if (text || image) set({ text, image });
  } catch { /* an older build of the app has no such piece: nothing was shared */ }
  finally { asking = false; }
}
