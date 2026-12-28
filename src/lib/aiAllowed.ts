// Whether the AI may read what a member writes (docs/DEVELOPMENT.md §9.130 and §9.164). The voice in a chat is a language
// model run by another company (Grok, xAI). Apple wants that company named and the person's yes before their first word goes
// there (5.1.2(i)), and an app that goes on working for whoever says no (5.1.1(iv)). So inside the store app:
//   - a message to a room the voice reads asks once (`aiMayRead`). A yes sends it as ever. A no sends it too, marked: everyone
//     in the room reads it, and the AI is never given it (`no_ai`, supabase/functions/garry/heard.ts).
//   - what only the AI can do (a catch-up the phone can't write itself, the question writer, the Book's chat) asks each time
//     until there is a yes (`askAi`), and short of one does nothing and leaves what was typed where it was.
// On the web nobody is asked, since the privacy note says it there. A no given on the profile holds on either.
import { useSyncExternalStore } from 'react';
import { isNativeApp } from './platform';
import { signInHeld } from './supabase';

export type AiAnswer = 'yes' | 'no';
export type AiAsked = 'message' | 'only';

// the account that answered on this phone: its id for a yes, `no:` before it for a no. Another account signing in here is
// asked for itself. A phone that keeps nothing remembers for as long as the page is open
const KEY = 'sp-ai-allowed', NO = 'no:';
let visit: string | null = null;
const kept = () => { try { return localStorage.getItem(KEY) ?? visit; } catch { return visit; } };
// asked of the phone, not of the server: a message said with no signal is on the screen at once all the same (outbox.ts)
const account = () => signInHeld()?.user.id ?? 'nobody';
const answerOf = (raw: string | null, who: string | null | undefined): AiAnswer | null => (!who ? null : raw === who ? 'yes' : raw === NO + who ? 'no' : null);
const said = () => answerOf(kept(), account());

const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
const watch = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

let waiting: ((a: AiAnswer | null) => void)[] = [];
let asking: AiAsked | null = null;
const ask = (how: AiAsked) => new Promise<AiAnswer | null>((done) => { waiting.push(done); asking = how; tell(); });

// a message to a chat the voice reads: true, the AI may have it; false, it goes marked; null, the question was put aside and
// nothing goes
export async function aiMayRead(): Promise<boolean | null> {
  const a = said() ?? (isNativeApp() ? await ask('message') : 'yes');
  return a && a === 'yes';
}
export async function askAi(): Promise<boolean> {
  return (said() ?? (isNativeApp() ? null : 'yes')) === 'yes' || (await ask('only')) === 'yes';
}

// the member's answer, from the sheet (AiAsk) or from Profile's switch; null is the sheet put aside, which answers nothing
export function answerAi(a: AiAnswer | null) {
  if (a) {
    visit = (a === 'no' ? NO : '') + account();
    try { localStorage.setItem(KEY, visit); } catch { /* remembered for the visit */ }
  }
  const all = waiting;
  waiting = []; asking = null; tell();
  all.forEach((done) => done(a));
}

export const useAiAsking = () => useSyncExternalStore(watch, () => asking);
export const useAiAnswer = (who: string | null | undefined) => answerOf(useSyncExternalStore(watch, kept), who);
