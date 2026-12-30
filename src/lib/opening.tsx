// The opening (29 December 2026, docs/DEVELOPMENT.md §9.167): the mark index.html draws before any of the site's files are here
// stays over the page until the app has something to show, and then it goes, in the same breath. The app drew an opening
// screen of its own in its place until then, a little higher in Safari, and the mark jumped.
import { useLayoutEffect } from 'react';

const launch = () => document.getElementById('launch');
let waits = 0;
const go = () => { if (!waits) launch()?.remove(); };

// drawn for as long as there is nothing to show yet
export function Opening() {
  useLayoutEffect(() => { waits++; return () => { waits--; queueMicrotask(go); }; }, []);
  return null;
}

// beside the app, outside whatever may fail: what stands there is the page, or the screen that says what went wrong
export function Opened() {
  useLayoutEffect(() => {
    launch()?.setAttribute('data-up', ''); // the app is here: what is waited for now is the league, and index.html leaves the page alone
    queueMicrotask(go);
  }, []);
  return null;
}
