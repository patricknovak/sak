// The desk tabs only the Sports centre has: a league's clubs (to open or follow), its polls or world rankings, and its
// trades and signings.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Crest } from '../Crest';
import { Fresh } from '../Fresh';
import { useNow } from '../../lib/store';
import { dayName, etDate, useFeed, type ClubRow, type Move, type RankRow, type SportsLeague } from '../../lib/sports';
import { Bones, Heading, Trouble } from './GameCard';
import { FollowClub } from './ClubView';

const Find = ({ q, setQ, what }: { q: string; setQ: (q: string) => void; what: string }) => <input className="input w-full" placeholder={`Find a ${what}`} aria-label={`Find a ${what}`} value={q} onChange={(e) => setQ(e.target.value)} />;

export function LeagueClubs({ league: l }: { league: SportsLeague }) {
  const feed = useFeed<{ teams: ClubRow[]; at?: string }>('sport-teams', { sport: l.path }, undefined, (d) => Array.isArray(d?.teams));
  const [q, setQ] = useState('');
  const teams = (feed.data?.teams ?? []).filter((t) => !q || `${t.name} ${t.abbrev ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  if (!feed.data) return feed.err ? <Trouble what="The clubs" /> : <Bones h="h-14" />;
  return (
    <div className="space-y-3">
      {feed.data.teams.length > 12 && <Find q={q} setQ={setQ} what="club" />}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{teams.slice(0, 60).map((t) => (
        <div key={t.id} className="card flex items-center gap-2 p-2 pl-3">
          <Link to={`/sports/${l.key}/team/${t.id}`} className="flex min-w-0 flex-1 items-center gap-2.5"><Crest c={{ name: t.name, short: t.abbrev, logo: t.logo, color: t.color }} size={30} /><span className="min-w-0 text-sm font-semibold leading-tight text-white">{t.name}</span></Link>
          <FollowClub small c={{ league: l.key, id: t.id, name: t.name, short: t.short, abbrev: t.abbrev, logo: t.logo, color: t.color }} />
        </div>
      ))}</div>
      {!teams.length && <div className="card p-6 text-center text-sm text-mute">{q ? 'No club by that name.' : 'No clubs listed right now.'}</div>}
      {teams.length > 60 && <p className="px-1 text-[11px] text-mute">Showing 60 of {teams.length}. Type a name to find the rest.</p>}
    </div>
  );
}

export function LeagueRankings({ league: l }: { league: SportsLeague }) {
  const feed = useFeed<{ lists: { name: string; rows: RankRow[] }[]; at?: string; stale?: boolean }>('sport-rankings', { sport: l.path }, undefined, (d) => Array.isArray(d?.lists));
  const [pick, setPick] = useState(0);
  if (!feed.data) return feed.err ? <Trouble what="The rankings" /> : <Bones />;
  const list = feed.data.lists[Math.min(pick, feed.data.lists.length - 1)];
  if (!list) return <div className="card p-6 text-center text-sm text-mute">No rankings out right now.</div>;
  return (
    <div className="space-y-3">
      <Fresh at={feed.at} busy={feed.busy} stale={feed.stale} every={3_600_000} onRefresh={feed.refresh} />
      {feed.data.lists.length > 1 && <div className="scroll-x flex gap-1.5">{feed.data.lists.map((x, i) => <button key={x.name + i} type="button" onClick={() => setPick(i)} aria-pressed={i === pick} className={`shrink-0 rounded-full px-3 py-2 text-xs font-bold ${i === pick ? 'bg-gold text-[#0b1220]' : 'bg-white/[.05] text-mute'}`}>{x.name}</button>)}</div>}
      <div className="card divide-y divide-white/[.05]">{list.rows.map((r, i) => {
        const moved = r.was && r.pos ? r.was - r.pos : 0;
        const body = <><span className="num w-6 shrink-0 text-right font-black text-white">{r.pos || 'C'}</span><span className={`num w-7 shrink-0 text-[11px] font-bold ${moved > 0 ? 'text-emerald-300' : moved < 0 ? 'text-red-300' : 'text-mute'}`}>{moved > 0 ? `▲${moved}` : moved < 0 ? `▼${-moved}` : ''}</span>{r.id && <Crest c={{ name: r.name, short: r.abbrev, logo: r.logo, color: r.color }} size={28} />}<span className="min-w-0 flex-1 text-sm font-semibold text-white">{r.name}</span><span className="num shrink-0 text-right text-xs text-slate-300">{r.record ?? r.points}</span></>;
        const cls = 'flex items-center gap-2 px-3 py-2';
        return r.id ? <Link key={i} to={`/sports/${l.key}/team/${r.id}`} className={cls}>{body}</Link> : <div key={i} className={cls}>{body}</div>;
      })}</div>
      <p className="px-1 text-[11px] text-mute">From ESPN. The arrows are places moved since the last list.</p>
    </div>
  );
}

export function LeagueMoves({ league: l }: { league: SportsLeague }) {
  const feed = useFeed<{ moves: Move[]; at?: string; stale?: boolean }>('sport-moves', { sport: l.path }, undefined, (d) => Array.isArray(d?.moves));
  const today = etDate(useNow(60_000));
  const [q, setQ] = useState('');
  if (!feed.data) return feed.err ? <Trouble what="The moves" /> : <Bones />;
  const list = feed.data.moves.filter((m) => !q || `${m.team} ${m.text}`.toLowerCase().includes(q.trim().toLowerCase()));
  const days = [...new Set(list.map((m) => (m.at ? etDate(new Date(m.at).getTime()) : '')))];
  return (
    <div className="space-y-4">
      <Fresh at={feed.at} busy={feed.busy} stale={feed.stale} every={1_800_000} onRefresh={feed.refresh} />
      <Find q={q} setQ={setQ} what="club or player" />
      {days.map((d) => (
        <section key={d} className="space-y-2">{d && <Heading>{dayName(d, today)}</Heading>}
          <div className="card divide-y divide-white/[.05]">{list.filter((m) => (m.at ? etDate(new Date(m.at).getTime()) : '') === d).map((m, i) => <div key={i} className="flex gap-3 px-3 py-2.5"><Crest c={{ name: m.team, short: m.abbrev, logo: m.logo, color: m.color }} size={28} /><div className="min-w-0 flex-1"><div className="text-[11px] font-bold text-mute">{m.team}</div><div className="text-sm text-slate-200">{m.text}</div></div></div>)}</div>
        </section>
      ))}
      {!list.length && <div className="card p-6 text-center text-sm text-mute">{q ? 'Nothing by that name lately.' : 'No moves lately.'}</div>}
      <p className="px-1 text-[11px] text-mute">Trades, signings and call-ups as the league files them, from ESPN.</p>
    </div>
  );
}
