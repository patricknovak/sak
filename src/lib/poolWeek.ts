// The pool's week (pool_week, migration 402, docs/DEVELOPMENT.md §9.95): who leads, who climbed, the call that paid
// most, the one that cost most, who made the most calls and the chirp everyone reacted to. One read tells it and one
// rule (`weekStory`) turns it into lines, so the home's card and the picture a member shares say the same thing.
import { useCallback } from 'react';
import { useKept } from './keepState';
import { usePoll } from './poll';
import { rpc } from './supabase';
import { ordinal } from './format';
import { kindOf } from './poolScoreboard';

export interface WeekRow { team_id: number; rank: number; score: number; then_rank: number | null; then_score: number | null }
export interface PoolWeek {
  to: string;
  game: { key: string; kind: string; title: string; members: number; from: string | null; rows: WeekRow[] } | null;
  best: { team_id: number; market_id: number; title: string; answer: string | null; won: number; staked: number } | null;
  miss: { team_id: number; market_id: number; title: string; answer: string | null; lost: number } | null;
  busiest: { team_id: number; calls: number } | null;
  chirp: { id: number; team_id: number | null; body: string; reactions: number } | null;
  settled: number; calls: number;
}

// Until the database has the function the read fails and the week stays null: the home shows no card.
export function usePoolWeek() {
  const [week, setWeek, noWeek] = useKept<PoolWeek | null | undefined>('pool.week', undefined);
  const load = useCallback(() => rpc<PoolWeek | null>('pool_week').then((w) => setWeek(w ? {
    ...w,
    game: w.game ? { ...w.game, rows: (w.game.rows ?? []).map((r) => ({ ...r, score: Number(r.score), then_score: r.then_score == null ? null : Number(r.then_score) })) } : null,
    best: w.best ? { ...w.best, won: Number(w.best.won), staked: Number(w.best.staked) } : null,
    miss: w.miss ? { ...w.miss, lost: Number(w.miss.lost) } : null,
  } : null), () => noWeek(null)), [setWeek, noWeek]);
  // a week moves slowly: look again every ten minutes while the page is on screen
  usePoll(load, 600_000, true, [load]);
  return week;
}

// a pool's lines, then a fantasy league's own (src/lib/leagueWeek.ts)
export type WeekLineKey = 'lead' | 'climb' | 'best' | 'miss' | 'busy' | 'chirp' | 'team' | 'night' | 'player' | 'bench' | 'win' | 'close' | 'luck';
// one line of the week: whose it is, what it's called and what happened, in plain words (the picture draws these as
// they are, the home's card sets the name in bold)
export interface WeekLine { key: WeekLineKey; icon: string; label: string; team_id: number | null; name: string; color: string; text: string; link?: string }

type Seat = { id: number; name: string; gm_name?: string | null; color?: string | null };
const n = (x: number) => Math.round(x).toLocaleString();
const day = (iso: string) => new Date(`${iso}T12:00:00`);
const span = (a: Date, b: Date) => {
  const m = (d: Date) => d.toLocaleDateString('en-US', { month: 'short' });
  return a.getMonth() === b.getMonth() ? `${m(a)} ${a.getDate()} to ${b.getDate()}` : `${m(a)} ${a.getDate()} to ${m(b)} ${b.getDate()}`;
};
// "Dec 15 to 21", "Dec 28 to Jan 3": the seven days the week covers
export function weekRange(to: string) {
  const b = day(to);
  return span(new Date(b.getTime() - 6 * 864e5), b);
}
// the same for a week with its own first day (a head-to-head league's)
export const spanRange = (from: string, to: string) => span(day(from), day(to));
export const quote = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

