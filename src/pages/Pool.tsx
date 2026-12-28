// A prediction pool's pages (docs/POOLS.md): the home (your coins, the next drop, what is closing, the latest calls),
// the board of questions, one question with its chart and its trade, the leaders, and the host's desk. A pool of kind
// 'predict' sees only these; a fantasy league reaches the board from More.
import { usePoolRoom } from '../lib/poolRoom';
import { PoolRoomCard } from '../components/PoolRoomCard';
import { PlayoffsOpen } from '../components/PlayoffsOpen';
import { PlayoffsComing } from '../components/PlayoffsComing';
import { BracketTell } from '../components/BracketTell';
import { CREW, crewHidden, PoolCrew } from '../components/PoolCrew';
import { bracketToTell } from '../lib/bracketTell';
import { comingFor, comingSay } from '../lib/comingEvents';
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CalendarClock, Crown, Flame, Link2, ListChecks, Plus, Sparkles, Trash2, Trophy, Wand2 } from 'lucide-react';
import { useLeague, useNow } from '../lib/store';
import { poolTitle, useBrand } from '../lib/brand';
import { useRead } from '../lib/back';
import { rpc } from '../lib/supabase';
import { ago, countdown } from '../lib/format';
import { answerColor, isOpen, pct, prices, usePool, useCoins, type PoolLeader, type PoolMarket, type PoolPosition } from '../lib/pool';
import { CallsFeed, closesIn, Coins, MarketCard, PriceChart, TradeSheet } from '../components/Pool';
import { Coin, Empty, Fit, LoadError, PageHeader, Section, TeamBadge, useAction, useToast } from '../components/ui';
import { useEffect } from 'react';
import { consumeShareAfterCreate, inviteLink } from '../lib/host';
import { shareCard } from '../lib/shareCard';
import { hasTrackedFirstCall, newPoolPath, track } from '../lib/analytics';
import { SurvivorCard } from './Survivor';
import { aboutOf, AskSheet } from '../components/AskSheet';
import { WriteSheet, keepPoolAbout, keepPoolPhoto, takePoolAbout, takePoolPhoto } from '../components/WriteSheet';
import { dropLinkAbout } from '../lib/aboutParam';
import { PoolHowTo } from '../components/PoolHowTo';
import { PredictorCard } from './Predictor';
import { UserPlus } from 'lucide-react';
import { ShareButton, useCardBrand } from '../components/ShareButton';
import { ShareSheet } from '../components/ShareSheet';
import type { ShareJob } from '../lib/share';
import { PoolDoor } from '../components/PoolDoor';
import { SheetLink } from '../components/SheetLink';
import { PoolSeats } from '../components/PoolSeats';
import { InvitePeople } from '../components/InvitePeople';
import { PostToChats } from '../components/PostToChats';
import { AddToCalendar, KeepCalendar } from '../components/AddToCalendar';
import { poolGlance, poolUnit, useGlance } from '../lib/glance';
import { lockNightHere, useLockNight } from '../lib/liveNight';
import { etDate, etToday } from '../lib/format';
import { Held, useHolding } from '../components/Held';
import { poolNightState } from '../lib/poolNightState';
import { DeletePool } from '../components/DeletePool';
import { KeepSeat } from '../components/KeepSeat';
import { PoolWeekCard } from '../components/WeekCard';
import { PoolAwayCard } from '../components/AwayCard';
import { PushCard } from '../components/PushCard';
import { isGuestEmail } from '../lib/guest';
import { isNativeApp } from '../lib/platform';
import { LeagueFeatures } from '../components/LeagueFeatures';
import { usePoolCompetitions, usePoolEvents } from '../lib/poolOwn';
import { goToPart } from '../lib/place';
import { HostGames, lockText, PoolGameCards, usePoolGames } from './Picks';
import { allLevel, chancesTell, firstJob, myChanceTells, nextLock, picksTile, waitingOn } from '../lib/poolHero';
import { kindOf, lockLink, usePoolAhead, usePoolScoreboard, type AheadLock } from '../lib/poolScoreboard';
import { Lock } from 'lucide-react';
import { useKept } from '../lib/keepState';
import { part } from '../lib/part';
import { BoardRows, ChanceCard, GameChips, Move, MyPlace, useChances } from '../components/PoolTable';
import { ChevronRight, Dices, Megaphone } from 'lucide-react';
import { remindText } from '../lib/poolRemind';
import { ROOMY, useMedia } from '../lib/useMedia';
import { Ico, lead } from '../components/Ico';

// the pool's chat beside its home on a big screen: loaded only where it is shown (§9.108)
const SideChat = part(() => import('../components/SideChat'));
const SIDE_KEY = 'sp-pool-chat';
// a lock more than a couple of days off is a date, not a countdown
const LOCK_DAY = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

function useLeaders() {
  // opens on what the phone last had (keepState.ts); a read that fails leaves it
  const [rows, setRows] = useKept<PoolLeader[] | null>('pool.leaders', null);
  const [, reloadLeaders] = useRead(() => rpc<PoolLeader[]>('pool_leaders'), (r) => setRows(r.map((x) => ({ ...x, holdings: Number(x.holdings), worth: Number(x.worth) }))));
  return { leaders: rows, reloadLeaders };
}

