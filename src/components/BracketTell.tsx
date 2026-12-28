// "The bracket is on. Tell your group." on the pool's home, for the host who has just added one (26 December 2026). Adding
// it used to end on a line that said "The bracket is on": the friends were told nothing, and nothing said they hadn't
// been. This writes the message (what is open, when it locks, the pool's own link, which opens the pool for a member and
// the door for anyone new) and opens the share sheet. The host sends it; nothing is sent for them. It goes once it has
// been sent, or put away.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Megaphone, X } from 'lucide-react';
import { rpc } from '../lib/supabase';
import { useLeague } from '../lib/store';
import { HoldInstall } from '../lib/install';
import { inviteLink } from '../lib/host';
import { track } from '../lib/analytics';
import { COMING } from '../lib/comingEvents';
import { bracketText, clearBracketTell } from '../lib/bracketTell';
import type { ShareJob } from '../lib/share';
import { ShareSheet } from './ShareSheet';
import { useAction } from './ui';
import { Ico } from './Ico';

export function BracketTell({ game, onDone }: { game: { id: number; competition: string; to_pick: number; next_lock: string | null }; onDone: () => void }) {
  const { league } = useLeague();
  const { busy, run } = useAction();
  const [job, setJob] = useState<ShareJob | null>(null);
  const [sent, setSent] = useState(false);
  const what = COMING[game.competition]?.what.bracket ?? 'The bracket';
  const text = bracketText(what, league?.name ?? 'our pool', game.next_lock!);
  const done = () => { clearBracketTell(game.id); onDone(); };
  const tell = () => run(async () => {
    const code = await rpc<string>('pool_share_link');
    setJob({ title: league?.name ?? 'Super Pools', text, url: inviteLink(code, { src: 'bracket' }) });
    track('invite_share', { via: 'bracket', src: 'bracket' });
  });
  return (
    <section className="card relative overflow-hidden p-4" aria-label={`${what} is on`}>
      <HoldInstall />
      <div aria-hidden className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-[radial-gradient(circle,rgb(var(--gold-rgb)/.22),transparent_70%)]" />
      <div className="relative flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gold/15 text-2xl" aria-hidden><Ico e="🏆" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-balance text-lg font-bold leading-tight text-white">{what} is on. Now tell your group.</h2>
          <p className="mt-1 text-sm leading-snug text-slate-300">They can’t fill one in until they know. Send this to the group chat:</p>
        </div>
        <button type="button" onClick={done} aria-label="Hide this" className="-mr-1 -mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-full text-white/50 hover:bg-white/10 hover:text-white"><X size={16} /></button>
      </div>
      <p className="relative mt-3 rounded-xl bg-black/25 px-3 py-2.5 text-sm leading-snug text-slate-200 ring-1 ring-white/10">{text}</p>
      <div className="relative mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-gold inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap" disabled={busy} onClick={() => void tell()}><Megaphone size={16} /> Send it</button>
        {game.to_pick > 0 && <Link to={`/picks?g=${game.id}`} className="btn-ghost inline-flex flex-1 items-center justify-center whitespace-nowrap">Fill in mine</Link>}
      </div>
      <ShareSheet open={!!job} onClose={() => { setJob(null); if (sent) done(); }} job={job} heading="Tell your group" onShared={() => { setSent(true); track('invite_shared', { src: 'bracket' }); }} />
    </section>
  );
}
