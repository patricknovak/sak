import { createClient, type Session } from '@supabase/supabase-js';
import { line } from './line';
import { OAUTH_FAILED, OAUTH_SAYS, takeOAuthFragment } from './oauthReturn';
import { mayCall, POST_REFUSED } from './postGuard';

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
export const configured = !!SUPABASE_URL && !SUPABASE_URL.includes('YOUR-PROJECT');

// "Remember me" on the sign-in page: a remembered sign-in is kept in localStorage (it survives closing the browser, as
// every sign-in did before), a one-off one in sessionStorage (gone when the browser closes, for a borrowed phone)
const REMEMBER = 'sak-remember';
export const setRemember = (on: boolean) => { try { localStorage.setItem(REMEMBER, on ? '1' : '0'); } catch { /* private window */ } };
export const remembered = () => { try { return localStorage.getItem(REMEMBER) !== '0'; } catch { return true; } };
const authStorage = {
  getItem: (k: string) => { try { return localStorage.getItem(k) ?? sessionStorage.getItem(k); } catch { return null; } },
  setItem: (k: string, v: string) => {
    try {
      if (remembered()) { localStorage.setItem(k, v); sessionStorage.removeItem(k); }
      else { sessionStorage.setItem(k, v); localStorage.removeItem(k); }
    } catch { /* storage blocked: the sign-in lasts as long as the page */ }
  },
  removeItem: (k: string) => { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch { /* nothing kept */ } },
};
const AUTH_KEY = 'sak-auth';
// whether this browser holds a sign-in of its own, even one that can't be renewed this minute (seatKeep.ts)
export const signInStored = () => authStorage.getItem(AUTH_KEY) !== null;
// and the sign-in itself, as it was last written: whose it is, before anyone has been asked to renew it
export function signInHeld(): Session | null {
  try {
    const s = JSON.parse(authStorage.getItem(AUTH_KEY) ?? 'null') as Session | null;
    return s?.access_token && s.refresh_token && s.user?.id ? s : null;
  } catch { return null; }
}

// The league this tab shows, when the address names one (sak.superpoolsai.com, a league's own domain) or the GM switched
// leagues in this tab. Every database request carries it as x-league; the database honours it only for a member of that
// league (current_league_id), so a stranger's tab simply shows their own league. Only the REST API gets it: the edge
// functions don't list the header for their browsers, and work out the league themselves.
let leagueHeader: string | null = null;
export const setLeagueHeader = (id: number | null) => { leagueHeader = id ? String(id) : null; };

// written on the sign-in this browser holds when it has run out, whatever its date says: whoever asks for it next has it
// renewed first
const runOut = () => { const s = signInHeld(); if (s) authStorage.setItem(AUTH_KEY, JSON.stringify({ ...s, expires_at: 1 })); };
// one lent time while nothing got through (line.ts) is called in as soon as there is a way through again (back.ts), before a
// read or the live line goes out on it
let lent = false;
export const callInLent = () => { if (lent) { lent = false; runOut(); } };

// a return from Google or Apple, taken out of the address before the client below can read it (oauthReturn.ts)
const oauthBack = typeof window === 'undefined' ? null : takeOAuthFragment();

const KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || 'x';
export const supabase = createClient(SUPABASE_URL || 'http://localhost', KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: AUTH_KEY, storage: authStorage },
  realtime: { params: { eventsPerSecond: 20 } },
  global: { fetch: line({ key: KEY, league: () => leagueHeader, held: signInHeld, runOut, token, lent: () => { lent = true; } }) },
});
async function token(): Promise<string | null> { return (await supabase.auth.getSession()).data.session?.access_token ?? null; }

// whether anything gets through to the database at all, asked with the smallest question there is (back.ts)
export const getsThrough = () => fetch(`${SUPABASE_URL}/rest/v1/team_directory?select=id&limit=1`, { headers: { apikey: KEY }, signal: AbortSignal.timeout(8000) }).then(() => true, () => false);

if (oauthBack) {
  void supabase.auth.setSession(oauthBack).then(({ error }) => {
    if (error) { try { sessionStorage.setItem(OAUTH_FAILED, OAUTH_SAYS); } catch { /* nothing shown */ } }
  });
}

// RPC helper that throws a readable message
export async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  if (!mayCall(fn, args)) throw new Error(POST_REFUSED);
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message.replace(/^.*?ERROR:\s*/, ''));
  for (const f of afterRpc) f(fn);
  return data as T;
}
// told the name of every call that went through, once it has: the draft room (lib/draftRoom) hears a pick this way and
// passes it to every phone at once
const afterRpc = new Set<(fn: string) => void>();
export const onRpc = (f: (fn: string) => void) => { afterRpc.add(f); return () => { afterRpc.delete(f); }; };

// What an edge function said when it turned a call down: its own words (`error`) and whatever it sent beside them ride in the
// answer's body. With no way through to it at all they are ours (line.ts). Null when it said nothing we can read.
export interface Refusal { error?: string; code?: string; signIn?: boolean; needEmail?: boolean; notYet?: boolean }
export async function refusal(error: unknown): Promise<Refusal | null> {
  const answer = (error as { context?: unknown } | null)?.context;
  return answer instanceof Response ? answer.json().then((b) => (b && typeof b === 'object' ? b as Refusal : null), () => null) : null;
}

