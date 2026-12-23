// Who's in the pool, for its host: take out a stranger or a second seat of the same person, and let them back in if it
// was a slip (migration 410, docs/DEVELOPMENT.md §9.135). The seat leaves the tables and keeps its picks, so nobody
// else's score moves. The open link would let them straight back in, so the host is offered to cancel that too.
// Nothing shows until the database has the functions.
import { useCallback, useEffect, useState } from 'react';
import { UserMinus } from 'lucide-react';
import { cancelOpenLinks } from '../lib/poolDoor';
import { rpc } from '../lib/supabase';
import { useLeague } from '../lib/store';
import { Section, TeamBadge, useAction } from './ui';

interface Out { team_id: number; name: string; at: string }

export function PoolSeats({ onLink }: { onLink: () => void }) {
  const { me, teams, refresh } = useLeague();
  const { busy, run } = useAction();
  const [out, setOut] = useState<Out[] | null>(null);
  const [just, setJust] = useState<string | null>(null);
  const load = useCallback(async () => { const r = await rpc<Out[] | null>('pool_removed_seats'); setOut(Array.isArray(r) ? r : null); }, []);
  useEffect(() => { load().catch(() => setOut(null)); }, [load]);
  if (!out) return null;
  const people = teams.filter((t) => t.role === 'gm' && t.user_id);
  const remove = (id: number, name: string) => {
    if (!confirm(`Take ${name} out of the pool? They leave the table and can’t open the pool. Nobody else’s score changes, and their picks are kept in case you let them back in.`)) return;
    void run(async () => { await rpc('pool_remove_seat', { p_team: id }); setJust(name); await Promise.all([refresh(['teams']), load()]); }, `${name} is out`);
  };
  const back = (o: Out) => void run(async () => { await rpc('pool_restore_seat', { p_team: o.team_id }); setJust(null); await Promise.all([refresh(['teams']), load()]); }, `${o.name} is back in`);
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
          <div key={t.id} className="flex items-center gap-3 px-3 py-2">
            <TeamBadge team={t} size={28} />
            <span className="min-w-0 flex-1 break-words text-sm font-semibold">{t.gm_name}{t.id === me?.id ? <span className="font-normal text-mute"> (you)</span> : t.is_commish ? <span className="font-normal text-mute"> (host)</span> : null}</span>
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
