import { Component, type ReactNode } from 'react';
import { reportError } from '../lib/errors';
import { NO_LINE } from '../lib/line';
import { keepForget } from '../lib/keep';
import { Ico } from './Ico';

// After a deploy, a phone that still has the old page open asks for code chunks that no longer
// exist. Reload once onto the new version instead of showing a blank screen. Whether that is why a file
// didn't come, and not that there was no way through, is asked first (src/lib/fetched.ts).
const RELOAD_KEY = 'sak-chunk-reload';
export function isChunkError(e: unknown) {
  const m = String((e as Error)?.message ?? e);
  return /dynamically imported module|Importing a module script failed|Failed to fetch|ChunkLoadError|error loading dynamically/i.test(m);
}
// True from the moment the reload is asked for until the new page replaces this one. Whatever this page throws in
// that second is the old version's last breath: the page that couldn't be fetched hands React nothing, React throws
// "Cannot read properties of undefined (reading 'default')", and until 22 December 2026 that drew the error screen
// for a blink and was reported as a fault (the error log's first entry was this, minutes after a deploy).
let reloading = false;
export const reloadUnderWay = () => reloading;
export function reloadForNewVersion() {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    if (Date.now() - last < 30_000) return false; // don't loop
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch { /* no storage: reload anyway, once per page load */ }
  reloading = true;
  window.location.reload();
  return true;
}

// The error screen's Reload starts from the server: what this device keeps of the league and its pages is forgotten first
// (src/lib/keep.ts, docs/DEVELOPMENT.md §9.193), and the page is loaded again whether or not that could be done, after
// most of a second at the latest. "Reloading usually fixes it" was not true of a page that fell over on its own kept copy.
const FORGET_MS = 800;
export function reloadFresh() {
  let gone = false;
  const go = () => { if (!gone) { gone = true; window.location.reload(); } };
  setTimeout(go, FORGET_MS);
  void keepForget().then(go, go);
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) {
    // the reload is already on its way: nothing to report and nothing to ask of the member
    if (reloading) return;
    console.error(error);
    if (isChunkError(error)) reloadForNewVersion();
    else reportError(error);
  }
  render() {
    if (!this.state.error) return this.props.children;
    if (reloading) return (
      <div className="grid min-h-[60dvh] place-items-center p-6 text-center">
        <p className="text-sm text-mute" role="status">Getting the new version…</p>
      </div>
    );
    return (
      <div className="grid min-h-[60dvh] place-items-center p-6 text-center">
        <div className="card max-w-sm p-6">
          <div className="text-4xl"><Ico e="🥅" /></div>
          <div className="h-display mt-2 text-xl">Something hit the post</div>
          <p className="mt-2 text-sm text-mute">
            {isChunkError(this.state.error) ? 'A new version of the site is out. Reload to get it.' : 'This screen hit an error. Reloading usually fixes it.'}
          </p>
          <p className="mt-2 break-words font-mono text-[11px] text-slate-400">{String(this.state.error.message || this.state.error).slice(0, 200)}</p>
          <button className="btn-primary mt-4 w-full" onClick={reloadFresh}>Reload</button>
          <button className="btn-ghost mt-2 w-full" onClick={() => { this.setState({ error: null }); window.location.hash = '#/'; }}>Go home</button>
        </div>
      </div>
    );
  }
}

// What opens over a page (a game, a player's card, a challenge) has its own: a fault in it closes it and says so in one
// line, with the page still there behind. These sit outside the page's own boundary, so until 28 December 2026 a game
// the feed answered badly took the whole app down to a black screen (docs/DEVELOPMENT.md §9.144). `what` names the thing
// for the message; without it the piece just isn't drawn. Give it a key, so the next one opened starts clean; `on` is
// false once it has been closed. One whose file had no way through to the phone is no fault: it says to try again.
export class SheetBoundary extends Component<{ children: ReactNode; what?: string; on?: boolean; onClose?: () => void }, { broke: boolean; line: boolean }> {
  state = { broke: false, line: false };
  static getDerivedStateFromError(error: Error) { return { broke: true, line: error?.message === NO_LINE }; }
  componentDidCatch(error: Error) {
    if (reloading || error?.message === NO_LINE) return;
    console.error(error);
    if (isChunkError(error)) reloadForNewVersion();
    else reportError(error);
  }
  render() {
    if (!this.state.broke) return this.props.children;
    if (reloading || !this.props.what || this.props.on === false) return null;
    return (
      <div role="alert" className="above-dock fixed inset-x-0 z-[70] px-4">
        <div className="mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-[#16203a] p-3.5 text-sm text-slate-100 shadow-[0_12px_32px_rgba(0,0,0,.6)] ring-1 ring-white/15">
          <span className="text-xl"><Ico e="🥅" /></span>
          <span className="min-w-0 flex-1 leading-snug">{this.props.what} didn’t open. {this.state.line ? 'Check your connection and try again.' : 'Try again in a moment.'}</span>
          <button type="button" className="btn-ghost shrink-0" onClick={this.props.onClose}>Close</button>
        </div>
      </div>
    );
  }
}
