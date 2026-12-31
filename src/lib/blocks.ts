// Blocking a member and reporting a message (migration 398, docs/DEVELOPMENT.md §9.71). A block is by account: the
// person in a seat stops showing in this member's chat, in every league and pool they share. The list is read once per
// league (the seats here whose person is blocked) and shared by every chat on the page, from the copy this phone last had
// until the read lands: a blocked member never shows for want of a signal. Until it is read `ready` is false and the chat
// shows neither button.
import { useEffect, useSyncExternalStore } from 'react';
import { useWhenBack } from './back';
import { keepPage, keepRead } from './keep';
import { useLeague } from './store';
import { rpc } from './supabase';

type State = { league: number | null; ready: boolean; teams: ReadonlySet<number>; lost?: boolean; keep?: string };
let state: State = { league: null, ready: false, teams: new Set() };
let loading: string | null = null;
const subs = new Set<() => void>();
const set = (next: State) => { state = next; if (next.ready && next.keep) keepPage(next.keep, [...next.teams]); subs.forEach((f) => f()); };

async function load(league: number, keep: string) {
  if (loading === keep) return;
  loading = keep;
  const mine = () => loading === keep, known = () => (state.keep === keep ? state : null);
  if (!known()) void keepRead<number[]>(keep).then((k) => { if (k && mine() && !known()) set({ league, keep, ready: false, teams: new Set(k.data) }); });
  try {
    const ids = await rpc<number[]>('my_blocks');
    if (mine()) set({ league, keep, ready: true, teams: new Set(ids ?? []) });
  } catch {
    if (mine()) set({ league, keep, ready: !!known()?.ready, teams: known()?.teams ?? new Set(), lost: true });
  }
  if (mine()) loading = null;
}

export function useBlocks(league: number | null | undefined) {
  const s = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state);
  const who = useLeague().session?.user.id, keep = who && league ? `page:${who}:${league}:blocks` : null;
  const mine = keep != null && s.keep === keep;
  useEffect(() => { if (league && keep && state.keep !== keep) void load(league, keep); }, [league, keep]);
  useWhenBack(mine && !!s.lost, () => { if (league && keep) void load(league, keep); });
  return {
    ready: mine && s.ready,
    lost: mine && !!s.lost,   // it couldn't be read just now, and is asked again by itself
    blocked: mine ? s.teams : (EMPTY as ReadonlySet<number>),
    block: async (team: number, on = true) => {
      await rpc('chat_block', { p_team: team, p_on: on });
      const teams = new Set(state.teams);
      if (on) teams.add(team); else teams.delete(team);
      set({ ...state, teams });
    },
    report: (message: number) => rpc<string>('chat_report', { p_message: message }),
  };
}
const EMPTY = new Set<number>();

export const blockCount = () => rpc<number>('my_block_count');
export async function unblockEveryone() {
  const n = await rpc<number>('chat_unblock_all');
  set({ ...state, teams: new Set() });
  return n;
}
