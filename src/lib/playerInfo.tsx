// A player's card, opened where you are. Anything in the app that shows a player's injury, tonight's status or the news
// dot opens his card over the page through this (PlayerRow, PlayerTag), so a GM weighing a trade, a pickup or a lineup
// call reads the injury report and the news without leaving what they were doing. One card for the whole app, drawn
// only once someone opens it.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { PlayerSheet } from '../components/PlayerCard';
import { SheetBoundary } from '../components/ErrorBoundary';

export type OpenInfo = (id: number, tab?: 'news') => void;
const Ctx = createContext<OpenInfo | null>(null);
export const usePlayerInfo = () => useContext(Ctx);

export function PlayerInfoProvider({ children }: { children: ReactNode }) {
  const [info, setInfo] = useState<{ id: number; tab: 'overview' | 'news' } | null>(null);
  const [used, setUsed] = useState(0);   // how many cards have been opened; none, and the card isn't drawn at all
  const open = useCallback<OpenInfo>((id, tab) => { setUsed((n) => n + 1); setInfo({ id, tab: tab ?? 'overview' }); }, []);
  // going to another page (the card's "Full player page", a link in it) closes it
  const { pathname } = useLocation();
  useEffect(() => setInfo(null), [pathname]);
  return (
    <Ctx.Provider value={open}>
      {children}
      {used > 0 && <SheetBoundary key={used} what="His card" on={!!info} onClose={() => setInfo(null)}><PlayerSheet id={info?.id ?? null} start={info?.tab} onClose={() => setInfo(null)} /></SheetBoundary>}
    </Ctx.Provider>
  );
}

// the fan zones' open pages (no sign-in, no league's players loaded, 25 October 2026): a player opens on NHL.com
export function PlayerLinkProvider({ children }: { children: ReactNode }) {
  const open = useCallback<OpenInfo>((id) => { window.open(`https://www.nhl.com/player/${id}`, '_blank', 'noopener'); }, []);
  return <Ctx.Provider value={open}>{children}</Ctx.Provider>;
}
