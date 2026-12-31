import { useEffect, useState } from 'react';
import { PROVIDERS, SERVICES, playerFor } from '../lib/watch';
import { signOut } from '../lib/guest';
import { useLeague } from '../lib/store';
import { Link } from 'react-router-dom';
import { ArrowRight, Layers } from 'lucide-react';
import { got, rpc, supabase } from '../lib/supabase';
import { colorWord, fmtMoney, fmtPts, NHL_TEAMS, ordinal, seatLine } from '../lib/format';
import { useHistory } from '../lib/history';
import { Facts, Section, TeamBadge, Toggle, useAction, useToast } from '../components/ui';
import { BlockedCard } from '../components/BlockedCard';
import { LockNightRow } from '../components/LockNightRow';
import { AlertKinds } from '../components/AlertKinds';
import { PasskeyCard } from '../components/Passkeys';
import { isNativeApp } from '../lib/platform';
import { AiRow } from '../components/AiAsk';
import { AppLockRow } from '../components/AppLock';
import { CalendarAddressRow } from '../components/AddToCalendar';
import type { GarryMemory, Team } from '../lib/types';
import { PushCard } from '../components/PushCard';
import { KeepSeat } from '../components/KeepSeat';
import { InstallPrompt } from '../components/InstallPrompt';
import { ConnectYahoo, useYahooStatus } from '../components/YahooConnect';
import { useBrand } from '../lib/brand';
import { DeleteAccount } from '../components/DeleteAccount';
import { LeavePool } from '../components/LeavePool';
import { moneyShown } from '../lib/features';
import { Ico } from '../components/Ico';
import { useRinkOn } from '../lib/rink/net';
import { useRead } from '../lib/back';
import { useLast } from '../lib/keepState';
import { Held } from '../components/Held';

const EMOJIS = ['🏒', '🥅', '🇨🇿', '🐦', '🐦‍⬛', '🦅', '🧔', '👨‍👦', '🕺', '😱', '🔥', '🐺', '🦁', '🐻', '🦈', '🍺', '👑', '💀', '🤠', '🧊', '⚡', '🚨', '🐐', '🦫'];
// a prediction pool can be about anything, so its badges are too
const POOL_EMOJIS = ['✨', '🦊', '🐻', '🐼', '🦁', '🐯', '🐸', '🦉', '🦄', '🐙', '🦖', '🐝', '🐶', '🐱', '🔥', '⚡', '⭐', '🚀', '👑', '🎯', '🍿', '🎬', '🎧', '🎸', '🌮', '🍕', '☕', '😎'];
const COLORS = ['#c8102e', '#e11d48', '#ea580c', '#f59e0b', '#16a34a', '#0f766e', '#0891b2', '#1d4ed8', '#7c3aed', '#db2777', '#111827', '#64748b'];

