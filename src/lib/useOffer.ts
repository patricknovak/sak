// The trades page's builder, kept until its offer is sent (28 December 2026, docs/DEVELOPMENT.md §9.155): one offer for each GM it
// could go to and one for a deal between several teams, for the visit, so a look at the table or at another roster doesn't cost the
// work. They were the page's own state, gone the moment the page was.
import { useLayoutEffect } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useLast } from './keepState';
import { entryKey } from './place';
import { fill, noOffer, type Offer } from './tradeDraft';

// The builder: a deal with one GM (the one in the address) or between several, and the offer in it. An address fills it in once,
// when that step of the visit is first drawn: gone back to, what has been changed since is what shows.
export function useOffer() {
  const { key, search, state } = useLocation(), [params] = useSearchParams();
  const partner = Number(params.get('with')) || null;
  const [mode, setMode] = useLast<'two' | 'multi'>('trades.mode', 'two');
  const [opened, setOpened] = useLast<string[]>('trades.opened', []);
  const [two, setTwo] = useLast<Offer>(`trades.offer:${partner ?? 0}`, noOffer());
  const [many, setMany] = useLast<Offer>('trades.offer:many', noOffer());
  useLayoutEffect(() => {
    const step = entryKey(key);
    if (!partner || opened.includes(step)) return;
    setOpened((was) => [...was, step]);
    setMode('two');
    setTwo((was) => fill(was, params, (state as { future?: string } | null)?.future));
  }, [key, search]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = mode === 'multi' ? setMany : setTwo;
  return {
    partner, mode, setMode, offer: mode === 'multi' ? many : two,
    change: (part: Partial<Offer>) => set((was) => ({ ...was, ...part })),
    clear: () => set(noOffer()),
  };
}
