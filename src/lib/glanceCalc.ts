// The widget's numbers, worked out (see glance.ts). Plain, so the test can run it (supabase/tests/glance.test.mjs).
export type GlanceIn = { league: string; color: string; place: string; of: string; score: string; next: string; nextAt?: number; route: string };

export const ordinal = (n: number) => {
  const t = n % 100;
  return `${n}${t >= 11 && t <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`;
};
const num = (n: number) => (Math.round(n * 10) / 10).toLocaleString('en-US', { maximumFractionDigits: 1 });

// a fantasy league: the place in the table (a points league played for the season total; the other formats have no one
// number to show), and the next puck drop
export function fantasyGlance(a: { league: string; color: string; table: boolean; rank?: number; points?: number; teams: number;
  games: { start_utc: string; state: string }[]; scheduled: string[] }, now = Date.now()): GlanceIn {
  const next = a.games.filter((g) => a.scheduled.includes(g.state) && new Date(g.start_utc).getTime() > now)
    .map((g) => new Date(g.start_utc).getTime()).sort((x, y) => x - y)[0];
  const placed = a.table && !!a.rank && a.rank > 0;
  return { league: a.league, color: a.color, place: placed ? ordinal(a.rank!) : '', of: placed ? `of ${a.teams}` : '',
    score: a.table && a.points != null ? `${num(a.points)} pts` : '', next: next ? 'Puck drops' : '', ...(next ? { nextAt: next } : {}), route: '/team' };
}

// a pool: the place in its main game, and the soonest lock or closing question
export function poolGlance(a: { league: string; color: string; rank?: number; members?: number; score?: number; unit: string;
  lock?: { round: string; at: string; route: string } | null; closing?: { at: string; n: number } | null }, now = Date.now()): GlanceIn {
  const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  const lockAt = a.lock ? new Date(a.lock.at).getTime() : Infinity;
  const closeAt = a.closing ? new Date(a.closing.at).getTime() : Infinity;
  const soon = Math.min(lockAt > now ? lockAt : Infinity, closeAt > now ? closeAt : Infinity);
  const isLock = soon !== Infinity && soon === lockAt;
  const placed = !!a.rank && a.rank > 0 && (a.members ?? 0) > 1;
  return { league: a.league, color: a.color, place: placed ? ordinal(a.rank!) : '', of: placed ? `of ${a.members}` : '',
    score: a.score != null ? `${num(a.score)} ${a.unit}` : '',
    next: soon === Infinity ? '' : isLock ? `${cap(a.lock!.round)} locks` : a.closing!.n === 1 ? 'A question closes' : `${a.closing!.n} questions close`,
    ...(soon === Infinity ? {} : { nextAt: soon }), route: soon !== Infinity && isLock ? a.lock!.route : '/picks' };
}
