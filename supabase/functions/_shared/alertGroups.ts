// What a member lets ring their phone (docs/DEVELOPMENT.md §9.78): every kind of alert belongs to a group a member
// can switch off on Profile. Switching a group off silences the push only; the bell inside the app still lists it.
// One list for the push function (which group an alert is in), the site (the switches) and migration 400 (which
// group names `push_prefs_set` takes; alert-groups.test.mjs keeps the SQL equal to this). A kind in no group always
// rings: a new kind of alert is heard until someone decides where it belongs.

export interface AlertGroup { id: string; title: string; blurb: string; kinds: string[]; for: 'fantasy' | 'predict' | 'both' }

export const ALERT_GROUPS: AlertGroup[] = [
  { id: 'lineup', for: 'fantasy', title: 'Your lineup', blurb: 'A starter is out tonight, a goalie of yours isn’t starting, a healthy player is sitting on IR.', kinds: ['lineup'] },
  { id: 'injury', for: 'fantasy', title: 'Injury news', blurb: 'A player on your roster is hurt, or back.', kinds: ['injury'] },
  { id: 'night', for: 'fantasy', title: 'Game night', blurb: 'A big night from one of your players, your matchup, a score that was corrected.', kinds: ['big_night', 'matchup', 'watch', 'correction'] },
  { id: 'trade', for: 'fantasy', title: 'Trades', blurb: 'An offer, an answer, a trade in the league.', kinds: ['trade'] },
  { id: 'draft', for: 'fantasy', title: 'The draft', blurb: 'You’re on the clock, and the run-up to draft night.', kinds: ['draft', 'draftprep'] },
  { id: 'calls', for: 'predict', title: 'Picks and deadlines', blurb: 'Your calls are about to close, a pick locks tomorrow, new questions or coins are in.', kinds: ['pool_closing', 'pool_day', 'pool_drop', 'pool_game', 'pool_new', 'survivor'] },
  { id: 'results', for: 'both', title: 'Results', blurb: 'A question settles, a challenge is answered, the week’s winners.', kinds: ['pool_settle', 'pool_settled', 'bet', 'weekly', 'money'] },
  { id: 'chat', for: 'both', title: 'Mentions', blurb: 'Someone @mentions you in the chat.', kinds: ['mention'] },
];

export const ALERT_GROUP_IDS = ALERT_GROUPS.map((g) => g.id);

export function alertGroup(kind: string | null | undefined): string | null {
  const k = String(kind ?? '');
  return ALERT_GROUPS.find((g) => g.kinds.includes(k))?.id ?? null;
}

// does this alert ring, given the groups the member switched off?
export const alertRings = (kind: string | null | undefined, muted: readonly string[] | null | undefined) => {
  const g = alertGroup(kind);
  return !g || !(muted ?? []).includes(g);
};

// Alerts with a clock on them: on an iPhone these come through a Focus (Apple's time-sensitive level; the member can
// still turn that off for the app in Settings). The draft clock, calls about to close, a starter who is out tonight.
export const TIME_SENSITIVE = new Set(['draft', 'pool_closing', 'lineup']);
