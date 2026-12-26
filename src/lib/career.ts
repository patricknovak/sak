// A player's seasons on his card (player-info). The NHL closed its statistics reports in December 2026, so a season it
// has no hits and blocks for any more comes apart, as `partial`, with those figures unknown. An unknown figure is a dash
// here and never a zero, and a season missing one the league scores has no points total: it would read too low.
import { calcFpts } from './format.ts';

export type CareerRow = Record<string, number | string | null>;
const unknown = (v: unknown) => v === null || v === '–';

export const careerRows = (d: { seasons?: CareerRow[]; partial?: CareerRow[] } | null | undefined): CareerRow[] =>
  [...(d?.seasons ?? []), ...(d?.partial ?? [])].sort((a, b) => Number(b.season) - Number(a.season));
export const careerCell = (v: CareerRow[string] | undefined) => (unknown(v) ? '–' : String(v ?? 0));
export const careerPoints = (r: CareerRow, weights: Record<string, number>) =>
  Object.entries(weights).some(([k, w]) => w && unknown(r[k])) ? null : calcFpts(Object.fromEntries(Object.entries(r).filter(([, v]) => !unknown(v))) as Record<string, number>, weights);
export const careerGaps = (rows: CareerRow[], keys: string[]) => rows.some((r) => keys.some((k) => unknown(r[k])));
