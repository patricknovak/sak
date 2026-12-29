// The phone's keyboard, as the pages see it (28 December 2026, docs/DEVELOPMENT.md §9.144 and §9.159). While it is up <html>
// carries data-typing (the dock steps aside, src/index.css) and --kb, how much of the page it covers: the chat column and
// an open sheet end above it.
//  - In the iPhone app the keyboard slides over the page and never pushes it (capacitor.config.ts, resize 'none'), so the
//    top bar stays put and the page moves along with the keyboard. Before this the page was shoved up, the top bar left
//    the screen and the dock sat between the words and the keys.
//  - A phone's browser shows the box by sliding the whole page up, and the top bar and the head of the chat went off the
//    screen with it. The chat and a sheet make the room themselves, as in the app, and the page is put back where it was; a
//    box anywhere else is the browser's to show, unless it leaves it behind the keys. On Android, in the app and out of it,
//    the page is made shorter instead and nothing is covered.
import { isNativeApp, nativePlatform } from './platform';

const NOT_TYPED = /^(checkbox|radio|range|button|submit|reset|file|color|image|hidden)$/;
const typedIn = (el: Element | null): el is HTMLElement => el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !NOT_TYPED.test(el.type))
  || (el instanceof HTMLElement && el.isContentEditable);
const inSheet = (el: Element) => !!el.closest('[data-sheet]');
// the chat's own boxes: its column ends above the keys, so they are in sight as they are. A sheet over the chat is a sheet
const inChat = (el: Element) => !!el.closest('[data-chat]') && !inSheet(el);

function tell(up: boolean, covers: number) {
  const root = document.documentElement;
  root.toggleAttribute('data-typing', up);
  root.style.setProperty('--kb', `${up ? Math.round(covers) : 0}px`);
}

