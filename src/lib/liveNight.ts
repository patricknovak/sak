// The game night on an iPhone's Lock Screen and in the Dynamic Island (docs/DEVELOPMENT.md §9.74): a Live Activity
// the store app starts when a game is on and the member has players in it, keeps fresh from the league's live room
// while the app is open, and ends with the final number. This file works the card's numbers out of the room's night
// (`nightState`, plain and tested) and talks to the app's own plugin (ios/App/App/LiveNightPlugin.swift). Nothing
// here runs on the website or on Android.
import { nativePlugin } from './nativePlugin';
import { useEffect } from 'react';
import { isNativeApp, nativePlatform } from './platform';
import { supabase } from './supabase';
import type { GlanceIn } from './glanceCalc';

import { nightState, type NightState } from './nightState';
import { bright } from './shades';
export { nightState, type NightState };


type Plugin = {
  glance: (g: GlanceIn | Record<string, never>) => Promise<{ ok: boolean }>;
  available: () => Promise<{ ok: boolean }>;
  start: (o: { league: string; team: string; color: string; route: string; state: NightState } & Partial<LockWords>) => Promise<{ ok: boolean; id?: string }>;
  update: (o: { state: NightState }) => Promise<{ ok: boolean }>;
  end: (o: { state?: NightState; keep?: boolean }) => Promise<{ ok: boolean }>;
  addListener: (name: 'token', fn: (e: { token: string; id: string }) => void) => Promise<unknown>;
};

export const lockNightHere = () => isNativeApp() && nativePlatform() === 'ios';
// a member can keep the night off their Lock Screen (Profile, in the app)
const OFF = 'sp-lock-night-off';
export const lockNightOn = () => { try { return localStorage.getItem(OFF) !== '1'; } catch { return true; } };
export function setLockNight(on: boolean) {
  try { if (on) localStorage.removeItem(OFF); else localStorage.setItem(OFF, '1'); } catch { /* private mode */ }
  if (on) return;
  card = null;
  void plugin().then((p) => p?.end({ keep: false })).catch(() => {});
  // and the server stops sending to the card (the call answers an error until migration 399 is live)
  void supabase.rpc('live_activity_stop').then(() => {}, () => {});
}

let loading: Promise<Plugin | null> | null = null;
export function plugin(): Promise<Plugin | null> {
  if (!lockNightHere()) return Promise.resolve(null);
  loading ??= nativePlugin<Plugin>('LiveNight', ['available', 'start', 'update', 'end', 'glance', 'addListener']);
  return loading;
}

// one listener for the life of the app, registering each new card's token for the night it was started for
let listening = false, tokenDay = '';

// the card's few words (ios/App/Shared/NightActivity.swift); left out, they are a fantasy night's
export type LockWords = { pointsWord: string; rankWord: string; dayWord: string; liveWord: string; leftWord: string };
export type LockNight = { league: number; day: string; name: string; team: string; color: string; route: string; words?: LockWords };

// The one card the phone holds (starting another ends the one before, LiveNightPlugin.swift). Kept here and not in
// the hook, so a page that mounts the hook again (a pool's home, left and come back to) carries on with its card
// instead of starting a new one.
let card: { key: string; sent: string; ended: boolean } | null = null;

// Mounted by the live room (a fantasy night) and by a pool's home (its game day, §9.83). `state` is null while there is nothing to show (no room, no starters); the card
// already on the Lock Screen stays as it is then, and goes stale by itself if the app never comes back.
export function useLockNight(about: LockNight | null, state: NightState | null) {
  const key = about ? `${about.league}:${about.day}` : '';
  const json = state ? JSON.stringify(state) : '';
  useEffect(() => {
    if (!about || !state || !lockNightHere() || !lockNightOn()) return;
    let alive = true;
    void (async () => {
      const p = await plugin();
      if (!p || !alive) return;
      try {
        const cur = card;
        if (cur?.key === key) {
          if (cur.ended || cur.sent === json) return;
          cur.sent = json;
          if (state.final) { cur.ended = true; await p.end({ state, keep: true }); } else await p.update({ state });
          return;
        }
        // a night that is already over when the app opens isn't put on the Lock Screen
        if (state.final || !(state.live + state.left)) return;
        if (!(await p.available()).ok) return;
        card = { key, sent: json, ended: false };
        // the token lets the server keep the card moving while the app is closed
        tokenDay = about.day;
        if (!listening) {
          listening = true;
          await p.addListener('token', (e) => {
            void supabase.rpc('live_activity_register', { p_token: e.token, p_day: tokenDay }).then(() => {}, () => {});
          });
        }
        const r = await p.start({ league: about.name, team: about.team, color: bright(about.color), route: about.route, state, ...(about.words ?? {}) });
        if (!r.ok) card = null;
      } catch { /* the Lock Screen is a nicety: the app carries on without it */ }
    })();
    return () => { alive = false; };
  }, [key, json]); // eslint-disable-line react-hooks/exhaustive-deps
}
