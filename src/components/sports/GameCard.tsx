// One game on a Sports centre board: who, the score, the clock, and the one line that matters (soccer's scorers, the
// starting pitchers, down and distance, how it was won). A tap opens the game's own page in the app (GameView).
import { Link } from 'react-router-dom';
import { ChevronRight, Tv } from 'lucide-react';
import { Crest } from '../Crest';
import { meet } from '../GameTile';
import { Ico } from '../Ico';
import { useNow } from '../../lib/store';
import { clubIn, dayName, etDate, gameDate, glowIn, homeFirst, useClubs, type Moment, type ScoreGame, type Side, type SportsLeague } from '../../lib/sports';

// a start beside a day heading: the headings are Eastern days, so a reader for whom it's already the next day is told so
export const clock = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('en-CA') === etDate(d.getTime()) ? time(iso) : `${time(iso)} ${d.toLocaleDateString(undefined, { weekday: 'short' })}`;
};
export const time = (iso: string | null) => iso ? new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
export const Heading = ({ children, live }: { children: React.ReactNode; live?: boolean }) => (
  <h2 className={`flex items-center gap-2 text-[11px] font-black uppercase tracking-[.16em] ${live ? 'text-red-300' : 'text-mute'}`}>{live && <span className="h-2 w-2 animate-pulse rounded-full bg-red-400" />}{children}</h2>
);
export const Bones = ({ n = 3, h = 'h-24' }: { n?: number; h?: string }) => <div className="space-y-2">{Array.from({ length: n }, (_, i) => <div key={i} className={`${h} animate-pulse rounded-2xl bg-white/[.04]`} />)}</div>;
export const Trouble = ({ what }: { what: string }) => <div className="rounded-xl border border-amber-400/20 bg-amber-500/10 p-3 text-sm text-amber-100">{what} didn’t load. Try Refresh in a moment.</div>;
export const hide = (e: React.SyntheticEvent<HTMLImageElement>) => { e.currentTarget.style.display = 'none'; };

function Row({ s, other, state, mine, l }: { s: Side | null; other: Side | null; state: ScoreGame['state']; mine: boolean; l: SportsLeague }) {
  if (!s) return null;
  const lost = state === 'post' && other?.winner && !s.winner;
  return (
    <div className={`flex items-center gap-2.5 ${lost ? 'opacity-55' : ''}`}>
      <Crest c={clubIn(l, s)} size={32} />
      <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-1.5">
        {s.rank && <span className="num text-[10px] font-bold text-mute">{s.rank}</span>}
        <span className="break-words font-bold leading-tight text-white">{s.short ?? s.name}</span>
        {mine && <span className="h-1.5 w-1.5 shrink-0 self-center rounded-full bg-gold" aria-label="A club you follow" />}
        {s.record && <span className="num shrink-0 text-[11px] text-slate-300/80">{s.record}</span>}
      </div>
      {s.shootout && <span className="num shrink-0 text-[11px] text-mute">({s.shootout})</span>}
      <span className="min-w-9 shrink-0 text-right font-display text-[26px] font-extrabold leading-none text-white">{state === 'pre' ? '' : s.score ?? ''}</span>
    </div>
  );
}

// one side's scorers on a line: Haaland 23', 67' (pen)
const scorers = (list: Moment[], home: boolean) => {
  const by = new Map<string, string[]>();
  for (const m of list) if (m.home === home && m.kind !== 'red') by.set(m.who, [...(by.get(m.who) ?? []), `${m.clock}${m.kind === 'pen' ? ' (pen)' : m.kind === 'own' ? ' (own goal)' : ''}`]);
  return [...by].map(([who, at]) => `${who} ${at.join(', ')}`).join(' · ');
};

export function GameCard({ g, l, badge }: { g: ScoreGame; l: SportsLeague; badge?: boolean }) {
  const now = useNow(60_000);
  const { follows } = useClubs();
  const today = etDate(now), day = gameDate(g);
  const live = g.state === 'in';
  // a kick-off on another day says which day: "1:00 PM" alone reads as today
  const head = g.postponed ? (g.detail ?? 'Postponed') : g.state === 'pre' ? `${day && day !== today ? `${dayName(day, today)}, ` : ''}${g.tbd ? 'time to be set' : clock(g.at)}` : g.detail ?? (live ? 'Live' : 'Final');
  const [one, two] = homeFirst(l) ? [g.home, g.away] : [g.away, g.home];
  const goals = g.moments?.length ? [one, two].map((s) => [s, scorers(g.moments!, s === g.home)] as const).filter(([, t]) => t) : [];
  const starters = g.state === 'pre' && (g.away?.starter || g.home?.starter) ? `${g.away?.starter ?? 'To be named'} v ${g.home?.starter ?? 'to be named'}` : null;
  return (
    <Link to={`/sports/${l.key}/game/${g.id}`} className={`relative block overflow-hidden rounded-[20px] p-3 ring-1 ring-inset transition active:scale-[.99] ${live ? 'ring-red-400/45' : 'ring-white/[.09]'}`} style={meet(glowIn(l, one), glowIn(l, two), live ? 46 : g.state === 'post' ? 30 : 38)}>
      <div className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
        {badge && <span className="inline-flex shrink-0 items-center gap-1 text-slate-300"><Ico e={l.mark} size={13} />{l.short}</span>}
        <span className={`shrink-0 ${live ? 'text-red-300' : g.postponed ? 'text-amber-300' : g.state === 'post' ? 'text-slate-300' : 'text-gold'}`}>{live && <span className="mr-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-red-400 align-middle" />}{head}</span>
        {g.tv.length > 0 && g.state !== 'post' && <span className="ml-auto inline-flex min-w-0 items-center gap-1 normal-case tracking-normal text-slate-300"><Tv size={11} className="shrink-0" /><span className="truncate">{g.tv.join(' · ')}</span></span>}
        <ChevronRight size={13} className={`shrink-0 text-mute ${g.tv.length > 0 && g.state !== 'post' ? '' : 'ml-auto'}`} />
      </div>
      <div className="space-y-1.5">
        <Row s={one} other={two} state={g.state} mine={follows(l.key, one?.id)} l={l} />
        <Row s={two} other={one} state={g.state} mine={follows(l.key, two?.id)} l={l} />
      </div>
      <div className="mt-2 space-y-0.5 text-[11px] leading-snug empty:hidden">
        {live && g.situation && <div className="font-semibold text-red-200">{g.situation}</div>}
        {goals.map(([s, t]) => <div key={s?.id ?? s?.name} className="text-slate-200"><span className="font-bold text-slate-300/80">{s?.abbrev}</span> {t}</div>)}
        {starters && <div className="text-slate-300">{starters}</div>}
        {g.state === 'post' && g.recap && <div className="text-slate-300">{g.recap}</div>}
        {g.note && <div className="text-mute">{g.note}</div>}
      </div>
    </Link>
  );
}