// a read's rows; one that didn't come back throws, so whoever asked says so rather than take it for an empty list
export function got<T>(r: { data: T | null; error: unknown } | null): T | null {
  if (r?.error) throw r.error;
  return r?.data ?? null;
}

// fetch every row of a table/view (PostgREST caps responses at 1000 rows). The first page also asks how many rows there
// are; the rest are then read a few at a time side by side instead of one after another, and put back in order. The
// result is what reading them one by one gave: every page in turn up to the first short one, and if the count came up
// short (rows added while reading), on a page at a time until one is.
export type Select = ReturnType<ReturnType<typeof supabase.from>['select']>;
const PAGES_AT_ONCE = 4;
export async function selectAll<T>(table: string, columns = '*', page = 1000, order: string[] = [], where?: (q: Select) => Select): Promise<T[]> {
  const read = async (from: number, count = false) => {
    let q = supabase.from(table).select(columns, count ? { count: 'exact' } : undefined);
    if (where) q = where(q as unknown as Select) as unknown as typeof q;
    for (const c of order) q = q.order(c); // a stable order keeps pages from overlapping
    const { data, error, count: total } = await q.range(from, from + page - 1);
    if (error) throw error;
    return { rows: (data ?? []) as T[], total };
  };
  const first = await read(0, true);
  const out: T[] = [...first.rows];
  if (first.rows.length < page) return out;
  // the pages the count says are left, PAGES_AT_ONCE requests in flight at a time
  const starts: number[] = [];
  for (let from = page; from < (first.total ?? 0); from += page) starts.push(from);
  const pages: T[][] = new Array(starts.length);
  let next = 0;
  const worker = async () => {
    while (next < starts.length) { const i = next++; pages[i] = (await read(starts[i])).rows; }
  };
  await Promise.all(Array.from({ length: Math.min(PAGES_AT_ONCE, starts.length) }, worker));
  for (const rows of pages) {
    out.push(...rows);
    if (rows.length < page) return out;
  }
  // every page was full: there may be more than the count said
  for (let from = page * (starts.length + 1); ; from += page) {
    const { rows } = await read(from);
    out.push(...rows);
    if (rows.length < page) return out;
  }
}

// Private channels (migration 368, docs/DEVELOPMENT.md 9.48): the database says who may join a topic (_rt_topic_ok),
// a league's own to its members. Step two is tried per phone before it is everyone's: open the site once at
// /?rt=private and this phone opens every channel as private from then on (/?rt=public puts it back). Once two
// phones have proved typing, who's online, the games and the live scores that way, private becomes the default.
export const RT_PRIVATE = (() => {
  try {
    const q = new URLSearchParams(location.search).get('rt');
    if (q === 'private') localStorage.setItem('rt-private', '1');
    if (q === 'public') localStorage.removeItem('rt-private');
    return localStorage.getItem('rt-private') === '1';
  } catch { return false; }
})();
// A line that hears a table move. Realtime hands back an existing channel when the topic matches, and adding listeners to an
// already-subscribed channel throws. Give every mount its own topic so two components (or a
// remount racing the old unsubscribe) never share one.
//
// Two things it does that a bare channel doesn't (30 December 2026, docs/DEVELOPMENT.md §9.168):
// - It is open once the database is listening, and not before (`wait`). Left to itself the server says yes at once and asks
//   the database after. Turned down there, it says so once, in a message nobody heard, and never asks again: for months the
//   store's line asked for one table that can't be listened to, all of it was turned down for that, and the chip said Live.
//   Every table asked for has to be on the live line (the publication `supabase_realtime`); `live-line.test.mjs` holds it.
// - It goes out as the member. A visit most often begins on a sign-in that has run out, and a line opened while that was
//   being renewed went out as a stranger's and stayed one for as long as it lasted: open, and told nothing.
export const realtimeChannel = (name: string) => {
  const ch = supabase.channel(`${name}:${Math.random().toString(36).slice(2, 10)}`, { config: { private: RT_PRIVATE, postgres_changes_options: { wait: true } } });
  const join = ch.subscribe.bind(ch);
  ch.subscribe = (told, timeout) => {
    void token().catch(() => null).then((mine) => {
      if (!supabase.getChannels().includes(ch)) return; // whoever wanted it has gone
      if (mine) void supabase.realtime.setAuth(mine);
      join(told, timeout);
    });
    return ch;
  };
  return ch;
};
// Handed to `subscribe`: what moved while the line was shut (the phone asleep, a tunnel, another network) never comes down it,
// so `again` reads it each time it opens again, and the first time too when it was slow to open (28 December 2026,
// docs/DEVELOPMENT.md §9.156).
export const reopened = (again: () => unknown) => {
  const from = Date.now();
  let open = false;
  return (status: string) => {
    if (status !== 'SUBSCRIBED') return;
    if (open || Date.now() - from > 3000) void again();
    open = true;
  };
};
