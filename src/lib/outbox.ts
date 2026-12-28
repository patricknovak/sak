// The chat's outbox (28 December 2026, docs/DEVELOPMENT.md §9.162): what a member says is on the screen at once, kept on the
// phone until the server has it, and goes by itself when there is a way through. The rules are in src/lib/unsent.ts; here
// they get the phone's storage, the database, and the pages. Signing out clears it (src/lib/keep.ts).
import { useEffect, useRef, useState } from 'react';
import { useWhenBack } from './back';
import { BUSY, cutOff } from './line';
import { supabase } from './supabase';
import type { Message } from './types';
import { since, isIt, tooOld, unsentQueue, type News, type Unsent } from './unsent';

const UNSENT = 'sp-unsent:';
// storage switched off, or full: kept as long as the page is open
const held = new Map<number, Unsent>();
// what is half written in the chat, by the place it is going (ChatPanel, §9.112)
export const draftKey = (league: number, team: number, channel: string) => `sp-chat-draft:${league}:${team}:${channel}`;
export const under = (words: string, more: string | null | undefined) => (more?.trim() ? `${words}\n${more}` : words);
let toast: (words: string, kind: 'err') => void = () => {};

const queue = unsentQueue({
  all() {
    const had = new Map<number, Unsent>();
    try {
      for (const k of Object.keys(localStorage)) {
        if (!k.startsWith(UNSENT)) continue;
        try { const x = JSON.parse(localStorage.getItem(k) ?? '') as Unsent; if (x?.id < 0 && x.user && x.body) had.set(x.id, x); } catch { /* not one of ours */ }
      }
    } catch { /* storage switched off */ }
    return [...new Map([...had, ...held]).values()];
  },
  put(x) { try { localStorage.setItem(UNSENT + x.id, JSON.stringify(x)); held.delete(x.id); } catch { held.set(x.id, x); } },
  drop(id) { held.delete(id); try { localStorage.removeItem(UNSENT + id); } catch { /* as above */ } },
  // each goes to the league it was said in, whichever one is open by the time it can go
  send: async (x) => {
    const { data, error, status } = await supabase.from('messages').insert({ channel: x.channel, team_id: x.team, body: x.body, reply_to: x.reply_to }).select().single().setHeader('x-league', String(x.league));
    if (!error || cutOff(error)) return { row: data as Message | null, error };
    // a database out of breath will take it in a while; one that says no does it in terms of its own
    return { error: { message: status >= 500 || status === 429 ? BUSY : error.code === '42501' ? 'You can’t post there just now.' : error.code === '23514' ? 'That is too long to send. Cut it down a little.' : error.message } };
  },
  // looked for by where, who and when: what was said is never put in an address
  look: async (x) => {
    const { data, error } = await supabase.from('messages').select('*').eq('channel', x.channel).eq('team_id', x.team).gt('id', x.after).gte('created_at', new Date(since(x)).toISOString())
      .order('id').limit(100).setHeader('x-league', String(x.league));
    if (error) throw new Error(error.message);
    return ((data ?? []) as Message[]).find((r) => isIt(x, r)) ?? null;
  },
  cutOff,
  unplugged: () => navigator.onLine === false,
  // two tabs share what is kept here; where a browser has no locks to give (the app, which has no second tab) it just goes
  async alone(name, fn) {
    let mine = false;
    try { return await navigator.locks.request(UNSENT + name, { ifAvailable: true }, (lock) => { if (!lock) return undefined; mine = true; return fn(); }); }
    catch (e) { if (mine) throw e; return fn(); }
  },
  // turned down with the chat closed: its words are in the box the next time that place is written to
  nobody(x, why) {
    const k = draftKey(x.league, x.team, x.channel);
    try { sessionStorage.setItem(k, under(x.body, sessionStorage.getItem(k))); } catch { /* storage switched off */ }
    toast(why, 'err');
  },
});
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (!e.key || e.key.startsWith(UNSENT)) queue.changed(); });

export const { say, take, anyway, settle } = queue;
export { tooOld, inChat, type Unsent, type News } from './unsent';

// What is on its way, as it changes. `on` hears what became of each message, and answers true when it takes back one that
// was turned down
export function useUnsent(on?: (n: News) => unknown): Unsent[] {
  const [list, setList] = useState(queue.list);
  const how = useRef(on);
  how.current = on;
  useEffect(() => {
    setList(queue.list());
    return queue.on((n) => { setList(queue.list()); return n ? how.current?.(n) : false; });
  }, []);
  return list;
}

// Runs under every page (the layout): what an earlier visit left goes out as the app opens, and what waits goes as soon as
// there is a way through, whichever page is open by then
export function useOutbox(user: string | undefined, says: typeof toast) {
  useEffect(() => { toast = says; }, [says]);
  const waits = useUnsent().some((x) => x.user === user && !tooOld(x, Date.now()));
  useEffect(() => { if (user) void queue.run(user); }, [user]);
  useWhenBack(waits, () => { if (user) void queue.run(user); });
}
