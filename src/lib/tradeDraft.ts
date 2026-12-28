// The offer a GM is building on the trades page (28 December 2026, docs/DEVELOPMENT.md §9.155), and what an address asks of it.
// Kept by src/lib/useOffer.ts.

// a line of a deal between several teams: one asset, where it comes from and where it goes
export type MItem = { from: number; to: number; player_id?: number; pick_id?: number };
export type Extras = { givePk: number; getPk: number; giveCoins: number; getCoins: number };
export type Offer = {
  give: Set<number>; get: Set<number>; givePicks: Set<number>; getPicks: Set<number>; extras: Extras;
  parties: number[]; items: MItem[]; note: string; future: string; drops: Set<number>;
};
export const noOffer = (): Offer => ({ give: new Set(), get: new Set(), givePicks: new Set(), getPicks: new Set(), extras: { givePk: 0, getPk: 0, giveCoins: 0, getCoins: 0 }, parties: [], items: [], note: '', future: '', drops: new Set() });
export const isBlank = (o: Offer) => !o.give.size && !o.get.size && !o.givePicks.size && !o.getPicks.size && !o.parties.length && !o.items.length && !o.note.trim() && !o.future.trim() && !Object.values(o.extras).some(Boolean);

// What an address asks of the builder. One that carries a deal (a suggestion, a counter, a declined offer opened again) takes the
// place of what was there; one that only asks for something (a player's card, the ticks made on a GM's own page) adds it to the
// offer being built with that GM; one that only names the GM leaves the offer as it stands. `said` is the deal's Future
// Considerations, which travel beside the address rather than in it.
export function fill(was: Offer, q: URLSearchParams, said = ''): Offer {
  const ids = (k: string) => (q.get(k) ?? '').split(',').map(Number).filter((x) => x > 0), n = (k: keyof Extras) => Math.max(0, Number(q.get(k) ?? 0) || 0);
  const give = ids('give'), get = ids('get'), givePicks = ids('givePicks'), getPicks = ids('getPicks');
  const extras = { givePk: n('givePk'), getPk: n('getPk'), giveCoins: n('giveCoins'), getCoins: n('getCoins') };
  const asks = get.length + getPicks.length > 0, more = give.length + givePicks.length > 0 || !!q.get('counter') || Object.values(extras).some(Boolean);
  if (more) return { ...noOffer(), give: new Set(give), get: new Set(get), givePicks: new Set(givePicks), getPicks: new Set(getPicks), extras, future: said };
  return asks ? { ...was, get: new Set([...was.get, ...get]), getPicks: new Set([...was.getPicks, ...getPicks]) } : was;
}
