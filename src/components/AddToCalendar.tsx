// "Add to calendar" on a pool's home (docs/DEVELOPMENT.md §9.75): every pick that locks and every question that
// closes in the next two weeks, as one calendar file the phone or the computer takes into its own calendar, each with
// a reminder an hour before. Built on the member's device from what they can already see; nothing new is kept.
import { useEffect, useState } from 'react';
import { CalendarPlus, CalendarSync } from 'lucide-react';
import { useLeague } from '../lib/store';
import { rpc } from '../lib/supabase';
import { appLink } from '../lib/host';
import { ics, leagueDates, poolDeadlines } from '../lib/ics';
import { APP_URL, isNativeApp } from '../lib/platform';
import { haptic, shareInApp } from '../lib/native';
import { lockLink, type Ahead, type AheadLock } from '../lib/poolScoreboard';
import type { PoolMarket } from '../lib/pool';
import { useToast } from './ui';

const TWO_WEEKS = 24 * 14;

// hand the file over: the app's share sheet (Calendar is on it), Safari's own "add to calendar" sheet, or a download
async function deliver(text: string, file: string, title: string) {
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
      const events = poolDeadlines({ id: league.league_id, name: league.name }, ahead?.locks ?? [], open, appLink, (l) => lockLink(l as AheadLock));
      if (!events.length) { toast('Nothing locks or closes in the next two weeks'); return; }
      const file = `${league.name.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'pool'}-deadlines.ics`;
      const ok = await deliver(ics(`${league.name} on Super Pools`, events), file, `${league.name}: deadlines`);
      if (ok) { haptic('success'); toast(events.length === 1 ? 'One deadline, ready for your calendar' : `${events.length} deadlines, ready for your calendar`); }
      else toast('This phone wouldn’t take the calendar file', 'err');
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
// carries the seat's own key (calendar_link), so the button is here only once the database can answer it.
const apple = () => /iP(hone|ad|od)|Macintosh/.test(navigator.userAgent);
export const calendarAddress = (token: string) => `${APP_URL}cal/${token}.ics`;

export function KeepCalendar({ className = '' }: { className?: string }) {
  const { league } = useLeague();
  const toast = useToast();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const lid = league?.league_id;
  useEffect(() => {
    let on = true;
    setReady(false);
    if (lid) rpc<string | null>('calendar_link', { p_peek: true }).then(() => { if (on) setReady(true); }).catch(() => { /* not live yet, or no seat here */ });
    return () => { on = false; };
  }, [lid]);
  if (!league || !ready) return null;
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
    else toast('This phone wouldn’t take the calendar file', 'err');
  };
  return (
    <button type="button" onClick={go} className={`inline-flex items-center gap-1.5 rounded-full bg-white/[.06] px-3 py-1.5 text-xs font-semibold text-white/85 ring-1 ring-white/10 hover:bg-white/10 ${className}`}>
      <CalendarPlus className="h-3.5 w-3.5 text-gold" />Add the league’s dates to my calendar
    </button>
  );
}
