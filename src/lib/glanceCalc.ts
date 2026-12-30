// The widget's numbers, worked out (see glance.ts). Plain, so the test can run it (supabase/tests/glance.test.mjs). The
// widget's words are in the league's colour on a dark ground, so one too dark to read there is lifted, as on the site.
// `alert` is the one thing tonight needs from the member (a starter who is out, picks not in), `alertRoute` the page that
// fixes it and `alertUntil` when it stops being true by itself; `feed` is the seat's own address the widget reads to
// keep itself right between visits (migration 403).
import { kindOf } from './boardKinds.ts';
import { bright } from './shades.ts';

export type GlanceIn = { league: string; color: string; place: string; of: string; score: string; next: string; nextAt?: number; route: string;
  alert?: string; alertRoute?: string; alertUntil?: number; feed?: string };

export const ordinal = (n: number) => {
  const t = n % 100;
  return `${n}${t >= 11 && t <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`;
};
const num = (n: number) => (Math.round(n * 10) / 10).toLocaleString('en-US', { maximumFractionDigits: 1 });
// first with nothing on the board is level with everyone, and no place yet (docs/DEVELOPMENT.md §9.147)
const begun = (rank?: number, score?: number) => !!rank && rank > 0 && !(rank === 1 && !score);

// a fantasy league: the place in the table (a points league played for the season total; the other formats have no one
// number to show), and the next puck drop
// `out`: how many of tonight's starters are out, scratched or the backup in goal with their game still to start;
// `outUntil`: when the last of those games starts, after which there is nothing left to fix
export function fantasyGlance(a: { league: string; color: string; table: boolean; rank?: number; points?: number; teams: number;
  games: { start_utc: string; state: string }[]; scheduled: string[]; out?: number; outUntil?: string | null }, now = Date.now()): GlanceIn {
  const next = a.games.filter((g) => a.scheduled.includes(g.state) && new Date(g.start_utc).getTime() > now)
    .map((g) => new Date(g.start_utc).getTime()).sort((x, y) => x - y)[0];
  const placed = a.table && begun(a.rank, a.points);
  const until = a.outUntil ? new Date(a.outUntil).getTime() : NaN;
  return { league: a.league, color: bright(a.color), place: placed ? ordinal(a.rank!) : '', of: placed ? `of ${a.teams}` : '',
    score: a.table && a.points != null ? `${num(a.points)} pts` : '', next: next ? 'Puck drops' : '', ...(next ? { nextAt: next } : {}), route: '/team',
    ...(a.out && a.out > 0 && !(until <= now) ? { alert: a.out === 1 ? '1 starter is out tonight' : `${a.out} starters are out tonight`, alertRoute: '/team?best=1',
      ...(Number.isFinite(until) ? { alertUntil: until } : {}) } : {}) };
}

// what a score counts, in the game's own words (weeks survived, calls right); coins by the pool's own name for them
export const poolUnit = (kind: string, score: number | null | undefined, coin: string) => { const k = kindOf(kind); return k.coins ? coin.toLowerCase() : k.unit(score ?? 0); };

// a pool: the place in its main game, and the soonest lock or closing question. `level`: nobody is ahead of anybody,
// which coins can't show by themselves (everyone starts with the same thousand)
export function poolGlance(a: { league: string; color: string; rank?: number; members?: number; score?: number; unit: string; level?: boolean;
  lock?: { round: string; at: string; route: string } | null; closing?: { at: string; n: number } | null; lockMissing?: boolean }, now = Date.now()): GlanceIn {
  const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  const lockAt = a.lock ? new Date(a.lock.at).getTime() : Infinity;
  const closeAt = a.closing ? new Date(a.closing.at).getTime() : Infinity;
  const soon = Math.min(lockAt > now ? lockAt : Infinity, closeAt > now ? closeAt : Infinity);
  const isLock = soon !== Infinity && soon === lockAt;
  const placed = begun(a.rank, a.score) && !a.level && (a.members ?? 0) > 1;
  return { league: a.league, color: bright(a.color), place: placed ? ordinal(a.rank!) : '', of: placed ? `of ${a.members}` : '',
    score: a.score != null ? `${num(a.score)} ${a.unit}` : '',
    next: soon === Infinity ? '' : isLock ? `${cap(a.lock!.round)} locks` : a.closing!.n === 1 ? 'A question closes' : `${a.closing!.n} questions close`,
    ...(soon === Infinity ? {} : { nextAt: soon }), route: soon !== Infinity && isLock ? a.lock!.route : '/picks',
    // picks that aren't in, until the moment they lock
    ...(a.lock && a.lockMissing && lockAt > now ? { alert: `Your ${a.lock.round} picks aren’t in`, alertRoute: a.lock.route, alertUntil: lockAt } : {}) };
}

// The widget's own address, answered (worker/glance.ts): what glance_feed sends, put into the same words the app uses.
export type GlanceFeed = { kind: string; league: string; color: string } & Partial<{
  table: boolean; rank: number | null; points: number | null; teams: number; next_game: string | null; out: number; out_until: string | null;
  members: number | null; score: number | null; unit: string; game: string | null; lock_missing: boolean;
  lock: { game: number; kind?: string; round: string; at: string } | null; closing: { at: string; n: number } | null }>;
export function feedGlance(f: GlanceFeed, lockPath: (l: { game: number; kind?: string }) => string, now = Date.now()): GlanceIn {
  if (f.kind === 'predict') {
    return poolGlance({ league: f.league, color: f.color, rank: f.rank ?? undefined, members: f.members ?? undefined, score: f.score ?? undefined,
      unit: f.game ? poolUnit(f.game, f.score, f.unit ?? 'coins') : f.unit ?? 'pts',
      lock: f.lock ? { round: f.lock.round, at: f.lock.at, route: lockPath(f.lock) } : null, closing: f.closing ?? null, lockMissing: !!f.lock_missing }, now);
  }
  return fantasyGlance({ league: f.league, color: f.color, table: !!f.table, rank: f.rank ?? undefined, points: f.points ?? undefined, teams: f.teams ?? 0,
    games: f.next_game ? [{ start_utc: f.next_game, state: 'next' }] : [], scheduled: ['next'], out: f.out ?? 0, outUntil: f.out_until ?? null }, now);
}
