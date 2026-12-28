// A move in the league, the same words wherever one is listed (the home page's League transactions, a team's own page):
// its mark, what happened, and what it cost where dollars show (the store app shows none, docs/DEVELOPMENT.md §9.70).
import { moneyShown } from './features';

const MARK: Record<string, string> = { add: '➕', drop: '➖', trade: '🔄', draft: '📋', keeper: '🔒', release: '↩️', commish: '🛠️' };
const VERB: Record<string, string> = { add: 'added', drop: 'dropped', trade: 'came in a trade', draft: 'drafted', keeper: 'kept', release: 'released', commish: 'moved by the commissioner' };

export const moveMark = (type: string): string => MARK[type] ?? '•';
export const moveWords = (x: { type: string; fee?: number | null }): string => `${VERB[x.type] ?? x.type}${x.fee && moneyShown() ? ` · $${x.fee}` : ''}`;
