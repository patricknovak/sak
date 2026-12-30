// What the phone itself knows of a member's leagues and pools (the store apps only). The site reads the list it already
// has a function for (my_pools) once as the app opens and when the member moves to another pool, and hands the phone:
//  - on an iPhone and an iPad just a name, the web name and the kind of each, for "Open a pool" in Siri, Spotlight and
//    Shortcuts (docs/DEVELOPMENT.md §9.107; LiveNightPlugin.pools keeps them, AppShortcuts.swift offers them)
//  - the places the app's icon offers when it is pressed and held (§9.172, src/lib/iconActions.ts), Android's too
//  - the pages of the league or pool that is open, for an iPad's menu bar and its keyboard (§9.173)
// Signing out hands over empty lists. An app from before the phone knew how refuses the call, and nothing else changes.
import { useEffect } from 'react';
import { glanceHere } from './glance';
import { iconActions, type IconAction } from './iconActions';
import { knowSlugs, lockNightHere } from './liveNight';
import { nativePlugin } from './nativePlugin';
import type { MyLeague } from './pageOf';
import { rpc } from './supabase';
import { symbolFor } from './symbols';

export type ShelfPool = { slug: string; name: string; kind: string };
// a page in the menu bar: the dock's have no group, More's have the heading they are under
type Place = { title: string; route: string; symbol: string; group?: string };
type Lists = { pools: ShelfPool[]; actions: IconAction[]; places: Place[] };
type Shelf = { [K in keyof Lists]: (list: Partial<Lists>) => Promise<unknown> };
let held: Promise<Shelf | null> | null = null;
const sent: { [K in keyof Lists]?: string } = {};

function hand<K extends keyof Lists>(what: K, list: Lists[K]) {
  // Siri and the menu bar are Apple's; the icon's places are on both
  if (!glanceHere() || (what !== 'actions' && !lockNightHere())) return;
  const json = JSON.stringify(list);
  if (json === sent[what]) return;
  sent[what] = json;
  held ??= nativePlugin<Shelf>(lockNightHere() ? 'LiveNight' : 'Glance', lockNightHere() ? ['pools', 'actions', 'places'] : ['actions']);
  void held.then((p) => p?.[what]({ [what]: list })).catch(() => { delete sent[what]; });
}

// `user`: the signed-in account, null once signed out, undefined while that isn't known yet
export function usePoolShelf(user: string | null | undefined, leagueId: number | null | undefined) {
  useEffect(() => {
    if (!glanceHere() || user === undefined) return;
    if (!user) { hand('pools', []); hand('actions', []); hand('places', []); return; }
    let live = true;
    rpc<MyLeague[]>('my_pools').then((rows) => {
      if (!live) return;
      const mine = rows ?? [];
      knowSlugs(mine);
      hand('pools', mine.flatMap((r) => (r.slug && r.name ? [{ slug: r.slug, name: r.name, kind: r.kind === 'fantasy' ? 'fantasy' : 'predict' }] : [])));
      hand('actions', iconActions(mine));
    }, () => undefined);
    return () => { live = false; };
  }, [user, leagueId]);
}

// every page there is to go to, the dock's first (src/components/Layout.tsx)
export function usePlaces(pages: { to: string; label: string; group?: string }[]) {
  const json = JSON.stringify(pages.map((i): Place => ({ title: i.label, route: i.to, symbol: symbolFor(i.to), group: i.group })));
  useEffect(() => hand('places', JSON.parse(json) as Place[]), [json]);
}
