import { OAuthButtons } from '../components/OAuthButtons';
import { PasskeyButton } from '../components/Passkeys';
import { oauthFailure } from '../lib/oauth';
import { useEffect, useRef, useState } from 'react';
import { remembered, setRemember, supabase } from '../lib/supabase';
import { Spinner } from '../components/ui';
import { LeagueCrest, ProductMark, Wordmark } from '../components/Brand';
import { useLeague } from '../lib/store';
import { PRODUCT } from '../lib/brand';
import { OpenNow } from '../components/OpenNow';
import { ConsentSlot } from '../components/ConsentBanner';
import { inviteCode } from '../lib/inviteCode';

// Sign in with your email and password (Patrick's call, October 2026; every SaK account has its own email since step 2).
// Forgot your password: the league emails you a code, you type it with a new password, and you're in. The code works
// on any device (no link to open on the right phone).
export default function Login() {
  // league by host: SaK's own address keeps SaK; another pool's address wears that pool; the product app
  // (app.superpoolsai.com) is Super Pools, never SaK
  const { host, brand } = useLeague();
  const sak = host?.id === 1;
  const other = !!host && host.id !== 1;
  const product = !host;
  // a prediction pool's address speaks the pool's words: no puck, no hockey (docs/BRAND.md)
  const pool = host?.kind === 'predict';
  useEffect(() => {
    document.title = product ? PRODUCT.name : other ? (host.name || PRODUCT.name) : 'SAK Superleague';
  }, [product, other, host?.name]);
  const [email, setEmail] = useState(() => { try { return localStorage.getItem('sak-last-email') ?? ''; } catch { return ''; } });
  const [remember, setRem] = useState(remembered);
  // Nobody has signed in on this phone before: on the product's own address that is someone new far more often than a
  // member, and a sign-in form is the one thing they can't use. They get the welcome first (start a pool with just a
  // name, open an invite, look around) and the form under it (docs/DEVELOPMENT.md §9.116).
  const [firstTime] = useState(() => !email);
  const [invite, setInvite] = useState('');
  const [inviteErr, setInviteErr] = useState(false);
  const formAt = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<'in' | 'forgot' | 'code'>('in');
  const welcome = product && firstTime && mode === 'in';
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [code, setCode] = useState('');
  // a return from Google or Apple that didn't finish says so here, once
  const [err, setErr] = useState(() => oauthFailure() ?? '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const login = email.trim().toLowerCase();
  const go = (m: typeof mode) => { setMode(m); setErr(''); setNote(''); setPw(''); setPw2(''); setCode(''); };

  const keepEmail = () => { try { if (remember) localStorage.setItem('sak-last-email', login); else localStorage.removeItem('sak-last-email'); } catch { /* nothing to remember with */ } };

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    setRemember(remember);
    const { error } = await supabase.auth.signInWithPassword({ email: login, password: pw });
    setBusy(false);
    if (error) setErr(error.message === 'Invalid login credentials' ? (product ? 'That email and password don’t match. New here? Accounts are made when you start a pool or open an invite link. Forgot it? Reset it below.' : 'That email and password don’t match. Forgot it? Reset it below.') : error.message);
    else keepEmail();
  };

  // the league emails a one-time code; nothing says whether the address has an account
  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    const { error } = await supabase.auth.resetPasswordForEmail(login);
    setBusy(false);
    if (error) { setErr(/rate limit/i.test(error.message) ? 'Too many codes asked for. Wait a few minutes and try again.' : error.message); return; }
    go('code');
    setNote(`If ${login} has an account, a code is on its way. Check your inbox (and junk).`);
  };

  // the code signs you in for the reset; the new password goes on straight after
  const reset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) { setErr('The two passwords don’t match.'); return; }
    setBusy(true); setErr('');
    setRemember(remember);
    const { error } = await supabase.auth.verifyOtp({ email: login, token: code.trim(), type: 'recovery' });
    if (error) { setBusy(false); setErr(/expired|invalid/i.test(error.message) ? 'That code didn’t work. Check it, or ask for a new one.' : error.message); return; }
    const up = await supabase.auth.updateUser({ password: pw });
    // a new password ends every other session on the account: whoever had it before is signed out everywhere else
    if (!up.error) await supabase.auth.signOut({ scope: 'others' }).catch(() => {});
    setBusy(false);
    if (up.error) setErr(`You're signed in, but the new password didn't save: ${up.error.message}. Set it on your Profile page.`);
    else keepEmail();
  };

  const rememberBox = (
    <label className="relative mt-3 flex cursor-pointer items-center gap-2 text-sm text-white/80">
      <input type="checkbox" className="h-4 w-4 accent-gold" checked={remember} onChange={(e) => setRem(e.target.checked)} />
      Remember me on this device
    </label>
  );
  const emailField = (
    <>
      <label className="label relative text-white/70" htmlFor="email">Email</label>
      <input id="email" className="input relative mt-1" type="email" inputMode="email" autoComplete="username" autoFocus={!email && !welcome}
        value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
    </>
  );
  const okEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(login);
  const openInvite = (e: React.FormEvent) => {
    e.preventDefault();
    const code = inviteCode(invite);
    if (!code) { setInviteErr(true); return; }
    location.hash = `#/join/${code}`;
  };
  const toForm = () => { formAt.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); setTimeout(() => document.getElementById('email')?.focus({ preventScroll: true }), 350); };

  return (
    // the top padding is the notch plus the page's own: `pt-safe` alone replaced it, and on a phone browser (no notch
    // to clear) the mark sat cut off against the top edge whenever the page was taller than the screen
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-4 pb-10" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 2.5rem)' }}>
      {/* arena lights */}
      <div className="pointer-events-none absolute inset-0">
        <div className="animate-glow absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full" style={{ background: 'radial-gradient(closest-side, rgb(var(--gold-rgb)/.22), transparent)' }} />
        <div className="absolute -left-32 top-10 h-[640px] w-40 rotate-[24deg] bg-gradient-to-b from-white/[.10] to-transparent blur-2xl" />
        <div className="absolute -right-32 top-10 h-[640px] w-40 -rotate-[24deg] bg-gradient-to-b from-white/[.10] to-transparent blur-2xl" />
        <div className="absolute bottom-0 left-1/2 h-64 w-[900px] -translate-x-1/2 rounded-[100%] border-t-[6px] border-goal/20" />
      </div>
      {/* a member on a new phone shouldn't have to scroll past the welcome to find the form */}
      {welcome && <button type="button" onClick={toForm} className="absolute right-4 z-10 rounded-full border border-white/15 bg-white/[.06] px-3.5 py-1.5 text-xs font-bold text-white backdrop-blur" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}>Sign in</button>}
      <div className="relative w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="relative mx-auto mb-4 h-24 w-24">
            <div className="absolute inset-0 animate-glow rounded-[28px] bg-gold/40 blur-2xl" />
            {other ? <span className="relative"><LeagueCrest short={host.short_name} /></span>
              : product ? <span className="relative grid h-24 w-24 place-items-center"><ProductMark size={96} /></span>
              : <img src="./icon.svg" alt="" className="relative h-24 w-24 drop-shadow-2xl" />}
          </div>
          <h1><Wordmark size="lg" mark={product ? PRODUCT.wordmark : undefined} /></h1>
          <p className="mt-2 text-xs font-bold uppercase tracking-[.3em] text-mute">{product ? PRODUCT.tagline
            : other ? (brand.tagline && brand.tagline !== 'She’s A Keeper' ? brand.tagline : `A ${PRODUCT.name} league`)
            : 'She’s A Keeper · est. 2013 · 2026-27'}</p>
        </div>

        {/* a pool's link opened by someone not in it: say what this is and how people get in, before the form */}
        {other && mode === 'in' && (
          <div className="card mb-4 p-4 text-sm text-slate-200">
            <b className="text-white">{host.name}</b> is a {pool ? 'pool' : 'league'} on {PRODUCT.name}. Already in it? Sign in below. Not yet? Ask {pool ? 'the host' : 'the commissioner'} for their invite link: it starts with app.superpoolsai.com/j/.
          </div>
        )}
        {product && mode === 'in' && !welcome && (
          <div className="card mb-4 p-4 text-sm text-slate-200">
            New to {PRODUCT.name}? Accounts are made when you <a href="#/new" className="font-semibold text-white underline">start a pool</a> or open the invite link a friend sent you. Already in one? Sign in below.
          </div>
        )}
        {welcome && (
          <>
            <div className="card-hero animate-pop p-5" style={{ ['--tc' as string]: 'rgb(var(--gold-rgb))' }}>
              <h2 className="h-display relative text-2xl leading-tight text-white">Run a pool for your group</h2>
              <p className="relative mt-2 text-sm leading-relaxed text-white/80">Pick the winners, fill a bracket, deal the squares, or ask your own questions about anything you all watch. Free, and it takes about a minute.</p>
              <div className="relative mt-3 flex flex-wrap gap-1.5 text-[11px] font-semibold text-white/85">
                {['🏈 Pick’em', '🏆 Brackets', '🔲 Squares', '❓ Your own questions', '🏒 Fantasy hockey'].map((k) => <span key={k} className="rounded-full border border-white/10 bg-white/[.07] px-2.5 py-1">{k}</span>)}
              </div>
              <a href="#/new" className="btn-gold relative mt-4 w-full py-3 text-base">Start a pool, free</a>
              <p className="relative mt-2 text-center text-xs text-white/65">Just your name to begin. Add an email later if you want to keep it.</p>
            </div>
            <form onSubmit={openInvite} className="card mt-3 p-4">
              <label htmlFor="invite" className="text-sm font-bold text-white">Got an invite?</label>
              <p className="mt-0.5 text-xs text-white/60">Paste the link or the code a friend sent you.</p>
              <div className="mt-2 flex gap-2">
                <input id="invite" className="input min-w-0 flex-1" value={invite} onChange={(e) => { setInvite(e.target.value); setInviteErr(false); }}
                  placeholder="app.superpoolsai.com/j/…" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-invalid={inviteErr} />
                <button className="btn-blue shrink-0 px-4" disabled={!invite.trim()}>Join</button>
              </div>
              {inviteErr && <p role="alert" className="mt-2 text-xs text-amber-200">That doesn’t look like an invite. The link starts with app.superpoolsai.com/j/ and the code is the part after it.</p>}
            </form>
            <OpenNow />
            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm">
              <a href="#/fans" className="font-semibold text-white underline decoration-white/30 underline-offset-2">Just looking? Open the fan zones</a>
            </div>
            <div ref={formAt} className="mb-3 mt-7 flex scroll-mt-6 items-center gap-3">
              <span className="h-px flex-1 bg-white/10" />
              <button type="button" onClick={toForm} className="text-[11px] font-black uppercase tracking-[.2em] text-white/60">Already playing? Sign in</button>
              <span className="h-px flex-1 bg-white/10" />
            </div>
          </>
        )}
        {mode === 'in' ? (
          <form onSubmit={signIn} className="card-hero animate-pop p-5">
            <PasskeyButton onError={setErr} className="mb-2" />
            <OAuthButtons verb="Sign in" onError={setErr} />
            {emailField}
            <label className="label relative mt-3 block text-white/70" htmlFor="pw">Password</label>
            <input id="pw" className="input relative mt-1" type="password" autoComplete="current-password" autoFocus={!!email} value={pw}
              onChange={(e) => setPw(e.target.value)} placeholder={sak ? 'Your Superleague password' : 'Your password'} />
            {rememberBox}
            <button className="btn-primary relative mt-4 w-full py-3 text-base" disabled={busy || !pw || !okEmail}>{busy ? <Spinner /> : pool || product ? 'Sign in' : '🏒 Drop the puck'}</button>
            <button type="button" className="relative mt-3 w-full text-center text-sm text-white/60 underline" onClick={() => go('forgot')}>Forgot your password?</button>
          </form>
        ) : mode === 'forgot' ? (
          <form onSubmit={sendCode} className="card-hero animate-pop p-5">
            <div className="relative mb-3 text-sm text-white/80">Type your email and we&apos;ll send you a code to set a new password.</div>
            {emailField}
            <button className="btn-primary relative mt-4 w-full py-3 text-base" disabled={busy || !okEmail}>{busy ? <Spinner /> : 'Email me a code'}</button>
            <button type="button" className="relative mt-3 w-full text-center text-sm text-white/60 underline" onClick={() => go('in')}>Back to sign in</button>
          </form>
        ) : (
          <form onSubmit={reset} className="card-hero animate-pop p-5">
            {note && <div className="relative mb-3 rounded-xl border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-100">{note}</div>}
            <label className="label relative text-white/70" htmlFor="code">Code from the email</label>
            <input id="code" className="input relative mt-1 tracking-[.3em]" inputMode="numeric" autoComplete="one-time-code" autoFocus value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="123456" />
            <label className="label relative mt-3 block text-white/70" htmlFor="npw">New password</label>
            <input id="npw" className="input relative mt-1" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="8+ characters" />
            <input className="input relative mt-2" type="password" autoComplete="new-password" aria-label="The new password again" value={pw2} onChange={(e) => setPw2(e.target.value)} placeholder="Same again" />
            {rememberBox}
            <button className="btn-primary relative mt-4 w-full py-3 text-base" disabled={busy || code.length < 6 || pw.length < 8 || !pw2}>{busy ? <Spinner /> : 'Set password and sign in'}</button>
            <div className="relative mt-3 flex justify-between text-sm text-white/60">
              <button type="button" className="underline" onClick={() => go('forgot')}>Send a new code</button>
              <button type="button" className="underline" onClick={() => go('in')}>Back to sign in</button>
            </div>
          </form>
        )}
        {err && <div className="mt-4 rounded-xl border border-red-400/30 bg-red-900/50 px-4 py-3 text-center text-sm text-red-200">{err}</div>}
        {/* the consent line, under the form: floating, it sat over Set password and sign in */}
        <ConsentSlot className="mt-4" />
        {product && mode === 'in' && !welcome && <OpenNow />}
        {/* a prediction pool starts right away (#/new); a fantasy league is asked for (#/start) */}
        {!welcome && <a href="#/new" className="btn-ghost mt-6 block w-full text-center">Start a pool of your own, free</a>}
        <a href="#/start" className={`${welcome ? 'mt-6' : 'mt-2'} block text-center text-[11px] text-white/60 underline decoration-white/20 underline-offset-2`}>Or ask us to set up a fantasy league</a>
        <p className="mt-3 text-center text-xs italic text-mute">{product || pool ? `Pools for everything you watch, on ${PRODUCT.name}` : other ? `Fantasy hockey on ${PRODUCT.name}` : 'Play fair, play hard and play to win.'}</p>
        <p className="mt-2 text-center text-[11px] text-white/60"><a href="#/privacy" className="underline decoration-white/20 underline-offset-2">What we keep about you</a> · <a href="#/terms" className="underline decoration-white/20 underline-offset-2">Terms of use</a></p>
      </div>
    </div>
  );
}
