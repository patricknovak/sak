import { OAuthButtons } from '../components/OAuthButtons';
import { oauthFailure, providerName } from '../lib/oauth';
import { useEffect, useRef, useState } from 'react';
import { refusal, rpc, setLeagueHeader, setRemember, supabase } from '../lib/supabase';
import { busy as serverBusy } from '../lib/line';
import { useWhenBack } from '../lib/back';
import { signOut } from '../lib/guest';
import { useLeague } from '../lib/store';
import { Spinner } from '../components/ui';
import { LeagueCrest, ProductMark } from '../components/Brand';
import { SEEDED_TAGLINE } from '../lib/brand';
import { themed } from '../components/LeagueIdentity';
import { attributionFields, readSrcParam, trackFirstCall, trackJoinGroup, trackSignUp } from '../lib/analytics';
import { PRODUCT } from '../lib/brand';
import { markFreshArrival, setTabLeague } from '../lib/host';
import { keepWayBack } from '../lib/wayBack';
import { humanField } from '../lib/turnstile';
import { EmailCode } from '../components/EmailCode';
import { ConsentSlot } from '../components/ConsentBanner';
import { useSearchParams } from 'react-router-dom';
import { comingOnLink } from '../lib/comingEvents';
import { inAppName, ownBrowser, properBrowser } from '../lib/inApp';
import { isNativeApp, thisDevice } from '../lib/platform';
import { isStandalone } from '../lib/push';
import { Ico } from '../components/Ico';
import { mayPost, POST_REFUSED } from '../lib/postGuard';

// The page an invite link opens (#/join/<code>), signed in or not. It shows what the invite is for, then:
// someone new makes their account right here (the `join` edge function makes it and seats them in one go);
// someone with an account signs in, or is already signed in, and takes the seat with accept_invite.
// Either way they land in the league they just joined.
interface Preview { ok: boolean; reason?: string | null; league_id?: number; league?: string; short?: string; brand?: { colors?: { gold?: string }; tagline?: string; coin?: { name?: string; emoji?: string } } | null; role?: 'gm' | 'spectator'; team?: string | null; expires_at?: string; kind?: 'fantasy' | 'predict'; host?: string | null; members?: number; open_questions?: number; next_market?: number | null; next_question?: string | null; next_closes?: string | null; next_outcomes?: { key: string; label: string; pct: number }[] | null;
  // a sports pool's next game (migration 293)
  next_game?: string | null; next_game_line?: string | null; next_game_at?: string | null }

// what went wrong with a link, in words that fit a pool or a league: whoever sent it can send another
const WHY: Record<string, string> = {
  unknown: 'That invite link isn’t right. Ask whoever sent it for a new one.',
  revoked: 'That invite was cancelled. Ask whoever sent it for a new one.',
  expired: 'That invite has expired. Ask whoever sent it for a new one.',
  used: 'That invite has already been used. Ask whoever sent it for a new one.',
  // a pool's open link lets in fifty: "already used" reads as if somebody else had taken their place
  full: 'This link has let in as many people as it can. Ask anyone in the pool to share it again, then open what they send.',
  // a pool's open link that ran out: any member's share sets it going again (pool_share_link, migration 409)
  ended: 'This link has run out. Ask anyone in the pool to share it again, then open it once more.',
  taken: 'Someone has already taken that seat.',
  offline: 'Couldn’t reach Super Pools to read this invite. Check your connection and try again.',
  // the server's own trouble, with a way through to it (§9.179): nothing of theirs to check, and the page asks again
  busy: 'Super Pools is busy just now, so this invite couldn’t be read. This page tries again by itself in a moment.',
};
// the two that are no word on the link itself: it wasn't read
const UNREAD = ['offline', 'busy'];

