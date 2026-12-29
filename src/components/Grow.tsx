// A box as tall as the words in it, so a long message or question is read whole while it is written (28 December 2026,
// docs/DEVELOPMENT.md §9.159). A browser that can't size a box to its words (Safari before 26.2) goes by the count: `across`
// is about how many letters fit on a line. How tall it may get is the caller's `max-h`, and past that it scrolls.
import { useImperativeHandle, useLayoutEffect, useRef, type ComponentProps } from 'react';
import { clearGuess } from '../lib/keyboard';

export function Grow({ across = 30, value, className = '', ref, onChange, ...rest }: Omit<ComponentProps<'textarea'>, 'value' | 'rows'> & { value: string; across?: number }) {
  const lines = value.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / across)), 0);
  const box = useRef<HTMLTextAreaElement>(null), typed = useRef(value);
  useImperativeHandle(ref, () => box.current!, []);
  // emptied by the page (a message sent), not by whoever is typing
  useLayoutEffect(() => {
    if (!value && typed.current && box.current) clearGuess(box.current);
    typed.current = value;
  }, [value]);
  return <textarea {...rest} ref={box} value={value} onChange={(e) => { typed.current = e.target.value; onChange?.(e); }} rows={Math.min(6, lines)} className={`field-sizing-content resize-none ${className}`} />;
}
