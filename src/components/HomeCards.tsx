// The home screen's windows into the rest of the site: tonight around the NHL, the league's coin bank, the latest
// Book tickets and the latest side-bet results. Each shows a handful of rows and leads to its own page; one with nothing
// to show yet (no coins, no tickets, no settled bets) stays off the page instead of filling Home with empty cards.
import { useKept, useLast } from '../lib/keepState';
import { useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useLeague } from '../lib/store';
import { rpc, supabase } from '../lib/supabase';
import type { NewsStory } from '../lib/nhlhub';
import { useKeptHub } from '../lib/hubKeep';
import { ago, fmtDate, fmtMoney, fmtPts, fmtTime, gmOf } from '../lib/format';
import { betMoves, ticketOutcome } from '../lib/betresults';
import { useBook } from '../lib/book';
import { Coin, Rank, Section, Skeleton, TeamBadge, NhlLogo } from './ui';
import type { TopGame } from './NhlTop';
import { useGameSheet } from './GameSheet';
import { useOverlay } from '../lib/nhlGame';
import type { Bet, BetEntry, CoinBalance, MarketKind } from '../lib/types';
import { useBrand } from '../lib/brand';
import { moneyShown } from '../lib/features';
import { Ico, lead } from './Ico';
import { said } from '../lib/plainWords';

interface Slate { prev?: string | null; games?: TopGame[] }
const LIVE = new Set(['LIVE', 'CRIT']), DONE = new Set(['OFF', 'FINAL']);
const ICON: Record<MarketKind, string> = { winner: '🏒', total: '🥅', ot: '⏱️', prop: '⭐', custom: '🎯', future: '🔮', season_prop: '📅', race: '🏁' };
// a section's link: small to look at, a thumb's height to tap
export const More = ({ to, label }: { to: string; label: string }) => <Link to={to} className="-my-2 flex items-center gap-1 py-2.5 pl-2 text-xs font-semibold text-sky-300">{lead(label)}<ArrowRight size={13} /></Link>;
const status = (g: TopGame) => DONE.has(g.state) ? `Final${g.outcome && g.outcome !== 'REG' ? ' / ' + g.outcome : ''}` : LIVE.has(g.state) ? (g.clock?.intermission ? `Int ${g.period?.n}` : `${g.period?.type === 'REG' ? 'P' + g.period?.n : g.period?.type} ${g.clock?.time ?? ''}`) : fmtTime(g.start);

