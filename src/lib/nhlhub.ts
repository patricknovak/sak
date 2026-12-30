// Client for the nhl-hub edge function (a caching proxy in front of the NHL's public API).
import { supabase } from './supabase';
import { APP_URL, isNativeApp, siteHostname } from './platform';
import { NO_LINE } from './line';
import { withoutPhotos } from './features';
import { NOT_WHOLE, whole } from './hubWhole';

// On the product's addresses the app's own Worker answers /api/hub from Cloudflare's edge cache (worker/hub.ts): one
// call to the function per refresh window per location instead of one per person. Anywhere else (the GitHub Pages copy,
// a dev server) it calls the function directly.
// The store app has no Worker of its own: it asks the one app's (platform.ts), which answers any origin.
const EDGE = /(^|\.)superpools?ai\.com$/.test(siteHostname());
const HUB = isNativeApp() ? `${APP_URL}api/hub` : '/api/hub';

// How long an answer is waited for. A dead Wi-Fi says nothing at all, and a page would stand there for as long as the browser
// cared to wait; one that is being made from scratch goes on being made, and is there when it is asked for again.
const PATIENCE = 45_000;

// `direct` skips the edge: a page asking again for the copy the function was rebuilding while it answered (src/lib/hubKeep.ts)
export async function hub<T>(task: string, q: Record<string, string> = {}, o: { direct?: boolean } = {}): Promise<T> {
  const qs = new URLSearchParams({ task, ...q }).toString();
  if (EDGE && !o.direct) {
    const late = AbortSignal.timeout(PATIENCE);
    const r = await fetch(`${HUB}?${qs}`, { signal: late }).catch(() => null);
    const body = r ? await r.json().catch(() => null) : null;
    if (r?.ok && body && !body.error && whole(task, body)) return withoutPhotos(body as T);
    if (late.aborted) throw new Error(NO_LINE);
    // the edge had nothing to give, or a copy without its numbers: ask the function itself
  }
  const { data, error } = await supabase.functions.invoke(`nhl-hub?${qs}`, { method: 'GET', timeout: PATIENCE });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  // an answer without what its page reads is a read that failed, not something to draw (hubWhole.ts)
  if (!whole(task, data)) throw new Error(NOT_WHOLE);
  return withoutPhotos(data as T);
}

export interface NewsStory { id: string; source: string; headline: string; summary: string; date: string; url: string; image: string | null; tags: string[] }
export interface Leader { id: number; name: string; num: number; pos: string; team: string; logo: string | null; headshot: string | null; value: number }
export interface Leaders { skaters: Record<string, Leader[]>; goalies: Record<string, Leader[]> }
export interface ClubPerson { id: number; name: string; num: number; pos: string; shoots: string; ht: number; wt: number; born: string; country: string; headshot: string | null }
export interface ClubSkater { id: number; name: string; pos: string; gp: number; g: number; a: number; pts: number; pm: number; pim: number; ppg: number; sog: number; pct: number; toi: string }
export interface ClubGoalie { id: number; name: string; gp: number; gs: number; w: number; l: number; otl: number; gaa: number; svp: number; so: number }
export interface XPost { id: string; text: string; at: string; url: string; author: { name: string; handle: string; avatar: string | null }; likes: number; reposts: number; link: { url: string; title: string | null } | null; image: string | null }
export interface XFeed { configured: boolean; source: 'x' | 'grok' | null; accounts: { handle: string; name: string; url: string }[]; topics?: string[]; posts: XPost[]; fetched_at?: string; stale?: boolean; refreshing?: boolean }
