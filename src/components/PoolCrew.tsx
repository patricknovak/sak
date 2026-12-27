// "Sam is in. Who's missing?" on the home of a pool with two to four people in it (27 December 2026, docs/DEVELOPMENT.md
// §9.139). Pools get started and stop at one or two. The host was shown the same invite as on the first day and the home
// named nobody, so there was no telling who had come and who hadn't; a friend who joined found the invite under
// everything else. This shows who is in, by name, with the empty places beside them, and writes the message that is
// worth sending now: one that says who is already in. The host sends it, or the friend does, to the chat they came
// from; nothing is sent for them. At five people it goes, and the plain invite card has the foot of the page.
import { useState } from 'react';
import { Plus, Send, UserPlus, X } from 'lucide-react';
import { rpc } from '../lib/supabase';
import { useLeague } from '../lib/store';
import { inviteLink } from '../lib/host';
import { track } from '../lib/analytics';
import { COMING, comingFor, hasOpened } from '../lib/comingEvents';
import { usePoolCompetitions } from '../lib/poolOwn';
import { crewNames, crewText } from '../lib/poolRemind';
import { lockEt } from '../lib/bracketTell';
import type { ShareJob } from '../lib/share';
import { ShareSheet } from './ShareSheet';
import { InvitePeople } from './InvitePeople';
import { PostToChats } from './PostToChats';
import { SheetLink } from './SheetLink';
import { TeamBadge, useAction } from './ui';

// the places drawn, and the size at which a pool no longer needs this
export const CREW = 5;

const KEY = (league: number) => `sp-crew-hide:${league}`;
export const crewHidden = (league: number) => { try { return localStorage.getItem(KEY(league)) === '1'; } catch { return false; } };

export function PoolCrew({ bracket, question, onHide }: {
  // the pool's bracket while it can still be filled in, and the question closing soonest
  bracket?: { competition: string; next_lock: string | null; from_round?: number | null } | null; question?: string | null;
  // a friend can put it away; the host's stays until the pool has grown
  onHide: () => void;
}) {
  const { me, league, teams } = useLeague();
  const { busy, run } = useAction();
  const [job, setJob] = useState<ShareJob | null>(null);
  const [sent, setSent] = useState(false);
  const [inviting, setInviting] = useState(false);
  const coming = comingFor(usePoolCompetitions());
  if (!me || !league) return null;
  const crew = teams.filter((t) => t.role === 'gm' && t.user_id).sort((a, b) => Number(b.id === me.id) - Number(a.id === me.id) || a.id - b.id);
  const others = crew.filter((t) => t.id !== me.id).map((t) => t.gm_name || t.name);
  const names = crewNames(others), host = !!me.is_commish;
  const what = coming?.event.what.bracket;
  const text = crewText({ pool: league.name, others, question,
    bracket: bracket?.next_lock ? { what: COMING[bracket.competition]?.what.bracket ?? 'The bracket', locks: lockEt(bracket.next_lock) } : what ? (hasOpened(coming.event) ? { what, locks: lockEt(coming.event.until) } : { what, opens: coming.event.opens }) : null });
  const hide = () => { try { localStorage.setItem(KEY(league.league_id), '1'); } catch { /* private mode */ } onHide(); };
  const send = () => run(async () => {
    // the pool's one open link: it opens the pool for a member and the door for anyone new
    const code = await rpc<string>('pool_share_link');
    setJob({ title: league.name, text, url: inviteLink(code, { src: 'crew', next: coming?.id }) });
    track('invite_share', { via: 'crew', src: 'crew' });
  });
  return (
    <section className="card relative overflow-hidden p-4" aria-label="Who’s in">
      <div aria-hidden className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-[radial-gradient(circle,rgb(var(--gold-rgb)/.22),transparent_70%)]" />
      <div className="relative flex items-start gap-3">
        <h2 className="min-w-0 flex-1 text-balance break-words text-lg font-bold leading-tight text-white">
          {host ? `${names} ${others.length === 1 ? 'is' : 'are'} in.` : `You’re in with ${names}.`} Who’s missing?
        </h2>
        {!host && <button type="button" onClick={hide} aria-label="Hide this" className="-mr-1 -mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-full text-white/50 hover:bg-white/10 hover:text-white"><X size={16} /></button>}
      </div>
      <div className="relative mt-3 grid max-w-md grid-cols-5 gap-1.5">
        {crew.map((t) => (
          <div key={t.id} className="flex min-w-0 flex-col items-center gap-1.5 text-center">
            <TeamBadge team={t} size={44} />
            <span className="line-clamp-2 w-full break-words text-[11px] font-semibold leading-tight text-white">{t.id === me.id ? 'You' : (t.gm_name || t.name)}</span>
          </div>
        ))}
        {Array.from({ length: Math.max(0, CREW - crew.length) }, (_, i) => (
          <button key={i} type="button" disabled={busy} onClick={() => void send()} aria-label="Invite someone to this place" className="group flex min-w-0 flex-col items-center gap-1.5 text-center">
            <span className="grid h-11 w-11 place-items-center rounded-full border-2 border-dashed border-white/25 text-white/50 transition group-hover:border-gold/70 group-hover:text-gold"><Plus size={18} /></span>
            <span className="text-[11px] font-semibold leading-tight text-mute">Open</span>
          </button>
        ))}
      </div>
      <p className="relative mt-3 text-sm leading-snug text-slate-300">{host ? 'Send this to the group chat, or to the one person you want in:' : 'Tell the group chat you’re in:'}</p>
      <p className="relative mt-2 break-words rounded-xl bg-black/25 px-3 py-2.5 text-sm leading-snug text-slate-200 ring-1 ring-white/10">{text}</p>
      <div className="relative mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn-gold inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap" disabled={busy} onClick={() => void send()}><Send size={16} /> Send it</button>
        <button type="button" className="btn-ghost inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap" onClick={() => setInviting(true)}><UserPlus size={16} /> People you know</button>
      </div>
      {host && <PostToChats />}
      <SheetLink games={bracket ? [bracket] : null} coming={coming?.id} className="relative mt-2" />
      {/* a friend who has told the chat has done it: the card goes, and the plain invite is at the foot of the page */}
      <ShareSheet open={!!job} onClose={() => { setJob(null); if (sent && !host) hide(); }} job={job} heading="Tell the group chat" onShared={() => { setSent(true); track('invite_shared', { src: 'crew' }); }} />
      <InvitePeople open={inviting} onClose={() => setInviting(false)} pool={league.name} />
    </section>
  );
}
