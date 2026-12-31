// Leave the pool you are in, near the foot of Profile (migration 412, docs/DEVELOPMENT.md §9.135). The seat leaves the
// tables and keeps its picks and coins, so nobody else's score moves, and the pool's link brings you back to it. Whoever
// runs the pool is told what to do instead. Nothing shows in a fantasy league, or until the database has the functions.
import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { rpc } from '../lib/supabase';
import { useLeague } from '../lib/store';
import { Section, useAction } from './ui';
import { useRead } from '../lib/back';
import { cutOff } from '../lib/line';
import { useLast } from '../lib/keepState';
import { useHolding } from './Held';

type May = { can: boolean; why?: 'host' | 'cohost' };

export function LeavePool() {
  const { league, kind } = useLeague();
  const { busy, run } = useAction();
  // undefined until the pool has answered: the page waits for it, since the card stands over Sign out (§9.192)
  const [may, setMay] = useLast<May | null | undefined>('pool.leave', undefined);
  const [gone, setGone] = useState(false);
  const lid = league?.league_id;
  // a database without the functions says no, and nothing shows; a phone with no connection hasn't been told, and asks again
  const asks = kind === 'predict' && lid != null;
  const [lost] = useRead(() => asks && rpc<May | null>('pool_leave_check').catch((e: unknown) => { if (cutOff(e)) throw e; return null; }),
    (r) => setMay(typeof r?.can === 'boolean' ? r : null), [kind, lid]);
  useHolding(asks && may === undefined && !lost);
  if (!may || !league) return null;
  const leave = () => {
    if (!confirm(`Leave ${league.name}? You can’t open it any more and its alerts stop. Your picks and coins are kept, and nobody else’s score changes. The pool’s invite link brings you back to the same seat.`)) return;
    void run(async () => {
      await rpc('pool_leave', { p_league: lid });
      setGone(true);
      // a fresh start on another of their pools, or on the page for someone in none
      setTimeout(() => { location.hash = '#/'; location.reload(); }, 1200);
    }, `You’ve left ${league.name}`);
  };
  return (
    <Section title="Leave this pool">
      <div className="card space-y-3 p-3.5">
        {may.can ? (
          <>
            <p className="text-sm leading-snug text-slate-300">Done with {league.name}? Leave it and keep your account and your other pools.</p>
            <button type="button" className="btn-ghost inline-flex w-full items-center justify-center gap-2" disabled={busy || gone} onClick={leave}><LogOut size={16} /> Leave this pool…</button>
          </>
        ) : (
          <p className="text-sm leading-snug text-slate-300">{may.why === 'cohost'
            ? 'You help run this pool. To leave it, step down as co-host first, on the Host page or by asking the host.'
            : <>You run this pool, so it can’t go on without you. If it’s finished with, you can delete it on <a href="#/pools" className="underline decoration-white/30 underline-offset-2">My pools</a>.</>}</p>
        )}
      </div>
    </Section>
  );
}
