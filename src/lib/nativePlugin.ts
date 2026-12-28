// One of the app's own native pieces (ios/App/App/*Plugin.swift, android/.../*Plugin.java), ready for the site to call.
//
// Capacitor hands the site a stand-in object for each plugin that answers ANY property with a function, `then`
// included. A promise that is handed such an object takes it for another promise, calls its `then`, and waits for an
// answer the phone never gives: the promise never settles, and every call queued behind it silently never happens
// (found 21 December 2026 by e2e/app-pool-pages.spec.ts: the Lock Screen card, the widget's numbers and the app lock
// all waited this way, docs/DEVELOPMENT.md §9.92). So the stand-in never travels through a promise or out of an async
// function bare. This returns a plain object carrying just the methods named, each calling through.
type StandIn = Record<string, (...args: unknown[]) => unknown>;
const met = new Map<string, StandIn>();   // two pieces of the site can use one plugin (the Lock Screen card and Siri's list of pools)

export function nativePlugin<T extends object>(name: string, methods: (keyof T & string)[]): Promise<T | null> {
  return import('@capacitor/core').then(({ registerPlugin }) => {
    const standIn = met.get(name) ?? registerPlugin<StandIn>(name);
    met.set(name, standIn);
    const held: Record<string, unknown> = {};
    for (const m of methods) held[m] = (...args: unknown[]) => standIn[m](...args);
    return held as T;
  }, () => null);
}
