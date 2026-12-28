// A box as tall as the words in it, so a long message or question is read whole while it is written (28 December 2026,
// docs/DEVELOPMENT.md §9.159). A browser that can't size a box to its words (Safari before 26.2) goes by the count: `across`
// is about how many letters fit on a line. How tall it may get is the caller's `max-h`, and past that it scrolls.
import type { ComponentProps } from 'react';

export function Grow({ across = 30, value, className = '', ...rest }: Omit<ComponentProps<'textarea'>, 'value' | 'rows'> & { value: string; across?: number }) {
  const lines = value.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / across)), 0);
  return <textarea {...rest} value={value} rows={Math.min(6, lines)} className={`field-sizing-content resize-none ${className}`} />;
}
