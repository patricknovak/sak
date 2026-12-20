// When a Lock Screen card is sent an update, and how urgently (liveActivity.ts). No imports beyond the type, so the
// test can load it.
import type { NightState } from './nightState.ts';

// what makes an update worth waking the phone for at once: the number, the place, or the night ending
export const loudChange = (was: NightState | null, now: NightState) =>
  !was || was.points !== now.points || was.rank !== now.rank || was.final !== now.final;

// nothing on the card changed (field by field: the database hands `last` back with its keys in its own order)
export const sameNight = (was: NightState | null, now: NightState) =>
  !!was && (Object.keys(now) as (keyof NightState)[]).every((k) => was[k] === now[k]);
