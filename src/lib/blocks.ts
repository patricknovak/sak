// Blocking a member and reporting a message (migration 398, docs/DEVELOPMENT.md §9.71). A block is by account: the
// person in a seat stops showing in this member's chat, in every league and pool they share. The list is read once per
// league (the seats here whose person is blocked) and shared by every chat on the page. Until the database has the
// functions the read fails, `ready` stays false and the chat shows neither button.
import { useEffect, useSyncExternalStore } from 'react';
import { rpc } from './supabase';

type State = { league: number | null; ready: boolean; teams: ReadonlySet<number> };
let state: State = { league: null, ready: false, teams: new Set() };
let loading: number | null = null;
const subs = new Set<() => void>();
const set = (next: State) => { state = next; subs.forEach((f) => f()); };

async function load(league: number) {
  if (loading === league) return;
  loading = league;
  try {
    const ids = await rpc<number[]>('my_blocks');
    if (loading === league) set({ league, ready: true, teams: new Set(ids ?? []) });
  } catch {
    if (loading === league) set({ league, ready: false, teams: new Set() });
  }
}

export function useBlocks(league: number | null | undefined) {
  const s = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state);
  useEffect(() => { if (league && state.league !== league) { loading = null; void load(league); } }, [league]);
  const mine = league != null && s.league === league;
  return {
    ready: mine && s.ready,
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
