// The Sports centre (#/sports, 6 December 2026, Patrick: "make a sports centre for all other sports such that in the app
// you don't have to go to another app to see scores and news and information for other sports"). Every league the
// pools engine can read from ESPN's public feeds, in one place: "My sports" puts today's games of every league a member
// follows on one board, live first, with all their headlines underneath; a league's own page has its scores day by day,
// its news, its table, its injury report and its leaders (SportDesk, the same desk the pool centres use). Every number
// says how old it is and a tap on Refresh reads the source again, past the edge's copy. Headlines open on the publisher.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ExternalLink, Globe2, Plus, Star, Tv } from 'lucide-react';
import { PageHeader, Sheet } from '../components/ui';
import { Fresh, ago } from '../components/Fresh';
import { CentreTabs, SportDesk, deskTabs, type DeskTab } from '../components/SportDesk';
import { onRefresh, useNow } from '../lib/store';
import { hub } from '../lib/nhlhub';
import {
  SPORTS_LEAGUES, etDate, leagueByKey, shiftDate, useFeed, useFollowed,
  type ScoreDay, type ScoreGame, type Side, type SportsLeague,
} from '../lib/sports';

const time = (iso: string | null) => iso ? new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';

// ── A club's line on a score card
function Row({ s, other, state, showLines }: { s: Side | null; other: Side | null; state: ScoreGame['state']; showLines?: boolean }) {
  if (!s) return null;
  const lost = state === 'post' && other?.winner && !s.winner;
  return (
    <div className={`flex items-center gap-2.5 ${lost ? 'opacity-55' : ''}`}>
      {s.logo ? <img src={s.logo} alt="" className="h-7 w-7 shrink-0 object-contain" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
        : <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/[.08] text-[10px] font-black text-white">{s.abbrev ?? '?'}</span>}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-1.5">
          {s.rank && <span className="num text-[10px] font-bold text-mute">{s.rank}</span>}
          <span className="break-words font-bold leading-tight text-white">{s.short ?? s.name}</span>
          {s.record && <span className="num shrink-0 text-[11px] text-mute">{s.record}</span>}
        </div>
      </div>
      {showLines && s.lines.length > 0 && <span className="num hidden gap-2 text-[11px] text-mute min-[400px]:flex">{s.lines.slice(0, 9).map((l, i) => <span key={i} className="w-4 text-center">{l}</span>)}</span>}
      <span className={`num w-9 shrink-0 text-right text-xl font-black ${s.winner ? 'text-white' : 'text-slate-200'}`}>{state === 'pre' ? '' : s.score ?? ''}{state === 'post' && s.winner && <span className="ml-0.5 text-[10px] text-gold">◀</span>}</span>
    </div>
  );
}

// ── One game: who, the score, the clock; a tap opens the line score, the top performers, the venue and the link out
function GameCard({ g, league }: { g: ScoreGame; league?: SportsLeague }) {
  const [open, setOpen] = useState(false);
  const live = g.state === 'in';
  const head = g.postponed ? (g.detail ?? 'Postponed') : g.state === 'pre' ? time(g.at) : g.detail ?? (live ? 'Live' : 'Final');
  const periods = Math.max(g.home?.lines.length ?? 0, g.away?.lines.length ?? 0);
  return (
    <div className={`card overflow-hidden ${live ? 'ring-1 ring-red-400/30' : ''}`}>
      <button type="button" onClick={() => setOpen((o) => !o)} className="block w-full p-3 text-left active:bg-white/[.02]">
        <div className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
          {league && <span className="shrink-0 text-mute">{league.mark} {league.short}</span>}
          <span className={`shrink-0 ${live ? 'text-red-300' : g.postponed ? 'text-amber-300' : g.state === 'post' ? 'text-mute' : 'text-gold'}`}>{live && <span className="mr-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-red-400 align-middle" />}{head}</span>
          {g.tv.length > 0 && <span className="ml-auto inline-flex min-w-0 items-center gap-1 truncate normal-case tracking-normal text-mute"><Tv size={11} className="shrink-0" />{g.tv.join(' · ')}</span>}
        </div>
        <div className="space-y-1.5">
          <Row s={g.away} other={g.home} state={g.state} />
          <Row s={g.home} other={g.away} state={g.state} />
        </div>
        {(g.situation && live) || g.note ? (
          <div className="mt-2 space-y-0.5 text-[11px]">
            {live && g.situation && <div className="font-semibold text-red-200">{g.situation}</div>}
            {g.note && <div className="text-mute">{g.note}</div>}
          </div>
        ) : null}
        <div className="mt-1 flex justify-center text-mute"><ChevronDown size={14} className={`transition ${open ? 'rotate-180' : ''}`} /></div>
      </button>
      {open && (
        <div className="space-y-3 border-t border-white/[.06] bg-white/[.02] p-3 text-xs">
          {periods > 0 && (
            <div className="scroll-x">
              <table className="num w-full min-w-[260px]">
                <thead><tr className="text-[10px] text-mute"><th className="text-left font-semibold" />{Array.from({ length: periods }, (_, i) => <th key={i} className="w-7 font-semibold">{i + 1}</th>)}<th className="w-8 font-bold text-white">T</th></tr></thead>
                <tbody>
                  {[g.away, g.home].map((s, k) => s && (
                    <tr key={k} className="text-slate-300"><td className="py-0.5 text-left font-bold text-white">{s.abbrev ?? s.short}</td>{Array.from({ length: periods }, (_, i) => <td key={i} className="text-center">{s.lines[i] ?? ''}</td>)}<td className="text-center font-black text-white">{s.score ?? ''}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {(g.away?.star || g.home?.star) && (
            <div className="space-y-1">
              <div className="text-[10px] font-black uppercase tracking-[.16em] text-mute">Top performers</div>
              {[g.away, g.home].map((s, k) => s?.star && <div key={k} className="flex gap-2"><span className="w-10 shrink-0 font-bold text-mute">{s.abbrev}</span><span className="font-semibold text-white">{s.star.name}</span><span className="text-slate-300">{s.star.line}</span></div>)}
            </div>
          )}
          <div className="space-y-0.5 text-mute">
            {g.state === 'pre' && g.at && <div>{new Date(g.at).toLocaleString([], { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} your time</div>}
            {g.venue && <div>{g.venue}{g.city ? `, ${g.city}` : ''}</div>}
            {g.odds && (g.odds.line || g.odds.total) && <div>Line: {[g.odds.line, g.odds.total ? `over/under ${g.odds.total}` : null].filter(Boolean).join(', ')}</div>}
            {g.tv.length > 0 && <div>On TV in the US: {g.tv.join(', ')}</div>}
          </div>
          {g.link && <a href={g.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-bold text-gold">Full game on ESPN <ExternalLink size={12} /></a>}
        </div>
      )}
    </div>
  );
}

// live first, then what's next by start time, then the finals
const order = (a: ScoreGame, b: ScoreGame) => {
  const r = (g: ScoreGame) => g.state === 'in' ? 0 : g.state === 'pre' && !g.postponed ? 1 : 2;
  return r(a) - r(b) || (r(a) === 2 ? (b.at ?? '').localeCompare(a.at ?? '') : (a.at ?? '').localeCompare(b.at ?? ''));
};

const dayName = (d: string, today: string) => d === today ? 'Today' : d === shiftDate(today, -1) ? 'Yesterday' : d === shiftDate(today, 1) ? 'Tomorrow'
  : new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

// ── A league's scores, day by day
function LeagueScores({ league }: { league: SportsLeague }) {
  const now = useNow(60_000);
  const today = etDate(now);
  const [day, setDay] = useState(today);
  const isToday = day === today;
  // ESPN's "now" is the sports day as it stands (a game past midnight stays on the night it started)
  const [every, setEvery] = useState(300_000);
  const feed = useFeed<ScoreDay>('sport-scores', { sport: league.path, date: isToday ? 'now' : day }, every);
  const games = useMemo(() => [...(feed.data?.games ?? [])].sort(order), [feed.data]);
  const live = games.some((g) => g.state === 'in');
  useEffect(() => { setEvery(live ? 30_000 : isToday ? 120_000 : 0); }, [live, isToday]);
  const strip = [-3, -2, -1, 0, 1, 2, 3].map((n) => shiftDate(day, n));
  // the season's game days, when ESPN lists them: the arrows skip to the next day with games
  const cal = feed.data?.calendar ?? [];
  const jump = (dir: 1 | -1) => {
    const next = dir === 1 ? cal.find((d) => d > day) : [...cal].reverse().find((d) => d < day);
    setDay(next ?? shiftDate(day, dir * 7));
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-1">
        <button type="button" onClick={() => jump(-1)} className="grid h-9 w-8 shrink-0 place-items-center rounded-full bg-white/[.04] text-white" aria-label="Earlier"><ChevronLeft size={16} /></button>
        <div className="scroll-x flex flex-1 gap-1">
          {strip.map((d) => (
            <button key={d} type="button" onClick={() => setDay(d)} ref={d === day ? (el) => el?.scrollIntoView({ inline: 'center', block: 'nearest' }) : undefined}
              className={`shrink-0 rounded-full px-3 py-2 text-xs font-bold ${d === day ? 'bg-white text-[#0b1220]' : 'bg-white/[.04] text-white/75'} ${cal.length && !cal.includes(d) && d !== today ? 'opacity-50' : ''}`}>{dayName(d, today)}</button>
          ))}
        </div>
        <button type="button" onClick={() => jump(1)} className="grid h-9 w-8 shrink-0 place-items-center rounded-full bg-white/[.04] text-white" aria-label="Later"><ChevronRight size={16} /></button>
      </div>
      <Fresh at={feed.at} busy={feed.busy} live={live} stale={feed.stale} every={every || 21_600_000} onRefresh={feed.refresh} />
      {feed.err && !feed.data ? <div className="rounded-xl border border-amber-400/20 bg-amber-500/10 p-3 text-sm text-amber-100">The scores didn’t load: {feed.err}. Try Refresh.</div>
        : !feed.data ? <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-white/[.04]" />)}</div>
        : !games.length ? (
          <div className="card p-6 text-center text-sm text-mute">
            <CalendarDays className="mx-auto mb-2 text-mute" size={22} />
            No {league.name} games {isToday ? 'today' : `on ${dayName(day, today).toLowerCase()}`}.
            {cal.length > 0 && <button type="button" onClick={() => jump(1)} className="mt-3 block w-full font-bold text-gold">Next game day →</button>}
          </div>
        ) : <div className="grid gap-2 sm:grid-cols-2">{games.map((g) => <GameCard key={g.id} g={g} />)}</div>}
    </div>
  );
}

// ── My sports: today's games of every league followed, on one board, then all their headlines
function useMany(leagues: SportsLeague[]) {
  const [boards, setBoards] = useState<Map<string, ScoreDay | null>>(new Map());
  const [at, setAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const keys = leagues.map((l) => l.key).join(',');
  const load = async (direct = false) => {
    setBusy(true);
    const got = await Promise.all(leagues.map((l) => hub<ScoreDay>('sport-scores', { sport: l.path, date: 'now' }, { direct }).then((d) => [l.key, Array.isArray(d?.games) ? d : null] as const, () => [l.key, null] as const)));
    setBoards(new Map(got));
    // the oldest of them is how old the board is
    const ats = got.map(([, d]) => d?.at ? new Date(d.at).getTime() : null).filter((x): x is number => x != null);
    setAt(ats.length ? Math.min(...ats) : Date.now());
    setStale(got.some(([, d]) => d?.stale) || got.some(([, d]) => d == null));
    setBusy(false);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setBoards(new Map()); setAt(null); load(); }, [keys]);
  // pull to update reads every board again, past the edge's copy
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => onRefresh(() => { latest.current(true); }), []);
  const live = [...boards.values()].some((d) => d?.games.some((g) => g.state === 'in'));
  const every = live ? 30_000 : 180_000;
  useEffect(() => {
    const i = setInterval(() => { if (document.visibilityState === 'visible') load(); }, every);
    return () => clearInterval(i);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [every, keys]);
  return { boards, at, busy, stale, live, every, refresh: () => load(true) };
}

interface Story { id: string; headline: string; blurb: string | null; image: string | null; link: string | null; at: string | null; premium: boolean; tags: string[] }
function MyHeadlines({ leagues }: { leagues: SportsLeague[] }) {
  const [items, setItems] = useState<(Story & { league: SportsLeague })[] | null>(null);
  const [n, setN] = useState(12);
  const now = useNow(60_000);
  const keys = leagues.map((l) => l.key).join(',');
  useEffect(() => {
    let on = true;
    setItems(null);
    Promise.all(leagues.map((l) => hub<{ items: Story[] }>('sport-news', { sport: l.path }).then((d) => (d?.items ?? []).map((s) => ({ ...s, league: l })), () => [])))
      .then((all) => {
        if (!on) return;
        // newest first, one story once even when two leagues carry it, and no league crowding the others out at the top
        const seen = new Set<string>();
        const flat = all.flat().filter((s) => !seen.has(s.headline) && seen.add(s.headline));
        flat.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
        setItems(flat);
      });
    return () => { on = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys]);
  if (!items) return <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-white/[.04]" />)}</div>;
  if (!items.length) return <div className="card p-6 text-center text-sm text-mute">No headlines right now.</div>;
  return (
    <div className="space-y-2">
      {items.slice(0, n).map((s, i) => (
        <a key={s.league.key + s.id} href={s.link ?? undefined} target="_blank" rel="noreferrer" className={`card flex overflow-hidden transition active:scale-[.99] ${i === 0 ? 'flex-col' : 'items-stretch'}`}>
          {s.image && <img src={s.image} alt="" className={i === 0 ? 'aspect-video w-full object-cover' : 'w-24 shrink-0 object-cover'} loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
          <div className="flex min-w-0 flex-1 flex-col gap-1 p-3">
            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-mute"><span className="text-white/80">{s.league.mark} {s.league.short}</span><span>{s.at ? ago(new Date(s.at).getTime(), now) : ''}</span>{s.premium && <span className="rounded bg-white/10 px-1 text-[9px] text-slate-200">ESPN+</span>}</div>
            <div className={`font-semibold leading-snug text-white ${i === 0 ? 'text-lg' : 'text-sm'}`}>{s.headline}</div>
            {i === 0 && s.blurb && s.blurb !== s.headline && <div className="line-clamp-3 text-xs text-slate-400">{s.blurb}</div>}
          </div>
        </a>
      ))}
      {items.length > n && <button type="button" onClick={() => setN(n + 12)} className="btn-ghost w-full">More headlines</button>}
      <p className="px-1 text-[11px] text-mute">Headlines from ESPN, refreshed every ten minutes. <ExternalLink size={10} className="inline" /> Each opens the full story on ESPN.</p>
    </div>
  );
}

function MySports({ leagues, onPick }: { leagues: SportsLeague[]; onPick: () => void }) {
  const m = useMany(leagues);
  const all = leagues.flatMap((l) => (m.boards.get(l.key)?.games ?? []).map((g) => ({ g, l })));
  const liveNow = all.filter((x) => x.g.state === 'in');
  const loaded = m.at != null;
  if (!leagues.length) return (
    <div className="card p-6 text-center">
      <Star className="mx-auto mb-2 text-gold" size={22} />
      <div className="font-bold text-white">Pick the leagues you follow</div>
      <div className="mt-1 text-sm text-mute">Their games and headlines come together here.</div>
      <button type="button" onClick={onPick} className="btn-primary mt-4">Choose leagues</button>
    </div>
  );
  return (
    <div className="space-y-5">
      <Fresh at={m.at} busy={m.busy} live={liveNow.length > 0} stale={m.stale} every={m.every} onRefresh={m.refresh} />
      {liveNow.length > 0 && (
        <section className="space-y-2">
          <h2 className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[.16em] text-red-300"><span className="h-2 w-2 animate-pulse rounded-full bg-red-400" />Live now · {liveNow.length}</h2>
          <div className="grid gap-2 sm:grid-cols-2">{liveNow.map(({ g, l }) => <GameCard key={l.key + g.id} g={g} league={l} />)}</div>
        </section>
      )}
      <section className="space-y-3">
        <h2 className="text-[11px] font-black uppercase tracking-[.16em] text-mute">Today</h2>
        {!loaded ? <div className="space-y-2">{[0, 1].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-white/[.04]" />)}</div> : leagues.map((l) => {
          const b = m.boards.get(l.key);
          const rest = (b?.games ?? []).filter((g) => g.state !== 'in').sort(order);
          const liveN = (b?.games ?? []).length - rest.length;
          return (
            <div key={l.key} className="space-y-2">
              <Link to={`/sports/${l.key}`} className="flex items-center gap-2 px-1">
                <span className="text-base">{l.mark}</span><span className="font-bold text-white">{l.name}</span>
                <span className="text-[11px] text-mute">{b == null ? 'didn’t load' : !b.games.length ? 'no games today' : `${b.games.length} game${b.games.length === 1 ? '' : 's'}${liveN ? `, ${liveN} live` : ''}`}</span>
                <ChevronRight size={14} className="ml-auto text-mute" />
              </Link>
              {rest.length > 0 && <div className="grid gap-2 sm:grid-cols-2">{rest.slice(0, 4).map((g) => <GameCard key={g.id} g={g} />)}</div>}
              {rest.length > 4 && <Link to={`/sports/${l.key}`} className="block px-1 text-xs font-bold text-gold">All {b!.games.length} {l.short} games →</Link>}
            </div>
          );
        })}
      </section>
      <section className="space-y-2">
        <h2 className="text-[11px] font-black uppercase tracking-[.16em] text-mute">Your headlines</h2>
        <MyHeadlines leagues={leagues} />
      </section>
    </div>
  );
}

// ── Choosing the leagues to follow
function PickLeagues({ open, onClose, list, toggle }: { open: boolean; onClose: () => void; list: string[]; toggle: (k: string) => void }) {
  const groups = [...new Set(SPORTS_LEAGUES.map((l) => l.group))];
  return (
    <Sheet open={open} onClose={onClose} title="Leagues you follow">
      <div className="space-y-4">
        <p className="text-sm text-mute">Their games and headlines come together on My sports. Kept on this phone.</p>
        {groups.map((g) => (
          <div key={g} className="space-y-1.5">
            <div className="text-[10px] font-black uppercase tracking-[.16em] text-mute">{g}</div>
            <div className="flex flex-wrap gap-1.5">
              {SPORTS_LEAGUES.filter((l) => l.group === g).map((l) => {
                const on = list.includes(l.key);
                return <button key={l.key} type="button" onClick={() => toggle(l.key)} className={`rounded-full px-3 py-2 text-sm font-bold ring-1 ${on ? 'bg-gold text-[#0b1220] ring-gold' : 'bg-white/[.04] text-white/80 ring-white/10'}`}>{on ? '✓ ' : ''}{l.mark} {l.name}</button>;
              })}
            </div>
          </div>
        ))}
        <button type="button" onClick={onClose} className="btn-primary w-full">Done</button>
      </div>
    </Sheet>
  );
}

type Tab = 'scores' | DeskTab;
export default function Sports() {
  const { league: key } = useParams();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const league = leagueByKey(key);
  const { list, toggle } = useFollowed();
  const [picking, setPicking] = useState(false);
  const followed = SPORTS_LEAGUES.filter((l) => list.includes(l.key));
  // the chips: My sports, the leagues followed, then every other league
  const chips = [...followed, ...SPORTS_LEAGUES.filter((l) => !list.includes(l.key))];
  const tabs = league ? ([['scores', 'Scores', CalendarDays], ...deskTabs(league.path, { standings: league.standings })] as [Tab, string, typeof Tv][]) : [];
  const tab = (tabs.find(([k]) => k === sp.get('tab'))?.[0] ?? 'scores') as Tab;
  const chip = (on: boolean) => `inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold ring-1 transition ${on ? 'bg-gold text-[#0b1220] ring-gold' : 'bg-white/[.04] text-white/80 ring-white/10'}`;
  return (
    <div className="space-y-4">
      <PageHeader icon={<Globe2 size={22} className="text-gold" />} title="Sports centre" sub="Scores, news and tables for every league you follow, without leaving the app" />
      <div className="scroll-x -mx-1 flex gap-1.5 px-1">
        <Link to="/sports" className={chip(!league)}><Star size={13} /> My sports</Link>
        {chips.map((l) => <Link key={l.key} to={`/sports/${l.key}`} className={chip(league?.key === l.key)} ref={league?.key === l.key ? (el) => el?.scrollIntoView({ inline: 'nearest', block: 'nearest' }) : undefined}>{l.mark} {l.short}{list.includes(l.key) && league?.key !== l.key ? <span className="h-1.5 w-1.5 rounded-full bg-gold" /> : null}</Link>)}
        <button type="button" onClick={() => setPicking(true)} className={chip(false)}><Plus size={13} /> Follow</button>
      </div>
      {!league ? <MySports leagues={followed} onPick={() => setPicking(true)} /> : (
        <>
          <div className="flex items-center gap-2">
            <h2 className="flex-1 text-lg font-black text-white">{league.mark} {league.name}</h2>
            <button type="button" onClick={() => toggle(league.key)} className={`chip inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold ring-1 ${list.includes(league.key) ? 'bg-gold/15 text-gold ring-gold/40' : 'bg-white/[.04] text-white/80 ring-white/10'}`}>
              <Star size={12} className={list.includes(league.key) ? 'fill-current' : ''} /> {list.includes(league.key) ? 'Following' : 'Follow'}
            </button>
          </div>
          {league.key === 'nhl' && (
            <button type="button" onClick={() => nav('/nhl')} className="card flex w-full items-center gap-3 p-3 text-left">
              <span className="text-2xl">🏒</span>
              <span className="min-w-0 flex-1"><span className="block font-bold text-white">NHL centre</span><span className="block text-xs text-mute">Every game live from the NHL itself, your league’s players in it, box scores, insiders and where to watch</span></span>
              <ChevronRight size={16} className="text-mute" />
            </button>
          )}
          <CentreTabs tab={tab} setTab={(t) => setSp(t === 'scores' ? {} : { tab: t }, { replace: true })} tabs={tabs} />
          {tab === 'scores' ? <LeagueScores key={league.key} league={league} /> : <SportDesk key={league.key + tab} tab={tab} sport={league.path} />}
        </>
      )}
      <PickLeagues open={picking} onClose={() => setPicking(false)} list={list} toggle={toggle} />
    </div>
  );
}