// the host's soccer desk: each competition's next matchweek, added as questions in one tap (migration 148). Hidden
// until the match feed has fixtures to offer.
interface SoccerRound { competition: string; name: string; short: string; gameweek: number; first_kickoff: string; matches: number; added: number }
function SoccerRounds({ onAdded }: { onAdded: () => void }) {
  const [rows, setRows] = useState<SoccerRound[]>([]);
  const { busy, run } = useAction();
  const [, load] = useRead(() => rpc<SoccerRound[]>('soccer_rounds'), setRows);
  // the feed's list carries every league, the NFL's weeks too, so the desk keeps to soccer's competitions
  const events = usePoolEvents(), soccer = new Set((events ?? []).filter((e) => e.sport === 'soccer').map((e) => e.competition));
  // a pool's own soccer leagues; a pool that follows nothing yet sees them all, the way Add a game offers every event
  const own = usePoolCompetitions();
  const list = !Array.isArray(own) ? [] : rows.filter((r) => soccer.has(r.competition) && (!own.length || own.some((c) => c.id === r.competition)));
  if (!list.length) return null;
  return (
    <Section title="Matchweek questions">
      <div className="space-y-2">
        {list.map((r) => {
          const left = r.matches - r.added;
          return (
            <div key={r.competition} className="card flex flex-wrap items-center gap-3 p-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-sky-400/15 text-xl" aria-hidden><Ico e="⚽" /></span>
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{r.name}</div>
                <div className="text-xs text-mute"><span className="mr-1.5 inline-block whitespace-nowrap rounded-full bg-sky-400/15 px-2 py-0.5 text-[11px] font-bold tracking-wide text-sky-300">Matchweek {r.gameweek}</span>{r.matches} {r.matches === 1 ? 'match' : 'matches'} · first kick-off {new Date(r.first_kickoff).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</div>
              </div>
              {left > 0
                ? <button type="button" className="btn-gold shrink-0" disabled={busy} onClick={() => run(async () => { await rpc('pool_add_fixtures', { p_competition: r.competition, p_gameweek: r.gameweek }); load(); onAdded(); }, `${r.short} matchweek ${r.gameweek} is up`)}>Add {left}</button>
                : <span className="shrink-0 text-sm font-semibold text-emerald-300">All added ✓</span>}
            </div>
          );
        })}
      </div>
      <p className="mt-2 px-1 text-xs text-mute">Each match is home, draw or away after ninety minutes, closes at kick-off and settles itself at the final whistle.</p>
    </Section>
  );
}

// ───────────── home ─────────────
export function PoolHome() {
  const { me, league, teams, session } = useLeague();
  const brand = useBrand();
  const now = useNow(1000);
  const { markets, positions, trades, drops, reload: reloadPool, lost: poolLost } = usePool();
  const { coins } = useCoins(me?.id);
  const { leaders } = useLeaders();
  const nextDrop = drops.find((d) => new Date(d.at).getTime() > now);
  // the rank the hero shows is the pool's main game's (the questions' net worth when that's all the pool runs)
  const { board, reload } = usePoolScoreboard();
  const main = board?.games[0];
  // the pool's live room for the day: its games and its table, pushed; the board reads again when the table moves
  const room = usePoolRoom(reload);
  // the main game's chance to win, when it can be played out (pick'em, series, a locked ranking)
  const chances = useChances(main);
  const myChance = me ? chances?.get(me.id) : undefined;
  // where the member stands in the main game, for "While you were away" (undefined until the table is in)
  const mainKey = main?.key, mainRank = main?.mine?.rank, mainOf = main?.members, tableIn = board !== undefined;
  const level = !!main && allLevel(main, kindOf(main.kind).coins);
  const place = useMemo(() => (!tableIn ? undefined : mainKey != null && mainRank != null && mainOf != null ? { game: mainKey, rank: mainRank, members: mainOf, ...(level ? { level } : {}) } : null), [tableIn, mainKey, mainRank, mainOf, level]);
  const mine = leaders?.find((l) => l.team_id === me?.id);
  const open = (markets ?? []).filter((m) => isOpen(m, now));
  // the day's last call: what closes within the day and which of it the member hasn't called (a drop night's questions
  // close at 3 am; the hero says so above the fold, pointing at the first one still open to them)
  const today = open.filter((m) => new Date(m.closes_at).getTime() - now < 864e5).sort((a, b) => a.closes_at.localeCompare(b.closes_at));
  const uncalled = today.filter((m) => !positions.some((p) => p.market_id === m.id && p.team_id === me?.id && (p.shares > 0.0001 || p.paid > 0)));
  const hot = useMemo(() => {
    const day = now - 864e5, n = new Map<number, number>();
    trades.forEach((t) => { if (new Date(t.created_at).getTime() > day) n.set(t.market_id, (n.get(t.market_id) ?? 0) + 1); });
    return open.filter((m) => n.has(m.id)).sort((a, b) => (n.get(b.id) ?? 0) - (n.get(a.id) ?? 0)).slice(0, 2);
  }, [trades, open.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // what closes next, leaving out what's already showing under Moving now
  const closing = [...open].filter((m) => !hot.some((h) => h.id === m.id)).sort((a, b) => a.closes_at.localeCompare(b.closes_at)).slice(0, 4);
  const settle = (markets ?? []).filter((m) => m.status === 'open' && !isOpen(m, now));
  // the closed questions the feed already has an answer for (migration 273): the host's card says so and opens the
  // first, where it settles with one tap
  const settleKey = settle.map((m) => m.id).join(',');
  const [fed, setFed] = useState<number[]>([]);
  useEffect(() => {
    if (!me?.is_commish || !settleKey) { setFed([]); return; }
    let live = true;
    Promise.all(settleKey.split(',').map((id) => rpc<{ key: string } | null>('pool_feed_answer', { p_market: Number(id) }).then((a) => (a ? Number(id) : null), () => null)))
      .then((ids) => { if (live) setFed(ids.filter((x): x is number => x != null)); });
    return () => { live = false; };
  }, [me?.is_commish, settleKey]);
  // a sports pool with games and no questions shows its games, not an empty question board
  const { games, reload: reloadGames } = usePoolGames();
  // the bracket this host has just added and not told the group about yet
  const [, told] = useState(0);
  const telling = me?.is_commish ? bracketToTell(games) : null;
  // the soonest pick that locks before tomorrow on the pool's games, and whether the member is in it (the games'
  // last call, beside the questions')
  const { ahead } = usePoolAhead();
  const lock = (ahead?.locks ?? []).filter((l) => new Date(l.at).getTime() > now).sort((a, b) => a.at.localeCompare(b.at))[0];
  const lockMissing = !!lock && !!me && lock.still_to_pick.includes(me.gm_name);
  // the Home Screen widget in the store app: this pool's place and its soonest deadline (src/lib/glance.ts)
  const soonest = open.slice().sort((a, b) => a.closes_at.localeCompare(b.closes_at))[0];
  useGlance(!league || !me || board === undefined || ahead === undefined || markets === null ? undefined : poolGlance({
    league: league.name, color: brand.colors.gold, rank: main?.mine?.rank, members: main?.members, score: main?.mine?.score, level,
    unit: main ? poolUnit(main.kind, main.mine?.score, brand.coin.name) : 'pts',
    lock: lock ? { round: lock.round, at: lock.at, route: lockLink(lock) } : null,
    closing: soonest ? { at: soonest.closes_at, n: open.filter((m) => m.closes_at === soonest.closes_at).length } : null, lockMissing }), league?.league_id);
  // the pool's game day on the iPhone's Lock Screen (the store app only, src/lib/liveNight.ts, §9.83): the main game's
  // table and today's games, as the room holds them; the feeds keep it moving once the app is closed
  const lockOn = lockNightHere() && room.live && !!me && !!league;
  const lockState = useMemo(() => {
    if (!lockOn || !me || !room.table) return null;
    const club = (id: number | null, abbr?: string) => abbr ?? (id != null ? room.clubs.get(id)?.short || room.clubs.get(id)?.name : null) ?? '';
    return poolNightState(room.fixtures.map((f) => ({ id: f.id, kickoff: f.kickoff, state: f.state, home: club(f.home_club, f.home_abbr) || 'Home', away: club(f.away_club, f.away_abbr) || 'Away', home_score: f.home_score, away_score: f.away_score })),
      room.table.rows, me.id, (id) => teams.find((x) => x.id === id)?.name ?? '');
  }, [lockOn, room.fixtures, room.table, room.clubs, me?.id, teams]); // eslint-disable-line react-hooks/exhaustive-deps
  useLockNight(lockOn && me && league ? { league: league.league_id, day: etToday(), name: brand.short, team: me.name, color: brand.colors.gold, route: '/',
    words: { pointsWord: 'in the pool', rankWord: 'in the pool', dayWord: 'Today', liveWord: 'live', leftWord: 'to start' } } : null, lockState);
  const gamesOnly = !!games?.length && markets !== null && !markets.length;
  // what waits on the member in the games, and the soonest lock on any of them (src/lib/poolHero.ts): the pool's week
  // ahead reaches only to tomorrow, the games' own list as far as their next lock
  const job = waitingOn(games)[0], picks = picksTile(games ?? []);
  const lockAt = Math.min(lock ? new Date(lock.at).getTime() : Infinity, nextLock(games, now) ?? Infinity);
  // the host's questions pool with nothing asked yet and no games to pick: the first question comes first
  const blank = !!me?.is_commish && markets !== null && !markets.length && games !== null && !games.length;
  // a host still alone in the pool: the invite is the one thing to do, so it leads (a rank of one tells nobody anything)
  const people = teams.filter((t) => t.role === 'gm' && t.user_id).length;
  const alone = !!me?.is_commish && people < 2;
  // two to four people is a pool that hasn't been told yet: who is in and the message that says so, for the host and the
  // friends alike (a friend can put theirs away)
  const [, crewPut] = useState(0);
  const crew = me?.role === 'gm' && !telling && people >= 2 && people < CREW && (me.is_commish || !crewHidden(league?.league_id ?? 0));
  // the bracket, while there is time to fill one in
  const bracket = (games ?? []).find((g) => g.kind === 'bracket' && g.status === 'open' && !g.locked && !!g.next_lock && Date.parse(g.next_lock) > now);
  // a member whose own bracket is still empty fills it in first: the games come before the card
  const bracketFirst = !!bracket && bracket.to_pick > 0;
  const crewCard = crew && <div id="pool-invite"><PoolCrew bracket={bracket} question={soonest?.title} onHide={() => crewPut((n) => n + 1)} /></div>;
  // the pool is a group chat with a game in it: on a screen with room (a laptop at work, an iPad on its side) the chat
  // sits beside the home, as it does beside a league's scoreboard. A member can put it away, remembered on this device;
  // a host alone in the pool has nobody to talk to yet.
  const roomy = useMedia(ROOMY);
  const [sideOff, setSideOff] = useState(() => { try { return localStorage.getItem(SIDE_KEY) === 'off'; } catch { return false; } });
  const setSide = (off: boolean) => { setSideOff(off); try { if (off) localStorage.setItem(SIDE_KEY, 'off'); else localStorage.removeItem(SIDE_KEY); } catch { /* private mode */ } };
  const sideRoom = roomy && !!me && !alone && !blank;
  const chatBeside = sideRoom && !sideOff;
  const toInvite = () => goToPart('pool-invite', { block: 'center' });
  // a bell that says "send the invite" (migration 394: someone joined, the pool is thin before a lock) opens on the card
  const [inviteParams] = useSearchParams();
  const wantInvite = inviteParams.get('invite') === '1' && !!me?.is_commish;
  useEffect(() => { if (wantInvite) toInvite(); }, [wantInvite]);
  // what the hero and the cards under it are drawn from is in: until then the home is held, so nothing on it moves
  const ready = (markets !== null || poolLost) && games !== null && board !== undefined && ahead !== undefined && !(main && myChanceTells(main) && chances === undefined);
  return (
    <div className={chatBeside ? 'flex items-start gap-5' : undefined}>
    <div className={chatBeside ? 'min-w-0 flex-1' : undefined}>
    <Held className="space-y-6" until={ready}>
      {sideRoom && sideOff && <div className="-mb-3 flex justify-end"><button type="button" className="btn-ghost btn-sm" onClick={() => setSide(false)}><Ico e="💬" /> Chat</button></div>}
      {/* the host of a pool on a sport whose playoffs have just opened: one tap to add the bracket (the event pages'
          promise), then the message that tells the group, which is the invite too. Above everything: under the hero it
          sat behind the dock on a phone, on the one night it matters */}
      <PlayoffsOpen onAdded={() => { void reloadGames(); }} />
      {telling && <div id="pool-invite"><BracketTell game={telling} onDone={() => told((n) => n + 1)} /></div>}
      <div className="relative overflow-hidden rounded-[28px] border border-gold/25 p-5" style={{ background: 'radial-gradient(120% 90% at 0% 0%, rgb(var(--gold-rgb)/.30), transparent 55%), radial-gradient(90% 80% at 100% 100%, rgba(167,139,250,.20), transparent 60%), linear-gradient(160deg,#1a1430,#0b1222 70%)' }}>
        <div className="text-[11px] font-bold uppercase tracking-[.22em] text-gold">{poolTitle(brand, league?.name)}</div>
        <h1 className="mt-1 font-display text-[40px] font-extrabold italic leading-[.95] text-white">Hi {me?.gm_name?.split(' ')[0] ?? 'there'}.<br /><span className="text-gold">{gamesOnly ? 'Pick it.' : 'Call it.'}</span></h1>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {gamesOnly ? (
            // a sports pool with no questions is about its picks, not its coins: the next lock and the picks made
            <>
              <Link to={lock ? lockLink(lock) : '/picks'} className="flex flex-col justify-between rounded-2xl bg-black/25 px-3 py-2.5 ring-1 ring-white/10 hover:bg-black/35"><div className="label tight:tracking-[.03em]">Next lock</div><div className="@container font-display font-extrabold leading-8 text-white"><Fit text={!Number.isFinite(lockAt) ? (main?.status === 'open' ? 'Soon' : '–') : lockAt - now < 2 * 864e5 ? countdown(lockAt - now) : LOCK_DAY.format(lockAt)} /></div></Link>
              <Link to={job ? `/picks?g=${job.id}` : '/picks'} className="flex flex-col justify-between rounded-2xl bg-black/25 px-3 py-2.5 ring-1 ring-white/10 hover:bg-black/35"><div className="label tight:tracking-[.03em]">Picks</div><div className={`@container font-display font-extrabold leading-8 ${picks.left ? 'text-gold' : 'text-emerald-300'}`}><Fit text={picks.text} /></div></Link>
            </>
          ) : (
            <>
              <div className="flex flex-col justify-between rounded-2xl bg-black/25 px-3 py-2.5 ring-1 ring-white/10"><div className="label tight:tracking-[.03em]">To spend</div><div className="@container font-display font-extrabold leading-8 text-white">{coins == null ? <Coins n={coins} /> : <Fit coin text={Math.round(coins).toLocaleString()} />}</div></div>
              <div className="flex flex-col justify-between rounded-2xl bg-black/25 px-3 py-2.5 ring-1 ring-white/10"><div className="label tight:tracking-[.03em]">Worth</div><div className="@container font-display font-extrabold leading-8 text-white">{mine?.worth == null ? <Coins n={mine?.worth} /> : <Fit coin text={Math.round(mine.worth).toLocaleString()} />}</div></div>
            </>
          )}
          {alone ? (
            <button type="button" onClick={toInvite} className="rounded-2xl bg-gold/20 px-3 py-2.5 text-left ring-1 ring-gold/50 hover:bg-gold/25">
              <div className="label truncate text-gold">Just you</div>
              <div className="flex items-center gap-1 font-display text-lg font-extrabold leading-8 text-white"><UserPlus className="h-4 w-4 shrink-0 text-gold" />Invite</div>
            </button>
          ) : (
          <Link to="/leaders" className="flex flex-col justify-between rounded-2xl bg-black/25 px-3 py-2.5 ring-1 ring-white/10 hover:bg-black/35"><div className="label tight:tracking-[.03em]">{main && board!.games.length > 1 ? lead(`${kindOf(main.kind).icon} Rank`) : 'Rank'}</div>
            <div className="flex items-baseline gap-1 font-display font-extrabold leading-8 text-white"><span className="@container min-w-0 flex-1"><Fit text={String(main?.mine && !level ? main.mine.rank : '–')} unit={`of ${main?.members ?? '–'}`} /></span><Move n={main?.mine?.move} /></div></Link>
          )}
        </div>
        {!gamesOnly && <p className="mt-2 text-[11px] text-mute">{brand.coin.name} are play coins, never real money.</p>}
        {/* something still to pick and nothing locking before tomorrow: the next pick is the first thing to do (what locks
            within the day has its own line below) */}
        {me?.role === 'gm' && job && !lock && (
          <Link to={`/picks?g=${job.id}`} className="mt-3 flex items-center gap-3 rounded-2xl bg-gold/15 px-3 py-2.5 ring-1 ring-gold/40 hover:bg-gold/20">
            <ListChecks className="h-5 w-5 shrink-0 text-gold" />
            <div className="min-w-0 flex-1 text-sm leading-snug"><b className="text-white">{firstJob(job).title}</b><div className="text-xs text-mute">{[job.title, firstJob(job).left].filter(Boolean).join(': ')}{job.next_lock && <span className="block">Next lock {lockText(job.next_lock)}</span>}</div></div>
            <span className="shrink-0 text-sm font-bold text-gold">Pick →</span>
          </Link>
        )}
        {main && myChance != null && myChanceTells(main) && (
          <Link to={`/leaders?g=${encodeURIComponent(main.key)}`} className="mt-2 flex items-center gap-2 rounded-2xl bg-black/20 px-3 py-2 text-sm ring-1 ring-white/10 hover:bg-black/30">
            <Dices className="h-4 w-4 shrink-0 text-gold" />
            <span className="min-w-0 flex-1 text-slate-200"><b className="font-display text-base font-extrabold text-white">{myChance > 0 && myChance < 0.01 ? '<1%' : `${Math.round(myChance * 100)}%`}</b> chance to win {main.title}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-mute" />
          </Link>
        )}
        {today.length > 0 && me?.role === 'gm' && (
          <Link to={uncalled.length ? `/q/${uncalled[0].id}` : '/questions'} className={`mt-3 flex items-center gap-3 rounded-2xl px-3 py-2.5 ring-1 ${uncalled.length ? 'bg-gold/15 ring-gold/40 hover:bg-gold/20' : 'bg-white/[.06] ring-white/10 hover:bg-white/10'}`}>
            <Flame className={`h-5 w-5 shrink-0 ${uncalled.length ? 'text-gold' : 'text-emerald-300'}`} />
            <div className="min-w-0 flex-1 text-sm leading-snug">
              <b className="text-white">{today.length === 1 ? 'One question closes' : `${today.length} questions close`} {new Date(today[0].closes_at).getTime() - now < 36e5 ? 'within the hour' : 'today'}</b>
              <div className="text-xs text-mute">{uncalled.length === 0 ? 'You have called every one of them.' : uncalled.length === today.length ? 'You have not called any of them yet.' : `${uncalled.length} still waiting on your call.`}</div>
            </div>
            <span className="shrink-0 text-sm font-bold text-gold">{uncalled.length ? 'Call it →' : 'Review →'}</span>
          </Link>
        )}
        {lock && me?.role === 'gm' && (
          <Link to={lockLink(lock)} className={`mt-3 flex items-center gap-3 rounded-2xl px-3 py-2.5 ring-1 ${lockMissing ? 'bg-gold/15 ring-gold/40 hover:bg-gold/20' : 'bg-white/[.06] ring-white/10 hover:bg-white/10'}`}>
            <Lock className={`h-5 w-5 shrink-0 ${lockMissing ? 'text-gold' : 'text-emerald-300'}`} />
            <div className="min-w-0 flex-1 text-sm leading-snug">
              <b className="text-white">{lock.round[0].toUpperCase() + lock.round.slice(1)}{lock.under_way ? ', the rest of it,' : ''} locks in {countdown(new Date(lock.at).getTime() - now)}</b>
              <div className="text-xs text-mute">{lock.title}{lock.matches && lock.matches > 1 ? ` · ${lock.matches} to pick` : ''} · {lockMissing ? (lock.still_to_pick.length === 1 ? 'only your pick is missing.' : `${lock.still_to_pick.length} of ${lock.of} still to pick, you among them.`) : lock.still_to_pick.length ? `you're in; ${lock.still_to_pick.length} of ${lock.of} still to pick.` : 'everyone is in.'}</div>
            </div>
            <span className="shrink-0 text-sm font-bold text-gold">{lockMissing ? 'Pick →' : 'See →'}</span>
          </Link>
        )}
        {me?.role === 'gm' && (lock || open.length > 0) && <div className="mt-3 flex flex-wrap gap-2"><RemindGroup lock={lock} today={today} positions={positions} now={now} /><AddToCalendar markets={open} /><KeepCalendar /></div>}
        {nextDrop && (
          <div className="mt-3 flex items-center gap-3 rounded-2xl bg-white/[.06] px-3 py-2.5 ring-1 ring-white/10">
            <CalendarClock className="h-5 w-5 shrink-0 text-gold" />
            <div className="min-w-0 flex-1 text-sm leading-snug"><b className="text-white">{nextDrop.note}</b><div className="text-xs text-mute">+{nextDrop.amount} {brand.coin.name.toLowerCase()} for everyone</div></div>
            <div className="num shrink-0 text-right font-display text-lg font-extrabold text-gold">{countdown(new Date(nextDrop.at).getTime() - now)}</div>
          </div>
        )}
      </div>

      {/* a questions pool with nothing asked yet: the host's first job is the first question, before the invite
          (an invite into an empty pool asks the friend to look at nothing) */}
      {blank && <AskFirstCard onAsked={reloadPool} />}

      {/* alone, the invite comes before anything else; the visit right after create shows the join link first */}
      {alone && !telling && <div id="pool-invite"><PostCreateInvite blank={blank} /></div>}

      {/* and until the pool has grown, who is in and the next message, above everything but the member's own picks (the
          gate is people, docs/DEVELOPMENT.md §8.4 item 1; the host's invite used to sit under the dock) */}
      {!bracketFirst && !!me?.is_commish && crewCard}

      {/* today's games on the pool's events, on the days there are any: before anything that is still to come */}
      <PoolRoomCard room={room} today={!!ahead?.games.some((g) => etDate(new Date(g.at)) === etToday())} />

      {/* and the weeks before that night: what is coming and when, for everyone, with the dates for their own calendar.
          A friend meets it before the invite: someone in with just a name has nothing else to bring them back */}
      <PlayoffsComing />
      {!bracketFirst && !me?.is_commish && crewCard}

      {/* back after a couple of days: what was settled, asked and said, and where they stand now (§9.105) */}
      {!alone && !blank && <PoolAwayCard markets={markets} positions={positions} place={place} />}

      {/* a host in on this phone only: the email that keeps the seat comes before the games (a lost host is a pool
          nobody can settle or invite into) */}
      {me?.is_commish && isGuestEmail(session?.user?.email) && <KeepSeat host />}

      <PoolGameCards games={games} />
      {bracketFirst && crewCard}

      {me?.role === 'gm' && !gamesOnly && !blank && <PoolHowTo league={league?.league_id ?? 0} />}

      {me?.is_commish && settle.length > 0 && (
        <Link to={fed.length ? `/q/${fed[0]}` : '/host'} className="card flex items-center gap-3 border-amber-400/30 bg-amber-400/[.06] p-4">
          <Wand2 className="h-6 w-6 text-amber-300" />
          <div className="flex-1 text-sm"><b>{settle.length} question{settle.length === 1 ? '' : 's'} closed and waiting for you</b><div className="text-xs text-mute">{!fed.length ? 'Settle them so the pool gets paid.'
            : settle.length === 1 ? <><Ico e="📡" /> The feed has the answer: one tap to settle it.</>
            : fed.length === settle.length ? <><Ico e="📡" /> The feed has every answer: one tap each to settle.</>
            : <><Ico e="📡" /> {`The feed has the answer to ${fed.length} of them: one tap each to settle.`}</>}</div></div>
          <span className="text-amber-300">→</span>
        </Link>
      )}

      {gamesOnly || blank ? null : markets === null ? (poolLost ? <LoadError what="the questions" onRetry={reloadPool} /> : <div className="h-40 animate-pulse rounded-3xl bg-white/[.04]" />) : !markets.length ? (
        <Empty icon="🔮" title="No questions yet">{me?.is_commish ? <Link to="/host" className="btn-gold mt-3 inline-block">Ask the first one</Link> : 'The host is writing them. Check back soon.'}</Empty>
      ) : (
        <>
          <DropCard />
          {hot.length > 0 && <Section title="Moving now" icon={<Flame className="h-5 w-5 text-gold" />}><div className="grid gap-3 md:grid-cols-2">{hot.map((m) => <MarketCard key={m.id} m={m} positions={positions} trades={trades} compact />)}</div></Section>}
          {(closing.length > 0 || open.length === 0) && (
          <Section title="Closing soon" icon={<CalendarClock className="h-5 w-5 text-gold" />} right={<Link to="/questions" className="text-sm font-semibold text-sky-300">All {markets.length} →</Link>}>
            {closing.length ? <div className="grid gap-3 md:grid-cols-2">{closing.map((m) => <MarketCard key={m.id} m={m} positions={positions} trades={trades} compact />)}</div>
              : <div className="card p-4 text-sm text-mute">Nothing open right now. New questions land with each drop.</div>}
          </Section>
          )}
        </>
      )}
      {/* the week so far, as a picture for the group chat (migration 402); says nothing in a quiet week */}
      <PoolWeekCard />

      {/* joined with just a name: the email that keeps the seat (migration 332), after what they came for: the
          questions come first (a friend who called one on the invite used to scroll past three cards to find the rest) */}
      {!(me?.is_commish && isGuestEmail(session?.user?.email)) && <KeepSeat />}

      {/* after a joiner's first call: invite them to open a pool of their own (viral loop), and the alerts that buzz
          before their next call closes */}
      <StartOwnPoolCard />
      <FirstCallPush />

      <PredictorCard />
      <SurvivorCard />
      {!gamesOnly && <Section title="Latest calls" icon={<Sparkles className="h-5 w-5 text-gold" />}><CallsFeed trades={trades} markets={markets ?? []} /></Section>}
      {!alone && !crew && !telling && <InviteCard />}
    </Held>
    </div>
    {chatBeside && <SideChat onHide={() => setSide(true)} />}
    </div>
  );
}

// after the first call: a member who joined someone else's pool can start one for their own crew
// the alerts card, after the first call (never on the first screen): a question closing without them is the loss
function FirstCallPush() {
  const { me } = useLeague();
  const [ready, setReady] = useState(hasTrackedFirstCall);
  useEffect(() => {
    const on = () => setReady(true);
    window.addEventListener('sp-first-call', on);
    return () => window.removeEventListener('sp-first-call', on);
  }, []);
  if (!ready || me?.role !== 'gm') return null;
  return <PushCard hideWhenOn compact />;
}

function StartOwnPoolCard() {
  const { me } = useLeague();
  const [ready, setReady] = useState(hasTrackedFirstCall);
  useEffect(() => {
    const on = () => setReady(true);
    window.addEventListener('sp-first-call', on);
    return () => window.removeEventListener('sp-first-call', on);
  }, []);
  if (!ready || me?.is_commish || me?.role !== 'gm') return null;
  return (
    <div className="card relative overflow-hidden p-5">
      <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-gold/20 blur-3xl" />
      <div className="relative">
        <h3 className="font-display text-2xl font-extrabold text-white">Your crew watches it too? Start your own pool in a minute.</h3>
        <Link to={newPoolPath('join_cta')} className="btn-gold mt-3 inline-flex items-center gap-2"><Plus className="h-4 w-4" /> Start a pool</Link>
      </div>
    </div>
  );
}

// right after create: the join link on the confirmation screen (the step that never happened before).
// Flag is consumed in an effect once the host is known; StrictMode must not clear it during render.
function PostCreateInvite({ blank = false }: { blank?: boolean }) {
  const { me } = useLeague();
  const [fresh, setFresh] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!me?.id) return;
    if (me.is_commish && consumeShareAfterCreate()) setFresh(true);
    setReady(true);
  }, [me?.id, me?.is_commish]);
  if (!ready) return null;
  if (fresh && me?.is_commish) return <CreateConfirmCard blank={blank} />;
  return <InviteCard />;
}

