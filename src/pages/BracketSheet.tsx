// The sheet for the wall (#/bracket-sheet, 27 December 2026, docs/DEVELOPMENT.md §9.140): one landscape page, black on
// white, with the pool's name, the NFL playoff bracket, a code to scan and the short join link, for an office wall or a
// family dinner. Blank until the field is set, then with the pool's own fourteen teams. The code is the pool's one open
// link (pool_share_link), so cancelling that link on the Host page stops the paper too. Drawn on the phone; the code is
// made here (src/lib/share.ts) and nothing is sent anywhere.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { rpc } from '../lib/supabase';
import { useLeague } from '../lib/store';
import { inviteLink } from '../lib/host';
import { track } from '../lib/analytics';
import { isNativeApp } from '../lib/platform';
import { inAppName, ownBrowser, properBrowser } from '../lib/inApp';
import { isGuestEmail } from '../lib/guest';
import { isStandalone } from '../lib/push';
import { qrDataUrl } from '../lib/share';
import { COMING, comingFor } from '../lib/comingEvents';
import { usePoolCompetitions } from '../lib/poolOwn';
import { lockEt } from '../lib/bracketTell';
import { SHEET_EVENT, sheetFor, sheetTeams, type SheetTeams } from '../lib/bracketSheet';
import type { BracketData } from '../components/Bracket';
import { usePoolGames } from './Picks';
import { LoadError, PageHeader, Spinner } from '../components/ui';
import './bracketSheet.css';
import { useRead } from '../lib/back';

const W = 1010;   // the sheet's width on screen, about a landscape page's between its margins

function Side({ conf, teams }: { conf: 'AFC' | 'NFC'; teams: SheetTeams | null }) {
  const line = (seed?: number) => <span><b>{seed}</b>{seed ? teams?.[conf][seed - 1] : null}</span>;
  const cols = [
    <div className="bs-col" key="wc"><h4>Wild card<small>Jan 16 to 18</small></h4>
      <div className="bs-g bs-bye">{line(1)}<i>Bye</i></div>
      {[[2, 7], [3, 6], [4, 5]].map(([h, l]) => <div className="bs-g" key={h}>{line(h)}{line(l)}</div>)}
    </div>,
    <div className="bs-col" key="dv"><h4>Divisional<small>Jan 23 and 24</small></h4>
      <div className="bs-g"><i>The 1 seed hosts the lowest seed left</i>{line(1)}{line()}</div>
      <div className="bs-g"><i>The other two winners</i>{line()}{line()}</div>
    </div>,
    <div className="bs-col" key="cc"><h4>{conf} championship<small>Jan 31</small></h4><div className="bs-g">{line()}{line()}</div></div>,
  ];
  return <div className={conf === 'NFC' ? 'bs-side bs-r' : 'bs-side'}><h3>{conf}</h3><div className="bs-cols">{conf === 'NFC' ? cols.reverse() : cols}</div></div>;
}