export default function Profile() {
  const { me, kind, refresh } = useLeague();
  const pool = kind === 'predict';
  // a pool about awards night has no use for a favourite NHL club or the channels its games are on
  const hockey = useRinkOn();
  const brand = useBrand();
  const toast = useToast();
  const { busy, run } = useAction();
  const [f, setF] = useState<Partial<Team>>({});
  const [tv, setTv] = useState<{ provider?: string; services?: string[]; all?: boolean }>({});
  useEffect(() => { setTv(me?.tv ?? {}); }, [me?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [pw, setPw] = useState({ a: '', b: '' });
  const yst = useYahooStatus();
  // The page opens in one piece (docs/DEVELOPMENT.md §9.192): what it reads for itself is null or undefined until it is
  // known, and the page waits for it. Until then its cards came in one after another and pushed Password, Sign out and Delete
  // your account down the screen, by more than a screen's height once the alert switches were in.
  const [platform, setPlatform] = useLast<boolean | null>('profile.platform', null);
  const [platformLost] = useRead(() => rpc<boolean>('is_platform_admin'), (a) => setPlatform(!!a));
  const [file, setFile] = useLast<GarryMemory[] | null>('profile.file', null);
  const [mood, setMood] = useLast<string | null | undefined>('profile.mood', undefined);
  const [fileLost, loadFile] = useRead(async () => me ? got(await supabase.from('garry_memory').select('*').eq('team_id', me.id).order('created_at', { ascending: false })) as GarryMemory[] | null : null, (d) => { if (me) setFile(d ?? []); }, [me?.id]);
  const [moodLost] = useRead(async () => me ? got(await supabase.from('garry_state').select('persona').limit(1).maybeSingle()) as { persona: string | null } | null : null, (d) => { if (me) setMood(d?.persona ?? null); }, [me?.id]);
  useEffect(() => { if (me) setF(me); }, [me?.id]);
  const history = useHistory();
  if (!me) return null;

  const save = () => run(async () => {
    await rpc('update_my_team', { p_name: f.name, p_motto: f.motto || null, p_color: f.color, p_emoji: f.emoji, p_fav_nhl: f.fav_nhl || null, p_auto_lineup: f.auto_lineup });
    await refresh(['teams']);
  }, 'Profile saved');

  // the franchise's past seasons, under whichever GM ran it (a franchise that changed hands keeps its history)
  const career = history.seasons.map((s) => {
    const i = s.rows.findIndex((r) => r.teamId === me.id);
    return i < 0 ? null : { season: s.season, place: i + 1, of: s.rows.length, ...s.rows[i] };
  }).filter(Boolean) as { season: string; place: number; of: number; team: string; gm: string; points: number; prize?: number; peter?: boolean }[];

  const whole = (file !== null || fileLost) && (mood !== undefined || moodLost) && (platform !== null || platformLost) && (history.loaded || history.lost);

  return (
    <div className="space-y-5">
      <h1 className="sr-only">My profile</h1>
      <Held until={whole}>
      <KeepSeat />
      <InstallPrompt variant="card" />
      <div className="card-hero flex items-center gap-4 p-4" style={{ '--tc': f.color } as React.CSSProperties}>
        <div className="pointer-events-none absolute -right-4 -top-6 select-none text-[120px] leading-none opacity-[.08]">{f.emoji}</div>
        <TeamBadge team={{ ...me, ...f } as Team} size={64} ring />
        <div className="relative min-w-0">
          <div className="h-display text-shine break-words text-[clamp(21px,calc(7.4*var(--vw)),28px)] leading-[1.05]">{f.name}</div>
          <div className="text-sm text-white/70"><Facts of={[...seatLine(me, pool).split(' · '), me.is_commish && !pool && 'Commissioner', me.joined_season && !pool && `since ${me.joined_season}`]} /></div>
        </div>
      </div>

      <div className="space-y-5 xl:columns-2 xl:gap-5 xl:space-y-0 [&>*]:break-inside-avoid xl:[&>*]:mb-5">
      {/* in a pool the name is the person's own, what the table and the chat call them (update_my_team, migration 414) */}
      <Section title={pool ? 'You in this pool' : 'Team identity'}>
        <div className="card space-y-3 p-3">
          <label className="block text-xs text-mute">{pool ? 'Your name' : 'Team name'}<input className="input mt-1" value={f.name ?? ''} maxLength={40} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          {!pool && <label className="block text-xs text-mute">Motto / trash-talk tagline<input className="input mt-1" value={f.motto ?? ''} maxLength={120} onChange={(e) => setF({ ...f, motto: e.target.value })} /></label>}
          <div>
            <div className="label mb-1">{pool ? 'Badge' : 'Logo'}</div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))] gap-1.5">{(pool ? POOL_EMOJIS : EMOJIS).map((e) => <button aria-pressed={f.emoji === e} key={e} onClick={() => setF({ ...f, emoji: e })} className={`grid h-11 place-items-center rounded-xl text-xl ${f.emoji === e ? 'bg-white/20 ring-2 ring-white' : 'bg-boards'}`}>{e}</button>)}</div>
          </div>
          <div>
            <div className="label mb-1">Colour</div>
            <div className="flex flex-wrap gap-1.5">{COLORS.map((c) => <button aria-pressed={f.color === c} key={c} onClick={() => setF({ ...f, color: c })} className={`h-9 w-9 rounded-full ${f.color === c ? 'ring-2 ring-white ring-offset-2 ring-offset-rink' : 'ring-1 ring-inset ring-white/25'}`} style={{ background: c }} aria-label={`Colour: ${colorWord(c)}`} />)}
              {/* any other colour: the phone's own picker, round like the rest, in a ring of every colour */}
              <input type="color" aria-label="Any colour" value={f.color ?? '#e11d48'} onChange={(e) => setF({ ...f, color: e.target.value })}
                className="h-9 w-9 cursor-pointer appearance-none rounded-full border-0 bg-[conic-gradient(#f43f5e,#f59e0b,#22c55e,#0ea5e9,#8b5cf6,#f43f5e)] p-[3px] [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-0" /></div>
          </div>
          {hockey && <label className="block text-xs text-mute">Favourite NHL team
            <select className="input mt-1" value={f.fav_nhl ?? ''} onChange={(e) => setF({ ...f, fav_nhl: e.target.value })}>
              <option value="">—</option>{Object.entries(NHL_TEAMS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>}
          {!pool && me?.role !== 'spectator' && <Toggle row on={!!f.auto_lineup} onChange={(v) => setF({ ...f, auto_lineup: v })} label={<span>Auto-set my lineup every morning <span className="text-xs text-mute">(starts players with games)</span></span>} />}
          <button className="btn-primary" disabled={busy} onClick={save}>Save</button>
        </div>
      </Section>

      {hockey && <Section title="Where you watch">
        <div className="card space-y-3 p-3">
          <p className="text-xs text-mute">{brand.short} can’t stream games itself (the rights belong to the broadcasters), but it gets you there in one tap. Pick your TV provider and every game on the NHL page leads with your provider’s own web player, where one sign-in unlocks every channel you subscribe to. Tick the streaming services you have and their buttons get a ✓ and the games you can watch are flagged.</p>
          <label className="block text-xs text-mute">TV provider
            <select className="input mt-1" value={tv.provider ?? ''} onChange={(e) => setTv({ ...tv, provider: e.target.value || undefined })}>
              <option value="">None / streaming only</option>{PROVIDERS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select></label>
          {playerFor(tv.provider) && <p className="text-xs text-mute">Your games will open in <b>{playerFor(tv.provider)!.name}</b>: {playerFor(tv.provider)!.how}</p>}
          <label className={`flex cursor-pointer items-start gap-2 rounded-xl border px-2.5 py-2 text-sm ${tv.all ? 'border-emerald-400/50 bg-emerald-500/10' : 'border-white/[.08] bg-white/[.03]'}`}>
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-400" checked={!!tv.all} onChange={() => setTv({ ...tv, all: !tv.all })} />
            <span className="min-w-0"><span className="font-semibold">I have them all</span><span className="block text-[11px] text-mute">Every service and channel: every game opens straight in its broadcaster’s player, nothing marked locked.</span></span>
          </label>
          {!tv.all && <div>
            <div className="label mb-1">Services and channels you can sign in to</div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {SERVICES.map((sv) => {
                const on = (tv.services ?? []).includes(sv.k);
                return (
                  <label key={sv.k} className={`flex cursor-pointer items-start gap-2 rounded-xl border px-2.5 py-2 text-sm ${on ? 'border-sky-400/40 bg-sky-500/10' : 'border-white/[.08] bg-white/[.03]'}`}>
                    <input type="checkbox" className="mt-0.5 h-4 w-4 accent-sky-400" checked={on} onChange={() => setTv({ ...tv, services: on ? (tv.services ?? []).filter((k) => k !== sv.k) : [...(tv.services ?? []), sv.k] })} />
                    <span className="min-w-0"><span className="font-semibold">{sv.name}</span> <span className="text-[10px] text-mute">{sv.country === 'CA' ? '🇨🇦' : sv.country === 'US' ? '🇺🇸' : ''}</span><span className="block text-[11px] text-mute">{sv.note}</span></span>
                  </label>
                );
              })}
            </div>
          </div>}
          <button className="btn-primary" disabled={busy} onClick={() => run(async () => { await rpc('set_tv', { p_tv: tv }); await refresh(['teams']); }, 'Saved. Watch buttons will match your services.')}>Save</button>
        </div>
      </Section>}

      <Section title={`${brand.bot.emoji} ${brand.bot.name}${/s$/.test(brand.bot.name) ? '’' : '’s'} file on you`}>
        <AiRow account={me?.user_id} />
        <div className="card space-y-2 p-3">
          <p className="text-xs text-mute">{brand.bot.name} remembers what gets said in the chat (never DMs) and brings it up later. This is everything kept on you: delete anything you’d rather was forgotten.</p>
          {!file && (fileLost ? <p className="text-sm text-amber-100">Couldn’t load it just now. <button type="button" className="link font-semibold" onClick={loadFile}>Try again</button></p> : <div className="h-5 w-2/3 animate-pulse rounded bg-white/[.05]" />)}
          {file?.length === 0 && <div className="text-sm text-mute">Nothing yet. Say something memorable.</div>}
          {file?.map((m) => (
            <div key={m.id} className="flex items-start gap-2 text-sm">
              <span className="chip shrink-0">{m.kind === 'gag' ? <><Ico e="🔁" /> gag</> : m.kind === 'lesson' ? <Ico e="📚" /> : <Ico e="🧠" />}</span>
              <span className="min-w-0 flex-1">{m.content}</span>
              <button className="shrink-0 text-xs text-mute hover:text-red-300" onClick={() => run(async () => { await rpc('garry_forget', { p_id: m.id }); loadFile(); }, 'Forgotten')}>Forget</button>
            </div>
          ))}
          {mood && <details className="text-xs text-mute"><summary className="cursor-pointer">{brand.bot.name}’s mood this week</summary><p className="mt-1 whitespace-pre-wrap">{mood}</p></details>}
        </div>
      </Section>

      {/* only where it can be used: Yahoo's keys are set, or the person looking is the one who sets them */}
      {(yst.st?.configured || platform) && <Section title="Yahoo Fantasy">
        <div className="card p-3">{yst.st === undefined ? <span className="text-xs text-mute">Checking…</span> : <ConnectYahoo st={yst.st} onChange={yst.reload} />}</div>
      </Section>}

      {career.length > 0 && (
        <Section title={`Your ${brand.short} career`}>
          <div className="card divide-y divide-white/[.06]">
            {career.map((c) => (
              <div key={c.season} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="num fits-14 shrink-0 text-xs text-mute">{c.season}</span>
                <span className="min-w-0 flex-1 break-words leading-snug">{c.team}</span>
                <span className={`inline-flex shrink-0 items-center gap-1 ${c.place === 1 ? 'font-semibold text-gold' : c.peter ? 'text-red-300' : 'text-slate-300'}`}>{c.place === 1 ? <Ico e="🏆" /> : c.peter ? <Ico e="🪣" /> : null}{ordinal(c.place)}</span>
                <span className="num fits-16 shrink-0 text-right font-display text-lg font-extrabold leading-none text-white">{fmtPts(c.points)}</span>
                {moneyShown() && career.some((x) => x.prize) && <span className="w-14 shrink-0 text-right text-xs text-gold">{c.prize ? fmtMoney(c.prize) : ''}</span>}
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title="Alerts">
        <PushCard />
        <AlertKinds />
        <LockNightRow />
      </Section>

      <BlockedCard />

      <MyLeagues />

      <Section title="Password">
        <div className="card space-y-2 p-3">
          <input className="input" type="password" autoComplete="new-password" placeholder="New password (8+ characters)" value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} />
          <input className="input" type="password" autoComplete="new-password" placeholder="Confirm" value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} />
          <button className="btn-ghost" disabled={pw.a.length < 8 || pw.a !== pw.b} onClick={async () => {
            const { error } = await supabase.auth.updateUser({ password: pw.a });
            if (error) { toast(error.message, 'err'); return; }
            // a new password signs the account out everywhere else
            await supabase.auth.signOut({ scope: 'others' }).catch(() => {});
            toast('Password changed. Signed out everywhere else.'); setPw({ a: '', b: '' });
          }}>Change password</button>
        </div>
        <PasskeyCard />
        <AppLockRow />
        <CalendarAddressRow />
      </Section>

      <LeavePool />

      {/* how to put the site on a Home Screen: nothing to say to someone already inside the store app */}
      {!isNativeApp() && (
        <div className="card p-3 text-sm text-mute">
          <Ico e="📱" /> <span className="text-slate-200">Install the app:</span> on iPhone tap Share → “Add to Home Screen”; on Android tap ⋮ → “Install app”. It opens full-screen like a native app.
        </div>
      )}
      <button className="btn-ghost w-full" onClick={() => signOut()}>Sign out</button>
      <DeleteAccount />
      <p className="text-center text-[11px] text-mute"><a href="#/privacy" className="reach underline decoration-white/20 underline-offset-2">What we keep about you</a> · <a href="#/terms" className="reach underline decoration-white/20 underline-offset-2">Terms of use</a> · <a href="mailto:hello@superpoolsai.com" className="reach underline decoration-white/20 underline-offset-2">Get help</a></p>
      </div>
      </Held>
    </div>
  );
}

// Every pool on this account lives on My pools (one account, every pool: migration 151); the profile points there.
interface LeagueRow { league_id: number }
function MyLeagues() {
  const [n, setN] = useLast<number | null>('profile.pools', null);
  useRead(() => rpc<LeagueRow[]>('my_leagues'), (d) => setN((d ?? []).length));
  return (
    <Section title="My pools">
      <Link to="/pools" className="card flex items-center gap-3 p-3.5 transition hover:border-white/20">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gold/15 text-gold ring-1 ring-gold/25"><Layers size={19} /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{n == null ? 'Every pool on your account' : `${n} ${n === 1 ? 'pool' : 'pools'} on your account`}</span>
          <span className="block text-xs text-mute">See where you stand in each, switch between them, or start a new one.</span>
        </span>
        <ArrowRight size={18} className="shrink-0 text-white/50" />
      </Link>
    </Section>
  );
}
