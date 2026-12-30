import { isNativeApp } from './shell.ts';
import { plain, plainLine } from '../../supabase/functions/_shared/plainWords.ts';

// The store app says Challenges, the Board and prices where the site says Side Bets, the Book and odds (the list and the
// reason are in supabase/functions/_shared/plainWords.ts; docs/DEVELOPMENT.md §9.174). Every such word on a page goes through
// `said`: said('Side bets') for a sentence, said`${gm} took the pot` for one with a name in it, where only our own words
// are changed and never the name. A line the database or the league's voice wrote goes through `saidLine`. What a member
// wrote goes through neither. supabase/tests/plain-words.test.mjs reads every page and fails on a betting word that is in neither.
export function said(text: string): string;
export function said(parts: TemplateStringsArray, ...names: unknown[]): string;
export function said(text: string | TemplateStringsArray, ...names: unknown[]): string {
  const ours = isNativeApp() ? plain : (t: string) => t;
  if (typeof text === 'string') return ours(text);
  return text.reduce((line, part, i) => line + ours(part) + (i < names.length ? String(names[i]) : ''), '');
}

export const saidLine = (text: string): string => (isNativeApp() ? plainLine(text) : text);

// A pool game's own title is the database's ("Props · Week 15: BUF at KC" for a question sheet). Where a game is read it is
// put in the app's words, once, so every tab, heading, card and shared picture drawn from it has them
// (docs/DEVELOPMENT.md §9.185). A question's title is its host's and never comes this way.
export const titled = <T extends { title?: string | null }>(game: T): T => (isNativeApp() && game.title ? { ...game, title: plainLine(game.title) } : game);

// A question's rule is its host's and stays as written. The rule of a question the product asked itself (a pack's, or a
// match that settles from its fixture: "voided, every stake refunded") is ours, and says the app's words like the rest.
export const ruleSaid = (m: { rule: string; pack?: string | null; source?: { kind?: string } | null }): string =>
  (m.pack || m.source?.kind === 'result' ? saidLine(m.rule) : m.rule);

// A line of the coin history starts with the database's words and goes on, often, with a title a member wrote
// ("Won bet: Oilers by two"): the lead says the app's words, and what follows it stays as written.
export const reasonSaid = (reason: string): string => {
  const at = isNativeApp() ? reason.indexOf(': ') : -1;
  return at < 0 ? reason : plain(reason.slice(0, at + 2)) + reason.slice(at + 2);
};
