// The Home Screen and Lock Screen widget's numbers (the iPhone app only, docs/DEVELOPMENT.md §9.77): where the member
// stands in the league or pool on screen, and the next thing with a time on it. The site hands them to the app each
// time they change (ios/App/Shared/Glance.swift keeps them where the widget can read), and the widget counts down by
// itself. The working out is in glanceCalc.ts.
import { useEffect } from 'react';
import { lockNightHere, plugin } from './liveNight';
import type { GlanceIn } from './glanceCalc';

export type { GlanceIn };
export { fantasyGlance, poolGlance, ordinal } from './glanceCalc';

let last = '';
// null clears the widget (signed out)
export function sendGlance(g: GlanceIn | null) {
  if (!lockNightHere()) return;
  const json = JSON.stringify(g);
  if (json === last) return;
  last = json;
  void plugin().then((p) => p?.glance(g ?? {})).catch(() => {});
}

export function useGlance(g: GlanceIn | null | undefined) {
  const json = g === undefined ? undefined : JSON.stringify(g);
  // undefined: not known yet, leave the widget as it is
  useEffect(() => { if (json !== undefined) sendGlance(g ?? null); }, [json]); // eslint-disable-line react-hooks/exhaustive-deps
}
