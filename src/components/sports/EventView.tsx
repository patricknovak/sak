// The sports that aren't two teams and a score (docs/DEVELOPMENT.md §9.143): a golf leaderboard, a race weekend session
// by session, a tennis draw's matches, a fight card; then what's coming up. EventTile is the same in one card for My sports.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useHolding } from '../Held';
import { CalendarDays, ChevronRight, ExternalLink, MapPin } from 'lucide-react';
import { Fresh } from '../Fresh';
import { slides } from '../ui';
import { useNow } from '../../lib/store';
import { useFeed, type EventDay, type EventPart, type Match, type SportEvent, type SportsLeague } from '../../lib/sports';
import { Bones, Heading, Trouble, hide, time } from './GameCard';
import { Ico } from '../Ico';

const isEventDay = (d: EventDay) => Array.isArray(d?.events);
const Flag = ({ src }: { src: string | null }) => (src ? <img src={src} alt="" className="h-4 w-4 shrink-0 rounded-sm object-contain" loading="lazy" onError={hide} /> : null);
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : '');
const span = (a: string | null, b: string | null) => {
  const f = (x: string) => new Date(x).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return !a ? '' : b && f(a) !== f(b) ? `${f(a)} to ${f(b)}` : f(a);
};

function MatchRow({ m }: { m: Match }) {
  const sides = [m.a, m.b];
  return (
    <div className="px-3 py-2.5">
      <div className="mb-1 flex flex-wrap gap-x-2 text-[10px] font-bold uppercase tracking-wider text-mute">{m.title && <span>{m.title}</span>}<span className={m.state === 'in' ? 'text-red-300' : m.state === 'pre' ? 'text-gold' : ''}>{m.state === 'pre' && m.at ? `${day(m.at)}, ${time(m.at)}` : m.detail}</span></div>
      {sides.map((s, i) => (
        <div key={i} className={`flex items-center gap-2 py-0.5 ${m.state === 'post' && !s.winner && sides[1 - i].winner ? 'opacity-55' : ''}`}>
          <Flag src={s.flag} /><span className="min-w-0 flex-1 text-sm font-semibold text-white">{s.name}{s.record && <span className="num ml-1.5 text-[11px] font-normal text-mute">{s.record}</span>}{s.winner && <span className="ml-1.5 text-[10px] text-gold">◀</span>}</span>
          {s.lines.map((x, k) => <span key={k} className="num fits-4 text-center text-sm font-bold text-slate-200">{x}</span>)}
        </div>
      ))}
    </div>
  );
}

