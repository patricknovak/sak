// Players named in the chat (docs/DEVELOPMENT.md §9.113): "McDavid is carrying that team" in a message, the voice's
// morning column, a line about a trade. This finds the names so the chat can make each one a tap that opens the
// player's card where the GM is. It errs on the side of leaving a word alone:
//   - only players worth talking about are known (the chat hands in everyone on a roster and the top of the ranking);
//   - a first and last name together match in any case ("connor mcdavid"); a last name alone has to be written with
//     its capital, be three letters or more, belong to one known player (or to one rostered player and none of the
//     other rostered ones), and not be a word people say anyway (Point, Power, Hill), a first name (Thomas, Connor) or
//     the name of someone in the league (a GM called Terry is not Troy Terry);
//   - accents never matter ("Stutzle" is Stützle), and a possessive or a full stop after the name is left outside it.
// Nothing is looked up anywhere: the words are matched against what the page already has.

export interface Named { id: number; name: string; last: string | null; rostered: boolean; rank: number | null }
export interface NameIndex { full: Map<string, number>; last: Map<string, number>; words: number }
export type NamePart = { text: string; id?: number };

// one character in, one character out, so a place in the folded text is the same place in what was written
const fold1 = (ch: string) => {
  if (ch === '’' || ch === '‘') return "'";
  const base = ch.normalize('NFD')[0] ?? ch;
  const low = base.toLowerCase();
  return low.length === 1 ? low : base;
};
export const foldSame = (s: string) => { let out = ''; for (let i = 0; i < s.length; i++) out += fold1(s[i]); return out; };

// last names that are also words, or first names: these need the first name beside them
const STOP = new Set(('point power wood hill strong young king price brown white green rose cross hall lee roy rich hart stone burns chase miles hope love '
  + 'best sharp small fast bear fox wolf will may march august chance frost winter summer day night gold silver black grey gray '
  + 'thomas paul james martin scott perry terry barrie ryan kyle jordan gregor allen tyler josh jack luke mark john mike matt adam alex sam ben dan tom tim joe max connor logan dylan '
  + 'holiday london paris berlin texas trade deal pick keeper bench start').split(' '));

const better = (a: Named, b: Named) => (a.rostered !== b.rostered ? (a.rostered ? -1 : 1) : (a.rank ?? 9999) - (b.rank ?? 9999));

// `skip`: words that are people or teams in this league, never a player's last name on their own
export function nameIndex(players: Named[], skip: string[] = []): NameIndex {
  const put = (by: Map<string, Named[]>, key: string, p: Named) => { if (key) by.set(key, [...(by.get(key) ?? []), p]); };
  const fulls = new Map<string, Named[]>(), lasts = new Map<string, Named[]>();
  for (const p of players) {
    const name = p.name.trim().replace(/\s+/g, ' ');
    if (!name.includes(' ')) continue;
    put(fulls, foldSame(name), p);
    const last = (p.last ?? name.split(' ').slice(1).join(' ')).trim().replace(/\s+/g, ' ');
    if (last) put(lasts, foldSame(last), p);
  }
  // two players by one name: the rostered one when he's the only one rostered, otherwise nobody
  const one = (list: Named[]) => {
    const s = [...list].sort(better);
    return s.length === 1 || (s[0].rostered && !s[1].rostered) ? s[0].id : -1;
  };
  const no = new Set([...STOP, ...skip.map((w) => foldSame(w.trim())).filter(Boolean)]);
  const full = new Map<string, number>(), last = new Map<string, number>();
  let words = 2;
  for (const [k, list] of fulls) { const id = one(list); if (id >= 0) { full.set(k, id); words = Math.max(words, k.split(' ').length); } }
  for (const [k, list] of lasts) {
    const id = one(list);
    if (id < 0) continue;
    // a last name of several words ("van Riemsdyk") is as good as a full name; one word has to pass the tests above
    if (k.includes(' ')) { full.set(k, id); continue; }
    if (k.length >= 3 && !no.has(k)) last.set(k, id);
  }
  return { full, last, words: Math.min(words, 4) };
}

const WORD = /\p{L}+(?:['’.-]\p{L}+)*\.?/gu;
const MAX_TAGS = 12;
// the end of a name as written: without a possessive or the sentence's full stop
const ends = (w: string) => {
  const out = [w];
  if (w.endsWith('.')) out.push(w.slice(0, -1));
  const bare = out[out.length - 1];
  if (/['’]s$/i.test(bare)) out.push(bare.slice(0, -2));
  return out;
};

export function tagNames(text: string, ix: NameIndex | null): NamePart[] {
  if (!ix || (!ix.full.size && !ix.last.size) || text.length < 4) return [{ text }];
  const toks: { s: number; e: number }[] = [];
  for (const m of text.matchAll(WORD)) toks.push({ s: m.index, e: m.index + m[0].length });
  const low = foldSame(text);
  const hits: { s: number; e: number; id: number }[] = [];
  for (let i = 0; i < toks.length && hits.length < MAX_TAGS; i++) {
    let found: { e: number; id: number; n: number } | null = null;
    // the longest run of words first: "James van Riemsdyk" before "van Riemsdyk"
    for (let n = Math.min(ix.words, toks.length - i); n >= 2 && !found; n--) {
      let joined = true;
      for (let j = i; j < i + n - 1; j++) if (toks[j + 1].s - toks[j].e !== 1 || !/[ \u00a0]/.test(text[toks[j].e])) { joined = false; break; }
      if (!joined) continue;
      const lastTok = toks[i + n - 1];
      for (const w of ends(text.slice(lastTok.s, lastTok.e))) {
        const e = lastTok.s + w.length;
        const id = ix.full.get(low.slice(toks[i].s, e).replace(/\u00a0/g, ' '));
        if (id != null) { found = { e, id, n }; break; }
      }
    }
    if (!found) {
      const t = toks[i], raw = text.slice(t.s, t.e);
      const cap = raw[0] !== raw[0].toLowerCase();
      if (cap) for (const w of ends(raw)) {
        const id = ix.last.get(low.slice(t.s, t.s + w.length));
        if (id != null) { found = { e: t.s + w.length, id, n: 1 }; break; }
      }
    }
    if (found) { hits.push({ s: toks[i].s, e: found.e, id: found.id }); i += found.n - 1; }
  }
  if (!hits.length) return [{ text }];
  const out: NamePart[] = [];
  let at = 0;
  for (const h of hits) {
    if (h.s > at) out.push({ text: text.slice(at, h.s) });
    out.push({ text: text.slice(h.s, h.e), id: h.id });
    at = h.e;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}
