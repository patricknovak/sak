// "The playoff bracket opens the night the field is set" on a pool's home, for everyone in it (22 December 2026). The
// event pages start a pool weeks before the bracket can exist, and once it was started nothing in the pool said the
// word again: the host's home was a pick'em, and a friend invited to "our playoff pool" found questions about the
// season. This says what is coming, when, and who does what, and offers the two dates to the member's own calendar:
// the morning after it opens and the first game. Nothing is sent; the reminder is one the member puts there. Once the
// playoffs are in the list the host has PlayoffsOpen, and everyone else is told whose tap it is waiting on.
// For a friend the reminder is the card (27 December 2026, docs/DEVELOPMENT.md §9.141): someone who scanned a sheet on a
// wall is in no group chat and gave no email, so between the end of December and the night it opens nothing of ours can
// reach them. The button comes first, says so, and the reminder carries the way back.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, CalendarPlus, X } from 'lucide-react';
import { rpc } from '../lib/supabase';
import { useLeague } from '../lib/store';
import { usePoolCompetitions } from '../lib/poolOwn';
import { comingFor } from '../lib/comingEvents';
import { stop } from '../lib/format';
import { appLink } from '../lib/host';
import { comingDates, comingPath } from '../lib/comingDates';
import { inAppName, ownBrowser, properBrowser } from '../lib/inApp';
import { isStandalone } from '../lib/push';
import { copyText } from '../lib/share';
import { isGuestEmail } from '../lib/guest';
import { wayBack, wayBackCode } from '../lib/wayBack';
import { ics } from '../lib/ics';
import type { PoolEvent } from '../lib/poolGames';
import { haptic } from '../lib/native';
import { isNativeApp, thisDevice } from '../lib/platform';
import { deliver, deliverFrom } from './AddToCalendar';
import { useToast } from './ui';
import { Ico } from './Ico';

