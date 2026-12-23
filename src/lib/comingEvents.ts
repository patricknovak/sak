// Events with a page and a start link before they open (24 November 2026). The NFL's playoffs and the Stanley Cup's
// have landing pages people find weeks ahead (landing/nfl-playoff-pools.html, super-bowl-squares.html,
// stanley-cup-playoff-pools.html), and a postseason joins the start page's list only once its field is set. A link that
// names one early (#/new?comp=nfl-post-2026&kind=bracket) used to fall through to the bare first step. Now it opens on
// the league as it stands today, with a line saying when the playoff pool opens and that the host adds it to the same
// pool in a tap (the Host page, Add a game). Once the event is in the list the link opens on it and nothing here is read.
import type { GameKind } from './poolGames';

export type ComingEvent = {
  // what the event is called in a sentence
  name: string;
  // when its pools open, as the line says it
  opens: string;
  // the event to start on until then, and the kind to tick when the link's own kind isn't offered there
  now: string;
  lead: GameKind;
  // its first game: from then on it is either in the list or over, and the line has nothing left to say
  until: string;
  // the morning after it opens (the night itself ends late): when a member's own calendar reminds them to fill one in
  remind: string;
  // the kind the link asked for, in words, by the link's kind
  what: Partial<Record<GameKind, string>>;
};

export const COMING: Record<string, ComingEvent> = {
  'nfl-post-2026': {
    name: 'the NFL playoffs', opens: 'the night the field is set, Sunday January 10', now: 'nfl', lead: 'pickem', until: '2027-01-16T21:30:00Z', remind: '2027-01-11T14:00:00Z',
    what: { bracket: 'The playoff bracket', squares: 'The Super Bowl grid', series: 'Playoff picks', survivor: 'The playoff Eliminator', props: 'Playoff prop sheets', sweep: 'The playoff sweepstake' },
  },
  // March Madness 2027 (ncaa.com, read 1 December 2026): Selection Sunday 14 March, the First Round from 18 March. Until
  // the field is set a link opens on the NBA's weeks, the nearest basketball on the list, and PlayoffsOpen tells the
  // host the night the bracket opens (college basketball counts as basketball there, src/lib/poolOwn.ts).
  'ncaam-2027': {
    name: 'March Madness', opens: 'the night the field is set, Selection Sunday, March 14', now: 'nba-2026-27', lead: 'pickem', until: '2027-03-18T16:00:00Z', remind: '2027-03-15T13:00:00Z',
    what: { bracket: 'The March Madness bracket', series: 'Picks on every tournament game', sweep: 'The March Madness sweepstake' },
  },
  'nhl-post-2027': {
    name: 'the Stanley Cup playoffs', opens: 'the night the field is set, Saturday April 10', now: 'nhl-2026', lead: 'players', until: '2027-04-14T16:00:00Z', remind: '2027-04-11T13:00:00Z',
    what: { players: 'The playoff box pool', bracket: 'The playoff bracket', series: 'Playoff series picks', props: 'Playoff prop sheets', squares: 'Playoff squares', sweep: 'The playoff sweepstake' },
  },
};

// the line the start page shows above its steps. The evening the field is set there may be nothing on now to start on
// (the NFL's last week is under way and the playoffs aren't in the list yet), and the line says that instead of nothing.
export function comingLine(c: ComingEvent, kind: string | null, startNow = true) {
  const what = (kind && c.what[kind as GameKind]) || `A pool on ${c.name}`;
  if (!startNow) return { head: `${what} opens ${c.opens}.`, body: 'The last teams are being decided. Come back a little later and this link opens right on it.' };
  return { head: `${what} opens ${c.opens}.`, body: 'Start your pool today on what’s on now and get your crew in. The night it opens, add it from the Host page, under Add a game: same pool, same people, one tap.' };
}

// The event a pool is waiting on (22 December 2026): one that opens within the month, on the league the pool plays now
// (a pool on the NFL's weeks waits on the playoffs), until its first game. A pool that already has it waits on nothing.
const MONTH = 30 * 864e5;
export function comingFor(own: { id: string }[] | null | undefined, now = Date.now()): { id: string; event: ComingEvent } | null {
  if (!own?.length) return null;
  const hit = Object.entries(COMING).find(([id, c]) => own.some((o) => o.id === c.now) && !own.some((o) => o.id === id) && now < Date.parse(c.until) && Date.parse(c.remind) - now < MONTH);
  return hit ? { id: hit[0], event: hit[1] } : null;
}
// and as an invite tells it: the link names the event (?next=nfl-post-2026), and only one on the list above that hasn't
// started says anything, so a made-up name on a link is nothing
export function comingOnLink(next: string | null | undefined, now = Date.now()): string | null {
  const c = next && Object.hasOwn(COMING, next) ? COMING[next] : null;
  return c && now < Date.parse(c.until) && Date.parse(c.remind) - now < MONTH ? `${c.what.bracket ?? `A pool on ${c.name}`} opens ${c.opens}.` : null;
}
