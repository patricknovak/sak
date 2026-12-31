import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import type { Player, Team } from '../lib/types';
import { NHL_COLORS, fmtPts, readable, teamLogo } from '../lib/format';
import { clubLogosShown, photosShown } from '../lib/features';
import { cutClose, cutFit } from '../lib/logoFit';
import { saidLine } from '../lib/plainWords';
import { Crest, CrestShadow } from './Crest';
export { Sheet } from './Sheet';
import { haptic } from '../lib/native';
import { useBusyLine, useWhenBack } from '../lib/back';
import { PRODUCT, useBrand } from '../lib/brand';
import { Ico, lead, leads } from './Ico';

// a team's round picture. It stands beside the team's name nearly everywhere, so a phone reading the page aloud passes over
// it; where it stands alone, `say` is what it means there ("Dana's player")
export function TeamBadge({ team, size = 32, ring, say }: { team?: Team; size?: number; ring?: boolean; say?: string }) {
  if (!team) return <div className="rounded-full bg-boards" style={{ width: size, height: size }} />;
  return (
    <div role={say ? 'img' : undefined} aria-label={say} aria-hidden={say ? undefined : true}
      className={`still relative grid shrink-0 place-items-center rounded-full ${ring ? 'ring-2 ring-white/80 ring-offset-2 ring-offset-ice' : ''}`}
      style={{
        width: size, height: size, fontSize: size * 0.5,
        background: `radial-gradient(circle at 32% 24%, color-mix(in oklab, ${team.color} 55%, white) 0%, ${team.color} 45%, color-mix(in oklab, ${team.color} 55%, black) 100%)`,
        boxShadow: `inset 0 -${Math.max(2, size / 12)}px ${size / 5}px rgba(0,0,0,.35), inset 0 1px 1px rgba(255,255,255,.45), 0 ${size / 8}px ${size / 3}px -${size / 6}px ${team.color}`,
      }}
      title={team.name}
    >
      <span className="leading-none drop-shadow-[0_1px_1px_rgba(0,0,0,.5)]">{team.emoji}</span>
    </div>
  );
}

// a team's name in its colour; with `link` it opens that team's page
export function TeamName({ team, className = '', link }: { team?: Team; className?: string; link?: boolean }) {
  if (!team) return <span className={className}>Free agent</span>;
  if (link) {
    return (
      <Link to={`/team/${team.id}`} onClick={(e) => e.stopPropagation()} className={`reach font-semibold underline-offset-2 hover:underline ${className}`} style={{ color: readable(team.color) }}>
        {team.name}
      </Link>
    );
  }
  return <span className={`font-semibold ${className}`} style={{ color: readable(team.color) }}>{team.name}</span>;
}

// a face with the club's crest on its corner, from 28 points up; without a picture, or when it won't load, the initials
// on the club's colour. It stands beside the name, which is what is read aloud
export function Mug({ src, name, abbr, size = 40, bare }: { src?: string | null; name: string; abbr?: string | null; size?: number; bare?: boolean }) {
  const [err, setErr] = useState(false);
  const c = (abbr && NHL_COLORS[abbr]) || '#243152';
  const bg = `radial-gradient(circle at 50% 30%, color-mix(in oklab, ${c} 70%, white 10%), color-mix(in oklab, ${c} 55%, #070c18) 75%)`;
  const words = name.trim().split(/\s+/).filter(Boolean);
  const face = src && !err && photosShown()
    ? <img src={src} alt="" loading="lazy" onError={() => setErr(true)} className="shrink-0 rounded-full object-cover ring-1 ring-white/15" style={{ width: size, height: size, background: bg }} />
    : (
      <span aria-hidden className="still grid shrink-0 place-items-center rounded-full font-display font-bold text-white/80 ring-1 ring-white/10" style={{ width: size, height: size, fontSize: size * 0.38, background: bg }}>
        {words.length ? words[0][0] + (words.length > 1 ? words[words.length - 1][0] : '') : '?'}
      </span>
    );
  if (bare || size < 28 || !abbr) return face;
  const own = clubLogosShown(), b = Math.round(size * (size < 60 ? 0.47 : 0.36));
  return (
    // set in the middle of its line: on the baseline a photo stood six points taller than the initials it takes over from
    <span className="relative inline-block shrink-0 align-middle" style={{ width: size, height: size }}>
      {face}
      <span aria-hidden className={`absolute -bottom-0.5 -right-1 grid place-items-center ${own ? 'rounded-full bg-[#0b1222] ring-1 ring-white/20' : 'drop-shadow-[0_1px_2px_rgba(0,0,0,.75)]'}`} style={{ width: b, height: b }}>
        <NhlLogo abbr={abbr} size={own ? Math.round(b * 0.82) : b} />
      </span>
    </span>
  );
}

