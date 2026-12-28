// The Sports centre (#/sports, 6 December 2026, Patrick: "make a sports centre for all other sports such that in the app
// you don't have to go to another app to see scores and news and information for other sports"; deepened 28 December 2026,
// docs/DEVELOPMENT.md §9.143). "My sports" puts the clubs and leagues a member follows on one board: each club's last game
// and next, what's on now, each league's day and all their headlines, the clubs' own first. A league has its scores day by
// day (football week by week), news, table or polls, clubs, injuries, leaders and moves; golf, racing, tennis and the UFC
// have their event (EventView). A game (GameView) and a club (ClubView) have pages of their own. Every view says how old
// its numbers are, and a tap on Refresh reads the source again, past the edge's copy.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRightLeft, CalendarDays, Check, ChevronLeft, ChevronRight, ExternalLink, Flag, Globe2, ListOrdered, Plus, Shield, Star, X } from 'lucide-react';
import { LoadError, PageHeader, Sheet } from '../components/ui';
import { Fresh } from '../components/Fresh';
import { Held } from '../components/Held';
import { CentreTabs, SportDesk, deskTabs, type DeskTab } from '../components/SportDesk';
import { GameCard, Heading } from '../components/sports/GameCard';
import { GameView } from '../components/sports/GameView';
import { ClubView, YourClubs } from '../components/sports/ClubView';
import { EventBoard, EventTile } from '../components/sports/EventView';
import { LeagueClubs, LeagueMoves, LeagueRankings } from '../components/sports/MoreDesk';
import { StoryCard } from '../components/sports/StoryCard';
import { onRefresh, useNow } from '../lib/store';
import { hub } from '../lib/nhlhub';
import {
  SPORTS_LEAGUES, boardDay, byDay, dayName, etDate, keepAnswer, lastAnswer, leagueByKey, shiftDate, useClubs, useFeed, useFollowed,
  type ScoreDay, type SportsLeague, type Story,
} from '../lib/sports';
import { Ico } from '../components/Ico';
import { thisDevice } from '../lib/platform';
import { useRead } from '../lib/back';