// when a question closes, in the reader's own clock: "tomorrow at 3:00 a.m.", "Wednesday at 8:00 p.m.", "in 40 minutes"
function closesWords(iso: string) {
  const d = new Date(iso), ms = d.getTime() - Date.now();
  if (ms < 3600000) { const m = Math.max(1, Math.round(ms / 60000)); return `in ${m} ${m === 1 ? 'minute' : 'minutes'}`; }
  const day = new Date(), tomorrow = new Date(Date.now() + 86400000);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const when = same(d, day) ? 'today' : same(d, tomorrow) ? 'tomorrow' : ms < 6 * 86400000 ? d.toLocaleDateString(undefined, { weekday: 'long' }) : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${when} at ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}

// into the league just joined: pin this tab to it so the reload reads its coins and table, not a stale one
const goHome = (code: string, leagueId?: number | null, back = false) => {
  if (leagueId) { keepWayBack(leagueId, code); setTabLeague(leagueId); setLeagueHeader(leagueId); }
  // someone coming back isn't a newcomer, and the invite leaves no page behind it for Back to bounce off
  if (back) window.location.replace('#/');
  else { markFreshArrival(); window.location.hash = '#/'; }
  window.location.reload();
};

// this page's own mark on the join, so a tap repeated after the answer was lost finds the seat the first one made rather
// than its own name taken. Kept for the tab, through a reload, until they're in.
const KEY = (code: string) => `sp-join-key:${code}`;
const joinKey = (code: string) => {
  try { const k = sessionStorage.getItem(KEY(code)) ?? crypto.randomUUID(); sessionStorage.setItem(KEY(code), k); return k; } catch { return undefined; }
};

// Auth takes thirty sign-ins at once from one connection, then one every two seconds. The seat is made by
// then, so a whole party joining at once waits its turn here rather than being told it failed (§9.133).
const TURNS = 40;
async function signInWaiting(email: string, password: string, onWait: () => void) {
  for (let i = 1; ; i++) {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (!error || error.status !== 429 || i >= TURNS) return error;
    onWait();
    await new Promise((r) => setTimeout(r, 2500 + Math.random() * 4000));
  }
}

