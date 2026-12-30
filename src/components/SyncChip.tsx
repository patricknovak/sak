import { useEffect, useRef, useState } from 'react';
import { Check, RefreshCw, WifiOff } from 'lucide-react';
import { useLeague, useNow, type Sync } from '../lib/store';
import { useBusyLine } from '../lib/back';
import { PRODUCT } from '../lib/brand';

// Is what's on screen live? (6 December 2026, Patrick: "make it such that updating is clearer and you can tell if you
// have live data or old data that is not updated, and make it easier to update to live data.")
//
// Live means the realtime line is open: scores, rosters and the table come down it the moment they move. Anything else
// says how old the numbers are, in plain words, and a tap reads everything again. The page itself also pulls down to
// update (PullToRefresh), the gesture phones taught everyone; the body's overscroll is off (index.css), so the browser's
// own never fired and the installed app has none.

export type SyncLook = { tone: 'live' | 'wait' | 'stale' | 'off' | 'busy' | 'done'; label: string; short: string; tip: string };

const minsAgo = (ms: number) => {
  const m = Math.floor(Math.max(0, ms) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`;
};
const short = (ms: number) => {
  const m = Math.floor(Math.max(0, ms) / 60_000);
  return m < 1 ? 'now' : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`;
};

export function syncLook(s: Sync, now: number, done: boolean): SyncLook {
  if (s.busy) return { tone: 'busy', label: 'Updating', short: 'Updating', tip: 'Reading the latest from the league now' };
  if (done) return { tone: 'done', label: 'Up to date', short: 'Updated', tip: 'Everything on screen was just read again' };
  if (!s.online) return { tone: 'off', label: 'Offline', short: 'Offline', tip: `No connection. What's on screen is from ${s.at ? minsAgo(now - s.at) : 'before'}; tap to try again` };
  if (s.rt === 'live' && !s.failed) return { tone: 'live', label: 'Live', short: 'Live', tip: 'Live: scores, lineups and the table update by themselves as they move. Tap to read everything again' };
  if (s.rt === 'connecting' && !s.failed && (!s.at || now - s.at < 60_000)) return { tone: 'wait', label: 'Connecting', short: '…', tip: 'Opening the live line' };
  const age = s.at ? now - s.at : 0;
  return {
    tone: 'stale',
    label: !s.at ? 'Not updated' : age < 120_000 ? `Not live · updated ${minsAgo(age)}` : `Updated ${minsAgo(age)}`,
    // a fresh read with the live line down is "not live"; older than that, how old
    short: !s.at ? 'Update' : age < 120_000 ? 'Not live' : `${short(age)} ago`,
    tip: `${s.failed ? 'The last update didn’t get through. ' : 'Not live right now: numbers update every few minutes. '}Tap to update now`,
  };
}

// the chip itself: in the phone's top bar and the desktop sidebar
export function SyncChip({ className = '', wide = false }: { className?: string; wide?: boolean }) {
  const { sync, refreshAll, gamesLive } = useLeague();
  const now = useNow(15_000);
  const [done, setDone] = useState(false);
  const look = syncLook(sync, now, done);
  const tap = () => {
    if (sync.busy) return;
    refreshAll().then((ok) => {
      if (!ok) return;
      setDone(true);
      window.setTimeout(() => setDone(false), 1800);
    });
    window.dispatchEvent(new Event('sak:remount'));
  };
  const tones: Record<SyncLook['tone'], string> = {
    live: 'text-emerald-300 ring-emerald-400/25 bg-emerald-400/[.08]',
    done: 'text-emerald-300 ring-emerald-400/25 bg-emerald-400/[.08]',
    wait: 'text-slate-300 ring-white/10 bg-white/[.05]',
    busy: 'text-slate-200 ring-white/15 bg-white/[.06]',
    stale: 'text-amber-200 ring-amber-300/35 bg-amber-400/[.10]',
    off: 'text-rose-200 ring-rose-400/35 bg-rose-500/[.12]',
  };
  return (
    <button type="button" onClick={tap} title={look.tip} aria-label={`${look.label}. ${look.tip}`}
      className={`relative flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-bold ring-1 transition active:scale-95 after:absolute after:-inset-1.5 after:content-[''] ${tones[look.tone]} ${className}`}>
      {look.tone === 'live' && <span className="relative grid h-2 w-2 place-items-center">
        {gamesLive && <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/70" />}
        <span className="relative h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,.9)]" />
      </span>}
      {look.tone === 'wait' && <span className="h-2 w-2 animate-pulse rounded-full bg-slate-400" />}
      {look.tone === 'done' && <Check size={13} strokeWidth={3} />}
      {look.tone === 'busy' && <RefreshCw size={12} className="animate-spin" />}
      {look.tone === 'off' && <WifiOff size={12} />}
      {look.tone === 'stale' && <RefreshCw size={12} />}
      <span className="whitespace-nowrap">{wide ? look.label : look.short}</span>
    </button>
  );
}

// Pull down at the top of a page to update it: the store reads everything again and the page reads its own data again.
// Only a pull that starts at the very top, with no sheet open, on a touch screen; the page doesn't move under the thumb,
// a puck drops down from the top bar instead and spins while the update runs.
const PULL = 72;   // how far to pull before letting go updates (px)
export function PullToRefresh({ off = false }: { off?: boolean }) {
  const { refreshAll } = useLeague();
  const serverBusy = useBusyLine();
  const [pull, setPull] = useState(0);
  const [state, setState] = useState<'idle' | 'pulling' | 'busy' | 'done' | 'failed'>('idle');
  const start = useRef<{ y: number; x: number } | null>(null);
  const pullRef = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  useEffect(() => {
    if (off || typeof window === 'undefined' || !('ontouchstart' in window)) return;
    // the touch began inside something that scrolls on its own and isn't at its top (a chat, a long list): that's its scroll
    const scrolledInside = (el: EventTarget | null) => {
      for (let n = el as HTMLElement | null; n && n !== document.body; n = n.parentElement) {
        if (n.scrollTop > 0) return true;
        if (n.dataset?.noPull != null) return true;
      }
      return false;
    };
    const onStart = (e: TouchEvent) => {
      if (stateRef.current === 'busy' || e.touches.length !== 1) return;
      if (window.scrollY > 0 || document.querySelector('[data-sheet]') || scrolledInside(e.target)) { start.current = null; return; }
      start.current = { y: e.touches[0].clientY, x: e.touches[0].clientX };
    };
    const onMove = (e: TouchEvent) => {
      if (!start.current) return;
      const dy = e.touches[0].clientY - start.current.y, dx = Math.abs(e.touches[0].clientX - start.current.x);
      // a sideways swipe (a strip of days, a carousel) or a scroll up isn't a pull
      if (dy <= 0 || dx > dy || window.scrollY > 0) { if (pullRef.current) { pullRef.current = 0; setPull(0); setState('idle'); } if (dx > 12 || dy < -6) start.current = null; return; }
      // resistance: the further it goes, the harder it pulls
      const d = Math.min(PULL * 1.6, dy * 0.55);
      pullRef.current = d;
      setPull(d);
      setState('pulling');
    };
    const onEnd = () => {
      if (!start.current) return;
      start.current = null;
      const went = pullRef.current >= PULL;
      pullRef.current = 0;
      setPull(0);
      if (!went) { setState('idle'); return; }
      setState('busy');
      navigator.vibrate?.(8);
      window.dispatchEvent(new Event('sak:remount'));
      refreshAll().then((ok) => {
        setState(ok ? 'done' : 'failed');
        window.setTimeout(() => setState('idle'), ok ? 900 : 2200);
      });
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    window.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, [off, refreshAll]);
  if (state === 'idle') return null;
  const ready = pull >= PULL;
  const y = state === 'pulling' ? pull : PULL * 0.75;
  const label = state === 'busy' ? 'Updating…' : state === 'done' ? 'Up to date' : state === 'failed' ? (serverBusy ? `Couldn’t update. ${PRODUCT.name} is busy` : 'Couldn’t update. Check your connection') : ready ? 'Let go to update' : 'Pull to update';
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-0 z-[45] flex justify-center lg:hidden"
      style={{ transform: `translateY(calc(env(safe-area-inset-top) + ${Math.round(y)}px))`, transition: state === 'pulling' ? 'none' : 'transform .25s ease' }}>
      <div className={`flex items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3.5 text-xs font-bold shadow-[0_10px_30px_rgba(0,0,0,.5)] backdrop-blur ${state === 'failed' ? 'border-rose-400/40 bg-[#2a0f18]/95 text-rose-100' : 'border-gold/40 bg-[#0e1626]/95 text-white'}`}>
        <span className={`grid h-7 w-7 place-items-center rounded-full ${state === 'done' ? 'bg-emerald-400/20 text-emerald-300' : 'bg-gold/15 text-gold'}`}>
          {state === 'done' ? <Check size={15} strokeWidth={3} />
            : <RefreshCw size={15} className={state === 'busy' ? 'animate-spin' : ''} style={state === 'pulling' ? { transform: `rotate(${Math.round((pull / PULL) * 270)}deg)` } : undefined} />}
        </span>
        {label}
      </div>
    </div>
  );
}
