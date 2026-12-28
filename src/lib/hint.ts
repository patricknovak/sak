import { useEffect, useState } from 'react';

// The hint in an empty box: the longest of these that the box shows whole. A hint can't wrap, so in a box that shares its row
// with three buttons, on a small phone or in the chat beside a page, it stopped halfway through the voice's name.
//   const [box, setBox] = useState<HTMLTextAreaElement | null>(null);
//   <textarea ref={setBox} placeholder={useHint(box, ['Post, or ask Super Pools…', 'Post, or ask…', 'Post…'])} />
let pen: CanvasRenderingContext2D | null = null;
function wide(text: string, font: string) {
  pen ??= document.createElement('canvas').getContext('2d');
  if (!pen) return 0;
  pen.font = font;
  return pen.measureText(text).width;
}

export function useHint(box: HTMLElement | null, says: string[]): string {
  const [room, setRoom] = useState<{ px: number; font: string } | null>(null);
  useEffect(() => {
    if (!box || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const s = getComputedStyle(box), px = box.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      setRoom((was) => (was && was.px === px && was.font === font ? was : { px, font }));
    });
    ro.observe(box);
    return () => ro.disconnect();
  }, [box]);
  return room ? says.find((t) => wide(t, room.font) <= room.px) ?? says[says.length - 1] : says[0];
}
