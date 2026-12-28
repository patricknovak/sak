// Which games a Sports centre board is really showing (docs/DEVELOPMENT.md §9.143). ESPN's "now" is a football week, a
// soccer matchday, the last night of a season that has ended or the first of one to come, so a board that calls it all
// "Today" lies: these rules put each game under its own day. Pure, so sports-desk.test.mjs holds them.

// the date the way ESPN and the page's date strip both write it, in Eastern time like the rest of the league
export const etDate = (t: number) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
export const shiftDate = (d: string, n: number) => {
  const x = new Date(d + 'T12:00:00Z');
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
export const dayName = (d: string, today: string) => d === today ? 'Today' : d === shiftDate(today, -1) ? 'Yesterday' : d === shiftDate(today, 1) ? 'Tomorrow'
  : new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

interface Dated { at: string | null; state: 'pre' | 'in' | 'post'; postponed?: boolean }
export const gameDate = (g: Dated) => (g.at ? etDate(new Date(g.at).getTime()) : '');

// live first, then what's next by start time, then the finals
export const order = (a: Dated, b: Dated) => {
  const r = (g: Dated) => g.state === 'in' ? 0 : g.state === 'pre' && !g.postponed ? 1 : 2;
  return r(a) - r(b) || (r(a) === 2 ? (b.at ?? '').localeCompare(a.at ?? '') : (a.at ?? '').localeCompare(b.at ?? ''));
};

// a board's games day by day: today first, then the days to come, then the days gone, latest first
export function byDay<T extends Dated>(games: T[], today: string): { day: string; games: T[] }[] {
  const days = new Map<string, T[]>();
  // a game still on past midnight is tonight's whatever its date says
  for (const g of games) { const d = g.state === 'in' ? today : gameDate(g); days.set(d, [...(days.get(d) ?? []), g]); }
  const rank = (d: string) => (d === today ? 0 : d > today ? 1 : 2);
  return [...days].map(([day, list]) => ({ day, games: list.sort(order) }))
    .sort((a, b) => rank(a.day) - rank(b.day) || (rank(a.day) === 2 ? b.day.localeCompare(a.day) : a.day.localeCompare(b.day)));
}

// My sports has room for one day of each league: today's, else the next day it plays (within two
// weeks: February's spring training isn't tonight's board in December), else the last one it played (within the week)
export function boardDay<T extends Dated>(games: T[], today: string): { day: string; games: T[] } | null {
  const days = byDay(games, today);
  return days.find((d) => d.day === today) ?? days.find((d) => d.day > today && d.day <= shiftDate(today, 14)) ?? days.find((d) => d.day < today && d.day >= shiftDate(today, -7)) ?? null;
}

// a club's last game and the next one (or the one on now), from its season
export function lastAndNext<T extends Dated>(games: T[]): { last: T | null; next: T | null } {
  const inOrder = [...games].sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
  return { last: inOrder.filter((g) => g.state === 'post' && !g.postponed).pop() ?? null, next: inOrder.find((g) => g.state === 'in') ?? inOrder.find((g) => g.state === 'pre' && !g.postponed) ?? null };
}
