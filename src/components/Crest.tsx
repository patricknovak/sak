import { useState } from 'react';
import { darkLogo } from '../lib/clubOf';
import { clubLogosShown } from '../lib/features';
import { cutClose, cutFit } from '../lib/logoFit';
import { useCrests } from '../lib/crestLoad';

// a club's mark: its own logo, on the site and since 30 December 2026 in the store app too (clubLogosShown says why, and
// how to go back). A crest of ours (src/lib/crest.ts: an emblem of the club in its colours, or a soccer club's shirt)
// stands in for a club whose feed has no logo or whose logo won't load, and wherever clubLogosShown says no. Under 26
// points it leaves out its fine detail and a shirt its letters.
// `sport` says which of the feeds' letters these are when there is no logo whose address tells (the prop wins). Every
// page is dark, so the logo drawn for a dark ground is asked for first; `light` is for one on a white tile
export interface ClubLike { name: string | null; short?: string | null; logo: string | null; color?: string | null; sport?: string | null }

export function Crest({ c, size = 28, sport, className, light }: { c: ClubLike; size?: number; sport?: string; className?: string; light?: boolean }) {
  const [failed, setFailed] = useState<string[]>([]);
  const own = clubLogosShown() ? [light ? null : darkLogo(c.logo), c.logo].find((u) => !!u && !failed.includes(u)) : null;
  const art = useCrests(!own);
  // `className` sizes and places it where the page needs more than a square; without one it is `size` points each way
  const box = className ? { className: `shrink-0 object-contain ${className}` } : { className: 'shrink-0 object-contain', style: { width: size, height: size } };
  // an NHL club's logo is asked for by the part of its sheet the mark stands in (logoFit), and then fills its box
  const near = own && size < 120 ? cutClose(own) : own;
  if (own && near) return <img src={near} alt="" width={size} height={size} onError={() => setFailed((f) => [...f, own])} {...box} style={near === own ? box.style : { ...box.style, ...cutFit }} />;
  if (art) return <img src={art.crestUrl({ ...c, sport: sport ?? c.sport }, size)} alt="" width={size} height={size} data-crest={c.short ?? c.name ?? ''} draggable={false} {...box} />;
  return <span aria-hidden className={`inline-block rounded-full bg-white/[.07] ${box.className}`} style={box.style} />;
}

// the club's crest in greys, large and faint behind a card, in place of the logo watermark the site draws there
export function CrestShadow({ c, sport, className }: { c: ClubLike; sport?: string; className: string }) {
  const art = useCrests(true);
  return art ? <img src={art.symbolUrl({ ...c, sport: sport ?? c.sport })} alt="" aria-hidden draggable={false} className={`object-contain ${className}`} /> : null;
}
