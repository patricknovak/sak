// "Open a pool" in Siri, Spotlight and Shortcuts (the iPhone and iPad app only, docs/DEVELOPMENT.md §9.107): the app
// needs the member's own leagues and pools by name to offer them. The site reads the list it already has a function
// for (my_pools) once as the app opens and when the member moves to another pool, and hands the phone just a name,
// the web name and the kind of each (LiveNightPlugin.pools keeps them; AppShortcuts.swift offers them). Signing out
// hands over an empty list. An app from before the phone knew how refuses the call, and nothing else changes.
import { useEffect } from 'react';
import { lockNightHere } from './liveNight';
import { nativePlugin } from './nativePlugin';
import { rpc } from './supabase';

export type ShelfPool = { slug: string; name: string; kind: string };
type Shelf = { pools: (a: { pools: ShelfPool[] }) => Promise<unknown> };
let held: Promise<Shelf | null> | null = null;
let sent: string | null = null;

export function sendPools(pools: ShelfPool[]) {
  if (!lockNightHere()) return;
  const json = JSON.stringify(pools);
  if (json === sent) return;
  sent = json;
  held ??= nativePlugin<Shelf>('LiveNight', ['pools']);
  void held.then((p) => p?.pools({ pools })).catch(() => { sent = null; });
}

// `user`: the signed-in account, null once signed out, undefined while that isn't known yet
export function usePoolShelf(user: string | null | undefined, leagueId: number | null | undefined) {
  useEffect(() => {
    if (!lockNightHere() || user === undefined) return;
    if (!user) { sendPools([]); return; }
    let live = true;
    rpc<Partial<ShelfPool>[]>('my_pools').then((rows) => {
      if (!live) return;
      sendPools((rows ?? []).flatMap((r) => (r.slug && r.name ? [{ slug: r.slug, name: r.name, kind: r.kind === 'fantasy' ? 'fantasy' : 'predict' }] : [])));
    }, () => undefined);
    return () => { live = false; };
  }, [user, leagueId]);
}
