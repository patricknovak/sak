// What a GM saved for the days ahead, date by date: each player's place that day. No imports, so the tests read it as it is.
export type SavedDays = Map<string, Map<number, string>>;

// A day ahead, before anyone touches it: its own saved lineup, else the last one saved before it (`from` is the date it comes
// from), else today's, the way it will be that morning. IR is set by hand, so a player on it stays there and a saved
// lineup never puts anyone on it.
export function dayAhead(rows: { player_id: number; slot: string }[], saved: SavedDays, d: string): { slots: Map<number, string>; from: string | null } {
  let from: string | null = null;
  for (const k of saved.keys()) if (k <= d && (!from || k > from)) from = k;
  const base = from ? saved.get(from)! : null;
  const slots = new Map(rows.map((r): [number, string] => {
    const s = base ? base.get(r.player_id) : r.slot;
    return [r.player_id, r.slot === 'IR' ? 'IR' : !s || s === 'IR' ? 'BN' : s];
  }));
  return { slots, from };
}

// the saved days with what has just been saved laid over them; null takes a day's own lineup away again
export function laidOver(saved: SavedDays, days: Map<string, Map<number, string> | null>): SavedDays {
  const out = new Map(saved);
  for (const [d, slots] of days) { if (slots) out.set(d, slots); else out.delete(d); }
  return out;
}
