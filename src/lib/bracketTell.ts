// The bracket is on: tell the group (26 December 2026, docs/DEVELOPMENT.md §9.47). The host adds the bracket at eleven on
// a Sunday night and the friends are in a group chat somewhere else, so what gets it filled in is a message there. The
// phone that added a bracket keeps its id until the message is sent or put away, and the pool's home shows it
// (src/components/BracketTell.tsx). Kept free of the page and the server so the node tests can load it.
const KEY = 'sp-bracket-tell';
const read = (): number[] => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : []; } catch { return []; } };
const write = (ids: number[]) => { try { localStorage.setItem(KEY, JSON.stringify(ids.slice(-20))); } catch { /* private mode */ } };
export const markBracketTell = (id: unknown) => { const n = Number(id); if (Number.isInteger(n) && n > 0) write([...read().filter((x) => x !== n), n]); };
export const clearBracketTell = (id: number) => write(read().filter((x) => x !== id));

// the bracket this phone added and hasn't told the group about, while it can still be filled in
export function bracketToTell<G extends { id: number; kind: string; status: string; next_lock: string | null }>(games: G[] | null | undefined, now = Date.now()): G | null {
  const ids = read();
  return ids.length ? (games ?? []).find((g) => g.kind === 'bracket' && g.status === 'open' && !!g.next_lock && Date.parse(g.next_lock) > now && ids.includes(g.id)) ?? null : null;
}

// a group chat spans time zones and is read hours later: the day and the hour in New York, named, never "in 3 hours"
const DAY = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/New_York' });
const HOUR = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' });
export const lockEt = (iso: string) => `${DAY.format(new Date(iso))} at ${HOUR.format(new Date(iso)).replace(':00', '').replace(/\s/g, ' ')} Eastern`;
export const bracketText = (what: string, pool: string, lock: string) =>
  `${what} is open in ${pool}. Pick every winner through to the final before the first game, ${lockEt(lock)}. New here? Pick a name and you’re in.`;
