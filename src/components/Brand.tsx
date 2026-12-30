// The league wordmark: the first word in championship gold, the second in tracked silver caps ("SAK" +
// "SUPERLEAGUE" for SaK; whatever the league's brand row says on Super Pools). One component so the
// sidebar, phone header, login screen and TV board all match.
import { useId } from 'react';
import { useBrand } from '../lib/brand';
import { badgeLetters } from '../lib/badge';
import { useLeague } from '../lib/store';

// The product's faceoff dot (docs/BRAND.md §6) as it is on the icon and the launch picture, standing free: its ring and dot
// wear the accent of the league the page is in. `own` is the opening's: the product's own gold whatever league is open, in
// the same 64-point box as index.html's, for the lock's cover, which stands where that mark did
const ACCENT = ['var(--gold-btn-hi)', 'var(--color-gold)', 'var(--gold-lo)'], GOLD = ['#ffe699', '#f3c04a', '#c9850c'];
export function ProductMark({ size = 56, own = false }: { size?: number; own?: boolean }) {
  const id = useId();
  return (
    <svg viewBox={own ? '0 0 64 64' : '8 8 48 48'} width={size} height={size} aria-hidden>
      <defs>
        <linearGradient id={`${id}ring`} x1="0" y1="0" x2="0" y2="1">{(own ? GOLD : ACCENT).map((c, i) => <stop key={c} offset={i / 2} style={{ stopColor: c }} />)}</linearGradient>
        <linearGradient id={`${id}ice`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5fb4ea" /><stop offset="1" stopColor="#1553b4" /></linearGradient>
      </defs>
      <circle cx="32" cy="32" r="20" fill={`url(#${id}ice)`} />
      <path fill="#fff" d="M39.75 35.5H45.75A1.5 1.5 0 0 1 45.75 38.5H41.85A0.6 0.6 0 0 0 41.25 39.1V41.75A1.5 1.5 0 0 1 38.25 41.75V37A1.5 1.5 0 0 1 39.75 35.5ZM24.25 35.5H18.25A1.5 1.5 0 0 0 18.25 38.5H22.15A0.6 0.6 0 0 1 22.75 39.1V41.75A1.5 1.5 0 0 0 25.75 41.75V37A1.5 1.5 0 0 0 24.25 35.5ZM39.75 28.5H45.75A1.5 1.5 0 0 0 45.75 25.5H41.85A0.6 0.6 0 0 1 41.25 24.9V22.25A1.5 1.5 0 0 0 38.25 22.25V27A1.5 1.5 0 0 0 39.75 28.5ZM24.25 28.5H18.25A1.5 1.5 0 0 1 18.25 25.5H22.15A0.6 0.6 0 0 0 22.75 24.9V22.25A1.5 1.5 0 0 1 25.75 22.25V27A1.5 1.5 0 0 1 24.25 28.5Z" />
      <circle cx="32" cy="32" r="21" fill="none" stroke={`url(#${id}ring)`} strokeWidth="4.75" />
      <circle cx="32" cy="32" r="4.75" fill={`url(#${id}ring)`} />
    </svg>
  );
}

// `mark` draws someone else's wordmark (a preview, another league's card) instead of the league on screen
export function Wordmark({ size = 'md', tagline, className = '', mark }: { size?: 'sm' | 'md' | 'lg' | 'xl'; tagline?: string; className?: string; mark?: { a: string; b: string } }) {
  const s = { sm: 'text-xl', md: 'text-2xl', lg: 'text-3xl sm:text-4xl', xl: 'text-6xl' }[size];
  const sub = { sm: 'text-[9px] tracking-[.18em]', md: 'text-[10px] tracking-[.3em]', lg: 'text-sm tracking-[.34em]', xl: 'text-lg tracking-[.38em]' }[size];
  const own = useBrand().wordmark;
  const wordmark = mark ?? own;
  return (
    <span className={`still inline-flex flex-col leading-none ${className}`}>
      <span className={`h-display ${s} leading-none`}><span className="text-gold-shine italic">{wordmark.a}</span><span className="text-shine ml-1.5 font-black not-italic">{wordmark.b}</span></span>
      {tagline && <span className={`mt-1 font-bold uppercase text-[#b6c1da] ${sub}`}>{tagline}</span>}
    </span>
  );
}

// stacked version for tight spots (the phone header): SAK on top, SUPERLEAGUE small underneath
export function WordmarkStack({ className = '' }: { className?: string }) {
  const { wordmark } = useBrand();
  return (
    <span className={`still inline-flex flex-col leading-none ${className}`}>
      <span className="h-display text-gold-shine text-[22px] italic leading-none">{wordmark.a}</span>
      <span className="text-shine -mt-0.5 text-[8px] font-black uppercase tracking-[.3em]">{wordmark.b}</span>
    </span>
  );
}

// A league's crest where SaK shows its badge: the short name struck in the league's colour on a dark puck-black tile,
// ringed in that colour. SaK keeps its own drawn badge (icon.svg).
export function LeagueCrest({ short, name, size = 96 }: { short: string; name?: string | null; size?: number }) {
  const s = badgeLetters(short, name);
  return (
    <span className="relative grid place-items-center overflow-hidden rounded-[28%] border border-white/10 shadow-2xl"
      style={{ width: size, height: size, background: 'radial-gradient(circle at 50% 30%, #1a2747, #070b16 75%)' }}>
      <span className="absolute inset-[9%] rounded-full" style={{ boxShadow: 'inset 0 0 0 3px var(--color-gold), inset 0 0 18px rgb(var(--gold-rgb) / .35)' }} />
      <span className="still text-gold-shine h-display relative italic leading-none" style={{ fontSize: size * (s.length > 3 ? 0.2 : s.length > 2 ? 0.26 : 0.32), paddingRight: size * 0.03 }}>{s}</span>
    </span>
  );
}

// The league's mark wherever the site shows one: SaK's drawn badge for SaK, the crest for every other league.
// Signed out on a league's own address it is that league's. On the product app with no league yet, nothing here
// (Login and #/new draw the product mark themselves).
export function LeagueMark({ size, className = '', short }: { size: number; className?: string; short?: string }) {
  const { league, host } = useLeague();
  const brand = useBrand();
  const id = league?.league_id ?? host?.id;
  if (!short && id === 1) return <img src="./icon.svg" alt="" className={className} style={{ width: size, height: size }} />;
  if (!short && id == null) return <img src="./icon.svg" alt="" className={className} style={{ width: size, height: size }} />;
  return <span className={`inline-block ${className}`}><LeagueCrest short={short ?? brand.short} name={short ? null : league?.name ?? host?.name} size={size} /></span>;
}
