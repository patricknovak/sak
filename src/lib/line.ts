// The line to the server (28 December 2026, docs/DEVELOPMENT.md §9.156). Every request the database client makes goes out
// through here, so the app opened with no way through opens on what it last had, says so in plain words in a moment, and
// carries on by itself when the signal is back.
//
// Left to itself the client does three things nobody would want on a train. A sign-in is good for an hour; one that has
// run out is renewed first, and with no signal the client tries that for half a minute, every read waiting behind it, and
// then says nobody is signed in: the app stood on its opening picture and asked a member to sign in. For a minute after
// that it sends every read as a stranger's, which the database answers with nothing at all, so a member coming out of a
// tunnel was told they were in no pool. And what it hands a page is the browser's own words ("Load failed").

export const NO_LINE = 'Can’t reach Super Pools. Check your connection and try again.';
export const BUSY = 'Super Pools is busy just now. Try again in a minute.';
// sent, and nothing came back: it may have been done all the same
export const NO_ANSWER = 'No answer from Super Pools. Check your connection, and whether it went through, before you try again.';
const UNSENT = 'unsent'; // the `code` on an answer written here
const BROWSERS = /failed to fetch|load failed|networkerror|network request failed|fetch failed/i;

// whether something failed because it never got through, as against the server saying no (`rpc` hands on the words alone)
export const cutOff = (e: unknown): boolean => {
  const { code, message } = (e ?? {}) as { code?: unknown; message?: unknown }, words = String(message ?? e);
  return code === UNSENT || [NO_LINE, BUSY, NO_ANSWER].includes(words) || BROWSERS.test(words);
};

// What has had no answer in this long is given up on: a dead Wi-Fi says nothing at all, and a browser waits a minute and
// more. (The database itself stops whatever it is asked after eight seconds. The functions are left alone: Garry thinks.)
const PATIENCE = 20_000;
// A photo on its way up takes the time it takes: this long, and longer the heavier it is (a second for every 20 KB)
const PHOTO = 60_000;
const weight = (body: unknown) => (body instanceof FormData ? [...body.values()] : []).reduce((n, v) => n + (v instanceof Blob ? v.size : 0), 0);
// A sign-in that couldn't be renewed is lent this many seconds more, so reads go out at once and say for themselves that
// there is no way through. The client renews what has under ninety left, so it asks again half a minute later.
const LENT = 120;
// how many times the client asks again for a read that didn't get through (postgrest-js; `line.test.mjs` holds it equal)
const LAST_TRY = '3';

export interface Held { access_token: string; refresh_token: string; expires_at?: number }
export interface Line {
  key: string; // the public key: what a request goes out on when nobody is signed in
  league: () => string | null; // the league this tab shows
  held: () => Held | null; // the sign-in this browser holds, run out or not
  runOut: () => void; // write on it that it has run out
  token: () => Promise<string | null>; // the one to go out on, renewed first when it has
  lent?: () => void; // told when a sign-in is lent time
  send?: typeof fetch;
}

const written = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
// an answer in the shape each part of the client looks for its words in
const says = (words: string, status = 504) => written(status, { message: words, msg: words, error: words, code: UNSENT, details: '', hint: '' });
const unplugged = () => typeof navigator !== 'undefined' && navigator.onLine === false;

export function line({ key, league, held, runOut, token, lent, send = (i, n) => fetch(i, n) }: Line): typeof fetch {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const renewing = url.includes('/auth/v1/token?grant_type=refresh_token');
    const table = url.includes('/rest/v1/');
    const read = table && /^(GET|HEAD)$/i.test(init?.method ?? 'GET');
    const photo = url.includes('/storage/v1/');
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    // what names a league of its own keeps it: a message said in one and sent from another (outbox.ts)
    const tab = table ? league() : null;
    if (tab && !headers.has('x-league')) headers.set('x-league', tab);

    const used = headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
    // This browser holds a sign-in and the read is a stranger's: the sign-in couldn't be renewed. The database would
    // answer with no teams and no pools, and a page would believe it; the photos' door would turn a member's away
    if ((table || photo) && used === key && held()) return says(BUSY, 503);

    let late = false;
    const ask = async (): Promise<Response> => {
      if (init?.signal || !(table || renewing || photo)) return send(input, { ...init, headers });
      const stop = new AbortController();
      const t = setTimeout(() => { late = true; stop.abort(); }, photo ? PHOTO + weight(init?.body) / 20 : PATIENCE);
      // the wait is for an answer to begin; a long one takes the time it takes
      try { return await send(input, { ...init, headers, signal: stop.signal }); } finally { clearTimeout(t); }
    };

    let r: Response;
    try { r = await ask(); } catch (e) {
      if (init?.signal?.aborted) throw e;
      if (renewing) {
        const s = held();
        // only the sign-in this browser holds: one on its way in from somewhere else has to be real
        if (!s || !String(init?.body ?? '').includes(JSON.stringify(s.refresh_token))) throw e;
        lent?.();
        return written(200, { ...s, expires_in: LENT, expires_at: Math.floor(Date.now() / 1000) + LENT });
      }
      // The client asks again by itself (a second later, then two, then four), which carries a phone from the Wi-Fi to the
      // street. Not when the phone says it has no connection, nor after waiting this long already
      if (read && !late && !unplugged() && headers.get('x-retry-count') !== LAST_TRY) throw e;
      return says(late && !read ? NO_ANSWER : NO_LINE);
    }
    // Auth renews so many sign-ins a minute from one connection and tells the rest to slow down (429). Its client takes that
    // for a sign-in that is over and throws it away, and a name-only seat has no other way back in: a bar full of phones
    // opening the pool at kick-off lost seats for good. Handed on as "busy" (503) the sign-in is kept and asked for again
    // (docs/DEVELOPMENT.md §9.133).
    if (renewing) return r.status === 429 ? written(503, { code: 503, error_code: 'over_request_rate_limit', msg: 'Sign-ins are busy' }) : r;

    // Turned down at the door because the sign-in has run out: one lent time above, or a phone whose clock is slow. Nothing
    // was done with the request, so it goes again on a new one, unless another read has had it renewed already
    if (r.status === 401 && used && used !== key && (table || url.includes('/functions/v1/')) && held()) {
      if (held()?.access_token === used) runOut();
      const now = await token().catch(() => null);
      if (now && now !== used) {
        headers.set('authorization', `Bearer ${now}`);
        try { return await ask(); } catch (e) { if (init?.signal?.aborted) throw e; return says(NO_LINE); }
      }
      // it couldn't be renewed just now, and is still ours
      if (table && held()) return says(BUSY);
    }
    // a gateway's own page is not words for a member
    if (r.status >= 500 && !/json/i.test(r.headers.get('content-type') ?? '')) return says(BUSY, r.status);
    return r;
  };
}
