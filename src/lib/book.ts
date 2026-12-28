// The Book's markets, every ticket and the bettors' table, kept current by realtime: read by the Book itself
// (components/Book) and by the home page's cards, which shouldn't have to load the whole Book to show a ticket.
import { useEffect, useRef } from 'react';
import { useKept } from './keepState';
import { realtimeChannel, supabase } from './supabase';
import type { BookStanding, Market, MarketBet } from './types';

interface Shelf { markets: Market[]; tickets: MarketBet[]; standings: BookStanding[] }
const EMPTY: Shelf = { markets: [], tickets: [], standings: [] };
// opens on what this phone last had (keepState.ts); `loaded` once there is something to show, so a page never says the Book
// is closed before it has asked
export function useBook() {
  const [kept, keep, nothing] = useKept<Shelf | null>('book', null);
  const { markets, tickets, standings } = kept ?? EMPTY;
  const asked = useRef(0);
  const load = async () => {
    const mine = ++asked.current;
    const since = new Date(Date.now() - 4 * 86400000).toISOString().slice(0, 10);
    const [ms, ts, st] = await Promise.all([
      supabase.from('markets').select('*').or(`status.eq.open,date.gte.${since}`).order('closes_at'),
      supabase.from('market_bets').select('*').order('id', { ascending: false }).limit(1000),
      supabase.from('book_standings').select('*'),
    ]);
    // a read that didn't get through leaves what's on the screen
    if (ms.error || ts.error || st.error) return nothing(EMPTY);
    const list = ms.data as Market[], tix = ts.data as MarketBet[];
    // older markets that tickets were placed on, so every ticket's result can be shown
    const have = new Set(list.map((m) => m.id));
    const missing = [...new Set(tix.map((t) => t.market_id).filter((id) => !have.has(id)))];
    for (let i = 0; i < missing.length; i += 200) {
      const { data } = await supabase.from('markets').select('*').in('id', missing.slice(i, i + 200));
      list.push(...((data ?? []) as Market[]));
    }
    // several things change the Book at once: the last question asked is the one answered
    if (mine === asked.current) keep({ markets: list.sort((a, b) => a.closes_at.localeCompare(b.closes_at)), tickets: tix, standings: st.data as BookStanding[] });
  };
  useEffect(() => {
    load();
    const ch = realtimeChannel('book')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'markets' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'market_bets' }, load)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { markets, tickets, standings, loaded: kept !== null, reload: load };
}
