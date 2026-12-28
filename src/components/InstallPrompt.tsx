// "Add the app to your Home Screen": the steps for this phone (24 October 2026). On Home it rises above the dock once,
// for a member on a phone browser who hasn't installed it, and keeps away a week after Not now (a month once closed);
// on Profile it stays as a card until the app is installed. Chrome on Android installs in a tap; Safari needs the
// Share sheet, so it shows the three steps.
import { useEffect, useState } from 'react';
import { MoreVertical, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { useLeague } from '../lib/store';
import { getAnalyticsConsent, hasGaId } from '../lib/analytics';
import { hideInstall, installHidden, useInstall } from '../lib/install';
import { freshArrival } from '../lib/inviteShare';
import { isNativeApp, thisDevice } from '../lib/platform';
import { iosAppUrl } from '../lib/storeApp';
import { isGuestEmail } from '../lib/guest';
import { homeIcon, PRODUCT_ICON } from '../lib/homeIcon';

function Steps({ platform }: { platform: 'ios' | 'android' | 'other' }) {
  const steps = platform === 'ios'
    ? [[<Share key="s" className="h-4 w-4" />, <>Tap <b className="text-white">Share</b> in Safari’s bar (on some iPhones it’s under <b className="text-white">···</b>)</>],
       [<PlusSquare key="p" className="h-4 w-4" />, <>Choose <b className="text-white">Add to Home Screen</b>, leave Open as Web App on, and tap <b className="text-white">Add</b></>],
       [<Smartphone key="m" className="h-4 w-4" />, <>Open it from the new icon: full screen, and alerts work</>]]
    : [[<MoreVertical key="m" className="h-4 w-4" />, <>Tap the browser’s <b className="text-white">⋮</b> menu</>],
       [<PlusSquare key="p" className="h-4 w-4" />, <>Choose <b className="text-white">Install app</b> or <b className="text-white">Add to Home screen</b></>],
       [<Smartphone key="s" className="h-4 w-4" />, <>Open it from the new icon: full screen, with alerts</>]];
  return (
    <ol className="mt-3 space-y-2">
      {steps.map(([icon, text], i) => (
        <li key={i} className="flex items-start gap-2.5 text-sm leading-snug text-slate-200">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-gold/15 text-gold ring-1 ring-gold/30">{icon}</span>
          <span className="pt-1">{text}</span>
        </li>
      ))}
    </ol>
  );
}

function WebInstallPrompt({ variant = 'sheet' }: { variant?: 'sheet' | 'card' }) {
  const { league, session } = useLeague();
  const { platform, standalone, canPrompt, held, prompt } = useInstall();
  const [show, setShow] = useState(variant === 'card');
  // the sheet waits a moment, never sits over the cookie question, and never rises on the visit right after a create
  // or a join (that screen's one job is the invite or the first call)
  useEffect(() => {
    if (variant !== 'sheet') return;
    const t = setTimeout(() => setShow(!installHidden() && !freshArrival() && !(hasGaId() && getAnalyticsConsent() == null)), 2500);
    return () => clearTimeout(t);
  }, [variant]);
  // once the store app is released (src/lib/storeApp.ts, §9.118) an iPhone is offered it first: the Lock Screen on a
  // game night, the widget and Siri are only there. The Home Screen steps stay a tap away, for a member who would
  // rather keep the site (a league that plays for money keeps its dollar pages on the site only, §9.70).
  const store = platform === 'ios' ? iosAppUrl() : null;
  const [steps, setSteps] = useState(false);
  // a seat joined with just a name lives in this browser. An iPhone's Home Screen copy keeps its own storage, apart
  // from Safari's, and so does the app: both open signed out and ask for an email the member never gave. They are
  // pointed at Keep your place first, and the Home Screen or the App Store after it (Android's installed copy shares
  // Chrome's sign-in, so nothing is lost there)
  const guest = platform === 'ios' && isGuestEmail(session?.user?.email);
  // nor over a bracket to add, to tell the group about or to fill in: those cards hold it back (HoldInstall)
  if (standalone || platform === 'other' || !show || (held && variant === 'sheet')) return null;
  const close = (days: number) => { hideInstall(days); setShow(false); };
  // the picture they will find on the phone afterwards: only an iPhone's Home Screen takes a league's own crest
  const mark = (platform === 'ios' && !store ? homeIcon(league?.league_id) : PRODUCT_ICON).home;
  const body = (
    <>
      <div className="flex items-start gap-3">
        <img src={mark} alt="" className="h-11 w-11 shrink-0 rounded-xl ring-1 ring-white/15" />
        <div className="min-w-0 flex-1">
          <div className="font-display text-lg font-extrabold leading-tight text-white">{store ? 'Get the iPhone app' : 'Get the full-screen app'}</div>
          <p className="mt-0.5 text-sm leading-snug text-slate-300">{store
            ? guest ? <>You joined with just a name, and the app asks you to sign in. Add an email first so your place comes with you, then get the app.</>
              : <>Free on the App Store: {league?.name ?? 'your league'} full screen, game night on your Lock Screen, a Home Screen widget and alerts.</>
            : guest ? <>You joined with just a name, and the Home Screen copy opens signed out. Add an email first so your place comes with you, then add it.</>
            : <>Add it to your Home Screen: no browser bars, more room for {league?.name ?? 'your league'}, and alerts on your {thisDevice()}.</>}</p>
        </div>
        {variant === 'sheet' && <button type="button" onClick={() => close(30)} aria-label="Close" className="relative -mr-1 -mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-full text-mute hover:bg-white/[.06] after:absolute after:-inset-1"><X className="h-4 w-4" /></button>}
      </div>
      {guest && variant === 'sheet' && <a href="#/profile" className="btn-gold mt-3 w-full py-2.5">Add my email</a>}
      {guest && variant === 'card' && <p className="mt-3 text-sm font-semibold text-gold">Keep your place, just above, is where the email goes.</p>}
      {store ? (
        <>
          <a href={store} target="_blank" rel="noopener" className={guest ? 'btn-ghost mt-2 w-full py-2' : 'btn-gold mt-3 w-full py-2.5'}>Open the App Store</a>
          {steps ? <><p className="mt-3 text-xs font-semibold text-slate-300">To keep the site instead, add it to your Home Screen:</p><Steps platform={platform} /></>
            : <button type="button" onClick={() => setSteps(true)} className="mt-2.5 w-full text-center text-xs font-semibold text-slate-300 underline decoration-white/20 underline-offset-2">Or add this site to your Home Screen instead</button>}
        </>
      ) : platform === 'android' && canPrompt
        ? <button type="button" className="btn-gold mt-3 w-full py-2.5" onClick={async () => { if (await prompt()) setShow(false); }}>Install the app</button>
        : guest ? (steps ? <Steps platform={platform} />
          : <button type="button" onClick={() => setSteps(true)} className="mt-2.5 w-full text-center text-xs font-semibold text-slate-300 underline decoration-white/20 underline-offset-2">Email added? Show the Home Screen steps</button>)
        : <Steps platform={platform} />}
      {variant === 'sheet' && <button type="button" onClick={() => close(7)} className="mt-3 w-full text-center text-sm font-semibold text-mute hover:text-white">Not now</button>}
    </>
  );
  if (variant === 'card') return <div className="card p-4">{body}</div>;
  return (
    <div className="pointer-events-none fixed inset-x-0 z-40 flex justify-center px-3 lg:hidden" style={{ bottom: 'calc(88px + env(safe-area-inset-bottom))' }} role="dialog" aria-label={store ? 'Get the iPhone app' : 'Add the app to your Home Screen'}>
      <div className="animate-pop pointer-events-auto w-full max-w-md rounded-3xl border border-gold/30 bg-[#0e1527] p-4 shadow-[0_24px_60px_-20px_rgba(0,0,0,.9)]">{body}</div>
    </div>
  );
}

// the store app is already installed: no Home Screen steps there
export function InstallPrompt(p: { variant?: 'sheet' | 'card' }) {
  if (isNativeApp()) return null;
  return <WebInstallPrompt {...p} />;
}
