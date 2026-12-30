// The Book (Garry's in SaK): the league's coin sportsbook. Markets on real NHL games (moneyline, total goals, overtime,
// player props) open every morning and settle themselves from the box scores; season futures (the champion,
// last place, the playoffs, the full-year trophy) and season-long props on every team and the biggest names
// stay open until the trade deadline, re-priced every morning from the standings; any GM can ask the Book for
// a long NHL market (a game later in the week, a race between players or clubs, a line on one of them) and open
// it by taking the first ticket; the commish can add a market on anything verifiable. Stakes leave the bank when
// the ticket is placed; winners are paid stake × odds. Odds move: tonight's markets stay open in play and re-price
// from the score and the clock, the long ones from the standings and the box scores; a ticket keeps the price it
// was bought at. The live prices come from one call (book_live) that the board refreshes as scores change.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLeague, useNow, useSport } from '../lib/store';
import { capFirst, isFinal, isLive } from '../lib/sport';
import { rpc, supabase } from '../lib/supabase';
import type { BookRequest, Game, Market, MarketBet, MarketKind, MarketOption } from '../lib/types';
import { ago, etToday, fmtDate, fmtTime, NHL_TEAMS, gmOf } from '../lib/format';
import { Coin, Empty, LoadError, Section, Sheet, TeamBadge, useAction, NhlLogo } from './ui';
import { BookOpen, Plus, Sparkles } from 'lucide-react';
import { AskBook } from './AskBook';
import { BookChat } from './BookChat';
import { marketChances } from '../lib/betodds';
import { ticketOutcome } from '../lib/betresults';
import { useBrand } from '../lib/brand';
import { useBook, american } from '../lib/book';
import { Ico, lead } from './Ico';
import { useHolding } from './Held';
import { said } from '../lib/plainWords';

const KIND: Record<MarketKind, { icon: string; label: string }> = { winner: { icon: '🏒', label: said('Moneyline') }, total: { icon: '🥅', label: 'Total goals' }, ot: { icon: '⏱️', label: 'Overtime' }, prop: { icon: '⭐', label: said('Player prop') }, custom: { icon: '🎯', label: 'Commish special' }, future: { icon: '🔮', label: 'Season future' }, season_prop: { icon: '📅', label: said('Season prop') }, race: { icon: '🏁', label: 'Race' } };
const SEASON = new Set<MarketKind>(['future', 'season_prop']);
const LONG = new Set<MarketKind>(['future', 'season_prop', 'race']);   // open for days or months, not until puck drop
// what the Book's odds say each option's chance is, with the house edge taken back out
const implied = (opts: MarketOption[]): Record<string, number> => {
  const inv = opts.map((o) => 1 / Math.max(1.01, Number(o.odds)));
  const sum = inv.reduce((a, b) => a + b, 0) || 1;
  return Object.fromEntries(opts.map((o, i) => [o.key, inv[i] / sum]));
};
const GAME_KINDS = new Set<MarketKind>(['winner', 'total', 'ot', 'prop']);
// regulation minutes left, as the Book counts them (0 in overtime or a shootout)
const minutesLeft = (g: Game) => {
  const per = String(g.period ?? '').toUpperCase();
  if (per.includes('OT') || per.includes('SO')) return 0;
  const n = Number(per.replace(/\D/g, '')) || 1;
  const [mm, ss] = String(g.clock ?? '20:00').split(':').map(Number);
  return Math.max(0, (3 - n) * 20 + (mm || 0) + (ss || 0) / 60);
};
// can a ticket still be bought in play? the server has the final say (same rules, plus a fresh score feed)
const inPlayOpen = (m: Market, g: Game | undefined) => !!g && GAME_KINDS.has(m.kind) && ['LIVE', 'CRIT'].includes(g.state) && minutesLeft(g) >= 2 && !/OT|SO/i.test(String(g.period ?? ''));

// the board's live prices: one call, refreshed when a score changes and once a minute while a game is on
function useLiveOdds(markets: Market[], games: Game[]) {
  const sport = useSport();
  const [live, setLive] = useState<Record<string, MarketOption[]>>({});
  const anyLive = games.some((g) => isLive(sport, g.state));
  const scoreKey = games.map((g) => `${g.id}:${g.state}:${g.home_score}:${g.away_score}:${g.period}`).join('|');
  useEffect(() => {
    if (!markets.some((m) => m.status === 'open')) return;
    let alive = true;
    const load = () => rpc<Record<string, MarketOption[]>>('book_live').then((d) => { if (alive && d) setLive(d); }).catch(() => {});
    const t = window.setTimeout(load, 400);
    const i = anyLive ? window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60_000) : 0;
    return () => { alive = false; window.clearTimeout(t); if (i) window.clearInterval(i); };
  }, [scoreKey, anyLive, markets.length]); // eslint-disable-line react-hooks/exhaustive-deps
  return live;
}
const STAKES = [10, 25, 50, 100, 250];
const club = (a?: string) => (a ? NHL_TEAMS[a] ?? a : '');
// decimal odds as the league reads them: "2.10" and "+110"