function Part({ p }: { p: EventPart }) {
  const [all, setAll] = useState(false);
  if (p.matches.length) return <div className="card divide-y divide-white/[.05]">{p.matches.slice(0, all ? 99 : 14).map((m) => <MatchRow key={m.id} m={m} />)}{p.matches.length > 14 && !all && <button type="button" onClick={() => setAll(true)} className="w-full py-2.5 text-xs font-bold text-gold">All {p.matches.length} matches</button>}</div>;
  if (!p.rows.length) return <div className="card p-4 text-center text-sm text-mute">{p.at ? `${day(p.at)}, ${time(p.at)}` : 'Not started yet.'}</div>;
  return (
    <div className="card overflow-hidden">
      <div {...slides('The standings of the field')} className="scroll-x">
        <table className="num w-full text-sm">
          {p.cols.length > 0 && <thead><tr className="text-[10px] uppercase text-mute"><th className="w-10 py-1.5 pl-3 text-left font-semibold">Pos</th><th className="text-left font-semibold">Player</th><th className="px-2 text-right font-bold text-white">Score</th>{p.cols.map((c) => <th key={c} className="px-1.5 text-right font-semibold">{c}</th>)}</tr></thead>}
          <tbody>{p.rows.slice(0, all ? 200 : 20).map((r, i) => (
            <tr key={i} className="border-t border-white/[.04]">
              <td className="w-10 py-2 pl-3 text-left text-xs font-bold text-mute">{r.pos}</td>
              <td className="py-2 pr-2"><span className="flex items-center gap-2"><Flag src={r.flag} /><span className="font-semibold text-white">{r.name}{r.winner && <> <Ico e="🏆" /></>}{r.sub && <span className="block text-[11px] font-normal text-mute">{r.sub}</span>}</span></span></td>
              {(p.cols.length > 0 || r.value) && <td className={`px-2 text-right font-black ${/^-/.test(r.value ?? '') ? 'text-emerald-300' : 'text-white'}`}>{r.value}</td>}
              {p.cols.map((_, k) => <td key={k} className="px-1.5 text-right text-xs text-slate-300">{r.cells[k] ?? ''}</td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
      {p.rows.length > 20 && !all && <button type="button" onClick={() => setAll(true)} className="w-full border-t border-white/[.06] py-2.5 text-xs font-bold text-gold">The whole field</button>}
    </div>
  );
}

// the part to open on: the one on now, else the last one finished, else the first to come
const opening = (parts: EventPart[]) => { const on = parts.findIndex((p) => p.state === 'in'); if (on >= 0) return on; const done = parts.map((p) => p.state === 'post').lastIndexOf(true); return Math.max(0, done); };
function Event({ e }: { e: SportEvent }) {
  const [pick, setPick] = useState<number | null>(null);
  const at = Math.min(pick ?? opening(e.parts), Math.max(0, e.parts.length - 1));
  return (
    <section className="space-y-3">
      <div className={`card-hero p-4 ${e.state === 'in' ? 'ring-1 ring-red-400/30' : ''}`}>
        <div className={`text-[10px] font-black uppercase tracking-[.16em] ${e.state === 'in' ? 'text-red-300' : 'text-gold'}`}>{e.state === 'in' ? 'On now' : e.state === 'pre' ? 'Next' : 'Final'} · {span(e.at, e.end)}</div>
        <h3 className="text-balance text-xl font-black leading-tight text-white">{e.name}</h3>
        {e.detail && e.state !== 'pre' && <div className="text-sm text-slate-200">{e.detail}</div>}
        {(e.venue || e.city) && <div className="mt-1 flex items-center gap-1 text-xs text-mute"><MapPin size={12} />{[e.venue, e.city].filter(Boolean).join(', ')}</div>}
        {e.tv.length > 0 && <div className="text-xs text-mute">On TV in the US: {e.tv.join(', ')}</div>}
        {e.link && <a href={e.link} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-gold">More on ESPN <ExternalLink size={11} /></a>}
      </div>
      {e.parts.length > 1 && <div className="scroll-x flex gap-1.5">{e.parts.map((p, i) => <button key={i} type="button" onClick={() => setPick(i)} aria-pressed={i === at} className={`shrink-0 rounded-full px-3 py-2 text-xs font-bold ${i === at ? 'bg-white text-[#0b1220]' : 'bg-white/[.04] text-white/75'}`}>{p.state === 'in' && <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-red-400 align-middle" />}{p.title}</button>)}</div>}
      {e.parts[at] && <Part key={at} p={e.parts[at]} />}
    </section>
  );
}

export function EventBoard({ league: l }: { league: SportsLeague }) {
  const [every, setEvery] = useState(300_000);
  const feed = useFeed<EventDay>('sport-event', { sport: l.path, date: 'now' }, every, isEventDay);
  const live = !!feed.data?.events.some((e) => e.parts.some((p) => p.state === 'in'));
  const want = live ? 60_000 : 300_000;
  if (want !== every) setEvery(want);
  const now = useNow(60_000);
  const seen = new Set((feed.data?.events ?? []).map((e) => e.name));
  const ahead = (feed.data?.calendar ?? []).filter((c) => new Date(c.at).getTime() > now && !seen.has(c.name)).slice(0, 6);
  return (
    <div className="space-y-5">
      <Fresh at={feed.at} busy={feed.busy} live={live} stale={feed.stale} err={!!feed.err} every={every} onRefresh={feed.refresh} />
      {!feed.data ? feed.err ? <Trouble what="This" /> : <Bones n={4} h="h-14" /> : (
        <>
          {feed.data.events.map((e) => <Event key={e.id} e={e} />)}
          {!feed.data.events.length && <div className="card p-6 text-center text-sm text-mute"><CalendarDays className="mx-auto mb-2" size={22} />Nothing on this week.</div>}
          {ahead.length > 0 && <section className="space-y-2"><Heading>Coming up</Heading><div className="card divide-y divide-white/[.05]">{ahead.map((c) => <div key={c.name + c.at} className="flex items-baseline gap-3 px-3 py-2.5 text-sm"><span className="num fits-28 shrink-0 text-xs text-gold">{span(c.at, c.end)}</span><span className="font-semibold text-white">{c.name}</span></div>)}</div></section>}
        </>
      )}
    </div>
  );
}

// on My sports: the event and its top three, or its first matches
export function EventTile({ l }: { l: SportsLeague }) {
  const { data, err } = useFeed<EventDay>('sport-event', { sport: l.path, date: 'now' }, 300_000, isEventDay);
  useHolding(!data && !err);
  const e = data?.events[0];
  const p = e?.parts[opening(e.parts)];
  return (
    <Link to={`/sports/${l.key}`} className={`card block space-y-2 p-3 ${e?.state === 'in' ? 'ring-1 ring-red-400/30' : ''}`}>
      <div className="flex items-center gap-2"><Ico e={l.mark} size={17} /><span className="font-bold text-white">{l.name}</span><ChevronRight size={14} className="ml-auto text-mute" /></div>
      {!e ? <div className="text-xs text-mute">{data ? 'Nothing on this week' : err ? 'Didn’t load' : 'Loading…'}</div> : (
        <>
          <div className="text-sm font-semibold text-white">{e.name}<span className={`block text-[11px] font-bold ${e.state === 'in' ? 'text-red-300' : 'text-mute'}`}>{e.state === 'pre' ? span(e.at, e.end) : [p && e.parts.length > 1 ? p.title : null, p?.detail ?? e.detail].filter(Boolean).join(' · ')}</span></div>
          {p && p.rows.slice(0, 3).map((r, i) => <div key={i} className="num flex items-center gap-2 text-xs"><span className="w-6 text-mute">{r.pos}</span><Flag src={r.flag} /><span className="min-w-0 flex-1 font-semibold text-slate-200">{r.name}</span><b className="text-white">{r.value}</b></div>)}
          {p && p.matches.slice(0, 2).map((m) => <div key={m.id} className="text-xs text-slate-300">{m.a.name} v {m.b.name}</div>)}
        </>
      )}
    </Link>
  );
}
