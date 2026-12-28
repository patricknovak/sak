// Sit or start (the Lineup page): with every starting slot filled and players on the bench, which ones should play
// tonight. Two parts: the swaps worth making (a benched player with a game who is expected to outscore a starter he
// can replace, with the reasons and a one-tap swap), and a head-to-head comparison of any two of the team's players,
// tonight and over the week, on the numbers a GM decides with. Expected points are the lineup kit's: projected points per
// game times the chance he plays (src/lib/lineupKit.ts).
import { useMemo, useState } from 'react';
import { ArrowLeftRight, ChevronDown, Scale } from 'lucide-react';
import { useLeague } from '../lib/store';
import { fmtPts } from '../lib/format';
import { slotOk } from '../lib/lineup';
import { hurt, isStart, type Kit, type Row } from '../lib/lineupKit';
import { clash } from './GameTile';
import { GameLine, SlotPill, fmt1 } from './lineup/bits';
import { PlayerTag } from './PlayerCard';
import { Headshot } from './ui';
import type { Slot } from '../lib/types';

export interface Swap { start: Row; sit: Row | null; slot: Slot; gain: number; why: string[] }

const STATUS: Record<string, string> = { backup: 'backup goalie tonight', out: 'out tonight', scratched: 'scratched tonight', gtd: 'a game-time call' };

// fantasy points a game over a window, or null without a sample
function perGameIn(w: { gp: number; fpts: number } | undefined) { return w && w.gp > 0 ? w.fpts / w.gp : null; }

