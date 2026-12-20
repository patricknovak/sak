// A pool's deadlines as a calendar a phone subscribes to (migration 401, docs/DEVELOPMENT.md §9.89):
//   /cal/<token>.ics   every pick that locks and every question that closes, read again by the calendar app every few
//                      hours, so next week's lock is there without the member adding it.
// A calendar app can't sign in, so the token in the address is the key: one per seat, made when the member asks for it
// (calendar_link) and changed if they ask for a new one. calendar_feed answers only what the calendar shows: the pool's
// name, the locks and the questions' titles and times. The file itself is written by the same code as the app's
// "Add to calendar" (src/lib/ics.ts), so the two never disagree about a deadline.
import type { Env } from './index';
import { rpc } from './preview';
import { ics, lockPath, poolDeadlines } from '../src/lib/ics';

interface Feed {
  id: number; name: string; slug: string;
  locks: { game: number; kind: string; title: string; round: string; at: string; matches?: number }[];
  questions: { id: number; title: string; closes_at: string }[];
}

const APP = 'https://app.superpoolsai.com/';
const plain = (text: string, status: number) => new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });

export async function calendar(req: Request, path: string, env: Env): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') return plain('Method not allowed', 405);
  const m = /^\/cal\/([0-9a-f]{64})\.ics$/.exec(path);
  if (!m) return plain('No calendar at this address', 404);
  const feed = await rpc<Feed>(env, 'calendar_feed', { p_token: m[1] });
  // a token that was changed, a seat that was given up: the calendar app shows its own "can't refresh"
  if (!feed || !feed.id) return plain('This calendar address no longer works. Open the pool in Super Pools for a new one.', 404);
  const link = (p: string) => `${APP}#/p/${feed.slug}${p.startsWith('/') ? p : `/${p}`}`;
  const events = poolDeadlines({ id: feed.id, name: feed.name }, feed.locks ?? [], feed.questions ?? [], link, lockPath);
  const body = ics(`${feed.name} on Super Pools`, events, new Date(), { refreshHours: 4 });
  return new Response(req.method === 'HEAD' ? null : body, {
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': 'inline; filename="super-pools.ics"',
      // the address is a key, so nothing between here and the calendar app keeps a copy
      'cache-control': 'private, no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer',
    },
  });
}
