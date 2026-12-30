// A GM's draft queue: the players they have lined up, in order, and who the site takes for them when their clock runs out or
// autodraft is on. One list on two pages, the draft room and the cheat sheet, read and saved here (28 December 2026,
// docs/DEVELOPMENT.md §9.156). It is saved whole, so nothing is saved on a list that hasn't been read: one star tapped then
// would leave a queue of one.
import { useRef, useState } from 'react';
import { useRead, useWhenBack } from './back';
import { busy, cutOff } from './line';
import { useLeague } from './store';
import { got, supabase } from './supabase';

// The new list goes in before what came off it comes out. The other way round there was a moment with nothing queued: the
// clock could run out in it, and a line lost there left the queue empty.
async function put(team: number, ids: number[]): Promise<unknown> {
  if (ids.length) {
    const { error } = await supabase.from('draft_queue').upsert(ids.map((player_id, pos) => ({ team_id: team, player_id, pos })), { onConflict: 'team_id,player_id' });
    if (error) return error;
  }
  const off = supabase.from('draft_queue').delete().eq('team_id', team);
  return (await (ids.length ? off.not('player_id', 'in', `(${ids.join(',')})`) : off)).error;
}

/** `made`: how many picks are in. Each takes its player out of every queue, so the list is read again. `tell`: says a word to
 *  the GM. The queue is null until it has been read. */
export function useDraftQueue(made: number, tell: (words: string) => void) {
  const { me } = useLeague();
  const team = me && me.role !== 'spectator' ? me.id : null;
  const [queue, setQueue] = useState<number[] | null>(null);
  const [unsaved, setUnsaved] = useState(false);   // changed here, and not saved for want of a signal
  const changes = useRef(0), saving = useRef(false), next = useRef<number[] | null>(null);
  const [lost, again] = useRead(async () => {
    const at = saving.current ? -1 : changes.current;
    return { at, rows: team ? got(await supabase.from('draft_queue').select('player_id,pos').order('pos').order('player_id')) : null };
    // an answer from before the last change here is an older list, and one asked for while a list is being saved is half of one
  }, ({ at, rows }) => { if (rows && at === changes.current && !unsaved) setQueue(rows.map((r) => r.player_id)); }, [team, made]);

  const save = async (ids: number[]) => {
    if (!team) return;
    changes.current++;
    setQueue(ids);
    next.current = ids;
    if (saving.current) return;   // taps come faster than saves: one save at a time, always of the latest list
    saving.current = true;
    let error: unknown = null;
    while (next.current) { const list: number[] = next.current; next.current = null; error = await put(team, list); }
    saving.current = false;
    const out = !!error && cutOff(error);
    // kept either way and saved by itself; which it was decides the words (a busy server is not the reader's signal, §9.179)
    if (error && !(out && unsaved)) tell(!out ? 'Couldn’t save your queue. Try again.' : busy(error) ? 'Super Pools is busy just now. Your queue is saved as soon as it can be.' : 'No signal. Your queue is saved as soon as there is one.');
    setUnsaved(out);
    if (!out) void again();
  };
  useWhenBack(unsaved, () => save(next.current ?? queue ?? []));
  const toggle = (id: number) => {
    if (!queue) { tell('Your queue hasn’t loaded yet. Try again in a moment.'); void again(); return; }
    void save(queue.includes(id) ? queue.filter((x) => x !== id) : [...queue, id]);
  };
  return { queue, lost, again, save, toggle };
}