// NHL centre, top: live games first, else tonight's slate, else last night's finals
export function NhlTopCard() {
  const { leagueDay, players, owner, team } = useLeague();
  const sheet = useGameSheet();
  const { one } = useOverlay();
  // the copy NHL centre's front page opens on, brought up to date behind it; a night with no games shows the last one
  const day = useKeptHub<Slate>('scores', { date: leagueDay }, leagueDay);
  const before = day.data && !day.data.games?.length ? day.data.prev ?? '' : '';
  const night = useKeptHub<Slate>('scores', { date: before }, before, !!before);
  const from = before ? night : day, label = before ? 'Last night' : 'Tonight', failed = day.failed || night.failed;
  // the scores and clocks are the league's own, the same as every page (lib/nhlGame). A reply without its games (the feed
  // hiccuped) reads as no games, not a card stuck loading
  const games = useMemo(() => (from.data ? (from.data.games ?? []).map((g) => one({ ...g, home: { ...g.home, radio: null }, away: { ...g.away, radio: null } })) : null), [from.data, one]);
  // a slate that's on is read again every two minutes for what the scores don't carry; nothing while the page is hidden
  const again = useRef(day.retry);
  again.current = day.retry;
  useEffect(() => {
    const i = setInterval(() => { if (document.visibilityState === 'visible') again.current(); }, 120_000);
    return () => clearInterval(i);
  }, [leagueDay]);
  const byNhl = useMemo(() => { const m = new Map<string, Set<number>>(); for (const [, r] of owner) { const p = players.get(r.player_id); if (!p?.nhl_team) continue; const t = m.get(p.nhl_team) ?? new Set(); t.add(r.team_id); m.set(p.nhl_team, t); } return m; }, [owner, players]);
  const gmsIn = (g: TopGame) => [...new Set([...(byNhl.get(g.home.abbrev) ?? []), ...(byNhl.get(g.away.abbrev) ?? [])])].slice(0, 4);
  const live = games?.filter((g) => LIVE.has(g.state)) ?? [];
  const rows = live.length ? live : (games ?? []);
  // the scores feed didn't answer: no card, rather than one that says there are no games
  if (failed && !games?.length) return null;
  const title = live.length ? '🔴 Live right now' : games?.every((g) => DONE.has(g.state)) && games.length ? `🏒 ${label}: finals` : `🏒 ${label} around the NHL`;
  return (
    <Section title={title} right={<More to="/nhl" label="NHL centre" />}>
      <div className="card divide-y divide-white/[.05]">
        {!games && [0, 1, 2, 3, 4].map((i) => <div key={i} className="px-3 py-1.5"><Skeleton className="h-5" /></div>)}
        {games && games.length === 0 && <div className="p-3 text-sm text-mute">No NHL games today.</div>}
        {rows.slice(0, 5).map((g) => {
          const on = LIVE.has(g.state), done = DONE.has(g.state);
          return (
            <button type="button" key={g.id} onClick={() => sheet.open(g.id)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-white/[.03]">
              <span className={`num fits-14 shrink-0 text-[11px] ${on ? 'font-bold text-red-300' : 'text-mute'}`}>{on && <span className="mr-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />}{status(g)}</span>
              <NhlLogo abbr={g.away.abbrev} src={g.away.logo} size={20} className="h-5 w-5" /><span className="font-semibold">{g.away.abbrev}</span>
              {(done || on) ? <span className="num font-bold">{g.away.score}–{g.home.score}</span> : <span className="text-mute">@</span>}
              <NhlLogo abbr={g.home.abbrev} src={g.home.logo} size={20} className="h-5 w-5" /><span className="font-semibold">{g.home.abbrev}</span>
              <span className="ml-auto flex items-center gap-1">{gmsIn(g).map((t) => <TeamBadge key={t} team={team(t)} size={12} />)}</span>
            </button>
          );
        })}
        {rows.length > 5 && <Link to="/nhl?t=scores" className="block px-3 py-1.5 text-center text-xs text-sky-300">{rows.length - 5} more ›</Link>}
      </div>
    </Section>
  );
}

// Your last night against the best lineup you could have played from the same players (lineup_efficiency): a nudge to
// set lineups (or let the auto-pilot) when points sat on the bench. A points league's GMs only; quiet until a night is in.
export function LastNightCard() {
  const { me, league, leagueDay } = useLeague();
  const [row, setRow] = useKept<{ date: string; points: number; best: number } | null>('home.efficiency', null);
  const on = !!me && me.role !== 'spectator' && league?.phase === 'season' && !league?.categories?.length;
  useEffect(() => {
    if (!on) return;
    const from = new Date(new Date(leagueDay + 'T12:00:00Z').getTime() - 6 * 86400000).toISOString().slice(0, 10);
    const to = new Date(new Date(leagueDay + 'T12:00:00Z').getTime() - 86400000).toISOString().slice(0, 10);
    rpc<{ team_id: number; date: string; game_type: number; points: number; best: number }[]>('lineup_efficiency', { p_from: from, p_to: to })
      .then((rs) => {
        const mine = (rs ?? []).filter((r) => r.team_id === me!.id).sort((a, b) => b.date.localeCompare(a.date))[0];
        setRow(mine ? { date: mine.date, points: Number(mine.points), best: Number(mine.best) } : null);
      }, () => {});
  }, [on, me?.id, leagueDay]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!on || !row || row.best <= 0) return null;
  const left = Math.max(0, row.best - row.points), pct = Math.round((row.points / row.best) * 100);
  const perfect = left < 0.05;
  const autoOn = !!me?.auto_mode && me.auto_mode !== 'off';
  return (
    <Section title="🎯 Lineup check" right={<More to="/performance" label="More" />}>
      <div className="card space-y-2 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <div className="text-sm text-slate-200">{fmtDate(row.date)}: <span className="num font-bold text-white">{fmtPts(row.points)}</span> of a possible <span className="num font-bold text-white">{fmtPts(row.best)}</span></div>
          <div className={`num font-display text-2xl font-extrabold leading-none ${perfect ? 'text-emerald-300' : pct >= 85 ? 'text-slate-100' : 'text-amber-200'}`}>{pct}%</div>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-white/[.06]"><div className={`h-full rounded-full ${perfect ? 'bg-emerald-400' : 'bg-gold'}`} style={{ width: `${Math.max(3, Math.min(100, pct))}%` }} /></div>
        <div className="text-xs text-mute">
          {perfect ? 'Perfect: the best lineup those players could have played.'
            : <>{fmtPts(left)} points sat on the bench that the best lineup would have used. {autoOn
              ? <Link to={`/scoreboard?day=${row.date}`} className="font-semibold text-sky-300">See the night ›</Link>
              : <Link to="/team" className="font-semibold text-sky-300">Let the auto-pilot set it ›</Link>}</>}
        </div>
      </div>
    </Section>
  );
}

// the coin bank: every GM's coins, richest first
export function BankCard() {
  const { teams, team, me } = useLeague();
  const brand = useBrand();
  const [bank, setBank] = useLast<CoinBalance[]>('home.bank', []);
  useEffect(() => { supabase.from('coin_balances').select('*').then(({ data }) => { if (data) setBank(data as CoinBalance[]); }); }, [setBank]);
  // a seat nobody has taken yet holds coins, but it isn't anyone in the bank
  const rows = [...bank].filter((c) => teams.some((t) => t.id === c.team_id && t.role !== 'spectator' && t.user_id)).sort((a, b) => b.balance - a.balance);
  const tie = rows.length > 1 && rows.every((x) => x.balance === rows[0].balance);
  if (rows.length < 2) return null;   // a bank of one says nothing
  return (
    <Section icon={<Coin size={20} />} title={brand.bank} right={<More to="/bets?t=leaders" label="Leaders" />}>
      <div className="card divide-y divide-white/[.06] overflow-hidden" style={{ background: 'linear-gradient(160deg, rgb(var(--gold-rgb)/.10), rgba(15,23,41,.75) 45%)' }}>
        {rows.map((c, i) => (
          <Link to="/bets?t=leaders" key={c.team_id} className={`flex items-center gap-2.5 px-3 py-1.5 ${c.team_id === me?.id ? 'bg-white/[.05]' : ''}`}>
            {tie ? <span className="grid h-7 w-7 place-items-center text-mute">–</span> : <Rank n={i + 1} />}
            <TeamBadge team={team(c.team_id)} size={24} />
            <div className="min-w-0 flex-1 truncate text-sm font-semibold">{gmOf(team(c.team_id))}{c.escrow ? <span className="ml-1 text-[11px] font-normal text-mute">· {c.escrow} in play</span> : null}</div>
            <div className="flex items-center gap-1"><Coin size={14} /><span className="num text-gold-shine font-display font-extrabold">{c.balance.toLocaleString()}</span></div>
          </Link>
        ))}
      </div>
    </Section>
  );
}

// the latest tickets at the Book and what they did
export function TicketsCard() {
  const { team, me } = useLeague();
  const { markets, tickets } = useBook();
  const byId = useMemo(() => new Map(markets.map((m) => [m.id, m])), [markets]);
  if (!tickets.length) return null;
  return (
    <Section title={said('📜 Every ticket')} right={<More to="/bets?t=book" label={said('The Book')} />}>
      <div className="card divide-y divide-white/[.06]">
        {tickets.slice(0, 5).map((t) => {
          const m = byId.get(t.market_id);
          const o = m?.options.find((x) => x.key === t.pick);
          const r = ticketOutcome(m, t);
          return (
            <Link to="/bets?t=book" key={t.id} className={`flex items-center gap-2 px-3 py-1.5 text-sm ${t.team_id === me?.id ? 'bg-white/[.03]' : ''}`}>
              <TeamBadge team={team(t.team_id)} size={20} />
              <div className="min-w-0 flex-1">
                <div className="truncate"><b>{gmOf(team(t.team_id))}</b> · {o?.label ?? t.pick} <span className="text-mute">@ {Number(t.odds).toFixed(2)}</span></div>
                <div className="truncate text-[11px] text-mute">{m ? lead(`${ICON[m.kind]} ${m.title}`) : 'Market'} · {t.coins} <Coin /></div>
              </div>
              <span className={`num shrink-0 font-semibold ${r.label === 'won' ? 'text-emerald-300' : r.label === 'lost' ? 'text-red-300' : 'text-mute'}`}>{r.label === 'open' ? 'open' : r.label === 'void' ? 'void' : `${r.net! > 0 ? '+' : ''}${r.net}`}</span>
            </Link>
          );
        })}
        {tickets.length > 5 && <Link to="/bets?t=book" className="block px-3 py-1.5 text-center text-xs text-sky-300">All {tickets.length} {said('tickets ›')}</Link>}
      </div>
    </Section>
  );
}

// the latest settled side bets and who collected
export function BetResultsCard() {
  const brand = useBrand();
  const { team } = useLeague();
  const [bets, setBets] = useLast<Bet[]>('home.settled', []);
  const [entries, setEntries] = useLast<BetEntry[]>('home.settled.in', []);
  useEffect(() => {
    supabase.from('bets').select('*').eq('status', 'settled').order('settled_at', { ascending: false }).limit(5).then(async ({ data }) => {
      if (!data) return;
      const list = data as Bet[];
      const pools = list.filter((b) => b.kind.startsWith('pool')).map((b) => b.id);
      if (pools.length) { const { data: es } = await supabase.from('bet_entries').select('*').in('bet_id', pools); setEntries((es ?? []) as BetEntry[]); }
      setBets(list);
    });
  }, [setBets, setEntries]);
  if (!bets.length) return null;
  return (
    <Section title={said('📜 Bet results')} right={<More to="/bets" label={said('Side bets')} />}>
      <div className="card divide-y divide-white/[.06]">
        {bets.map((b) => {
          const m = betMoves(b, entries);
          const winners = [...m.entries()].filter(([, x]) => x.won === true).sort((a, c) => c[1].coins - a[1].coins);
          return (
            <Link to="/bets" key={b.id} className="block px-3 py-1.5 text-sm">
              <div className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate font-semibold">{b.title}</span><span className="shrink-0 text-[11px] text-mute">{b.settled_at ? fmtDate(b.settled_at.slice(0, 10)) : ''}</span></div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs">
                {b.push ? <span className="text-mute"><Ico e="🤝" /> {said('Push')}</span> : winners.length === 0 ? <span className="text-mute">No winner</span> : winners.map(([t, x]) => (
                  <span key={t} className="flex items-center gap-1"><TeamBadge team={team(t)} size={13} />{gmOf(team(t))} <b className="text-emerald-300">won{x.coins ? ` +${x.coins} ${brand.coin.emoji}` : ''}{moneyShown() && x.cash ? ` +${fmtMoney(x.cash)}` : ''}</b></span>
                ))}
              </div>
            </Link>
          );
        })}
      </div>
    </Section>
  );
}

// the NHL's latest headlines, for a quick scan from Home (24 October 2026, Patrick): the newest five from NHL.com,
// Sportsnet and ESPN, a star on any that names one of your players, and the full feed in NHL centre. Nothing to show
// (the feed down, or no stories) keeps it off the page.
export function NhlNewsCard() {
  const { players, owner, me } = useLeague();
  // the stories this phone last saw, on NHL centre or here, while the fresh ones are fetched (§9.87)
  const items = useKeptHub<{ items?: NewsStory[] }>('news', {}, 'nhl').data?.items;
  // full names only, so "Miller" alone doesn't tag six players
  const mine = useMemo(() => [...players.values()].filter((p) => p.name.length > 6 && owner.get(p.id)?.team_id === me?.id).map((p) => p.name.toLowerCase()), [players, owner, me?.id]);
  const top = useMemo(() => [...(items ?? [])].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5), [items]);
  if (!top.length) return null;
  const now = Date.now();
  return (
    <Section icon={<span className="text-base leading-none"><Ico e="📰" /></span>} title="NHL news" right={<More to="/nhl?t=news" label="All news" />}>
      <div className="card divide-y divide-white/[.05] overflow-hidden">
        {top.map((s) => {
          const yours = mine.some((n) => `${s.headline} ${s.summary}`.toLowerCase().includes(n));
          return (
            <a key={s.id} href={s.url} target="_blank" rel="noreferrer" className="flex items-start gap-3 px-3 py-2.5 transition hover:bg-white/[.03] active:bg-white/[.05]">
              {s.image ? <img src={s.image} alt="" loading="lazy" className="h-14 w-20 shrink-0 rounded-lg object-cover ring-1 ring-white/10" />
                : <span className="grid h-14 w-20 shrink-0 place-items-center rounded-lg bg-white/[.05] text-xl ring-1 ring-white/10"><Ico e="🏒" /></span>}
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-mute">
                  <b className="font-semibold text-slate-300">{s.source}</b><span>{ago(s.date, now)}</span>
                  {yours && <span className="rounded-full bg-gold/20 px-1.5 py-px text-[10px] font-bold text-gold ring-1 ring-gold/40"><Ico e="⭐" /> Your player</span>}
                </span>
                <span className="mt-0.5 line-clamp-2 text-sm font-semibold leading-snug text-white">{s.headline}</span>
              </span>
            </a>
          );
        })}
      </div>
    </Section>
  );
}

