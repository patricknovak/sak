// State a page reads from the server, opened on the copy this phone last had (src/lib/keep.ts, docs/DEVELOPMENT.md
// §9.87): the value starts as what the visit last saw (or, a moment later, what the phone kept), and every fresh read
// replaces it and is kept in turn. One copy per account, league and name.
import { useCallback, useEffect, useRef, useState } from 'react';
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
