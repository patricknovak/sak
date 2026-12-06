// Every place a picked player can go, in one sheet that rises from the foot of the screen: no scroll down the roster to
// find the slot, and no guessing which slots are open. Each place says who is there now, whether he plays, what the
// move does (a swap, or someone to the bench) and what it is worth in expected points on the day, the best first.
// Tapping an empty starting slot opens the same sheet the other way round: everyone who can fill it.
// My Team works out the places (its own move rules) and makes the move; this only draws them.
import { useState, type ReactNode } from 'react';
import { ChevronDown, Lock } from 'lucide-react';
import type { Player } from '../../lib/types';
import { Headshot, Sheet } from '../ui';
import { fmt1, SlotPill } from './bits';

export type MoveOption = {
  key: string;
  slot: string;           // the pill on the row: the place he'd go, or (filling a slot) where the candidate is now
  who?: Player;           // the player on the row: who is there now, or the candidate
  title: string;          // his name, or "Open C slot", "To the bench"
  note?: string | null;   // his game, or why not ("no game", "out")
  tone?: 'good' | 'bad' | null;
  result?: string | null; // what else happens: "Hyman to the bench"
  gain: number | null;    // expected points on the day, against the lineup as it stands (null: IR, not counted)
  pick: () => void;
};
export type MoveGroup = { title: string; options: MoveOption[]; more?: MoveOption[]; moreLabel?: string };

function OptionRow({ o, best, busy }: { o: MoveOption; best: boolean; busy: boolean }) {
  const g = o.gain;
  return (
    <button type="button" disabled={busy} onClick={o.pick}
      className={`flex w-full items-center gap-2.5 rounded-2xl px-2.5 py-2 text-left ring-1 transition active:scale-[.985] disabled:opacity-50 ${best ? 'bg-gold/[.13] ring-gold/55' : 'bg-white/[.04] ring-white/[.08] hover:ring-white/20'}`}>
      <SlotPill slot={o.slot} />
      {o.who ? <Headshot p={o.who} size={32} /> : <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-dashed border-white/25 text-sm text-white/40">+</span>}
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span className="break-words text-sm font-semibold leading-tight text-white">{o.title}</span>
          {best && <span className="rounded-full bg-gold px-1.5 py-px text-[9px] font-black uppercase tracking-wider text-[#0b1220]">Best</span>}
        </span>
        {(o.note || o.result) && (
          <span className="mt-0.5 block text-[11px] leading-snug">
            {o.note && <span className={o.tone === 'bad' ? 'text-amber-300' : o.tone === 'good' ? 'text-emerald-300' : 'text-mute'}>{o.note}</span>}
            {o.note && o.result && <span className="text-mute"> · </span>}
            {o.result && <span className="text-slate-300">{o.result}</span>}
          </span>
        )}
      </span>
      <span className="shrink-0 text-right">
        {g == null ? <span className="text-[11px] text-mute">IR</span>
          : <span className={`num block text-sm font-black ${g > 0.05 ? 'text-emerald-300' : g < -0.05 ? 'text-red-300/80' : 'text-slate-400'}`}>{g > 0.05 ? '+' : g < -0.05 ? '−' : '±'}{fmt1(Math.abs(g))}</span>}
        {g != null && <span className="block text-[9px] font-semibold uppercase tracking-wider text-mute">exp</span>}
      </span>
    </button>
  );
}

export function MoveSheet({ open, onClose, title, head, groups, locked, empty, busy, day, foot }: {
  open: boolean; onClose: () => void; title: string; head?: ReactNode; groups: MoveGroup[];
  locked?: string | null; empty?: string; busy: boolean; day: string; foot?: string;
}) {
  const [more, setMore] = useState<string | null>(null);
  const all = groups.flatMap((g) => [...g.options, ...(more === g.title ? g.more ?? [] : [])]);
  // the one move worth the most, marked; only when it gains something
  // (the first in the order shown, so a tie goes to the place listed first)
  const top = all.reduce<MoveOption | null>((b, o) => (o.gain != null && (!b || o.gain > b.gain! + 0.05) ? o : b), null);
  const bestKey = top && top.gain! > 0.05 ? top.key : null;
  const none = groups.every((g) => !g.options.length && !g.more?.length);
  return (
    <Sheet open={open} onClose={() => { setMore(null); onClose(); }} title={title}>
      {head}
      {none && <div className="rounded-2xl bg-white/[.04] p-3 text-sm text-mute">{empty ?? 'No move is open right now.'}</div>}
      <div className="space-y-3.5">
        {groups.filter((g) => g.options.length || g.more?.length).map((g) => (
          <div key={g.title}>
            <div className="mb-1.5 px-1 text-[10px] font-black uppercase tracking-[.18em] text-gold">{g.title}</div>
            <div className="space-y-1.5">
              {g.options.map((o) => <OptionRow key={o.key} o={o} best={o.key === bestKey} busy={busy} />)}
              {more === g.title && g.more?.map((o) => <OptionRow key={o.key} o={o} best={o.key === bestKey} busy={busy} />)}
            </div>
            {!!g.more?.length && more !== g.title && (
              <button type="button" onClick={() => setMore(g.title)} className="mt-1.5 flex w-full items-center justify-center gap-1 rounded-xl py-2 text-xs font-semibold text-sky-300 hover:bg-white/[.04]">
                <ChevronDown className="h-3.5 w-3.5" /> {g.moreLabel ?? `${g.more.length} more`}
              </button>
            )}
          </div>
        ))}
      </div>
      {locked && <div className="mt-3 flex items-start gap-2 rounded-xl bg-white/[.04] px-3 py-2 text-[11px] leading-snug text-mute"><Lock className="mt-px h-3.5 w-3.5 shrink-0" /><span>{locked}</span></div>}
      <div className="mt-3 px-1 text-[10px] leading-snug text-mute">Points are expected points {day}, against your lineup as it stands.{foot ? ` ${foot}` : ''}</div>
    </Sheet>
  );
}
