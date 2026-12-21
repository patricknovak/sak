import { useEffect, useState } from 'react';

// Whether the screen matches a media query right now, kept true as it turns or is resized. For a layout that should
// exist only on a screen with room for it (a column that reads from the server, say), where hiding it with CSS would
// still load and run it on a phone.
export function useMedia(query: string) {
  const [on, setOn] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const change = () => setOn(m.matches);
    change();
    m.addEventListener('change', change);
    return () => m.removeEventListener('change', change);
  }, [query]);
  return on;
}

// room for a second column beside a page: an iPad Pro on its side, a laptop, a desktop (docs/DEVELOPMENT.md §9.100)
export const ROOMY = '(min-width: 1340px)';
