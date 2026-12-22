// What a member can do from an alert without opening the app first (docs/DEVELOPMENT.md §9.70): each kind of alert
// belongs to a category, and a category has up to two buttons, each a page in the league the alert came from. The
// phone draws them when the alert is pressed and held (iPhone), expanded (Android's browsers) or hovered (desktop).
// One list for the three places that need it: the push function (which category an alert is in), the site's service
// worker (it is sent the buttons with each push) and the app's AppDelegate.swift, which has to name every category and
// button before an alert arrives; alert-actions.test.mjs keeps the Swift list equal to this one.
// A button only opens a page. Nothing is changed for the member from a lock screen: "Set my lineup" opens My Team on
// the Best lineup sheet (`?best=1`), which lists the changes and saves none until the GM presses its button.

export interface AlertAction { id: string; title: string; path: string }
export interface AlertCategory { id: string; actions: AlertAction[] }

export const ALERT_CATEGORIES: AlertCategory[] = [
  { id: 'lineup', actions: [{ id: 'team', title: 'Set my lineup', path: '/team?best=1' }, { id: 'players', title: 'Find a pickup', path: '/players' }] },
  { id: 'night', actions: [{ id: 'scoreboard', title: 'Live scores', path: '/scoreboard' }, { id: 'team', title: 'My lineup', path: '/team' }] },
  { id: 'trade', actions: [{ id: 'trades', title: 'See the offer', path: '/trades' }, { id: 'chat', title: 'Talk it over', path: '/chat' }] },
  { id: 'draft', actions: [{ id: 'draft', title: 'Make my pick', path: '/draft' }] },
  { id: 'calls', actions: [{ id: 'questions', title: 'Make my calls', path: '/questions' }, { id: 'leaders', title: 'The table', path: '/leaders' }] },
  { id: 'settled', actions: [{ id: 'leaders', title: 'See the table', path: '/leaders' }, { id: 'questions', title: 'What’s still open', path: '/questions' }] },
];

// which category an alert's kind belongs to; a kind that isn't listed gets no buttons and opens its own page as before
const BY_KIND: Record<string, string> = {
  lineup: 'lineup', injury: 'lineup',
  big_night: 'night', matchup: 'night', watch: 'night',
  trade: 'trade',
  draft: 'draft',
  pool_closing: 'calls', pool_drop: 'calls', pool_day: 'calls',
  pool_settle: 'settled',
};

export function alertCategory(kind: string | null | undefined): AlertCategory | null {
  const id = BY_KIND[String(kind ?? '')];
  return id ? ALERT_CATEGORIES.find((c) => c.id === id) ?? null : null;
}

// a button's page, by the ids an alert carries back from the phone
export function actionPath(category: string | null | undefined, action: string | null | undefined): string | null {
  return ALERT_CATEGORIES.find((c) => c.id === category)?.actions.find((a) => a.id === action)?.path ?? null;
}