// ── A league's scores, day by day
function LeagueScores({ league }: { league: SportsLeague }) {
  const now = useNow(60_000);
  const today = etDate(now);
  // 'now' is the sports day as ESPN has it (a football week, a soccer matchday, the night a late game started); a day the
  // reader picks is that day, a football week its key from the calendar
  const [pick, setPick] = useState('now');
  const [every, setEvery] = useState(300_000);
  const feed = useFeed<ScoreDay>('sport-scores', { sport: league.path, date: pick }, every, (d) => Array.isArray(d?.games));
  const days = useMemo(() => byDay(feed.data?.games ?? [], today), [feed.data, today]);
  const live = !!feed.data?.games.some((g) => g.state === 'in');
  const isNow = pick === 'now' || pick === today;
  useEffect(() => { setEvery(live ? 30_000 : isNow ? 120_000 : 0); }, [live, isNow]);
  // the season's game days or weeks, kept while a new day loads: the strip doesn't blink out from under a thumb
  const [cal, setCal] = useState<string[]>(feed.data?.calendar ?? []);
  const [weeks, setWeeks] = useState<NonNullable<ScoreDay['weeks']>>(feed.data?.weeks ?? []);
  useEffect(() => { if (feed.data?.calendar?.length) setCal(feed.data.calendar); if (feed.data?.weeks?.length) setWeeks(feed.data.weeks); }, [feed.data]);
  const day = pick === 'now' || pick.length < 10 ? today : pick;
  const strip = [-3, -2, -1, 0, 1, 2, 3].map((n) => shiftDate(day, n));
  const goDay = (d: string) => setPick(d === today ? 'now' : d);
  // the arrows skip to the next day with games
  const jump = (dir: 1 | -1) => goDay((dir === 1 ? cal.find((d) => d > day) : [...cal].reverse().find((d) => d < day)) ?? shiftDate(day, dir * 7));
  // the week on the board: the one picked, else today's, else the next to come
  const at = pick === 'now' ? weeks.findIndex((w) => w.to >= today) : weeks.findIndex((w) => w.key === pick);
  const goWeek = (i: number) => { const w = weeks[i]; if (w) setPick(w.from <= today && w.to >= today ? 'now' : w.key); };
  const arrow = 'grid h-9 w-8 shrink-0 place-items-center rounded-full bg-white/[.04] text-white disabled:opacity-30';
  const pill = (on: boolean) => `shrink-0 rounded-full px-3 py-2 text-xs font-bold ${on ? 'bg-white text-[#0b1220]' : 'bg-white/[.04] text-white/75'}`;
  const show = (el: HTMLElement | null) => el?.scrollIntoView({ inline: 'center', block: 'nearest' });
  const near = weeks.length ? weeks.map((w, i) => ({ w, i })).slice(Math.max(0, at - 3), Math.max(0, at) + 5) : [];
  return (
    <div className="space-y-3">
      {weeks.length > 0 ? (
        <div className="flex items-center gap-1">
          <button type="button" disabled={at <= 0} onClick={() => goWeek(at - 1)} className={arrow} aria-label="Earlier"><ChevronLeft size={16} /></button>
          <div className="scroll-x flex flex-1 gap-1">{near.map(({ w, i }) => <button key={w.from} type="button" onClick={() => goWeek(i)} ref={i === at ? show : undefined} aria-pressed={i === at} className={pill(i === at)}>{w.label}</button>)}</div>
          <button type="button" disabled={at < 0 || at >= weeks.length - 1} onClick={() => goWeek(at + 1)} className={arrow} aria-label="Later"><ChevronRight size={16} /></button>
        </div>
      ) : (
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => jump(-1)} className={arrow} aria-label="Earlier"><ChevronLeft size={16} /></button>
          <div className="scroll-x flex flex-1 gap-1">
            {strip.map((d) => <button key={d} type="button" onClick={() => goDay(d)} ref={d === day ? show : undefined} aria-pressed={d === day} className={`${pill(d === day)} ${cal.length && !cal.includes(d) && d !== today ? 'opacity-70' : ''}`}>{dayName(d, today)}</button>)}
          </div>
          <button type="button" onClick={() => jump(1)} className={arrow} aria-label="Later"><ChevronRight size={16} /></button>
        </div>
      )}
      <Fresh at={feed.at} busy={feed.busy} live={live} stale={feed.stale} err={!!feed.err} every={every || 21_600_000} onRefresh={feed.refresh} />
      {feed.err && !feed.data ? <div className="rounded-xl border border-amber-400/20 bg-amber-500/10 p-3 text-sm text-amber-100">The scores didn’t load. Try Refresh in a moment.</div>
        : !feed.data ? <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-white/[.04]" />)}</div>
        : !days.length ? (
          <div className="card p-6 text-center text-sm text-mute">
            <CalendarDays className="mx-auto mb-2 text-mute" size={22} />
            No {league.name} games {weeks.length ? 'this week' : pick === 'now' ? 'today' : `on ${dayName(day, today).toLowerCase()}`}.
            {!weeks.length && cal.some((d) => d > day) && <button type="button" onClick={() => jump(1)} className="mt-3 block w-full font-bold text-gold">Next game day →</button>}
          </div>
        ) : days.map((d) => (
          <section key={d.day} className="space-y-2">
            {/* a day heading only where the board isn't simply the day picked */}
            {(days.length > 1 || d.day !== day) && <Heading>{d.day ? dayName(d.day, today) : 'Date to come'}</Heading>}
            <div className="grid gap-2 sm:grid-cols-2">{d.games.map((g) => <GameCard key={g.id} g={g} l={league} />)}</div>
          </section>
        ))}
    </div>
  );
}

