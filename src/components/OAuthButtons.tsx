// "Continue with Google / Apple" (src/lib/oauth.ts): drawn only for the providers switched on, so it is nothing at
// all until one is. Never inside a <form> as a submit: each is a plain button.
import { useEffect, useState } from 'react';
import { continueWith, oauthProviders, type Provider } from '../lib/oauth';
import { Spinner } from './ui';

const GoogleMark = () => (
  <svg viewBox="0 0 18 18" className="h-[18px] w-[18px]" aria-hidden="true">
    <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z" />
    <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z" />
    <path fill="#FBBC05" d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33Z" />
    <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z" />
  </svg>
);
const AppleMark = () => (
  <svg viewBox="0 0 18 18" className="h-[18px] w-[18px]" aria-hidden="true">
    <path fill="currentColor" d="M14.2 9.56c-.02-1.86 1.52-2.75 1.59-2.8-.87-1.26-2.21-1.44-2.69-1.46-1.14-.12-2.23.67-2.81.67-.58 0-1.47-.66-2.42-.64-1.24.02-2.39.72-3.03 1.83-1.3 2.24-.33 5.55.92 7.37.62.89 1.35 1.89 2.31 1.85.93-.04 1.28-.6 2.4-.6s1.44.6 2.42.58c1-.02 1.63-.9 2.24-1.8.71-1.03 1-2.03 1.01-2.08-.02-.01-1.93-.74-1.95-2.92ZM12.36 4.1c.51-.62.86-1.48.76-2.34-.74.03-1.63.5-2.16 1.11-.47.55-.89 1.43-.78 2.27.83.06 1.67-.42 2.18-1.04Z" />
  </svg>
);

// `before` runs as the browser is about to leave (a page keeps what was typed for the way back)
export function OAuthButtons({ route, onError, before, verb = 'Continue', className = '' }: { route?: string; onError?: (m: string) => void; before?: () => void; verb?: string; className?: string }) {
  const [on, setOn] = useState<Provider[]>([]);
  const [busy, setBusy] = useState<Provider | null>(null);
  useEffect(() => { let live = true; oauthProviders().then((p) => { if (live) setOn(p); }); return () => { live = false; }; }, []);
  if (!on.length) return null;
  const go = async (p: Provider) => {
    setBusy(p);
    // the iPhone app's Apple sheet signs in where the member stands (or is closed): the page carries on from there
    try { before?.(); if ((await continueWith(p, route)) !== 'left') setBusy(null); }
    catch { setBusy(null); onError?.('Couldn’t reach that sign-in. Try again, or use your email.'); }
  };
  return (
    <div className={`relative ${className}`}>
      <div className="grid gap-2">
        {on.includes('apple') && (
          <button type="button" disabled={!!busy} onClick={() => go('apple')} className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-white px-4 py-3 text-[15px] font-semibold text-black transition active:scale-[.99] disabled:opacity-70">
            {busy === 'apple' ? <Spinner /> : <AppleMark />}{verb} with Apple
          </button>
        )}
        {on.includes('google') && (
          <button type="button" disabled={!!busy} onClick={() => go('google')} className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-white px-4 py-3 text-[15px] font-semibold text-[#1f1f1f] transition active:scale-[.99] disabled:opacity-70">
            {busy === 'google' ? <Spinner /> : <GoogleMark />}{verb} with Google
          </button>
        )}
      </div>
      <div className="my-3 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[.16em] text-white/45"><span className="h-px flex-1 bg-white/15" />or with your email<span className="h-px flex-1 bg-white/15" /></div>
    </div>
  );
}
