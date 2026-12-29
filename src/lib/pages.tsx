// Every page, each with the address it is opened at, so a finger landing on a link fetches the page it leads to and the
// places in the dock are ready before they are tapped (part.tsx, docs/DEVELOPMENT.md §9.153). A new page is added here and
// given its route in main.tsx.
import type { ComponentType } from 'react';
import { Spinner } from '../components/ui';
import { firstPage } from './native';
import { A_PAGE, fetchAhead, part, type Part } from './part';
import { openedAt, type Kind } from './pagePaths';

const known: { at: string; kind?: Kind; fetch: () => Promise<void> }[] = [];
export const Loading = () => <div className="late grid min-h-[50dvh] place-items-center"><Spinner className="h-8 w-8" /></div>;

// `at` and `kind`: where it opens, as pagePaths.ts reads them
function page<P extends object = object>(at: string, load: () => Promise<{ default: ComponentType<P> }>, kind?: Kind): Part<P> {
  // the first page drawn takes the app's launch picture down
  const it = part(load, <Loading />, A_PAGE, firstPage);
  known.push({ at, kind, fetch: it.fetch });
  return it;
}

export const fetchPage = (path: string, kind?: Kind | null) => Promise.all(openedAt(known, path, kind).map((p) => p.fetch()));

// the page a link leads to starts on its way as the finger lands, or as a mouse comes over it
let kindOpen: Kind | null = null;
export const linksLeadFrom = (kind: Kind | null) => { kindOpen = kind; };
export function startLinksAhead() {
  const over = (e: Event) => {
    const to = (e.target as Element | null)?.closest?.('a[href^="#/"]')?.getAttribute('href');
    if (to) void fetchAhead(() => fetchPage(to.slice(1), kindOpen));
  };
  for (const on of ['pointerdown', 'pointerover', 'focusin']) document.addEventListener(on, over, { passive: true, capture: true });
}

// a league's home loads like every other page (24 November 2026): a stranger opening an invite or the start page was
// downloading the hockey league's home, its charts and its cards to see neither
export const Home = page('/', () => import('../pages/Home'), 'fantasy');
export const MyTeam = page('/team', () => import('../pages/MyTeam'), 'fantasy');
export const Players = page('/players', () => import('../pages/Players'));
export const Chat = page('/chat', () => import('../pages/Chat'));
export const Standings = page('/standings', () => import('../pages/Standings'));
export const Trades = page('/trades', () => import('../pages/Trades'));
export const Money = page('/money', () => import('../pages/Money'));
export const Bets = page('/bets', () => import('../pages/Bets'));
export const LeaguePage = page('/league', () => import('../pages/League'));
export const Commish = page('/commish', () => import('../pages/Commish'));
export const Profile = page('/profile', () => import('../pages/Profile'));
export const News = page('/news', () => import('../pages/News'));
export const PlayerPage = page('/player', () => import('../pages/PlayerPage'));
export const Features = page('/features', () => import('../pages/Features'));
export const Costs = page('/costs', () => import('../pages/Costs'));
export const Platform = page('/platform', () => import('../pages/Platform'));
// an invite's page: only someone following an invite link needs it
export const Join = page('/join', () => import('../pages/Join'));
export const Start = page('/start', () => import('../pages/Start'));
export const NewPool = page('/new', () => import('../pages/NewPool'));
export const Privacy = page('/privacy', () => import('../pages/Privacy'));
export const Terms = page('/terms', () => import('../pages/Terms'));
export const Survivor = page('/survivor', () => import('../pages/Survivor'));
export const Predictor = page('/predictor', () => import('../pages/Predictor'));
export const Picks = page('/picks', () => import('../pages/Picks'));
export const SportCentre = page('/sport', () => import('../pages/SportCentre'));
export const Sports = page('/sports', () => import('../pages/Sports'));
export const RoundCentre = page('/centre', () => import('../pages/RoundCentre'));
export const Calibration = page('/calibration', () => import('../pages/Calibration'));
export const DraftTV = page('/draft/tv', () => import('../pages/DraftTV'));
export const DraftCentre = page('/draft', () => import('../pages/DraftCentre'));
export const Scoreboard = page('/scoreboard', () => import('../pages/Scoreboard'));
export const Performance = page('/performance', () => import('../pages/Performance'));
export const NHL = page('/nhl', () => import('../pages/NHL'));
// the fan zones' own frame, for somebody signed out or in no league
export const PublicFans = part(() => import('../pages/PublicFans'), <Loading />, A_PAGE, firstPage);
export const FansIndex = page('/fans', () => import('../pages/FansIndex'));
export const FansAbout = page('/fans/about', () => import('../pages/FansAbout'));
export const FanZone = page('/fans/', () => import('../pages/FanZone'));
export const SportFanZone = page('/fans/', () => import('../pages/SportFanZone'));
export const FanPulse = page('/fans/', () => import('../pages/FanPulse'));
export const Yahoo = page('/yahoo', () => import('../pages/Yahoo'));
export const YahooLeague = page('/yahoo/', () => import('../pages/YahooLeague'));
export const Pools = page('/pools', () => import('../pages/Pools'));
export const Rink = page('/rink', () => import('../pages/Rink'));
export const RodHockey = page('/rod', () => import('../pages/RodHockey'));
export const BracketSheet = page('/bracket-sheet', () => import('../pages/BracketSheet'));
// a prediction pool's pages (migration 145), all in one file
const pool = () => import('../pages/Pool');
export const PoolHome = page('/', async () => ({ default: (await pool()).PoolHome }), 'predict');
export const Questions = page('/questions', async () => ({ default: (await pool()).Questions }));
export const Question = page('/q', async () => ({ default: (await pool()).Question }));
export const PoolLeaders = page('/leaders', async () => ({ default: (await pool()).PoolLeaders }));
export const PoolHost = page('/host', async () => ({ default: (await pool()).PoolHost }));