// ── My sports: today's games of every league followed, on one board, then all their headlines
function useMany(leagues: SportsLeague[]) {
  const keys = leagues.map((l) => l.key).join(',');
  // opened again in the same visit: the boards as they were, while they are read again
  const had = () => lastAnswer<{ boards: Map<string, ScoreDay | null>; at: number }>('my-sports', { keys })?.d;
  const [boards, setBoards] = useState<Map<string, ScoreDay | null>>(() => had()?.boards ?? new Map());
  const [at, setAt] = useState<number | null>(() => had()?.at ?? null);
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const keysNow = useRef(keys), shown = useRef(keys);
  keysNow.current = keys;
  const load = async (direct = false) => {
    setBusy(true);
    const got = await Promise.all(leagues.map((l) => {
      const ask = { sport: l.path, date: 'now' };
      return hub<ScoreDay>('sport-scores', ask, { direct }).then((d) => {
        if (!Array.isArray(d?.games)) return [l.key, null] as const;
        keepAnswer('sport-scores', ask, d);   // the league's own page opens on it too
        return [l.key, d] as const;
      }, () => [l.key, null] as const);
    }));
    if (keysNow.current !== keys) return;
    // a league that didn't answer this time keeps the board it had; the oldest of them is how old the board is
    const was = had()?.boards, now = new Map(got.map(([k, d]) => [k, d ?? was?.get(k) ?? null]));
    const ats = got.map(([, d]) => d?.at ? new Date(d.at).getTime() : null).filter((x): x is number => x != null);
    const none = got.every(([, d]) => d == null), old = ats.length ? Math.min(...ats) : none ? had()?.at ?? null : Date.now();
    if (old != null) keepAnswer('my-sports', { keys }, { boards: now, at: old });
    setBoards(now); setAt(old);
    setStale(got.some(([, d]) => d?.stale) || got.some(([, d]) => d == null));
    setBusy(false);
  };
  useEffect(() => {
    if (shown.current !== keys) { shown.current = keys; const was = had(); setBoards(was?.boards ?? new Map()); setAt(was?.at ?? null); }
    load();
  }, [keys]); // eslint-disable-line react-hooks/exhaustive-deps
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

type LeagueStory = Story & { league: SportsLeague };
// newest first, one story once even when two leagues carry it, and no league crowding the others out at the top
function oneList(all: LeagueStory[][]): LeagueStory[] {
  const seen = new Set<string>();
  const flat = all.flat().filter((s) => !seen.has(s.headline) && seen.add(s.headline));
  return flat.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
}
function MyHeadlines({ leagues }: { leagues: SportsLeague[] }) {
  const keys = leagues.map((l) => l.key).join(',');
  const [items, setItems] = useState<LeagueStory[] | null>(() => lastAnswer<LeagueStory[]>('my-news', { keys })?.d ?? null);
  const [n, setN] = useState(12);
  const now = useNow(60_000);
  const { clubs } = useClubs();
  const [mine, setMine] = useState(false);
  const [lost, again] = useRead(async () => {
    const hadNews = (l: SportsLeague) => lastAnswer<{ items: Story[] }>('sport-news', { sport: l.path })?.d.items ?? null;
    // a league whose headlines didn't come keeps the ones it had
    const all = await Promise.all(leagues.map((l) => hub<{ items: Story[] }>('sport-news', { sport: l.path }).then((d) => {
      if (!Array.isArray(d?.items)) return hadNews(l);
      keepAnswer('sport-news', { sport: l.path }, d);
      return d.items;
    }, () => hadNews(l)).then((s) => s?.map((x) => ({ ...x, league: l })) ?? null)));
    if (leagues.length && all.every((s) => s === null)) throw new Error('no league answered');
    return oneList(all.map((s) => s ?? []));
  }, (list) => { keepAnswer('my-news', { keys }, list); setItems(list); }, [keys]);
  useEffect(() => onRefresh(again), [again]);
  if (lost && !items?.length) return <LoadError what="the headlines" onRetry={again} />;
  if (!items) return <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-white/[.04]" />)}</div>;
  if (!items.length) return <div className="card p-6 text-center text-sm text-mute">No headlines right now.</div>;
  // a story about a club followed: ESPN tags it with the club's full name
  const about = (s: Story & { league: SportsLeague }) => clubs.some((c) => c.league === s.league.key && s.tags.includes(c.name));
  const own = items.filter(about).length;
  const list = mine && own ? items.filter(about) : items;
  const chip = (on: boolean) => `rounded-full px-3 py-2 text-xs font-bold ${on ? 'bg-gold text-[#0b1220]' : 'bg-white/[.05] text-mute'}`;
  return (
    <div className="space-y-2">
      {own > 0 && <div className="flex gap-1.5"><button type="button" aria-pressed={!mine} className={chip(!mine)} onClick={() => setMine(false)}>Everything</button><button type="button" aria-pressed={mine} className={chip(mine)} onClick={() => setMine(true)}>Your clubs · {own}</button></div>}
      <div className="grid gap-2 lg:grid-cols-2">{list.slice(0, n).map((s, i) => <div key={s.league.key + s.id} className={`grid ${i === 0 ? 'lg:row-span-3' : ''}`}><StoryCard s={s} lead={i === 0} badge={`${s.league.mark} ${s.league.short}`} now={now} path={s.league.path} /></div>)}</div>
      {list.length > n && <button type="button" onClick={() => setN(n + 12)} className="btn-ghost w-full">More headlines</button>}
      <p className="px-1 text-[11px] text-mute">Headlines from ESPN, refreshed every ten minutes. <ExternalLink size={10} className="inline" /> A story opens on ESPN, a game’s own on its page here.</p>
    </div>
  );
}

function MySports({ leagues, onPick }: { leagues: SportsLeague[]; onPick: () => void }) {
  const teams = leagues.filter((l) => !l.event), events = leagues.filter((l) => l.event);
  const m = useMany(teams);
  const today = etDate(useNow(60_000));
  const liveNow = teams.flatMap((l) => (m.boards.get(l.key)?.games ?? []).filter((g) => g.state === 'in').map((g) => ({ g, l })));
  // asked, and answered or not: with nothing to show, each league says it didn't load
  const loaded = m.at != null || m.stale;
  // the leagues playing today first, then the ones whose next day is soonest
  const boards = teams.map((l) => ({ l, b: m.boards.get(l.key) ?? null, d: boardDay(m.boards.get(l.key)?.games ?? [], today) }));
  const rank = (x: (typeof boards)[number]) => (x.d?.day === today ? 0 : x.d && x.d.day > today ? 1 : x.d ? 2 : 3);
  boards.sort((a, b) => rank(a) - rank(b));
  if (!leagues.length) return (
    <div className="space-y-5">
      <YourClubs onPick={onPick} />
      <div className="card p-6 text-center">
        <Star className="mx-auto mb-2 text-gold" size={22} />
        <div className="font-bold text-white">Pick the leagues you follow</div>
        <div className="mt-1 text-sm text-mute">Their games and headlines come together here.</div>
        <button type="button" onClick={onPick} className="btn-primary mt-4">Choose leagues</button>
      </div>
    </div>
  );
  return (
    <Held until={loaded || !teams.length}>
      {teams.length > 0 && <Fresh at={m.at} busy={m.busy} live={liveNow.length > 0} err={m.stale} every={m.every} onRefresh={m.refresh} />}
      <YourClubs onPick={onPick} />
      {liveNow.length > 0 && (
        <section className="space-y-2">
          <Heading live>Live now · {liveNow.length}</Heading>
          <div className="grid gap-2 sm:grid-cols-2">{liveNow.map(({ g, l }) => <GameCard key={l.key + g.id} g={g} l={l} badge />)}</div>
        </section>
      )}
      {events.length > 0 && <section className="space-y-2"><Heading>Tournaments and race weekends</Heading><div className="grid gap-2 sm:grid-cols-2">{events.map((l) => <EventTile key={l.key} l={l} />)}</div></section>}
      {teams.length > 0 && (
        <section className="space-y-4">
          <Heading>Your leagues</Heading>
          {!loaded ? <div className="space-y-2">{[0, 1].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-white/[.04]" />)}</div> : boards.map(({ l, b, d }) => {
            const rest = (d?.games ?? []).filter((g) => g.state !== 'in');
            const liveN = (d?.games.length ?? 0) - rest.length;
            return (
              <div key={l.key} className="space-y-2">
                <Link to={`/sports/${l.key}`} className="flex flex-wrap items-center gap-x-2 px-1">
                  <Ico e={l.mark} size={19} /><span className="font-bold text-white">{l.name}</span>
                  <span className={`text-[11px] ${d?.day === today ? 'font-bold text-gold' : 'text-mute'}`}>{b == null ? 'didn’t load' : !d ? 'nothing on this week' : `${dayName(d.day, today)}, ${d.games.length} game${d.games.length === 1 ? '' : 's'}${liveN ? `, ${liveN} live` : ''}`}</span>
                  <ChevronRight size={14} className="ml-auto text-mute" />
                </Link>
                {rest.length > 0 && <div className="grid gap-2 sm:grid-cols-2">{rest.slice(0, 4).map((g) => <GameCard key={g.id} g={g} l={l} />)}</div>}
                {rest.length > 4 && <Link to={`/sports/${l.key}`} className="block px-1 text-xs font-bold text-gold">All {d!.games.length} {l.short} games →</Link>}
              </div>
            );
          })}
        </section>
      )}
      <section className="space-y-2">
        <Heading>Your headlines</Heading>
        <MyHeadlines leagues={leagues} />
      </section>
    </Held>
  );
}

