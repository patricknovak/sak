// Whose alerts a phone in the store app has (docs/DEVELOPMENT.md §9.188). The app hears who is signed in, at its start
// and each time that changes, and this says when the device is to be signed up again with the database
// (push_device_register, which signs it up for every seat the member has).
//
//  - Somebody is signed in as the app starts: once the first screen is up, never in its way. A token Apple or Google
//    changed and a seat taken on the web are picked up here.
//  - Nobody is: nothing. The database can only refuse a device with no member.
//  - Somebody signs in later: at once. Signing out let the device go (letAlertsGo in src/lib/native.ts), so the same
//    member coming back is signed up again like anybody else.
//  - The same member again (a sign-in renewed, the app brought back to the front): nothing.
//
// `Rings` is who the device was last signed up for while the app has been open: undefined before anything is known.
export type Rings = string | null | undefined;
export const AFTER_FIRST_SCREEN = 4000;

export function ringsNext(rings: Rings, user: string | null): { rings: Rings; wait: number | null } {
  if (user === rings) return { rings, wait: null };
  return { rings: user, wait: user === null ? null : rings === undefined ? AFTER_FIRST_SCREEN : 0 };
}
