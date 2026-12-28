// Lounges (migration 333): one chat per sports league or show, shared by everyone in Super Pools whose pools follow it.
// A post carries the pool it came from (from_league), so the room can be narrowed to the caller's own pool; a stranger
// sees only a first name and an initial. Read straight from lounge_messages (row-level security keeps each member to
// the rooms of their pools) and kept live through realtime: a new post arrives as an insert, a removed one as a delete.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useKept } from './keepState';
import { got, reopened, rpc, RT_PRIVATE, supabase } from './supabase';
import { useRead } from './back';
import { caughtUp } from './chatSince';

export interface Lounge {
  key: string;
  name: string;
  emoji: string;
  here: boolean;
  pools: { id: number; name: string }[] | null;
  today: number;
  last_at: string | null;
}
export interface LoungeMessage { id: number; lounge: string; from_league: number; author: string; body: string; created_at: string }

const PAGE = 60;

// the rooms of the caller's pools, the ones the pool open now is in first; kept, since the chat's row of filters starts with them
export function useLounges() {
  const [lounges, setLounges] = useKept<Lounge[] | null>('chat.lounges', null);
  const [lost, reload] = useRead(() => rpc<Lounge[]>('my_lounges'), (l) => setLounges(l ?? []));
  return { lounges, lost, reload };
}

// the posts this device wrote, so it can offer to take them down (who wrote a post isn't in the shared row)
const MINE = 'sp-lounge-mine';
export const myPosts = (): Set<number> => {
  try { return new Set(JSON.parse(localStorage.getItem(MINE) ?? '[]') as number[]); } catch { return new Set(); }
};
const rememberMine = (id: number) => {
  try { localStorage.setItem(MINE, JSON.stringify([...myPosts(), id].slice(-300))); } catch { /* nothing to remember with */ }
};

// one room's posts, oldest first, live
export function useLoungeFeed(key: string | null) {
  const [msgs, setMsgs] = useState<LoungeMessage[] | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => { setMsgs(null); }, [key]);
  // the newest page lands over what is here, unless more was said meanwhile than it holds, or `afresh`: someone in it was
  // blocked, and what was read of theirs further up goes too
  const afresh = useRef(false);
  const [failed, load] = useRead(() => !!key && supabase.from('lounge_messages').select('*').eq('lounge', key).order('id', { ascending: false }).limit(PAGE).then(got), (data) => {
    const rows = ([...(data ?? [])] as LoungeMessage[]).reverse(), whole = rows.length < PAGE, wiped = afresh.current;
    const over = (cur: LoungeMessage[] | null) => caughtUp(wiped ? [] : cur ?? [], rows, whole);
    afresh.current = false;
    if (wiped || !msgs?.length || over(msgs).hole) setMore(!whole);
    setMsgs((cur) => over(cur).msgs);
  }, [key]);
  useEffect(() => {
    if (!key) return;
    const ch = supabase.channel(`lounge:${key}`, { config: { private: RT_PRIVATE } })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'lounge_messages', filter: `lounge=eq.${key}` }, (p) => {
        const m = p.new as LoungeMessage;
        setMsgs((cur) => (cur && !cur.some((x) => x.id === m.id) ? [...cur, m] : cur));
      })
      // a delete carries only the id, whichever room it was in
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'lounge_messages' }, (p) => {
        const id = (p.old as { id?: number }).id;
        if (id != null) setMsgs((cur) => cur?.filter((x) => x.id !== id) ?? cur);
      })
      .subscribe(reopened(load));
    return () => { supabase.removeChannel(ch); };
  }, [key, load]);
  const earlier = useCallback(async () => {
    if (!key || !msgs?.length) return;
    const rows = ((got(await supabase.from('lounge_messages').select('*').eq('lounge', key).lt('id', msgs[0].id).order('id', { ascending: false }).limit(PAGE)) ?? []) as LoungeMessage[]).reverse();
    setMsgs((cur) => [...rows, ...(cur ?? [])]);
    setMore(rows.length === PAGE);
  }, [key, msgs]);
  const post = useCallback(async (body: string) => {
    const id = await rpc<number>('lounge_post', { p_lounge: key, p_body: body });
    rememberMine(id);
    void load();   // on the screen at once, whatever the live line is doing
    return id;
  }, [key, load]);
  const remove = useCallback(async (id: number) => {
    await rpc('lounge_remove', { p_id: id });
    setMsgs((cur) => cur?.filter((x) => x.id !== id) ?? cur);
  }, []);
  const report = useCallback((id: number) => rpc<string>('lounge_report', { p_id: id }), []);
  // stop seeing whoever wrote a post (migration 398): the reading rule leaves their posts out from then on, so read again
  const block = useCallback(async (id: number) => { await rpc('lounge_block', { p_id: id }); afresh.current = true; await load(); }, [load]);
  return { msgs, more, failed, reload: load, earlier, post, remove, report, block };
}