// the box being typed in is brought into view when the keyboard has just covered it, and again once the sheet it is in has
// got shorter; `seen` is how far down the screen can still be seen
function reveal(seen: number) {
  const el = document.activeElement;
  if (!typedIn(el) || inChat(el)) return;
  const look = () => { if (document.activeElement === el && el.getBoundingClientRect().bottom > seen - 16) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  requestAnimationFrame(look);
  if (inSheet(el)) setTimeout(look, 300);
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

// What stands round a box somebody is writing in (Send, the names it offers, the row that says who will read it) is pressed
// with the cursor left where it is: an iPhone puts its keys away the moment a box loses the cursor, and in a chat they went
// down after every message and had to be called up again for the next one (§9.165). It goes on `onMouseDown` of what holds
// them all; the button's own click comes as ever.
export const keepsCursor = (e: { target: EventTarget | null; preventDefault: () => void }) => {
  if (!(e.target instanceof Element && e.target.closest('input, textarea, select'))) e.preventDefault();
};

// An iPhone guesses the rest of the word being typed and draws it in grey after the letters. When the page empties the box with
// the guess still up (a message sent on a word it had an idea about), the grey letters stay, over the hint, until the next
// key (seen in Safari 27.2, §9.165). A letter typed and taken back clears them, so the page types a space and takes it back.
const guesses = () => typeof CSS !== 'undefined' && CSS.supports('-webkit-touch-callout', 'none');
export function clearGuess(box: HTMLTextAreaElement) {
  if (!guesses() || document.activeElement !== box) return;
  requestAnimationFrame(() => {
    if (box.value) return;   // the next message has been begun, which clears them too
    box.value = ' ';
    requestAnimationFrame(() => { if (box.value === ' ') box.value = ''; });
  });
}

let started = false;
export function startKeyboard() {
  if (started || typeof window === 'undefined') return;
  started = true;
  if (isNativeApp() && nativePlatform() === 'ios') {
    void import('@capacitor/keyboard').then(({ Keyboard }) => {
      const none = () => undefined;
      Keyboard.addListener('keyboardWillShow', ({ keyboardHeight }) => { tell(keyboardHeight > 0, keyboardHeight); if (keyboardHeight > 0) reveal(innerHeight - keyboardHeight); }).catch(none);
      Keyboard.addListener('keyboardWillHide', () => tell(false, 0)).catch(none);
    }).catch(() => undefined);
    putAway();
    return;
  }
  const vv = window.visualViewport;
  if (!vv || !window.matchMedia('(pointer: coarse)').matches) return;
  // Chrome and Firefox on Android make the page shorter when they are asked to, which does all of this for them. Safari was
  // taught to in iOS 27.3 and leaves the box behind its keys (https://bugs.webkit.org/show_bug.cgi?id=259770): it isn't asked
  const page = document.querySelector<HTMLMetaElement>('meta[name=viewport]');
  if (page && !isNativeApp() && /Android/.test(navigator.userAgent)) page.content += ', interactive-widget=resizes-content';
  inBrowser(vv);
}

function inBrowser(vv: VisualViewport) {
  // A whole page by the measure the chat's column and a sheet are sized by. Safari's innerHeight can't be asked: while its
  // keys slide up it says the page has got shorter with them, a second later that it hasn't, and nothing says it changed.
  const ruler = document.createElement('div');
  ruler.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100dvh;visibility:hidden;pointer-events:none';
  document.body.append(ruler);
  let wide = 0, tall = 0;          // the screen with no keys on it
  let was = false, rest = 0;       // whether they were up at the last look, and where the page stood before
  let under: { y: number; at: string; left: number } | null = null;   // the page under a sheet that is typed in: where it stood, which one it is, and where the keys left it
  let sure = 0;                    // until when the page is put back without asking whether the box is in sight
  let finger = false, asked = false;
  let looks: number[] = [], late = 0;

  const read = () => {
    const now = vv.height * vv.scale, across = Math.round(vv.width * vv.scale);
    if (across !== wide) { wide = across; tall = now; }   // the phone was turned
    tall = Math.max(tall, now);
    const el = document.activeElement, up = typedIn(el) && Math.max(tall, ruler.offsetHeight) - now > 120;
    const covers = up && (inChat(el) || inSheet(el)) ? Math.max(0, ruler.offsetHeight - now) : 0;
    if (up !== was) { was = up; sure = performance.now() + 800; }
    tell(up, covers);
    if (up && covers) putBack(el, now);
    if (up && inSheet(el)) under = { y: under?.y ?? rest, at: under?.at ?? location.href, left: window.scrollY };
    else if (under && ruler.offsetHeight - now < 60) {
      // the keys are gone, whether or not the sheet is: the page goes back, unless something in the sheet led elsewhere
      if (under.at === location.href && Math.abs(window.scrollY - under.left) < 2) window.scrollTo(0, under.y);
      under = null;
    }
  };
  // The browser has slid the page up. The box is in sight without that, above the keys, so the page goes back; not under a
  // finger, not while somebody has zoomed in to read, and not if the box would be lost by it. A sheet has no place on the
  // page. It stands in the browser's window on it, and Safari moves that window too when it brings a box that is high on the
  // screen down to the middle: a sheet is in sight when what is seen starts where the window does, and the page under it goes
  // back to its place once the keys are gone.
  const putBack = (el: Element, now: number) => {
    const to = inSheet(el) ? window.scrollY - vv.offsetTop : rest, by = window.scrollY - to;
    if (finger || vv.scale > 1.02 || Math.abs(by) < 1) return;
    if (performance.now() < sure || el.getBoundingClientRect().bottom + by <= now) window.scrollTo(0, to);
  };
  // Safari offers a strong password in a panel of its own over the keys, and when it is turned down the page goes back to where
  // it was with the box left behind them. By now the browser has had its time to show it, so the page does.
  const behind = () => {
    const el = document.activeElement, now = vv.height * vv.scale;
    if (!was || finger || vv.scale > 1.02 || !typedIn(el) || inChat(el) || inSheet(el)) return;
    const { top, bottom } = el.getBoundingClientRect();
    if (Math.min(bottom, top + 44) > now) window.scrollTo(0, window.scrollY + (top + Math.min(bottom, top + 44) - now) / 2);
  };
  // the keys, the browser's own slide and the column's all take their time, so it is looked at until they have settled
  const look = () => {
    looks.forEach((t) => clearTimeout(t));
    looks = [120, 350, 700].map((ms) => window.setTimeout(read, ms));
    read();
  };
  vv.addEventListener('resize', () => {
    look();
    if (was && document.activeElement && inSheet(document.activeElement)) reveal(vv.height * vv.scale);
    clearTimeout(late);
    late = window.setTimeout(behind, 900);
  });
  vv.addEventListener('scroll', () => {
    if (!was || asked) return;
    asked = true;
    requestAnimationFrame(() => { asked = false; read(); });
  });
  document.addEventListener('focusin', () => {
    if (!was) rest = window.scrollY - vv.offsetTop;
    sure = performance.now() + 800;
    look();
  });
  document.addEventListener('focusout', () => { setTimeout(read, 80); });
  document.addEventListener('touchstart', () => { finger = true; }, { passive: true });
  for (const over of ['touchend', 'touchcancel'] as const) document.addEventListener(over, (e) => { finger = e.touches.length > 0; if (was && !finger) look(); }, { passive: true });
}
