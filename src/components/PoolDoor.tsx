// The pool's open link, for its host: how many it has let in, and a way to cancel it when it got somewhere it shouldn't
// (docs/DEVELOPMENT.md §9.133). A link lasts through the season now, so the host needs the off switch at hand: every
// open link of the pool is cancelled (revoke_invite), the ones that ran out too, and the next share makes a new one.
import { useCallback, useEffect, useState } from 'react';
import { Link2, RotateCcw } from 'lucide-react';
import { cancelOpenLinks, openLinks, type OpenLink } from '../lib/poolDoor';
import { rpc } from '../lib/supabase';
import { inviteLink } from '../lib/host';
import { useLeague } from '../lib/store';
import { useLast } from '../lib/keepState';
import type { ShareJob } from '../lib/share';
import { comingFor } from '../lib/comingEvents';
import { usePoolCompetitions } from '../lib/poolOwn';
import { usePoolGames } from '../pages/Picks';
import { ShareSheet } from './ShareSheet';
import { SheetLink } from './SheetLink';
import { Section, useAction } from './ui';

// `changed` counts up when another part of the page cancelled the link
export function PoolDoor({ changed = 0 }: { changed?: number }) {
  const { league } = useLeague();
  const { busy, run } = useAction();
  const { games } = usePoolGames();
  const coming = comingFor(usePoolCompetitions());
  const [links, setLinks] = useLast<OpenLink[] | null>('host.links', null);
  const [job, setJob] = useState<ShareJob | null>(null);
  const load = useCallback(async () => { setLinks(await openLinks()); }, [setLinks]);
  useEffect(() => { load().catch(() => undefined); }, [load, changed]);
  if (!links) return null;
  const live = links.filter((l) => l.uses < l.max_uses && Date.parse(l.expires_at) > Date.now());
  const share = async () => {
    const code = await rpc<string>('pool_share_link');
    setJob({ title: league?.name ?? 'Super Pools', text: `Join ${league?.name ?? 'the pool'} on Super Pools. Pick a name and you're in.`, url: inviteLink(code, { src: 'host' }) });
    await load();
  };
  const cancel = () => {
    if (!confirm('Cancel the invite link? Nobody new gets in with it, wherever it was shared. Everyone already in the pool stays.')) return;
    void run(async () => {
      try { await cancelOpenLinks(); }
      finally { await load().catch(() => undefined); }
    }, 'The link is cancelled');
  };
  const last = live[0];
  return (
    <Section title="The invite link">
      <div className="card p-4">
        <p className="text-sm text-slate-200">
          {last ? <>The pool’s link lets in anyone who has it, until {new Date(last.expires_at).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}. Sharing it again keeps it going.</>
            : 'No link is open right now. Share one and it works for everyone you send it to.'}
        </p>
        {last && <p className="mt-1 text-xs text-mute">{last.uses === 0 ? 'Nobody has' : last.uses === 1 ? 'One person has' : `${last.uses} people have`} joined with it{last.uses ? '' : ' yet'}. If it got somewhere it shouldn’t, cancel it and share a new one.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="btn-gold inline-flex items-center gap-2" disabled={busy} onClick={() => void run(share)}><Link2 className="h-4 w-4" /> {last ? 'Share the link' : 'Share a new link'}</button>
          {last && <button type="button" className="btn-ghost inline-flex items-center gap-2" disabled={busy} onClick={cancel}><RotateCcw className="h-4 w-4" /> Cancel this link</button>}
        </div>
        <SheetLink games={games} coming={coming?.id} className="mt-2" />
      </div>
      <ShareSheet open={!!job} onClose={() => setJob(null)} job={job} heading="Invite people" />
    </Section>
  );
}
