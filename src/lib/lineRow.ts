// What comes down a live line is a row only when the database says so (31 December 2026, docs/DEVELOPMENT.md §9.190).
//
// A line that hears a table move is told three kinds of thing: a row; a row cut short because it was too big to send
// (its long fields left out); and a notice that it may not read that table at all, which has no row in it. The notice
// goes to every line of a role with no right to read the table's key, once for every row that moves there, in any
// league. That is the database's own rule (`realtime.apply_rls`), and the signed-out role may read none of our tables.
// The library hands all three on in the same shape, the notice as an empty row.
//
// So a member's line that had become a stranger's (`whose` in supabase.ts says how) was told an empty row whenever
// anybody said anything anywhere. The chat's badge took one for a message with no channel, and the whole app went to
// its error screen. `realtimeChannel` (supabase.ts) asks these before a page hears anything.
export type Heard = { errors?: unknown } | null | undefined;

// the database sends a list; the protocol's own page calls it a string, so one is read as a list of one
const flags = (p: Heard): unknown[] => { const e = p?.errors; return Array.isArray(e) ? e : e ? [e] : []; };
// anything the database flagged: the notice, and the row cut short, which a page can't trust either
export const notARow = (p: Heard): boolean => flags(p).length > 0;
// the notice itself: this line isn't the member's
export const turnedAway = (p: Heard): boolean => flags(p).some((e) => /^Error 401\b/.test(String(e)));

// A line told so is handed the member's sign-in: no sooner than this after the last time, and this many times with no row
// heard in between. After that it can't be made the member's from here: it says it is down once (`CHANNEL_ERROR`, the
// library's own word, on which the store opens a new one), and from then on only says when something moved.
export const AGAIN_AFTER = 15_000;
export const TRIES = 2;
// The database takes a new sign-in for a line between one and five seconds after it is handed over, so what moved
// meanwhile is read this long after.
export const LISTENING_AFTER = 6_000;
// What a line says to whoever opened it when a row moved that it was not told: read it. A word of ours, beside the
// library's own (`SUBSCRIBED`, `CHANNEL_ERROR`...), so nothing takes it for a line that has just opened.
export const MISSED = 'MISSED';

// What a line does about something it was told that isn't a row. One rule, here, so it is tried without a line.
// `owed`: it was told it may not read, so what moved meanwhile has still to be read. `tries`: the sign-ins handed to it with
// no row heard since. `last`: when it last did anything about a notice. `down`: it can't be made the member's from here.
export type Line = { owed: boolean; tries: number; last: number; down: boolean };
export const newLine = (): Line => ({ owed: false, tries: 0, last: 0, down: false });
// 'hand': hand it the member's sign-in, and have what moved read once the database listens again. 'read': have what moved
// read now. 'down': say it is down, and have what moved read. Nothing: it did something about a notice a moment ago.
export type Answer = 'hand' | 'read' | 'down' | null;
export function told(line: Line, p: Heard, now: number): Answer {
  const again = now - line.last >= AGAIN_AFTER;
  if (!turnedAway(p)) { if (again) line.last = now; return again ? 'read' : null; } // a row too big to send is read instead
  line.owed = true;
  if (!again) return null;
  line.last = now;
  if (line.down) return 'read'; // all it can say is that something moved
  if (line.tries < TRIES) return 'hand';
  line.down = true;
  return 'down';
}
// A row came down it, so the line is the member's: one that was a stranger's until now (the library hands a renewed sign-in
// to every open line itself) is owed what it missed. Answers whether it is.
export function heardRow(line: Line): boolean {
  line.tries = 0;
  line.down = false;
  return line.owed;
}