export function BookTab() {
  const { me, team, players, can, games, sport } = useLeague();
  const brand = useBrand();
  const now = useNow(30_000);
  const { busy, run } = useAction();
  const { markets, tickets, standings, loaded, lost, reload } = useBook();
  useHolding(!loaded && !lost);
  const liveOdds = useLiveOdds(markets, games);
  // the options as priced right now (the stored ones are the opening odds)
  const liveOpts = (m: Market): MarketOption[] => (m.status === 'open' && liveOdds[String(m.id)]) || m.options;
  const priceOf = (m: Market, o: MarketOption) => Number(liveOpts(m).find((x) => x.key === o.key)?.odds ?? o.odds);
  const [filter, setFilter] = useState<'all' | MarketKind>('all');
  const [betting, setBetting] = useState<{ m: Market; o: MarketOption } | null>(null);
  const [stake, setStake] = useState(25);
  const [custom, setCustom] = useState('');
  const [newMarket, setNewMarket] = useState(false);
  const [asking, setAsking] = useState(false);
  const [askStart, setAskStart] = useState<BookRequest | null>(null);
  const [showResults, setShowResults] = useState(false);
  const mine = standings.find((s) => s.team_id === me?.id);
  const open = markets.filter((m) => m.status === 'open' && new Date(m.closes_at).getTime() > now);
  const liveMs = markets.filter((m) => m.status === 'open' && new Date(m.closes_at).getTime() <= now);   // puck's dropped, not settled yet
  const closed = markets.filter((m) => m.status !== 'open');
  // the league's points so far tonight for every player with a prop on the board (live props need them)
  const propIds = [...new Set(markets.filter((m) => m.kind === 'prop' && m.status === 'open' && m.subject.player_id).map((m) => m.subject.player_id!))];
  const [propPts, setPropPts] = useState<Map<string, number>>(new Map());
  useEffect(() => {
    if (!propIds.length) return;
    let alive = true;
    // a read that didn't come back leaves the points as they were: none at all would price a live prop as if he had nothing yet
    const load = () => supabase.from('league_games').select('player_id,date,fpts').in('player_id', propIds).gte('date', etToday())
      .then(({ data }) => { if (alive && data) setPropPts(new Map(data.map((r) => [`${r.player_id}|${r.date}`, Number(r.fpts)]))); });
    load();
    const i = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, 60_000);
    return () => { alive = false; window.clearInterval(i); };
  }, [propIds.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const gameOf = (m: Market) => (m.game_id ? games.find((g) => g.id === m.game_id) : undefined);
  const chanceOf = (m: Market) => LONG.has(m.kind) ? implied(liveOpts(m)) : marketChances(m, gameOf(m), m.subject.player_id ? propPts.get(`${m.subject.player_id}|${m.date}`) ?? 0 : 0, players);
  const bettable = (m: Market) => m.status === 'open' && (new Date(m.closes_at).getTime() > now || inPlayOpen(m, gameOf(m)));
  const myTickets = tickets.filter((t) => t.team_id === me?.id);
  const onMarket = (id: number) => tickets.filter((t) => t.market_id === id);
  const pname = (id?: number) => (id ? players.get(id)?.name ?? `#${id}` : '');

  // open markets grouped by game (the season markets and the custom ones in groups of their own), in start order
  const groups = useMemo(() => {
    const g = new Map<string, { key: string; title: string; when: string; kind: 'game' | 'custom' | 'season' | 'asked' | 'nhl'; ms: Market[] }>();
    for (const m of open.filter((x) => filter === 'all' || x.kind === filter || (filter === 'future' && x.kind === 'season_prop') || (filter === 'race' && x.kind === 'race'))) {
      const key = m.game_id ? `g${m.game_id}` : m.kind === 'race' ? (m.subject.house === 'nhl' ? 'nhl' : 'asked') : SEASON.has(m.kind) ? 'season' : 'custom';
      if (key === 'season' || key === 'asked' || key === 'nhl') {
        if (!g.has(key)) g.set(key, { key, title: key === 'asked' ? '🏁 Races & requests' : key === 'nhl' ? said('🏆 NHL futures') : said('🔮 Season futures & props'), when: key === 'asked' ? '9998' : key === 'nhl' ? '9997' : '9999', kind: key, ms: [] });
        g.get(key)!.ms.push(m);
        continue;
      }
      // props don't carry the clubs: name the game from the schedule, or from any market on it that does
      const gm = m.game_id ? games.find((x) => x.id === m.game_id) : undefined;
      const withClubs = open.find((x) => x.game_id === m.game_id && x.subject.home);
      const away = gm?.away ?? withClubs?.subject.away, home = gm?.home ?? withClubs?.subject.home;
      if (!g.has(key)) g.set(key, { key, title: m.game_id ? `${club(away)} @ ${club(home)}` : 'Commish specials', when: m.closes_at, kind: m.game_id ? 'game' : 'custom', ms: [] });
      g.get(key)!.ms.push(m);
    }
    return [...g.values()].sort((a, b) => a.when.localeCompare(b.when));
  }, [open, filter, games]);

  const place = () => run(async () => {
    if (!betting) return;
    await rpc('place_market_bet', { p_market: betting.m.id, p_pick: betting.o.key, p_coins: stake });
    setBetting(null); reload();
  }, said`Ticket placed: ${stake} ${brand.coin.emoji} on ${betting?.o.label} @ ${betting ? priceOf(betting.m, betting.o).toFixed(2) : ''}`);

  const OptionBtn = ({ m, o }: { m: Market; o: MarketOption }) => {
    const yours = onMarket(m.id).filter((t) => t.team_id === me?.id && t.pick === o.key).reduce((s, t) => s + t.coins, 0);
    const backers = onMarket(m.id).filter((t) => t.pick === o.key);
    const won = m.status === 'settled' && m.winner_key === o.key;
    const price = m.status === 'open' ? priceOf(m, o) : Number(o.odds);
    const moved = m.status === 'open' && Math.abs(price - Number(o.odds)) >= 0.05;
    return (
      <button disabled={!bettable(m) || !can('bets') || me?.role === 'spectator'}
        className={`flex min-w-0 flex-1 flex-col items-center rounded-xl border px-2 py-2 text-center transition active:scale-[.98] disabled:active:scale-100 ${won ? 'border-emerald-400/60 bg-emerald-500/15' : yours ? 'border-sky-400/60 bg-sky-500/15' : 'border-white/[.08] bg-white/[.03] hover:bg-white/[.06]'}`}
        onClick={() => { setBetting({ m, o }); setStake(25); setCustom(''); }}>
        <span className="w-full break-words text-sm font-semibold leading-snug">{o.label}</span>
        <span className="num font-display text-lg font-extrabold text-gold">{price.toFixed(2)} <span className="text-[10px] font-normal text-mute">{american(price)}</span></span>
        {moved && <span className="text-[10px] text-mute">opened {Number(o.odds).toFixed(2)} {price < Number(o.odds) ? '▼' : '▲'}</span>}
        {(() => { const c = chanceOf(m)?.[o.key]; return c != null && m.status === 'open' ? <span className="text-[10px] text-slate-300">{Math.round(c * 100)}% to hit{new Date(m.closes_at).getTime() <= now ? ' · live' : ''}</span> : null; })()}
        {yours > 0 && <span className="text-[10px] text-sky-200">you: {yours} <Coin /></span>}
        {backers.length > 0 && <span className="mt-0.5 flex items-center gap-0.5">{backers.slice(0, 5).map((t) => <TeamBadge key={t.id} team={team(t.team_id)} size={12} />)}</span>}
      </button>
    );
  };

  const MarketRow = ({ m }: { m: Market }) => (
    <div className="px-3 py-2">
      <div className="mb-1.5 flex items-center gap-x-2 text-xs text-mute tight:flex-wrap">
        <span>{lead(KIND[m.kind].icon)} {KIND[m.kind].label}</span>
        <span className="min-w-0 flex-1 break-words font-medium leading-snug text-white tight:order-last tight:basis-full">{m.kind === 'prop' || ((m.kind === 'season_prop' || m.subject.template === 'player_line') && m.subject.player_id) ? <Link to={`/player/${m.subject.player_id}`} className="hover:underline">{m.kind === 'prop' ? pname(m.subject.player_id) : m.title}</Link> : m.title}{m.kind === 'prop' && m.subject.owner ? <span className="ml-1.5 inline-flex items-center gap-1 align-bottom text-mute"><TeamBadge team={team(m.subject.owner)} size={13} />{team(m.subject.owner)?.abbrev}</span> : null}</span>
        {m.status === 'open' && <span className="ml-auto shrink-0">{LONG.has(m.kind) ? `until ${fmtDate(m.closes_at.slice(0, 10))}` : new Date(m.closes_at).getTime() <= now ? (inPlayOpen(m, gameOf(m)) ? <><Ico e="🔴" /> in play</> : said('no more bets')) : m.date > etToday() ? `${fmtDate(m.date)} ${fmtTime(m.closes_at)}` : `puck drop ${fmtTime(m.closes_at)}`}</span>}
      </div>
      <div className={m.options.length > 3 ? 'grid grid-cols-2 gap-1.5 sm:grid-cols-4' : 'flex gap-1.5'}>{m.options.map((o) => <OptionBtn key={o.key} m={m} o={o} />)}</div>
      {m.kind === 'future' && <div className="mt-1 text-[11px] text-mute">{said('Odds move with the standings; a ticket keeps the odds it was placed at.')}</div>}
      {GAME_KINDS.has(m.kind) && m.status === 'open' && new Date(m.closes_at).getTime() <= now && <div className="mt-1 text-[11px] text-mute">{inPlayOpen(m, gameOf(m)) ? said('In play: the price follows the score and the clock, the house keeps 10%. No bets in the last two minutes or in overtime.') : said('Betting is over for this one; it settles at the final.')}</div>}
      {m.kind === 'season_prop' && <div className="mt-1 text-[11px] text-mute">{m.subject.scope === 'team' ? 'Regular-season points, settled the day after the season ends.' : m.subject.stat === 'g' ? 'NHL goals this regular season, settled the day after it ends.' : 'Fantasy points this regular season, settled the day after it ends.'}</div>}
      {(m.subject.terms || (m.created_by && m.kind !== 'custom')) && (
        <div className="mt-1 text-[11px] text-mute">
          {m.created_by && m.kind !== 'custom' && <span className="mr-1 inline-flex items-center gap-1 text-slate-300"><TeamBadge team={team(m.created_by)} size={12} />Asked for by {gmOf(team(m.created_by))} ·</span>}
          {m.subject.terms}
        </div>
      )}
      <Tickets m={m} />
      {(m.created_by || m.subject.house) && me?.is_commish && m.status === 'open' && new Date(m.closes_at).getTime() <= now && !m.game_id && (
        <div className="mt-1.5 flex flex-wrap gap-1 text-[11px]"><span className="text-mute">Settle:</span>{m.options.map((o) => <button key={o.key} className="chip py-0.5" onClick={() => run(async () => { await rpc('commish_settle_market', { p_market: m.id, p_winner: o.key }); reload(); }, 'Settled')}>{o.label} won</button>)}<button className="chip py-0.5 text-red-300" onClick={() => run(async () => { await rpc('commish_settle_market', { p_market: m.id, p_winner: null }); reload(); }, 'Voided')}>Void</button></div>
      )}
    </div>
  );

  // every ticket on a market: who, what, how much, what it pays, and its live chance of cashing
  const Tickets = ({ m }: { m: Market }) => {
    const ts = onMarket(m.id);
    if (!ts.length) return null;
    const c = m.status === 'open' ? chanceOf(m) : null;
    return (
      <div className="mt-1.5 flex flex-wrap gap-1">
        {ts.map((t) => {
          const o = m.options.find((x) => x.key === t.pick);
          const pct = c?.[t.pick];
          const won = m.status === 'settled' ? m.winner_key === t.pick : null;
          return (
            <span key={t.id} className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] ${t.team_id === me?.id ? 'border-sky-400/50 bg-sky-500/10' : 'border-white/[.08] bg-white/[.03]'}`}>
              <TeamBadge team={team(t.team_id)} size={12} />{gmOf(team(t.team_id))}: {t.coins} <Coin /> on {o?.label ?? t.pick} @ {Number(t.odds).toFixed(2)}{t.placed_live ? ' live' : ''} → {Math.round(t.coins * t.odds)}
              {pct != null && <b className={pct >= 0.5 ? 'text-emerald-300' : 'text-amber-200'}>{Math.round(pct * 100)}%</b>}
              {won != null && <b className={won ? 'text-emerald-300' : 'text-red-300'}>{won ? 'won' : 'lost'}</b>}
            </span>
          );
        })}
      </div>
    );
  };

  const Result = ({ m }: { m: Market }) => {
    const win = m.options.find((o) => o.key === m.winner_key);
    const my = onMarket(m.id).filter((t) => t.team_id === me?.id);
    const net = my.reduce((s, t) => s + ((t.payout ?? 0) - t.coins), 0);
    return (
      <div className="flex items-center gap-2 px-3 py-2 text-sm">
        <span className="shrink-0">{lead(KIND[m.kind].icon)}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate">{m.title}</div>
          <div className="text-[11px] text-mute">
            {m.status === 'void' ? said('Void, stakes refunded') : m.status === 'settled' ? <>{win?.label ?? m.winner_key} @ {win?.odds}{m.result?.home != null ? ` · ${m.subject.away} ${m.result.away}, ${m.subject.home} ${m.result.home}${m.result.period && m.result.period !== '3' ? ` (${m.result.period})` : ''}` : ''}{m.result?.value != null ? ` · ${m.result.value} pts` : ''}</> : 'Waiting on the final'}
            {m.created_by && me?.is_commish && m.status === 'open' && <span className="ml-2 inline-flex gap-1">{m.options.map((o) => <button key={o.key} className="chip py-0.5" onClick={() => run(async () => { await rpc('commish_settle_market', { p_market: m.id, p_winner: o.key }); reload(); }, 'Settled')}>{o.label} won</button>)}<button className="chip py-0.5 text-red-300" onClick={() => run(async () => { await rpc('commish_settle_market', { p_market: m.id, p_winner: null }); reload(); }, 'Voided')}>Void</button></span>}
          </div>
        </div>
        {my.length > 0 && <span className={`num shrink-0 font-semibold ${net > 0 ? 'text-emerald-300' : net < 0 ? 'text-red-300' : 'text-mute'}`}>{m.status === 'open' ? said`${my.reduce((s, t) => s + t.coins, 0)} riding` : `${net > 0 ? '+' : ''}${net}`}</span>}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* on a phone its name and the member's own record share a line and the rule runs under them at the card's full
          width: beside the record the rule had a column a hand wide and ran to ten lines. With room, one band as before */}
      <div className="card grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-y-0"
        style={{ background: 'linear-gradient(160deg, rgba(76,195,255,.12), rgba(15,23,41,.75) 55%)' }}>
        <BookOpen size={22} className="col-start-1 row-start-1 text-sky-300 sm:row-span-2" />
        <div className="col-start-2 row-start-1 break-words text-sm font-semibold">{brand.bot.name}{said('’s Book')}</div>
        {mine && (mine.bets > 0 || mine.open_coins > 0) && (
          <div className="col-start-3 row-start-1 text-right text-xs text-mute sm:row-span-2">
            <div><span className={`num font-display text-lg font-extrabold ${mine.net > 0 ? 'text-emerald-300' : mine.net < 0 ? 'text-red-300' : 'text-white'}`}>{mine.net > 0 ? '+' : ''}{mine.net}</span> <Coin /> lifetime</div>
            <div>{mine.wins}-{mine.bets - mine.wins}{mine.open_coins ? said` · ${mine.open_coins} riding` : ''}</div>
          </div>
        )}
        <p className="col-span-3 row-start-2 text-xs text-mute sm:col-span-1 sm:col-start-2">{said('Coins on tonight’s games and stats, on the season (the champion, last place, the playoffs, every team’s points, the biggest names) and on anything you ask for: a game later in the week, a race between players or NHL clubs, a line on one of them. Paid at the odds shown; the Book opens every morning at 9:35 ET and settles itself. 5 to 500')} <Coin /> {said('a ticket.')}</p>
        <div className="col-span-3 row-start-3 mt-1 flex flex-wrap gap-1.5 empty:hidden sm:col-span-1 sm:col-start-4 sm:row-span-2 sm:row-start-1 sm:mt-0">
          {can('bets') && me?.role !== 'spectator' && <button className="btn-blue btn-sm" onClick={() => setAsking(true)}><Sparkles size={14} /> {said('Ask the Book')}</button>}
          {me?.is_commish && <button className="btn-ghost btn-sm" onClick={() => setNewMarket(true)}><Plus size={14} /> Market</button>}
        </div>
      </div>

      <BookChat markets={markets} onPick={(m, o) => { setBetting({ m, o }); setStake(25); setCustom(''); }} onRequest={(r) => { setAskStart(r); setAsking(true); }} />

      {open.length > 0 && (
        <div className="scroll-x flex gap-1">
          {([['all', 'Everything'], ['race', '🏆 NHL & races'], ['future', '🔮 Season'], ['winner', said('🏒 Moneylines')], ['total', '🥅 Totals'], ['ot', '⏱️ Overtime'], ['prop', said('⭐ Props')], ['custom', '🎯 Specials']] as const).filter(([k]) => k === 'all' || open.some((m) => m.kind === k || (k === 'future' && m.kind === 'season_prop'))).map(([k, l]) => (
            <button aria-pressed={filter === k} key={k} className={`shrink-0 rounded-full px-2.5 py-1.5 text-xs font-semibold ${filter === k ? 'bg-sky-500 text-ice' : 'bg-white/[.05] text-mute'}`} onClick={() => setFilter(k)}>{lead(l)}</button>
          ))}
        </div>
      )}

      {lost && <LoadError what={said('the Book')} onRetry={reload} />}
      {loaded && open.length === 0 && (
        <div className="card"><Empty icon="📖" title={said('The Book is closed')}>{markets.length ? `Everything has gone to ${sport.words.start}. Results land as the games go final.` : said('It opens at 9:35 ET on the next game day with moneylines, totals, overtime and player props.')}{can('bets') && me?.role !== 'spectator' ? ' Or ask it for a market on a game later in the week, a player race or an NHL race.' : ''}</Empty></div>
      )}
      {groups.map((g) => (
        <Section key={g.key} title={g.kind === 'custom' ? '🎯 Commish specials' : g.title} right={g.kind === 'game' ? <span className="text-xs text-mute">{fmtDate(g.ms[0].date) === fmtDate(etToday()) ? 'Tonight' : fmtDate(g.ms[0].date)} · {fmtTime(g.when)}</span> : g.kind === 'season' || g.kind === 'nhl' ? <span className="text-xs text-mute">open until {fmtDate(g.ms[0].closes_at.slice(0, 10))}</span> : g.kind === 'asked' ? <button className="text-xs text-sky-300" onClick={() => setAsking(true)}>Ask for one</button> : undefined}>
          <div className="card divide-y divide-white/[.06]">{g.ms.map((m) => <MarketRow key={m.id} m={m} />)}</div>
        </Section>
      ))}

      {liveMs.length > 0 && (
        <Section title="📡 In play" right={<span className="text-xs text-mute">prices move with the score</span>}>
          <div className="space-y-2">
            {[...new Set(liveMs.map((m) => m.game_id ?? 0))].map((gid) => {
              const ms = liveMs.filter((m) => (m.game_id ?? 0) === gid);
              const g = gid ? games.find((x) => x.id === gid) : undefined;
              const state = !g ? '' : isFinal(sport, g.state) ? 'Final · settling' : isLive(sport, g.state) ? `${g.period ?? ''} ${g.clock ?? ''}`.trim() : fmtTime(g.start_utc);
              return (
                <div key={gid} className="card divide-y divide-white/[.06]">
                  <div className="flex items-center gap-2 px-3 py-2 text-sm font-semibold">
                    {g ? <>{g.away} {g.away_score ?? 0} <span className="text-mute">@</span> {g.home} {g.home_score ?? 0}<span className={`ml-auto text-xs ${g && isLive(sport, g.state) ? 'text-live' : 'text-mute'}`}>{state}</span></> : 'Commish specials'}
                  </div>
                  {ms.map((m) => <MarketRow key={m.id} m={m} />)}
                </div>
              );
            })}
          </div>
        </Section>
      )}

      {myTickets.length > 0 && (
        <Section title={said('🎟️ My tickets')}>
          <div className="card divide-y divide-white/[.06]">
            {myTickets.slice(0, 12).map((t) => {
              const m = markets.find((x) => x.id === t.market_id);
              const o = m?.options.find((x) => x.key === t.pick);
              const settled = m && m.status !== 'open';
              const net = settled ? (t.payout ?? 0) - t.coins : null;
              return (
                <div key={t.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                  <span className="shrink-0">{m ? KIND[m.kind].icon : <Ico e={said('🎟️')} />}</span>
                  <div className="min-w-0 flex-1"><div className="truncate">{m?.title ?? 'Market'}</div><div className="text-[11px] text-mute">{o?.label ?? t.pick} @ {Number(t.odds).toFixed(2)} · {t.coins} <Coin /> → {Math.round(t.coins * t.odds)} · {ago(t.created_at, now)}</div></div>
                  <span className={`num shrink-0 font-semibold ${net == null ? 'text-sky-200' : net > 0 ? 'text-emerald-300' : net < 0 ? 'text-red-300' : 'text-mute'}`}>{net == null ? 'open' : m?.status === 'void' ? 'void' : `${net > 0 ? '+' : ''}${net}`}</span>
                </div>
              );
            })}
          </div>
        </Section>
      )}

      {tickets.length > 0 && <EveryTicket markets={markets} tickets={tickets} />}

      {closed.length > 0 && (
        <Section title="Results" right={closed.length > 8 ? <button className="text-xs text-sky-300" onClick={() => setShowResults(!showResults)}>{showResults ? 'Fewer' : `All ${closed.length}`}</button> : undefined}>
          <div className="card divide-y divide-white/[.06]">{[...closed].sort((a, b) => (b.settled_at ?? b.closes_at).localeCompare(a.settled_at ?? a.closes_at)).slice(0, showResults ? 200 : 8).map((m) => <Result key={m.id} m={m} />)}</div>
        </Section>
      )}

      <p className="text-center text-xs text-mute">{said('Moneyline odds come from each club’s points percentage this season plus home ice; totals, overtime and props are fixed lines. Futures are priced from points banked plus what each roster projects to score, tightening as the season runs down. Requested races are priced from each player’s rate (or his projection) and his club’s games left, or from the NHL standings model, and freeze when they open; they settle from the box scores and the standings, a tie refunds everyone, and the Cup waits for the commish. Prices move: tonight’s markets stay open in play and re-price from the score and the clock (10% edge in play, no bets in the last two minutes or overtime, none while the score feed is behind); futures and races re-price from the standings and the box scores. Every ticket keeps the price it was bought at. The house keeps a 5% edge before puck drop (8% on futures and races), ties go to the under, postponed games and scratched players are refunded. Coins only, never cash.')}</p>

      {/* place a ticket */}
      <Sheet open={!!betting} onClose={() => setBetting(null)} title={said('Place a ticket')}>
        {betting && (
          <div className="space-y-3">
            <div className="text-sm"><span className="text-mute">{KIND[betting.m.kind].label} · </span>{betting.m.title}</div>
            <div className="rounded-xl border border-sky-400/40 bg-sky-500/10 p-3 text-center">
              <div className="text-lg font-bold">{betting.o.label}</div>
              <div className="num font-display text-3xl font-extrabold text-gold">{priceOf(betting.m, betting.o).toFixed(2)} <span className="text-sm font-normal text-mute">{american(priceOf(betting.m, betting.o))}</span></div>
              {Math.abs(priceOf(betting.m, betting.o) - Number(betting.o.odds)) >= 0.05 && <div className="text-xs text-mute">opened at {Number(betting.o.odds).toFixed(2)}</div>}
              {new Date(betting.m.closes_at).getTime() <= now && <div className="mt-1 text-xs text-live"><Ico e="🔴" /> {said('In play: you get the Book’s price at the moment you tap')}</div>}
            </div>
            <div>
              <div className="label mb-1">{said('Stake (you have')} <AvailableCoins /> available)</div>
              <div className="flex flex-wrap gap-1.5">
                {STAKES.map((s) => <button aria-pressed={stake === s && !custom} key={s} className={`chip py-1 ${stake === s && !custom ? 'bg-emerald-500 text-ice' : ''}`} onClick={() => { setStake(s); setCustom(''); }}>{s}</button>)}
                <input className="input w-24 py-1" inputMode="numeric" placeholder="other" value={custom} onChange={(e) => { const v = e.target.value.replace(/[^\d]/g, ''); setCustom(v); if (v) setStake(Number(v)); }} />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-white/[.04] px-3 py-2 text-sm"><span className="text-mute">Pays if it hits</span><span className="flex items-center gap-1 font-semibold"><Coin size={14} /> {Math.round(stake * priceOf(betting.m, betting.o))} <span className="text-xs text-mute">(+{Math.round(stake * priceOf(betting.m, betting.o)) - stake})</span></span></div>
            <button className="btn-primary w-full" disabled={busy || stake < 5 || stake > 500} onClick={place}>Place {stake} <Coin /> on {betting.o.label}</button>
            <p className="text-center text-xs text-mute">{LONG.has(betting.m.kind) ? `Open until ${fmtDate(betting.m.closes_at.slice(0, 10))}; settles when the ${betting.m.kind === 'race' ? 'race' : 'season'} has the answer.` : new Date(betting.m.closes_at).getTime() <= now ? 'Open in play until the last two minutes of regulation.' : `Puck drop ${fmtTime(betting.m.closes_at)}, then in play until the last two minutes.`} {said('Stakes leave your bank now; tickets can’t be cancelled. Max 500 a market.')}</p>
          </div>
        )}
      </Sheet>

      <Sheet open={newMarket} onClose={() => setNewMarket(false)} title="New market (commish)">
        <NewMarket onDone={() => { setNewMarket(false); reload(); }} />
      </Sheet>
      <Sheet open={asking} onClose={() => { setAsking(false); setAskStart(null); }} title={said('Ask the Book')}>
        {asking && <AskBook start={askStart ?? undefined} onDone={() => { setAsking(false); setAskStart(null); reload(); }} />}
      </Sheet>
    </div>
  );
}

function AvailableCoins() {
  const { me } = useLeague();
  const [n, setN] = useState<number | null>(null);
  useEffect(() => { if (me) supabase.from('coin_balances').select('balance,escrow').eq('team_id', me.id).maybeSingle().then(({ data }) => setN(data ? data.balance - data.escrow : null)); }, [me?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return <>{n ?? '…'} <Coin /></>;
}

function NewMarket({ onDone }: { onDone: () => void }) {
  const { busy, run } = useAction();
  const [title, setTitle] = useState('');
  const [terms, setTerms] = useState('');
  const [closes, setCloses] = useState(() => { const d = new Date(Date.now() + 86400000); d.setMinutes(0, 0, 0); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); });
  const [opts, setOpts] = useState<{ label: string; odds: string }[]>([{ label: 'Yes', odds: '1.9' }, { label: 'No', odds: '1.9' }]);
  const brand = useBrand();
  const IDEAS = [`Any ${brand.short} player scores a hat trick this week`, 'A goalie posts a shutout tonight', 'Most goals in one game this week: over 8.5', 'A trade goes through before Halloween', 'First GM to use all 10 free pickups'];
  return (
    <div className="space-y-3">
      <input className="input" placeholder={said('What are we betting on?')} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} />
      <div className="scroll-x flex gap-1">{IDEAS.map((i) => <button key={i} className="chip shrink-0 py-1" onClick={() => setTitle(i)}>{i}</button>)}</div>
      <textarea className="input" rows={2} placeholder="How it settles (optional)" value={terms} onChange={(e) => setTerms(e.target.value)} />
      <div>
        <div className="label mb-1">{said('Options and decimal odds (2.00 = double your stake)')}</div>
        {opts.map((o, i) => (
          <div key={i} className="mb-1.5 grid grid-cols-[1fr_90px_36px] gap-1.5">
            <input className="input" placeholder={`Option ${i + 1}`} value={o.label} onChange={(e) => setOpts(opts.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <input aria-label={said`Odds for option ${i + 1}`} className="input" inputMode="decimal" value={o.odds} onChange={(e) => setOpts(opts.map((x, j) => (j === i ? { ...x, odds: e.target.value.replace(/[^\d.]/g, '') } : x)))} />
            <button className="btn-ghost btn-sm" disabled={opts.length <= 2} onClick={() => setOpts(opts.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
        {opts.length < 8 && <button className="btn btn-sm" onClick={() => setOpts([...opts, { label: '', odds: '3' }])}><Plus size={14} /> Option</button>}
      </div>
      <label className="block text-xs text-mute">{said('Betting closes')}<input type="datetime-local" className="input mt-1" value={closes} onChange={(e) => setCloses(e.target.value)} /></label>
      <button className="btn-primary w-full" disabled={busy || title.trim().length < 3 || opts.some((o) => !o.label.trim() || !(Number(o.odds) >= 1.05))} onClick={() => run(async () => {
        await rpc('commish_market', { p: { title, terms: terms || null, options: opts.map((o) => ({ label: o.label, odds: Number(o.odds) })), closes_at: new Date(closes).toISOString() } });
        onDone();
      }, 'Market opened 📖')}>Open the market</button>
      <p className="text-xs text-mute">You settle it by hand from the Results list once it’s decided (or void it to refund everyone). Posted to Trash Talk when it opens.</p>
    </div>
  );
}

// the Book's leaderboard, for the Leaders tab
export function BookLeaders() {
  const { team, me } = useLeague();
  const { standings, tickets, markets, loaded, lost, reload } = useBook();
  useHolding(!loaded && !lost);
  const marketOf = useMemo(() => new Map(markets.map((m) => [m.id, m])), [markets]);
  const rows = [...standings].filter((s) => s.bets > 0 || s.open_coins > 0).sort((a, b) => b.net - a.net);
  if (lost) return <LoadError what={said('the Book')} onRetry={reload} />;
  if (!loaded) return <div className="card h-40 animate-pulse" />;
  if (rows.length === 0) return <div className="card p-4 text-sm text-mute">{said('Nobody has placed a ticket at the Book yet. Opening night is the first slate.')}</div>;
  // streaks from settled tickets, newest first
  const streak = (t: number) => {
    let n = 0, dir: 'W' | 'L' | null = null;
    for (const x of tickets.filter((b) => b.team_id === t)) {
      const m = marketOf.get(x.market_id);
      if (!m || m.status !== 'settled') continue;
      const w = m.winner_key === x.pick ? 'W' : 'L';
      if (!dir) dir = w;
      if (w !== dir) break;
      n++;
    }
    return dir && n > 1 ? `${dir}${n}` : '';
  };
  const sharp = rows.filter((r) => r.bets >= 3).sort((a, b) => b.returned / Math.max(1, b.staked) - a.returned / Math.max(1, a.staked))[0];
  const whale = [...rows].sort((a, b) => b.staked + b.open_coins - (a.staked + a.open_coins))[0];
  return (
    <div className="space-y-2">
      <div className="card divide-y divide-white/[.06] overflow-hidden">
        {rows.map((r, i) => {
          const roi = r.staked ? Math.round(((r.returned - r.staked) / r.staked) * 100) : 0;
          const badges = [sharp?.team_id === r.team_id ? said('🎯 Sharp') : '', whale?.team_id === r.team_id && r.staked + r.open_coins >= 300 ? said('🐳 Whale') : '', r.best_win >= 200 ? '💥 Big hit' : ''].filter(Boolean);
          const st = streak(r.team_id);
          return (
            <div key={r.team_id} className={`flex items-center gap-3 px-3 py-2.5 ${r.team_id === me?.id ? 'bg-white/[.05]' : ''}`}>
              <span className="num fits-5 text-center text-sm text-mute">{i + 1}</span>
              <TeamBadge team={team(r.team_id)} size={28} />
              <div className="min-w-0 flex-1"><div className="truncate text-sm font-bold">{gmOf(team(r.team_id))} {badges.map((b) => <span key={b} className="ml-1 rounded bg-white/[.08] px-1 text-[10px] font-normal">{lead(b)}</span>)}</div>
                <div className="text-[11px] text-mute">{r.wins}-{r.bets - r.wins}{st && <> · <Ico e={st.startsWith('W') ? '🔥' : '🧊'} /> {st}</>} {said('· staked')} {r.staked}{r.open_coins ? said` · ${r.open_coins} riding` : ''}{r.staked ? said` · ROI ${roi > 0 ? '+' : ''}${roi}%` : ''}</div></div>
              <span className={`num font-display text-lg font-extrabold ${r.net > 0 ? 'text-emerald-300' : r.net < 0 ? 'text-red-300' : 'text-mute'}`}>{r.net > 0 ? '+' : ''}{r.net}</span>
            </div>
          );
        })}
      </div>
      <p className="px-1 text-xs text-mute">{said('Net coins won or lost at the Book.')} <Ico e="🎯" /> {said('Sharp: best return per coin staked (3+ tickets).')} <Ico e="🐳" /> {said('Whale: most coins put through.')} <Ico e="💥" /> {said('Big hit: a single ticket that cleared 200.')}</p>
    </div>
  );
}

// every ticket anyone has placed at the Book: who, on what, for how much, and how it went
export function EveryTicket({ markets, tickets }: { markets: Market[]; tickets: MarketBet[] }) {
  const { team, teams, me } = useLeague();
  const [who, setWho] = useState<number | 'all'>('all');
  const [all, setAll] = useState(false);
  const byId = useMemo(() => new Map(markets.map((m) => [m.id, m])), [markets]);
  const outcome = (t: MarketBet) => ticketOutcome(byId.get(t.market_id), t);
  const gms = teams.filter((t) => tickets.some((x) => x.team_id === t.id));
  const totals = gms.map((t) => {
    const mine = tickets.filter((x) => x.team_id === t.id).map(outcome);
    return { t, net: mine.reduce((s, o) => s + (o.net ?? 0), 0), w: mine.filter((o) => o.label === 'won').length, l: mine.filter((o) => o.label === 'lost').length, open: mine.filter((o) => o.label === 'open').length };
  }).sort((a, b) => b.net - a.net);
  const rows = tickets.filter((t) => who === 'all' || t.team_id === who);
  return (
    <Section title={said('📜 Every ticket')} right={<span className="text-xs text-mute">{tickets.length} placed</span>}>
      <div className="scroll-x mb-2 flex gap-1">
        <button aria-pressed={who === 'all'} className={`chip shrink-0 py-1 ${who === 'all' ? 'bg-sky-500 text-ice' : ''}`} onClick={() => setWho('all')}>Everyone</button>
        {totals.map(({ t, net, w, l, open }) => (
          <button aria-pressed={who === t.id} key={t.id} className={`chip shrink-0 items-center gap-1 py-1 ${who === t.id ? 'bg-sky-500 text-ice' : ''}`} onClick={() => setWho(t.id)}>
            <TeamBadge team={t} size={14} />{gmOf(t)} <b className={net > 0 ? 'text-emerald-300' : net < 0 ? 'text-red-300' : ''}>{net > 0 ? '+' : ''}{net}</b>
            <span className="text-[10px] text-mute">{w}-{lead(l)}{open ? ` · ${open} open` : ''}</span>
          </button>
        ))}
      </div>
      <div className="card divide-y divide-white/[.06]">
        {(all ? rows : rows.slice(0, 15)).map((t) => {
          const m = byId.get(t.market_id);
          const o = m?.options.find((x) => x.key === t.pick);
          const r = outcome(t);
          return (
            <div key={t.id} className={`flex items-center gap-2 px-3 py-2 text-sm ${t.team_id === me?.id ? 'bg-white/[.03]' : ''}`}>
              <TeamBadge team={team(t.team_id)} size={22} />
              <div className="min-w-0 flex-1">
                <div className="truncate"><b>{gmOf(team(t.team_id))}</b> · {o?.label ?? t.pick} <span className="text-mute">@ {Number(t.odds).toFixed(2)}</span></div>
                <div className="truncate text-[11px] text-mute">{m ? lead(`${KIND[m.kind].icon} ${m.title}`) : 'Market'} · {t.coins} <Coin /> to win {Math.round(t.coins * t.odds) - t.coins} · {fmtDate(m?.date ?? t.created_at.slice(0, 10))}</div>
              </div>
              <span className={`num shrink-0 text-right font-semibold ${r.label === 'won' ? 'text-emerald-300' : r.label === 'lost' ? 'text-red-300' : 'text-mute'}`}>
                {r.label === 'open' ? 'open' : r.label === 'void' ? 'void' : `${r.net! > 0 ? '+' : ''}${r.net}`}
              </span>
            </div>
          );
        })}
      </div>
      {rows.length > 15 && <button className="mt-1 w-full text-center text-xs text-sky-300" onClick={() => setAll(!all)}>{all ? 'Fewer' : said`All ${rows.length} tickets`}</button>}
      <p className="mt-1 px-1 text-[11px] text-mute">{said('Net = what a ticket paid minus its stake. Void tickets were refunded.')}</p>
    </Section>
  );
}

// The Book inside a game (NHL centre's game sheet): every market the Book has on this game (the moneyline, total goals,
// overtime and the player props), priced live like the board, with the bet slip right under the pick. The same
// place_market_bet as the Book page, so the same limits and in-play rules apply.
type GameClub = { abbrev: string; logo: string | null };
export function GameBook({ gameId, away, home }: { gameId: number; away: GameClub; home: GameClub }) {
  const { me, team, players, can, games, sport } = useLeague();
  const brand = useBrand();
  const now = useNow(15_000);
  const { busy, run } = useAction();
  const { markets, tickets, loaded, lost, reload } = useBook();
  const liveOdds = useLiveOdds(markets, games);
  const [pick, setPick] = useState<{ m: Market; o: MarketOption } | null>(null);
  const [stake, setStake] = useState(25);
  const [custom, setCustom] = useState('');
  const g = games.find((x) => x.id === gameId);
  const ms = markets.filter((m) => m.game_id === gameId && m.status === 'open');
  const settled = markets.filter((m) => m.game_id === gameId && m.status !== 'open');
  // the league's points so far tonight for the players with a prop, for the live chances
  const [pts, setPts] = useState<Map<number, number>>(new Map());
  const propIds = ms.filter((m) => m.kind === 'prop' && m.subject.player_id).map((m) => m.subject.player_id!);
  useEffect(() => {
    if (!propIds.length) return;
    let alive = true;
    const load = () => supabase.from('league_games').select('player_id,fpts').eq('game_id', gameId)
      .then(({ data }) => { if (alive) setPts(new Map((data ?? []).map((r) => [r.player_id as number, Number(r.fpts)]))); });
    load();
    const i = g && isLive(sport, g.state) ? window.setInterval(load, 60_000) : 0;
    return () => { alive = false; if (i) window.clearInterval(i); };
  }, [gameId, propIds.join(), g?.state]); // eslint-disable-line react-hooks/exhaustive-deps

  const opts = (m: Market) => (liveOdds[String(m.id)] ?? m.options);
  const price = (m: Market, o: MarketOption) => Number(opts(m).find((x) => x.key === o.key)?.odds ?? o.odds);
  const chances = (m: Market) => marketChances(m, g, m.subject.player_id ? pts.get(m.subject.player_id) ?? 0 : 0, players);
  const open = (m: Market) => new Date(m.closes_at).getTime() > now || inPlayOpen(m, g);
  const canBet = can('bets') && me?.role !== 'spectator';
  const inPlay = ms.some((m) => new Date(m.closes_at).getTime() <= now);
  const mineOn = tickets.filter((t) => t.team_id === me?.id && [...ms, ...settled].some((m) => m.id === t.market_id));
  const find = (k: MarketKind) => ms.find((m) => m.kind === k);
  const winner = find('winner'), total = find('total'), ot = find('ot');
  const props = ms.filter((m) => m.kind === 'prop');

  const choose = (m: Market, o: MarketOption) => { if (!canBet || !open(m)) return; setPick(pick?.m.id === m.id && pick.o.key === o.key ? null : { m, o }); setStake(25); setCustom(''); };
  const place = () => run(async () => {
    if (!pick) return;
    await rpc('place_market_bet', { p_market: pick.m.id, p_pick: pick.o.key, p_coins: stake });
    setPick(null); reload();
  }, said`Ticket placed: ${stake} ${brand.coin.emoji} on ${pick?.o.label} @ ${pick ? price(pick.m, pick.o).toFixed(2) : ''}`);

  // one price on the board: the pick, the odds big in gold, the chance under it; picked, it lights up
  const priceBtn = (m: Market, o: MarketOption, big?: { logo: string | null; abbrev: string }) => {
    const p = price(m, o);
    const c = chances(m)?.[o.key];
    const on = pick?.m.id === m.id && pick.o.key === o.key;
    const yours = tickets.filter((t) => t.market_id === m.id && t.team_id === me?.id && t.pick === o.key).reduce((s, t) => s + t.coins, 0);
    return (
      <button aria-pressed={on} key={o.key} disabled={!canBet || !open(m)} onClick={() => choose(m, o)}
        className={`relative flex min-w-0 flex-1 flex-col items-center rounded-xl border px-2 text-center transition active:scale-[.97] disabled:opacity-60 disabled:active:scale-100 ${big ? 'py-2.5' : 'py-1.5'} ${on ? 'border-gold bg-gold/15 shadow-[0_0_20px_-6px_rgb(var(--gold-rgb)/.7)]' : yours ? 'border-sky-400/60 bg-sky-500/10' : 'border-white/10 bg-black/20 hover:border-white/25 hover:bg-white/[.05]'}`}>
        {big ? (
          <span className="flex items-center gap-1.5 text-sm font-bold"><NhlLogo abbr={big.abbrev} src={big.logo} size={28} className="h-7 w-7" />{big.abbrev}</span>
        ) : <span className="w-full truncate text-xs font-semibold text-slate-200">{o.label}</span>}
        <span className={`num font-display font-extrabold leading-tight text-gold ${big ? 'text-2xl' : 'text-lg'}`}>{p.toFixed(2)}</span>
        <span className="text-[10px] text-mute">{[american(p), c != null ? `${Math.round(c * 100)}%` : ''].filter(Boolean).join(' · ')}</span>
        {yours > 0 && <span className="absolute -top-1.5 right-1 rounded-full bg-sky-500 px-1.5 text-[9px] font-bold text-ice">{yours} <Coin /></span>}
      </button>
    );
  };

  // the slip, under the market it belongs to
  const slip = (m: Market) => pick && pick.m.id === m.id && (
    <div className="mt-2 animate-pop space-y-2 rounded-xl border border-gold/40 bg-gradient-to-br from-gold/15 to-black/20 p-2.5">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="min-w-0 truncate font-semibold">{pick.o.label}{m.kind === 'prop' ? ` · ${players.get(m.subject.player_id!)?.name ?? ''}` : ''}</span>
        <span className="num shrink-0 font-display text-xl font-extrabold text-gold">{price(m, pick.o).toFixed(2)}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {STAKES.map((s) => <button aria-pressed={stake === s && !custom} key={s} className={`chip py-1 ${stake === s && !custom ? 'bg-gold text-ice' : ''}`} onClick={() => { setStake(s); setCustom(''); }}>{s}</button>)}
        <input className="input w-20 py-1" inputMode="numeric" placeholder="other" value={custom} onChange={(e) => { const v = e.target.value.replace(/[^\d]/g, ''); setCustom(v); if (v) setStake(Number(v)); }} />
      </div>
      <div className="flex items-center justify-between text-xs"><span className="text-mute">You have <AvailableCoins /> · pays if it hits</span><span className="flex items-center gap-1 font-semibold"><Coin size={13} /> {Math.round(stake * price(m, pick.o))} <span className="text-mute">(+{Math.round(stake * price(m, pick.o)) - stake})</span></span></div>
      <div className="flex gap-2">
        <button className="btn-primary flex-1" disabled={busy || stake < 5 || stake > 500} onClick={place}>Place {stake} <Coin /></button>
        <button className="btn-ghost" onClick={() => setPick(null)}>Cancel</button>
      </div>
      {new Date(m.closes_at).getTime() <= now && <div className="text-[11px] text-live"><Ico e="🔴" /> {said('In play: you get the Book’s price at the moment you tap.')}</div>}
    </div>
  );

  const label = (t: string) => <div className="mb-1 text-[11px] font-bold uppercase tracking-[.16em] text-mute">{t}</div>;

  if (lost) return <LoadError what={said('the Book’s lines')} onRetry={reload} />;
  if (!loaded) return <div className="card h-28 animate-pulse" />;
  if (!ms.length && !mineOn.length) {
    return (
      <div className="rounded-2xl border border-white/10 bg-white/[.03] p-3 text-center text-xs text-mute">
        {settled.length ? said`${brand.bot.name}’s Book has settled its lines on this game, and you had no ticket on it.` : said`${brand.bot.name}’s Book has no lines on this game${g && isFinal(sport, g.state) ? '' : ' yet; they go up the morning of the game'}.`} <Link to="/bets" className="text-sky-300 underline">{said('The Book')}</Link>
      </div>
    );
  }
  const wc = winner ? chances(winner) : null;
  return (
    <div className="relative overflow-hidden rounded-2xl border border-gold/25 bg-gradient-to-br from-gold/[.10] via-white/[.03] to-transparent p-3">
      <BookOpen className="pointer-events-none absolute -right-6 -top-6 h-32 w-32 text-gold/[.06]" aria-hidden />
      <div className="relative space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="font-display text-lg font-extrabold"><Ico e="📖" /> {brand.bot.name}{said('’s Book')}</div>
          <div className="text-right text-[11px] text-mute">{inPlay ? <span className="font-semibold text-live"><Ico e="🔴" /> In play</span> : winner ? `${capFirst(sport.words.start)} ${fmtTime(winner.closes_at)}` : ''}{canBet && <div>You have <AvailableCoins /></div>}</div>
        </div>
        {winner && (
          <div>
            {label('Who wins')}
            <div className="flex gap-2">{(['away', 'home'] as const).map((k) => { const o = winner.options.find((x) => x.key === k); return o ? priceBtn(winner, o, k === 'away' ? away : home) : null; })}</div>
            {wc && wc.away != null && wc.home != null && (
              <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-white/10">
                <div className="bg-sky-400/80" style={{ width: `${Math.round(wc.away * 100)}%` }} /><div className="flex-1 bg-gold/80" />
              </div>
            )}
            {slip(winner)}
          </div>
        )}
        {(total || ot) && (
          <div className="grid gap-3 sm:grid-cols-2">
            {total && <div>{label(`Total goals · ${total.subject.line ?? ''}`)}<div className="flex gap-1.5">{total.options.map((o) => priceBtn(total, o))}</div>{slip(total)}</div>}
            {ot && <div>{label('Overtime')}<div className="flex gap-1.5">{ot.options.map((o) => priceBtn(ot, o))}</div>{slip(ot)}</div>}
          </div>
        )}
        {props.length > 0 && (
          <div>
            {label(`${brand.short} points tonight`)}
            <div className="space-y-2">
              {props.map((m) => {
                const pl = m.subject.player_id ? players.get(m.subject.player_id) : undefined;
                const o = m.subject.owner ? team(m.subject.owner) : undefined;
                const sofar = m.subject.player_id ? pts.get(m.subject.player_id) : undefined;
                return (
                  <div key={m.id}>
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <Link to={`/player/${m.subject.player_id}`} className="block text-sm font-semibold leading-tight hover:underline">{pl?.name ?? m.title}</Link>
                        <div className="flex items-center gap-1 text-[10px] text-mute">{o && <><TeamBadge team={o} size={12} />{gmOf(o)}</>}{sofar != null && <span className="text-slate-300"> · {sofar.toFixed(1)} so far</span>}</div>
                      </div>
                      <div className="flex w-[58%] shrink-0 gap-1.5">{m.options.map((x) => priceBtn(m, x))}</div>
                    </div>
                    {slip(m)}
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {mineOn.length > 0 && (
          <div>
            {label(said('Your tickets on this game'))}
            <div className="flex flex-wrap gap-1">
              {mineOn.map((t) => {
                const m = [...ms, ...settled].find((x) => x.id === t.market_id)!;
                const o = m.options.find((x) => x.key === t.pick);
                const won = m.status === 'settled' ? m.winner_key === t.pick : null;
                return <span key={t.id} className={`rounded-full border px-2 py-0.5 text-[11px] ${won === true ? 'border-emerald-400/50 bg-emerald-500/10 text-emerald-200' : won === false ? 'border-red-400/40 bg-red-500/10 text-red-200' : 'border-sky-400/40 bg-sky-500/10'}`}>{t.coins} <Coin /> on {m.kind === 'prop' ? `${players.get(m.subject.player_id!)?.name.split(' ').slice(-1)[0]} ` : ''}{o?.label ?? t.pick} @ {Number(t.odds).toFixed(2)} → {Math.round(t.coins * t.odds)}{won != null ? (won ? ' · won' : ' · lost') : ''}</span>;
              })}
            </div>
          </div>
        )}
        <div className="text-[10px] text-mute">{said('Stakes leave your bank when you place; winners are paid stake × odds. Open in play until the last two minutes of regulation.')} <Link to="/bets" className="text-sky-300 underline">Full board</Link></div>
      </div>
    </div>
  );
}
