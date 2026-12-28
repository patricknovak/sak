// A page only one kind of league has (docs/DEVELOPMENT.md §9.149): the lineup, the scoreboard, the trades and the rest
// belong to a fantasy league, the picks to a prediction pool. "My lineup" and "Live scores" on the app's icon, "make my
// picks" said to Siri, a bookmark or an old link go straight to one whichever league is open. With the right kind open
// the page is simply the page. With the other kind it opens in the member's one league that has it, asks which when
// there are several, and goes to the open league's own nearest page when there is none.
import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { ArrowRight, Layers } from 'lucide-react';
import { ordinal } from '../lib/format';
import { openPool } from '../lib/host';
import { mayTry, opened, withPage, type LeagueKind, type MyLeague } from '../lib/pageOf';
import { useLeague } from '../lib/store';
import { rpc } from '../lib/supabase';
import { PoolCrest } from './PoolCrest';
import { LoadError, PageHeader, Spinner } from './ui';
import { useRead } from '../lib/back';

// `home`: where the open league keeps the nearest thing to this page; `own`: the page is about the member's own team
export function PageOf({ kind, home = '/', own, children }: { kind: LeagueKind; home?: string; own?: boolean; children: ReactNode }) {
  const right = useLeague().kind === kind;
  useEffect(() => { if (right) opened(); }, [right]);
  return right ? <>{children}</> : <Elsewhere kind={kind} home={home} own={own} />;
}

function Elsewhere({ kind, home, own }: { kind: LeagueKind; home: string; own?: boolean }) {
  const { pathname, search } = useLocation();
  const path = `${pathname}${search}`;
  const [to, setTo] = useState<'home' | MyLeague[] | null>(null);
  // couldn't be asked is not "none of them has it": sent home then, the lineup an alert was about never opened
  const [lost, again] = useRead(() => rpc<MyLeague[]>('my_pools'), (d) => {
    const has = withPage(d ?? [], kind, own);
    if (has.length > 1) setTo(has);
    else if (has.length && mayTry(has[0].league_id)) void openPool(has[0], path);
    else setTo('home');
  }, [kind, own, path]);
  if (to === 'home') return <Navigate to={home} replace />;
  if (!to && lost) return <LoadError what="your leagues" onRetry={again} />;
  if (!to) return <div className="grid min-h-[50dvh] place-items-center"><Spinner className="h-8 w-8" /></div>;
  const word = kind === 'fantasy' ? 'league' : 'pool';
  return (
    <div className="space-y-5">
      <PageHeader icon={<Layers size={22} className="text-gold" />} title={`Which ${word}?`} sub={`This page is in ${to.length} of your ${word}s. Pick one and it opens there.`} />
      <div className="grid gap-3 md:grid-cols-2">
        {to.map((l) => (
          <button key={l.league_id} type="button" onClick={() => void openPool(l, path)} className="card group flex items-center gap-3 p-4 text-left transition hover:border-white/20 active:scale-[.99]">
            <PoolCrest p={l} size={48} />
            <span className="min-w-0 flex-1">
              <span className="block break-words text-[17px] font-bold leading-tight text-white">{l.name}</span>
              {/* a league still being set up has no places yet */}
              {l.status === 'setup' ? <span className="mt-0.5 block text-xs text-mute">Being set up</span>
                : l.summary?.rank != null && <span className="mt-0.5 block text-xs text-mute">You’re {ordinal(l.summary.rank)} of {l.summary.of}</span>}
            </span>
            <ArrowRight size={18} className="shrink-0 text-white/40 transition group-hover:translate-x-0.5 group-hover:text-white" />
          </button>
        ))}
      </div>
    </div>
  );
}
