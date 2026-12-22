// Find anything (docs/DEVELOPMENT.md §9.111): one box that jumps to a page, a pool's question, a GM's team, a player's
// card, another of the member's pools or a club's fan zone, opened with ⌘K (Ctrl K) on a keyboard, from the sidebar, or from the top of More
// on a phone. This file is the matching alone, so the test can hold it: every word typed has to be found in an item, a
// word that starts the name beats one that starts a later word, which beats one in the middle, which beats one found
// only in the item's other words (a player's club, a team's GM). Accents and case never matter: "stutzle" finds
// Stützle. Nothing here asks the server anything; the finder searches what the page already has.

export type FindKind = 'page' | 'question' | 'team' | 'player' | 'pool' | 'club';
export interface FindItem {
  kind: FindKind; key: string; label: string;
  sub?: string;      // the line under the name
  words?: string;    // more to match on that isn't the name (a club, a GM, the group a page is under)
  weight?: number;   // 0 to 10, breaks a tie inside a kind (a GM's own players first, then the better ones)
}
export interface Indexed<T extends FindItem = FindItem> { item: T; l: string; w: string }

export const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// folded once per list, not once per key pressed
export const indexFind = <T extends FindItem>(items: T[]): Indexed<T>[] =>
  items.map((item) => ({ item, l: fold(item.label), w: fold(`${item.words ?? ''} ${item.sub ?? ''}`) }));

function word(l: string, w: string, t: string): number {
  if (l === t) return 120;
  if (l.startsWith(t)) return 100;
  if (` ${l}`.includes(` ${t}`)) return 80;
  // two letters in the middle of a name match half the league; three is a real try
  if (t.length >= 3 && l.includes(t)) return 50;
  if (` ${w}`.includes(` ${t}`)) return 40;
  if (t.length >= 3 && w.includes(t)) return 20;
  return 0;
}

export function scoreFind(x: Indexed, tokens: string[]): number {
  let total = 0;
  for (const t of tokens) {
    const s = word(x.l, x.w, t);
    if (!s) return 0;
    total += s;
  }
  return total / tokens.length + Math.min(10, Math.max(0, x.item.weight ?? 0)) / 10;
}

// how many of each kind a search shows at most, and the order kinds come in when they tie
export const FIND_MAX: Record<FindKind, number> = { page: 5, question: 6, team: 4, player: 7, pool: 4, club: 3 };
const ORDER: FindKind[] = ['page', 'question', 'team', 'player', 'pool', 'club'];

export interface FindGroup<T extends FindItem = FindItem> { kind: FindKind; items: T[] }

// The groups in the order of their best match, each with its best few; nothing for an empty box.
export function quickFind<T extends FindItem>(index: Indexed<T>[], q: string, max: Partial<Record<FindKind, number>> = {}): FindGroup<T>[] {
  const tokens = fold(q).split(' ').filter(Boolean);
  if (!tokens.length) return [];
  const by = new Map<FindKind, { item: T; s: number }[]>();
  for (const x of index) {
    const s = scoreFind(x, tokens);
    if (!s) continue;
    const list = by.get(x.item.kind) ?? [];
    list.push({ item: x.item, s });
    by.set(x.item.kind, list);
  }
  return [...by.entries()]
    .map(([kind, list]) => {
      list.sort((a, b) => b.s - a.s || a.item.label.localeCompare(b.item.label));
      return { kind, top: list[0].s, items: list.slice(0, max[kind] ?? FIND_MAX[kind]).map((x) => x.item) };
    })
    .sort((a, b) => Math.floor(b.top) - Math.floor(a.top) || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
    .map(({ kind, items }) => ({ kind, items }));
}

// The last few things a member picked, kept on this device per league, shown before anything is typed.
export interface Recent { kind: FindKind; key: string; label: string; sub?: string }
export const RECENT_MAX = 5;
export function withRecent(list: Recent[], r: Recent): Recent[] {
  return [r, ...list.filter((x) => !(x.kind === r.kind && x.key === r.key))].slice(0, RECENT_MAX);
}

// Words that read as a question for the league's voice rather than the name of something: they end in a question mark,
// start the way a question does and run to three words, or run to four. A name ("connor mcdavid", "the hip czechs") is
// none of those, so the offer to ask stays out of the way of a search (docs/DEVELOPMENT.md §9.117). The question is cut
// at what the chat box takes.
export const ASK_MAX = 300;
const ASKS = new Set(['who', 'whom', 'whose', 'what', 'when', 'where', 'why', 'how', 'which', 'should', 'can', 'could', 'is', 'are', 'was', 'do', 'does', 'did', 'will', 'would', 'tell', 'explain', 'compare']);
export function asksVoice(q: string): string | null {
  const t = q.replace(/\s+/g, ' ').trim();
  const words = t.split(' ').filter((w) => /[\p{L}\p{N}]/u.test(w));
  if (words.length < 2) return null;
  const asks = t.endsWith('?') || (words.length >= 3 && ASKS.has(words[0].toLowerCase())) || words.length >= 4;
  return asks ? t.slice(0, ASK_MAX) : null;
}