// a questions pool with nothing asked yet: the host gets the first ones right here, before the invite goes out: written
// for them from a sentence about the pool (WriteSheet; a host who described it on the start page lands with the draft
// already being written), or asked by hand
function AskFirstCard({ onAsked }: { onAsked: () => void }) {
  const { drops } = usePool();
  const [asking, setAsking] = useState(false);
  const [about] = useState(() => takePoolAbout());
  const [photo] = useState(() => takePoolPhoto());
  const [writing, setWriting] = useState(about.length >= 8 || !!photo);
  return (
    <div className="card-hero relative overflow-hidden p-5">
      <div className="relative">
        <div className="label text-white/70">First things first</div>
        <h3 className="mt-1 font-display text-2xl font-extrabold text-white">Get your first questions.</h3>
        <p className="mt-1 text-sm text-white/80">Say what the pool is about and have them written for you, or write one the way you’d ask the group chat. Every answer gets a price, and your friends call it before it closes.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="btn-gold inline-flex items-center gap-2" onClick={() => setWriting(true)}><Sparkles className="h-4 w-4" /> Write them for me</button>
          <button type="button" className="btn-ghost inline-flex items-center gap-2" onClick={() => setAsking(true)}><Plus className="h-4 w-4" /> Ask my own</button>
        </div>
      </div>
      <WriteSheet open={writing} onClose={() => { setWriting(false); keepPoolAbout(''); keepPoolPhoto(null); dropLinkAbout(); }} onAsked={onAsked} start={about} startPhoto={photo} />
      <AskSheet open={asking} onClose={() => setAsking(false)} drops={drops} onAsked={onAsked} about="plain" />
    </div>
  );
}