// ── Choosing the leagues to follow
function PickLeagues({ open, onClose, list, toggle }: { open: boolean; onClose: () => void; list: string[]; toggle: (k: string) => void }) {
  const { clubs, toggle: flip } = useClubs();
  const groups = [...new Set(SPORTS_LEAGUES.map((l) => l.group))];
  return (
    <Sheet open={open} onClose={onClose} title="What you follow">
      <div className="space-y-4">
        <p className="text-sm text-mute">Their games and headlines come together on My sports. To follow a club, open its league here and tap Clubs. Kept on this {thisDevice()}.</p>
        {clubs.length > 0 && <div className="space-y-1.5"><div className="text-[10px] font-black uppercase tracking-[.16em] text-mute">Your clubs</div><div className="flex flex-wrap gap-1.5">{clubs.map((c) => <button key={c.league + c.id} type="button" onClick={() => flip(c)} aria-label={`Stop following ${c.name}`} className="rounded-full bg-gold px-3 py-2 text-sm font-bold text-[#0b1220]">{c.name} <X size={13} className="inline align-[-2px]" /></button>)}</div></div>}
        <div className="space-y-1.5"><div className="text-[10px] font-black uppercase tracking-[.16em] text-mute">Pick clubs from</div><div className="flex flex-wrap gap-1.5">{SPORTS_LEAGUES.filter((l) => list.includes(l.key) && !l.event).map((l) => <Link key={l.key} to={`/sports/${l.key}?tab=clubs`} onClick={onClose} className="rounded-full bg-white/[.04] px-3 py-2 text-sm font-bold text-white/80 ring-1 ring-white/10">{l.mark} {l.short} ›</Link>)}</div></div>
        {groups.map((g) => (
          <div key={g} className="space-y-1.5">
            <div className="text-[10px] font-black uppercase tracking-[.16em] text-mute">{g}</div>
            <div className="flex flex-wrap gap-1.5">
              {SPORTS_LEAGUES.filter((l) => l.group === g).map((l) => {
                const on = list.includes(l.key);
                return <button aria-pressed={on} key={l.key} type="button" onClick={() => toggle(l.key)} className={`rounded-full px-3 py-2 text-sm font-bold ring-1 ${on ? 'bg-gold text-[#0b1220] ring-gold' : 'bg-white/[.04] text-white/80 ring-white/10'}`}>{on ? <Check size={13} className="mr-1 inline align-[-2px]" /> : null}<Ico e={l.mark} /> {l.name}</button>;
              })}
            </div>
          </div>
        ))}
        <button type="button" onClick={onClose} className="btn-primary w-full">Done</button>
      </div>
    </Sheet>
  );
}

