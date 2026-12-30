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
// whether it was the server's own trouble, with a way through to it: nothing for the reader to check on their side
export const busy = (e: unknown): boolean => String(((e ?? {}) as { message?: unknown }).message ?? e) === BUSY;
// Which of the two the last request that didn't get through met. A part of a page that couldn't be read says the one that
// is true (`LoadError`, the pull to update, an invite), through `useBusyLine` in back.ts: "check your connection" on a
// crowded night sends a member to look at a Wi-Fi that is fine.
let met: 'line' | 'busy' = 'line';
const hearing = new Set<() => void>();
export const lastMet = () => met;
export const hearMet = (fn: () => void) => { hearing.add(fn); return () => { hearing.delete(fn); }; };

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
// What the database says when the trouble is its own and will pass (docs/DEVELOPMENT.md §9.179): stopped for taking too
// long, or so the database could restart (class 57); no room or no connection to spare (53, 08); two requests in each
// other's way (40, 55P03); and the door in front of it with no way to the database (PGRST0..). Anything else it answers
// with 500 is a fault in what it was asked to do, which would fail the same way every time: that stays its own words.
const PASSING = /^(08|40|53|57)|^55P03$|^PGRST00/;
const codeOf = async (r: Response) => { try { return String(((await r.clone().json()) as { code?: unknown } | null)?.code ?? ''); } catch { return ''; } };
// What a gateway says when an answer was cut short or never came (Cloudflare's 520 and 524 beside the plain two): the
// request may have reached the database all the same
const MAYBE = [502, 504, 520, 524];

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
const says = (words: string, status = 504, now: typeof met = words === BUSY ? 'busy' : 'line') => {
  if (now !== met) { met = now; for (const fn of [...hearing]) fn(); }
  return written(status, { message: words, msg: words, error: words, code: UNSENT, details: '', hint: '' });
};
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
    // The database's own trouble is not its answer (30 December 2026, docs/DEVELOPMENT.md §9.179). It stops whatever it is
    // asked after eight seconds, turns a request away while it restarts or has no connection to spare, and the gateway in
    // front of it says the same in JSON. Handed on as it came, each was taken for the server saying no: someone opening the
    // app on a crowded night was told they were in no pool, a league that didn't load was drawn as the founding league, and
    // nothing asked again. Nothing was done with what the database stopped, so it is "busy": said in our words, and asked
    // for again like anything else that didn't get through.
    if (r.status >= 500) {
      const json = /json/i.test(r.headers.get('content-type') ?? ''), code = table && json ? await codeOf(r) : '';
      // a gateway's own page is not words for a member either
      if (!json || (table && (r.status > 500 || PASSING.test(code)))) {
        // Something sent, and only the gateway to say its answer was lost: it may have been done, so nobody is told to try
        // again before they have looked. With a code of its own the database is saying that it was not
        return says(table && !read && !code && MAYBE.includes(r.status) ? NO_ANSWER : BUSY, r.status, 'busy');
      }
    }
    return r;
  };
}
