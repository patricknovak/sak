// Asked once, before anything a member writes can reach the AI (docs/DEVELOPMENT.md §9.130). The voice in a chat is a
// language model run by another company (Grok, xAI), and Apple's rule 5.1.2(i) wants that company named and the person's
// yes before the first word goes there. So inside the store app the first message to a room the voice reads, the first
// "Catch me up" the phone can't write itself, the question writer and the Book's chat all wait on `askAi()`. A no
// sends nothing and leaves what was typed where it was. On the web nothing changes: the privacy note says it there.
import { useSyncExternalStore } from 'react';
import { isNativeApp } from './platform';
import { signInHeld } from './supabase';

// the account that said yes on this phone; another account signing in here is asked for itself
const KEY = 'sp-ai-allowed';
const kept = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
const watch = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

let waiting: ((ok: boolean) => void)[] = [];
let asking = false;

// asked of the phone, not of the server: a message said with no signal is on the screen at once all the same (outbox.ts)
const account = () => signInHeld()?.user.id ?? 'nobody';

export async function askAi(): Promise<boolean> {
  if (!isNativeApp()) return true;
  if (kept() === account()) return true;
  return new Promise((done) => { waiting.push(done); asking = true; tell(); });
}

// the member's answer, from the sheet (AiAsk)
export async function answerAi(ok: boolean) {
  if (ok) { try { localStorage.setItem(KEY, account()); } catch { /* a phone that keeps nothing asks again */ } }
  const all = waiting;
  waiting = []; asking = false; tell();
  all.forEach((done) => done(ok));
}

// Profile's switch: taking it back means the next message asks again
export function forgetAi() { try { localStorage.removeItem(KEY); } catch { /* nothing kept */ } tell(); }

export const useAiAsking = () => useSyncExternalStore(watch, () => asking);
export const useAiAllowedBy = () => useSyncExternalStore(watch, kept);
