// The widget's own address (migration 403, docs/DEVELOPMENT.md §9.99):
//   /api/glance/<token>   where a seat stands, the next thing with a time on it, and whether tonight needs the member,
//                         as the few words the Home Screen and Lock Screen widget draws and Siri says.
// A widget can't sign in, so the token in the address is the key: one per seat, made by the app (glance_link) and
// handed to the phone with the widget's numbers. glance_feed answers numbers about that seat alone, and the words are
// written here by the same rule the app uses (src/lib/glanceCalc.ts), so the widget never says something the app
// wouldn't.
import type { Env } from './index';
import { feedGlance, type GlanceFeed } from '../src/lib/glanceCalc';
import { lockPath } from '../src/lib/ics';

// the address is a key, so nothing between here and the phone keeps a copy
const HEAD = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' };
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: HEAD });

export async function glance(req: Request, path: string, env: Env): Promise<Response> {
  if (req.method !== 'GET') return answer({ error: 'Method not allowed' }, 405);
  const m = /^\/api\/glance\/([0-9a-f]{64})$/.exec(path);
  if (!m) return answer({ error: 'Nothing at this address' }, 404);
  // asked here rather than through preview.ts's rpc: the phone lets go of an address that answers 404, so a database
  // that can't be reached for a moment must not look like an address that no longer works
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/glance_feed`, {
    method: 'POST', headers: { apikey: env.SUPABASE_ANON, authorization: `Bearer ${env.SUPABASE_ANON}`, 'content-type': 'application/json' },
    body: JSON.stringify({ p_token: m[1] }),
  }).catch(() => null);
  if (!r || !r.ok) return answer({ error: 'Try again in a moment' }, 503);
  const feed = (await r.json().catch(() => null)) as GlanceFeed | null;
  // a seat that changed hands: the widget keeps what it last drew until the app hands it a new address
  if (!feed || !feed.league) return answer({ error: 'This address no longer works' }, 404);
  return answer(feedGlance(feed, lockPath));
}
