// Which page an address opens, for fetching it before the tap (src/lib/pages.tsx, docs/DEVELOPMENT.md §9.153). `at` is the
// start of the address, with a slash at the end for only what is under it; `kind` is for a page only that kind of league has.
export type Kind = 'fantasy' | 'predict';
export interface PagePath { at: string; kind?: Kind }

// those that say the most of the address: "/fans/EDM" is a club's zone, "/fans" is all of them. More than one where the
// same address can be any of them ("/fans/nfl/KC"); none where no page is
export function openedAt<P extends PagePath>(pages: P[], path: string, kind?: Kind | null): P[] {
  const at = path.replace(/[?#].*$/, '') || '/';
  const here = pages.filter((p) => (!p.kind || !kind || p.kind === kind)
    && (p.at === '/' ? at === '/' : p.at.endsWith('/') ? at.startsWith(p.at) : at === p.at || at.startsWith(`${p.at}/`)));
  const most = Math.max(0, ...here.map((p) => p.at.length));
  return here.filter((p) => p.at.length === most);
}