function CreateConfirmCard({ blank = false }: { blank?: boolean }) {
  const { league } = useLeague();
  const brand = useBrand();
  const [code, setCode] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [job, setJob] = useState<ShareJob | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const poolName = league?.name ?? 'Super Pools';
  const coin = brand.coin.name.toLowerCase();
  // a pool of games and no questions is played in picks, not coins
  const { markets: ms } = usePool();
  const { games: gs } = usePoolGames();
  const picksOnly = !!gs?.length && ms !== null && !ms.length;
  // the group chat's first look at the pool: its name as the host wrote it (never "my The Barn pool")
  // and the event it is waiting on: a pool started from the playoffs' page is a playoff pool to its friends too
  const own = usePoolCompetitions();
  const next = comingFor(own);
  // (its name, not its tagline: a pool started from the NFL's pack went out as "Join An NFL pool on Super Pools")
  const pitch = `Join ${poolName} on Super Pools. Pick a name and you're in.${next?.event.what.bracket ? ` ${comingSay(next.event)}` : ''}`;
  const link = code ? inviteLink(code, { src: 'create', next: next?.id }) : null;
  const ask = link ? `${pitch} ${link}` : pitch;

  useEffect(() => {
    let cancelled = false;
    rpc<string>('pool_share_link').then(
      (c) => { if (!cancelled) setCode(c); },
      () => { if (!cancelled) setFailed(true); },
    );
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (link) inputRef.current?.select();
  }, [link]);

  if (failed) return <InviteCard />;

  return (
    <div className="card relative overflow-hidden p-5">
      <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-gold/20 blur-3xl" />
      <div className="relative space-y-3">
        <div>
          <h3 className="font-display text-2xl font-extrabold text-white">{poolName}</h3>
          <p className="mt-1 text-sm text-slate-200">{blank ? 'Your pool is open. Ask one question above, then send this to the group chat.' : 'Your pool is open. Send this to the group chat.'}</p>
        </div>
        {link && (
          <input
            ref={inputRef}
            readOnly
            value={link}
            onFocus={(e) => e.target.select()}
            className="w-full break-all rounded-xl bg-black/30 px-3 py-2 text-xs text-sky-200 outline-none ring-1 ring-white/10"
            aria-label="Join link"
          />
        )}
        <p className="rounded-xl bg-black/25 px-3 py-2.5 text-sm leading-snug text-slate-200 ring-1 ring-white/10">{ask}</p>
        <p className="text-xs text-mute">{picksOnly ? 'Free, picks against the table, never real money.' : `Free, played in ${coin}, never real money.`}{!isNativeApp() && ' No app to download.'}</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button
            type="button"
            className="btn-gold inline-flex items-center gap-2"
            disabled={!link}
            onClick={() => { if (link) setJob({ title: poolName, text: pitch, url: link }); }}
          >
            <Link2 className="h-4 w-4" /> Send it
          </button>
          <SheetLink games={gs} coming={next?.id} />
        </div>
        <ShareSheet
          open={!!job}
          onClose={() => setJob(null)}
          job={job}
          heading="Invite your group chat"
          onShared={() => track('invite_shared', { src: 'create' })}
        />
      </div>
    </div>
  );
}

