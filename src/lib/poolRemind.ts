// "Remind the group" (docs/DEVELOPMENT.md §9.106): a pool lives in a group chat outside the app, so the reminder that
// works is a message there from a friend, naming who is still to pick. This writes that message from what the pool's
// home already knows (the next lock and who is missing from it, or the questions closing today and who hasn't called
// them); the member sends it themselves through the share sheet. Pure working-out, so the node tests can load it.

// "in about 3 hours": a group chat spans time zones, so never a clock time
export function inWords(ms: number) {
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 55) return `in ${min} minute${min === 1 ? '' : 's'}`;
  if (min < 90) return 'in about an hour';
  const h = Math.round(ms / 3.6e6);
  if (h < 36) return `in about ${h} hours`;
  return `in ${Math.round(ms / 864e5)} days`;
}
// "Sam", "Sam and Jo", "Sam, Jo and Riley", "Sam, Jo, Riley and 3 more"; the sender is "me", last
export function nameList(names: string[], me?: string | null) {
  const others = names.filter((n) => n !== me), mine = names.length - others.length > 0;
  const shown = others.slice(0, mine ? 3 : 4), rest = others.length - shown.length;
  const all = [...shown, ...(rest > 0 ? [`${rest} more`] : []), ...(mine ? ['me'] : [])];
  return all.length <= 1 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`;
}

export interface RemindIn {
  pool: string; me?: string | null; now: number;
  // the next pick that locks, and the members not yet in it (their names)
  lock?: { round: string; at: string; missing: string[] } | null;
  // the questions closing within a day, soonest first, and the members who haven't called every one of them
  closing?: { n: number; at: string; missing: string[] } | null;
}
// The message, or null when there is nobody to remind (only the sender is missing, or everyone is in). The lock comes
// first when both are due: a pick that locks can't be made afterwards.
export function remindText(a: RemindIn): string | null {
  const due = (at: string) => new Date(at).getTime() - a.now;
  const others = (m: string[]) => m.filter((n) => n !== a.me).length;
  const lock = a.lock && due(a.lock.at) > 0 && others(a.lock.missing) > 0 ? a.lock : null;
  const closing = a.closing && a.closing.n > 0 && due(a.closing.at) > 0 && others(a.closing.missing) > 0 ? a.closing : null;
  if (lock) {
    const round = lock.round[0].toUpperCase() + lock.round.slice(1);
    const one = lock.missing.length === 1;
    return `${round} in ${a.pool} locks ${inWords(due(lock.at))}, and ${nameList(lock.missing, a.me)} still ${one ? 'has' : 'have'} to pick.`;
  }
  if (closing) {
    const one = closing.missing.length === 1;
    return `${closing.n === 1 ? 'A question closes' : `${closing.n} questions close`} ${inWords(due(closing.at))} in ${a.pool}, and ${nameList(closing.missing, a.me)} ${one ? 'hasn’t' : 'haven’t'} called ${closing.n === 1 ? 'it' : 'them all'} yet.`;
  }
  return null;
}

// "Who's in" (src/components/PoolCrew.tsx, docs/DEVELOPMENT.md §9.139): the message that follows the invite. The first
// one could only say "join my pool"; once somebody has, this one says who. The sender is "I", last, and the names are the
// others in the pool. What to come for is the playoff bracket when there is one, open or on its way, else the question
// closing soonest.
export interface CrewIn {
  pool: string; others: string[];
  // the bracket, as a sentence starts it ("The playoff bracket"), with when it opens or, once it's on, when it locks
  bracket?: { what: string; opens?: string; locks?: string } | null;
  question?: string | null;
}
export function crewText(a: CrewIn): string {
  const names = a.others.map((n) => n.trim()).filter(Boolean);
  const list = [...names.slice(0, 3), ...(names.length > 3 ? [`${names.length - 3} more`] : [])];
  const who = list.length ? `${list.join(', ')} and I are` : 'I’m';
  const b = a.bracket;
  const why = b?.locks ? ` ${b.what} is open, and locks ${b.locks}.` : b?.opens ? ` ${b.what} opens ${b.opens}.` : a.question ? ` First up: “${a.question}”` : '';
  return `${who} in ${a.pool} on Super Pools. Join us!${why} Pick a name and you’re in. Free, never money.`;
}
// the names as a heading says them: "Sam", "Sam and Jo", "Sam, Jo and Riley"
export const crewNames = (others: string[]) => nameList(others.map((n) => n.trim()).filter(Boolean));
