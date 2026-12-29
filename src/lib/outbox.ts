// The chat's outbox (28 December 2026, docs/DEVELOPMENT.md §9.162): what a member says is on the screen at once, kept on the
// phone until the server has it, and goes by itself when there is a way through. A photo goes with it, kept beside it. The
// rules are in src/lib/unsent.ts; here they get the phone's storage, the database, and the pages. Signing out clears it
// (src/lib/keep.ts).
import { useEffect, useRef, useState } from 'react';
import { useWhenBack } from './back';
import { aiMayRead } from './aiAllowed';
import { drawnFrom, IMAGE_BODY, isOurs, uploadPhoto } from './chatMedia';
import { keepDrop, keepRead, keepWrite } from './keep';
import { BUSY, cutOff } from './line';
import { isNativeApp, thisDevice } from './platform';
import { supabase } from './supabase';
import type { Message } from './types';
import { since, isIt, metaOf, oneTab, tooOld, unsentQueue, type News, type Said, type Unsent } from './unsent';

const UNSENT = 'sp-unsent:';
// storage switched off, or full: kept as long as the page is open
const held = new Map<number, Unsent>();
// what is half written in the chat, by the place it is going (ChatPanel, §9.112)
export const draftKey = (league: number, team: number, channel: string) => `sp-chat-draft:${league}:${team}:${channel}`;
export const under = (words: string, more: string | null | undefined) => (more?.trim() ? `${words}\n${more}` : words);
// two tabs of a browser share what is kept here; the app has only the one page
const alone = oneTab(isNativeApp() ? undefined : navigator.locks);
let toast: (words: string, kind: 'err') => void = () => {};

// the pictures, by their names: in hand for the visit, and on the phone for as long as they may have to wait
const PHOTO = 'photo:';
const pictures = new Map<string, Blob>(), isUp = new Set<string>();
async function pictureOf(path: string): Promise<Blob | null> {
  const here = pictures.get(path) ?? (await keepRead<Blob>(PHOTO + path))?.data ?? null;
  if (here) pictures.set(path, here);
  return here;
}
export const pictureNow = (path: string) => pictures.get(path) ?? null;

// Why it was turned down, in words of ours. A database out of breath will take it in a while, and so will a door that only
// wants the sign-in renewed
const turnedDown = (status: number | undefined, words: string, code?: string) => ({ message: (status ?? 0) >= 500 || status === 429 || /\bjwt\b|"exp" claim/i.test(words) ? BUSY
  : code === '42501' || /row-level security/i.test(words) ? 'You can’t post there just now.' : code === '23514' ? 'That is too long to send. Cut it down a little.' : words });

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
  drop({ id, photo }) { held.delete(id); if (photo) void keepDrop(PHOTO + photo.path); try { localStorage.removeItem(UNSENT + id); } catch { /* as above */ } },
  // each goes to the league it was said in, whichever one is open by the time it can go
  send: async (x) => {
    // the picture first, and only once: it may be up already when its message didn't get through
    if (x.photo && !isUp.has(x.photo.path)) {
      const blob = await pictureOf(x.photo.path);
      if (!blob) return { error: { message: `That photo isn’t on this ${thisDevice()} any more. Pick it again.` } };
      const no = await uploadPhoto(x.photo.path, blob);
      if (no) return { error: cutOff(no) ? no : turnedDown(no.status, no.message) };
      isUp.add(x.photo.path);
    }
    const { data, error, status } = await supabase.from('messages').insert({ channel: x.channel, team_id: x.team, body: x.body, reply_to: x.reply_to, meta: metaOf(x) })
      .select().single().setHeader('x-league', String(x.league));
    return !error || cutOff(error) ? { row: data as Message | null, error } : { error: turnedDown(status, error.message, error.code) };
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
  alone: (name, fn) => alone(UNSENT + name, fn),
  // turned down with the chat closed: its words are in the box the next time that place is written to
  nobody(x, why) {
    const k = draftKey(x.league, x.team, x.channel);
    if (x.body !== IMAGE_BODY) try { sessionStorage.setItem(k, under(x.body, sessionStorage.getItem(k))); } catch { /* storage switched off */ }
    toast(why, 'err');
  },
});
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (!e.key || e.key.startsWith(UNSENT)) queue.changed(); });

export const { take, anyway, settle } = queue;
export { tooOld, inChat, metaOf, type Unsent, type News } from './unsent';

// said by a member, with the picture that goes with it when there is one
export function say(what: Said, picture?: Blob) {
  if (what.photo && picture) {
    pictures.set(what.photo.path, picture);
    drawnFrom(what.photo.path, picture);
    void keepWrite(PHOTO + what.photo.path, picture);
  }
  return queue.say(what);
}
// A line a page writes for a member in the main room (a mock draft's grade, an open challenge at the rink), asked about and
// marked like their own words (§9.164): true once it is there, false when the question was put aside. It throws what went wrong
export async function postLine(team: number, body: string): Promise<boolean> {
  const read = await aiMayRead();
  if (read === null) return false;
  const { error } = await supabase.from('messages').insert({ channel: 'general', team_id: team, body, meta: metaOf(read ? {} : { no_ai: true }) });
  if (error) throw error;
  return true;
}
// what is on its way, each photo among it drawn from the copy kept here: the server has nothing to show of it yet
const onTheWay = () => {
  const list = queue.list();
  for (const { photo } of list) if (photo && !isOurs(photo.path)) drawnFrom(photo.path, pictureOf(photo.path));
  return list;
};

// What is on its way, as it changes. `on` hears what became of each message, and answers true when it takes back one that
// was turned down
export function useUnsent(on?: (n: News) => unknown): Unsent[] {
  const [list, setList] = useState(onTheWay);
  const how = useRef(on);
  how.current = on;
  useEffect(() => {
    setList(onTheWay());
    return queue.on((n) => { setList(onTheWay()); return n ? how.current?.(n) : false; });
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
