// Which place in the dock a page belongs to (docs/DEVELOPMENT.md §9.147): the `to` of a tab, or 'more'. A page the dock
// or More's list names lights that. Anything else (a question opened from a card, the sheet a tap leads to, a page this
// league's lists leave out) used to light nothing, which reads as being nowhere: it belongs with the list it is one of,
// and failing that to the place the member came from, where the light already is.
const PARENT: [string, string][] = [['/q/', '/questions'], ['/player/', '/players'], ['/fans', '/fans'], ['/centre/', '/centre/'], ['/sport/', '/sport/']];

export const onPage = (path: string, to: string): boolean => (to === '/' ? path === '/' : path.startsWith(to));

export function dockLit(path: string, dock: string[], more: string[], last: string): string {
  const own = dock.find((to) => onPage(path, to));
  if (own) return own;
  if (more.some((to) => onPage(path, to))) return 'more';
  const parent = PARENT.find(([p]) => path.startsWith(p))?.[1];
  if (parent) {
    const tab = dock.find((to) => to.startsWith(parent));
    if (tab) return tab;
    if (more.some((to) => to.startsWith(parent))) return 'more';
  }
  return last === 'more' || dock.includes(last) ? last : dock[0] ?? '/';
}
