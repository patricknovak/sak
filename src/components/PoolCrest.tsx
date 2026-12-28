import { badgeLetters } from '../lib/badge';

// A league's or pool's crest in its own colour, wherever a member's leagues are listed (SaK keeps its drawn badge). The
// open league's own mark is LeagueMark (Brand.tsx), which takes the colour from the page.
export interface CrestOf { league_id: number; name: string; short?: string | null; brand?: { colors?: { gold?: string } } | null }

export const poolHex = (c?: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : '#f7c548');
export const poolRgb = (c: string) => `${parseInt(c.slice(1, 3), 16)} ${parseInt(c.slice(3, 5), 16)} ${parseInt(c.slice(5, 7), 16)}`;

export function PoolCrest({ p, size = 52 }: { p: CrestOf; size?: number }) {
  const c = poolHex(p.brand?.colors?.gold);
  if (p.league_id === 1) return <img src="./icon.svg" alt="" style={{ width: size, height: size }} className="shrink-0 drop-shadow-[0_8px_18px_rgba(247,197,72,.35)]" />;
  const s = badgeLetters(p.short, p.name);
  return (
    <span className="relative grid shrink-0 place-items-center overflow-hidden rounded-[28%] border border-white/10"
      style={{ width: size, height: size, background: 'radial-gradient(circle at 50% 30%, #1a2747, #070b16 75%)', boxShadow: `0 10px 24px -12px rgb(${poolRgb(c)} / .7)` }}>
      <span className="absolute inset-[9%] rounded-full" style={{ boxShadow: `inset 0 0 0 2.5px ${c}, inset 0 0 14px rgb(${poolRgb(c)} / .35)` }} />
      <span className="still h-display relative italic leading-none" style={{ color: c, fontSize: size * (s.length > 3 ? 0.2 : s.length > 2 ? 0.26 : 0.32), paddingRight: size * 0.03 }}>{s}</span>
    </span>
  );
}
