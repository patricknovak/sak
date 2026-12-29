// What a member has said and the server hasn't answered for yet (28 December 2026, docs/DEVELOPMENT.md §9.162). A message is
// on the screen the moment it is sent. With no way through it waits on the phone, through a closed app too, and goes by
// itself once there is one, in the order things were said. Pure, so `supabase/tests/unsent.test.mjs` can hold it:
// src/lib/outbox.ts hands it the phone's storage, the database and the locks between tabs.
//
// The danger is a message that goes twice. A line lost while one was on its way doesn't say whether it arrived, so nothing is
// sent a second time before the chat has been looked through for it: the same words, from the same seat, in the same room,
// said since. And two tabs of one browser share what waits here: one of them has a message in hand at a time (`alone`).
import { NO_ANSWER } from './line.ts';

export interface Unsent {
  id: number; // below zero, and earlier is higher: the server's own number comes when it is there
  user: string; // whose it is, since a phone can change hands
  league: number; team: number; channel: string; body: string; reply_to: number | null;
  photo?: { path: string; w: number; h: number }; // the picture that goes up first, under a name of its own
  no_ai?: true; // its writer keeps it from the AI (aiAllowed.ts, §9.164)
  at: number; // when it was said, by this phone's clock
  after: number; // the newest message this phone knew of then: its own row will have a higher number
  tries: number; // how many times it has gone out
  waiting?: string; // why it hasn't got through, in line.ts's words
  asked?: number; // too old to go by itself, and the member said to send it: when they did
}
export type Said = Pick<Unsent, 'user' | 'league' | 'team' | 'channel' | 'body' | 'reply_to' | 'after' | 'photo' | 'no_ai'>;
export interface Row { id: number; channel: string; team_id: number | null; body: string; reply_to: number | null; created_at: string; league_id?: number | null; meta?: Record<string, unknown> | null }
// what its row in the chat carries besides the words
export const metaOf = ({ photo, no_ai }: Pick<Unsent, 'photo' | 'no_ai'>) => (photo || no_ai ? { ...(photo ? { image: photo } : {}), ...(no_ai ? { no_ai } : {}) } : null);
// what became of one: it is in the chat, or the server said no and why
export type News = { row: Row; was: Unsent } | { back: Unsent; why: string };

// A message about last night's game that turns up at breakfast says something its writer no longer means: this long after it
// was said it goes only when they say so
export const TOO_OLD = 12 * 3600_000;
export const tooOld = (x: Unsent, now: number) => now - (x.asked ?? x.at) > TOO_OLD;

// Whether a message in the chat is this one, gone out and not answered for. The phone's clock and the server's needn't agree:
// some people keep theirs ahead on purpose. A photo is known by its name, which nothing else has
const CLOCKS = 30 * 60_000;
export const since = (x: Unsent) => x.at - CLOCKS;
const pictureOf = (r: Row) => (r.meta?.image as { path?: string } | undefined)?.path;
export const isIt = (x: Unsent, r: Row) => x.tries > 0 && r.id > x.after && r.team_id === x.team && r.channel === x.channel && (x.photo ? pictureOf(r) === x.photo.path
  : r.body === x.body && !pictureOf(r) && (r.reply_to ?? null) === x.reply_to && (r.league_id == null || r.league_id === x.league) && Date.parse(r.created_at) > since(x));
// which of them the chat has already, each its own message
export function inChat(list: Unsent[], rows: Row[]): Map<Unsent, Row> {
  const has = new Map<Unsent, Row>(), had = new Set<number>();
  for (const x of list) { const r = x.tries ? rows.find((m) => !had.has(m.id) && isIt(x, m)) : undefined; if (r) { had.add(r.id); has.set(x, r); } }
  return has;
}

// a phone on its way from the Wi-Fi to the street: tried again this soon before the member is told it is waiting
export const BLIPS = [1000, 3000];
// another tab has a message in hand: looked in on this often, so what was said after it goes after it, and no longer than
// this in all, since a browser puts a tab nobody looks at to sleep
export const TURN = 500, TURNS = 60;
// how many of those looks what was said after a photo gives it to get there first
export const AHEAD = 8;

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

// One tab at a time, by the browser's own locks: undefined when another has it. A browser with none to give, or one that never
// says (some lose track of a lock while they sleep), isn't waited for: what was said goes all the same, looked for first
export const LOCKS = 2000;
type Locks = { request: (name: string, how: { ifAvailable: true }, fn: (lock: unknown) => unknown) => Promise<unknown> };
export const oneTab = (locks: Locks | undefined) => <T>(name: string, fn: () => Promise<T>) => new Promise<T | undefined>((done, fail) => {
  let answered = false;
  const first = () => { if (answered) return false; answered = true; clearTimeout(t); return true; };
  const go = () => { if (first()) fn().then(done, fail); };
  const t = setTimeout(go, LOCKS);
  if (!locks) return go();
  try {
    locks.request(name, { ifAvailable: true }, (lock) => {
      if (!first()) return undefined;
      if (!lock) return done(undefined);
      const ours = fn();
      ours.then(done, fail);
      return ours.catch(() => {}); // held until it is over, whichever way
    }).catch(go);
  } catch { go(); }
});

