// Photos and sharing in the chat (16 October 2026). A photo is shrunk on the phone before it goes up (a 12-megapixel
// shot becomes a few hundred KB), stored in the league's own folder of the private 'chat' bucket (migration 310), and
// shown through short-lived signed links asked for in batches. A message carries it as meta.image = {path, w, h}.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useWhenBack } from './back';
import { supabase } from './supabase';
import { canShare, shareOrCopy } from './share';

export const IMAGE_BODY = '📷 Photo';
export type ChatImage = { path: string; w: number; h: number };

// only a photo in this league's folder is drawn, whatever a message's meta says
export function imageOf(meta: Record<string, unknown> | null | undefined, league: number | null): ChatImage | null {
  const i = meta?.image as Partial<ChatImage> | undefined;
  if (!i || typeof i.path !== 'string' || league == null) return null;
  if (!new RegExp(`^${league}/\\d+/[\\w-]+\\.(webp|jpg|jpeg|png|gif)$`).test(i.path)) return null;
  return { path: i.path, w: Number(i.w) || 4, h: Number(i.h) || 3 };
}

// longest side 1600 px, WebP where the browser makes it (JPEG otherwise); a GIF goes up as it is so it still moves
async function shrink(file: Blob): Promise<{ blob: Blob; w: number; h: number; ext: string }> {
  const bmp = await createImageBitmap(file).catch(() => null);
  // a picture this browser can't draw (an iPhone's HEIC, mostly) goes up only if every phone can show it
  const raw: Record<string, string> = { 'image/gif': 'gif', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
  if (file.type === 'image/gif' || !bmp) {
    if (!raw[file.type]) throw new Error('That photo’s format won’t show on every phone. Send a screenshot of it instead.');
    if (file.size > 8 * 1024 * 1024) throw new Error('That picture is too big (8 MB at most)');
    return { blob: file, w: bmp?.width ?? 4, h: bmp?.height ?? 3, ext: raw[file.type] };
  }
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
  const out = (type: string) => new Promise<Blob | null>((ok) => c.toBlob(ok, type, 0.82));
  const webp = await out('image/webp');
  if (webp && webp.type === 'image/webp') return { blob: webp, w, h, ext: 'webp' };
  const jpg = await out('image/jpeg');
  if (!jpg) throw new Error('Couldn’t read that picture');
  return { blob: jpg, w, h, ext: 'jpg' };
}

// a picture made ready to go: shrunk, and named for the folder it goes to. The name is its own, so it can't go up twice
export async function readyPhoto(league: number, team: number, file: Blob): Promise<{ photo: ChatImage; blob: Blob }> {
  if (!file.type.startsWith('image/')) throw new Error('Only pictures can go in the chat');
  const { blob, w, h, ext } = await shrink(file);
  return { photo: { path: `${league}/${team}/${crypto.randomUUID()}.${ext}`, w, h }, blob };
}
// null once it is up, one that was there already with it
export async function uploadPhoto(path: string, blob: Blob): Promise<{ message: string; status?: number } | null> {
  const { error } = await supabase.storage.from('chat').upload(path, blob, { contentType: blob.type || `image/${path.split('.').pop()}`, cacheControl: '31536000' });
  return error && !/already exists|duplicate/i.test(error.message) ? error : null;
}

// Signed links, asked for together: every photo on screen in one call, each good for six hours and kept for five. Null is
// "couldn't be asked", and it is asked for again when there is a way through; '' is one that is gone, or isn't ours to see
const cache = new Map<string, { url: string; until: number }>();
const waiting = new Map<string, ((u: string | null) => void)[]>();
let timer: ReturnType<typeof setTimeout> | null = null;
function flush() {
  timer = null;
  const paths = [...waiting.keys()];
  const cbs = new Map(waiting);
  waiting.clear();
  const tell = (p: string, u: string | null) => cbs.get(p)?.forEach((cb) => cb(u));
  supabase.storage.from('chat').createSignedUrls(paths, 6 * 3600).then(({ data, error }) => {
    const got = new Map((data ?? []).map((d) => [d.path ?? '', d.signedUrl ?? '']));
    for (const p of paths) {
      const u = got.get(p) ?? '';
      if (u) cache.set(p, { url: u, until: Date.now() + 5 * 3600_000 });
      tell(p, error ? null : u);
    }
  }, () => paths.forEach((p) => tell(p, null)));
}
// a photo said from here is drawn from here, while it is on its way and once it is there (outbox.ts)
const ours = new Map<string, Promise<string | null>>();
export const isOurs = (path: string) => ours.has(path);
export function drawnFrom(path: string, blob: Blob | Promise<Blob | null>) {
  const keep = (b: Blob | null) => { const url = b && URL.createObjectURL(b); if (url) cache.set(path, { url, until: Infinity }); return url; };
  ours.set(path, blob instanceof Blob ? Promise.resolve(keep(blob)) : blob.then(keep, () => null));
}
export async function signedUrl(path: string): Promise<string | null> {
  const hit = cache.get(path);
  if (hit && hit.until > Date.now()) return hit.url;
  const own = await ours.get(path);
  if (own) return own;
  return new Promise((ok) => {
    waiting.set(path, [...(waiting.get(path) ?? []), ok]);
    if (!timer) timer = setTimeout(flush, 30);
  });
}
// [the link, what to do when the picture behind it didn't come]
export function useSignedUrl(path: string): [string | null | undefined, () => void] {
  const [url, setUrl] = useState<string | null | undefined>(() => cache.get(path)?.url);
  const at = useRef(path);
  at.current = path;
  const ask = useCallback(() => { void signedUrl(path).then((u) => { if (at.current === path) setUrl(u); }); }, [path]);
  useEffect(ask, [ask]);
  useWhenBack(url === null, ask);
  // no signal, or a link that ran out while the chat stood open: a fresh one, and a picture that comes to nothing each time is
  // no picture
  const times = useRef(0);
  const lost = useCallback(() => { if (!ours.has(path)) cache.delete(path); setUrl(++times.current > 3 ? '' : null); }, [path]);
  return [url, lost];
}

// send something out to the phone's share sheet (Messages, WhatsApp, Signal...), the picture itself where the phone
// takes files; without a share sheet (a desktop browser) the words and the link go to the clipboard
export async function shareOut(o: { title?: string; text: string; url?: string; image?: string | null }): Promise<'shared' | 'copied' | 'cancelled'> {
  const blob = o.image && canShare() ? await fetch(o.image).then((r) => r.blob()).catch(() => null) : null;
  const file = blob ? `photo.${(blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg')}` : undefined;
  const r = await shareOrCopy({ title: o.title ?? '', text: o.text, url: o.url, blob, file }, [o.text, o.url].filter(Boolean).join('\n'));
  return r === 'none' ? 'cancelled' : r;
}
