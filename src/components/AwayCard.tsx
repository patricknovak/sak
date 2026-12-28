// "While you were away" (docs/DEVELOPMENT.md §9.103): a GM back after a couple of days is told what moved, each line
// opening the page it's about. Worked out on the phone from what the league already keeps; no model writes it.
import { ChevronRight, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAway, usePoolAway } from '../lib/away';
import type { Standing } from '../lib/away';
import type { AwayLine } from '../lib/awayCalc';
import type { PoolMarket, PoolPosition } from '../lib/pool';
import { useLeague } from '../lib/store';
import { lead } from './Ico';

export function AwayCard() {
  const { kind, me } = useLeague();
  const { story, close } = useAway(kind !== 'predict' && !!me);
  return story ? <AwayView story={story} close={close} foot="From the lineups, the standings, the injury report and the chat since you were last here on this device." /> : null;
}

// a prediction pool's: told from what the pool's home already has (the questions, the member's calls, the table)
export function PoolAwayCard({ markets, positions, place }: { markets: PoolMarket[] | null; positions: PoolPosition[]; place: Standing | null | undefined }) {
  const { story, close } = usePoolAway(markets, positions, place);
  return story ? <AwayView story={story} close={close} foot="From the questions, your calls, the table and the chat since you were last here on this device." /> : null;
}

function AwayView({ story, close, foot }: { story: { span: string; lines: AwayLine[] }; close: () => void; foot: string }) {
  return (
    <section className="card overflow-hidden p-0" aria-label="While you were away" style={{ background: 'linear-gradient(135deg, rgb(var(--gold-rgb)/.12), rgba(15,23,41,.82) 55%)' }}>
      <div className="flex items-center gap-2 px-3.5 pb-1 pt-3">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-bold uppercase tracking-[.16em] text-gold">Last here {story.span} ago</div>
          <h2 className="font-display text-lg font-bold leading-tight text-white">While you were away</h2>
        </div>
        <button type="button" onClick={close} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/[.06] text-mute transition hover:text-white active:scale-95"><X size={16} /></button>
      </div>
      <ul className="divide-y divide-white/[.06]">
        {story.lines.map((l) => {
          const body = (
            <>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-white/[.06] text-lg" aria-hidden>{lead(l.icon)}</span>
              <span className="min-w-0 flex-1 break-words text-sm leading-snug text-slate-200">{l.text}</span>
              {l.link && <ChevronRight size={16} className="shrink-0 text-mute" aria-hidden />}
            </>
          );
          return <li key={l.key}>{l.link ? <Link to={l.link} className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-white/[.03]">{body}</Link> : <div className="flex items-center gap-3 px-3.5 py-2.5">{body}</div>}</li>;
        })}
      </ul>
      <div className="flex items-center gap-3 border-t border-white/[.06] px-3.5 py-2.5">
        <p className="min-w-0 flex-1 text-xs leading-snug text-mute">{foot}</p>
        <button type="button" onClick={close} className="btn-ghost btn-sm shrink-0">Got it</button>
      </div>
    </section>
  );
}