// a player of ours, drawn so (`bare` leaves the crest off, where the club is drawn beside it already)
export function Headshot({ p, size = 40, bare }: { p?: Player; size?: number; bare?: boolean }) {
  return <Mug src={p?.headshot} name={p ? `${p.first ?? ''} ${p.last_name ?? ''}` : ''} abbr={p?.nhl_team} size={size} bare={bare} />;
}

// a club's logo: the NHL's version for a dark ground, or with `light` the one for a white tile (a navy or white club's
// dark-ground logo would vanish on white). Every NHL club's mark on a page is drawn here, and when the logo won't load,
// or where clubLogosShown says no, it is our own crest for the club instead (Crest). `src` is the feed's own address
// for it; `className` sizes and places it where the page needs more than a square (`size` still says how big the crest
// is); `alone` is for a small one with no name beside it, where the letters are written out. A mark this big (120 points
// and up) is a watermark behind a card: ours is the club's symbol alone.
export function NhlLogo({ abbr, size = 18, light, src, className, alone }: { abbr?: string | null; size?: number; light?: boolean; src?: string | null; className?: string; alone?: boolean }) {
  const [err, setErr] = useState(false);
  if (!abbr) return null;
  if (!clubLogosShown() || err || src === null) {
    const club = { name: abbr, short: abbr, logo: null, color: NHL_COLORS[abbr] };
    if (size >= 120) return className ? <CrestShadow c={club} sport="nhl" className={className} /> : <span className="inline-block" style={{ width: size, height: size }}><CrestShadow c={club} sport="nhl" className="h-full w-full" /></span>;
    return (
      <span data-club={abbr} aria-hidden={!alone || undefined} className={`inline-flex shrink-0 items-center gap-1 ${className ?? ''}`}>
        <Crest c={club} sport="nhl" size={size} className={className && !alone ? 'h-full w-full' : undefined} />
        {alone && size < 26 && <span className="text-[10px] font-bold text-slate-200">{abbr}</span>}
      </span>
    );
  }
  const whole = src || (light ? `https://assets.nhle.com/logos/nhl/svg/${abbr}_light.svg` : teamLogo(abbr));
  // the mark alone, at the size of its square (logoFit says why); a watermark keeps the sheet's room round it
  const url = size >= 120 ? whole : cutClose(whole), near = url !== whole;
  // `size` is written on the picture either way: the NHL's drawings say no size of their own, so one whose class named
  // none was drawn as wide as the row it stood in (a finished game's losing club, 28 to 30 December 2026)
  if (className) return <img src={url} alt="" width={size} height={size} onError={() => setErr(true)} className={className} style={near ? cutFit : undefined} />;
  // With no class the picture has always stood two thirds as tall as `size` says: the page's stylesheet lets a picture's
  // height follow its width, and the sheet is that shape. Cut close it is drawn `size` each way about the same middle,
  // and goes on taking the room in its row that it always took, so no row or card is a point taller for it.
  return <img src={url} alt={abbr} width={size} height={size} onError={() => setErr(true)} className="inline-block shrink-0"
    style={near ? { ...cutFit, width: size, height: size, marginBlock: -size / 6 } : undefined} />;
}

const POS_COLORS: Record<string, string> = {
  C: 'bg-sky-400/15 text-sky-300 ring-sky-400/25', LW: 'bg-emerald-400/15 text-emerald-300 ring-emerald-400/25', RW: 'bg-violet-400/15 text-violet-300 ring-violet-400/25',
  D: 'bg-amber-400/15 text-amber-300 ring-amber-400/25', G: 'bg-rose-400/15 text-rose-300 ring-rose-400/25', Util: 'bg-slate-400/15 text-slate-300 ring-slate-400/25',
  BN: 'bg-white/[.04] text-slate-400 ring-white/10', IR: 'bg-red-500/15 text-red-300 ring-red-400/25',
};
export function Pos({ p, className = '' }: { p: string; className?: string }) {
  return <span className={`inline-flex min-w-7 justify-center rounded-md px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide ring-1 ring-inset ${POS_COLORS[p] ?? POS_COLORS.BN} ${className}`}>{p}</span>;
}

