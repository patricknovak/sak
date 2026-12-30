// The game night on an iPhone's Lock Screen and in the Dynamic Island (docs/DEVELOPMENT.md §9.74): a Live Activity
// the store app starts when a game is on and the member has players in it, keeps fresh from the league's live room
// while the app is open, and ends with the final number. This file works the card's numbers out of the room's night
// (`nightState`, plain and tested) and talks to the app's own plugin (ios/App/App/LiveNightPlugin.swift). Nothing
// here runs on the website or on Android.
import { nativePlugin } from './nativePlugin';
import { useEffect, useSyncExternalStore } from 'react';
import { isNativeApp, nativePlatform } from './platform';
import { supabase } from './supabase';
import type { GlanceIn } from './glanceCalc';
import type { LeagueKind } from './pageOf';

import { nightState, type NightState } from './nightState';
import { bright } from './shades';
export { nightState, type NightState };


// which card a call is about: a phone can have a fantasy night and a pool's day up at once
type Which = { league: string; team: string; kind: LeagueKind; day: string };
type Plugin = {
  glance: (g: GlanceIn | Record<string, never>) => Promise<{ ok: boolean }>;
  available: () => Promise<{ ok: boolean }>;
  start: (o: Which & { color: string; route: string; state: NightState } & LockWords) => Promise<{ ok: boolean; id?: string; token?: string }>;
  update: (o: Which & { state: NightState }) => Promise<{ ok: boolean }>;
  end: (o: Partial<Which> & { state?: NightState; keep?: boolean }) => Promise<{ ok: boolean }>;
  startToken: () => Promise<{ token: string }>;
  addListener: {
    (name: 'token', fn: (e: Which & { token: string; id: string }) => void): Promise<unknown>;
    (name: 'startToken', fn: (e: { token: string }) => void): Promise<unknown>;
  };
};

export const lockNightHere = () => isNativeApp() && nativePlatform() === 'ios';
// a member can keep the night off their Lock Screen (Profile, in the app)
const OFF = 'sp-lock-night-off';
export const lockNightOn = () => { try { return localStorage.getItem(OFF) !== '1'; } catch { return true; } };
export function setLockNight(on: boolean) {
  try { if (on) localStorage.removeItem(OFF); else localStorage.setItem(OFF, '1'); } catch { /* private mode */ }
  // off is this phone's own choice: the member's other phones keep their cards, and Apple tells the server this one is gone
  if (on) signUp(); else letGo();
}

let loading: Promise<Plugin | null> | null = null;
export function plugin(): Promise<Plugin | null> {
  if (!lockNightHere()) return Promise.resolve(null);
  loading ??= nativePlugin<Plugin>('LiveNight', ['available', 'start', 'update', 'end', 'startToken', 'glance', 'addListener']);
  return loading;
}

// the card's few words (ios/App/Shared/NightActivity.swift), a fantasy night's and a pool's game day's
type LockWords = { pointsWord: string; rankWord: string; dayWord: string; liveWord: string; leftWord: string };
const WORDS: Record<LeagueKind, LockWords> = {
  fantasy: { pointsWord: 'points tonight', rankWord: 'tonight', dayWord: 'Tonight', liveWord: 'on the ice', leftWord: 'to play' },
  predict: { pointsWord: 'in the pool', rankWord: 'in the pool', dayWord: 'Today', liveWord: 'live', leftWord: 'to start' },
};
const PAGE: Record<LeagueKind, string> = { fantasy: '/scoreboard', predict: '/' };
export type LockNight = { league: number; day: string; kind: LeagueKind; name: string; team: string; color: string };

// The web names of the member's leagues (src/lib/poolShelf.ts reads them as the app opens): a tap on a card opens its own
// league, whichever one the app was left on.
const slugs = new Map<number, string>();
export const knowSlugs = (rows: { league_id: number; slug?: string | null }[]) => { for (const r of rows) if (r.slug) slugs.set(r.league_id, r.slug); };
const which = (a: LockNight): Which => ({ league: a.name, team: a.team, kind: a.kind, day: a.day });
const wording = (a: LockNight) => {
  const slug = slugs.get(a.league), page = PAGE[a.kind];
  return { league: a.name, team: a.team, color: bright(a.color), route: slug ? `/p/${slug}${page === '/' ? '' : page}` : page, ...WORDS[a.kind] };
};

