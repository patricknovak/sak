// Where the member had read up to when they opened the app, and how much of the main room came after: the first read
// of chat_reads the layout makes, kept apart from the live count (which the chat zeroes the moment it opens), so the
// chat can offer "What did I miss?" (docs/DEVELOPMENT.md §9.72). Let go once the chat has been open and closed.
import { useSyncExternalStore } from 'react';

export interface Since { league: number; since: number; missed: number }
let snap: Since | null = null;
const done = new Set<number>();
const subs = new Set<() => void>();

// the layout's first load: last read in the main room, and the messages after it that someone else wrote
export function noteSince(league: number, me: number, reads: Record<string, number>, recent: { id: number; channel: string; team_id: number | null }[]) {
  if (snap?.league === league || done.has(league)) return;
  const since = reads.general ?? 0;
  // someone who has never read the chat is new, not behind
  const missed = since ? recent.filter((m) => (m.channel === 'general' || m.channel === 'draft') && m.id > since && m.team_id !== me).length : 0;
  snap = { league, since, missed };
  subs.forEach((f) => f());
}
export function clearSince(league: number) {
  done.add(league);
  if (snap?.league === league) { snap = null; subs.forEach((f) => f()); }
}
export function useSince(league: number | null | undefined): Since | null {
  const s = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => snap);
  return s && league != null && s.league === league ? s : null;
}