export function Spinner({ className = '' }: { className?: string }) {
  return <div className={`h-5 w-5 animate-spin rounded-full border-2 border-white/20 border-t-white ${className}`} />;
}

// `page`: the notice is all there is of the page (no such question, a page for the host), so its words are the page's title:
// a phone reading the screen aloud says where it is by the page's h1 (docs/DEVELOPMENT.md §9.151 and §9.193)
export function Empty({ icon = '🏒', title, children, page }: { icon?: ReactNode; title: string; children?: ReactNode; page?: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <div className="grid h-16 w-16 place-items-center rounded-full bg-white/[.04] text-4xl ring-1 ring-white/10">{lead(icon)}</div>
      {page ? <h1 className="font-semibold">{title}</h1> : <div className="font-semibold">{title}</div>}
      {children && <div className="text-sm text-mute">{children}</div>}
    </div>
  );
}

// a load that didn't get through, said as that rather than as an empty list (23 October 2026: 41 places read a failed
// request as "nothing here"), with a way to try again, and trying again by itself once there is a way through (lib/back.ts)
export function LoadError({ what, onRetry }: { what: string; onRetry?: () => void }) {
  useWhenBack(true, onRetry);
  // the server's own trouble is not the reader's connection (§9.179): nothing for them to check, and it is asked again
  const busy = useBusyLine();
  // a tap is answered at once: these words stand while it is asked for again, so for a moment the button says it is trying
  const [trying, setTrying] = useState(false);
  useEffect(() => {
    if (!trying) return;
    const t = setTimeout(() => setTrying(false), 1500);
    return () => clearTimeout(t);
  }, [trying]);
  return (
    <div className="card flex flex-col items-center gap-3 p-5 text-center" role="alert">
      <div className="text-sm text-slate-200">Couldn’t load {what} just now. {busy ? `${PRODUCT.name} is busy${onRetry ? ', and this tries again by itself in a moment' : ''}.` : 'Check your connection and try again.'}</div>
      {onRetry && <button type="button" className="btn-primary w-full sm:w-auto" disabled={trying} onClick={() => { setTrying(true); onRetry(); }}>{trying ? 'Trying again…' : 'Try again'}</button>}
    </div>
  );
}

// a whole page out of reach (src/lib/part.tsx): what it is drawn with couldn't be fetched, so there is only this to show
export function PageLost({ onRetry }: { onRetry: () => void }) {
  useWhenBack(true, onRetry);
  return (
    <div className="grid min-h-[60dvh] place-items-center py-6 text-center">
      <div className="card w-full max-w-sm p-6" role="alert">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-gold/10 text-gold shadow-[0_0_28px_rgb(var(--gold-rgb)/.18)] ring-1 ring-gold/25"><WifiOff size={26} aria-hidden /></div>
        <h1 className="h-display mt-4 text-xl">Couldn’t load this page</h1>
        <p className="mt-2 text-sm leading-relaxed text-mute">Check your connection. It opens by itself as soon as there is a way through.</p>
        <button type="button" className="btn-primary mt-5 w-full" onClick={onRetry}>Try again</button>
      </div>
    </div>
  );
}

// a title that opens with an icon's emoji ('🎯 Lineup check') draws the icon in place of the accent bar
// `place` is what the page's row of places calls this part (src/components/JumpRow.tsx); it needs an `id` to go to
// a table or a row wider than the phone, which slides sideways: named, and a stop for the Tab key, so the arrow keys can slide it
export const slides = (label: string) => ({ tabIndex: 0, role: 'region', 'aria-label': label });

