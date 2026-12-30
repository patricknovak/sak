// When a Lock Screen card is sent an update, and how urgently (liveActivity.ts). No imports beyond the type, so the
// test can load it.
import type { NightState } from './nightState.ts';

// what makes an update worth waking the phone for at once: the number, the place, or the night ending
export const loudChange = (was: NightState | null, now: NightState) =>
  !was || was.points !== now.points || was.rank !== now.rank || was.final !== now.final;

// nothing on the card changed (field by field: the database hands `last` back with its keys in its own order)
export const sameNight = (was: NightState | null, now: NightState) =>
  !!was && (Object.keys(now) as (keyof NightState)[]).every((k) => was[k] === now[k]);

// ── a card that starts by itself (§9.175) ──
// The first of the member's own is on, the night isn't over, this phone hasn't had tonight's card, and it isn't the small
// hours where the phone is.
export const startsNow = (now: NightState, day: string, had: string | null, hour: number) =>
  now.live > 0 && !now.final && (!had || had < day) && hour >= 8;

// the hour of the day where the phone is; the league's own, Eastern, when that isn't known
export function hourIn(tz: string | null, at: Date): number {
  const h = (timeZone: string) => Number(new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(at));
  try { return h(tz || 'America/New_York'); } catch { return h('America/New_York'); }
}

// what the phone says as the card comes up, in the card's own words
export const startSaid = (card: { league: string; liveWord: string; leftWord: string }, now: NightState) => ({
  title: card.league,
  body: `Game on: ${now.live} ${card.liveWord}${now.left ? `, ${now.left} ${card.leftWord}` : ''}.`,
});
