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

// The read marks as the layout knows them, channel by channel, once its first read is in. The chat looks at them the
// moment its newest page lands, before it marks that page read, to draw a line where the member left off
// (docs/DEVELOPMENT.md §9.115). Never the empty record the layout starts on: that would call everything new.
let marks: { league: number; reads: Record<string, number> } | null = null;
const markSubs = new Set<() => void>();
export function noteMarks(league: number, reads: Record<string, number>) {
  if (marks?.league === league && marks.reads === reads) return;
  marks = { league, reads };
  markSubs.forEach((f) => f());
}
export function useMarks(league: number | null | undefined): Record<string, number> | null {
  const m = useSyncExternalStore((f) => { markSubs.add(f); return () => { markSubs.delete(f); }; }, () => marks);
  return m && league != null && m.league === league ? m.reads : null;
}

// Where the line goes: above the first message someone else wrote after the member's mark in that room. A room never
// read has no mark and no line (someone new is new, not behind), and a first message that is already new means the
// place they left off is further back than this page, where a line would be a guess.
export function leftOff(shown: { id: number; channel: string; team_id: number | null }[], reads: Record<string, number>, me: number): { id: number; n: number } | null {
  const fresh = (m: { id: number; channel: string; team_id: number | null }) => m.team_id !== me && reads[m.channel] != null && m.id > reads[m.channel];
  const i = shown.findIndex(fresh);
  if (i <= 0) return null;
  return { id: shown[i].id, n: shown.slice(i).filter(fresh).length };
}

// What the chat shows once its newest page has been read again over what is on the screen: the phone slept or lost its
// signal, and what was said meanwhile never came down the live line (28 December 2026, docs/DEVELOPMENT.md §9.156). The page
// is the truth about its own stretch (a message fixed or taken down); what was read above it stays, and so does what came in
// live behind it. When the two don't meet, more was said than one page holds: the page stands by itself, and `hole` says so,
// because laid end to end they would hide what is missing between them. `whole` is a page that is everything there is.
export function caughtUp<M extends { id: number }>(had: M[], page: M[], whole: boolean): { msgs: M[]; hole: boolean } {
  if (!page.length || !had.length) return { msgs: page.length ? page : had, hole: false };
  const first = page[0].id, last = page[page.length - 1].id, hole = !whole && had[had.length - 1].id < first;
  return { msgs: [...(hole ? [] : had.filter((m) => m.id < first)), ...page, ...had.filter((m) => m.id > last)], hole };
}
