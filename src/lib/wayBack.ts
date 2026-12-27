// The way back to a pool, for a reminder that leaves this site (27 December 2026, docs/DEVELOPMENT.md §9.141): the invite the
// member came in by, kept on the phone. It opens the pool they are in (invite_seat, §9.131) where the app's own address
// opens whichever pool was last on the screen, or, on a device that isn't signed in, the front door. The code is one they
// were given: making a new link for a reminder would open a door the host may have shut.
import { appLink, inviteLink } from './host';

const KEY = (league: number) => `sp-way-back:${league}`;
export const keepWayBack = (league: number, code: string) => { try { localStorage.setItem(KEY(league), code); } catch { /* storage blocked: the app's own address does */ } };
export const wayBackCode = (league: number) => { try { return localStorage.getItem(KEY(league)); } catch { return null; } };
export function wayBack(league: number, path = '/'): string {
  const code = wayBackCode(league);
  return code ? inviteLink(code, { src: 'calendar' }) : appLink(path);
}
