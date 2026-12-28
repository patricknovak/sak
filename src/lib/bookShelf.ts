// What is in hand of the Book, and what is laid over it as it moves (src/lib/book.ts). No imports but the shapes, so the
// tests read it as it is.
import type { BookStanding, Market, MarketBet } from './types';

export interface Shelf { markets: Market[]; tickets: MarketBet[]; standings: BookStanding[] }

// markets by when they close, tickets newest first
const inOrder = (s: Shelf): Shelf => ({
  markets: [...s.markets].sort((a, b) => a.closes_at.localeCompare(b.closes_at) || a.id - b.id),
  tickets: [...s.tickets].sort((a, b) => b.id - a.id),
  standings: s.standings,
});

// rows read again by their ids in place of the ones in hand; an id asked for that didn't come back is there no more
const inPlace = <T extends { id: number }>(held: T[], asked: Iterable<number>, rows: T[]): T[] => {
  const again = new Set(asked);
  return [...held.filter((x) => !again.has(x.id)), ...rows];
};
export const laidOver = (held: Shelf, asked: { markets: Iterable<number>; tickets: Iterable<number> }, read: Shelf): Shelf => inOrder({
  markets: inPlace(held.markets, asked.markets, read.markets),
  tickets: inPlace(held.tickets, asked.tickets, read.tickets),
  standings: read.standings,
});

// A whole reading brings the markets that are open or a few days old and every ticket. The older markets those tickets were
// placed on complete it, so every ticket's result can be shown: the ones already in hand and settled stand as they are (a
// settled market doesn't change), and the rest are `missing`, still to be read
export function completed(read: Shelf, held: Shelf | null): { shelf: Shelf; missing: number[] } {
  const have = new Set(read.markets.map((m) => m.id));
  const named = new Set(read.tickets.map((t) => t.market_id));
  const old = (held?.markets ?? []).filter((m) => m.status !== 'open' && named.has(m.id) && !have.has(m.id));
  for (const m of old) have.add(m.id);
  return { shelf: inOrder({ ...read, markets: [...read.markets, ...old] }), missing: [...named].filter((id) => !have.has(id)) };
}
export const withMarkets = (s: Shelf, more: Market[]): Shelf => (more.length ? inOrder({ ...s, markets: [...s.markets, ...more] }) : s);
