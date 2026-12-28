// When there is a way through again (28 December 2026, docs/DEVELOPMENT.md §9.156): what couldn't be read for want of a
// signal is read by itself once there is one. A phone that lost its connection says when it has it back. One on a hotel's
// or an arena's Wi-Fi thinks it never lost it, so nobody will say: while something on screen is waiting, it is asked for
// (src/lib/waiting.ts).
import { useCallback, useEffect, useRef, useState } from 'react';
import { callInLent, getsThrough } from './supabase';
import { waitingList } from './waiting';

const list = waitingList({
  through: getsThrough,
  looking: () => document.visibilityState === 'visible' && navigator.onLine !== false,
  first: callInLent,
});

// `fn` each time there is a way through, until what comes back is called
export const whenBack = list.wait;
// said by whoever knows it first: the phone, or the live line opening again (the store)
export const isBack = list.back;
if (typeof window !== 'undefined') window.addEventListener('online', isBack);

// a part of a page that couldn't be read: `fn` each time there is a way through, for as long as `lost` stands on the screen
export function useWhenBack(lost: boolean, fn?: () => unknown) {
  const how = useRef(fn);
  how.current = fn;
  const on = lost && !!fn;
  useEffect(() => (on ? whenBack(() => { how.current?.(); }) : undefined), [on]);
}

// A read that a part of a page makes for itself: when it is drawn, when what it is `about` changes, and by itself once there
// is a way through, if it didn't come back. `land` is handed what came back, and never an older answer after a newer one.
// Answers [whether the last one was lost, a way to ask again], so the part can say it couldn't be read (LoadError) where it
// would have said there is nothing here. `read` answers null when there is nothing to ask yet.
export function useRead<T>(read: () => PromiseLike<T> | null | undefined | false, land: (v: T) => void, about: unknown[] = []): [boolean, () => Promise<void>] {
  const [lost, setLost] = useState(false);
  const how = useRef({ read, land });
  how.current = { read, land };
  const last = useRef(0);
  const just = useRef<Promise<void> | null>(null);
  const go = useCallback((): Promise<void> => {
    const mine = ++last.current;
    const p = (async () => {
      try {
        const asked = how.current.read();
        if (!asked) return;
        const v = await asked;
        if (mine === last.current) { how.current.land(v); setLost(false); }
      } catch (e) { if (mine === last.current) { console.warn('read', e); setLost(true); } }
    })();
    just.current = p;
    setTimeout(() => { if (just.current === p) just.current = null; });
    return p;
  }, []);
  // Asked twice in one breath (the part, and the words it shows, both hear that the signal is back), it goes once. Asked
  // any later it always goes: something may have been saved since
  const again = useCallback(() => just.current ?? go(), [go]);
  useEffect(() => { setLost(false); void go(); }, about); // eslint-disable-line react-hooks/exhaustive-deps
  useWhenBack(lost, again);
  return [lost, again];
}
