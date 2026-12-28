// The page that has just opened, said aloud (28 December 2026, docs/DEVELOPMENT.md §9.151). A tap in the app changes the page
// without loading one, so a phone reading the screen (VoiceOver, TalkBack) said nothing and went on from where it was. The
// new page's own title goes into a line only a reader hears; and where the thing that was tapped left with the old page,
// the place to read from, and a keyboard's next Tab, moves to the top of the new one.
import { useEffect, useRef, useState } from 'react';

export function PageSaid({ path }: { path: string }) {
  const [said, setSaid] = useState('');
  const opened = useRef<string | null>(path);
  useEffect(() => {
    if (opened.current === path) return;   // the page the app opened on is read by itself
    opened.current = null;
    setSaid('');
    // a page is fetched the first time it is opened, so its title can be a moment behind the address
    let tries = 0;
    const t = setInterval(() => {
      const title = document.querySelector('main h1')?.textContent?.trim();
      if (!title && ++tries < 20) return;
      clearInterval(t);
      setSaid(title || document.title);
      if (!document.activeElement || document.activeElement === document.body) document.querySelector('main')?.focus({ preventScroll: true });
    }, 100);
    return () => clearInterval(t);
  }, [path]);
  return <div role="status" className="sr-only">{said}</div>;
}
