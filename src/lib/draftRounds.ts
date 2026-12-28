// How many rounds a league's draft should have, worked out as the database does (`_draft_rounds`, migration 415): one for
// every place on the roster, IR aside, less the keepers once a team has anybody to keep. A new league's first draft fills
// the whole roster, whatever it means to keep next year.
type Roster = Record<string, number> | null | undefined;
export const rosterSize = (roster: Roster) => Object.entries(roster ?? {}).filter(([k]) => k !== 'IR').reduce((n, [, v]) => n + (v ?? 0), 0);
export const draftRounds = (roster: Roster, keepers: number, anybody: boolean) => rosterSize(roster) - (anybody ? keepers : 0);

/** The roster and the rounds can still change: before the season, and before the draft order is drawn. */
export const rosterOpen = (phase: string, draft: { status: string; order_set: boolean } | null | undefined) =>
  ['keepers', 'predraft', 'offseason'].includes(phase) && !draft?.order_set && draft?.status !== 'live' && draft?.status !== 'paused';
