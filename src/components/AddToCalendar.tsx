// "Add to calendar" on a pool's home (docs/DEVELOPMENT.md §9.75): every pick that locks and every question that
// closes in the next two weeks, as one calendar file the phone or the computer takes into its own calendar, each with
// a reminder an hour before. Built on the member's device from what they can already see; nothing new is kept.
import { useEffect, useState } from 'react';
import { CalendarPlus, CalendarSync } from 'lucide-react';
import { useLeague } from '../lib/store';
import { useLast } from '../lib/keepState';
import { rpc } from '../lib/supabase';
import { appLink } from '../lib/host';
import { ics, leagueDates, poolDeadlines } from '../lib/ics';
import { APP_URL, isNativeApp, thisDevice } from '../lib/platform';
import { haptic, shareInApp } from '../lib/native';
import { lockLink, type Ahead, type AheadLock } from '../lib/poolScoreboard';
import type { PoolMarket } from '../lib/pool';
import { titled } from '../lib/plainWords';
import { useToast } from './ui';
import { useHolding } from './Held';

const TWO_WEEKS = 24 * 14;

// hand the file over: the app's share sheet (Calendar is on it), Safari's own "add to calendar" sheet, or a download
export async function deliver(text: string, file: string, title: string) {
  const blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
  if (isNativeApp()) {
    const r = await shareInApp({ title, text: '', blob, file });
    return r !== 'unsupported';
  }
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const a = document.createElement('a');
  const url = ios ? `data:text/calendar;charset=utf-8,${encodeURIComponent(text)}` : URL.createObjectURL(blob);
  a.href = url; a.download = file; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  if (!ios) window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return true;
}

// Hand over a file the Worker serves (worker/calendar.ts). Chrome on an iPhone opens the calendar only for a file with a
// web address, and an app's own browser can pass no other kind on. Asked for first: where there is no Worker, or no
// connection, the caller makes the file here instead and nobody is sent to an error page.
export async function deliverFrom(path: string) {
  if (isNativeApp()) return false;
  const url = new URL(path, location.origin).href;
  const r = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(5000) }).catch(() => null);
  if (!r?.ok || !r.headers.get('content-type')?.startsWith('text/calendar')) return false;
  location.assign(url);
  return true;
}

export function AddToCalendar({ markets, className = '' }: { markets: PoolMarket[]; className?: string }) {
  const { league } = useLeague();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!league) return null;
  const go = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const ahead = await rpc<Ahead>('pool_ahead', { p_hours: TWO_WEEKS }).catch(() => null);
      const until = Date.now() + TWO_WEEKS * 36e5;
      const open = markets.filter((m) => m.status === 'open' && new Date(m.closes_at).getTime() < until);
      const events = poolDeadlines({ id: league.league_id, name: league.name }, (ahead?.locks ?? []).map(titled), open, appLink, (l) => lockLink(l as AheadLock));
      if (!events.length) { toast('Nothing locks or closes in the next two weeks'); return; }
      const file = `${league.name.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'pool'}-deadlines.ics`;
      const ok = await deliver(ics(`${league.name} on Super Pools`, events), file, `${league.name}: deadlines`);
      if (ok) { haptic('success'); toast(events.length === 1 ? 'One deadline, ready for your calendar' : `${events.length} deadlines, ready for your calendar`); }
      else toast(`This ${thisDevice()} wouldn’t take the calendar file`, 'err');
    } finally { setBusy(false); }
  };
  return (
    <button type="button" onClick={go} disabled={busy} className={`inline-flex items-center gap-1.5 rounded-full bg-white/[.06] px-3 py-1.5 text-xs font-semibold text-white/85 ring-1 ring-white/10 hover:bg-white/10 disabled:opacity-60 ${className}`}>
      <CalendarPlus className="h-3.5 w-3.5 text-gold" />{busy ? 'Getting the dates…' : 'Add the deadlines to my calendar'}
    </button>
  );
}

// "Keep my calendar up to date" beside it (migration 401, §9.89): the same deadlines as a calendar the phone subscribes
// to, read again by its calendar app every few hours, so next week's lock arrives without another tap. The address
// carries the seat's own key (calendar_link), made the first time a member asks for it.
const apple = () => /iP(hone|ad|od)|Macintosh/.test(navigator.userAgent);
export const calendarAddress = (token: string) => `${APP_URL}cal/${token}.ics`;

