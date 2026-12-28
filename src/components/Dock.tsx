// The phone's dock: the pages a member lives in and More (28 December 2026, docs/DEVELOPMENT.md §9.144). The light under
// the page you are on slides to the next one; reading down a page the names fold away and the dock gives the page its
// room back, and the first move up brings them back; while the keyboard is up it steps aside (html[data-typing],
// src/lib/keyboard.ts). A shade behind it keeps the page's words from showing through and below it.
// On a folding iPhone, closed or open on its side, the dock stands in the strip the phone keeps for its clock and camera
// (src/lib/strip.ts), as Apple's own tabs do there: the page has the whole height, so nothing folds away.
import { useEffect, useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { Menu, type LucideIcon } from 'lucide-react';
import { haptic } from '../lib/native';
import { useStrip } from '../lib/strip';
import { toTopIfOpen } from '../lib/place';

export interface DockItem { to: string; label: string; icon: LucideIcon; active: boolean; badge?: ReactNode; live?: boolean }

// true while the page is being read downwards
function useFolded() {
  const [folded, setFolded] = useState(false);
  useEffect(() => {
    let turn = window.scrollY, was = turn, queued = false;
    const read = () => {
      queued = false;
      const y = Math.max(0, Math.min(window.scrollY, document.documentElement.scrollHeight - innerHeight));   // not the rubber band
      if ((y > was) !== (was > turn)) turn = was;   // the finger changed its mind: measure from here
      was = y;
      if (y < 72) setFolded(false);
      else if (y - turn > 36) setFolded(true);
      else if (turn - y > 18) setFolded(false);
    };
    const on = () => { if (!queued) { queued = true; requestAnimationFrame(read); } };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return folded;
}

export function Dock({ items, onMore, more }: { items: DockItem[]; onMore: () => void; more: boolean }) {
  const strip = useStrip();
  const folded = useFolded() && !strip;
  const n = items.length + 1, at = items.findIndex((i) => i.active);
  const here = at >= 0 ? at : more ? n - 1 : -1;
  // five or six names side by side grow a tenth and stop there, as the names under Apple's own tabs do
  const name = (on: boolean) => `whitespace-nowrap font-bold leading-[12px] transition-all duration-300 ${strip ? 'text-[length:calc(9.5px*min(1,1.1/var(--tz)))]' : 'text-[length:calc(10px*min(1,1.1/var(--tz)))] tracking-wide tight:tracking-normal'} ${folded ? 'max-h-0 opacity-0' : 'max-h-3 opacity-100'} ${on ? 'text-white' : 'text-[#94a2c4]'}`;
  const cell = 'relative z-10 flex min-w-0 flex-col items-center justify-center gap-[3px] transition-transform duration-150 active:scale-90';
  return (
    <>
      <div aria-hidden className="dock-shade pointer-events-none fixed inset-x-0 bottom-0 z-30 lg:hidden" />
      <nav aria-label="Main pages" data-dock data-folded={folded || undefined} className={`dock fixed z-40 lg:hidden ${strip ? '' : 'pb-safe inset-x-0 bottom-0 px-3'}`}>
        <div style={strip ? { gridAutoRows: '56px' } : { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
          className={`relative mx-auto grid border border-white/[.13] bg-[#0f1930]/82 shadow-[0_18px_44px_-12px_rgba(0,0,0,.95),inset_0_1px_0_rgba(255,255,255,.12)] backdrop-blur-2xl backdrop-saturate-150 transition-all duration-300 ease-[cubic-bezier(.3,.8,.3,1)] ${strip ? 'w-[70px] rounded-[28px]' : `mb-2 max-w-[34rem] rounded-[26px] ${folded ? 'h-[50px]' : 'h-16'}`}`}>
          {here >= 0 && (
            <span aria-hidden className={`absolute transition-transform duration-[380ms] ease-[cubic-bezier(.3,1.25,.4,1)] ${strip ? 'inset-x-0 top-0 p-[5px]' : 'inset-y-0 left-0 p-[5px]'}`}
              style={strip ? { height: `${100 / n}%`, transform: `translateY(${here * 100}%)` } : { width: `${100 / n}%`, transform: `translateX(${here * 100}%)` }}>
              <span className="block h-full rounded-[20px] bg-gradient-to-b from-gold/[.26] to-gold/[.08] ring-1 ring-inset ring-gold/25 shadow-[0_0_24px_-8px_rgb(var(--gold-rgb)/.8)]" />
            </span>
          )}
          {items.map((i) => (
            <NavLink key={i.to} to={i.to} end={i.to === '/'} onClick={() => { haptic('light'); toTopIfOpen(i.to); }} className={cell}>
              <i.icon size={22} strokeWidth={i.active ? 2.4 : 2} className={`shrink-0 transition-colors ${i.active ? 'text-gold' : i.live ? 'text-live' : 'text-slate-300'}`} />
              <span className={name(i.active)}>{i.label}</span>
              {i.badge}
            </NavLink>
          ))}
          <button type="button" aria-haspopup="dialog" onClick={() => { haptic('light'); onMore(); }} className={cell}>
            <Menu size={22} className={`shrink-0 ${here === n - 1 ? 'text-gold' : 'text-slate-300'}`} />
            <span className={name(here === n - 1)}>More</span>
          </button>
        </div>
      </nav>
    </>
  );
}
