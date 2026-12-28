import { Fragment, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { usePlayerInfo } from '../lib/playerInfo';
import { Sparkline } from './charts';
import { useNavigate } from 'react-router-dom';
import { useLeague, useSport } from '../lib/store';
import { isFinal, isLive, periodShort } from '../lib/sport';
import { rpc, supabase } from '../lib/supabase';
import type { Game, Player } from '../lib/types';
import { clubGlow, injuryBack, fmtDate, fmtPts, fmtTime, gameLine, injuryBadge, NHL_COLORS, NHL_TEAMS, STAT_LABELS } from '../lib/format';
import { Headshot, LiveDot, NhlLogo, Pos, Sheet, TeamBadge, TeamName, useAction, slides } from './ui';
import { careerCell, careerGaps, careerPoints, careerRows, type CareerRow } from '../lib/career';
import { ownLately, ownLine } from '../lib/playerstats';
import { ProjOutlook } from './ProjOutlook';
import { LatestNews, PlayerNewsList, usePlayerNews } from './PlayerNews';
import { GameStatusBox, GameStatusChip, NewsDot } from './GameStatus';
import { InjuryReport } from './InjuryReport';
import { useBrand } from '../lib/brand';
import { useWatchlist } from '../lib/watchlist';
import { Ico, lead } from './Ico';

// the add chooser (his numbers beside your roster's, with the scouting behind them) loads when a GM taps Add
const AddPlayerPanel = lazy(() => import('./AddPlayer').then((m) => ({ default: m.AddPlayerPanel })));

// a player named in a sentence (an offer, a list): the name, his injury and tonight's status, and the news dot, all
// opening his card in place (lib/playerInfo)
export function PlayerTag({ p, className = '' }: { p: Player; className?: string }) {
  const open = usePlayerInfo();
  const b = injuryBadge(p.injury_status);
  return (
    <span className={`inline-flex min-w-0 flex-wrap items-center gap-1 align-middle ${className}`}>
      {open ? <button type="button" className="-mx-1 -my-1.5 px-1 py-1.5 text-left font-semibold text-slate-100 decoration-white/30 underline-offset-2 hover:underline" onClick={(e) => { e.stopPropagation(); open(p.id); }}>{p.name}</button>
        : <span className="font-semibold">{p.name}</span>}
      {b && (open ? <button type="button" aria-label={`${b.label}: ${p.name}’s injury report`} className={`chip shrink-0 cursor-pointer ${b.cls} hover:brightness-125`} title={[p.injury_part, injuryBack(p.injury_return), p.injury_note].filter(Boolean).join(' · ') || 'Tap for the injury report'} onClick={(e) => { e.stopPropagation(); open(p.id); }}>{b.label}</button>
        : <span className={`chip shrink-0 ${b.cls}`} title={[p.injury_part, injuryBack(p.injury_return), p.injury_note].filter(Boolean).join(' · ')}>{b.label}</span>)}
      <GameStatusChip id={p.id} onClick={open ? () => open(p.id) : undefined} />
      <NewsDot id={p.id} onClick={open ? () => open(p.id, 'news') : undefined} />
    </span>
  );
}

// one-line player row used everywhere
// `wrap`: on a narrow phone the name and the matchup wrap onto more lines instead of being cut off (the lineup uses it,
// where the opponent and the puck drop matter most)
// `onInfo`: the injury, tonight's status and the news dot open the player's card where the row is (a trade, a lineup),
// with the news tab first when it was the news dot, so a GM can weigh it without leaving the page
// The name and its chips wrap wherever a phone has no room for them on one line, and the opponent with the clock goes whole
// to a line of its own when the positions leave it none: a name is never cut short (28 December 2026). `wrap`: the roomier
// row, with the game in a chip of its own
// badges: small marks drawn right after the name (the lineup's forward line or pair, a light night)
// game: the game to show beside him (null for none); left out, it's his club's game tonight
// The whole row answers a finger; to a keyboard, or on a phone read aloud, his name is the button, and pressing it bubbles up
// to the row like the finger's tap (§9.151). `say`: the tap belongs to the line around this row (the lineup, the players
// list), and these are the words for it
// dim: gone quiet, because he's taken; 'soft' for a starter with no game
export function PlayerRow({ p, right, onClick, say, sub, dim, onInfo: given, wrap, badges, game }: { p: Player; right?: ReactNode; onClick?: () => void; say?: string; sub?: ReactNode; dim?: boolean | 'soft'; onInfo?: (tab?: 'news') => void; wrap?: boolean; badges?: ReactNode; game?: Game | null }) {
  const { gamesByTeam } = useLeague();
  const open = usePlayerInfo();
  const onInfo = given ?? (open ? (tab?: 'news') => open(p.id, tab) : undefined);
  const sport = useSport();
  const g = game === undefined ? gamesByTeam(p.nhl_team) : game ?? undefined;
  const opp = g ? (g.home === p.nhl_team ? `vs ${g.away}` : `@ ${g.home}`) : null;
  const live = g && isLive(sport, g.state);
  const named = `min-w-0 break-words font-semibold leading-tight ${dim === true ? 'text-mute' : ''}`;
  return (
    <div onClick={onClick} className={`flex min-w-0 items-center gap-2.5 ${onClick ? 'cursor-pointer' : ''} ${dim === 'soft' ? 'opacity-85' : ''}`}>
      <span className={`shrink-0 ${dim === true ? 'faded' : ''}`}><Headshot p={p} size={wrap ? 38 : 40} /></span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          {onClick || say ? <button type="button" aria-label={say} className={`-my-1 py-1 text-left ${named}`}>{p.name}</button> : <span className={named}>{p.name}</span>}
          {badges}
          {(() => {
            const b = injuryBadge(p.injury_status);
            if (!b) return null;
            return onInfo
              ? <button type="button" aria-label={`${b.label}: ${p.name}’s injury report`} className={`chip shrink-0 cursor-pointer ${b.cls} hover:brightness-125`} title={[p.injury_part, injuryBack(p.injury_return), p.injury_note].filter(Boolean).join(' · ') || 'Tap for the injury report'}
                  onClick={(e) => { e.stopPropagation(); onInfo(); }}>{b.label}</button>
              : <span className={`chip shrink-0 ${b.cls}`} title={[p.injury_part, injuryBack(p.injury_return), p.injury_note].filter(Boolean).join(' · ')}>{b.label}</span>;
          })()}
          {/* retired, unsigned or in the minors: nhl-sync's roster check marks him */}
          {p.status === 'unrostered' && <span className="chip shrink-0 bg-white/[.06] text-mute" title="Not on any NHL roster: retired, unsigned or playing elsewhere">Not in NHL</span>}
          <GameStatusChip id={p.id} onClick={onInfo ? () => onInfo() : undefined} />
          <NewsDot id={p.id} onClick={onInfo ? () => onInfo('news') : undefined} />
        </div>
        <div className={wrap ? 'mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-mute' : 'flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-mute'}>
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
          <span className="font-semibold text-slate-400">{p.nhl_team ?? 'FA'}</span>
          <span>·</span>
          <span>{p.elig.join('/')}</span></span>
          {opp && (
            <span className={`inline-flex items-center gap-1 whitespace-nowrap ${wrap ? 'rounded-md bg-white/[.06] px-1.5 py-px' : ''} ${live ? 'font-semibold text-red-300' : 'text-slate-300'}`}>
              {live && <LiveDot />}<span className="truncate">{opp} · {live ? `${periodShort(sport, g!.period)} ${g!.clock ?? ''}`
                : isFinal(sport, g!.state) ? 'Final' : fmtTime(g!.start_utc)}</span>
            </span>
          )}
          {sub}
        </div>
      </div>
      {right}
    </div>
  );
}

// tapping a player opens his full page
export function usePlayerSheet() {
  const nav = useNavigate();
  return { open: (pid: number) => nav(`/player/${pid}`), sheet: null };
}

interface GameLine { game_id: number; date: string; nhl_team: string; stats: Record<string, number>; fpts: number }

// `start`: the tab it opens on ('news' when a GM tapped the news dot)
export function PlayerSheet({ id, onClose, actions, start = 'overview' }: { id: number | null; onClose: () => void; actions?: ReactNode; start?: 'overview' | 'news' }) {
  const { players, owner, team, league, season, kind } = useLeague();
  // in a prediction pool nobody owns him and he's worth no fantasy points: the card is his own numbers
  const pool = kind === 'predict';
  const brand = useBrand();
  const nav = useNavigate();
  const p = id ? players.get(id) : undefined;
  const r = id ? owner.get(id) : undefined;
  const [log, setLog] = useState<GameLine[]>([]);
  const [career, setCareer] = useState<CareerRow[] | 'failed' | null>(null);
  const news = usePlayerNews(id, 10);
  const [tab, setTab] = useState<'overview' | 'career' | 'news'>('overview');

  useEffect(() => {
    setLog([]); setCareer(null); setTab(start);
    if (!id) return;
    supabase.from('league_games').select('game_id,date,nhl_team,stats,fpts').eq('player_id', id).order('date', { ascending: false }).limit(15)
      .then(({ data }) => setLog((data ?? []) as GameLine[]));
  }, [id, start]);
  useEffect(() => {
    if (tab !== 'career' || !id || career) return;
    supabase.functions.invoke(`player-info?id=${id}`, { method: 'GET' })
      .then(({ data, error }) => setCareer(error ? 'failed' : careerRows(data)))
      .catch(() => setCareer('failed'));
  }, [tab, id, career]);

  if (!p) return null;
  const s = season.get(p.id);
  const isGoalie = p.pos === 'G';
  const keys = isGoalie ? ['gp', 'gs', 'w', 'l', 'otl', 'ga', 'sa', 'sv', 'sho'] : ['gp', 'g', 'a', 'pts', 'pm', 'pim', 'ppg', 'ppp', 'shp', 'gwg', 'sog', 'fow', 'hit', 'blk'];
  return (
    <Sheet open={!!id} onClose={onClose} title={<span className="flex items-center gap-2"><NhlLogo abbr={p.nhl_team} size={22} />{NHL_TEAMS[p.nhl_team ?? ''] ?? 'Player'}</span>}>
      <div className="card-hero -mx-1 flex items-center gap-4 p-4" style={{ '--tc': clubGlow(p.nhl_team, NHL_COLORS[p.nhl_team ?? ''] ?? '#4cc3ff') } as React.CSSProperties}>
        <NhlLogo abbr={p.nhl_team} size={144} className="pointer-events-none absolute -right-6 -top-4 h-36 w-36 opacity-[.12]" />
        <Headshot p={p} size={84} />
        <div className="relative min-w-0 flex-1">
          <div className="h-display text-shine break-words text-[length:min(27px,calc((100vw_-_var(--sal)_-_var(--sar)_-_190px)/(var(--nm)*0.8)/var(--tz)))] leading-none" style={{ '--nm': Math.max(6, ...p.name.split(/\s+/).map((w) => w.length)) } as React.CSSProperties}>{p.name}</div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {p.elig.map((e) => <Pos key={e} p={e} />)}
            {p.num != null && <span className="chip">#{p.num}</span>}
            {!p.nhl_team && <span className="chip">Free agent (NHL)</span>}
          </div>
          {!pool && <div className="mt-2 flex items-center gap-2 text-sm">
            {r ? (<><TeamBadge team={team(r.team_id)} size={22} /><TeamName link team={team(r.team_id)} /><Pos p={r.slot} /></>)
              : <span className="text-emerald-300 font-semibold">Available</span>}
          </div>}
        </div>
      </div>

      <GameStatusBox id={p.id} />
      <InjuryReport p={p} />

      <div className="mt-3 flex flex-wrap gap-1">
        {([['overview', 'Overview'], ['career', 'Career'], ['news', `News${news?.length ? ` (${news.length})` : ''}`]] as const).map(([k, l]) => (
          <button aria-pressed={tab === k} key={k} className={`tab ${tab === k ? 'tab-on' : 'bg-white/[.05]'}`} onClick={() => setTab(k)}>{lead(l)}</button>
        ))}
      </div>

      {tab === 'career' && (
        <div className="mt-3">
          {career === null ? <div className="py-6 text-center text-sm text-mute">Loading career stats…</div>
            : career === 'failed' ? <div className="py-6 text-center text-sm text-mute">His seasons can’t be read right now. Try again in a few minutes.</div>
            : career.length === 0 ? <div className="py-6 text-center text-sm text-mute">No NHL regular-season stats yet.</div> : (
            <div {...slides('His games')} className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full text-right text-xs">
                <thead className="bg-boards/60 text-mute">
                  <tr>
                    <th className="px-2 py-1.5 text-left">Season</th>{!pool && <th className="px-2 text-gold">{brand.short}</th>}<th className="px-1">Team</th>
                    {(isGoalie ? ['gp', 'gs', 'w', 'l', 'ga', 'sv', 'sho'] : ['gp', 'g', 'a', 'pts', 'pm', 'ppp', 'sog', 'hit', 'blk']).map((k) => <th key={k} className="px-1">{STAT_LABELS[k]}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[.06]">
                  {career.map((c) => {
                    const fp = pool ? null : careerPoints(c, league?.scoring[isGoalie ? 'goalie' : 'skater'] ?? {});
                    const sz = String(c.season);
                    return (
                      <tr key={sz}>
                        <td className="px-2 py-1.5 text-left">{sz.slice(0, 4)}-{sz.slice(6)}</td>{!pool && <td className="px-2 font-semibold text-gold">{fmtPts(fp)}</td>}<td className="px-1 text-mute">{String(c.team ?? '')}</td>
                        {(isGoalie ? ['gp', 'gs', 'w', 'l', 'ga', 'sv', 'sho'] : ['gp', 'g', 'a', 'pts', 'pm', 'ppp', 'sog', 'hit', 'blk']).map((k) => <td key={k} className="px-1">{careerCell(c[k])}</td>)}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-1 text-[11px] text-mute">{!pool && `${brand.short} column = fantasy points under this league’s current scoring. `}Hits and blocks are tracked from 2005-06 on.{Array.isArray(career) && careerGaps(career, ['hit', 'blk']) ? ` A dash is a figure the NHL no longer publishes${pool ? '' : '; a season missing one this league scores has no total'}.` : ''}</p>
        </div>
      )}

      {tab === 'news' && <div className="mt-3"><PlayerNewsList items={news} name={p.name} /></div>}

      {tab === 'overview' && <>
      <LatestNews items={news} onMore={() => setTab('news')} />
      {pool ? (
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          {([['This season', ownLine(isGoalie, s?.gp, s?.totals)], ['Last 14 days', ownLately(isGoalie, log)], ['Last season', ownLine(isGoalie, p.last_stats?.gp, p.last_stats)]] as const).map(([k, v]) => (
            <div key={k} className="rounded-xl bg-boards/60 p-2"><div className="label">{k}</div><div className="font-display text-xl font-bold">{v.big}</div><div className="text-[11px] leading-snug text-mute">{v.sub}</div></div>
          ))}
        </div>
      ) : <>
      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-boards/60 p-2"><div className="label">This season</div><div className="flex items-end gap-1.5"><span className="font-display text-xl font-bold">{fmtPts(s?.fpts)}</span>{log.length > 1 && <Sparkline values={[...log].reverse().map((g) => g.fpts)} color={NHL_COLORS[p.nhl_team ?? ''] ?? '#4cc3ff'} width={56} height={20} />}</div><div className="text-[11px] text-mute">{s?.gp ?? 0} GP</div></div>
        <div className="rounded-xl bg-boards/60 p-2"><div className="label">Last season</div><div className="font-display text-xl font-bold">{fmtPts(p.last_fp)}</div><div className="text-[11px] text-mute">{p.last_stats?.gp ?? 0} GP</div></div>
        <div className="rounded-xl bg-boards/60 p-2"><div className="label">Projection</div><div className="font-display text-xl font-bold">{fmtPts(p.proj, 0)}</div><div className="text-[11px] text-mute">Rank #{p.rank ?? '—'}</div></div>
      </div>
      <ProjOutlook p={p} />
      </>}

      {p.last_stats && (
        <div className="mt-3">
          <div className="label mb-1">2025-26 stats</div>
          <div {...slides('2025-26 stats')} className="scroll-x flex gap-1.5">
            {keys.map((k) => (
              <div key={k} className="min-w-12 rounded-lg bg-ice px-2 py-1 text-center">
                <div className="text-[10px] text-mute">{STAT_LABELS[k]}</div>
                <div className="text-sm font-semibold">{p.last_stats?.[k] ?? 0}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {log.length > 0 && (
        <div className="mt-4">
          <div className="label mb-1">Game log</div>
          <div className="divide-y divide-white/[.06] rounded-xl border border-line">
            {log.map((g) => (
              <div key={g.game_id} className="flex items-center gap-2.5 px-3 py-2 text-xs">
                <span className="w-[4.75rem] shrink-0 text-mute">{fmtDate(g.date)}</span>
                <span className="min-w-0 flex-1 leading-snug text-slate-200">{gameLine(g.stats).map((x, i, all) => <Fragment key={x}><span className="whitespace-nowrap">{x}{i < all.length - 1 ? ' ·' : ''}</span>{' '}</Fragment>)}</span>
                {!pool && <span className={`shrink-0 font-display text-base font-extrabold leading-none ${g.fpts < 0 ? 'text-red-300' : 'text-white'}`}>{fmtPts(g.fpts, 2)}</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      </>}

      <div className="mt-4 flex flex-wrap gap-2">
        {actions}
        <button className="btn-blue" onClick={() => { onClose(); nav(`/player/${p.id}`); }}><Ico e="📇" /> Full player page</button>
      </div>
      <PlayerActions p={p} onDone={onClose} />
    </Sheet>
  );
}

// add / drop / trade buttons for a player, used by the quick-view sheet and the player page (a prediction pool has none)
export function PlayerActions(props: { p: Player; onDone?: () => void }) {
  return useLeague().kind === 'predict' ? null : <Actions {...props} />;
}
function Actions({ p, onDone }: { p: Player; onDone?: () => void }) {
  const { owner, me, league, refresh } = useLeague();
  const nav = useNavigate();
  const { busy, run } = useAction();
  // adding opens the chooser: his numbers beside your roster's, with an optional (or, when full, required) drop
  const [adding, setAdding] = useState(false);
  const r = owner.get(p.id);
  const mine = r && me && r.team_id === me.id;
  const inSeason = league?.phase === 'season';
  const watch = useWatchlist();
  const watching = watch.ids.has(p.id);

  return (
    <>
      <div className="mt-4 flex flex-wrap gap-2">
        {!r && inSeason && me && me.role !== 'spectator' && !adding && (
          <button className="btn-primary" disabled={busy} onClick={() => setAdding(true)}><Ico e="➕" /> Add</button>
        )}
        {mine && ['season', 'predraft'].includes(league?.phase ?? '') && (
          <button className="btn-ghost text-red-300" disabled={busy}
            onClick={() => confirm(`Drop ${p.name}?`) && run(async () => { await rpc('drop_player', { p_player: p.id }); await refresh(['rosters']); onDone?.(); }, `${p.name} dropped`)}>
            Drop
          </button>
        )}
        {r && me && !mine && (
          <button className="btn-ghost" onClick={() => { onDone?.(); nav(`/trades?with=${r.team_id}&get=${p.id}`); }}><Ico e="🔄" /> Propose trade</button>
        )}
        {watch.on && !mine && (
          <button className={watching ? 'btn-ghost border-gold/40 bg-gold/10 text-gold' : 'btn-ghost'} aria-pressed={watching}
            title={watching ? 'On your watch list: you hear if he’s dropped' : 'Keep an eye on him: you hear if he’s dropped'}
            onClick={() => run(async () => { await watch.toggle(p.id); }, watching ? `${p.name} is off your watch list` : `⭐ ${p.name} is on your watch list`)}>
            {watching ? '★ Watching' : '☆ Watch'}
          </button>
        )}
      </div>

      {adding && <Suspense fallback={<div className="card mt-3 h-24 animate-pulse" />}><AddPlayerPanel p={p} onCancel={() => setAdding(false)} onDone={() => { setAdding(false); onDone?.(); }} /></Suspense>}
    </>
  );
}