// the host's open link, shared from the phone; members are pointed at the host.
function InviteCard() {
  const { me, league } = useLeague();
  const brand = useBrand();
  const { busy, run } = useAction();
  const [link, setLink] = useState<string | null>(null);
  const [job, setJob] = useState<ShareJob | null>(null);
  const [inviting, setInviting] = useState(false);
  const { markets } = usePool();
  const { games } = usePoolGames();
  const picksOnly = !!games?.length && markets !== null && !markets.length;
  const coming = comingFor(usePoolCompetitions());
  // invite_share only on a real tap, never on mount (smoke: auto-share after create inflated the funnel).
  const make = () => run(async () => {
    // the pool's one open link, the same for the host and every member (migration 162)
    const code = await rpc<string>('pool_share_link');
    const url = inviteLink(code, { src: 'share', next: coming?.id });
    setLink(url);
    // the text asks the question closing soonest, the way the link's preview does (migration 252): the pitch is the game
    const next = (markets ?? []).filter((m) => isOpen(m, Date.now())).sort((a, b) => a.closes_at.localeCompare(b.closes_at))[0];
    const text = `Join ${league?.name ?? 'the pool'} on Super Pools.${coming?.event.what.bracket ? ` ${comingSay(coming.event)}` : ''}${next ? ` First up: "${next.title}"` : ''} Free, never money, just bragging rights.`;
    // the share sheet: the phone's own, the link copied, a QR code for the table, or any of the usual places
    setJob({ title: league?.name ?? 'Super Pools', text, url });
    track('invite_share', { via: 'button', src: 'share' });
  });
  return (
    <div className="card relative overflow-hidden p-5">
      <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-gold/20 blur-3xl" />
      <div className="relative">
        <h3 className="font-display text-2xl font-extrabold text-white">{link ? 'Send it to the group chat' : 'Invite your group chat'}</h3>
        <p className="mt-1 text-sm text-mute">{picksOnly ? 'They join with just a name and make their picks. Nothing to download.' : `Everyone gets the same ${brand.coin.name.toLowerCase()} to start, and every drop. They join with just a name. Nothing to download.`}</p>
        {me?.role === 'gm' ? (
          <>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn-gold inline-flex items-center gap-2" disabled={busy} onClick={() => make()}><Link2 className="h-4 w-4" /> Share the invite link</button>
              <button className="btn-ghost inline-flex items-center gap-2" onClick={() => setInviting(true)}><UserPlus className="h-4 w-4" /> Invite people you know</button>
            </div>
            {link && <div className="mt-2 break-all rounded-xl bg-black/30 px-3 py-2 text-xs text-sky-200">{link}</div>}
            <ShareSheet open={!!job} onClose={() => setJob(null)} job={job} heading="Invite your group chat" />
            <InvitePeople open={inviting} onClose={() => setInviting(false)} pool={league?.name ?? 'the pool'} />
            {me?.is_commish && <PostToChats />}
            <SheetLink games={games} coming={coming?.id} className="mt-2" />
          </>
        ) : <p className="mt-3 text-sm text-slate-300">Ask the host for the link and send it to your friends.</p>}
      </div>
    </div>
  );
}

// "Remind the group" (docs/DEVELOPMENT.md §9.106): with a pick about to lock or questions closing today and someone
// else still missing, one button writes the message for the group chat (who is missing, how long is left, the pool's
// link) and opens the share sheet. The member sends it; nothing is posted or pushed for them.
function RemindGroup({ lock, today, positions, now }: { lock: AheadLock | undefined; today: PoolMarket[]; positions: PoolPosition[]; now: number }) {
  const { me, league, teams } = useLeague();
  const toast = useToast();
  const [job, setJob] = useState<ShareJob | null>(null);
  const [busy, setBusy] = useState(false);
  const minute = Math.floor(now / 60000);
  const text = useMemo(() => {
    const has = new Set(positions.filter((p) => p.shares > 0.0001 || p.paid > 0).map((p) => `${p.team_id}:${p.market_id}`));
    const behind = today.length ? teams.filter((t) => t.role === 'gm' && today.some((m) => !has.has(`${t.id}:${m.id}`))).map((t) => t.gm_name) : [];
    return remindText({ pool: league?.name ?? 'the pool', me: me?.gm_name, now: minute * 60000,
      lock: lock ? { round: lock.round, at: lock.at, missing: lock.still_to_pick } : null,
      closing: today.length ? { n: today.length, at: today[0].closes_at, missing: behind } : null });
  }, [positions, today, teams, lock, league?.name, me?.gm_name, minute]);
  if (!text) return null;
  const go = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // the pool's one open link: it opens the pool for a member and the door for anyone new
      const code = await rpc<string>('pool_share_link');
      setJob({ title: league?.name ?? 'Super Pools', text, url: inviteLink(code, { src: 'remind' }) });
      track('invite_share', { via: 'remind', src: 'remind' });
    } catch { toast('Couldn’t get the pool’s link. Try again in a moment.', 'err'); } finally { setBusy(false); }
  };
  return (
    <>
      <button type="button" onClick={() => void go()} disabled={busy} className="inline-flex items-center gap-1.5 rounded-full bg-gold/15 px-3 py-1.5 text-xs font-semibold text-white ring-1 ring-gold/40 hover:bg-gold/20 disabled:opacity-60">
        <Megaphone className="h-3.5 w-3.5 text-gold" />Remind the group
      </button>
      <ShareSheet open={!!job} onClose={() => setJob(null)} job={job} heading="Remind the group" />
    </>
  );
}

// the drop's card (docs/POOLS.md §6, share cards after every drop): the member's calls on what settled in the last four
// days, right or wrong, with the score; on the home and the Questions page's Settled tab while the drop is fresh
function useDrop(now: number) {
  const { markets, positions } = usePool();
  const { me } = useLeague();
  const cardBrand = useCardBrand();
  const drop = useMemo(() => {
    const fresh = (markets ?? []).filter((m) => m.status === 'resolved' && m.winner_key && m.resolved_at && now - Date.parse(m.resolved_at) < 4 * 864e5);
    const rows = fresh.map((m) => {
      const mine = positions.filter((p) => p.market_id === m.id && p.team_id === me?.id && (p.shares > 0.0001 || p.paid > 0)).sort((a, b) => b.shares - a.shares)[0];
      if (!mine) return null;
      return { q: m.title, answer: m.outcomes.find((o) => o.key === mine.outcome)?.label ?? '', right: mine.outcome === m.winner_key, at: Date.parse(m.resolved_at!) };
    }).filter((r): r is NonNullable<typeof r> => !!r).sort((a, b) => b.at - a.at);
    return rows.length ? { rows, right: rows.filter((r) => r.right).length } : null;
  }, [markets, positions, me?.id, now]);
  const share = () => drop && shareCard({ kind: 'sheet', eyebrow: 'My calls', brand: cardBrand, who: me?.gm_name ?? '', title: drop.right === drop.rows.length ? 'Called every one' : drop.right === 0 ? 'Not my drop' : `${drop.right} of ${drop.rows.length} called`,
    score: `${drop.right}/${drop.rows.length}`, rows: drop.rows.map(({ q, answer, right }) => ({ q, answer, right })) },
    `${drop.right} of ${drop.rows.length} called in ${cardBrand.pool}.`);
  return { drop, share };
}

function DropCard() {
  const now = useNow(60000);
  const { drop, share } = useDrop(now);
  if (!drop) return null;
  return (
    <div className="card-hero flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <div className="label relative text-white/70">This drop</div>
        <div className="relative font-display text-2xl font-extrabold text-white">{drop.right} of {drop.rows.length} called</div>
        <div className="relative text-xs text-white/70">{drop.right === drop.rows.length ? 'Every one. Tell them.' : drop.right === 0 ? 'Next drop is a fresh start.' : 'Your calls on what settled, right and wrong, on one card.'}</div>
      </div>
      <ShareButton className="btn-gold relative w-full shrink-0 sm:w-auto" label="Share my drop" make={() => share() || null} />
    </div>
  );
}

