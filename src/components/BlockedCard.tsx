// Who you've blocked (migration 398): the members of this league or pool whose messages you no longer see, each with an
// Unblock, and one button for everyone you blocked anywhere (a lounge's writer has no name to list). Shows nothing
// while nobody is blocked, or before the database has the functions. Whether there is a card at all is read, so the
// page waits for it (§9.192).
import { useEffect } from 'react';
import { useLeague } from '../lib/store';
import { blockCount, unblockEveryone, useBlocks } from '../lib/blocks';
import { Section, TeamBadge, useToast } from './ui';
import { useLast } from '../lib/keepState';
import { useHolding } from './Held';

export function BlockedCard() {
  const { league, team } = useLeague();
  const toast = useToast();
  const blocks = useBlocks(league?.league_id);
  const [all, setAll] = useLast<number | null>('blocks.all', null);   // null until it has been counted
  const here = [...blocks.blocked];
  // counted beside the list, not after it, so the page waits one answer and not two; and again when somebody is unblocked
  useEffect(() => { blockCount().then((n) => setAll(n ?? 0), () => setAll(0)); }, [here.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useHolding(!!league && !blocks.lost && (!blocks.ready || all === null));
  if (!blocks.ready || (!here.length && !all)) return null;
  const everywhere = all ?? 0, elsewhere = Math.max(0, everywhere - here.length);
  const say = (e: unknown) => toast((e as Error).message.replace(/^.*?ERROR:\s*/, ''), 'err');
  return (
    <Section title="Blocked">
      <div className="card divide-y divide-white/[.06]">
        {here.map((id) => (
          <div key={id} className="flex items-center gap-3 px-3 py-2.5">
            <TeamBadge team={team(id)} size={28} />
            <span className="min-w-0 flex-1 break-words text-sm font-semibold">{team(id)?.gm_name ?? 'A member'}</span>
            <button type="button" className="btn-ghost btn-sm shrink-0" onClick={() => blocks.block(id, false).then(() => toast('Unblocked'), say)}>Unblock</button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-xs text-mute">
          <span className="min-w-0 flex-1">You don’t see messages from anyone you’ve blocked{elsewhere ? `, ${elsewhere} more in your other pools and the lounges` : ''}. They aren’t told.</span>
          {everywhere > 1 || elsewhere > 0 ? <button type="button" className="btn-ghost btn-sm shrink-0" onClick={() => unblockEveryone().then(() => { setAll(0); toast('Everyone is unblocked'); }, say)}>Unblock everyone</button> : null}
        </div>
      </div>
    </Section>
  );
}
