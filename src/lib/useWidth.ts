// a chart is drawn at the width it has, so a date is the same size to read on a phone as on a wide screen (scaled down
// from one drawing, an iPhone's words came out five points high)
import { useLayoutEffect, useState } from 'react';

export function useWidth() {
  const [el, ref] = useState<HTMLDivElement | null>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    if (!el) return;
    const read = () => setW(Math.round(el.clientWidth));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [ref, w || 640] as const;
}