// ───────────── the board ─────────────
export function Questions() {
  const { markets, positions, trades, reload, lost } = usePool();
  const now = useNow(30000);
  // the tab can come from the address (#/questions?tab=settled), so a bell or a card can open the one it means
  const [params] = useSearchParams();
  const asked = params.get('tab');
  const [tab, setTab] = useState<'open' | 'mine' | 'settled'>(asked === 'mine' || asked === 'settled' ? asked : 'open');
  const { me } = useLeague();
  const { drop } = useDrop(now);
  const list = (markets ?? []).filter((m) => tab === 'open' ? m.status === 'open'
    : tab === 'settled' ? m.status !== 'open'
    : positions.some((p) => p.market_id === m.id && p.team_id === me?.id && (p.shares > 0.0001 || p.paid > 0)));
  // the group closing soonest first (a pack's drop questions arrive after its season ones, migration 251), each group
  // soonest first too; settled questions newest first
  const groups = useMemo(() => {
    const g = new Map<string, PoolMarket[]>();
    const key = (m: PoolMarket) => (tab === 'settled' ? -(Date.parse(m.resolved_at ?? m.closes_at) || 0) : Date.parse(m.closes_at) || 0);
    [...list].sort((a, b) => key(a) - key(b) || (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id)
      .forEach((m) => { const k = m.category ?? 'Questions'; g.set(k, [...(g.get(k) ?? []), m]); });
    return [...g.entries()];
  }, [list, tab]);
  return (
    <div className="space-y-5">
      <PageHeader icon={<Sparkles className="h-6 w-6 text-gold" />} title="Questions" sub="Every answer has a price. Call it before your friends do." />
      <div className="flex gap-1.5">
        {(['open', 'mine', 'settled'] as const).map((t) => (
          <button aria-pressed={tab === t} key={t} type="button" onClick={() => setTab(t)} className={`rounded-full px-4 py-1.5 text-sm font-bold transition ${tab === t ? 'bg-gold text-[#2a0a14]' : 'bg-white/[.06] text-mute'}`}>
            {t === 'open' ? 'Open' : t === 'mine' ? 'My calls' : 'Settled'}
          </button>
        ))}
      </div>
      {tab === 'settled' && drop && <DropCard />}
      {markets === null ? (lost ? <LoadError what="the questions" onRetry={reload} /> : <div className="h-40 animate-pulse rounded-3xl bg-white/[.04]" />)
        : !list.length ? <Empty icon="🔮" title={tab === 'mine' ? 'No calls yet' : tab === 'settled' ? 'Nothing settled yet' : markets.length ? 'Nothing open' : 'No questions yet'}>{tab === 'mine' ? 'Pick a question and call it.' : tab === 'open' && !markets.length ? (me?.is_commish ? <Link to="/host" className="btn-gold mt-3 inline-block">Ask the first one</Link> : 'The host is writing them. Check back soon.') : null}</Empty>
        : groups.map(([g, ms]) => (
          <Section key={g} title={g}>
            <div className="grid gap-3 md:grid-cols-2">{ms.map((m) => <MarketCard key={m.id} m={m} positions={positions} trades={trades} />)}</div>
          </Section>
        ))}
      <p className="px-1 text-xs text-mute">{now ? 'Prices are the pool’s chances: they move with every call and add up to 100%.' : null}</p>
    </div>
  );
}

// ───────────── one question ─────────────
export function Question() {
  const { id } = useParams();
  const { me, teams } = useLeague();
  const brand = useBrand();
  const now = useNow(1000);
  const nav = useNavigate();
  const { markets, positions, trades, reload, lost } = usePool();
  const { coins, reloadCoins } = useCoins(me?.id);
  const [trade, setTrade] = useState<{ key: string; side: 'buy' | 'sell' } | null>(null);
  const cardBrand = useCardBrand();
  const m = markets?.find((x) => x.id === Number(id));
  if (markets === null) return lost ? <LoadError what="the question" onRetry={reload} /> : <div className="h-60 animate-pulse rounded-3xl bg-white/[.04]" />;
  if (!m) return <Empty icon="🔮" title="That question isn’t here"><Link to="/questions" className="text-sky-300">Back to the questions</Link></Empty>;
  const p = prices(m.q, Number(m.b));
  const open = isOpen(m, now);
  const held: Record<string, PoolPosition> = Object.fromEntries(positions.filter((x) => x.market_id === m.id && x.team_id === me?.id).map((x) => [x.outcome, x]));
  const mineList = Object.values(held).filter((h) => h.shares > 0.0001 || h.paid > 0);
  const value = mineList.reduce((a, h) => a + h.shares * (p[h.outcome] ?? 0), 0);
  const ts = trades.filter((t) => t.market_id === m.id);
  const holders = new Map<string, number>();
  positions.filter((x) => x.market_id === m.id && x.shares > 0.0001).forEach((x) => holders.set(x.outcome, (holders.get(x.outcome) ?? 0) + 1));
  return (
    <div className="space-y-5">
      <button type="button" onClick={() => nav(-1)} className="reach inline-flex items-center gap-1 text-sm text-mute"><ArrowLeft className="h-4 w-4" />Back</button>
      <div>
        <div className="mb-1 flex flex-wrap gap-x-2 text-[11px] font-bold uppercase tracking-[.14em]">
          {m.category && <span className="text-gold">{m.category}</span>}
          <span className="text-mute">{closesIn(m, now)}</span>
        </div>
        <h1 className="break-words font-display text-[32px] font-extrabold leading-[1.02] text-white">{m.title}</h1>
      </div>
      <div className="card p-4">
        <PriceChart m={m} trades={ts} now={p} />
      </div>

      <div className="space-y-2">
        {m.outcomes.map((o) => {
          const c = answerColor(m, o.key), h = held[o.key];
          return (
            <div key={o.key} className="card flex items-center gap-3 p-3" style={m.winner_key === o.key ? { borderColor: '#34d399aa' } : undefined}>
              <span className="h-10 w-1.5 shrink-0 rounded-full" style={{ background: c }} />
              <div className="min-w-0 flex-1">
                <div className="break-words font-semibold text-white">{o.label} {m.winner_key === o.key && <span className="text-emerald-300">✓</span>}</div>
                <div className="text-xs text-mute">{holders.get(o.key) ?? 0} holding{h && h.shares > 0.0001 ? ` · you: ${Math.floor(h.shares)} shares` : ''}</div>
              </div>
              <div className="num font-display text-2xl font-extrabold" style={{ color: c }}>{pct(p[o.key])}</div>
              {open && me?.role === 'gm' && <button type="button" className="btn-gold btn-sm" onClick={() => setTrade({ key: o.key, side: 'buy' })}>Call</button>}
            </div>
          );
        })}
      </div>

      {mineList.length > 0 && (
        <div className="card p-4">
          <div className="label mb-2">Your position</div>
          {mineList.map((h) => {
            const lbl = m.outcomes.find((o) => o.key === h.outcome)?.label;
            return (
              <div key={h.outcome} className="flex items-center justify-between gap-2 py-1 text-sm">
                <span><b style={{ color: answerColor(m, h.outcome) }}>{lead(lbl)}</b> · {Math.floor(h.shares).toLocaleString()} shares</span>
                <span className="text-mute">{m.status === 'resolved' ? (h.paid ? <b className="text-emerald-300">won <Coins n={h.paid} /></b> : 'no payout') : <>pays <Coins n={Math.floor(h.shares)} /> if right</>}</span>
              </div>
            );
          })}
          {open && <div className="mt-2 flex items-center justify-between text-sm"><span className="text-mute">Worth now</span><b><Coins n={value} /></b></div>}
          {(() => {
            // the card: the call that came in once it settles, else the biggest call still riding
            const won = mineList.filter((h) => h.paid > 0).sort((a, b) => b.paid - a.paid)[0];
            const big = mineList.filter((h) => h.shares > 0.0001).sort((a, b) => b.shares - a.shares)[0];
            const h = m.status === 'resolved' ? won : big;
            if (!h || (m.status !== 'resolved' && m.status !== 'open')) return null;
            const answer = m.outcomes.find((o) => o.key === h.outcome)?.label ?? '';
            const base = { brand: cardBrand, who: me?.gm_name ?? '', question: m.title, answer, answerColor: answerColor(m, h.outcome), staked: Math.max(0, h.cost) };
            return (
              <div className={`mt-3 grid gap-2 ${open ? 'grid-cols-2' : ''}`}>
                {open && <button type="button" className="btn-ghost w-full" onClick={() => setTrade({ key: mineList[0].outcome, side: 'sell' })}>Sell back</button>}
                <ShareButton className={m.status === 'resolved' ? 'btn-gold w-full' : 'btn-ghost w-full'} label={m.status === 'resolved' ? 'Share the win' : 'Share my call'}
                  make={() => (m.status === 'resolved'
                    ? shareCard({ kind: 'won', ...base, won: h.paid }, `Called it in ${cardBrand.pool}: ${answer}.`)
                    : shareCard({ kind: 'call', ...base, chance: h.shares > 0 ? Math.min(0.99, Math.max(0.01, h.cost / h.shares)) : p[h.outcome] ?? 0, pays: h.shares }, `My call in ${cardBrand.pool}: ${answer}.`))} />
              </div>
            );
          })()}
        </div>
      )}

      {!open && m.status === 'open' && (() => {
        // the calls are locked and the host hasn't settled yet (a drop day, from 3 am until the evening): everyone's
        // call on the question, answer by answer, so the group can watch knowing who said what
        const rows = m.outcomes.map((o) => ({ o, who: positions.filter((x) => x.market_id === m.id && x.outcome === o.key && Number(x.shares) >= 1)
          .map((x) => ({ team: teams.find((t) => t.id === x.team_id), shares: Math.floor(Number(x.shares)) })).sort((a, b) => b.shares - a.shares) })).filter((r) => r.who.length);
        const quiet = teams.filter((t) => t.role === 'gm' && t.user_id && !positions.some((x) => x.market_id === m.id && x.team_id === t.id && Number(x.shares) >= 1));
        return (
          <Section title="Where everyone stands" icon={<Sparkles className="h-5 w-5 text-gold" />}>
            {rows.length ? (
              <div className="card divide-y divide-white/[.05] p-1">
                {rows.map(({ o, who }) => (
                  <div key={o.key} className="px-3 py-2.5">
                    <div className="flex items-center gap-2 text-sm"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: answerColor(m, o.key) }} /><b className="min-w-0 flex-1 break-words text-white">{o.label}</b><span className="shrink-0 text-xs text-mute">{who.length} {who.length === 1 ? 'call' : 'calls'}</span></div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {who.map((w) => (
                        <span key={w.team?.id} className={`flex items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2.5 text-xs ring-1 ${w.team?.id === me?.id ? 'bg-gold/15 ring-gold/40 text-white' : 'bg-white/[.05] ring-white/10 text-slate-200'}`}>
                          <TeamBadge team={w.team} size={20} /><span className="font-semibold">{(w.team?.gm_name ?? w.team?.name ?? '').split(' ')[0]}</span><span className="num text-mute">{w.shares}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : <div className="card p-4 text-sm text-mute">Nobody called this one before it closed.</div>}
            <p className="mt-2 px-1 text-xs text-mute">Calls are locked. {quiet.length > 0 ? `${quiet.length === 1 ? `${(quiet[0].gm_name ?? quiet[0].name).split(' ')[0]} sat this one out` : `${quiet.length} sat this one out`}. ` : ''}The host settles it once the episodes are in.</p>
          </Section>
        );
      })()}

      {m.status === 'resolved' && m.winner_key && (() => {
        // who called it: everyone holding the answer that came in, biggest payout first
        const won = positions.filter((x) => x.market_id === m.id && x.outcome === m.winner_key && Number(x.shares) >= 1)
          .map((x) => ({ team: teams.find((t) => t.id === x.team_id), paid: Number(x.paid) || Math.floor(Number(x.shares)), price: Number(x.shares) > 0 ? Number(x.cost) / Number(x.shares) : 0 }))
          .sort((a, b) => b.paid - a.paid);
        const missed = new Set(positions.filter((x) => x.market_id === m.id && x.outcome !== m.winner_key && Number(x.shares) > 0.0001).map((x) => x.team_id)).size;
        return (
          <Section title="Who called it">
            {won.length ? (
              <div className="card divide-y divide-white/[.05] p-1">
                {won.map((w) => (
                  <div key={w.team?.id} className={`flex items-center gap-3 px-3 py-2.5 ${w.team?.id === me?.id ? 'rounded-xl bg-gold/[.07]' : ''}`}>
                    <TeamBadge team={w.team} size={30} />
                    <span className="min-w-0 flex-1"><span className="block break-words font-semibold text-white">{w.team?.gm_name ?? w.team?.name}</span><span className="block text-[11px] text-mute">called at {pct(w.price)}</span></span>
                    <b className="shrink-0 text-emerald-300">+<Coins n={w.paid} /></b>
                  </div>
                ))}
              </div>
            ) : <div className="card p-4 text-sm text-mute">Nobody called it. The long shot came in.</div>}
            {missed > 0 && <p className="mt-2 px-1 text-xs text-mute">{missed} {missed === 1 ? 'player' : 'players'} called something else.</p>}
          </Section>
        );
      })()}

      <div className="card p-4">
        <div className="label mb-1">How it settles</div>
        <p className="text-sm leading-relaxed text-slate-300">{m.rule || 'The host settles it from what airs.'}</p>
        {m.note && <p className="mt-2 text-sm text-emerald-200">Host’s note: {m.note}</p>}
        <p className="mt-2 text-xs text-mute">Up to {m.max_stake} {brand.coin.name.toLowerCase()} a person on this one. A share of the right answer pays <Coin /> 1.</p>
      </div>

      <Section title="Calls on this one">
        {ts.length ? (
          <div className="card divide-y divide-white/[.05] p-1">
            {ts.slice(0, 20).map((t) => {
              const tm = teams.find((x) => x.id === t.team_id);
              return (
                <div key={t.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <TeamBadge team={tm} size={26} />
                  <span className="min-w-0 flex-1"><b>{tm?.gm_name ?? tm?.name}</b> <span className="text-mute">{t.shares > 0 ? 'called' : 'sold'}</span> <b style={{ color: answerColor(m, t.outcome) }}>{m.outcomes.find((o) => o.key === t.outcome)?.label}</b></span>
                  <span className="text-xs text-mute">{ago(t.created_at)}</span>
                </div>
              );
            })}
          </div>
        ) : <div className="card p-4 text-sm text-mute">Nobody has called it yet. The first call sets the price.</div>}
      </Section>
      {me?.is_commish && <HostSettle m={m} onDone={() => { reload(); reloadCoins(); }} />}
      {trade && coins !== null && <TradeSheet m={m} start={trade} coins={coins} held={held} onClose={() => setTrade(null)} onDone={() => { reload(); reloadCoins(); }} />}
    </div>
  );
}

// the host settles or voids a question, with a reason the pool sees
function HostSettle({ m, onDone }: { m: PoolMarket; onDone: () => void }) {
  const { busy, run } = useAction();
  const [win, setWin] = useState<string>('');
  const [note, setNote] = useState('');
  const [closeAt, setCloseAt] = useState('');
  // what the feed says, when the question follows a decided series (migration 273): the host settles with one tap
  const [feed, setFeed] = useState<{ key: string; label: string; series: string } | null>(null);
  useEffect(() => {
    if (m.status !== 'open') return;
    let live = true;
    rpc<{ key: string; label: string; series: string } | null>('pool_feed_answer', { p_market: m.id }).then((a) => { if (live) setFeed(a ?? null); }).catch(() => {});
    return () => { live = false; };
  }, [m.id, m.status]);
  if (m.status === 'void') return null;
  return (
    <div className="card border-gold/25 p-4">
      <div className="label mb-2">Host · settle this question</div>
      {m.status === 'open' && feed && (
        <div className="mb-3 rounded-xl border border-emerald-400/30 bg-emerald-400/[.07] p-3">
          <div className="text-sm text-white"><Ico e="📡" /> The feed has it: <b>{feed.label}</b>{feed.series ? <span className="text-mute"> ({feed.series})</span> : null}</div>
          <button type="button" className="btn-gold mt-2 w-full" disabled={busy}
            onClick={() => confirm(`Settle "${m.title}" as ${feed.label}? Everyone holding it gets paid.`) && run(async () => { await rpc('pool_resolve', { p_market: m.id, p_winner: feed.key, p_note: note || `From the feed: ${feed.label}${feed.series ? `, ${feed.series}` : ''}.` }); onDone(); }, 'Settled')}>
            Settle it as {feed.label}
          </button>
        </div>
      )}
      {m.status === 'open' && (
        <>
          <select aria-label="What happened" className="input w-full" value={win} onChange={(e) => setWin(e.target.value)}>
            <option value="">Pick what happened…</option>
            {m.outcomes.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
          <input className="input mt-2 w-full" placeholder="A note for the pool (optional): which episode, what happened" value={note} onChange={(e) => setNote(e.target.value)} maxLength={400} />
          <button type="button" className="btn-gold mt-2 w-full" disabled={busy || !win}
            onClick={() => confirm(`Settle "${m.title}" as ${m.outcomes.find((o) => o.key === win)?.label}? Everyone holding it gets paid.`) && run(async () => { await rpc('pool_resolve', { p_market: m.id, p_winner: win, p_note: note || null }); onDone(); }, 'Settled')}>
            Settle it
          </button>
          <div className="mt-3 flex gap-2">
            <input className="input min-w-0 flex-1" type="datetime-local" value={closeAt} onChange={(e) => setCloseAt(e.target.value)} aria-label="New closing time" />
            <button type="button" className="btn-ghost shrink-0" disabled={busy || !closeAt} onClick={() => run(async () => { await rpc('pool_edit', { p_market: m.id, p: { closes_at: new Date(closeAt).toISOString() } }); onDone(); }, 'Closing time moved')}>Move close</button>
          </div>
        </>
      )}
      <button type="button" className="btn-ghost mt-3 w-full text-rose-300" disabled={busy}
        onClick={() => confirm('Void it? Every stake goes back, and any payouts are taken back first.') && run(async () => { await rpc('pool_resolve', { p_market: m.id, p_winner: null, p_note: note || null }); onDone(); }, 'Voided; stakes refunded')}>
        Void it and refund everyone
      </button>
    </div>
  );
}

// ───────────── leaders ─────────────
// "Called it": the longest shot to come in so far, the winning call bought at the lowest average price, under even
// money (a call worth at least ten coins at the payout, so a stray share doesn't take it; the bigger payout breaks a tie)
function bestCall(markets: PoolMarket[], positions: PoolPosition[]) {
  let best: { team_id: number; price: number; paid: number; title: string; answer: string } | null = null;
  for (const m of markets) {
    if (m.status !== 'resolved' || !m.winner_key) continue;
    for (const p of positions) {
      if (p.market_id !== m.id || p.outcome !== m.winner_key || Number(p.shares) < 10 || Number(p.cost) <= 0) continue;
      const price = Number(p.cost) / Number(p.shares), paid = Number(p.paid) || Math.floor(Number(p.shares));
      if (price >= 0.5) continue;   // a favourite coming in is no long shot
      if (!best || price < best.price - 1e-9 || (Math.abs(price - best.price) < 1e-9 && paid > best.paid)) {
        best = { team_id: p.team_id, price, paid, title: m.title, answer: m.outcomes.find((o) => o.key === m.winner_key)?.label ?? '' };
      }
    }
  }
  return best;
}

export function PoolLeaders() {
  const { teams, me } = useLeague();
  const cardBrand = useCardBrand();
  const { leaders } = useLeaders();
  const { markets, positions } = usePool();
  const { board, lost, reload } = usePoolScoreboard();
  const [params, setParams] = useSearchParams();
  const best = useMemo(() => bestCall(markets ?? [], positions), [markets, positions]);
  const games = board?.games ?? [];
  const g = games.find((x) => x.key === params.get('g')) ?? games[0];
  const played = useChances(g), chances = (g && chancesTell(g) && played) || null;
  const shareBoard = () => g && shareCard({ kind: 'leaders', brand: cardBrand, title: g.title,
    rows: g.rows.slice(0, 6).map((r) => { const t = teams.find((x) => x.id === r.team_id); const k = kindOf(g.kind);
      return { name: t?.gm_name ?? t?.name ?? '', worth: r.score, rank: r.rank, label: k.coins ? undefined : `${Number.isInteger(r.score) ? r.score : r.score.toFixed(1)} ${k.unit(r.score)}`, color: t?.color ?? cardBrand.color, me: r.team_id === me?.id }; }) },
    `The ${g.title} table in ${cardBrand.pool}.`);
  return (
    <div className="space-y-5">
      <PageHeader icon={<Crown className="h-6 w-6 text-gold" />} title="Table" sub={games.length > 1 ? 'Every game in the pool, ranked. The arrows show today’s moves.' : 'Where everyone stands. The arrows show today’s moves.'} />
      {/* the chances are played out a moment after the table is read, and stand above it: the page waits for both */}
      <Held until={board !== undefined || lost}>{board === undefined && lost ? <LoadError what="the table" onRetry={reload} /> : !g ? board !== undefined && (
        <Empty icon="🏁" title="Nothing to rank yet">{me?.is_commish ? <>The table starts with the first question or game.<Link to="/host" className="btn-gold mx-auto mt-3 block w-fit">Add the first one</Link></> : 'The host is setting the pool up. Check back soon.'}</Empty>
      ) : (
        <>
          <GameChips games={games} sel={g.key} onPick={(key) => setParams({ g: key }, { replace: true })} />
          <Held key={g.key} until={!(chancesTell(g) && played === undefined)}>
            <MyPlace g={g} solo={games.length < 2} />
            {chances && chances.size > 0 && <ChanceCard g={g} chances={chances} />}
            {g.kind === 'questions' && best && (() => {
              const t = teams.find((x) => x.id === best.team_id);
              return (
                <div className="card flex items-center gap-3 p-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gold/15 text-xl" aria-hidden><Ico e="🎯" /></span>
                  <p className="min-w-0 flex-1 text-sm leading-snug text-slate-200"><b className="text-white">{t?.gm_name ?? t?.name}</b> called <span className="text-white">{best.answer}</span> on “{best.title}” at {pct(best.price)}, the longest shot to come in so far. Paid <Coins n={best.paid} />.</p>
                </div>
              );
            })()}
            <BoardRows g={g} extra={g.kind === 'questions' ? (r) => { const l = leaders?.find((x) => x.team_id === r.team_id); return l ? <><Coins n={l.coins} /> in hand</> : null; }
              : chances ? (r) => { const c = chances.get(r.team_id); return c ? <span className={`whitespace-nowrap ${c >= 0.25 ? 'text-emerald-300' : ''}`}>{c > 0 && c < 0.01 ? '<1%' : `${Math.round(c * 100)}%`} to win</span> : null; } : undefined} />
            <ShareButton className="btn-gold w-full py-3" label="Share the table" make={async () => shareBoard()} />
            <p className="px-1 text-center text-sm text-mute"><Link to={newPoolPath('scoreboard_cta')} className="reach font-semibold text-sky-300">Start your own pool</Link></p>
          </Held>
        </>
      )}</Held>
    </div>
  );
}

// ───────────── the host's desk ─────────────
// the host names the pool's main game: the one the home's rank and the Table lead with, whose winner wears the crown.
// Only worth asking once the pool runs more than one game.
function HostCrown() {
  const { board, reload } = usePoolScoreboard();
  const { busy, run } = useAction();
  useHolding(board === undefined);
  const games = board?.games ?? [];
  if (games.length < 2) return null;
  return (
    <Section title="The main game">
      <div className="card space-y-3 p-3">
        <p className="text-sm text-slate-300">The pool’s home ranks everyone by this one, the Table leads with it, and its winner wins the pool.</p>
        <div className="grid gap-2">
          {games.map((g) => (
            <button key={g.key} type="button" disabled={busy || g.crown}
              onClick={() => run(async () => { await rpc('pool_set_crown', { p_game: g.key }); await reload(); }, `${g.title} is the main game`)}
              className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left ring-1 transition ${g.crown ? 'bg-gold/[.12] ring-gold/50' : 'bg-white/[.03] ring-white/10 hover:bg-white/[.06]'}`}>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/[.06] text-lg" aria-hidden>{lead(kindOf(g.kind).icon)}</span>
              <span className="min-w-0 flex-1"><span className="block break-words font-semibold text-white">{g.title}</span><span className="block text-xs text-mute">{g.status === 'open' ? 'On now' : 'Finished'} · {g.members} in it</span></span>
              {g.crown ? <span className="shrink-0 text-sm font-bold text-gold"><Ico e="👑" /> Main</span> : <span className="shrink-0 rounded-full bg-sky-400/10 px-2.5 py-1 text-xs font-bold text-sky-300 ring-1 ring-sky-400/30">Make main</span>}
            </button>
          ))}
        </div>
      </div>
    </Section>
  );
}

export function PoolHost() {
  const { me, league } = useLeague();
  const [hostParams] = useSearchParams();
  const toAdd = hostParams.get('add') === '1';
  useEffect(() => { if (toAdd) goToPart('host-games'); }, [toAdd]);
  const [deleting, setDeleting] = useState(false);
  const brand = useBrand();
  const now = useNow(30000);
  const { markets, drops, reload, lost } = usePool();
  const { busy, run } = useAction();
  const [door, setDoor] = useState(0);
  const [drop, setDrop] = useState({ amount: '250', note: '', at: '' });
  const [open, setOpen] = useState(false);
  const [writing, setWriting] = useState(false);
  if (!me?.is_commish) return <Empty icon="🔒" title="For the host">Only the pool’s host asks and settles the questions.</Empty>;
  // a pool about a show settles from what airs (its questions came from a show's pack); any other pool, an awards night's
  // too, settles from what happened
  const about = aboutOf((markets ?? []).map((m) => m.pack)), show = about !== 'plain';
  const waiting = (markets ?? []).filter((m) => m.status === 'open' && !isOpen(m, now) && !m.source);
  // what's next for the host, in order (a drop night for a first-time host: the questions close by themselves, then
  // they wait to be settled, then the coins drop, then the couple questions get asked)
  const soon = (markets ?? []).filter((m) => isOpen(m, now) && new Date(m.closes_at).getTime() - now < 864e5).sort((x, y) => x.closes_at.localeCompare(y.closes_at));
  const nextDrop = drops.find((d) => new Date(d.at).getTime() > now);
  const next: { icon: string; text: string; to?: string; act?: () => void }[] = [
    ...(soon.length ? [{ icon: '⏳', text: `${soon.length === 1 ? 'One question closes' : `${soon.length} questions close`} ${closesIn(soon[0], now).replace(/^Closes /, '')}. Nothing to do until then: the pool nudges anyone who hasn’t called.`, to: '/questions' }] : []),
    ...(waiting.length ? [{ icon: '⚖️', text: `${waiting.length === 1 ? 'One question has closed and waits on you: settle it' : `${waiting.length} questions have closed and wait on you: settle each`} ${show ? 'from what aired, ' : ''}by its rule.`, to: `/q/${waiting[0].id}` }] : []),
    ...(nextDrop ? [{ icon: '🪙', text: `${nextDrop.amount} ${brand.coin.name.toLowerCase()} for everyone in ${countdown(new Date(nextDrop.at).getTime() - now)} (${nextDrop.note}).` }] : []),
    ...(show ? [] : [{ icon: '✨', text: 'Have questions written for you: say what’s coming up and read the draft before the pool sees it.', act: () => setWriting(true) }]),
    markets && !markets.length
      ? { icon: '✍️', text: 'Ask your first question. A yes or no, a who, or a how many; it closes when you say.', act: () => setOpen(true) }
      : about === 'couples'
        ? { icon: '✍️', text: 'Something to ask? Once the cast is known, the couple questions are ready under Ask, One for each.', act: () => setOpen(true) }
        : { icon: '✍️', text: 'Something to ask? Tap Ask: a yes or no, a who, a how many, or one for each name.', act: () => setOpen(true) },
  ];
  return (
    <div className="space-y-5">
      <PageHeader icon={<Wand2 className="h-6 w-6 text-gold" />} title="Host" sub={show ? 'Ask the questions, settle them from what airs, and keep the coins flowing.' : 'Ask the questions, settle them once the answer is known, and keep the coins flowing.'} right={<button type="button" className="btn-gold inline-flex items-center gap-1.5" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Ask</button>} />
      <Held until={markets !== null || lost}>
      {markets === null && lost && <LoadError what="the questions" onRetry={reload} />}
      <div className="card divide-y divide-white/[.05] p-1">
        <div className="label px-3 pb-1 pt-2">What’s next</div>
        {next.map((n, i) => {
          const inner = <><span className="shrink-0 text-lg" aria-hidden>{lead(n.icon)}</span><span className="min-w-0 flex-1 break-words text-sm leading-snug text-slate-200">{n.text}</span>{(n.to || n.act) && <span className="shrink-0 text-mute">→</span>}</>;
          const cls = 'flex items-center gap-3 px-3 py-2.5 text-left';
          return n.to ? <Link key={i} to={n.to} className={cls}>{inner}</Link> : n.act ? <button key={i} type="button" onClick={n.act} className={`${cls} w-full`}>{inner}</button> : <div key={i} className={cls}>{inner}</div>;
        })}
      </div>
      {!!markets?.length && <Section title={`Waiting on you (${waiting.length})`}>
        {waiting.length ? <div className="space-y-2">{waiting.map((m) => <Link key={m.id} to={`/q/${m.id}`} className="card flex items-center justify-between gap-3 p-3"><span className="min-w-0 break-words font-semibold">{m.title}</span><span className="shrink-0 text-sm text-gold">Settle →</span></Link>)}</div>
          : <div className="card p-4 text-sm text-mute">Nothing to settle. Questions land here when they close.</div>}
      </Section>}
      {/* the pool home's "the playoffs are open" card lands here (#/host?add=1) */}
      <div id="host-games" className="scroll-mt-bar"><HostGames /></div>
      <HostCrown />
      <SoccerRounds onAdded={reload} />
      <Section title="Coin drops">
        <div className="card divide-y divide-white/[.05] p-1">
          {drops.map((d) => <div key={d.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm"><span className="min-w-0 break-words">{d.note}<div className="text-xs text-mute">{new Date(d.at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</div></span><b className={new Date(d.at).getTime() <= now ? 'text-mute' : 'text-gold'}>+{d.amount}</b></div>)}
          {!drops.length && <div className="p-3 text-sm text-mute">No drops scheduled.</div>}
        </div>
        <div className="card mt-2 grid gap-2 p-3 sm:grid-cols-[6rem_1fr_auto]">
          <input className="input" type="number" min={1} value={drop.amount} onChange={(e) => setDrop({ ...drop, amount: e.target.value })} aria-label="Amount" />
          <input className="input" placeholder="What for: bonus night, the reunion" value={drop.note} onChange={(e) => setDrop({ ...drop, note: e.target.value })} maxLength={80} />
          <button type="button" className="btn-ghost" disabled={busy || drop.note.length < 2} onClick={() => run(async () => { await rpc('pool_add_drop', { p_amount: Number(drop.amount), p_note: drop.note, p_at: drop.at ? new Date(drop.at).toISOString() : null }); setDrop({ amount: '250', note: '', at: '' }); reload(); }, `Dropped ${drop.amount} ${brand.coin.name.toLowerCase()}`)}>Drop now</button>
        </div>
      </Section>
      {!!markets?.length && <Section title="All questions">
        <div className="card divide-y divide-white/[.05] p-1">
          {markets.map((m) => <Link key={m.id} to={`/q/${m.id}`} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm"><span className="min-w-0 break-words">{m.title}</span><span className="shrink-0 text-xs text-mute">{closesIn(m, now)}</span></Link>)}
        </div>
      </Section>}
      <AskSheet open={open} onClose={() => setOpen(false)} drops={drops} onAsked={reload} about={about} />
      <WriteSheet open={writing} onClose={() => setWriting(false)} onAsked={reload} />
      {!!markets?.length && <div className="flex items-center gap-2 px-1 text-xs text-mute"><Trophy className="h-4 w-4 shrink-0" /> {show ? 'Questions about a show are about what airs.' : 'Close a question before the answer is known; settle it by the rule you wrote.'}</div>}
      <PoolSeats onLink={() => setDoor((n) => n + 1)} />
      <PoolDoor changed={door} />
      <Section title="Pool settings"><LeagueFeatures only={['usage']} /></Section>
      <Section title="Delete the pool">
        <div className="card flex flex-wrap items-center gap-3 border-red-400/20 p-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-red-500/15 text-red-300"><Trash2 className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1"><div className="font-semibold text-white">Done with {league?.name ?? 'this pool'}?</div><div className="text-xs text-mute">Deletes it for everyone, with every game, pick and coin in it. You type its name to be sure.</div></div>
          <button type="button" className="shrink-0 rounded-xl px-3 py-2 text-sm font-bold text-red-300 ring-1 ring-red-400/40 hover:bg-red-500/10" onClick={() => setDeleting(true)}>Delete…</button>
        </div>
      </Section>
      {league && <DeletePool pool={{ league_id: league.league_id, name: league.name, kind: 'predict' }} open={deleting} onClose={() => setDeleting(false)}
        onDone={() => { location.hash = '#/pools'; location.reload(); }} />}
      </Held>
    </div>
  );
}
