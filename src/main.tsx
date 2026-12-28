import { StrictMode, useEffect, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import './fonts.css';
import './index.css';
import { LeagueProvider, useLeague } from './lib/store';
import { configured } from './lib/supabase';
import { RinkInvites } from './components/rink/RinkInvites';
import { ShareInSheet } from './components/ShareInSheet';
import { Layout } from './components/Layout';
import { PlayerInfoProvider } from './lib/playerInfo';
import { LiveRoomProvider } from './lib/liveRoom';
import { GameSheetProvider } from './components/GameSheet';
import { AppLockGate } from './components/AppLock';
import { PageOf } from './components/PageOf';
import { ToastHost } from './components/ui';
import { ErrorBoundary, SheetBoundary, reloadForNewVersion } from './components/ErrorBoundary';
import { ConsentBanner } from './components/ConsentBanner';
import { initAnalytics, trackPageView } from './lib/analytics';
import { initErrorReports } from './lib/errors';
import { PRODUCT } from './lib/brand';
import { isProductHost } from './lib/host';
import { ProductMark } from './components/Brand';
import { AiAsk } from './components/AiAsk';
import { signOut } from './lib/guest';
import { firstPage, startNative } from './lib/native';
import { startKeyboard } from './lib/keyboard';
import { startStrip } from './lib/strip';
import { followWidth } from './lib/textSize';
import { PagePlace } from './lib/place';
import { onlyAhead } from './lib/part';
import {
  Bets, BracketSheet, Calibration, Chat, Commish, Costs, DraftCentre, DraftTV, FanPulse, FanZone, FansAbout, FansIndex,
  Features, Home, Join, LeaguePage, Money, MyTeam, NHL, NewPool, News, Performance, Picks, Platform, PlayerPage,
  Players, PoolHome, PoolHost, PoolLeaders, Pools, Predictor, Privacy, Profile, PublicFans, Question, Questions, Rink,
  RodHockey, RoundCentre, Scoreboard, SportCentre, SportFanZone, Sports, Standings, Start, Survivor, Terms, Trades,
  Yahoo, YahooLeague, Loading, startLinksAhead,
} from './lib/pages';
import { startSeatKeep } from './lib/seatKeep';
import { takeAboutFromLink } from './lib/aboutParam';

// before analytics reads the address: a visitor's own sentence never rides in a page view
takeAboutFromLink();
initAnalytics();
initErrorReports();
if (configured) startSeatKeep();

// Vite fires this when a lazily-loaded page can't be fetched (a new deploy replaced it, or the connection dropped): the
// app reloads once rather than leaving a blank screen, and a second failure inside the guard's window shows the error
// (one listener since 4 November 2026; reloadForNewVersion shares its guard with the ErrorBoundary)
// A page only fetched ahead of time can wait: it is asked for again when it is opened (part.tsx)
window.addEventListener('vite:preloadError', (e) => { if (!onlyAhead() && reloadForNewVersion()) e.preventDefault(); });
import Login from './pages/Login';
import { AccountFoot } from './components/DeleteAccount';
import { InviteBox } from './components/InviteBox';
import { NoPoolWords } from './components/NoPoolWords';
import { YahooReturnHandler } from './components/YahooConnect';
import { Ico } from './components/Ico';

// a #/p/<pool> link followed without a reload: reload, so the pool in the link opens
function Reopen() {
  useEffect(() => { location.reload(); }, []);
  return <Loading />;
}

// HashRouter page views for GA4 (only after consent; no-op when the ID is empty)
function AnalyticsRoute() {
  const { pathname, search } = useLocation();
  useEffect(() => { trackPageView(`${pathname}${search}`); }, [pathname, search]);
  return null;
}

// what only a fantasy league has, opened in the member's fantasy league whichever league is open (PageOf)
const fantasy = (page: ReactNode, home?: string, own?: boolean) => <PageOf kind="fantasy" home={home} own={own}>{page}</PageOf>;
// a team's page; in a prediction pool nobody has one, and a link to it opens that member's messages
function TeamOf() {
  const { id } = useParams();
  return useLeague().kind === 'predict' ? <Navigate to={`/chat?gm=${id}`} replace /> : <MyTeam />;
}

function App() {
  const { ready, session, me, kind, loadFailed, retryLoad } = useLeague();
  const { pathname } = useLocation();
  // a slow line keeps the launch picture a second and a half, then shows the page as it stands; the sign-in, an invite
  // and the other pages outside the routes below have half a second to arrive
  useEffect(() => { const t = setTimeout(firstPage, ready ? 500 : 1500); return () => clearTimeout(t); }, [ready]);
  if (!configured) {
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div className="card max-w-md p-6">
          <div className="text-4xl"><Ico e="✨" /></div>
          <h1 className="h-display mt-2 text-2xl">{PRODUCT.name}</h1>
          <p className="mt-2 text-sm text-mute">This build has no database configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in <code>.env</code>.</p>
        </div>
      </div>
    );
  }
  if (!ready) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <div className="flex flex-col items-center gap-4">
          <div className="relative h-20 w-20">
            <div className="absolute inset-0 animate-glow rounded-[24px] bg-goal/40 blur-2xl" />
            {/* the product's own mark on its own addresses; SaK's crest only on SaK's (a pool link never opens on a hockey badge) */}
            {isProductHost() ? <span className="relative grid h-20 w-20 animate-pulse place-items-center"><ProductMark size={80} /></span> : <img src="./icon.svg" alt="" className="relative h-20 w-20 animate-pulse" />}
          </div>
          <div className="h-display text-shine text-xl tracking-[.2em]">{PRODUCT.name}</div>
        </div>
      </div>
    );
  }
  // an invite link opens its own page, signed in or not
  const join = pathname.match(/^\/join\/([a-z0-9-]+)/i);
  if (join) return <Join code={join[1]} />;
  // asking for a league is open to anyone
  if (pathname === '/start') return <Start />;
  // so is starting a prediction pool (migration 153)
  if (pathname === '/new') return <NewPool />;
  // and the privacy note (what we keep, who sees it), linked from the consent banner and the landing page
  if (pathname === '/privacy') return <Privacy />;
  // and the terms of use beside it (28 October 2026)
  if (pathname === '/terms') return <Terms />;
  // the fan zones are open to everyone (25 October 2026): signed out, or signed in with no league (a fan's own account),
  // they open in their own frame; a member of a league reads them in the league's layout below
  if (/^\/fans(\/|$)/.test(pathname) && (!session || !me)) return <PublicFans />;
  if (!session) return <Login />;
  // signed in, but the first read never came back (no connection, most often): say that, never "you're not in a pool"
  if (!me && loadFailed) {
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div className="card max-w-md p-6">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-white/[.06] text-2xl" aria-hidden><Ico e="📡" /></div>
          <h1 className="mt-3 text-lg font-bold">Can’t reach {PRODUCT.name}</h1>
          <p className="mt-1 text-sm text-slate-300">Your pools are safe. Check your connection and try again; this page tries by itself the moment you’re back online.</p>
          <button type="button" className="btn-gold mt-4 inline-flex" onClick={retryLoad}>Try again</button>
        </div>
      </div>
    );
  }
  if (!me) {
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div className="card max-w-md p-6">
          <NoPoolWords />
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <a className="btn-gold inline-flex" href="#/new">Start a pool</a>
            <a className="btn-ghost inline-flex" href="#/fans">The fan zones</a>
          </div>
          {/* the invite may be in another app's messages: a box to paste it, as on the welcome (docs/DEVELOPMENT.md §9.116) */}
          <InviteBox className="mt-4" />
          <p className="mt-4 text-xs text-mute">Running a fantasy league somewhere else? <a className="text-sky-300 underline" href="#/start">Ask us to set it up</a>. · <button type="button" className="underline" onClick={() => signOut()}>Sign out</button></p>
          <AccountFoot />
        </div>
      </div>
    );
  }
  return (
    // the player's card sits above the layout, so the bell's alerts and Find anything open it in place too
    <PlayerInfoProvider>
    <Layout>
      <GameSheetProvider>
      <YahooReturnHandler />
      <SheetBoundary><RinkInvites /></SheetBoundary>
      <SheetBoundary><ShareInSheet /></SheetBoundary>
      <ErrorBoundary key={pathname}>
        <Routes>
          <Route path="/" element={kind === 'predict' ? <PoolHome /> : <Home />} />
          <Route path="/questions" element={<Questions />} />
          <Route path="/q/:id" element={<Question />} />
          <Route path="/leaders" element={<PoolLeaders />} />
          <Route path="/survivor" element={<Survivor />} />
          <Route path="/predictor" element={<Predictor />} />
          <Route path="/picks" element={<PageOf kind="predict"><Picks /></PageOf>} />
          {/* Lineup New became part of My Team (11 October 2026): old links land there */}
          <Route path="/lineup-new" element={<Navigate to="/team" replace />} />
          {/* Watch live joined NHL centre's scores (11 October 2026) */}
          <Route path="/watch" element={<Navigate to="/nhl?t=scores" replace />} />
          <Route path="/sport/:sport" element={<SportCentre />} />
          {/* every other sport, without leaving the app (6 December 2026) */}
          <Route path="/sports" element={<Sports />} />
          <Route path="/sports/:league" element={<Sports />} />
          <Route path="/sports/:league/:kind/:id" element={<Sports />} />
          <Route path="/centre/:competition" element={<RoundCentre />} />
          <Route path="/host" element={<PoolHost />} />
          <Route path="/bracket-sheet" element={<BracketSheet />} />
          <Route path="/draft" element={fantasy(<DraftCentre />)} />
          <Route path="/draft/tv" element={fantasy(<DraftTV />)} />
          <Route path="/draft/list" element={<Navigate to="/draft?t=order" replace />} />
          <Route path="/scoreboard" element={fantasy(<Scoreboard />)} />
          <Route path="/performance" element={fantasy(<Performance />)} />
          <Route path="/nhl" element={<NHL />} />
          <Route path="/fans" element={<FansIndex />} />
          <Route path="/fans/about" element={<FansAbout />} />
          <Route path="/fans/:club/pulse" element={<FanPulse />} />
          <Route path="/fans/:club" element={<FanZone />} />
          <Route path="/fans/:league/:club/pulse" element={<FanPulse />} />
          <Route path="/fans/:league/:club/:tab" element={<SportFanZone />} />
          <Route path="/fans/:league/:club" element={<FanZone />} />
          <Route path="/pools" element={<Pools />} />
          <Route path="/rink" element={<Rink />} />
          <Route path="/rod" element={<RodHockey />} />
          {/* a pool's link followed inside the app: load the page again so the pool in it opens (host.ts reads it at start) */}
          <Route path="/p/*" element={<Reopen />} />
          <Route path="/yahoo" element={<Yahoo />} />
          <Route path="/yahoo/:key" element={<YahooLeague />} />
          <Route path="/keepers" element={<Navigate to="/draft?t=keepers" replace />} />
          <Route path="/team" element={fantasy(<MyTeam />, undefined, true)} />
          <Route path="/team/:id" element={<TeamOf />} />
          <Route path="/players" element={fantasy(<Players />)} />
          <Route path="/chat" element={<Chat />} />
          <Route path="/standings" element={fantasy(<Standings />, '/leaders')} />
          <Route path="/trades" element={fantasy(<Trades />)} />
          <Route path="/money" element={fantasy(<Money />)} />
          <Route path="/bets" element={fantasy(<Bets />)} />
          <Route path="/league" element={fantasy(<LeaguePage />)} />
          <Route path="/commish" element={fantasy(<Commish />, '/host')} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/news" element={<News />} />
          <Route path="/mock" element={<Navigate to="/draft?t=mock" replace />} />
          <Route path="/draft/sheet" element={<Navigate to="/draft?t=sheet" replace />} />
          <Route path="/draft/analysis" element={<Navigate to="/draft?t=analysis" replace />} />
          <Route path="/player/:id" element={<PlayerPage />} />
          <Route path="/features" element={<Features />} />
          <Route path="/costs" element={<Costs />} />
          <Route path="/platform" element={<Platform />} />
          <Route path="/calibration" element={<Calibration />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ErrorBoundary>
      </GameSheetProvider>
    </Layout>
    </PlayerInfoProvider>
  );
}

// inside the store app: links that open it, Android's back, the status bar (src/lib/native.ts); nothing on the web
void startNative();
startKeyboard();
startStrip();
followWidth();
startLinksAhead();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      {/* the last net: whatever fails outside a page's own boundary, a screen that says so, never a blank one */}
      <ErrorBoundary>
      <ToastHost>
        <LeagueProvider>
          <AnalyticsRoute />
          {/* a page opens at its top, and going back lands where you were: before the pages, so one that opens on a part of itself has the last word */}
          <PagePlace />
          <LiveRoomProvider>
            <App />
          </LiveRoomProvider>
          <AppLockGate />
          <AiAsk />
          <ConsentBanner />
        </LeagueProvider>
      </ToastHost>
      </ErrorBoundary>
    </HashRouter>
  </StrictMode>,
);
