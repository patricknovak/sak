// Where a reader is on a long page (28 December 2026, docs/DEVELOPMENT.md §9.147): the last part whose head has come up
// to the line just under the row of places, the first while none has, and the last once the page can go no further (a
// short last part never gets its head up there). `tops` is where each part's head is, in the page's order; one that
// isn't on the page is Infinity.
export function placeAt(tops: readonly number[], line: number, atEnd = false): number {
  const there = tops.reduce<number[]>((all, t, i) => (Number.isFinite(t) ? [...all, i] : all), []);
  if (!there.length) return -1;
  if (atEnd) return there[there.length - 1];
  return there.reduce((at, i) => (tops[i] <= line ? i : at), there[0]);
}
