// The fan zone's small pieces (24 October 2026): a section head, filter chips, a share bar, a record line, a club's mark.
// Drawn in the club's colour through the page's --club variables.
import { type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { NhlLogo } from '../ui';
import { Crest, CrestShadow } from '../Crest';
import { clubLogosShown } from '../../lib/features';
import { ShareIcon } from './FanShare';

// each league's own mark, for its board (ESPN's, drawn for a dark ground and a light one)
const LEAGUE_MARK: Record<string, [string, string]> = {
  nfl: ['https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png', 'https://a.espncdn.com/i/teamlogos/leagues/500-dark/nfl.png'],
  nba: ['https://a.espncdn.com/i/teamlogos/leagues/500/nba.png', 'https://a.espncdn.com/i/teamlogos/leagues/500-dark/nba.png'],
  epl: ['https://a.espncdn.com/i/leaguelogos/soccer/500/23.png', 'https://a.espncdn.com/i/leaguelogos/soccer/500-dark/23.png'],
};
// a club's mark in any league: the NHL's from its own feed, the rest from ESPN's (`light` for a white tile), and a crest
// of ours when there is no logo or where clubLogosShown says no (Crest). A soccer crest is found by the club's `name`.
export function ClubMark({ league, code, logo, name, size = 26, light, className }: { league: string; code: string; logo?: string | null; name?: string | null; size?: number; light?: boolean; className?: string }) {
  if (league === 'nhl') return <NhlLogo abbr={code} size={size} light={light} className={className} />;
  const club = { name: name ?? code, short: code, logo: null };
  if (size >= 120 && !clubLogosShown()) return className ? <CrestShadow c={club} sport={league} className={className} /> : <span className="inline-block" style={{ width: size, height: size }}><CrestShadow c={club} sport={league} className="h-full w-full" /></span>;
  const board = code === league.toUpperCase() ? LEAGUE_MARK[league] : null;
  return <Crest c={{ ...club, logo: (board ? board[light ? 0 : 1] : logo) ?? null }} sport={league} size={size} className={className} light={light} />;
}
// the same on a white tile, which a logo is drawn for; our own crest needs no tile and fills the room itself. `box` is
// how big the tile is, `tile` how it looks
export function ClubPlate({ box, tile = 'rounded-2xl', ...mark }: { league: string; code: string; logo?: string | null; name?: string | null; size: number; box: string; tile?: string }) {
  if (!clubLogosShown()) return <ClubMark {...mark} size={Math.max(28, mark.size)} className={`shrink-0 ${box}`} />;
  return <span className={`grid shrink-0 place-items-center bg-white/95 ${box} ${tile}`}><ClubMark {...mark} light /></span>;
}

// the four figures in a zone's hero: there from the first drawing with their names on, each filled in where it stands, so
// nothing under them moves when the club's numbers come (28 December 2026, docs/DEVELOPMENT.md §9.152)
export function HeroTiles({ tiles, color }: { tiles: readonly (readonly [name: string, figure: string | null, line: string])[]; color: string }) {
  return (
    <div className="relative mt-4 grid grid-cols-2 gap-2 min-[480px]:grid-cols-4">
      {tiles.map(([k, v, sub], i) => (
        <div key={k} className="min-w-0 rounded-2xl bg-black/30 px-2 py-2 ring-1 ring-white/10">
          <div className="label leading-tight">{k}</div>
          <div className={`font-display font-extrabold leading-tight text-white ${i < 2 ? 'text-[clamp(22px,calc(7*var(--vw)),30px)]' : 'text-[clamp(16px,calc(5*var(--vw)),22px)]'}`} style={i < 2 ? { color } : undefined}>{v ?? <Waiting className="w-14" />}</div>
          <div className="text-[10px] leading-tight text-mute">{sub || '\u00a0'}</div>
        </div>
      ))}
    </div>
  );
}
// words still on their way, as tall as the line they stand in
export const Waiting = ({ className = '' }: { className?: string }) => <span aria-hidden className={`skeleton inline-block h-[.72em] max-w-full rounded-md! align-baseline ${className}`} />;

export function Head({ id, title, sub, right, share }: { id: string; title: string; sub?: string; right?: ReactNode; share?: { url: string; title: string; text: string } }) {
  return (
    <div id={`fz-${id}`} className="scroll-mt-bar px-1">
      <div className="flex items-end gap-2">
        <h2 className="h-display flex min-w-0 flex-1 items-center gap-2 text-xl text-white"><span className="h-5 w-1 shrink-0 rounded-full" style={{ background: 'var(--club)' }} />{title}</h2>
        {right}
        {share && <ShareIcon url={share.url} title={share.title} text={share.text} />}
      </div>
      {sub && <p className="mt-0.5 text-sm text-mute">{sub}</p>}
    </div>
  );
}

// The way to another club's zone: a small button with the device's own list behind it. A select on its own writes out the
// club it is on, which the title beside it has just said and needs the room for.
// `low` is for a header of small buttons; a longer list, in groups, comes as `children`.
export function ClubPicker({ value, onPick, clubs, low, children }: { value: string; onPick: (code: string) => void; clubs?: [code: string, name: string][]; low?: boolean; children?: ReactNode }) {
  return (
    <span className={`relative flex ${low ? 'h-8 pl-3 pr-2' : 'h-9 pl-3.5 pr-2.5'} shrink-0 items-center gap-1 rounded-full border border-white/15 bg-black/30 text-xs font-semibold text-white focus-within:ring-2 focus-within:ring-white/70`}>
      <span aria-hidden>Clubs</span><ChevronDown className="h-3.5 w-3.5 text-slate-300" aria-hidden />
      <select aria-label="Pick a club" value={value} onChange={(e) => onPick(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer appearance-none text-base opacity-0">
        {children}
        {clubs?.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </span>
  );
}

export function Chips<T extends string>({ items, value, onChange, label }: { items: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="scroll-x flex gap-1.5">
      {items.map(([k, v]) => (
        <button key={k} type="button" role="tab" aria-selected={value === k} onClick={() => onChange(k)}
          className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] font-semibold transition ${value === k ? '' : 'border border-white/10 bg-white/[.04] text-slate-300 hover:bg-white/[.08]'}`}
          style={value === k ? { background: 'rgb(var(--club-fill))', color: 'var(--club-ink)' } : undefined}>{v}</button>
      ))}
    </div>
  );
}

// a 0-1 share as a bar, with the league's average (or any mark) as a tick
export function ShareBar({ value, mark, tone = 'club', h = 'h-2' }: { value: number; mark?: number | null; tone?: 'club' | 'good' | 'bad' | 'plain'; h?: string }) {
  const bg = tone === 'good' ? 'rgb(52 211 153)' : tone === 'bad' ? 'rgb(248 113 113)' : tone === 'plain' ? 'rgb(148 163 184)' : 'rgb(var(--club-rgb))';
  return (
    <div className={`relative ${h} rounded-full bg-white/[.06]`}>
      <div className={`${h} rounded-full`} style={{ width: value > 0 ? `${Math.max(2, Math.min(100, value * 100))}%` : 0, background: bg }} />
      {mark != null && <span className="absolute -top-0.5 h-[calc(100%+4px)] w-0.5 rounded bg-white/70" style={{ left: `${Math.min(100, Math.max(0, mark * 100))}%` }} aria-hidden />}
    </div>
  );
}

export const recordOf = (w: number, l: number, otl?: number | null) => `${w}-${l}${otl ? `-${otl}` : otl === 0 ? '-0' : ''}`;
export const pctStr = (v: number, digits = 3) => v.toFixed(digits).replace(/^0/, '');

export function ShowMore({ open, total, shown, onClick, what = '' }: { open: boolean; total: number; shown: number; onClick: () => void; what?: string }) {
  if (total <= shown && !open) return null;
  return <button type="button" onClick={onClick} className="reach mt-2 text-sm font-semibold text-sky-300">{open ? 'Show fewer' : `Show all ${total}${what ? ` ${what}` : ''}`}</button>;
}

export function RankChip({ rank, of = 32, low }: { rank: number | null | undefined; of?: number; low?: boolean }) {
  if (rank == null) return null;
  const third = Math.round(of / 3);
  const good = low ? rank > of - third : rank <= third, bad = low ? rank <= third : rank > of - third;
  const w = `${rank}${rank % 10 === 1 && rank % 100 !== 11 ? 'st' : rank % 10 === 2 && rank % 100 !== 12 ? 'nd' : rank % 10 === 3 && rank % 100 !== 13 ? 'rd' : 'th'}`;
  return <span className={`num shrink-0 rounded-full px-1.5 py-px text-[11px] font-bold ring-1 ${good ? 'bg-emerald-500/10 text-emerald-300 ring-emerald-400/25' : bad ? 'bg-red-500/10 text-red-300 ring-red-400/25' : 'bg-white/[.05] text-slate-300 ring-white/10'}`}>{w}</span>;
}