export function Section({ title, right, children, className = '', icon, id, place }: { title: ReactNode; right?: ReactNode; children: ReactNode; className?: string; icon?: ReactNode; id?: string; place?: string }) {
  const own = leads(title);
  return (
    <section id={id} data-place={place} className={`${id ? 'scroll-mt-bar' : ''} ${className}`}>
      <div className="section-head mb-2.5 flex items-center justify-between gap-2 px-1">
        <h2 className="h-display flex min-w-0 items-center gap-2 text-lg leading-tight text-slate-100 [&>.ico]:shrink-0 [&>svg]:shrink-0">
          {icon != null ? lead(icon) : !own && <span className="accent-bar h-4 w-1 shrink-0 rounded-full" />}
          {lead(title)}
        </h2>
        {right}
      </div>
      {children}
    </section>
  );
}

// ── toasts
type Toast = { id: number; text: string; kind: 'ok' | 'err' | 'info' };
const ToastCtx = createContext<(text: string, kind?: Toast['kind']) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastHost({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind: Toast['kind'] = 'ok') => {
    const id = Date.now() + Math.random();
    // in the store app a result is felt as well as read (nothing on the web)
    if (kind !== 'info') haptic(kind === 'err' ? 'error' : 'success');
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'err' ? 6000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div role="status" className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 p-3 pt-safe">
        {toasts.map((t) => (
          <div key={t.id} role={t.kind === 'err' ? 'alert' : undefined} className={`animate-slideup pointer-events-auto flex max-w-md items-center gap-2 rounded-2xl border px-4 py-2.5 text-sm font-semibold shadow-2xl backdrop-blur-xl ${
            t.kind === 'err' ? 'border-red-400/30 bg-red-600/90 text-white' : t.kind === 'info' ? 'border-sky-300/30 bg-sky-500/90 text-ice' : 'border-emerald-300/30 bg-emerald-500/90 text-ice'}`}>
            <span>{t.kind === 'err' ? <Ico e="⚠️" /> : t.kind === 'info' ? <Ico e="💬" /> : <Ico e="✅" />}</span>{t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// run an async action with toast feedback
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast(ok);
      return true;
    } catch (e) {
      toast(saidLine((e as Error).message || 'Something went wrong'), 'err');
      return false;
    } finally {
      setBusy(false);
    }
  }, [toast]);
  return { busy, run };
}

// a switch; with `row` it is a line of settings, the words on the left and the switch at the right-hand edge
// one whose words stand beside it, not in it, says them as `name`, for a phone read aloud
export function Toggle({ on, onChange, label, row, name }: { on: boolean; onChange: (v: boolean) => void; label?: ReactNode; row?: boolean; name?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={name} onClick={() => onChange(!on)} className={`flex min-h-10 items-center text-left text-sm ${row ? 'w-full flex-row-reverse justify-between gap-4' : 'gap-2.5'}`}>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 ${on ? 'bg-gradient-to-b from-emerald-400 to-emerald-600 shadow-[0_0_14px_-2px_rgba(52,211,153,.7)]' : 'bg-white/[.13] ring-1 ring-inset ring-white/10'}`}>
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,.45)] transition-[left] duration-200 ${on ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
      {label != null && <span className="min-w-0">{lead(label)}</span>}
    </button>
  );
}

// how wide a figure is in its own type size, near enough: the display face's digits are half as wide as they are tall
const emsOf = (text: string) => [...text].reduce((w, c) => w + (/[.,:'’ ]/.test(c) ? 0.26 : /[A-Z%+−–-]/.test(c) ? 0.56 : 0.5), 0.1);

/** A figure in a tile of its own: `max` points tall where the tile has the room, and as large as fits where it hasn't, on
 *  a narrow phone or with the words set large (§9.151). What it stands in is an `@container`. `coin`: the league's coin
 *  goes before it; `unit`: a small word after it. */
export function Fit({ text, max = 24, coin, unit, className = '' }: { text: string; max?: number; coin?: boolean; unit?: string; className?: string }) {
  const ems = emsOf(text) + (coin ? 1.36 : 0) + (unit ? 0.2 + 0.6 * emsOf(unit) : 0);
  return (
    <span className={`num whitespace-nowrap ${className}`} style={{ fontSize: `min(${max}px, calc(100cqw / ${ems.toFixed(2)} / var(--tz)))` }}>
      {coin && <><Coin />{' '}</>}{text}{unit && <span className="ml-1 font-sans text-[.58em] font-bold text-mute">{unit}</span>}
    </span>
  );
}

// short facts in a row, a dot between each two and none left hanging where the row wraps (`dots` in index.css): a list of them,
// or a line already written with its dots
export function Facts({ of }: { of: string | ReactNode[] }) {
  const facts = typeof of === 'string' ? of.split(' · ') : of.filter((f) => f || f === 0);
  return <span className="dots">{facts.map((f, i) => <span key={i}>{f}</span>)}</span>;
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-xl border border-white/[.06] bg-white/[.04] px-3 py-2 tight:px-2.5">
      <div className="label tight:tracking-[.06em]">{lead(label)}</div>
      <div className="num @container font-display text-2xl font-extrabold leading-tight">{typeof value === 'string' ? <Fit text={value} /> : value}</div>
      {sub && <div className="text-xs text-mute">{sub}</div>}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} />;
}

// page title with an icon tile and optional subtitle/actions
export function PageHeader({ icon, title, sub, right }: { icon: ReactNode; title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    // buttons that don't fit beside the title drop to their own row; the title is sized so its longest word fits the
    // width it has (a word like SCOREBOARD shrinks a little on a small phone instead of splitting mid-word)
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex min-w-[15rem] flex-1 items-center gap-3">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-white/15 to-white/[.03] text-white ring-1 ring-gold/30 shadow-[0_10px_24px_-12px_rgb(var(--gold-rgb)/.6)]">{lead(icon)}</div>
        <div className="@container min-w-0 flex-1">
          <h1 className="h-display text-shine break-words text-[length:min(26px,calc(100cqw/(var(--tl)*0.84)/var(--tz)))] leading-none"
            style={{ '--tl': typeof title === 'string' ? Math.max(6, ...title.split(/\s+/).map((w) => w.length)) : 8 } as React.CSSProperties}>{title}</h1>
          {sub && <div className="mt-1 text-pretty text-sm text-mute">{sub}</div>}
        </div>
      </div>
      {right && <div className="ml-auto shrink-0">{right}</div>}
    </div>
  );
}

// arena scoreboard countdown: DD HH MM SS tiles
export function Countdown({ ms, size = 'lg' }: { ms: number; size?: 'md' | 'lg' }) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const parts = [
    { v: Math.floor(t / 86400), l: 'days' }, { v: Math.floor((t % 86400) / 3600), l: 'hrs' },
    { v: Math.floor((t % 3600) / 60), l: 'min' }, { v: t % 60, l: 'sec' },
  ];
  const big = size === 'lg';
  return (
    <div className="flex items-end gap-1.5">
      {parts.map((p, i) => (
        <div key={p.l} className="flex items-end gap-1.5">
          <div className="flex flex-col items-center">
            <div className={`num relative grid place-items-center overflow-hidden rounded-xl border border-white/10 bg-gradient-to-b from-[#1b2745] to-[#0b1222] font-display font-extrabold text-white shadow-[inset_0_1px_0_rgba(255,255,255,.12),0_8px_18px_-10px_rgba(0,0,0,.9)] ${big ? 'h-14 w-14 text-[34px]' : 'h-10 w-10 text-2xl'}`}>
              <span className="absolute inset-x-0 top-1/2 h-px bg-black/50" />
              {String(p.v).padStart(2, '0')}
            </div>
            <div className="mt-1 text-[9px] font-bold uppercase tracking-[.18em] text-mute">{p.l}</div>
          </div>
          {i < 3 && <div className={`pb-5 font-display font-bold text-white/30 ${big ? 'text-2xl' : 'text-lg'}`}>:</div>}
        </div>
      ))}
    </div>
  );
}

