import { useState } from 'react';
import { clubLogosShown } from '../lib/features';

// a club's crest, or its short name in a disc of its own colour while the feed has no logo for it (or the logo won't
// load), and always in the store app (clubLogosShown). Too small for letters, the disc is only the colour: the club's
// name is beside it wherever it is drawn that small.
export interface ClubLike { name: string | null; short?: string | null; logo: string | null; color?: string | null }

const HEX = /^#?([0-9a-f]{6})$/i;
// white or near black, whichever stands out more on the club's colour (by WCAG's measure: white on Edmonton's or
// Philadelphia's orange is under 4 to 1, near black is over 5)
const lum = (hex: string) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
const inkOn = (hex: string) => ((lum(hex) + 0.05) / (lum('0b1220') + 0.05) > 1.05 / (lum(hex) + 0.05) ? '#0b1220' : '#ffffff');

export function Crest({ c, size = 28 }: { c: ClubLike; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (c.logo && !failed && clubLogosShown()) return <img src={c.logo} alt="" width={size} height={size} onError={() => setFailed(true)} className="shrink-0 object-contain" style={{ width: size, height: size }} />;
  const label = c.short || (c.name ?? '?').slice(0, 3).toUpperCase();
  const hex = HEX.exec(c.color ?? '')?.[1];
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden rounded-full font-black ring-1 ring-inset ring-white/20 ${hex ? '' : 'bg-white/10 text-white'}`} aria-hidden={size < 26 || undefined}
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * (label.length > 2 ? 0.32 : 0.38))), ...(hex ? { background: `#${hex}`, color: inkOn(hex) } : {}) }}>
      {size < 26 ? '' : label.slice(0, 4)}
    </span>
  );
}
