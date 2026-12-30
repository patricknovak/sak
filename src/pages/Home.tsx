import { StandingsTable } from '../components/StandingsTable';
import { RotoMini } from '../components/RotoStandings';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useLeague, useNow, useSport } from '../lib/store';
import { calledOff, hasStarted, isFinal, isLive } from '../lib/sport';
import { hurt } from '../lib/lineup';
import { got, realtimeChannel, reopened, supabase } from '../lib/supabase';
import type { Bet, Message, Trade } from '../lib/types';
import { ago, fmtDateTime, fmtPts, ordinal, readable } from '../lib/format';
import { Countdown, Rank, Score, Section, Skeleton, Stat, TeamBadge, TeamName, TeamStack } from '../components/ui';
import { ArrowRight, ClipboardList, Lock, Megaphone, MessageCircle, Radio, Trophy } from 'lucide-react';
import { PlayerRow, usePlayerSheet } from '../components/PlayerCard';
import { useHistory } from '../lib/history';
import { PushCard } from '../components/PushCard';
import { BankCard, BetResultsCard, LastNightCard, More, NhlNewsCard, NhlTopCard, TicketsCard } from '../components/HomeCards';
import { LeagueWeekCard } from '../components/WeekCard';
import { AwayCard } from '../components/AwayCard';
import { firstHere } from '../lib/away';
import { bare, useBrand } from '../lib/brand';
import { WatchCard } from '../components/WatchCard';
import { LiveRoomCard } from '../components/LiveRoomCard';
import { LeagueTransactions } from '../components/LeagueTransactions';
import { GuillotineCard } from '../components/GuillotineCard';
import { OtherCrews } from '../components/OtherCrews';
import { liveRoomOn } from '../lib/features';
import { chatKinds } from '../lib/chatFilter';
import { useBlocks } from '../lib/blocks';
import { useKept } from '../lib/keepState';
import { Held } from '../components/Held';
import { useGameSheet } from '../components/GameSheet';
import { Ico, lead } from '../components/Ico';
import { GameTile } from '../components/GameTile';
import { byStage, storeBout } from '../lib/bout';
import { part } from '../lib/part';
import { useRead } from '../lib/back';
import { said, saidLine } from '../lib/plainWords';

// head-to-head leagues only: the matchup and the table load with the page that needs them, not with every league's home
const H2HHome = part(async () => ({ default: (await import('../components/HeadToHead')).H2HHome }), <div className="card h-32 animate-pulse" />, 'the matchup');

// something waiting on this GM, or on someone else: one line, the ones to answer with the word that says so
function Waiting({ e, to, act, children }: { e: string; to: string; act: string | null; children: ReactNode }) {
  return (
    <Link to={to} className="flex items-center gap-3 px-3 py-2.5 text-sm transition hover:bg-white/[.03] active:bg-white/[.05]">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/[.06] text-lg"><Ico e={e} /></span>
      <span className="min-w-0 flex-1 leading-snug">{children}</span>
      {act ? <span className="shrink-0 rounded-full bg-gold/15 px-2.5 py-1 text-xs font-bold text-gold ring-1 ring-inset ring-gold/40">{act}</span> : <ArrowRight size={15} className="shrink-0 text-mute" />}
    </Link>
  );
}

