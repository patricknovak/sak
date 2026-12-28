// The league as this phone last saw it, kept on the phone (IndexedDB), so the app opens on those numbers at once and
// the fresh read lands behind them (docs/DEVELOPMENT.md §9.87). One copy per account and league; signing out or
// deleting the account clears every copy. Nothing here is sent anywhere.

const DB = 'sp-keep';
const STORE = 'league';
// the shape of what the store keeps: a change to it bumps this, and older copies are passed over
export const KEEP_V = 1;
// a copy older than this is not worth opening on: the first read is waited for, as before
const MAX_AGE = 7 * 86400000;

function open(): Promise<IDBDatabase | null> {
  return new Promise((done) => {
    try {
      if (typeof indexedDB === 'undefined') return done(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
      req.onsuccess = () => done(req.result);
      req.onerror = () => done(null);
      req.onblocked = () => done(null);
    } catch { done(null); }   // a private window, or storage switched off: nothing is kept
  });
}

export interface Kept<T> { v: number; at: number; data: T }

export async function keepRead<T>(key: string): Promise<Kept<T> | null> {
  const db = await open();
  if (!db) return null;
  return new Promise((done) => {
    try {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => {
        const k = req.result as Kept<T> | undefined;
        done(k && k.v === KEEP_V && Date.now() - k.at < MAX_AGE ? k : null);
        db.close();
      };
      req.onerror = () => { done(null); db.close(); };
    } catch { done(null); }
  });
}

export async function keepWrite<T>(key: string, data: T): Promise<void> {
  const db = await open();
  if (!db) return;
  await new Promise<void>((done) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ v: KEEP_V, at: Date.now(), data } satisfies Kept<T>, key);
      tx.oncomplete = () => { done(); db.close(); };
      tx.onerror = tx.onabort = () => { done(); db.close(); };
    } catch { done(); }
  });
}

export async function keepDrop(key: string): Promise<void> {
  const db = await open();
  if (!db) return;
  await new Promise<void>((done) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = tx.onerror = tx.onabort = () => { done(); db.close(); };
    } catch { done(); }
  });
}

// signing out: the next person on this phone opens on nothing of the last one's
export async function keepClear(): Promise<void> {
  // and when each league was last opened here, kept for "While you were away" (§9.103), what was half written in the chat
  // (§9.112), and what was waiting there to be sent (§9.162)
  try { for (const st of [localStorage, sessionStorage]) for (const k of Object.keys(st)) if (k.startsWith('sp-seen:') || k.startsWith('sp-away:') || k.startsWith('sp-find:') || k.startsWith('sp-chat-draft:') || k.startsWith('sp-unsent:')) st.removeItem(k); } catch { /* storage switched off */ }
  pages.clear();
  const db = await open();
  if (!db) return;
  await new Promise<void>((done) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => { done(); db.close(); };
      tx.onerror = tx.onabort = () => { done(); db.close(); };
    } catch { done(); }
  });
}

// A page's own data (a pool's questions, its table, what's ahead), kept the same way and held in memory for the
// visit: going back to a page draws what it last had at once, and a new visit opens on the phone's copy, while the
// fresh read runs behind either. Used through useKept (keepState.ts).
export const pages = new Map<string, unknown>();
const waiting = new Map<string, number>();
export function keepPage(key: string, data: unknown) {
  pages.set(key, data);
  if (typeof window === 'undefined') return;
  clearTimeout(waiting.get(key));
  // a board that moves every few seconds is written once it settles
  waiting.set(key, window.setTimeout(() => { waiting.delete(key); if (pages.has(key)) void keepWrite(key, pages.get(key)); }, 1200));
}