// a number that moves while it is watched: it runs from what it was to what it is and glows for a moment, green going up
// and red coming down. It is there at once on the first look, and simply changes for someone who asked for less motion
export function Tick({ n, digits = 1, className = '' }: { n: number; digits?: number; className?: string }) {
  const [shown, setShown] = useState(n);
  const [dir, setDir] = useState(0);
  const at = useRef(n);
  useEffect(() => {
    const from = at.current;
    if (from === n) return;
    if (document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { at.current = n; setShown(n); return; }
    setDir(n > from ? 1 : -1);
    const t0 = performance.now();
    let raf = requestAnimationFrame(function step(t) {
      const k = Math.min(1, (t - t0) / 700), v = k === 1 ? n : from + (n - from) * (1 - (1 - k) ** 3);
      at.current = v; setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
    });
    const done = setTimeout(() => setDir(0), 1500);
    return () => { cancelAnimationFrame(raf); clearTimeout(done); };
  }, [n]);
  return <span className={`num ${dir > 0 ? 'tick-up' : dir < 0 ? 'tick-down' : ''} ${className}`}>{fmtPts(shown, digits)}</span>;
}

// a player's points on his row: the number, and what it is under it (final, live, expected)
export function Score({ n, under, tone = 'text-white', title, digits = 1 }: { n: number; under?: ReactNode; tone?: string; title?: string; digits?: number }) {
  return (
    <div className="min-w-10 text-right" title={title}>
      <div className={`font-display text-[21px] font-extrabold leading-none ${tone}`}><Tick n={n} digits={digits} /></div>
      {under && <div className="mt-1 flex justify-end whitespace-nowrap text-[10px] font-semibold leading-none text-mute">{under}</div>}
    </div>
  );
}

// a game under way: the small red light beside its clock
export function LiveDot({ className = '' }: { className?: string }) {
  return <span aria-hidden className={`relative flex h-1.5 w-1.5 shrink-0 ${className}`}><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" /><span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-red-400" /></span>;
}

// 1/2/3 get medals, everyone else a plain number
// up or down since the day began (the pools' tables and the league's standings)
export function Move({ n, size = 12 }: { n: number | null | undefined; size?: number }) {
  if (!n) return null;
  return n > 0
    ? <span className="inline-flex items-center gap-px text-[11px] font-bold leading-none text-emerald-300" title={`Up ${n} today`}><span className="sr-only">Up </span><svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5M5 12l7-7 7 7" /></svg>{n}</span>
    : <span className="inline-flex items-center gap-px text-[11px] font-bold leading-none text-red-300" title={`Down ${-n} today`}><span className="sr-only">Down </span><svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 5v14M19 12l-7 7-7-7" /></svg>{-n}</span>;
}

// a place: a medal for the first three, and a dash while there are no places to have
export function Rank({ n }: { n: number | null }) {
  if (n == null) return <span className="grid h-7 w-7 shrink-0 place-items-center font-display text-lg font-bold text-mute">–</span>;
  const medal = ['from-[#fff1b8] via-[#f7c548] to-[#b97c06] text-[#3b2a00]', 'from-white via-[#cfd8ea] to-[#94a1bc] text-[#111a2c]', 'from-[#ffd2a8] via-[#d98b4a] to-[#8a4b1c] text-[#2e1606]'][n - 1];
  if (!medal) return <span className="num grid h-7 w-7 shrink-0 place-items-center font-display text-lg font-bold text-mute">{n}</span>;
  return <span className={`num grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gradient-to-br font-display text-base font-extrabold shadow-[0_4px_12px_-4px_rgba(0,0,0,.8),inset_0_1px_0_rgba(255,255,255,.6)] ${medal}`}>{n}</span>;
}

// avatar stack for "who's here"
export function TeamStack({ teams, size = 24 }: { teams: Team[]; size?: number }) {
  return (
    <div role="img" aria-label={teams.map((t) => t.gm_name).join(', ')} className="flex -space-x-2">
      {teams.map((t) => <div key={t.id} className="rounded-full ring-2 ring-[#0b1222]"><TeamBadge team={t} size={size} /></div>)}
    </div>
  );
}

// a gold coin with the league's own mark on it: SaK's shamrock, another league's emoji. The product's plain coin is
// the disc alone, since its emoji is already a coin (docs/DEVELOPMENT.md §9.124)
export function Coin({ size }: { size?: number }) {
  const mark = useBrand().coin.emoji;
  // `size` in points; left out, it is as tall as the number beside it
  const box = size ? { width: size, height: size, fontSize: size } : { width: '1.1em', height: '1.1em' };
  return (
    <span className={`inline-grid shrink-0 place-items-center rounded-full align-text-bottom ${size ? 'still' : ''}`}
      style={{ ...box, background: 'radial-gradient(circle at 35% 30%, #fff5c2, #f7c548 45%, #b8860b)', boxShadow: 'inset 0 -.1em .16em rgba(120,80,0,.5), 0 0 .5em -.16em #f7c548' }}>
      {mark !== '🪙' && <span className="text-[.55em] leading-none">{mark}</span>}
    </span>
  );
}
