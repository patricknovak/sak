// A sheet over the page: from the bottom on a phone, a dialog in the middle of a bigger screen. On a phone it behaves the
// way the phone's own do (28 December 2026, docs/DEVELOPMENT.md §9.144): it slides up, stands clear of the edges and of
// the home bar, is thrown down with a finger (from its top at any time, from anywhere once its list is at the top), and
// slides away rather than vanishing. While the keyboard is up inside the iPhone app it ends above it (--kb).
// Read aloud or worked from a keyboard it is a dialog (§9.151): the reading and the Tab key move into it as it opens, stay
// in it, and go back to what opened it when it closes.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { haptic } from '../lib/native';
import { bringFront, inFront } from '../lib/inFront';
import { lead, words } from './Ico';

const phone = () => window.matchMedia('(max-width: 639px)').matches;
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// what the Tab key stops at
const STOPS = 'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]';
// the page behind is held still from the first sheet opening to the last one closing, whichever order they go in
let held = 0, pageWas = '';
// a finger on one of these is moving it, not the sheet
const OWN = 'input[type=range], textarea, select, canvas, [data-nodrag]';

export function Sheet({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; wide?: boolean }) {
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  // while it slides away it keeps what it last showed: the page behind has usually let go of it already
  const last = useRef<{ title?: ReactNode; children: ReactNode; wide?: boolean }>({ title, children, wide });
  if (open) last.current = { title, children, wide };
  const panel = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const thrown = useRef(false);   // already on its way out under the finger: no second slide
  const opener = useRef<HTMLElement | null>(null);   // what had the keyboard as it opened
  const titleId = useId();

  useEffect(() => {
    if (open) { thrown.current = false; return; }
    if (!shown) return;
    const p = panel.current;
    if (!p || thrown.current || still()) { setShown(false); return; }
    const out = phone() ? [{ transform: 'translateY(calc(100% + 40px))' }] : [{ transform: 'scale(.97)', opacity: 0 }];
    const going = [p.animate(out, { duration: phone() ? 230 : 130, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }),
      ...(shade.current ? [shade.current.animate([{ opacity: 0 }], { duration: 220, fill: 'forwards' })] : [])];
    going[0].onfinish = () => setShown(false);
    // a tab in the background plays no animations: it still closes. Opened again on the way out, it stays
    const t = setTimeout(() => setShown(false), 400);
    return () => { clearTimeout(t); for (const a of going) { a.onfinish = null; a.cancel(); } };
  }, [open, shown]);

  const close = useRef(onClose), isOpen = useRef(open);
  close.current = onClose; isOpen.current = open;
  // the moment it is drawn, and not once the page has had time for it: on a busy phone Escape or Android's Back in between
  // went to nothing, or to the page underneath
  useLayoutEffect(() => {
    if (!open) return;
    const me = { close: () => close.current() }, away = bringFront(me);
    if (!held++) { pageWas = document.body.style.overflow; document.body.style.overflow = 'hidden'; }
    const p = panel.current;
    const from = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    opener.current = from;
    // a box inside that takes the keyboard as the sheet opens keeps it
    if (p && !p.contains(from)) p.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (!inFront(me)) return;   // Escape and Tab belong to the one on top
      if (e.key === 'Escape') { close.current(); return; }
      if (e.key !== 'Tab' || !p) return;
      const stops = [...p.querySelectorAll<HTMLElement>(STOPS)].filter((x) => x.offsetParent !== null);
      if (!stops.length) { e.preventDefault(); return; }
      const at = document.activeElement, end = e.shiftKey ? stops[0] : stops[stops.length - 1];
      if (at !== end && at !== p && p.contains(at)) return;   // on its way through
      if (at === p && !e.shiftKey) return;                    // from the sheet itself, Tab goes to its first
      e.preventDefault();
      (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      away();
      if (!--held) document.body.style.overflow = pageWas;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  // and the keyboard goes back once the page has been drawn without it: given back during a drawing it is lost, since React
  // puts it where it was before that drawing, in the sheet that is sliding away
  useEffect(() => {
    if (!open) return;
    const p = panel.current;
    return () => {
      const at = document.activeElement, from = opener.current;
      if (from?.isConnected && (!at || at === document.body || p?.contains(at))) from.focus({ preventScroll: true });
    };
  }, [open]);

  // the throw: followed with no redraw, and with a listener that may stop the list underneath from moving too
  const grab = useCallback((p: HTMLDivElement | null) => {
    panel.current = p;
    if (!p) return;
    let from: { x: number; y: number; head: boolean; top: boolean } | null = null;
    let on = false, dy = 0, speed = 0, at = 0, lastY = 0;
    const start = (e: TouchEvent) => {
      const t = e.target as Element;
      from = e.touches.length === 1 && phone() && !t.closest(OWN) ? { x: e.touches[0].clientX, y: e.touches[0].clientY, head: !!t.closest('[data-sheet-head]'), top: p.scrollTop <= 0 && !scrolledInside(t, p) } : null;
      on = false; dy = 0; speed = 0; at = e.timeStamp; lastY = e.touches[0].clientY;
    };
    const move = (e: TouchEvent) => {
      if (!from) return;
      const { clientX: x, clientY: y } = e.touches[0];
      if (!on) {
        const ax = Math.abs(x - from.x), ay = y - from.y;
        if (ax < 7 && Math.abs(ay) < 7) return;
        if (ax > Math.abs(ay) || (!from.head && (ay < 0 || !from.top))) { from = null; return; }
        on = true; from.y = y; p.style.transition = 'none';
        // the box being typed in lets go, so the keyboard leaves with the sheet
        if (document.activeElement instanceof HTMLElement && p.contains(document.activeElement)) document.activeElement.blur();
      }
      if (e.cancelable) e.preventDefault();
      if (e.timeStamp > at) speed = 0.7 * ((y - lastY) / (e.timeStamp - at)) + 0.3 * speed;
      at = e.timeStamp; lastY = y;
      dy = y - from.y;
      if (dy < 0) dy /= 7;   // it gives a little upwards, and no more
      p.style.transform = `translateY(${dy}px)`;
      if (shade.current) shade.current.style.opacity = String(Math.max(0.15, 1 - Math.max(0, dy) / (p.offsetHeight * 1.1)));
    };
    const end = () => {
      if (!from || !on) { from = null; return; }
      from = null; on = false;
      if (dy > 120 || (dy > 24 && speed > 0.5)) {
        haptic('light');
        thrown.current = true;
        const left = p.offsetHeight + 40 - dy;
        p.style.transition = `transform ${Math.round(Math.min(260, Math.max(110, left / Math.max(speed, 1.6))))}ms cubic-bezier(.2,.6,.4,1)`;
        p.style.transform = 'translateY(calc(100% + 40px))';
        if (shade.current) { shade.current.style.transition = 'opacity .2s'; shade.current.style.opacity = '0'; }
        setTimeout(() => {
          close.current();
          // a sheet that can't be closed just now (something is being saved) comes back
          setTimeout(() => { if (isOpen.current && p.isConnected) { thrown.current = false; settle(); } }, 80);
        }, 200);
        return;
      }
      settle();
    };
    const settle = () => {
      p.style.transition = 'transform .34s cubic-bezier(.2,.9,.25,1)';
      p.style.transform = '';
      if (shade.current) { shade.current.style.transition = 'opacity .25s'; shade.current.style.opacity = ''; }
      setTimeout(() => { if (!on) p.style.transition = ''; }, 360);
    };
    p.addEventListener('touchstart', start, { passive: true });
    p.addEventListener('touchmove', move, { passive: false });
    p.addEventListener('touchend', end);
    p.addEventListener('touchcancel', end);
    return () => {
      p.removeEventListener('touchstart', start); p.removeEventListener('touchmove', move);
      p.removeEventListener('touchend', end); p.removeEventListener('touchcancel', end);
      panel.current = null;
    };
  }, []);

  if (!shown) return null;
  const now = last.current;
  return (
    <div data-sheet={open ? '' : undefined} className={`px-safe-0 fixed inset-0 z-50 flex items-end justify-center sm:items-center ${open ? '' : 'pointer-events-none'}`} onClick={onClose}>
      <div ref={shade} className="sheet-shade absolute inset-0 bg-black/60 backdrop-blur-[6px]" />
      <div ref={grab} role="dialog" aria-modal="true" tabIndex={-1}
        {...(typeof now.title === 'string' ? { 'aria-label': words(now.title) } : now.title ? { 'aria-labelledby': titleId } : {})}
        className={`sheet-panel relative w-full overflow-y-auto outline-none overscroll-contain border border-white/[.12] bg-gradient-to-b from-[#17223d] to-rink shadow-[0_-10px_60px_-10px_rgba(0,0,0,.85),inset_0_1px_0_rgba(255,255,255,.09)] ${now.wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div data-sheet-head className="sticky top-0 z-10 flex min-h-[60px] items-center justify-between gap-3 border-b border-white/[.07] bg-[#17223d]/88 pb-2.5 pl-5 pr-3 pt-4 backdrop-blur-xl">
          <div aria-hidden className="absolute left-1/2 top-[7px] h-[5px] w-9 -translate-x-1/2 rounded-full bg-white/25 sm:hidden" />
          <h2 id={titleId} className="min-w-0 break-words text-[17px] font-bold leading-snug tracking-[-.01em]">{lead(now.title)}</h2>
          <button type="button" className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/[.09] text-slate-200 transition after:absolute after:-inset-2 after:content-[''] hover:bg-white/[.16] active:scale-90" onClick={onClose} aria-label="Close"><X size={17} strokeWidth={2.6} aria-hidden /></button>
        </div>
        <div className="p-4 pb-5">{now.children}</div>
      </div>
    </div>
  );
}

// a list inside the sheet that has been scrolled keeps the finger: only from its own top does a drag move the sheet
function scrolledInside(from: Element, stop: Element) {
  for (let el: Element | null = from; el && el !== stop; el = el.parentElement) if (el.scrollTop > 0) return true;
  return false;
}
