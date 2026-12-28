// A game as a scoreboard draws it (28 December 2026, docs/DEVELOPMENT.md §9.144): the two clubs' crests, the score in the
// display face and the clock, on the two clubs' own colours meeting in the middle. `GameTile` is the small one in a strip
// that scrolls sideways, and grows to share the row on a night with few games or on a wide screen (the home page on a game
// night, the live scoreboard); `ScoreLine` is the wide one, club against
// club across the page (NHL centre). What each says comes from `Bout` (src/lib/bout.ts).
import type { CSSProperties, ReactNode } from 'react';
import { glowOf, inOrder, type Bout, type Side } from '../lib/bout';
import { clubGlow } from '../lib/format';
import { Crest } from './Crest';
import { LiveDot, NhlLogo, Tick } from './ui';

// the visitors' colour from the left and the home side's from the right, dark where they meet so the words stay readable
export const meet = (left: string, right: string, deep = 46): CSSProperties => ({
  backgroundImage: `linear-gradient(102deg, color-mix(in oklab, ${left} ${deep}%, #0b1222) 0%, #0f1729 47%, #0f1729 53%, color-mix(in oklab, ${right} ${deep}%, #0b1222) 100%)`,
});
export const clash = (away: string, home: string, deep?: number) => meet(clubGlow(away), clubGlow(home), deep);

const Bar = ({ gone }: { gone: number | null }) => gone == null ? null : (
  <span className="block h-[3px] overflow-hidden rounded-full bg-white/15"><span className="block h-full rounded-full bg-red-400 transition-[width] duration-700" style={{ width: `${Math.max(3, gone * 100)}%` }} /></span>
);
const Mark = ({ t, size }: { t: Side; size: number }) => (t.club ? <Crest c={{ name: null, logo: null, ...t.club }} size={size} /> : <NhlLogo abbr={t.abbr} src={t.logo} size={size} />);
const loses = (g: Bout, t: Side, o: Side) => g.done && t.score != null && o.score != null && t.score < o.score;

export function GameTile({ g, onOpen, foot, corner, title }: { g: Bout; onOpen: () => void; foot?: ReactNode; corner?: ReactNode; title?: string }) {
  const [one, two] = inOrder(g);
  return (
    <button type="button" onClick={onOpen} title={title} data-game={g.id}
      className={`relative max-w-[236px] flex-[1_0_156px] snap-start overflow-hidden rounded-[20px] p-3 text-left ring-1 ring-inset transition active:scale-[.98] ${g.live ? 'ring-red-400/45 shadow-[0_14px_34px_-18px_rgba(248,113,113,.65)]' : 'ring-white/[.09]'}`}
      style={meet(glowOf(one), glowOf(two))}>
      <span className="flex items-center gap-1.5">
        <span className={`num inline-flex min-w-0 flex-1 items-center gap-1.5 text-[11px] font-bold leading-none ${g.live ? 'text-red-200' : 'text-slate-300'}`}>{g.live && <LiveDot />}{g.label}</span>
        {corner}
      </span>
      <span className="mt-2 block space-y-1.5">
        {([[one, two], [two, one]] as const).map(([t, o]) => (
          <span key={t.abbr} className={`flex items-center gap-2 ${loses(g, t, o) ? 'opacity-55' : ''}`}>
            <Mark t={t} size={26} />
            <span className="min-w-0 flex-1 text-[15px] font-bold leading-none text-white">{t.abbr}</span>
            {t.score != null && <span className="font-display text-[24px] font-extrabold leading-none text-white"><Tick n={t.score} digits={0} /></span>}
          </span>
        ))}
      </span>
      {g.live && <span className="mt-2.5 block"><Bar gone={g.gone} /></span>}
      {foot && <span className="mt-2 flex items-center gap-1 text-[10px] font-semibold leading-none">{foot}</span>}
    </button>
  );
}

// without `onOpen` it is the score over a page about that game, and nothing to press
export function ScoreLine({ g, onOpen, under, title }: { g: Bout; onOpen?: () => void; under?: ReactNode; title?: string }) {
  const [one, two] = inOrder(g), Box = onOpen ? 'button' : 'div';
  const side = (t: Side, o: Side, flip: boolean) => (
    <span className={`flex min-w-0 items-center gap-2 ${flip ? 'flex-row-reverse text-right' : ''} ${loses(g, t, o) ? 'opacity-55' : ''}`}>
      <Mark t={t} size={38} />
      <span className="min-w-0 flex-1 text-[15px] font-bold leading-none text-white">{t.abbr}</span>
      {t.score != null && <span className="font-display text-[30px] font-extrabold leading-none text-white"><Tick n={t.score} digits={0} /></span>}
    </span>
  );
  return (
    <Box {...(onOpen ? { type: 'button' as const, onClick: onOpen } : {})} title={title} data-game={g.id}
      className={`relative grid w-full grid-cols-[minmax(0,1fr)_84px_minmax(0,1fr)] items-center gap-2 overflow-hidden rounded-[20px] px-3 py-3 text-left ring-1 ring-inset transition ${onOpen ? 'active:scale-[.99]' : ''} ${g.live ? 'ring-red-400/40' : 'ring-white/[.09]'}`}
      style={meet(glowOf(one), glowOf(two), 52)}>
      {side(one, two, false)}
      <span className="flex min-w-0 flex-col items-center gap-1.5 text-center">
        <span className={`num inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] font-bold leading-none ${g.live ? 'text-red-200' : 'text-slate-200'}`}>{g.live && <LiveDot />}{g.label}</span>
        {g.live && <span className="block w-full px-1"><Bar gone={g.gone} /></span>}
        {under}
      </span>
      {side(two, one, true)}
    </Box>
  );
}
