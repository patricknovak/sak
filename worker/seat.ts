// A name-only seat's way back in (22 December 2026, docs/DEVELOPMENT.md §9.131): /api/seat
//   PUT {t}   keep this sign-in's refresh token in a cookie the page can't read
//   POST      hand it back, to a page that has lost its own copy
//   DELETE    forget it (signed out, or an email was added)
// Someone who joins with just a name has nothing but this browser's storage to come back with, and Safari on an iPhone
// throws a site's storage away after seven days without a visit. A cookie set by the server, not by a script, is kept
// for as long as it says. Nothing is stored here: the cookie is on the member's own phone, HttpOnly, sent only to this
// address and only from its own pages (SameSite=Strict), and the token in it is the one the page kept beside it.
const NAME = '__Host-sp_seat';
const YEAR = 365 * 24 * 3600;
const TOKEN = /^[\w.-]{8,1024}$/;
const HEAD = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' };
const answer = (body: unknown, status = 200, cookie?: string) => new Response(JSON.stringify(body), { status, headers: cookie ? { ...HEAD, 'set-cookie': cookie } : HEAD });
const cookie = (value: string, age: number) => `${NAME}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;

export async function seat(req: Request): Promise<Response> {
  if (!['PUT', 'POST', 'DELETE'].includes(req.method)) return answer({ error: 'Method not allowed' }, 405);
  // a browser names the page a write comes from; only this address's own pages are answered
  if (req.headers.get('origin') !== new URL(req.url).origin) return answer({ error: 'Not from here' }, 403);
  if (req.method === 'DELETE') return answer({ ok: true }, 200, cookie('', 0));
  if (req.method === 'PUT') {
    const b = (await req.json().catch(() => null)) as { t?: unknown } | null;
    if (typeof b?.t !== 'string' || !TOKEN.test(b.t)) return answer({ error: 'Nothing to keep' }, 400);
    return answer({ ok: true }, 200, cookie(b.t, YEAR));
  }
  const kept = (req.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${NAME}=`))?.slice(NAME.length + 1) ?? '';
  return answer({ t: TOKEN.test(kept) ? kept : null });
}
