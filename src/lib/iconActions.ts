// Press and hold the app's icon (docs/DEVELOPMENT.md §9.172): up to four places, the ones this member has. They were
// one list written into the app for everybody, so somebody who only plays in a pool about an awards night was offered
// "My lineup" and "Live scores". The site works them out from the member's own leagues and pools as it hands those to
// the phone (src/lib/poolShelf.ts), and the phone keeps them until they change; signing out takes them away.
// `symbol` is the picture on an iPhone (one of Apple's own), and Android has its own for each `id` (GlancePlugin.java).
import { withPage, type MyLeague } from './pageOf.ts';

export interface IconAction { id: string; title: string; sub: string; symbol: string; route: string }

const chat = (sub: string): IconAction => ({ id: 'chat', title: 'Chat', sub, symbol: 'bubble.left.and.bubble.right.fill', route: '/chat' });
const pools = (sub: string): IconAction => ({ id: 'pools', title: 'My pools', sub, symbol: 'list.bullet.rectangle.fill', route: '/pools' });

export function iconActions(mine: MyLeague[]): IconAction[] {
  // signed in and in nothing yet: the two things there are to do
  if (!mine.length) {
    return [
      { id: 'start', title: 'Start a pool', sub: 'About anything, for any group', symbol: 'plus.circle.fill', route: '/new' },
      { id: 'fans', title: 'Fan zones', sub: 'Your club, in depth', symbol: 'flame.fill', route: '/fans' },
    ];
  }
  if (withPage(mine, 'fantasy').length) {
    // somebody who only watches a league has its table, and no lineup to set
    const plays = withPage(mine, 'fantasy', true).length > 0;
    return [
      ...(plays ? [{ id: 'team', title: 'My lineup', sub: 'Set tonight’s lineup', symbol: 'person.3.fill', route: '/team' }] : []),
      { id: 'scores', title: 'Live scores', sub: 'Tonight’s games and points', symbol: 'sportscourt.fill', route: '/scoreboard' },
      ...(plays ? [] : [{ id: 'table', title: 'Standings', sub: 'Who’s ahead', symbol: 'crown.fill', route: '/standings' }]),
      chat('Your league’s talk'),
      pools('Every pool and league you’re in'),
    ];
  }
  return [
    { id: 'picks', title: 'My picks', sub: 'Make them before they lock', symbol: 'checkmark.circle.fill', route: '/picks' },
    { id: 'table', title: 'The table', sub: 'Who’s ahead', symbol: 'crown.fill', route: '/leaders' },
    chat('Your pool’s talk'),
    pools('Every pool you’re in'),
  ];
}