export function KeepCalendar({ className = '' }: { className?: string }) {
  const { league } = useLeague();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!league) return null;
  const go = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const token = await rpc<string>('calendar_link', {});
      if (!token) { toast('Couldn’t set up the calendar. Try again in a moment.', 'err'); return; }
      const https = calendarAddress(token);
      const webcal = https.replace(/^https?:/, 'webcal:');
      haptic('success');
      // an iPhone, iPad or Mac hands webcal: to Calendar, which asks before subscribing; anywhere else Google Calendar's
      // own "add by address" page does the same
      if (apple()) window.location.href = webcal;
      else window.open(`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`, '_blank', 'noopener');
      toast('Your calendar will ask to subscribe. New deadlines then arrive on their own.');
    } catch { toast('Couldn’t set up the calendar. Try again in a moment.', 'err'); }
    finally { setBusy(false); }
  };
  return (
    <button type="button" onClick={go} disabled={busy} className={`inline-flex items-center gap-1.5 rounded-full bg-white/[.06] px-3 py-1.5 text-xs font-semibold text-white/85 ring-1 ring-white/10 hover:bg-white/10 disabled:opacity-60 ${className}`}>
      <CalendarSync className="h-3.5 w-3.5 text-gold" />{busy ? 'Setting it up…' : 'Keep my calendar up to date'}
    </button>
  );
}

// On Profile, only for a member who has a calendar address: a new one shuts the old, for when the address has been
// somewhere it shouldn't. Their calendar app keeps the old subscription until they remove it, so the row says so.
export function CalendarAddressRow() {
  const { league } = useLeague();
  const toast = useToast();
  // null until it has been asked whether this seat has one: the page waits to know (§9.192)
  const [has, setHas] = useLast<boolean | null>('calendar.address', null);
  const [asked, setAsked] = useState(false);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const lid = league?.league_id;
  useEffect(() => {
    let on = true;
    setSure(false);
    if (lid) rpc<string | null>('calendar_link', { p_peek: true }).then((t) => { if (on) setHas(!!t); }).catch(() => { /* no seat here, or no line */ }).then(() => { if (on) setAsked(true); });
    return () => { on = false; };
  }, [lid]); // eslint-disable-line react-hooks/exhaustive-deps
  useHolding(!!lid && has === null && !asked);
  if (!league || !has) return null;
  const reset = async () => {
    if (busy) return;
    if (!sure) { setSure(true); return; }
    setBusy(true);
    try {
      await rpc<string>('calendar_link_reset', {});
      haptic('success'); setSure(false);
      toast('Done. The old address is shut. Subscribe again from the pool’s home.');
    } catch { toast('That didn’t go through. Nothing changed.', 'err'); }
    finally { setBusy(false); }
  };
  return (
    <div className="mt-3 flex w-full items-center gap-3 rounded-2xl bg-white/[.04] px-3 py-2.5 ring-1 ring-white/[.06]">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/[.06]"><CalendarSync className="h-4 w-4 text-gold" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">Your calendar follows {league.name}</span>
        <span className="mt-0.5 block text-xs leading-snug text-mute">{sure ? 'The calendar you subscribed stops updating. Remove it in your calendar app, then subscribe again.' : 'Through a private address. If it has been shared by mistake, make a new one.'}</span>
      </span>
      <button type="button" onClick={() => void reset()} disabled={busy} className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 disabled:opacity-60 ${sure ? 'bg-gold text-ink ring-transparent' : 'bg-white/[.06] text-white/85 ring-white/10 hover:bg-white/10'}`}>
        {busy ? 'Working…' : sure ? 'Yes, new address' : 'New address'}
      </button>
    </div>
  );
}

// a fantasy league's dates still ahead (keepers due, draft night, the trade deadline), on the League page's rules
export function AddLeagueDates({ className = '' }: { className?: string }) {
  const { league } = useLeague();
  const toast = useToast();
  if (!league) return null;
  const events = leagueDates({ ...league, id: league.league_id }, appLink);
  if (!events.length) return null;
  const go = async () => {
    const file = `${league.name.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'league'}-dates.ics`;
    const ok = await deliver(ics(`${league.name} on Super Pools`, events), file, `${league.name}: dates`);
    if (ok) { haptic('success'); toast(events.length === 1 ? 'One date, ready for your calendar' : `${events.length} dates, ready for your calendar`); }
    else toast(`This ${thisDevice()} wouldn’t take the calendar file`, 'err');
  };
  return (
    <button type="button" onClick={go} className={`inline-flex items-center gap-1.5 rounded-full bg-white/[.06] px-3 py-1.5 text-xs font-semibold text-white/85 ring-1 ring-white/10 hover:bg-white/10 ${className}`}>
      <CalendarPlus className="h-3.5 w-3.5 text-gold" />Add the league’s dates to my calendar
    </button>
  );
}