const KEY = (league: number, id: string) => `sp-coming-hide:${league}:${id}`;
const isHidden = (league: number, id: string) => { try { return localStorage.getItem(KEY(league, id)) === '1'; } catch { return false; } };
// the reminder was made on this phone: whether the calendar took it is for the member to see
const SET = (league: number, id: string) => `sp-coming-set:${league}:${id}`;
const isSet = (league: number, id: string) => { try { return localStorage.getItem(SET(league, id)) === '1'; } catch { return false; } };
const DAY = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const WHEN = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function PlayoffsComing() {
  const { league, me, kind, teams, session } = useLeague();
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
  // putting away "it is coming" doesn't put away "it is open"
  const hideId = open ? `${id}:open` : id ?? '';
  if (!next || !league || !me || open === null || isHidden(lid, hideId)) return null;
  const { event } = next;
  // the host, once it's open, is told by PlayoffsOpen, with the button
  if (open && me.is_commish) return null;
  const what = event.what.bracket ?? `A pool on ${event.name}`;
  const host = teams.find((t) => t.is_commish && t.user_id)?.gm_name?.trim() || 'your host';
  const locks = WHEN.format(new Date(event.until));
  const hide = () => { try { localStorage.setItem(KEY(lid, hideId), '1'); } catch { /* private mode */ } bump((n) => n + 1); };
  const guest = isGuestEmail(session?.user?.email);
  const remind = async () => {
    const name = league.name;
    // a friend's reminder opens this pool, by the invite they came in on
    const link = (path: string) => (me.is_commish ? appLink(path) : wayBack(lid, path));
    const events = comingDates(next.id, { pool: name, league: lid, host: !!me.is_commish, by: host, link,
      seat: guest ? `You are ${me.gm_name} in there, on the ${thisDevice()} and in the browser you joined with.` : undefined });
    const file = `${name.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'pool'}-${next.id}.ics`;
    const code = me.is_commish ? null : wayBackCode(lid);
    // from its own address where there is one; a friend whose invite this phone doesn't know gets the file made here
    if (((me.is_commish || code) && await deliverFrom(comingPath(next.id, code))) || await deliver(ics(`${name} on Super Pools`, events), file, `${name}: ${event.name}`)) {
      haptic('success');
      try { localStorage.setItem(SET(lid, next.id), '1'); } catch { /* private mode: the button stays */ }
      bump((n) => n + 1);
      toast('Ready for your calendar: when it opens, and the first game');
    }
    else toast(`This ${thisDevice()} wouldn’t take the calendar file`, 'err');
  };
  // inside another app's browser the file may go nowhere, and nothing says so. Its address opens in any browser with no
  // sign-in, so it can be taken there while the seat stays here
  const app = !isNativeApp() && !me.is_commish && wayBackCode(lid) ? inAppName(navigator.userAgent, isStandalone()) : null;
  const copyFile = async () => {
    const ok = await copyText(new URL(comingPath(next.id, wayBackCode(lid)), location.origin).href);
    toast(ok ? `Copied. Paste it into ${properBrowser(navigator.userAgent)}` : 'Couldn’t copy it here', ok ? undefined : 'err');
  };
  const close = <button type="button" onClick={hide} aria-label="Hide this" className="-mr-1 -mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-full text-white/50 hover:bg-white/10 hover:text-white"><X size={16} /></button>;
  // made: what to look for, since only the member can see whether their calendar kept it
  if (!open && !me.is_commish && isSet(lid, next.id)) return (
    <section className="card flex items-start gap-3 p-4" aria-label={`${what} is coming`}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gold/15 text-gold" aria-hidden><CalendarCheck size={20} /></span>
      <div className="min-w-0 flex-1">
        <h2 className="text-balance font-bold leading-snug text-white">{what} opens {event.opens}.</h2>
        <p className="mt-1 text-sm leading-snug text-slate-300">Your calendar should have a reminder on {DAY.format(new Date(event.remind))}. Not there? Open the file your {thisDevice()} saved, or <button type="button" onClick={() => void remind()} className="font-semibold text-white underline underline-offset-2">get it again</button>.</p>
        {app && <p className="mt-2 text-sm leading-snug text-slate-300">{ownBrowser(app).replace(/^t/, 'T')} doesn’t always pass it on. <button type="button" onClick={() => void copyFile()} className="font-semibold text-white underline underline-offset-2">Copy the reminder’s link</button> and open it in {properBrowser(navigator.userAgent)}.</p>}
      </div>
      {close}
    </section>
  );
  // a friend, before it opens: the button above the words, so it is on the first screen of a phone
  const lead = !open && !me.is_commish;
  return (
    <section className="card relative overflow-hidden p-4" aria-label={open ? `${what} is open` : `${what} is coming`}>
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gold/15 text-2xl" aria-hidden><Ico e="🏆" /></span>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-black uppercase tracking-[.18em] text-gold">{open ? 'Open now' : 'Coming to this pool'}</div>
          <h2 className="mt-0.5 text-balance text-lg font-bold leading-tight text-white">{open ? `${what} is open.` : `${what} opens ${event.opens}.`}</h2>
          {!lead && <p className="mt-1 text-sm leading-snug text-slate-300">
            {open ? <>It joins this pool with one tap of {host}’s. Nothing here yet? Give them a nudge in the chat. Picks lock {stop(locks)}</>
              : <>You add it here that night in a tap: same pool, same people, same table. Everyone fills one in before the first game, {stop(locks)} Until then, play what’s on now.</>}
          </p>}
        </div>
        {close}
      </div>
      {lead && <>
        <button type="button" onClick={() => void remind()} className="btn-gold mt-3 flex w-full items-center justify-center gap-2"><CalendarPlus size={16} /> Remind me from my calendar</button>
        <p className="mt-2.5 text-sm leading-snug text-slate-300"><b className="text-white">We won’t email you when it opens.</b> This puts it in your own calendar for the next morning, with a link back here, and again for the first game, {stop(locks)} {host} adds the bracket that night. Until then, play what’s on now.</p>
      </>}
      {open ? <Link to="/chat" className="btn-ghost mt-3 flex w-full items-center justify-center">Open the chat</Link>
        : !lead && <button type="button" onClick={() => void remind()} className="btn-ghost mt-3 flex w-full items-center justify-center gap-2"><CalendarPlus size={16} className="text-gold" /> Remind me from my calendar</button>}
    </section>
  );
}
