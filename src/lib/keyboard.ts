// The phone's keyboard, as the pages see it (28 December 2026, docs/DEVELOPMENT.md §9.144). While it is up <html> carries
// data-typing (the dock steps aside, src/index.css) and --kb, how much of the page it covers: the chat column and an open
// sheet end above it.
//  - In the iPhone app the keyboard slides over the page and never pushes it (capacitor.config.ts, resize 'none'), so the
//    top bar stays put and the page moves along with the keyboard. Before this the page was shoved up, the top bar left
//    the screen and the dock sat between the words and the keys.
//  - In a phone's browser, and in the Android app, the browser makes room itself; the page is only told that it has.
import { isNativeApp, nativePlatform } from './platform';

const NOT_TYPED = /^(checkbox|radio|range|button|submit|reset|file|color|image|hidden)$/;
const typedIn = (el: Element | null): el is HTMLElement => el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !NOT_TYPED.test(el.type))
  || (el instanceof HTMLElement && el.isContentEditable);
const inChat = (el: Element | null) => !!el?.closest('[data-chat]');

function tell(up: boolean, covers: number) {
  const root = document.documentElement;
  root.toggleAttribute('data-typing', up);
  root.style.setProperty('--kb', `${up ? Math.round(covers) : 0}px`);
}

// the box being typed in is brought into view when the keyboard has just covered it (the chat's own sits on its foot)
function reveal(covers: number) {
  const el = document.activeElement;
  if (!typedIn(el) || inChat(el)) return;
  requestAnimationFrame(() => { if (el.getBoundingClientRect().bottom > innerHeight - covers - 16) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); });
}

// Over the iPhone's keys in the app there is no bar with a Done on it, so the page puts the keyboard away as other apps
// do: a tap on nothing in particular, or a list pulled down. A tap on something that answers one (Send, a tab, another
// box) is left to it.
const ANSWERS = 'input, textarea, select, button, a, label, summary, [role="button"], [role="switch"], [role="tab"], [role="option"], [contenteditable="true"]';
function putAway() {
  let from: { x: number; y: number } | null = null;
  const typing = () => { const el = document.activeElement; return typedIn(el) ? el : null; };
  document.addEventListener('touchstart', (e) => {
    const on = e.target instanceof Element ? e.target : null;
    // a drag that starts in the box being typed in moves its own words
    from = e.touches.length === 1 && typing() && !typing()!.contains(on) ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    const t = e.touches[0];
    if (from && t.clientY - from.y > 70 && Math.abs(t.clientX - from.x) < 60) { from = null; typing()?.blur(); }
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    const t = e.changedTouches[0], still = !!from && Math.hypot(t.clientX - from.x, t.clientY - from.y) < 10;
    from = null;
    if (still && e.target instanceof Element && !e.target.closest(ANSWERS)) typing()?.blur();
  }, { passive: true });
}

let started = false;
export function startKeyboard() {
  if (started || typeof window === 'undefined') return;
  started = true;
  if (isNativeApp() && nativePlatform() === 'ios') {
    void import('@capacitor/keyboard').then(({ Keyboard }) => {
      const none = () => undefined;
      Keyboard.addListener('keyboardWillShow', ({ keyboardHeight }) => { tell(keyboardHeight > 0, keyboardHeight); if (keyboardHeight > 0) reveal(keyboardHeight); }).catch(none);
      Keyboard.addListener('keyboardWillHide', () => tell(false, 0)).catch(none);
    }).catch(() => undefined);
    putAway();
    return;
  }
  const vv = window.visualViewport;
  if (!vv || !window.matchMedia('(pointer: coarse)').matches) return;
  let wide = innerWidth, tall = vv.height * vv.scale;
  const read = () => {
    const now = vv.height * vv.scale;
    if (innerWidth !== wide) { wide = innerWidth; tall = now; }   // the phone was turned
    tall = Math.max(tall, now);
    const el = document.activeElement, up = typedIn(el) && tall - now > 120;
    // a browser that leaves the page its full height behind the keyboard would slide the chat's head off the screen to
    // show the composer; the column is made to end above the keys instead, and the page put back
    const covers = up && inChat(el) ? Math.max(0, innerHeight - now) : 0;
    tell(up, covers);
    if (covers) window.scrollTo(0, 0);
  };
  vv.addEventListener('resize', read);
  document.addEventListener('focusout', () => { setTimeout(read, 80); });
}
