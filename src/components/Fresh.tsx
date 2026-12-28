// How old a feed's numbers are, said plainly, with a Refresh that reads the source again (the Sports centre and every
// sport's desk). Green while it's as fresh as it should be, a red pulse while games are on, amber once it's older than it
// should be or the server said the source was down and this is its last good copy. `err`: the last read didn't come back.
import { RefreshCw } from 'lucide-react';
import { useWhenBack } from '../lib/back';
import { useNow } from '../lib/store';

export const ago = (t: number | null, now: number) => {
  if (!t) return '';
  const s = Math.max(0, Math.round((now - t) / 1000));
  return s < 45 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

export function Fresh({ at, busy, live, stale, err, every, onRefresh, source = 'ESPN' }: { at: number | null; busy: boolean; live?: boolean; stale?: boolean; err?: boolean; every: number; onRefresh: () => void; source?: string }) {
  const now = useNow(15_000);
  useWhenBack(!!err, onRefresh);
  const old = stale || err || (at != null && now - at > every * 3 + 60_000);
  const dot = old ? 'bg-amber-400' : live ? 'bg-red-400' : 'bg-emerald-400';
  return (
    <div className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] ring-1 ${old ? 'bg-amber-500/10 text-amber-100 ring-amber-400/25' : 'bg-white/[.03] text-mute ring-white/[.08]'}`}>
      <span className="relative flex h-2 w-2 shrink-0">{live && !old && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />}<span className={`relative inline-flex h-2 w-2 rounded-full ${dot}`} /></span>
      <span className="min-w-0 flex-1">
        {at == null ? (err && !busy ? `Couldn’t reach ${source}` : 'Loading…') : <>{old ? 'May be out of date · ' : live ? 'Live · ' : ''}Updated {ago(at, now)} · {source}</>}
      </span>
      <button type="button" onClick={onRefresh} disabled={busy} className="chip -my-1 inline-flex shrink-0 items-center gap-1 rounded-full bg-white/[.06] px-2.5 py-1 font-bold text-white disabled:opacity-60">
        <RefreshCw size={12} className={busy ? 'animate-spin' : ''} /> {busy ? 'Updating' : 'Refresh'}
      </button>
    </div>
  );
}

