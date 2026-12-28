import { ago } from '../lib/format';
import type { NewsEntry } from '../lib/aboutPlayer';
import { Ico, lead } from './Ico';

// one timeline per player (usePlayerNews in src/lib/aboutPlayer.ts): ESPN headlines that mention him, plus his NHL team moves
// (trades, call-ups, waivers) and injury-report changes as the site picks them up
const ICON = { team: '🔁', injury: '🩹', lineup: '📋' } as const;

export function NewsLine({ e, images = false }: { e: NewsEntry; images?: boolean }) {
  if (e.kind === 'headline') {
    const n = e.item;
    return (
      <a href={n.url ?? '#'} target="_blank" rel="noreferrer" className="card flex gap-3 p-3">
        {images && n.image && <img src={n.image} alt="" loading="lazy" className="h-16 w-24 shrink-0 rounded-lg object-cover" />}
        <div className="min-w-0"><div className="text-sm font-semibold leading-snug">{n.headline}</div>
          {n.description && <div className="mt-0.5 line-clamp-2 text-xs text-slate-400">{n.description}</div>}
          <div className="mt-1 text-[11px] text-mute">{n.published ? ago(n.published) : ''} · ESPN</div></div>
      </a>
    );
  }
  return (
    <div className="card flex items-start gap-3 p-3">
      <span className="text-lg leading-none">{lead(ICON[e.kind])}</span>
      <div className="min-w-0"><div className="text-sm font-semibold leading-snug">{e.item.body}</div>
        <div className="mt-1 text-[11px] text-mute">{ago(e.item.at)} · {e.kind === 'team' ? 'NHL roster' : e.kind === 'lineup' ? 'Game day' : 'Injury report'}</div></div>
    </div>
  );
}

export function PlayerNewsList({ items, failed, name, images }: { items: NewsEntry[] | null; failed?: boolean; name: string; images?: boolean }) {
  if (items === null) return failed ? <div className="card p-4 text-sm text-mute">His news can’t be read right now. Try again in a few minutes.</div> : <div className="py-6 text-center text-sm text-mute">Loading news…</div>;
  if (!items.length) return <div className="card p-4 text-sm text-mute">No recent news, trades or injury updates for {name}.</div>;
  return <div className="space-y-2">{items.map((e) => <NewsLine key={`${e.kind}-${e.kind === 'headline' ? e.item.id : e.item.id}`} e={e} images={images} />)}</div>;
}

// the most recent item from the last two weeks, for the top of a player's overview; `hurt`: his injury report is on the same
// page and says what the injury's own line would
export function LatestNews({ items, hurt, onMore }: { items: NewsEntry[] | null; hurt?: boolean; onMore: () => void }) {
  const e = items?.find((x) => !(hurt && x.kind === 'injury'));
  if (!e || Date.now() - new Date(e.at).getTime() > 14 * 86400000) return null;
  const text = e.kind === 'headline' ? e.item.headline : e.item.body;
  return (
    <button onClick={onMore} className="mt-3 flex w-full items-start gap-2 rounded-xl border border-sky-900/60 bg-sky-950/30 p-2.5 text-left text-sm">
      <span><Ico e={e.kind === 'headline' ? '📰' : ICON[e.kind]} /></span>
      <span className="min-w-0 flex-1"><span className="font-semibold">{text}</span> <span className="text-[11px] text-mute">· {ago(e.at)}</span></span>
      {items!.length > 1 && <span className="shrink-0 text-xs text-sky-300">+{items!.length - 1} more</span>}
    </button>
  );
}