export function useSitStart(kit: Kit, roster: Row[], locked: (r: Row) => boolean, slotOk: (r: Row, s: Slot) => boolean, empty: Slot[] = []) {
  const { gameStatus, windows } = useLeague();
  const d = kit.today;
  return useMemo(() => {
    const exp = (x: Row) => (kit.gameFor(x.p.nhl_team, d) && !['out', 'scratched'].includes(gameStatus(x.p.id)?.status ?? '') ? kit.expPts(x.p) : 0);
    const starters = roster.filter((x) => isStart(x.r.slot) && !locked(x));
    const bench = roster.filter((x) => x.r.slot === 'BN' && !locked(x) && !hurt(x.p) && kit.gameFor(x.p.nhl_team, d));
    // every pairing worth a look, the biggest gains first, each player used once
    const pairs: Swap[] = [];
    for (const b of bench) for (const s of starters) {
      if (!slotOk(b, s.r.slot as Slot)) continue;
      const gain = exp(b) - exp(s);
      if (gain < 0.3) continue;
      const why: string[] = [];
      const sg = kit.gameFor(s.p.nhl_team, d);
      const st = gameStatus(s.p.id)?.status;
      if (!sg) why.push(`${s.p.last_name ?? s.p.name} has no game tonight`);
      else if (st && STATUS[st]) why.push(`${s.p.last_name ?? s.p.name} is ${STATUS[st]}`);
      const bf = perGameIn(windows.get(b.p.id)?.['14']), sf = perGameIn(windows.get(s.p.id)?.['14']);
      if (bf != null && sf != null && bf > sf) why.push(`${fmt1(bf)} FP a game over 14 days against ${fmt1(sf)}`);
      if (sg && kit.chance(b.p) > kit.chance(s.p) + 0.1) why.push(`more likely to dress (${Math.round(kit.chance(b.p) * 100)}% against ${Math.round(kit.chance(s.p) * 100)}%)`);
      if (!why.length) why.push(`${fmt1(kit.perGame(b.p))} projected a game against ${fmt1(kit.perGame(s.p))}`);
      pairs.push({ start: b, sit: s, slot: s.r.slot as Slot, gain, why });
    }
    // an empty starting slot: any benched player with a game who fits it
    for (const b of bench) for (const slot of new Set(empty)) {
      if (!slotOk(b, slot) || exp(b) < 0.3) continue;
      pairs.push({ start: b, sit: null, slot, gain: exp(b), why: [`the ${slot} slot is empty tonight`] });
    }
    pairs.sort((a, b) => b.gain - a.gain);
    const used = new Set<number>();
    const picks: Swap[] = [];
    const filled = new Map<string, number>();
    for (const x of pairs) {
      if (used.has(x.start.p.id) || (x.sit && used.has(x.sit.p.id))) continue;
      if (!x.sit && (filled.get(x.slot) ?? 0) >= empty.filter((e) => e === x.slot).length) continue;
      used.add(x.start.p.id); if (x.sit) used.add(x.sit.p.id); else filled.set(x.slot, (filled.get(x.slot) ?? 0) + 1);
      picks.push(x);
    }
    return { swaps: picks, exp };
  }, [kit, roster, locked, slotOk, gameStatus, windows, d, empty.join()]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function SitStart({ kit, roster, swaps, exp, weekGames, mine, busy, onSwap, onInfo }: {
  kit: Kit; roster: Row[]; swaps: Swap[]; exp: (x: Row) => number; weekGames: (nhl: string | null) => number; mine: boolean; busy: boolean;
  onSwap: (s: Swap) => void; onInfo: (id: number) => void;
}) {
  const choices = roster.filter((x) => x.r.slot !== 'IR').sort((a, b) => a.p.name.localeCompare(b.p.name));
  // It opens on the first swap worth making. With none, on whoever would come off the bench first (one who plays tonight, then
  // the better one), or with an empty bench the weakest starter, against the weakest starter whose place he could take. Worked
  // out each time, so it settles once tonight's games have loaded; a pick of the GM's own stays while that player is his.
  const order = (() => {
    if (swaps[0]?.sit) return [swaps[0].start, swaps[0].sit, ...choices];
    const free = (x: Row) => Number(!kit.lockedOn(x.p, kit.today)), plays = (x: Row) => Number(!!kit.gameFor(x.p.nhl_team, kit.today));
    const bench = choices.filter((x) => x.r.slot === 'BN').sort((a, b) => plays(b) - plays(a) || free(b) - free(a) || exp(b) - exp(a) || kit.perGame(b.p) - kit.perGame(a.p));
    const weak = choices.filter((x) => isStart(x.r.slot)).sort((a, b) => free(b) - free(a) || exp(a) - exp(b) || kit.perGame(a.p) - kit.perGame(b.p));
    const one = bench[0] ?? weak[0], rival = weak.find((x) => x !== one && slotOk(one.p, x.r.slot as Slot));
    return [one, rival, ...weak, ...bench].filter((x): x is Row => !!x);
  })();
  const [picked, setPair] = useState<[number | null, number | null]>([null, null]);
  const own = picked.map((id) => choices.find((x) => x.p.id === id));
  const a = own[0] ?? order.find((x) => x.p.id !== own[1]?.p.id);
  const b = own[1] ?? order.find((x) => x.p.id !== a?.p.id);

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center gap-3 border-b border-white/[.06] px-4 py-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gold/15 text-gold"><ArrowLeftRight className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-white">Sit or start</div>
          <div className="text-[11px] text-mute">{swaps.length ? `${swaps.length} swap${swaps.length > 1 ? 's' : ''} worth making tonight` : 'Your lineup already starts the best of who plays tonight'}</div>
        </div>
      </div>
      {swaps.length > 0 && (
        <div className="divide-y divide-white/[.05]">
          {swaps.map((s) => (
            <div key={s.start.p.id} className="space-y-2 px-4 py-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-200">Start</span>
                <PlayerTag p={s.start.p} className="font-semibold text-white" />
                {s.sit ? <>
                  <span className="text-mute">for</span>
                  <span className="rounded-md bg-white/[.07] px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-300">Sit</span>
                  <PlayerTag p={s.sit.p} className="font-semibold text-slate-200" />
                </> : <span className="text-mute">in the empty <SlotPill slot={s.slot} size="sm" /> slot</span>}
                <span className="num ml-auto rounded-full bg-gold/15 px-2 py-0.5 text-xs font-bold text-gold">+{fmt1(s.gain)} exp</span>
              </div>
              <ul className="space-y-0.5 text-[11px] text-slate-300">{s.why.map((w, i) => <li key={i}>• {w}</li>)}</ul>
              <div className="flex flex-wrap gap-2">
                {mine && <button className="btn-gold px-3 py-1.5 text-xs" disabled={busy} onClick={() => onSwap(s)}>{s.sit ? 'Swap them' : 'Start him'}</button>}
                {s.sit && <button className="btn-ghost px-3 py-1.5 text-xs" onClick={() => setPair([s.start.p.id, s.sit!.p.id])}><Scale className="mr-1 inline h-3.5 w-3.5" />Compare</button>}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* head to head: any two of the team's players */}
      <div className="border-t border-white/[.06] bg-black/10 px-4 py-3">
        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[.14em] text-mute"><Scale className="h-3.5 w-3.5" /> Compare two players</div>
        <HeadToHead kit={kit} a={a} b={b} choices={choices} exp={exp} weekGames={weekGames} onInfo={onInfo}
          onPick={(i, id) => setPair(i === 0 ? [id, b?.p.id ?? null] : [a?.p.id ?? null, id])} />
      </div>
    </div>
  );
}

// One of the two: his face, his name and tonight's game, all of it a tap to his card, over the way to put somebody else in
// his place. The list is the phone's own, laid unseen over a small button: as a box of its own it cut the name of whoever
// was picked, on every phone there is.
function Corner({ x, kit, which, best, choices, onPick, onInfo }: { x: Row | undefined; kit: Kit; which: 'First' | 'Second'; best: boolean; choices: Row[]; onPick: (id: number | null) => void; onInfo: (id: number) => void }) {
  const { gameStatus } = useLeague();
  const st = x && gameStatus(x.p.id)?.status;
  const word = (st && STATUS[st]) || x?.p.injury_status;
  return (
    <div className="flex min-w-0 flex-col items-center gap-2 text-center">
      {x ? (
        <button type="button" onClick={() => onInfo(x.p.id)} className="flex w-full min-w-0 flex-1 flex-col items-center gap-1.5">
          <span className={`rounded-full ${best ? 'ring-[3px] ring-gold' : ''}`}><Headshot p={x.p} size={60} /></span>
          <span className="max-w-full break-words text-sm font-bold leading-tight text-white">{x.p.name}</span>
          <span className="flex max-w-full justify-center [&_.text-mute]:text-slate-200"><GameLine p={x.p} g={kit.gameFor(x.p.nhl_team, kit.today)} /></span>
          {word && <span className="text-[11px] leading-tight text-amber-200">{word}</span>}
        </button>
      ) : <span aria-hidden className="flex flex-1"><span className="grid h-[60px] w-[60px] place-items-center rounded-full border-2 border-dashed border-white/25 font-display text-2xl font-extrabold text-mute">?</span></span>}
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {x && <SlotPill slot={x.r.slot} size="sm" />}
        <span className="relative inline-flex h-8 items-center gap-1 rounded-full border border-white/20 bg-black/35 pl-3 pr-2 text-xs font-semibold text-white focus-within:ring-2 focus-within:ring-white/70">
          <span aria-hidden>{x ? 'Change' : 'Pick a player'}</span><ChevronDown className="h-3.5 w-3.5 text-slate-300" aria-hidden />
          <select aria-label={`${which} player`} value={x?.p.id ?? ''} onChange={(e) => onPick(Number(e.target.value) || null)} className="absolute inset-0 h-full w-full cursor-pointer appearance-none text-base opacity-0">
            {!x && <option value="">Pick a player</option>}
            {choices.map((c) => <option key={c.p.id} value={c.p.id}>{c.p.name} · {c.r.slot}</option>)}
          </select>
        </span>
      </div>
    </div>
  );
}

function HeadToHead({ kit, a, b, choices, exp, weekGames, onPick, onInfo }: {
  kit: Kit; a: Row | undefined; b: Row | undefined; choices: Row[]; exp: (x: Row) => number; weekGames: (nhl: string | null) => number;
  onPick: (side: 0 | 1, id: number | null) => void; onInfo: (id: number) => void;
}) {
  const { windows, season } = useLeague();
  const both = a && b && a.p.id !== b.p.id ? [a, b] as const : null;
  const week = (x: Row) => weekGames(x.p.nhl_team) * kit.perGame(x.p) * kit.chance(x.p);
  const fpg = (k: string) => (x: Row) => perGameIn(windows.get(x.p.id)?.[k]);
  // what the two are weighed on: each side's value, the better one lit
  const rows: { label: string; of: (x: Row) => number | null; fmt?: (n: number) => string }[] = [
    { label: 'Expected tonight', of: exp },
    { label: 'Expected this week', of: week },
    { label: 'Games left this week', of: (x) => weekGames(x.p.nhl_team), fmt: String },
    { label: 'Chance he plays', of: (x) => kit.chance(x.p), fmt: (n) => `${Math.round(n * 100)}%` },
    { label: 'Projected a game', of: (x) => kit.perGame(x.p) },
    { label: 'FP a game, 7 days', of: fpg('7') },
    { label: 'FP a game, 14 days', of: fpg('14') },
    { label: 'FP a game, 30 days', of: fpg('30') },
    { label: 'FP a game, season', of: (x) => perGameIn(season.get(x.p.id)) },
  ];
  const tonight = !!both?.some((x) => kit.gameFor(x.p.nhl_team, kit.today));
  const worth = tonight ? exp : week, basis = tonight ? 'tonight' : 'this week';
  const margin = both ? worth(both[0]) - worth(both[1]) : 0;
  const lead = both && Math.abs(margin) >= 0.25 ? both[margin > 0 ? 0 : 1] : null;
  return (
    <div className="space-y-2">
      <div className="relative grid grid-cols-2 gap-4 rounded-[20px] px-3 py-3.5 ring-1 ring-inset ring-white/10" style={clash(a?.p.nhl_team ?? '', b?.p.nhl_team ?? '')}>
        <Corner x={a} kit={kit} which="First" best={!!lead && lead === a} choices={choices.filter((c) => c.p.id !== b?.p.id)} onPick={(id) => onPick(0, id)} onInfo={onInfo} />
        <Corner x={b} kit={kit} which="Second" best={!!lead && lead === b} choices={choices.filter((c) => c.p.id !== a?.p.id)} onPick={(id) => onPick(1, id)} onInfo={onInfo} />
        <span className="absolute left-1/2 top-11 -translate-x-1/2 -translate-y-1/2 font-display text-lg font-extrabold text-slate-300">vs</span>
      </div>
      {!both ? <p className="px-1 text-xs text-mute">Pick two of your players to see who should play.</p> : <>
        <div className={`rounded-2xl px-3 py-2.5 text-sm ${lead ? 'bg-gold/10 text-white ring-1 ring-gold/30' : 'bg-white/[.05] text-slate-200'}`}>
          {lead ? <><b className="text-gold">Start {lead.p.name}</b> {basis}: {fmt1(Math.abs(margin))} more expected points.</>
            : <>Too close to call {basis}: {fmt1(Math.abs(margin))} expected points between them. Go with the hotter hand or the better matchup.</>}
        </div>
        <div className="divide-y divide-white/[.05] overflow-hidden rounded-2xl bg-white/[.02] ring-1 ring-white/[.07]">
          {rows.map((r) => {
            const say = r.fmt ?? ((n: number) => fmtPts(n, 1));
            const v = both.map(r.of), [one, two] = v, most = Math.max(one ?? 0, two ?? 0);
            const better = one != null && two != null && one !== two ? (one > two ? 0 : 1) : null;
            const figure = (i: 0 | 1) => <span className={`num fits-11 text-sm font-bold ${i ? 'text-right' : ''} ${better === i ? 'text-gold' : 'text-slate-300'}`}>{v[i] == null ? '–' : say(v[i])}</span>;
            return (
              <div key={r.label} className="flex items-center gap-2 px-3 py-2">
                {figure(0)}
                <div className="min-w-0 flex-1">
                  <div className="text-center text-[11px] leading-tight text-slate-300">{r.label}</div>
                  {/* each side's own bar, from the middle out: the longer one is the better one */}
                  <div aria-hidden className="mt-1.5 flex gap-1">
                    {v.map((n, i) => (
                      <span key={i} className={`flex h-1 flex-1 rounded-full bg-white/[.07] ${i ? '' : 'justify-end'}`}>
                        <span className={`rounded-full transition-[width] duration-500 ${better === i ? 'bg-gold' : 'bg-slate-400/70'}`} style={{ width: `${most > 0 ? (Math.max(0, n ?? 0) / most) * 100 : 0}%` }} />
                      </span>
                    ))}
                  </div>
                </div>
                {figure(1)}
              </div>
            );
          })}
        </div>
        <p className="px-1 text-[11px] leading-snug text-mute">Expected = projected points a game × the chance he dresses (goalies: starts). The lit side of each line is the better one.</p>
      </>}
    </div>
  );
}
