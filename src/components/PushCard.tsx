import { useEffect, useState } from 'react';
import { useBrand } from '../lib/brand';
import { useLeague } from '../lib/store';
import { useLast } from '../lib/keepState';
import { BellRing, BellOff, Smartphone } from 'lucide-react';
import { pushOn, disablePush, enablePush, isIOS, isStandalone, pushOffAtOnce, pushSupported, sendTestPush } from '../lib/push';
import { useAction } from './ui';
import { isNativeApp, thisDevice } from '../lib/platform';
import { isGuestEmail } from '../lib/guest';
import { Ico } from './Ico';
import { said } from '../lib/plainWords';
import { useHolding } from './Held';

// "Not now" on the offer: kept on this phone, with the day it was said
const SNOOZE = 'sak-push-later', SNOOZE_DAYS = 30;
const snoozed = () => { try { return Date.now() - Number(localStorage.getItem(SNOOZE) ?? 0) < SNOOZE_DAYS * 86400000; } catch { return false; } };

// "Turn on alerts" card: on-the-clock, trade offers, bets and @mentions straight to your phone
export function PushCard({ compact, hideWhenOn }: { compact?: boolean; hideWhenOn?: boolean }) {
  const brand = useBrand();
  const { league, draft, kind, session } = useLeague();
  const pool = kind === 'predict';
  // the draft is what to be woken for only while there's one to come; in season it's trades, bets, injuries and mentions
  const drafting = draft?.status === 'live' || draft?.status === 'paused' || ['keepers', 'predraft'].includes(league?.phase ?? '');
  const [asked, setOn] = useLast<boolean | null>('alerts.on', null);
  // Off is known at once wherever alerts were never allowed. Otherwise the browser or the phone is asked, and there is no
  // card until it has said: the page it stands on waits for it, so nothing under it is pushed down (docs/DEVELOPMENT.md §9.192)
  const on = asked ?? pushOffAtOnce();
  useHolding(on === null);
  const { busy, run } = useAction();
  const supported = pushSupported();
  const iosNeedsInstall = isIOS() && !isStandalone();
  // an iPhone's Home Screen copy keeps its own storage and opens signed out: a member who joined with just a name would
  // find no place there, so they are told to add an email before the steps
  const guest = iosNeedsInstall && isGuestEmail(session?.user?.email);
  // inside the store app there is no site to close
  const closed = isNativeApp() ? 'app' : 'site';
  const device = thisDevice(), buzz = device === 'phone' ? 'A buzz' : 'An alert', apple = device === 'iPad' ? 'iPad' : 'iPhone';
  const [later, setLater] = useState(snoozed);

  const notNow = () => { try { localStorage.setItem(SNOOZE, String(Date.now())); } catch { /* private window: gone until the page is opened again */ } setLater(true); };

  // The first test is the proof, so it says when it didn't arrive: on 21 December 2026 the first iPhone to turn alerts
  // on was told a test was sent while Apple was refusing every one (docs/DEVELOPMENT.md §9.122).
  const turnOn = async () => {
    await enablePush();
    setOn(true);
    const r = await sendTestPush().catch(() => null);
    if (!r?.sent) throw new Error('Alerts are on for this device, but the test didn’t get through. Try “Send a test” in a minute.');
  };

  useEffect(() => {
    if (!supported) { setOn(false); return; }
    pushOn().then(setOn).catch(() => setOn(false));
  }, [supported]);

  if (on === null || (hideWhenOn && on)) return null;
  if (hideWhenOn && !supported && !iosNeedsInstall) return null;
  // where the card is an offer (Home, the pool, the draft room), "Not now" is an answer: it stays away for a month on
  // this phone. Profile always has it.
  if (hideWhenOn && later) return null;

  return (
    <div className={`card relative overflow-hidden ${compact ? 'p-3' : 'p-4'}`} style={{ background: on ? 'linear-gradient(135deg, rgba(52,211,153,.14), rgba(15,23,41,.8) 60%)' : 'linear-gradient(135deg, rgba(76,195,255,.16), rgba(15,23,41,.8) 60%)' }}>
      <div className="flex items-start gap-3">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ring-1 ${on ? 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/30' : 'bg-sky-400/15 text-sky-300 ring-sky-400/30'}`}>
          {on ? <BellRing size={20} /> : iosNeedsInstall ? <Smartphone size={20} /> : <BellOff size={20} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-bold">{on ? 'Alerts are on for this device' : drafting && !pool ? 'Get draft & trade alerts' : `Get alerts on your ${device}`}</div>
          <p className="mt-0.5 text-sm text-slate-300">
            {on ? (pool ? 'You’ll get a buzz when your calls are about to close, a question settles or someone @mentions you.' : drafting ? said('You’ll get a buzz when you’re on the clock, get a trade offer, a bet challenge or an @mention.') : said('You’ll get a buzz for a trade offer, a bet challenge, an injury on your roster or an @mention.'))
              : guest ? `On ${apple}, alerts come from the Home Screen copy of ${brand.short}, and it opens signed out. Add an email first (Keep your place) so you can sign in there. Then tap Share → “Add to Home Screen” and turn alerts on from the new icon.`
              : iosNeedsInstall ? `On ${apple}: tap Share → “Add to Home Screen”, open ${brand.short} from your Home Screen, then turn alerts on here.`
              : !supported ? (isNativeApp() ? `Alerts on this ${device} come with the next app update.` : 'This browser can’t do push notifications. Try Chrome, Edge or Safari.')
              : pool ? `${buzz} on your ${device} when your calls are about to close, a question settles or someone @mentions you, even with the ${closed} closed.`
              : drafting ? `Never miss your pick: ${buzz.toLowerCase()} on your ${device} when you’re on the clock, even with the ${closed} closed.`
              : said`${buzz} on your ${device} for a trade offer, a bet challenge, an injury on your roster or an @mention, even with the ${closed} closed.`}
          </p>
          {!supported && hideWhenOn && <div className="mt-2.5"><button className="btn-ghost btn-sm" onClick={notNow}>Got it</button></div>}
          {supported && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {!on && <button className="btn-blue btn-sm" disabled={busy} onClick={() => run(turnOn, 'Alerts on. We just sent you a test 🔔')}><Ico e="🔔" /> Turn on alerts</button>}
              {!on && hideWhenOn && <button className="btn-ghost btn-sm" disabled={busy} onClick={() => run(async () => notNow(), 'No problem. Alerts are on your Profile whenever you want them')}>Not now</button>}
              {on && <button className="btn-ghost btn-sm" disabled={busy} onClick={() => run(async () => { const r = await sendTestPush(); if (!r.sent) throw new Error('Couldn’t reach this device. Turn alerts off and on again.'); }, 'Test sent 🔔')}>Send a test</button>}
              {on && <button className="btn-ghost btn-sm" disabled={busy} onClick={() => run(async () => { await disablePush(); setOn(false); }, 'Alerts off for this device')}>Turn off</button>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

