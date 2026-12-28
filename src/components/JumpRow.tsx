// A long page's own places in a row (28 December 2026, docs/DEVELOPMENT.md §9.147): a tap goes to one, the one being read
// is lit, and the row stays under the top bar all the way down. The Commish page is some twenty parts and eleven thousand
// points long; a fan zone's pages had such a row, but it left with the top of the page. The places are the page's own
// `Section`s that carry a `place`, or the list a page hands over; a part that isn't on the page has no chip.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { goToPart } from '../lib/place';
import { placeAt } from '../lib/places';
import { bringIn } from '../lib/tabsInView';

export type Place = readonly [id: string, label: string];
const same = (a: readonly Place[], b: readonly Place[]) => a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1]);

export function JumpRow({ places: given, club = false }: { places?: readonly Place[]; club?: boolean }) {
  const row = useRef<HTMLElement>(null);
  const [places, setPlaces] = useState<readonly Place[]>([]);
  const ids = places.map((p) => p[0]).join(' ');
  const [lit, setLit] = useState('');
  const [stuck, setStuck] = useState(false);
  const went = useRef(false); // a place was just tapped: it stays lit until the reader moves the page

  // read off the page after every render of it, so a part that comes in late joins the row; before it is drawn, so the row
  // never pushes the page down
  useLayoutEffect(() => {
    const now = given ? given.filter(([id]) => document.getElementById(id))
      : [...document.querySelectorAll<HTMLElement>('[data-place]')].map((e) => [e.id, e.dataset.place ?? ''] as const);
    setPlaces((was) => (same(was, now) ? was : now));
  });

  useEffect(() => {
    const all = ids ? ids.split(' ') : [];
    let frame = 0;
    const look = () => {
      frame = 0;
      const box = row.current?.getBoundingClientRect();
      if (!box) return;
      setStuck(box.top <= parseFloat(getComputedStyle(row.current!).top) + 1);
      if (went.current) return;
      const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      const at = placeAt(all.map((id) => { const r = document.getElementById(id)?.getBoundingClientRect(); return r?.height ? r.top : Infinity; }), box.bottom + 48, atEnd);
      setLit(all[Math.max(0, at)] ?? '');
    };
    const soon = () => { frame ||= requestAnimationFrame(look); };
    const theirs = () => { went.current = false; };
    look();
    window.addEventListener('scroll', soon, { passive: true });
    const moves = ['touchmove', 'wheel', 'keydown'] as const;
    moves.forEach((e) => window.addEventListener(e, theirs, { passive: true }));
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', soon);
      moves.forEach((e) => window.removeEventListener(e, theirs));
    };
  }, [ids]);
  useEffect(() => { if (row.current && lit) bringIn(row.current); }, [lit]);

  const go = (id: string) => {
    went.current = true;
    setLit(id);
    goToPart(id);
  };
  if (places.length < 2) return null;
  return (
    <nav ref={row} aria-label="On this page" data-stuck={stuck || undefined}
      className="jump-row scroll-x to-edge under-bar sticky z-20 -mx-3 flex gap-1.5 px-3 py-2 sm:-mx-5 sm:px-5">
      {places.map(([id, label]) => (
        <button key={id} type="button" data-on={lit === id ? 1 : undefined} aria-current={lit === id ? 'location' : undefined} onClick={() => go(id)}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors ${lit === id
            ? club ? 'border-[rgb(var(--club-rgb)/.65)] bg-[rgb(var(--club-rgb)/.2)] text-white' : 'border-gold/50 bg-gold/15 text-gold'
            : 'border-white/10 bg-white/[.05] text-slate-200 hover:bg-white/[.1]'}`}>{label}</button>
      ))}
    </nav>
  );
}
