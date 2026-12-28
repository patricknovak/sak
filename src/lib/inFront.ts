// What stands in front of the page now, the last one opened on top: a sheet, the finder, a photo from the chat. One list,
// so the one in front is the one that goes, whichever way a person says it: Escape on a keyboard, or Android's Back, which
// turned the page behind an open sheet and on Home left the app from under it. And when the address moves from outside, an
// alert tapped or the browser's Back, all of it goes: the page used to change where nobody could see it (28 December 2026,
// docs/DEVELOPMENT.md §9.151). The app's own links (React Router's) say nothing here: whoever follows one closes what it
// was in, as before.
export interface Front { close: () => void }

const stack: Front[] = [];
const page = () => location.hash.split('?')[0];
let over = '';
const moved = () => { if (page() !== over) for (const f of [...stack].reverse()) f.close(); };

/** Puts something in front of the page. What it answers takes it away again. Called from a layout effect, so it is in the list
 *  from the moment it is drawn. */
export function bringFront(f: Front) {
  if (!stack.length) { over = page(); window.addEventListener('popstate', moved); }
  stack.push(f);
  return () => {
    const i = stack.indexOf(f);
    if (i >= 0) stack.splice(i, 1);
    if (!stack.length) window.removeEventListener('popstate', moved);
  };
}

export const inFront = (f: Front) => stack[stack.length - 1] === f;
export const anyInFront = () => stack.length > 0;

/** Closes what is in front, and says whether anything was. */
export function closeFront() {
  const f = stack[stack.length - 1];
  f?.close();
  return !!f;
}
