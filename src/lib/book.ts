// The Book's markets, every ticket and the bettors' table: read by the Book itself (components/Book) and by the home
// page's cards, which shouldn't have to load the whole Book to show a ticket. It is read whole once, on opening, and the
// live line then says which rows moved: a morning's markets opening or a night's settling is dozens of them at a time, and
// only those are read again (28 December 2026: each one used to bring back over half a megabyte, 937 tickets and the
// thousand markets they were on, and the oldest tickets were about to drop off at the thousandth).
import { useCallback, useEffect, useRef, useState } from 'react';
import { onRefresh, useWhenBack } from './back';
import { completed, laidOver, withMarkets, type Shelf } from './bookShelf';
import { useKept } from './keepState';
import { isNativeApp } from './platform';
import { said } from './plainWords.ts';
import { got, realtimeChannel, reopened, selectAll, supabase } from './supabase';
import type { BookPreview, BookStanding, Market, MarketBet } from './types';

const EMPTY: Shelf = { markets: [], tickets: [], standings: [] };
const bettors = async () => got(await supabase.from('book_standings').select('*')) as BookStanding[];
async function byId<T>(table: string, ids: number[]): Promise<T[]> {
  const some: number[][] = [];
  for (let i = 0; i < ids.length; i += 200) some.push(ids.slice(i, i + 200));
  return (await Promise.all(some.map(async (part) => got(await supabase.from(table).select('*').in('id', part)) as T[]))).flat();
}

// a price the way American sports pages write it (-125, +110), beside the plain one; the store app gives the plain one alone
export const american = (o: number) => (isNativeApp() ? '' : o >= 2 ? `+${Math.round((o - 1) * 100)}` : `${Math.round(-100 / (o - 1))}`);

// a market's name, its terms and its answers are the Book's own words; one the commissioner wrote is the commissioner's
const inOurWords = (s: Shelf): Shelf => (!isNativeApp() ? s : { ...s, markets: s.markets.map((m) => (m.kind === 'custom' ? m : {
  ...m, title: said(m.title), subject: { ...m.subject, ...(m.subject?.terms ? { terms: said(m.subject.terms) } : {}) }, options: m.options.map((o) => ({ ...o, label: said(o.label) })),
})) });

// what the Book would put up for a request (the request sheet, a line the voice suggests asking for): its own words too
export const previewSaid = (p: BookPreview): BookPreview => (!isNativeApp() ? p : {
  ...p, title: said(p.title), ...(p.note ? { note: said(p.note) } : {}), options: p.options.map((o) => ({ ...o, label: said(o.label) })),
});

// the whole Book: what is open and the last few days', every ticket, and the older markets those were on
async function readWhole(held: () => Shelf | null): Promise<Shelf> {
  const since = new Date(Date.now() - 4 * 86400000).toISOString().slice(0, 10);
  const [markets, tickets, standings] = await Promise.all([
    selectAll<Market>('markets', '*', 1000, ['id'], (q) => q.or(`status.eq.open,date.gte.${since}`)),
    selectAll<MarketBet>('market_bets', '*', 1000, ['id']),
    bettors(),
  ]);
  const { shelf, missing } = completed({ markets, tickets, standings }, held());
  return inOurWords(withMarkets(shelf, await byId<Market>('markets', missing)));
}
// and only what moved
interface Moved { markets: number[]; tickets: number[] }
async function readMoved(held: Shelf, ids: Moved): Promise<Shelf> {
  const [markets, tickets, standings] = await Promise.all([byId<Market>('markets', ids.markets), byId<MarketBet>('market_bets', ids.tickets), bettors()]);
  const { shelf, missing } = completed(laidOver(held, ids, { markets, tickets, standings }), held);
  return inOurWords(withMarkets(shelf, await byId<Market>('markets', missing)));
}

// Opens on what this phone last had (keepState.ts). `loaded` once there is something to show, so a page never says the Book is
// closed before it has asked; `lost` while it couldn't be asked and there is nothing to show
export function useBook() {
  const [kept, keep] = useKept<Shelf | null>('book', null);
  const [failed, setFailed] = useState(false);
  const held = useRef(kept);
  held.current = kept;
  const due = useRef({ whole: true, markets: new Set<number>(), tickets: new Set<number>(), asking: false, on: true });

  // One reading at a time: what moves while it is on its way is read after it, so an older answer never lands over a newer one
  const read = useCallback(async () => {
    const d = due.current;
    if (d.asking) return;
    d.asking = true;
    while (d.on && (d.whole || d.markets.size || d.tickets.size)) {
      const whole = d.whole || !held.current, ids = { markets: [...d.markets], tickets: [...d.tickets] };
      d.whole = false; d.markets.clear(); d.tickets.clear();
      try {
        const next = whole ? await readWhole(() => held.current) : await readMoved(held.current!, ids);
        if (!d.on) break;
        held.current = next;
        keep(next);
        setFailed(false);
      } catch (e) {
        console.warn('book', e);
        // what is on the screen stays, and all of it is still to be asked for
        d.whole = true;
        setFailed(true);
        break;
      }
    }
    d.asking = false;
  }, [keep]);
  const reload = useCallback(() => { due.current.whole = true; return read(); }, [read]);
  useWhenBack(failed, reload);

  useEffect(() => {
    const d = due.current;
    d.on = true;
    void read();
    // what moves in the same breath is read together
    let soon = 0;
    const heard = (which: 'markets' | 'tickets') => (p: { new: { id?: number }; old: { id?: number } }) => {
      const id = p.new?.id ?? p.old?.id;
      // a row taken away is heard from every league
      if (id == null || (p.new?.id == null && !held.current?.[which].some((x) => x.id === id))) return;
      d[which].add(id);
      if (!soon) soon = window.setTimeout(() => { soon = 0; void read(); }, 800);
    };
    const ch = realtimeChannel('book')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'markets' }, heard('markets'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'market_bets' }, heard('tickets'))
      .subscribe(reopened(reload));
    const off = onRefresh(reload);
    return () => { d.on = false; window.clearTimeout(soon); off(); supabase.removeChannel(ch); };
  }, [read, reload]);
  return { ...(kept ?? EMPTY), loaded: kept !== null, lost: failed && kept === null, reload };
}
