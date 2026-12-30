// The crests of ours (src/lib/crest.ts), fetched the first time one is needed (27 December 2026, docs/DEVELOPMENT.md
// §9.144). A page draws the clubs' own logos and may never need them; the store app, which has to open with no signal
// too, loads them before its first page.
import { useEffect, useSyncExternalStore } from 'react';

type Art = typeof import('./crest');
let art: Art | null = null;
let asked: Promise<void> | null = null;
const waiting = new Set<() => void>();
const wait = (f: () => void) => { waiting.add(f); return () => { waiting.delete(f); }; };

export const loadCrests = () => (asked ??= import('./crest').then((m) => { art = m; waiting.forEach((f) => f()); }, () => { asked = null; }));

// the drawing code, or null while it's on its way (`want` false never asks for it)
export function useCrests(want: boolean): Art | null {
  const a = useSyncExternalStore(wait, () => art, () => null);
  useEffect(() => { if (want && !a) void loadCrests(); }, [want, a]);
  return want ? a : null;
}
