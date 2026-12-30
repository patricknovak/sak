// The picture Apple's own set (SF Symbols) has for each of our pages, for what an iPad draws itself: its menu bar
// (docs/DEVELOPMENT.md §9.173). Each is as near as that set comes to the page's own icon in the dock and in More
// (src/components/Layout.tsx), and each has been there since iOS 16, the oldest the app runs on.
const SYMBOLS: Record<string, string> = {
  '/': 'house',
  '/team': 'person.3',
  '/scoreboard': 'sportscourt',
  '/chat': 'bubble.left.and.bubble.right',
  '/nhl': 'tv',
  '/sport': 'tv',
  '/centre': 'tv',
  '/sports': 'globe',
  '/picks': 'checkmark.circle',
  '/questions': 'sparkles',
  '/predictor': 'target',
  '/survivor': 'shield',
  '/leaders': 'crown',
  '/standings': 'trophy',
  '/draft': 'list.clipboard',
  '/players': 'person.2',
  '/trades': 'arrow.left.arrow.right',
  '/performance': 'chart.bar',
  '/bets': 'dice',
  '/money': 'wallet.pass',
  '/league': 'building.columns',
  '/fans': 'flame',
  '/rink': 'gamecontroller',
  '/rod': 'gamecontroller',
  '/pools': 'list.bullet.rectangle',
  '/profile': 'person.crop.circle',
  '/features': 'lightbulb',
  '/commish': 'wrench',
  '/host': 'wand.and.stars',
};

export const symbolFor = (route: string) => SYMBOLS[route] ?? SYMBOLS[`/${route.split('/')[1]}`] ?? 'square.grid.2x2';
