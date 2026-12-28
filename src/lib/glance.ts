// The Home Screen and Lock Screen widget's numbers (the store apps only, docs/DEVELOPMENT.md §9.77): where the member
// stands in the league or pool on screen, and the next thing with a time on it. The site hands them to the app each
// time they change (ios/App/Shared/Glance.swift keeps them where the widget can read), and the widget counts down by
// itself. On Android the same numbers, and the same address, go to its Home Screen widget (GlancePlugin.java,
// GlanceWidget.java). The working out is in glanceCalc.ts.
import { useEffect } from 'react';
import { lockNightHere, plugin } from './liveNight';
import { isNativeApp, nativePlatform } from './platform';
import { nativePlugin } from './nativePlugin';
import { rpc } from './supabase';
import type { GlanceIn } from './glanceCalc';

export type { GlanceIn };
export { fantasyGlance, poolGlance, poolUnit, ordinal } from './glanceCalc';

type Sender = { glance: (g: GlanceIn | Record<string, never>) => Promise<unknown> };
const android = () => isNativeApp() && nativePlatform() === 'android';
// where a widget is: the iPhone and iPad app, and Android's
export const glanceHere = () => lockNightHere() || android();
let droid: Promise<Sender | null> | null = null;
const sender = (): Promise<Sender | null> => {
  if (!android()) return plugin();
  droid ??= nativePlugin<Sender>('Glance', ['glance']);
  return droid;
};

// The seat's own address (migration 403, glance_link): with it the widget reads its numbers by itself, so it is right
// even when the app hasn't been open since yesterday. Asked once per league a visit; until the database has it, or
// when it can't be reached, the widget goes on drawing what the app last handed over.
const feeds = new Map<number, Promise<string | null>>();
const feedFor = (leagueId: number): Promise<string | null> => {
  let f = feeds.get(leagueId);
  if (!f) {
    f = rpc<string>('glance_link').then((t) => (typeof t === 'string' && /^[0-9a-f]{64}$/.test(t) ? t : null), () => null);
    feeds.set(leagueId, f);
  }
  return f;
};

let last = '';
// null clears the widget (signed out)
export function sendGlance(g: GlanceIn | null, leagueId?: number | null) {
  if (!glanceHere()) return;
  const json = JSON.stringify(g);
  if (json === last) return;
  last = json;
  if (!g) feeds.clear();
  // both phones' widgets read the address between visits (Android's since §9.104)
  const feed = g && leagueId ? feedFor(leagueId) : Promise.resolve(null);
  void Promise.all([sender(), feed]).then(([p, token]) => {
    // a later write may have overtaken this one while the address was being asked for
    if (json !== last) return;
    return p?.glance(g ? (token ? { ...g, feed: token } : g) : {});
  }).catch(() => {});
}

// `leagueId`: the league these numbers are about, whose seat's address goes with them
export function useGlance(g: GlanceIn | null | undefined, leagueId?: number | null) {
  const json = g === undefined ? undefined : JSON.stringify(g);
  // undefined: not known yet, leave the widget as it is
  useEffect(() => { if (json !== undefined) sendGlance(g ?? null, leagueId); }, [json, leagueId]); // eslint-disable-line react-hooks/exhaustive-deps
}
