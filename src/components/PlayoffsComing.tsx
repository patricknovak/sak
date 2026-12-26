// "The playoff bracket opens the night the field is set" on a pool's home, for everyone in it (22 December 2026). The
// event pages start a pool weeks before the bracket can exist, and once it was started nothing in the pool said the
// word again: the host's home was a pick'em, and a friend invited to "our playoff pool" found questions about the
// season. This says what is coming, when, and who does what, and offers the two dates to the member's own calendar:
// the morning after it opens and the first game. Nothing is sent; the reminder is one the member puts there. Once the
// playoffs are in the list the host has PlayoffsOpen, and everyone else is told whose tap it is waiting on.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, X } from 'lucide-react';
import { rpc } from '../lib/supabase';
import { useLeague } from '../lib/store';
import { usePoolCompetitions } from '../lib/poolOwn';
import { comingFor } from '../lib/comingEvents';
import { appLink } from '../lib/host';
import { ics } from '../lib/ics';
import type { PoolEvent } from '../lib/poolGames';
import { haptic } from '../lib/native';
import { deliver } from './AddToCalendar';
import { useToast } from './ui';

const KEY = (league: number, id: string) => `sp-coming-hide:${league}:${id}`;
const isHidden = (league: number, id: string) => { try { return localStorage.getItem(KEY(league, id)) === '1'; } catch { return false; } };
const WHEN = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function PlayoffsComing() {
  const { league, me, kind, teams } = useLeague();
  const toast = useToast();
  const own = usePoolCompetitions();
  const lid = league?.league_id ?? 0;
  const next = kind === 'predict' && me?.role === 'gm' ? comingFor(own) : null;
  const id = next?.id;
  const [open, setOpen] = useState<boolean | null>(null);
  const [, bump] = useState(0);
  useEffect(() => {
    if (!id) return;
    setOpen(null);
    rpc<PoolEvent[]>('pool_event_list').then((e) => setOpen(!!e?.some((x) => x.competition === id)), () => setOpen(false));
  }, [id, lid]);
  if (!next || !league || !me || open === null || isHidden(lid, next.id)) return null;
  const { event } = next;
  // the host, once it's open, is told by PlayoffsOpen, with the button
  if (open && me.is_commish) return null;
  const what = event.what.bracket ?? `A pool on ${event.name}`;
  const host = teams.find((t) => t.is_commish && t.user_id)?.gm_name?.trim() || 'your host';
  const locks = WHEN.format(new Date(event.until));
  const hide = () => { try { localStorage.setItem(KEY(lid, next.id), '1'); } catch { /* private mode */ } bump((n) => n + 1); };
  const remind = async () => {
    const name = league.name;
    const events = [
      { uid: `opens-${lid}-${next.id}@superpoolsai.com`, start: new Date(event.remind), alarm: 5, url: appLink('/'), title: me.is_commish ? `Add the bracket to ${name}` : `Fill in your bracket: ${name}`,
        note: me.is_commish ? `${what} opens ${event.opens}. Your pool’s home has the button: one tap adds it, and the next sends the group the link. Everyone fills theirs in before the first game.` : `${what} opens ${event.opens}. Open ${name} and fill yours in before the first game.` },
      { uid: `locks-${lid}-${next.id}@superpoolsai.com`, start: new Date(event.until), alarm: 180, url: appLink('/picks'), title: `First game, brackets lock: ${name}`,
        note: 'Everything has to be picked before this.' },
    ].filter((e) => e.start.getTime() > Date.now());
    const file = `${name.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'pool'}-${next.id}.ics`;
    if (await deliver(ics(`${name} on Super Pools`, events), file, `${name}: ${event.name}`)) { haptic('success'); toast('Ready for your calendar: when it opens, and the first game'); }
    else toast('This phone wouldn’t take the calendar file', 'err');
  };
  return (
    <section className="card relative overflow-hidden p-4" aria-label={open ? `${what} is open` : `${what} is coming`}>
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gold/15 text-2xl" aria-hidden>🏆</span>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-black uppercase tracking-[.18em] text-gold">{open ? 'Open now' : 'Coming to this pool'}</div>
          <h2 className="mt-0.5 text-balance text-lg font-bold leading-tight text-white">{open ? `${what} is open.` : `${what} opens ${event.opens}.`}</h2>
          <p className="mt-1 text-sm leading-snug text-slate-300">
            {open ? <>It joins this pool with one tap of {host}’s. Nothing here yet? Give them a nudge in the chat. Picks lock {locks}.</>
              : me.is_commish ? <>You add it here that night in a tap: same pool, same people, same table. Everyone fills one in before the first game, {locks}. Until then, play what’s on now.</>
              : <>{host} adds it to this pool that night, and you fill yours in right here before the first game, {locks}. Until then, play what’s on now.</>}
          </p>
        </div>
        <button type="button" onClick={hide} aria-label="Hide this" className="-mr-1 -mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-full text-white/50 hover:bg-white/10 hover:text-white"><X size={16} /></button>
      </div>
      {open ? <Link to="/chat" className="btn-ghost mt-3 flex w-full items-center justify-center">Open the chat</Link>
        : <button type="button" onClick={() => void remind()} className="btn-ghost mt-3 flex w-full items-center justify-center gap-2"><CalendarPlus size={16} className="text-gold" /> Remind me from my calendar</button>}
    </section>
  );
}
