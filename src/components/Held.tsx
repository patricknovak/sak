// A page arrives in one piece (28 December 2026, docs/DEVELOPMENT.md §9.152). What comes in late above what is already
// being read pushes it down the screen, and a tap lands on something else. So a part whose height waits on a read of its
// own says so with `useHolding`, and while one inside a `Held` does, a shimmer as tall as the screen stands in; the page
// shows whole once the last of them is in. What is inside is there all along, only not drawn, so everything it asks for is
// asked at once. Once shown it stays: a later read never takes the page away. A read slower than LONGEST stops holding.
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Skeleton } from './ui';

const LONGEST = 3000;
type Hold = (part: string) => () => void;
const Holding = createContext<Hold | null>(null);

// a part of a page still waiting for what decides its height; outside a `Held` it does nothing
export function useHolding(waiting: boolean) {
  const hold = useContext(Holding), part = useId();
  useLayoutEffect(() => (waiting && hold ? hold(part) : undefined), [waiting, hold, part]);
}

// what stands in for a page's body while it is on its way, as tall as the screen so nothing under it moves
export const Shimmer = () => <div aria-hidden className="held"><Skeleton className="h-24" /><Skeleton className="h-44" /><Skeleton className="h-44" /><Skeleton className="h-44" /></div>;

// `until` is for what the page itself reads. A link or a tap that goes to a part of the page waits for it (goToPart, place.ts)
export function Held({ until = true, className = 'space-y-5', children }: { until?: boolean; className?: string; children: ReactNode }) {
  const parts = useRef(new Set<string>());
  const [state, setState] = useState<'new' | 'held' | 'shown'>('new');
  const waited = useRef(false);
  if (state === 'held') waited.current = true;
  // a held part of a held page: the page waits for it too, and the part can be held again by itself (another game picked)
  useHolding(state !== 'shown');
  const look = useCallback(() => setState((s) => (s === 'shown' || parts.current.size === 0 ? 'shown' : 'held')), []);
  // looked at once the whole update is in: the part that is done may have brought the next one
  const hold = useCallback<Hold>((part) => { parts.current.add(part); return () => { parts.current.delete(part); queueMicrotask(look); }; }, [look]);
  useLayoutEffect(() => (until ? undefined : hold('page')), [until, hold]);
  useLayoutEffect(look, [look]);
  useEffect(() => {
    if (state !== 'held') return;
    const t = setTimeout(() => setState('shown'), LONGEST);
    return () => clearTimeout(t);
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Holding value={hold}>
      {state === 'held' && <Shimmer />}
      <div hidden={state !== 'shown'} className={`${className} ${waited.current ? 'held-shown' : ''}`}>{children}</div>
    </Holding>
  );
}
