// A feed that stays on its newest message (28 December 2026, docs/DEVELOPMENT.md §9.159). It gets shorter when the keyboard
// opens or the box under it grows and taller when they go back, and what is in it grows a moment after it is drawn (a
// trade's card, a poll's votes, a photo). Through all of that the newest message stays at the foot until the reader moves up
// from there; reading further up, what stands at the foot of the screen stays there as the keyboard comes and goes.
// `list` is what scrolls, `inner` everything in it, `stick` whether it is on its foot, `opened` the id of the message that has
// something open under it: that is brought into sight, and nothing already in sight is moved from under the finger. `grew`
// is told once it has settled after any of that.
import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

export function useFoot(list: RefObject<HTMLElement | null>, inner: RefObject<HTMLElement | null>, stick: RefObject<boolean>, opened: string | null = null, grew?: () => void) {
  const last = useRef(0), now = useRef({ opened, grew });
  now.current = { opened, grew };
  useEffect(() => {
    const el = list.current, all = inner.current;
    if (!el || !all || typeof ResizeObserver === 'undefined') return;
    let was = el.clientHeight;
    const ro = new ResizeObserver(() => {
      const d = was - el.clientHeight;
      was = el.clientHeight;
      if (stick.current) { if (d || !now.current.opened) el.scrollTop = el.scrollHeight; }
      else if (d) el.scrollTop += d;
      now.current.grew?.();
    });
    ro.observe(el);
    ro.observe(all);
    return () => ro.disconnect();
  }, [list, inner, stick]);
  useLayoutEffect(() => {
    const el = list.current, at = opened ? document.getElementById(opened) : null;
    if (!el || !at) return;
    const under = at.getBoundingClientRect().bottom + 10 - el.getBoundingClientRect().bottom;
    if (under > 0) el.scrollTop += under;
  }, [opened, list]);
  // For the feed's onScroll: whether it is on its foot now. Only a move up lets go of it: a card that grew since the last
  // look is not the reader going anywhere.
  return useCallback((el: HTMLElement) => {
    const up = el.scrollTop < last.current, at = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    last.current = el.scrollTop;
    if (at) stick.current = true; else if (up) stick.current = false;
    return at;
  }, [stick]);
}
