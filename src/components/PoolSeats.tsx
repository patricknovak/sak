// Who's in the pool, for its host: take out a stranger or a second seat of the same person, and let them back in if it
// was a slip (migration 410, docs/DEVELOPMENT.md §9.135). The seat leaves the tables and keeps its picks, so nobody
// else's score moves. The open link would let them straight back in, so the host is offered to cancel that too.
// Nothing shows until the database has the functions. Its owner can also name a co-host (commish_set_cocommish, migration
// 109): someone who can add the bracket or settle a question when they're away, with every power on this page.
import { useCallback, useEffect, useState } from 'react';
import { UserMinus } from 'lucide-react';
import { cancelOpenLinks } from '../lib/poolDoor';
import { rpc, supabase } from '../lib/supabase';
import { useLeague } from '../lib/store';
import { useKept } from '../lib/keepState';
import { Section, TeamBadge, useAction } from './ui';

interface Out { team_id: number; name: string; at: string }

export function PoolSeats({ onLink }: { onLink: () => void }) {
  const { me, teams, league, refresh, session } = useLeague();
  const { busy, run } = useAction();
  const [out, setOut, noOut] = useKept<Out[] | null>('pool.removed', null);
  const [just, setJust] = useState<string | null>(null);
  const load = useCallback(async () => { const r = await rpc<Out[] | null>('pool_removed_seats'); setOut(Array.isArray(r) ? r : null); }, [setOut]);
  useEffect(() => { load().catch(() => noOut(null)); }, [load, noOut]);
  // only the person the pool belongs to names a co-host or takes the role back; a co-host can step down. A pool set up
  // for someone (its owner has no host's seat in it) is run by whoever hosts it.
  const uid = session?.user?.id;
  const [owner, setOwner] = useState<string | null | undefined>(undefined);
  const lid = league?.league_id;
  useEffect(() => {
    if (lid == null) return;
    supabase.from('leagues').select('owner_user').eq('id', lid).maybeSingle().then(({ data, error }) => { if (!error) setOwner((data as { owner_user?: string | null } | null)?.owner_user ?? null); });
  }, [lid]);
  if (!out) return null;
  const ownerHosts = teams.some((t) => t.is_commish && !!t.user_id && t.user_id === owner);
  const mine = owner !== undefined && (ownerHosts ? owner === uid : !!me?.is_commish);
  const people = teams.filter((t) => t.role === 'gm' && t.user_id);
  const remove = (id: number, name: string) => {
    if (!confirm(`Take ${name} out of the pool? They leave the table and can’t open the pool. Nobody else’s score changes, and their picks are kept in case you let them back in.`)) return;
    void run(async () => { await rpc('pool_remove_seat', { p_team: id }); setJust(name); await Promise.all([refresh(['teams']), load()]); }, `${name} is out`);
  };
  const back = (o: Out) => void run(async () => { await rpc('pool_restore_seat', { p_team: o.team_id }); setJust(null); await Promise.all([refresh(['teams']), load()]); }, `${o.name} is back in`);
  const cohost = (id: number, name: string, on: boolean) => {
    const self = id === me?.id;
    if (!confirm(on
      ? `Make ${name} a co-host? They can do everything on this page: add games, settle questions, take people out, and even delete the pool. Pick someone you trust. You can take it back any time.`
      : self ? 'Step down as co-host? You keep your seat and your picks.' : `Take ${name} off as co-host? They keep their seat and their picks.`)) return;
    void run(async () => { await rpc('commish_set_cocommish', { p_team: id, p_on: on }); await refresh(['teams']); }, on ? `${name} is a co-host` : self ? 'You stepped down' : `${name} is a player again`);
  };
  const cancel = () => void run(async () => { await cancelOpenLinks(); setJust(null); onLink(); }, 'The link is cancelled');
  return (
    <Section title={`Who’s in (${people.length})`}>
      {just && (
        <div role="status" className="card mb-2 border-gold/30 p-4">
          <p className="text-sm text-slate-200">{just} is out. The pool’s invite link would still let them in again.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn-gold" disabled={busy} onClick={cancel}>Cancel the invite link too</button>
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => setJust(null)}>Leave it open</button>
          </div>
        </div>
      )}
      <div className="card divide-y divide-white/[.05] p-1">
        {people.map((t) => (
          <div key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
            <TeamBadge team={t} size={28} />
            <span className="min-w-0 flex-1 break-words text-sm font-semibold">{t.gm_name}{t.id === me?.id ? <span className="font-normal text-mute"> (you)</span> : t.is_commish ? <span className="font-normal text-mute">{ownerHosts && t.user_id !== owner ? ' (co-host)' : ' (host)'}</span> : null}</span>
            {mine && t.id !== me?.id && <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => cohost(t.id, t.gm_name, !t.is_commish)} aria-label={`${t.is_commish ? 'End co-host' : 'Make co-host'}: ${t.gm_name}`}>{t.is_commish ? 'End co-host' : 'Make co-host'}</button>}
            {ownerHosts && !mine && t.id === me?.id && <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => cohost(t.id, t.gm_name, false)}>Step down</button>}
            {t.id !== me?.id && !t.is_commish && <button type="button" className="btn-ghost btn-sm inline-flex items-center gap-1.5" disabled={busy} onClick={() => remove(t.id, t.gm_name)} aria-label={`Remove ${t.gm_name}`}><UserMinus className="h-3.5 w-3.5" /> Remove</button>}
          </div>
        ))}
        {out.map((o) => (
          <div key={`out-${o.team_id}`} className="flex items-center gap-3 px-3 py-2">
            <span className="min-w-0 flex-1 break-words text-sm text-mute">{o.name}, taken out</span>
            <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => back(o)} aria-label={`Let ${o.name} back in`}>Let back in</button>
          </div>
        ))}
      </div>
    </Section>
  );
}
