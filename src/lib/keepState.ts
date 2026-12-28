// State a page reads from the server, opened on the copy this phone last had (src/lib/keep.ts, docs/DEVELOPMENT.md
// §9.87): the value starts as what the visit last saw (or, a moment later, what the phone kept), and every fresh read
// replaces it and is kept in turn. One copy per account, league and name.
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { onRefresh, useWhenBack } from './back';
import { keepPage, keepRead, pages } from './keep';
import { useLeague } from './store';

// [value, set, fail]: `set` is a fresh read (shown and kept); `fail` is what to show when a read didn't come back,
// used only when there is nothing better on screen, and never kept
export function useKept<T>(name: string, initial: T): [T, (v: T) => void, (v: T) => void] {
  const { session, league } = useLeague();
  const key = session && league ? `page:${session.user.id}:${league.league_id}:${name}` : null;
  const start = (k: string | null) => (k && pages.has(k) ? (pages.get(k) as T) : initial);
  const [v, setV] = useState<T>(() => start(key));
  const at = useRef({ key, fresh: false, has: !!key && pages.has(key) });
  useEffect(() => {
    // another league in the same tab: its own copy, or the page's empty state
    if (at.current.key !== key) { at.current = { key, fresh: false, has: !!key && pages.has(key) }; setV(start(key)); }
    if (!key || pages.has(key)) return;
    let alive = true;
    void keepRead<T>(key).then((k) => {
      if (!alive || !k || at.current.fresh || at.current.key !== key) return;
      pages.set(key, k.data);
      at.current.has = true;
      setV(k.data);
    });
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = useCallback((next: T) => {
    at.current.fresh = true; at.current.has = true;
    setV(next);
    if (at.current.key) keepPage(at.current.key, next);
  }, []);
  const fail = useCallback((next: T) => { if (!at.current.has) setV(next); }, []);
  return [v, set, fail];
}

// A read that a part of a page makes for itself, in place of `useState`: the part drawn again (its page gone back to, a tab
// opened a second time) starts from what it last had this visit, so what is under it stands where the reader left it, and the
// fresh read lands over that (28 December 2026, docs/DEVELOPMENT.md §9.155). `name` says what was asked, and about what (a
// team, a day): another name starts from its own. In memory only; what is worth opening the app on is `useKept`.
export function useLast<T>(name: string, initial: T): [T, (v: T | ((was: T) => T)) => void] {
  const { session, league } = useLeague();
  const key = `last:${session?.user.id ?? ''}:${league?.league_id ?? 0}:${name}`;
  const [, draw] = useState(0);
  const first = useRef(initial);
  const now = useCallback(() => (pages.has(key) ? (pages.get(key) as T) : first.current), [key]);
  const set = useCallback((v: T | ((was: T) => T)) => { pages.set(key, typeof v === 'function' ? (v as (was: T) => T)(now()) : v); draw((n) => n + 1); }, [key, now]);
  return [now(), set];
}

// What is read once per thing (a player): kept for the visit only, never written to the phone, so opened again it is there at
// once and read again behind it (28 December 2026, docs/DEVELOPMENT.md §9.152). `read` answers null when it didn't come back,
// and is asked again by itself once there is a way through (back.ts).
// [what was read, whether it didn't come back and there is nothing to show]; `name` null reads nothing.
export function useForVisit<T>(name: string | null, read: () => Promise<T | null>): [T | null, boolean] {
  const { session, league } = useLeague();
  const key = name && league ? `visit:${session?.user.id ?? ''}:${league.league_id}:${name}` : null;
  const [got, setGot] = useState<{ key: string; is: T | null } | null>(null);
  const how = useRef(read);
  how.current = read;
  const [n, again] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    if (!key) return;
    let on = true;
    const done = (is: T | null) => { if (is != null) pages.set(key, is); if (on) setGot({ key, is }); };
    how.current().then(done, () => done(null));
    return () => { on = false; };
  }, [key, n]);
  const mine = got && got.key === key ? got : null;
  useWhenBack(!!mine && mine.is == null, again);
  useEffect(() => onRefresh(again), []);
  const is = mine?.is ?? (key ? (pages.get(key) as T | undefined) : undefined) ?? null;
  return [is, !!mine && is == null];
}