export function unsentQueue({ all, put, drop, send, look, cutOff, alone, nobody = () => {}, unplugged = () => false, now = Date.now }: {
  // the phone's storage, the messages in it in any order
  all: () => Unsent[]; put: (x: Unsent) => void; drop: (x: Unsent) => void;
  send: (x: Unsent) => PromiseLike<{ row?: Row | null; error?: { message: string } | null }>;
  look: (x: Unsent) => Promise<Row | null>; // the message, if it is in the chat already; throws when that can't be asked
  cutOff: (e: unknown) => boolean;
  alone: <T>(name: string, fn: () => Promise<T>) => Promise<T | undefined>; // undefined: somebody else has it in hand
  nobody?: (x: Unsent, why: string) => void; // turned down with no chat open to take its words back
  unplugged?: () => boolean; // the phone says it has no connection
  now?: () => number;
}) {
  const subs = new Set<(n?: News) => unknown>();
  // the words of one turned down go back to one chat: once somebody has taken them, the rest hear only that something moved
  const tell = (n?: News) => { let taken = false; for (const f of [...subs]) taken = !!f(taken ? undefined : n) || taken; return taken; };
  // settled is settled, whatever storage makes of being told to let go of it
  const over = new Set<number>();
  const list = () => all().filter((x) => !over.has(x.id)).sort((a, b) => b.id - a.id);
  const get = (id: number) => list().find((x) => x.id === id);
  const done = (x: Unsent) => { over.add(x.id); drop(x); };

  const arrived = (x: Unsent, row: Row) => {
    done(x);
    // what was said after it in that room comes after it there too, so the same words said again are not this one
    for (const y of list()) if (!y.tries && y.team === x.team && y.channel === x.channel && y.after < row.id) put({ ...y, after: row.id });
    tell({ row, was: x });
  };

  // one message, until it is in the chat, turned down, or has to wait
  const go = async (id: number): Promise<'settled' | 'waiting'> => {
    for (let again = 0; ; again++) {
      // as it stands now: taken back, seen in the chat, or sent from another tab since
      const x = get(id);
      if (!x) return 'settled';
      const out = { ...x, tries: x.tries + 1 };
      let why = '';
      try {
        const there = x.tries ? await look(x) : null;
        if (there) { arrived(x, there); return 'settled'; }
        if (!get(id)) return 'settled';
        put(out);
        tell(); // the chat may have its row before the answer is back, and looks for one that has gone out
        const { row, error } = await send(out);
        if (row) { arrived(out, row); return 'settled'; }
        if (!get(id)) return 'settled';
        why = error?.message ?? '';
        if (error && !cutOff(error)) { done(out); if (!tell({ back: out, why })) nobody(out, why); return 'settled'; }
      } catch (e) { why = (e as Error)?.message ?? String(e); }
      if (again >= BLIPS.length || unplugged() || why === NO_ANSWER) {
        const y = get(id);
        if (!y) return 'settled';
        put({ ...y, waiting: why || NO_ANSWER });
        tell();
        return 'waiting';
      }
      await pause(BLIPS[again]);
    }
  };

  // Everything of one person's that can go, first said first, the photos in one lane and the words in another: a photo takes its
  // time where words slip through, and a signal too thin for the one still takes the other. Words that can't go yet hold back the
  // words after them. A photo said before them in the same room is let go first, for a few seconds at most
  const busy = new Set<boolean>();
  const lane = async (user: string, photos: boolean): Promise<void> => {
    if (busy.has(photos)) return;
    busy.add(photos);
    const been = new Set<number>();
    try {
      for (let turns = 0, looks = 0; ;) {
        const x = list().find((y) => y.user === user && !!y.photo === photos && !been.has(y.id) && !tooOld(y, now()));
        if (!x) return;
        const ahead = () => list().some((y) => y.photo && y.id > x.id && y.league === x.league && y.channel === x.channel && !y.waiting && !tooOld(y, now()));
        while (!photos && looks < AHEAD && ahead()) { looks++; await pause(TURN); }
        const became = await alone(String(x.id), () => go(x.id));
        if (became === 'waiting' && !photos) return;
        if (!became && turns++ < TURNS) await pause(TURN);
        else been.add(x.id);
      }
    } finally { busy.delete(photos); }
  };
  const run = async (user: string) => { await Promise.all([lane(user, true), lane(user, false)]); };
  let n = 0;

  return {
    list,
    // said: kept on the phone, on the screen, and on its way
    say(what: Said) {
      const at = now(), x: Unsent = { ...what, id: -(at * 1000 + (n++ % 1000)), at, tries: 0 };
      put(x);
      tell();
      void run(what.user);
      return x;
    },
    run,
    // taken back by the member: the words are theirs again
    take(id: number) { const x = get(id); if (x) done(x); tell(); return x; },
    // too old to go by itself, and sent on their word
    anyway(id: number) { const x = get(id); if (!x) return; put({ ...x, asked: now(), waiting: undefined }); tell(); void run(x.user); },
    // messages of the chat as they are read or heard: one that is there needs no answer
    settle(rows: Row[]) { for (const [x, r] of inChat(list(), rows)) arrived(x, r); },
    // told each time something changes, with what became of a message; whoever takes back the words of one turned down answers true
    on(fn: (n?: News) => unknown) { subs.add(fn); return () => { subs.delete(fn); }; },
    changed: () => { tell(); }, // another tab wrote to the same storage
  };
}
