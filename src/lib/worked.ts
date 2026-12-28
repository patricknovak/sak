// What takes a page long to work out (a season played out thousands of times), done once per answer: a moment after the page
// has drawn and in short pieces (slices.ts, 28 December 2026, docs/DEVELOPMENT.md §9.152). `about` says what the answer is
// about, a club or a league: a newer copy about the same one keeps the last result on the screen until its own is in.
// Undefined until there is a result. `worked(work)` makes the hook, so each kind of work keeps its own results.
import { useEffect, useState } from 'react';
import { inSlices } from './slices';

export function worked<K extends object, T>(work: (on: K) => Generator<unknown, T>) {
  const done = new WeakMap<K, { is: T }>();
  return function useWorked(on: K | null, about: string | undefined): T | undefined {
    const [got, setGot] = useState<{ about: string | undefined; is: T } | null>(() => { const d = on && done.get(on); return d ? { about, is: d.is } : null; });
    useEffect(() => {
      if (!on) return;
      const had = done.get(on);
      if (had) { setGot({ about, is: had.is }); return; }
      let gone = false;
      const t = setTimeout(async () => {
        const is = await inSlices(work(on), () => gone);
        if (gone || is === undefined) return;
        done.set(on, { is });
        setGot({ about, is });
      }, 30);
      return () => { gone = true; clearTimeout(t); };
    }, [on, about]);
    return on && got && got.about === about ? got.is : undefined;
  };
}