export default function Join({ code }: { code: string }) {
  const { session, me, league } = useLeague();
  const [read, setPv] = useState<Preview | null>(null);
  const [mode, setMode] = useState<'new' | 'have'>('new');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  // a pool asks for a name only; the email and password are there for whoever wants them now (migration 332)
  const [withEmail, setWithEmail] = useState(false);
  // the server asked for the email (a busy day for name-only seats): no skipping it again
  const [forced, setForced] = useState(false);
  // the seat is made and the sign-in is waiting its turn behind the rest of the room
  const [waiting, setWaiting] = useState(false);
  const [err, setErr] = useState(() => oauthFailure() ?? '');
  const [busy, setBusy] = useState(false);
  // the event the pool is waiting on, when the link names one
  const coming = comingOnLink(useSearchParams()[0].get('next'));
  // the link in a calendar reminder is only ever made by someone already in. Signed out here, they are in another browser
  // than the one they joined in (Instagram's own, a mail app's), and a second seat is not what they came for (§9.142)
  const fromReminder = !session && readSrcParam() === 'calendar';
  // and where a seat is about to be made in an app's own browser, it says so while changing browser still costs nothing
  const app = isNativeApp() ? null : inAppName(navigator.userAgent, isStandalone());
  // the join function wants the email confirmed first: the code step, with the body to send again once it's in
  const [codeFor, setCodeFor] = useState<{ email: string; body: Record<string, unknown> } | null>(null);
  // the first call, picked before the account exists and placed the moment they're in (migration 255)
  const [call, setCall] = useState<string | null>(null);
  const FIRST_STAKE = 100;
  const placeFirstCall = async (leagueId?: number | null) => {
    if (!call || !pv?.next_market) return;
    // the call goes to the pool just joined, not to whichever pool this tab was in before
    if (leagueId) setLeagueHeader(leagueId);
    try { await rpc('pool_buy', { p_market: pv.next_market, p_outcome: call, p_coins: FIRST_STAKE }); trackFirstCall('join'); }
    catch { /* the question closed or the pool changed while they typed: they're in, and the board is a tap away */ }
  };

  // signed in with no seat anywhere, on an address of their own: the join function seats them under the name they give
  const fresh = !!session && !me && !!session.user.email && !/@guest\.superpoolsai\.com$/i.test(session.user.email);
  // a request that didn't get through isn't a bad link: it says so, offers another try, and asks again by itself once
  // there is a way through (someone who tapped a link in the group chat on a crowded night has nothing else to go on)
  const [tries, setTries] = useState(0);
  const asked = useRef('');
  useEffect(() => {
    // a new link starts clean; asked again by itself, what the page says stands until there is an answer
    if (asked.current !== code) { asked.current = code; setPv(null); }
    let on = true;
    rpc<Preview>('invite_preview', { p_code: code }).then((v) => { if (on) setPv(v); }, (e) => { if (on) setPv({ ok: false, reason: serverBusy(e) ? 'busy' : 'offline' }); });
    return () => { on = false; };
  }, [code, tries]);
  const unread = !!read && !read.ok && UNREAD.includes(read.reason ?? '');
  useWhenBack(unread, () => setTries((n) => n + 1));

  // the link in the group chat is also the way back: someone already in goes straight to the pool, even when the link
  // has expired or let in all it can (invite_seat, migration 408). Until the database answers it, the page is as it was.
  const who = session?.user.id;
  const [seated, setSeated] = useState(!!who);
  const door = useRef(false);
  useEffect(() => {
    if (!who || door.current) { setSeated(false); return; }
    setSeated(true);
    let on = true;
    rpc<number | null>('invite_seat', { p_code: code }).then((id) => { if (!on) return; if (typeof id === 'number' && !door.current) goHome(code, id, true); else setSeated(false); }, () => { if (on) setSeated(false); });
    return () => { on = false; };
  }, [who, code]);
  // the door this page opened itself (busy) sends them home on its own, after the first call is placed
  door.current = busy || !!codeFor;

  // nothing is said about the invite until it's known whether they are in already
  const pv = seated ? null : read;

  // a signed-in person's seat in one more pool: under a name they see and can change, through the same door. accept_invite
  // has no name to give, so the pool showed the front of their address, "guest-" and a string of letters for a name-only seat
  const named = fresh || (!!session?.user.email && pv?.kind === 'predict' && pv.role === 'gm' && !pv.team);
  useEffect(() => { if (named && !name) setName(me?.gm_name || providerName(session?.user.user_metadata)); }, [named]); // eslint-disable-line react-hooks/exhaustive-deps

  const accept = async () => {
    try {
      const leagueId = await rpc<number>('accept_invite', { p_code: code });
      trackJoinGroup({ id: leagueId ?? pv?.league_id, src: readSrcParam() });
      await placeFirstCall(leagueId ?? pv?.league_id);
      goHome(code, leagueId ?? pv?.league_id);
    } catch (e) {
      // the link tapped a second time by someone already in: that's the way back in, not an error
      // (the preview doesn't say which pool it is, so ask, or they land in whichever pool they had open last)
      if (/already in/i.test((e as Error).message)) { goHome(code, pv?.league_id ?? await rpc<number | null>('invite_seat', { p_code: code }).catch(() => null)); return; }
      setBusy(false); setErr((e as Error).message);
    }
  };

  // someone new to a pool with just a name (migration 332): a seat kept on this phone, an email added later from the pool's
  // home keeps it everywhere; a busy day or a fantasy league asks for the email after all
  const joinAsGuest = async () => {
    const { data, error } = await supabase.functions.invoke('join', { body: { code, name: name.trim(), guest: true, key: joinKey(code), ...(await humanField()) } });
    const made = data as { league?: number; email?: string; password?: string } | null;
    if (error || !made?.email || !made.password) {
      const body = await refusal(error);
      setBusy(false);
      setErr(body?.error ?? 'Couldn’t join right now. Try again in a minute.');
      if (body?.needEmail) { setWithEmail(true); setForced(true); }
      return;
    }
    setRemember(true);
    const se = await signInWaiting(made.email, made.password, () => setWaiting(true));
    setWaiting(false);
    if (se) { setBusy(false); setErr(`Couldn’t open your seat on this ${thisDevice()}. Try again in a minute.`); return; }
    try { sessionStorage.removeItem(KEY(code)); } catch { /* nothing kept */ }
    await trackSignUp('guest');
    const leagueId = typeof made.league === 'number' ? made.league : pv?.league_id;
    trackJoinGroup({ id: leagueId, src: readSrcParam() });
    await placeFirstCall(leagueId);
    goHome(code, leagueId);
  };

  // someone new: make the account and take the seat, then sign in
  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mayPost(name)) { setErr(POST_REFUSED); return; }
    setBusy(true); setErr('');
    if (pool && !withEmail) return joinAsGuest();
    const login = email.trim().toLowerCase();
    // attribution is first-touch UTM/referrer; the join function ignores unknown fields if the SQL is not live yet
    await openDoor({ code, email: login, password: pw, name: name.trim(), ...attributionFields(), ...(await humanField()) });
  };
  // the door itself: once, or twice when the join function wants the email confirmed first (a code step in between,
  // after which the same body goes again with the phone signed in as that address)
  const openDoor = async (body: Record<string, unknown>, isNew = !session || fresh) => {
    const login = String(body.email);
    const { data, error } = await supabase.functions.invoke('join', { body });
    if (error) {
      const b = await refusal(error);
      if (/already in this league/i.test(b?.error ?? '')) { goHome(code, await rpc<number | null>('invite_seat', { p_code: code }).catch(() => null)); return; }
      setBusy(false);
      setErr(b?.error ?? 'Couldn’t join right now. Try again in a minute.');
      if (b?.signIn) { setCodeFor(null); setMode('have'); }
      return;
    }
    if ((data as { verify?: boolean } | null)?.verify) { setCodeFor({ email: login, body }); setBusy(false); return; }
    setRemember(true);
    if (!(await supabase.auth.getSession()).data.session) {
      const se = await signInWaiting(login, String(body.password), () => setWaiting(true));
      setWaiting(false);
      if (se) { setBusy(false); setErr(`You're in, but signing in failed: ${se.message}. Sign in from the main page.`); return; }
    }
    // someone who was signed in and had a seat already isn't a new sign-up, and a name-only seat has no address to remember
    if (isNew) {
      try { localStorage.setItem('sak-last-email', login); } catch { /* nothing to remember with */ }
      await trackSignUp('email', login);
    }
    const leagueId = typeof (data as { league?: number } | null)?.league === 'number' ? (data as { league: number }).league : pv?.league_id;
    trackJoinGroup({ id: leagueId, src: readSrcParam() });
    await placeFirstCall(leagueId);
    goHome(code, leagueId);
  };

  // someone with an account: sign in, then take the seat
  const signInAndAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    setRemember(true);
    const error = await signInWaiting(email.trim().toLowerCase(), pw, () => setWaiting(true));
    setWaiting(false);
    if (error) { setBusy(false); setErr(error.message === 'Invalid login credentials' ? 'That email and password don’t match.' : error.message); return; }
    if (pv?.kind !== 'predict' || pv.role !== 'gm' || pv.team) return accept();
    // a pool: straight in if they have a seat there, else one under the name on their account, or the one the page now asks for
    const id = await rpc<number | null>('invite_seat', { p_code: code }).catch(() => null);
    if (typeof id === 'number') { goHome(code, id, true); return; }
    const user = (await supabase.auth.getSession()).data.session?.user, called = providerName(user?.user_metadata);
    if (called.length < 2 || !user?.email) { setBusy(false); return; }
    setName(called);
    await openDoor({ code, email: user.email.toLowerCase(), password: `${crypto.randomUUID()}Aa1`, name: called, ...attributionFields() }, false);
  };

  // the invite wears the inviting league's colour and crest (SaK keeps its own badge)
  // only once the preview says so: while it loads, the product's mark (a friend of a show pool never sees a hockey badge)
  const sak = !!pv?.ok && (pv.league_id === 1 || (pv.league_id == null && pv.short === 'SaK'));
  const gold = !sak && /^#[0-9a-f]{6}$/i.test(pv?.brand?.colors?.gold ?? '') ? pv!.brand!.colors!.gold! : null;
  // an open link into a prediction pool (migration 145) has no seat named: the newcomer gets one of their own
  const what = pv?.role === 'spectator' ? 'a spectator place' : pv?.team ? `the ${pv.team} seat` : 'a place of your own';
  const okEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  // a prediction pool's invite speaks the pool's words (docs/BRAND.md: no sports words in a pool that is not about sport)
  // a pool's buttons carry no glyph (docs/BRAND.md); the hockey league keeps its stick
  const pool = pv?.kind === 'predict', mark = pool ? '' : '🏒 ', noun = pool ? 'pool' : 'league';
  const needsEmail = !pool || withEmail;

  return (
    <div className="pt-safe bleed-x-4 flex min-h-dvh flex-col items-center justify-center py-6" style={gold ? themed(gold) : undefined}>
      <div className="w-full max-w-md">
        {/* kept tight: on a small phone the Join button has to be on the first screen, under the pitch */}
        <div className="mb-5 text-center">
          {!pv || !pv.ok ? <span className="mb-3 inline-grid place-items-center"><ProductMark size={64} /></span>
            : sak ? <img src="./icon.svg" alt="" className="mx-auto mb-3 h-16 w-16" /> : <span className="mb-3 inline-block"><LeagueCrest short={pv?.short ?? '…'} name={pv?.league} size={64} /></span>}
          <div className="label text-mute">{!pv ? 'Opening your invite' : !pv.ok ? PRODUCT.name : <>You&apos;re invited to</>}</div>
          {!pv
            ? <div className="mx-auto mt-3 h-8 w-48 animate-pulse rounded-lg bg-white/10" aria-hidden="true" />
            : <h1 className="h-display text-shine mt-1 text-3xl leading-tight">{!pv.ok ? 'This invite didn’t open' : pv.league}</h1>}
          {pv?.ok && (pool
            ? <>
                <p className="mt-2 text-sm text-slate-300">{pv.brand?.tagline?.trim() && pv.brand.tagline.trim() !== SEEDED_TAGLINE ? `${pv.brand.tagline.trim()}. ` : ''}Your place is ready.</p>
                {pv.host && <p className="mt-1 text-sm font-semibold text-white">{pv.host} invited you{pv.members && pv.members > 1 ? ` · ${pv.members} are in` : ''}</p>}
              </>
            : <p className="mt-2 text-sm text-slate-300">Taking {what}{pv.role === 'gm' && pv.team ? ' as its GM' : ''}.</p>)}
        </div>

        {/* what a pool is, for someone who tapped a link in the group chat */}
        {pv?.ok && pool && (
          <div className="mb-4 grid grid-cols-3 gap-2 text-center">
            {/* a sports pool with no questions is about the games: picks, not coins (migration 293) */}
            {(pv.next_game && !pv.next_question
              ? [['🏆', 'A table and a crown'], ['🎯', 'Make your calls'], ['🆓', 'Free, never money']]
              : [[pv.brand?.coin?.emoji || PRODUCT.coin.emoji, `1,000 ${(pv.brand?.coin?.name || PRODUCT.coin.name).toLowerCase()} to start`], ['🔮', 'Call what happens next'], ['🆓', 'Free, never money']]).map(([e, t]) => (
              <div key={t} className="rounded-2xl border border-white/10 bg-white/[.04] px-2 py-2.5">
                <div className="grid justify-items-center text-xl leading-none"><Ico e={e} size={24} /></div>
                <div className="mt-1.5 text-balance text-[12px] font-semibold leading-tight text-slate-200">{t}</div>
              </div>
            ))}
          </div>
        )}

        {/* the event this pool is waiting on (?next= on the link): what a friend was told about in the group chat */}
        {pv?.ok && pool && coming && (
          <p className="mb-4 flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[.04] px-3.5 py-2.5 text-sm font-semibold leading-snug text-white"><span aria-hidden className="text-xl leading-none"><Ico e="🏆" /></span>{coming}</p>
        )}

        {pv?.ok && pool && fromReminder && mode === 'new' && !codeFor && (
          <div className="mb-4 rounded-2xl border border-gold/40 bg-gold/10 px-3.5 py-3 text-sm leading-snug text-slate-200">
            <b className="text-white">Back for your picks? Your place isn’t in this browser.</b> It’s in the one you joined with. If you tapped the invite inside another app, like Instagram, Facebook or Gmail, open it there again. If you added an email, <button type="button" className="font-semibold text-white underline underline-offset-2" onClick={() => { setMode('have'); setErr(''); }}>sign in</button>.
          </div>
        )}

        {/* the first call, before the form: what the pool is asking right now and when it closes (migration 252) */}
        {pv?.ok && pool && pv.next_question && (
          <div className="card-hero mb-4 p-4">
            <div className="label relative text-white/70">First up{pv.open_questions && pv.open_questions > 1 ? ` · ${pv.open_questions} open to call` : ''}</div>
            <div className="relative mt-1 text-balance text-lg font-bold leading-snug text-white">{pv.next_question}</div>
            {pv.next_closes && <div className="relative mt-1.5 text-xs text-white/70">Closes {closesWords(pv.next_closes)}</div>}
            {pv.next_outcomes && pv.next_outcomes.length > 0 && (
              <div className="relative mt-3">
                <div className="flex flex-wrap gap-2">
                  {pv.next_outcomes.map((o) => (
                    <button aria-pressed={call === o.key} key={o.key} type="button" onClick={() => setCall(call === o.key ? null : o.key)}
                      className={`rounded-full border px-3 py-1.5 text-sm font-semibold transition ${call === o.key ? 'border-white bg-white text-[#1a0a10]' : 'border-white/25 bg-white/[.08] text-white hover:bg-white/[.14]'}`}>
                      {o.label} <span className={`num ${call === o.key ? 'text-[#1a0a10]/70' : 'text-white/60'}`}>{o.pct}%</span>
                    </button>
                  ))}
                </div>
                <div className="mt-2 text-xs text-white/70">
                  {call ? <>Your first call: <b className="text-white">{pv.next_outcomes.find((o) => o.key === call)?.label}</b> for {FIRST_STAKE} {(pv.brand?.coin?.name || PRODUCT.coin.name).toLowerCase()}, placed the moment you&apos;re in.</>
                    : 'Tap an answer to make it your first call. The numbers are the pool’s chances.'}
                </div>
              </div>
            )}
          </div>
        )}

        {/* a sports pool asks no question: its next game is the pitch instead (migration 293) */}
        {pv?.ok && pool && !pv.next_question && pv.next_game && (
          <div className="card-hero mb-4 p-4">
            <div className="label relative text-white/70">First up</div>
            <div className="relative mt-1 text-balance text-lg font-bold leading-snug text-white">{pv.next_game}</div>
            <div className="relative mt-1 text-sm text-white/80">{pv.next_game_line}</div>
            {pv.next_game_at && <div className="relative mt-1.5 text-xs text-white/70">The first pick locks {closesWords(pv.next_game_at)}</div>}
          </div>
        )}

        {!pv ? <div className="flex justify-center py-8"><Spinner /></div>
          : !pv.ok ? (
            <div className="card p-5 text-center text-sm text-slate-200">
              {WHY[pv.kind === 'predict' && pv.reason === 'used' ? 'full' : pv.kind === 'predict' && pv.reason === 'expired' ? 'ended' : pv.reason ?? 'unknown'] ?? WHY.unknown}
              {/* never a dead end: try again when it was the connection, or start a pool of your own */}
              <div className="mt-4 flex flex-col gap-2">
                {unread && <button type="button" className="btn-primary w-full" onClick={() => { setPv(null); setTries((n) => n + 1); }}>Try again</button>}
                <a href="#/new" className={`${unread ? 'btn-ghost' : 'btn-primary'} w-full`}>Start a pool of your own</a>
                {/* a code pasted wrong on the welcome (§9.116), or a link opened inside the app, where there is no Back */}
                <a href="#/" className="reach mt-1 text-center text-xs font-semibold text-white/70 underline decoration-white/20 underline-offset-2">{session ? 'Back to your pools' : 'Back to the start'}</a>
              </div>
            </div>
          )
          : codeFor ? (
            // the code step comes before the signed-in branches: verifying the code signs this phone in, and the seat is
            // taken by the same door called again, not by accept_invite
            <div className="card-hero p-5">
              <EmailCode email={codeFor.email} noun={noun} busy={busy} onBack={() => { setCodeFor(null); setErr(''); void signOut(); }}
                onDone={async () => { setBusy(true); setErr(''); try { await openDoor(codeFor.body); } catch (x) { setErr((x as Error).message); setBusy(false); } }} />
            </div>
          )
          : session && me && pv.league_id != null && league?.league_id === pv.league_id ? (
            <div className="card-hero p-5">
              <p className="relative text-sm text-white/80">You&apos;re in {pv.league}{me.gm_name ? ` as ${me.gm_name}` : ''}.</p>
              <button className="btn-primary relative mt-4 w-full py-3 text-base" onClick={() => goHome(code, pv.league_id)}>{mark}Open the {noun}</button>
            </div>
          ) : session ? (
            <div className="card-hero p-5">
              <p className="relative text-sm text-white/80">You&apos;re signed in{me ? ` as ${me.gm_name}` : ''}. Joining adds this {noun} to your account, beside the others on My pools.</p>
              {/* the name friends will see, then the same door */}
              {named && (
                <>
                  <label className="label relative mt-3 block text-white/70" htmlFor="jname3">Your name</label>
                  <input id="jname3" className="input relative mt-1" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name, as friends know you" />
                </>
              )}
              <button className="btn-primary relative mt-4 w-full py-3 text-base" disabled={busy || (named && name.trim().length < 2)} onClick={() => {
                if (named && !mayPost(name)) { setErr(POST_REFUSED); return; }
                setBusy(true); setErr('');
                if (named) void openDoor({ code, email: session.user.email!.toLowerCase(), password: `${crypto.randomUUID()}Aa1`, name: name.trim(), ...attributionFields() });
                else accept();
              }}>
                {busy ? <Spinner /> : `${mark}Join ${pv.short ?? pv.league}`}
              </button>
              <button type="button" className="relative mt-3 w-full text-center text-sm text-white/60 underline" onClick={() => signOut()}>Not you? Sign out</button>
            </div>
          ) : mode === 'new' ? (
            <form onSubmit={join} className="card-hero p-5">
              <label className="label relative text-white/70" htmlFor="jname">Your name</label>
              <input id="jname" className="input relative mt-1" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name, as friends know you" />
              {needsEmail ? (
                <>
                  <OAuthButtons className="mt-4" onError={setErr} />
                  <label className="label relative block text-white/70" htmlFor="jemail">Email</label>
                  <input id="jemail" className="input relative mt-1" type="email" inputMode="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
                  <label className="label relative mt-3 block text-white/70" htmlFor="jpw">Password</label>
                  <div className="relative mt-1">
                    <input id="jpw" className="input w-full pr-16" type={show ? 'text' : 'password'} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="8+ characters" />
                    <button type="button" className="absolute inset-y-0 right-3 text-xs font-semibold text-white/70" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide the password' : 'Show the password'}>{show ? 'Hide' : 'Show'}</button>
                  </div>
                  {pool && !forced && <button type="button" className="relative mt-2 text-xs text-white/60 underline" onClick={() => { setWithEmail(false); setErr(''); }}>Skip the email for now</button>}
                  {pool && forced && (
                    <p className="relative mt-2 text-xs leading-snug text-white/60">
                      An email also keeps your seat on any device. Off the Wi-Fi now?{' '}
                      <button type="button" className="font-semibold text-white underline" onClick={() => { setWithEmail(false); setForced(false); setErr(''); }}>Try again with just your name</button>
                    </p>
                  )}
                </>
              ) : (
                <p className="relative mt-2 text-xs leading-snug text-white/70">
                  That&apos;s all it takes. Add an email any time to play on another device.{' '}
                  <button type="button" className="font-semibold text-white underline" onClick={() => setWithEmail(true)}>Add it now</button>
                  {app && <span className="mt-1.5 block">You’re in {ownBrowser(app)}, and your place stays in it. Rather have it in {properBrowser(navigator.userAgent)}? Open this page there first, from the menu at the top or bottom of the screen.</span>}
                </p>
              )}
              <button className="btn-primary relative mt-4 w-full py-3 text-base" disabled={busy || name.trim().length < 2 || (needsEmail && (!okEmail || pw.length < 8))}>{busy ? <Spinner /> : `${mark}Join the ${noun}`}</button>
              <button type="button" className="relative mt-3 w-full text-center text-sm text-white/60 underline" onClick={() => { setMode('have'); setErr(''); }}>Already have an account? Sign in to join</button>
              <p className="relative mt-3 text-center text-[11px] leading-snug text-white/60">Joining means you agree to the <a href="#/terms" className="underline">Terms of use</a>. <a href="#/privacy" className="underline">What we keep, held in the United States</a>.</p>
            </form>
          ) : (
            <form onSubmit={signInAndAccept} className="card-hero p-5">
              <OAuthButtons verb="Sign in" onError={setErr} />
              <label className="label relative text-white/70" htmlFor="jemail2">Email</label>
              <input id="jemail2" className="input relative mt-1" type="email" inputMode="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
              <label className="label relative mt-3 block text-white/70" htmlFor="jpw2">Password</label>
              <input id="jpw2" className="input relative mt-1" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
              <button className="btn-primary relative mt-4 w-full py-3 text-base" disabled={busy || !okEmail || !pw}>{busy ? <Spinner /> : `${mark}Sign in and join`}</button>
              <button type="button" className="relative mt-3 w-full text-center text-sm text-white/60 underline" onClick={() => { setMode('new'); setErr(''); }}>New here? Make an account</button>
            </form>
          )}
        {waiting && <div role="status" className="mt-4 rounded-xl border border-white/15 bg-white/[.06] px-4 py-3 text-center text-sm text-slate-100">{mode === 'have' ? 'A lot of people are signing in on this Wi-Fi at once, so you’re next in a moment.' : 'Your place is saved. A lot of people are joining on this Wi-Fi at once, so yours opens in a moment.'} Keep this page open.</div>}
        {err && <div className="mt-4 rounded-xl border border-red-400/30 bg-red-900/50 px-4 py-3 text-center text-sm text-red-200">{err}</div>}
        {/* the consent line goes here, under the form: it used to float over Join the pool */}
        <ConsentSlot className="mt-6" />
      </div>
    </div>
  );
}