// The lines worth telling, in the order they're told. Nothing is made up to fill a quiet week: a pool with one line or
// none has no story (`weekStory` answers an empty list and the card stays away).
export function weekStory(w: PoolWeek | null | undefined, teams: Seat[], coin: { emoji: string; name: string }, fallback: string, blocked: ReadonlySet<number> = new Set()): WeekLine[] {
  if (!w) return [];
  const seat = (id: number | null) => { const t = id == null ? undefined : teams.find((x) => x.id === id); return { name: t?.gm_name || t?.name || 'Former member', color: t?.color ?? fallback }; };
  const out: WeekLine[] = [];
  const g = w.game;
  const coins = (x: number) => `${coin.emoji} ${n(x)}`;
  if (g && g.rows.length >= 2) {
    const k = kindOf(g.kind);
    const score = (x: number) => (k.coins ? coins(x) : `${Number.isInteger(x) ? x : x.toFixed(1)} ${k.unit(x)}`.trim());
    const top = g.rows[0];
    // where the week began is known only once the pool has a day on file before today
    const moved = !!g.from && g.from < w.to;
    const took = moved && top.then_rank != null && top.then_rank > 1;
    if (top.score > 0 || took) {
      const tied = g.rows.filter((r) => r.rank === top.rank).length;
      out.push({ key: 'lead', icon: '👑', label: tied > 1 ? 'Level at the top' : took ? 'New leader' : 'Leads the pool', team_id: top.team_id, ...seat(top.team_id), link: `/leaders?g=${encodeURIComponent(g.key)}`,
        text: `${took ? `Took first place from ${ordinal(top.then_rank!)}` : tied > 1 ? `Shares first with ${tied - 1} other${tied > 2 ? 's' : ''}` : `Top of ${g.title}`}, on ${score(top.score)}.` });
    }
    if (moved) {
      const up = g.rows.filter((r) => r.then_rank != null && r.then_rank - r.rank >= 1 && !(took && r.team_id === top.team_id))
        .sort((a, b) => (b.then_rank! - b.rank) - (a.then_rank! - a.rank) || a.rank - b.rank)[0];
      if (up) {
        const by = up.then_rank! - up.rank;
        out.push({ key: 'climb', icon: '📈', label: 'Climber of the week', team_id: up.team_id, ...seat(up.team_id), link: `/leaders?g=${encodeURIComponent(g.key)}`,
          text: `Up ${by} place${by === 1 ? '' : 's'} to ${ordinal(up.rank)}.` });
      }
    }
  }
  if (w.best) out.push({ key: 'best', icon: '🎯', label: 'Call of the week', team_id: w.best.team_id, ...seat(w.best.team_id), link: `/q/${w.best.market_id}`,
    text: `Called ${w.best.answer ?? 'it'} on “${quote(w.best.title, 70)}” and won ${coins(w.best.won)}${w.best.staked > 0 ? ` on ${n(w.best.staked)}` : ''}.` });
  if (w.miss) out.push({ key: 'miss', icon: '🫣', label: 'Miss of the week', team_id: w.miss.team_id, ...seat(w.miss.team_id), link: `/q/${w.miss.market_id}`,
    text: `Had ${coins(w.miss.lost)} on ${w.miss.answer ?? 'the wrong answer'}, “${quote(w.miss.title, 70)}”.` });
  if (w.busiest) out.push({ key: 'busy', icon: '🔥', label: 'Most calls', team_id: w.busiest.team_id, ...seat(w.busiest.team_id),
    text: `Made ${w.busiest.calls} of the pool’s ${w.calls} call${w.calls === 1 ? '' : 's'} this week.` });
  // a blocked member's post isn't put back in front of whoever blocked them
  if (w.chirp && !(w.chirp.team_id != null && blocked.has(w.chirp.team_id))) out.push({ key: 'chirp', icon: '💬', label: 'Chirp of the week', team_id: w.chirp.team_id, ...seat(w.chirp.team_id), link: `/chat?m=${w.chirp.id}`,
    text: `“${quote(w.chirp.body.replace(/\s+/g, ' ').trim(), 110)}” Got ${w.chirp.reactions} reactions.` });
  return out.length >= 2 ? out : [];
}
