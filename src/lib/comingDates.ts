// The two dates of the reminder a pool waiting for its playoffs offers (docs/DEVELOPMENT.md §9.141, §9.142): the morning
// after it opens and its first game. One set of words for both ways it reaches a calendar: the file the page makes
// (src/components/PlayoffsComing.tsx) and the one the Worker serves at an address of its own (worker/calendar.ts), which
// an iPhone's Chrome and most apps' own browsers need. Free of the page and the server, so both can load it.
import { COMING } from './comingEvents.ts';
import type { CalEvent } from './ics.ts';
import { lockEt } from './lockEt.ts';

export function comingDates(id: string, o: {
  pool: string; league: number | string; host: boolean;
  // who adds the bracket, as a friend reads it; and how the member finds their own seat again
  by?: string; seat?: string;
  link: (path: string) => string;
}, now = Date.now()): CalEvent[] {
  const event = Object.hasOwn(COMING, id) ? COMING[id] : null;
  if (!event) return [];
  const what = event.what.bracket ?? `A pool on ${event.name}`;
  return [
    { uid: `opens-${o.league}-${id}@superpoolsai.com`, start: new Date(event.remind), alarm: 5, url: o.link('/'),
      title: o.host ? `Add the bracket to ${o.pool}` : `Fill in your bracket: ${o.pool}`,
      note: o.host ? `${what} opens ${event.opens}. Your pool’s home has the button: one tap adds it, and the next sends the group the link. Everyone fills theirs in before the first game.`
        : `Fill it in before the first game, ${lockEt(event.until)}. Not in the pool yet? ${o.by ?? 'Your host'} has to add it first.${o.seat ? ` ${o.seat}` : ''}` },
    { uid: `locks-${o.league}-${id}@superpoolsai.com`, start: new Date(event.until), alarm: 180, url: o.link('/picks'), title: `First game, brackets lock: ${o.pool}`,
      note: 'Everything has to be picked before this.' },
  ].filter((e) => e.start.getTime() > now);
}

// Where the Worker serves that file: a friend's names the invite they came in by, a host's names no pool. Neither says
// who is asking.
export const comingPath = (id: string, code: string | null) => `/cal/coming/${id}${code ? `/${code}` : ''}.ics`;