// The card of the league that is open. Kept here and not in the hook, so a page that mounts the hook again (a pool's
// home, left and come back to) carries on with its card instead of starting a new one.
let card: { key: string; sent: string; ended: boolean; about: LockNight } | null = null;
const file = (token: string, day: string) => void supabase.rpc('live_activity_register', { p_token: token, p_day: day }).then(() => {}, () => {});
let listening = false; // one listener for the life of the page, for each new card's token

// ── the card that comes up by itself (§9.175) ──
// Apple has a token for each phone on which the server may start a card while the app is closed. It is handed to the
// database with the seat of the league that is open and the card's fixed words, on every opening, since the server leaves
// a phone alone that hasn't been heard from in a month.
let home: LockNight | null = null, starter = '', registered = '', byItself = false;
const told = new Set<() => void>();
const say = (yes: boolean) => { if (yes !== byItself) { byItself = yes; told.forEach((f) => f()); } };
// whether a card comes up by itself on this phone, for the switch's own words
export const useStartsItself = () => useSyncExternalStore((f) => { told.add(f); return () => { told.delete(f); }; }, () => byItself);

function signUp(had?: string) {
  const a = home;
  if (!a || !starter || !lockNightOn()) return;
  const args = { p_token: starter, p_card: wording(a), p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone, ...(had ? { p_had: had } : {}) };
  const json = JSON.stringify([a, args]);
  if (json === registered) return;
  registered = json;
  void supabase.rpc('live_start_register', args).then(({ data, error }) => { if (error) registered = ''; say(!error && data === true); }, () => { registered = ''; });
}

// the switch turned off, or signed out: no card stays up, and none comes up here any more
function letGo() {
  card = null; registered = ''; say(false);
  void plugin().then((p) => p?.end({ keep: false })).catch(() => {});
  if (starter) void supabase.rpc('live_start_forget', { p_token: starter }).then(() => {}, () => {});
}

// Mounted once, where the league that is open is known (src/lib/liveRoom.tsx). `undefined` while that isn't known yet,
// null once signed out.
export function useLockStart(about: LockNight | null | undefined) {
  const json = about === undefined ? undefined : JSON.stringify(about);
  useEffect(() => {
    if (json === undefined || !lockNightHere()) return;
    home = json === 'null' ? null : JSON.parse(json) as LockNight;
    void (async () => {
      const p = await plugin();
      if (!p) return;
      if (!starter) {
        // The token is asked for before anything listens for the next one. Where the app has no such piece, a method's
        // refusal is caught here, and a listener's can't be: Capacitor's promise for one never settles and leaves a
        // rejection of its own unhandled, which every page then counts as a fault. A token that comes before there is
        // a listener is kept for it by the app (retainUntilConsumed, LiveNightPlugin.swift).
        const first = await p.startToken().then((r) => r, () => null);
        if (first) {
          starter = first.token || starter;
          void p.addListener('startToken', (e) => { starter = e.token; if (home) signUp(); });
        }
      }
      if (home) signUp(); else letGo();
    })().catch(() => {});
  }, [json]);
}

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
          if (state.final) { cur.ended = true; await p.end({ ...which(about), state, keep: true }); } else await p.update({ ...which(about), state });
          return;
        }
        // a night that is already over when the app opens isn't put on the Lock Screen
        if (state.final || !(state.live + state.left)) return;
        if (!(await p.available()).ok) return;
        card = { key, sent: json, ended: false, about };
        // the token lets the server keep the card moving while the app is closed; it is filed under the league that is
        // open, so another league's card says nothing here
        if (!listening) {
          listening = true;
          await p.addListener('token', (e) => {
            const a = card?.about;
            if (!a || a.name !== e.league || a.team !== e.team || a.kind !== e.kind || a.day !== e.day) return;
            file(e.token, a.day);
          });
        }
        // up already, started by the server, it is taken over (LiveNightPlugin.swift)
        const r = await p.start({ ...wording(about), kind: about.kind, day: about.day, state });
        if (r.ok && r.token) file(r.token, about.day);
        if (!r.ok) card = null;
        // this phone has had tonight's: the server doesn't start another
        else if (home?.league === about.league) signUp(about.day);
      } catch { /* the Lock Screen is a nicety: the app carries on without it */ }
    })();
    return () => { alive = false; };
  }, [key, json]); // eslint-disable-line react-hooks/exhaustive-deps
}
