// A chart you read by sliding a finger along it (28 December 2026, docs/DEVELOPMENT.md §9.151): a club's hundred seasons, a
// player's games, the points race. Slide and the step under the finger is the one read out, each with the light tick a
// wheel gives; a tap reads one; up and down still scrolls the page, and a scroll that starts on the chart reads nothing. A
// mouse reads as it passes over. To VoiceOver and a keyboard the chart is one slider that says each step in words, rather
// than forty-seven buttons 5 points wide.
import { useRef, type PointerEvent, type ReactNode } from 'react';
import { hapticTick } from '../lib/native';

interface Props {
  n: number;
  at: number | null;                    // the step being read, none until somebody reads
  onAt: (i: number | null) => void;
  label: string;                        // what the chart is
  say: (i: number) => string;           // one step in words
  where?: (share: number) => number;    // the step at a share of the width, for a chart with margins
  keep?: boolean;                       // a card under the chart shows what was read, so it stays read when the finger lifts
  className?: string;
  children: ReactNode;
}

export function Scrub({ n, at, onAt, label, say, where, keep, className = '', children }: Props) {
  const from = useRef<{ x: number; y: number; reading: boolean } | null>(null);
  const to = (i: number) => {
    const next = Math.max(0, Math.min(n - 1, i));
    if (next !== at) { onAt(next); hapticTick(); }
  };
  const read = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), share = (e.clientX - r.left) / r.width;
    to(where ? where(share) : Math.floor(share * n));
  };
  const lift = () => { if (from.current?.reading && !keep) onAt(null); from.current = null; };
  const shown = at ?? n - 1;
  return (
    <div role="slider" tabIndex={0} aria-label={label} aria-orientation="horizontal" aria-valuemin={1} aria-valuemax={n} aria-valuenow={shown + 1} aria-valuetext={say(shown)}
      className={`cursor-pointer touch-pan-y select-none [-webkit-touch-callout:none] ${className}`}
      onPointerDown={(e) => { if (e.pointerType === 'mouse') read(e); else from.current = { x: e.clientX, y: e.clientY, reading: false }; }}
      onPointerMove={(e) => {
        if (e.pointerType === 'mouse') { read(e); return; }
        const f = from.current;
        if (!f) return;
        const dx = Math.abs(e.clientX - f.x);
        if (!f.reading && dx > 6 && dx > Math.abs(e.clientY - f.y)) f.reading = true;
        if (f.reading) read(e);
      }}
      onPointerUp={(e) => { const f = from.current; if (f && !f.reading && Math.hypot(e.clientX - f.x, e.clientY - f.y) < 10) read(e); lift(); }}
      onPointerCancel={lift}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse' && !keep) onAt(null); }}
      onBlur={() => { if (!keep) onAt(null); }}
      onKeyDown={(e) => {
        const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10, Home: -n, End: n }[e.key];
        if (step === undefined) return;
        e.preventDefault(); to(shown + step);
      }}>
      {children}
    </div>
  );
}
