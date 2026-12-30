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