type Tab = 'scores' | 'clubs' | 'rankings' | 'moves' | DeskTab;
export default function Sports() {
  const { league: key, id, kind } = useParams();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const league = leagueByKey(key);
  const { list, toggle } = useFollowed();
  const { clubs } = useClubs();
  const [picking, setPicking] = useState(false);
  const followed = SPORTS_LEAGUES.filter((l) => list.includes(l.key));
  // the chips: My sports, the leagues followed, then every other league
  const chips = [...followed, ...SPORTS_LEAGUES.filter((l) => !list.includes(l.key))];
  const desk = league ? deskTabs(league.path, { standings: league.standings }).filter(([k]) => !league.event || k === 'news' || k === 'standings') : [];
  const tabs = !league ? [] : ([
    ['scores', league.event ?? 'Scores', league.event ? Flag : CalendarDays], ...desk.slice(0, league.standings === false ? 1 : 2),
    ...(league.rankings ? [['rankings', league.rankings, ListOrdered]] : []), ...(league.event ? [] : [['clubs', 'Clubs', Shield]]), ...desk.slice(league.standings === false ? 1 : 2),
    ...(league.moves ? [['moves', 'Moves', ArrowRightLeft]] : []),
  ] as [Tab, string, typeof Flag][]);
  const tab = (tabs.find(([k]) => k === sp.get('tab'))?.[0] ?? 'scores') as Tab;
  const chip = (on: boolean) => `inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold ring-1 transition ${on ? 'bg-gold text-[#0b1220] ring-gold' : 'bg-white/[.04] text-white/80 ring-white/10'}`;
  // a game and a club have the page to themselves
  if (league && !league.event && id && /^\d+$/.test(id) && (kind === 'game' || kind === 'team')) return kind === 'game' ? <GameView key={league.key + id} league={league} id={id} /> : <ClubView key={league.key + id} league={league} id={id} />;
  return (
    <div className="space-y-4">
      <PageHeader icon={<Globe2 size={22} className="text-gold" />} title="Sports centre" sub="Your clubs, scores, news and tables for every league you follow, without leaving the app" />
      <div className="scroll-x -mx-1 flex gap-1.5 px-1">
        <Link to="/sports" className={chip(!league)}><Star size={13} /> My sports</Link>
        {chips.map((l) => <Link key={l.key} to={`/sports/${l.key}`} className={chip(league?.key === l.key)} ref={league?.key === l.key ? (el) => el?.scrollIntoView({ inline: 'nearest', block: 'nearest' }) : undefined}><Ico e={l.mark} />{l.short}{list.includes(l.key) && league?.key !== l.key ? <span className="h-1.5 w-1.5 rounded-full bg-gold" /> : null}</Link>)}
        <button type="button" onClick={() => setPicking(true)} className={chip(false)}><Plus size={13} /> Follow</button>
      </div>
      {!league ? <MySports leagues={followed} onPick={() => setPicking(true)} /> : (
        <>
          <div className="flex items-center gap-2">
            <h2 className="flex flex-1 items-center gap-2 text-lg font-black text-white"><Ico e={league.mark} size={22} />{league.name}</h2>
            <button type="button" onClick={() => toggle(league.key)} className={`chip inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold ring-1 ${list.includes(league.key) ? 'bg-gold/15 text-gold ring-gold/40' : 'bg-white/[.04] text-white/80 ring-white/10'}`}>
              <Star size={12} className={list.includes(league.key) ? 'fill-current' : ''} /> {list.includes(league.key) ? 'Following' : 'Follow'}
            </button>
          </div>
          {league.key === 'nhl' && (
            <button type="button" onClick={() => nav('/nhl')} className="card flex w-full items-center gap-3 p-3 text-left">
              <span className="text-2xl"><Ico e="🏒" /></span>
              <span className="min-w-0 flex-1"><span className="block font-bold text-white">NHL centre</span><span className="block text-xs text-mute">Every game live from the NHL itself, your league’s players in it, box scores, insiders and where to watch</span></span>
              <ChevronRight size={16} className="text-mute" />
            </button>
          )}
          <CentreTabs tab={tab} setTab={(t) => setSp(t === 'scores' ? {} : { tab: t }, { replace: true })} tabs={tabs} />
          {tab === 'scores' ? league.event ? <EventBoard key={league.key} league={league} /> : <LeagueScores key={league.key} league={league} />
            : tab === 'clubs' ? <LeagueClubs key={league.key} league={league} /> : tab === 'rankings' ? <LeagueRankings key={league.key} league={league} /> : tab === 'moves' ? <LeagueMoves key={league.key} league={league} />
            : <SportDesk key={league.key + tab} tab={tab} sport={league.path} follow={clubs.filter((c) => c.league === league.key).map((c) => c.name)} club={(x) => `/sports/${league.key}/team/${x}`} />}
        </>
      )}
      <PickLeagues open={picking} onClose={() => setPicking(false)} list={list} toggle={toggle} />
    </div>
  );
}