export default function Home() {
  const { session, me, league, teams, spectators, team, standings: regular, playoffs, rosters, players, draft, picks, gamesByTeam, online, dayPoints, games, leagueDay } = useLeague();
  const gameSheet = useGameSheet();
  const brand = useBrand();
  const sport = useSport();
  // by the second for the keeper and draft countdowns; in season only the wire's "5m ago" moves
  const now = useNow(league?.phase === 'season' && draft?.status !== 'live' ? 30000 : 1000);
  const { open, sheet } = usePlayerSheet();
  // the wire, the open bets and the trades in play open on what this phone last saw (§9.87), the fresh read behind them
  // (null is not known yet, never "none")
  const [lines, setFeed] = useKept<Message[] | null>('home.feed', null);
  // the four newest, without anyone this member blocked
  const { blocked } = useBlocks(league?.league_id);
  const feed = useMemo(() => lines?.filter((m) => m.kind !== 'user' || m.team_id == null || !blocked.has(m.team_id)).slice(0, 4) ?? null, [lines, blocked]);
  const [bets, setBets] = useKept<Bet[] | null>('home.bets', null);
  const [trades, setTrades] = useKept<Trade[] | null>('home.trades', null);

  // the wire is the league talking; its moves have their own card now (League transactions), so they're left out here
  const [noFeed, readFeed] = useRead(() => supabase.from('messages').select('*').eq('channel', 'general').order('id', { ascending: false }).limit(16).then(got),
    (rows) => setFeed(((rows ?? []) as Message[]).filter((m) => !chatKinds(m).has('moves'))));
  const [noDeals, readDeals] = useRead(() => Promise.all([
    supabase.from('bets').select('*').in('status', ['open', 'accepted']).order('id', { ascending: false }).then(got),
    supabase.from('trades').select('*').in('status', ['proposed', 'accepted']).then(got),
  ]), ([b, t]) => { setBets((b ?? []) as Bet[]); setTrades((t ?? []) as Trade[]); });
  useEffect(() => {
    const load = () => { void readFeed(); void readDeals(); };
    const ch = realtimeChannel('home-feed')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: 'channel=eq.general' }, load)
      .subscribe(reopened(load));
    return () => { supabase.removeChannel(ch); };
  }, [readFeed, readDeals]);


  // once NHL playoff games are being scored, Home follows the playoff race
  const inPlayoffs = playoffs.some((t) => Number(t.points) !== 0);
  const standings = inPlayoffs ? playoffs : regular;
  const table = useMemo(() => [...standings].sort((a, b) => a.rank - b.rank), [standings]);
  const mine = standings.find((s) => s.team_id === me?.id);
  const leader = table[0];
  const myStarters = rosters.filter((r) => r.team_id === me?.id && !['BN', 'IR'].includes(r.slot))
    .map((r) => ({ r, p: players.get(r.player_id)! })).filter((x) => x.p);
  // tonight's starters in the order a GM reads a night: on the ice now, then still to come by puck drop, then done
  const stage = (st: string) => (isLive(sport, st) ? 0 : isFinal(sport, st) ? 2 : 1);
  const playingTonight = myStarters.map((x) => ({ ...x, g: gamesByTeam(x.p.nhl_team)! })).filter((x) => x.g && !calledOff(sport, x.g.state))
    .sort((a, b) => stage(a.g.state) - stage(b.g.state) || a.g.start_utc.localeCompare(b.g.start_utc));
  // worth a warning only when there's a move to make, the same test My Team's Fix uses: a healthy player on the bench
  // whose game hasn't started, while a starter has no game (a full lineup with a busy bench is a good night, not a problem)
  const open_ = (p: { nhl_team: string | null }) => { const g = gamesByTeam(p.nhl_team); return !!g && !hasStarted(sport, g.state) && !calledOff(sport, g.state) && new Date(g.start_utc).getTime() > now; };
  const benchedPlaying = rosters.filter((r) => r.team_id === me?.id && r.slot === 'BN')
    .map((r) => players.get(r.player_id)!).filter((p) => p && open_(p) && !hurt(p));
  const idleStarters = myStarters.filter((x) => { const g = gamesByTeam(x.p.nhl_team); return !g || calledOff(sport, g.state); });
  const hurtStarters = myStarters.filter((x) => hurt(x.p) && open_(x.p));
  const current = picks.find((p) => p.overall === draft?.current_overall && p.season === draft?.season);
  const myPicks = picks.filter((p) => p.team_id === me?.id && p.season === draft?.season && p.overall && !p.player_id).sort((a, b) => a.overall! - b.overall!);
  const history = useHistory();
  const lastSeason = history.seasons[0];
  const lastChamp = lastSeason?.rows[0];

  const phase = league?.phase;
  const myBets = (bets ?? []).filter((b) => b.creator_team === me?.id || b.opponent_team === me?.id || (b.status === 'open' && !b.opponent_team));
  const myTrades = (trades ?? []).filter((t) => t.to_team === me?.id || t.from_team === me?.id || (t.parties ?? []).includes(me?.id ?? -1) || (me?.is_commish && t.status === 'accepted'));

  // a first visit on this device is welcomed; "back" is for someone who has been here
  const hello = session && league && firstHere(session.user.id, league.league_id) ? 'Welcome' : 'Welcome back';
  // the wire's words without the link they carry; the league's own lines have their mark drawn like every other icon
  const unlinked = (body: string) => body.replace(/\s*👉\s*#\/\S+/gu, '');

  const lastRows = lastSeason?.rows ?? [];
  const top = phase === 'season' ? Math.max(1, ...table.map((s) => Number(s.points))) : Math.max(1, ...lastRows.map((r) => r.points));
  // who's in the barn right now: GMs first, then spectators
  const onlineTeams = teams.filter((t) => online.has(t.id));
  const onlineFans = spectators.filter((t) => online.has(t.id));
  const [showBarn, setShowBarn] = useState(false);
  const barnLine = (() => {
    const g = onlineTeams.length, f = onlineFans.length;
    if (g + f === 1) return 'Just you in the barn';
    const parts = [g && `${g} GM${g > 1 ? 's' : ''}`, f && `${f} spectator${f > 1 ? 's' : ''}`].filter(Boolean);
    return `${parts.join(' and ')} in the barn`;
  })();

  // tonight's starters, the first thing a GM opens Home for: above the standings on a phone, beside them on a wide screen
  const night = phase === 'season' ? games.filter((g) => g.date === leagueDay).sort(byStage(sport)) : [];
  const tonightCard = phase === 'season' && (
    <Section title="Tonight" right={<More to="/team" label="Lineup" />}>
      <div className="card divide-y divide-white/[.06]">
        {playingTonight.length === 0 && <div className="p-4 text-sm text-mute">None of your starters play today.</div>}
        {playingTonight.map(({ r, p, g }) => (
          <div key={p.id} className="px-3 py-2">
            {/* points once his game is on; a dash until then, so a zero always means a quiet night and never "not yet" */}
            <PlayerRow p={p} onClick={() => open(p.id)} right={hasStarted(sport, g.state)
              ? <Score n={dayPoints.get(p.id)?.fpts ?? 0} tone={(dayPoints.get(p.id)?.fpts ?? 0) > 0 ? 'text-emerald-300' : (dayPoints.get(p.id)?.fpts ?? 0) < 0 ? 'text-red-300' : 'text-slate-300'} under={r.slot} />
              : <div className="text-right"><div className="font-display text-[21px] font-extrabold leading-none text-mute">–</div><div className="mt-1 text-[10px] font-semibold leading-none text-mute">{r.slot}</div></div>} />
          </div>
        ))}
        {hurtStarters.length > 0 && (
          <Link to="/team" className="flex items-center gap-2 bg-red-500/10 px-3 py-2.5 text-xs text-red-200">
            <span className="min-w-0 flex-1"><Ico e="🚑" /> {hurtStarters.slice(0, 3).map((x) => x.p.last_name).join(', ')}{hurtStarters.length > 3 ? ` and ${hurtStarters.length - 3} more` : ''} {hurtStarters.length > 1 ? 'are' : 'is'} in your lineup and hurt</span>
            <span className="shrink-0 font-semibold">Fix ›</span>
          </Link>
        )}
        {benchedPlaying.length > 0 && idleStarters.length > 0 && (
          <Link to="/team" className="flex items-center gap-2 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-200">
            <span className="min-w-0 flex-1"><Ico e="⚠️" /> {benchedPlaying.length} on the bench with a game ({benchedPlaying.slice(0, 3).map((p) => p.last_name).join(', ')}{benchedPlaying.length > 3 ? '…' : ''}) while {idleStarters.length} {idleStarters.length === 1 ? 'starter sits' : 'starters sit'} idle</span>
            <span className="shrink-0 font-semibold">Fix ›</span>
          </Link>
        )}
      </div>
    </Section>
  );

  return (
    <div className="stagger space-y-5">
      <h1 className="sr-only">{league?.name ?? 'Home'}</h1>
      {/* hero */}
      <div className="card-hero p-4 sm:p-6" style={{ '--tc': me?.color } as React.CSSProperties}>
        <div className="pointer-events-none absolute -right-6 -top-8 select-none text-[160px] leading-none opacity-[.09] sm:text-[220px]">{me?.emoji}</div>
        <div className="relative flex items-center gap-3.5">
          <TeamBadge team={me ?? undefined} size={60} ring />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white/70">{hello}, {me?.gm_name}</div>
            <div className="h-display text-shine break-words text-[clamp(22px,calc(7.6*var(--vw)),30px)] leading-[1.05] sm:text-4xl">{me?.name}</div>
            {me?.motto && <div className="line-clamp-2 pr-1 text-xs italic text-white/70">“{me.motto}”</div>}
          </div>
        </div>

        <div className="relative mt-5 grid gap-3 sm:grid-cols-2">
          {me?.role === 'spectator' && (
            <div className="rounded-2xl border border-white/10 bg-black/25 p-3.5 backdrop-blur sm:col-span-2">
              <div className="label text-white/70"><Ico e="🍿" /> Spectator pass</div>
              <p className="mt-1.5 text-sm text-white/80">You’ve got a seat in the barn: watch the draft, follow the standings, talk trash and put {brand.coin.name} {said('on side bets. No roster to set, no')} {bare(brand.booby)} to fear.</p>
              <div className="mt-3 flex flex-wrap gap-2"><Link to="/chat" className="btn-primary"><Ico e="💬" /> Trash Talk</Link><Link to="/bets" className="btn-ghost"><Ico e={said('🎲')} /> {said('Side bets')}</Link><Link to="/league" className="btn-ghost"><Ico e="📜" /> Rules & history</Link></div>
            </div>
          )}
          {phase === 'keepers' && me?.role !== 'spectator' && (
            <div className="rounded-2xl border border-white/10 bg-black/25 p-3.5 backdrop-blur">
              <div className="label flex items-center gap-1.5 text-white/70"><Lock size={12} /> Keeper deadline</div>
              <div className="mt-2">{league?.keeper_deadline ? <Countdown ms={new Date(league.keeper_deadline).getTime() - now} size="md" /> : <span className="h-display text-2xl">No date yet</span>}</div>
              <div className="mt-1 text-xs text-white/60">{[league?.keeper_deadline && fmtDateTime(league.keeper_deadline), `keep up to ${league?.keepers}`].filter(Boolean).join(' · ')}</div>
              <Link to="/draft?t=keepers" className={`mt-3 w-full ${me?.keepers_submitted ? 'btn-ghost' : 'btn-primary pulse-ring'}`}>
                {me?.keepers_submitted ? <><Ico e="✅" /> Keepers set · edit</> : <><Ico e="🔒" /> Pick your keepers</>}
              </Link>
            </div>
          )}
          {(phase === 'predraft' || (phase === 'keepers' && league?.draft_at)) && draft?.status === 'scheduled' && (
            <div className="rounded-2xl border border-white/10 bg-black/25 p-3.5 backdrop-blur">
              <div className="label flex items-center gap-1.5 text-white/70"><ClipboardList size={12} /> Draft night</div>
              <div className="mt-2">{league?.draft_at ? <Countdown ms={new Date(league.draft_at).getTime() - now} size="md" /> : <span className="h-display text-2xl">No date yet</span>}</div>
              <div className="mt-1 text-xs text-white/60">{[league?.draft_at && fmtDateTime(league.draft_at), `${league?.pick_seconds}s clock`, `${league?.draft_rounds} rounds`].filter(Boolean).join(' · ')}</div>
              {/* the draft room first, then the two to get ready with; a commissioner with no date set has that to do first */}
              <div className="mt-3 grid grid-cols-2 gap-2">
                {!league?.draft_at && me?.is_commish && <Link to="/commish?to=settings" className="btn-gold col-span-2"><Ico e="📅" /> Set draft night</Link>}
                <Link to="/draft" className={`col-span-2 ${!league?.draft_at && me?.is_commish ? 'btn-ghost' : 'btn-blue'}`}><Ico e="📋" /> Draft room</Link>
                <Link to="/draft?t=order" className="btn-ghost" title="Pick order, traded picks and keepers"><Ico e="🔢" /> Order</Link>
                <Link to="/draft?t=mock" className="btn-ghost"><Ico e="🧪" /> Mock draft</Link>
              </div>
            </div>
          )}
          {(draft?.status === 'live' || draft?.status === 'paused') && (
            <div className="rounded-2xl border border-white/10 bg-black/25 p-3.5 backdrop-blur sm:col-span-2">
              <div className="label flex items-center gap-1.5 text-white/70"><Radio size={12} className="text-live" /> {draft.status === 'paused' ? 'Draft paused' : 'Live: on the clock'}</div>
              <div className="mt-2 flex items-center gap-2 text-xl font-bold"><TeamBadge team={team(current?.team_id)} size={32} /><TeamName link team={team(current?.team_id)} /></div>
              <div className="mt-1 text-xs text-white/60">Pick #{current?.overall} · your next: {myPicks[0] ? `#${myPicks[0].overall}` : '—'}</div>
              <Link to="/draft" className="btn-primary pulse-ring mt-3 w-full">Enter the draft room</Link>
            </div>
          )}
          {phase === 'season' && mine && (
            <div className="grid grid-cols-3 gap-2 sm:col-span-2">
              <Stat label={inPlayoffs ? 'Playoff rank' : 'Rank'} value={ordinal(mine.rank)} sub={`of ${teams.length}`} />
              <Stat label={inPlayoffs ? 'Playoff pts' : 'Points'} value={fmtPts(mine.points)} sub={leader && leader.team_id !== me?.id ? `${fmtPts(leader.points - mine.points)} back` : 'Leading'} />
              <Stat label="Today" value={fmtPts(myStarters.reduce((t, x) => t + (dayPoints.get(x.p.id)?.fpts ?? 0), 0))} sub={`${playingTonight.length} playing`} />
            </div>
          )}
        </div>

        {onlineTeams.length + onlineFans.length > 0 && (
          <div className="relative mt-4 text-xs text-white/70">
            <button type="button" className="reach flex items-center gap-2 text-left" onClick={() => setShowBarn(!showBarn)} aria-expanded={showBarn}>
              <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,.9)]" />
              <TeamStack teams={[...onlineTeams, ...onlineFans]} size={22} />
              <span>{barnLine}</span>
              <span className="text-white/40">{showBarn ? '▴' : '▾'}</span>
            </button>
            {showBarn && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {onlineTeams.map((t) => <span key={t.id} className="flex items-center gap-1 rounded-full bg-white/[.06] px-2 py-0.5"><TeamBadge team={t} size={16} />{t.gm_name}</span>)}
                {onlineFans.map((t) => <span key={t.id} className="flex items-center gap-1 rounded-full bg-white/[.06] px-2 py-0.5"><TeamBadge team={t} size={16} />{t.gm_name}<span className="text-white/45">· spectator</span></span>)}
              </div>
            )}
          </div>
        )}
      </div>

      {/* a game night opens on its scores: what's on first, each tile the game's own sheet a tap away (§9.144) */}
      {night.length > 0 && (
        <Section title={night.some((g) => isLive(sport, g.state)) ? '🔴 Live right now' : night.every((g) => isFinal(sport, g.state) || calledOff(sport, g.state)) ? '🏒 Tonight’s finals' : `🏒 Tonight · ${night.length} game${night.length === 1 ? '' : 's'}`} right={<More to="/nhl?t=scores" label="All scores" />}>
          <div className="scroll-x to-edge -mx-3 flex snap-x scroll-px-3 gap-2.5 px-3 pb-1 sm:-mx-5 sm:scroll-px-5 sm:px-5 lg:mx-0 lg:px-0">
            {night.map((g) => {
              const mine = playingTonight.filter((x) => x.g.id === g.id).length;
              return <GameTile key={g.id} g={storeBout(sport, g)} onOpen={() => gameSheet.open(g.id)} title="Open the game: its box score, its thread and where to watch"
                corner={mine > 0 && <span className="rounded-full bg-sky-300/90 px-1.5 py-1 text-[10px] font-bold leading-none text-[#06101f]">you {mine}</span>} />;
            })}
          </div>
        </Section>
      )}

      <PushCard hideWhenOn compact />

      {/* back after a couple of days: what moved while they were gone (§9.103) */}
      <AwayCard />

      {/* game night: the league's live room, its latest swings and who's watching, the full scoreboard a tap away */}
      {phase === 'season' && liveRoomOn(league) && <LiveRoomCard slate={games.filter((g) => g.date === leagueDay)} onGame={(id) => gameSheet.open(id)} max={4} scoreboard />}

      {league?.commish_note && (
        <div className="card relative overflow-hidden border-amber-400/30 p-4" style={{ background: 'linear-gradient(135deg, rgb(var(--gold-rgb)/.16), rgba(15,23,41,.8) 60%)' }}>
          <div className="label flex items-center gap-1.5 text-amber-300"><Megaphone size={13} /> From the commish</div>
          <p className="mt-1.5 whitespace-pre-wrap text-[15px]">{league.commish_note}</p>
        </div>
      )}

      {/* what waits on an answer comes first, so nothing under it is drawn before it is known (§9.152) */}
      <Held until={(!!bets && !!trades) || noDeals}>
      {(myTrades.length > 0 || myBets.some((b) => b.status === 'open' && b.opponent_team === me?.id)) && (
        <div className="card divide-y divide-white/[.06]">
          {myTrades.map((t) => {
            const toMe = t.status === 'proposed' && (t.parties ? !(t.accepted_by ?? []).includes(me?.id ?? -1) && t.from_team !== me?.id : t.to_team === me?.id);
            return (
              <Waiting key={t.id} e="🔄" to="/trades" act={toMe ? 'Answer' : t.status === 'accepted' && me?.is_commish ? 'Review' : null}>
                {t.parties && t.status === 'proposed' ? <><TeamName team={team(t.from_team)} /> proposed a {t.parties.length}-team trade{(t.accepted_by ?? []).includes(me?.id ?? -1) ? ' (you accepted)' : ''}</>
                  : t.to_team === me?.id && t.status === 'proposed' ? <><TeamName team={team(t.from_team)} /> sent you a trade offer</>
                  : t.status === 'accepted' ? <>Trade awaiting commish review: <TeamName team={team(t.from_team)} /> ↔ <TeamName team={team(t.to_team)} /></>
                  : <>Your offer to <TeamName team={team(t.to_team)} /> is pending</>}
              </Waiting>
            );
          })}
          {myBets.filter((b) => b.status === 'open' && b.opponent_team === me?.id).map((b) => (
            <Waiting key={b.id} e={said('🎲')} to="/bets" act="Answer"><TeamName team={team(b.creator_team)} /> challenged you: <span className="font-semibold">{b.title}</span></Waiting>
          ))}
        </div>
      )}

      {/* the guillotine (migration 278): who's on the block this week, and who's been cut */}
      {phase === 'season' && league?.features?.guillotine === true && <GuillotineCard />}

      {tonightCard && <div className="lg:hidden">{tonightCard}</div>}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Section icon={<Trophy size={17} className="text-gold" />} title={phase === 'season' ? (inPlayoffs ? 'Playoff standings' : 'Standings') : lastSeason ? `${lastSeason.season} final standings` : 'The field'} right={<More to="/standings" label="All" />}>
          {phase === 'season' ? (league?.format === 'h2h' ? <H2HHome /> : league?.categories?.length ? <RotoMini /> : <StandingsTable rows={table} view={inPlayoffs ? 'playoffs' : 'regular'} peter={!inPlayoffs} compact />) : !lastRows.length ? (
          // a league in its first season: the field, seat by seat, until the draft makes it a table
          <div className="space-y-2">
          {me?.is_commish && teams.some((t) => !t.user_id) && (
            <Link to="/commish?to=invites" className="card-hero flex items-center gap-3 p-3.5">
              <span className="relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/10 text-xl"><Ico e="✉️" /></span>
              <span className="relative min-w-0 flex-1">
                <span className="block font-semibold text-white">{teams.filter((t) => !t.user_id).length} seat{teams.filter((t) => !t.user_id).length === 1 ? '' : 's'} still open</span>
                <span className="block text-xs text-white/70">Send each GM an invite link from the Commish page. Seats still open on draft night are picked for automatically.</span>
              </span>
              <ArrowRight size={18} className="relative shrink-0 text-white/60" />
            </Link>
          )}
          <div className="card divide-y divide-white/[.06] overflow-hidden">
            {teams.filter((t) => t.user_id).map((t) => (
              <div key={t.id} className="flex items-center gap-3 px-3 py-2.5">
                <TeamBadge team={t} size={30} />
                <div className="min-w-0 flex-1">
                  <div className="break-words text-sm font-bold">{t.name}</div>
                  <div className="text-xs text-mute">GM {t.gm_name}</div>
                </div>
                <span className="chip text-emerald-300">In</span>
              </div>
            ))}
            {/* the seats still to fill, together: a row each made a new league's home a page of the same line */}
            {teams.some((t) => !t.user_id) && (
              <div className="px-3 py-3">
                <div className="label">Waiting for a GM</div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {teams.filter((t) => !t.user_id).map((t) => (
                    <span key={t.id} className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-white/15 bg-white/[.03] py-1 pl-1 pr-2.5 text-xs font-semibold text-slate-300"><TeamBadge team={t} size={20} />{t.name}</span>
                  ))}
                </div>
              </div>
            )}
          </div>
          </div>
          ) : (
          <div className="card divide-y divide-white/[.06] overflow-hidden">
            {lastRows.map((r, i) => {
                const t = teams.find((x) => x.name === r.team);
                return (
                  <div key={r.team} className="flex items-center gap-3 px-3 py-2.5">
                    <Rank n={i + 1} />
                    {t ? <TeamBadge team={t} size={30} /> : <div className="h-[30px] w-[30px]" />}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold">{r.team} {i === 0 && <Ico e="🏆" />} {r.peter && <Ico e="🪣" />}</div>
                      <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/[.06]"><div className="h-full rounded-full" style={{ width: `${(r.points / top) * 100}%`, background: t ? `linear-gradient(90deg, ${readable(t.color)}, color-mix(in oklab, ${readable(t.color)} 60%, white))` : '#4cc3ff' }} /></div>
                    </div>
                    <div className="num font-display text-lg font-extrabold">{fmtPts(r.points, 2)}</div>
                  </div>
                );
              })}
          </div>
          )}
          {phase !== 'season' && lastChamp && <p className="mt-2 px-1 text-xs text-mute">Defending champ: <span className="font-semibold text-gold">{lastChamp.team}</span> ({lastChamp.gm}). {brand.booby}: {lastRows[lastRows.length - 1]?.team}.</p>}
        </Section>

        <div className="space-y-5">
          {tonightCard && <div className="hidden lg:block">{tonightCard}</div>}
          <WatchCard />

          <Section icon={<MessageCircle size={17} className="text-blue" />} title="League wire" right={<More to="/chat" label="Chat" />}>
            <div className="card space-y-1 p-2">
              {!feed && (noFeed ? <div className="p-3 text-sm text-mute">The wire couldn’t be loaded just now. It comes back by itself.</div> : [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />))}
              {feed?.length === 0 && <div className="p-3 text-sm text-mute">Quiet in here. Someone chirp somebody.</div>}
              {feed?.map((m) => (
                <Link to={`/chat?m=${m.id}`} key={m.id} className="flex items-start gap-2.5 rounded-xl px-2 py-1 transition hover:bg-white/[.04]">
                  {m.kind === 'system' ? <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/[.06] text-sm"><Ico e="📢" /></span>
                    : m.kind === 'bot' ? <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-emerald-400 to-emerald-800 text-sm shadow-[0_4px_14px_-4px_rgba(52,211,153,.8)]"><Ico e={brand.bot.emoji} plain className="text-white" /></span>
                    : <TeamBadge team={team(m.team_id)} size={32} />}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2 text-[11px]">
                      <span className={`font-bold ${m.kind === 'bot' ? 'text-emerald-300' : 'text-slate-200'}`}>{m.kind === 'bot' ? brand.bot.name : m.kind === 'system' ? 'League' : team(m.team_id)?.gm_name}</span>
                      <span className="text-mute">{ago(m.created_at, now)}</span>
                    </div>
                    <div className={`line-clamp-1 whitespace-pre-line text-sm ${m.kind === 'system' ? 'text-slate-300' : 'text-slate-100'}`}>{m.kind === 'system' ? lead(unlinked(saidLine(m.body)), true) : unlinked(m.kind === 'bot' ? saidLine(m.body) : m.body)}</div>
                  </div>
                </Link>
              ))}
            </div>
          </Section>

          {/* the NHL's latest headlines, under the league's own news */}
          <NhlNewsCard />

          <LeagueTransactions />

          {/* the same app runs a pool for the GMs' other groups: the door to it from the league they open every day */}
          <OtherCrews />

          <LastNightCard />
          {/* the last seven days as a card to share (§9.98) */}
          <LeagueWeekCard />
          {/* a day with no games: last night's finals (a game night's are at the top) */}
          {phase === 'season' && !night.length && <NhlTopCard />}
          <BankCard />
          <TicketsCard />
          <BetResultsCard />

          {myBets.filter((b) => b.status === 'accepted').length > 0 && (
            <Section title="Your action" right={<More to="/bets" label={said('Bets')} />}>
              <div className="card divide-y divide-white/[.06]">
                {myBets.filter((b) => b.status === 'accepted').map((b) => (
                  <Link to="/bets" key={b.id} className="flex items-center gap-2 px-3 py-2.5 text-sm">
                    <span><Ico e={said('🎲')} /></span><span className="flex-1 truncate font-medium">{b.title}</span>
                    <span className="text-xs text-mute">vs {team(b.creator_team === me?.id ? b.opponent_team : b.creator_team)?.gm_name}</span>
                  </Link>
                ))}
              </div>
            </Section>
          )}
        </div>
      </div>
      </Held>
      {sheet}
    </div>
  );
}