function Sheet({ pool, code, teams, open, locks }: { pool: string; code: string; teams: SheetTeams | null; open: boolean; locks: string }) {
  return (
    <div className="bs">
      <div className="bs-top">
        <div className="bs-name"><small>NFL playoff bracket 2026-27</small><b>{pool}</b></div>
        <div className="bs-join">
          <div>
            <b>Scan to join</b>
            <p>{open ? 'Point your phone’s camera at the code, pick a name and fill in your bracket.' : `Point your phone’s camera at the code and pick a name. ${COMING[SHEET_EVENT].what.bracket} opens ${COMING[SHEET_EVENT].opens}.`}</p>
            <p className="bs-url">{inviteLink(code).replace(/^https?:\/\//, '')}</p>
          </div>
          <img src={qrDataUrl(inviteLink(code, { src: 'sheet', next: open ? null : SHEET_EVENT }))} alt="QR code to join the pool" />
        </div>
      </div>
      <div className="bs-main">
        <Side conf="AFC" teams={teams} />
        <div className="bs-sb"><h3>Super Bowl LXI</h3><small>Sunday, February 14</small><div className="bs-g"><span /><span /></div><div className="bs-champ"><i>Champion</i></div></div>
        <Side conf="NFC" teams={teams} />
      </div>
      <div className="bs-foot">
        <span><b>Brackets lock {lockEt(locks)}.</b> After wild card weekend the NFL reseeds: the 1 seed plays the lowest seed still alive.</span>
        <span>Free, in Supercoins, never money. superpoolsai.com<br />Not affiliated with the NFL or any team</span>
      </div>
    </div>
  );
}

// the whole sheet at the width there is, so a phone shows what will come out of the printer
function Preview({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), page = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ scale: number; h: number } | null>(null);
  useEffect(() => {
    const measure = () => { if (box.current && page.current) { const scale = Math.min(1, box.current.clientWidth / W); setFit({ scale, h: page.current.offsetHeight * scale }); } };
    measure();
    const ro = new ResizeObserver(measure);
    if (box.current) ro.observe(box.current);
    if (page.current) ro.observe(page.current);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className="overflow-hidden rounded-xl bg-white shadow-2xl" style={{ height: fit?.h, maxWidth: W }}>
      <div ref={page} style={{ width: W, padding: 18, transformOrigin: '0 0', transform: `scale(${fit?.scale ?? 1})`, visibility: fit ? 'visible' : 'hidden' }}>{children}</div>
    </div>
  );
}

const Say = ({ children }: { children: ReactNode }) => <div className="card p-4 text-sm leading-relaxed text-slate-200">{children}</div>;

export default function BracketSheet() {
  const { me, league, session } = useLeague();
  // an app's own browser prints nothing, and says nothing about it
  const app = inAppName(navigator.userAgent, isStandalone());
  const { games, failed, reload } = usePoolGames();
  const own = usePoolCompetitions();
  const host = !!me?.is_commish;
  const which = games && own !== undefined ? sheetFor(games, comingFor(own)?.id) : undefined;
  const game = which && which !== 'coming' ? which.id : null;
  const can = host && !!which && !isNativeApp();
  const [code, setCode] = useState<string | null>(null);
  const [board, setBoard] = useState<BracketData | null | undefined>(undefined);
  const [noCode, askCode] = useRead(() => can && rpc<string>('pool_share_link'), setCode, [can, league?.league_id]);
  const [noBoard, askBoard] = useRead(() => can && (game ? rpc<{ bracket?: BracketData } | null>('pool_game_board', { p_game: game }) : Promise.resolve(null)), (b) => setBoard(b?.bracket ?? null), [can, game]);
  const bad = (noCode && !code) || (noBoard && board === undefined) || (failed && !games);
  const teams = useMemo(() => sheetTeams(board), [board]);
  const ready = can && !!code && board !== undefined && !bad;
  useEffect(() => {
    if (!ready) return;
    document.body.classList.add('bs-on');
    return () => document.body.classList.remove('bs-on');
  }, [ready]);

  const sheet = ready && <Sheet pool={league?.name ?? 'Our pool'} code={code} teams={teams} open={!!game} locks={board?.locks_at ?? COMING[SHEET_EVENT].until} />;
  return (
    <div className="space-y-5">
      <PageHeader icon={<Printer className="h-6 w-6 text-gold" />} title="A sheet for the wall" sub="Your bracket with a code to join, on one page." />
      {!host ? <Say>This page is for the pool’s host.</Say>
        : isNativeApp() ? <Say>Printing works from a browser. Sign in at app.superpoolsai.com on a computer, open the Host page and choose Print the bracket.</Say>
        : bad ? <LoadError what="the sheet" onRetry={() => { void reload(); void askCode(); void askBoard(); }} />
        : which === null ? <Say>There is no NFL playoff bracket to hand out right now. The sheet is here from the weeks before the field is set until brackets lock at the first wild card game. If the field is set and your pool has no bracket yet, add it on the pool’s home first. <Link to="/host" className="font-semibold link">Back to the Host page</Link></Say>
        : !sheet ? <div className="grid h-60 place-items-center"><Spinner /></div>
        : <>
          <p className="max-w-2xl text-[15px] leading-relaxed text-slate-200">Pin it up at work or put it on the table at a family dinner. {game && !teams ? 'The teams couldn’t be filled in, so there is room to write them. ' : !game ? 'The teams aren’t known until the night of Sunday, January 10. Print it again then and they are filled in. ' : ''}</p>
          <Preview>{sheet}</Preview>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" className="btn-gold inline-flex items-center gap-2 px-6 py-3" onClick={() => { track('invite_share', { via: 'print', src: 'sheet' }); window.print(); }}><Printer className="h-4 w-4" /> Print it</button>
            <span className="text-xs text-mute">One landscape page, black and white. {app ? `${ownBrowser(app).replace(/^t/, 'T')} often can’t print. If nothing opens, ${isGuestEmail(session?.user?.email) ? 'add your email on the pool’s home, then ' : ''}sign in at app.superpoolsai.com in ${properBrowser(navigator.userAgent)} or on a computer and print it from the Host page.` : 'Nothing opens? Try Safari or Chrome.'}</span>
          </div>
          <Say><b className="text-white">Anyone with the sheet can join.</b> The code is your pool’s invite link. If it ends up somewhere it shouldn’t, cancel the link on the <Link to="/host" className="font-semibold link">Host page</Link>: the code on the paper stops working, and you can print a new one here.</Say>
          {createPortal(<div className="bs-print"><style>{'@page { size: landscape; margin: 10mm; }'}</style>{sheet}</div>, document.body)}
        </>}
    </div>
  );
}
