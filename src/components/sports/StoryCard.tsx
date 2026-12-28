// A headline. A game's own story opens that game's page here; everything else opens on ESPN, whose story it is.
import { Link } from 'react-router-dom';
import { ExternalLink, Play } from 'lucide-react';
import { ago } from '../Fresh';
import { SPORTS_LEAGUES, type Story } from '../../lib/sports';
import { hide } from './GameCard';
import { Ico, lead as drawn } from '../Ico';

export const leagueOf = (path: string) => SPORTS_LEAGUES.find((l) => l.path === path) ?? null;
export function StoryCard({ s, lead, badge, now, path }: { s: Story; lead?: boolean; badge?: string; now: number; path: string }) {
  const l = leagueOf(path);
  const inside = l && s.game ? `/sports/${l.key}/game/${s.game}` : null;
  const cls = `card flex overflow-hidden transition active:scale-[.99] ${lead ? 'flex-col sm:flex-row lg:flex-col' : 'items-stretch'}`;
  const body = (
    <>
      {/* the picture's place is there from the first, the sport's mark in it until the picture comes, and for good when it can't be had */}
      {s.image && (
        <span className={`relative grid shrink-0 place-items-center overflow-hidden bg-white/[.04] text-mute ${lead ? 'aspect-video w-full text-5xl sm:w-1/2 lg:w-full' : 'w-24 text-3xl'}`}>
          <span className="opacity-50" aria-hidden><Ico e={l?.mark ?? '📰'} /></span>
          <img src={s.image} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" onError={hide} />
        </span>
      )}
      <div className={`flex min-w-0 flex-1 flex-col gap-1 p-3 ${lead ? 'sm:justify-center sm:p-4 lg:justify-start lg:p-3' : ''}`}>
        <div className="flex flex-wrap items-center gap-x-2 text-[10px] font-bold uppercase tracking-wider text-mute">
          {badge && <span className="inline-flex items-center gap-1 text-white/80">{drawn(badge)}</span>}
          <span>{s.at ? ago(new Date(s.at).getTime(), now) : ''}</span>
          {s.video && <span className="inline-flex items-center gap-0.5 text-slate-200"><Play size={9} className="fill-current" />Video</span>}
          {s.premium && <span className="rounded bg-white/10 px-1 text-[9px] text-slate-200">ESPN+</span>}
          {inside ? <span className="ml-auto text-gold">Game page</span> : <ExternalLink size={10} className="ml-auto" aria-label="Opens on ESPN" />}
        </div>
        <div className={`font-semibold leading-snug text-white ${lead ? 'text-lg' : 'text-sm'}`}>{s.headline}</div>
        {s.blurb && s.blurb !== s.headline && <div className={`text-xs text-slate-400 ${lead ? 'line-clamp-3' : 'line-clamp-2'}`}>{s.blurb}</div>}
      </div>
    </>
  );
  return inside ? <Link to={inside} className={cls}>{body}</Link> : <a href={s.link ?? undefined} target="_blank" rel="noreferrer" className={cls}>{body}</a>;
}
