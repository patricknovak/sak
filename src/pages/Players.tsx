import { useMemo } from 'react';
import { useSticky } from '../lib/sticky';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useLeague } from '../lib/store';
import { PlayerRow } from '../components/PlayerCard';
import { PlayerFilterBar, StatTable, usePlayerFilter } from '../components/PlayerFilters';
import { projLike } from '../lib/playerstats';
import { comingAvailable } from '../lib/keepers';
import { TeamBadge, PageHeader } from '../components/ui';
import { PickupAdvisor, RosterVsAvailable } from '../components/PickupTools';
import { Search } from 'lucide-react';
import { useWatchlist } from '../lib/watchlist';
import { GmPicker } from '../components/GmPicker';
import { Ico, lead } from '../components/Ico';

export default function Players() {
  const nav = useNavigate();
  const { players, owner, team, league, me, rosters } = useLeague();
  const pf = usePlayerFilter({ tf: league?.phase === 'season' ? 'season' : 'proj' }, 'players');
  const [q] = useSearchParams();
  // the screen's choices survive a visit to a player's page and back
  const [who, setWho] = useSticky<'avail' | 'all' | 'taken' | 'coming' | 'watch' | 'vs'>('players:who', q.get('who') === 'coming' ? 'coming' : q.get('who') === 'watch' ? 'watch' : q.get('who') === 'vs' ? 'vs' : 'avail');
  // "vs available" (14 October 2026, Patrick): one GM's players and every available player in one list, the GM's
  // rows in their colour, so each of his players sits among the free agents who could replace him
  const [vsGm, setVsGm] = useSticky<number | null>('players:vsgm', null);
  const vsTeam = team(vsGm ?? me?.id ?? 0) ?? null;
  const watch = useWatchlist();
  // the watch list is a GM's own: a spectator (or a page still loading who's signed in) sees the available players
  const shown = who === 'watch' && !watch.on ? 'avail' : who;
  // before keepers lock, each team's top scorer is already as good as available: he can't be kept
  const coming = useMemo(() => comingAvailable(players, rosters, league), [players, rosters, league]);
  const comingSet = useMemo(() => new Set(coming.map((p) => p.id)), [coming]);
  const [view, setView] = useSticky<'list' | 'table'>('players:view', 'list');
  const [limit, setLimit] = useSticky('players:limit', 100);
  const [tab, setTab] = useSticky<'browse' | 'advisor' | 'compare'>('players:tab', q.get('tab') === 'advisor' ? 'advisor' : q.get('tab') === 'compare' ? 'compare' : 'browse');

  const list = useMemo(() => pf.apply([...players.values()]
    .filter((p) => (shown === 'all' ? true : shown === 'watch' ? watch.ids.has(p.id) : shown === 'coming' ? comingSet.has(p.id)
      : shown === 'vs' ? (!owner.has(p.id) && p.status !== 'unrostered') || owner.get(p.id)?.team_id === vsTeam?.id
      : shown === 'avail' ? (!owner.has(p.id) && p.status !== 'unrostered') || comingSet.has(p.id) : owner.has(p.id)))), [players, owner, shown, pf.apply, comingSet, watch.ids, vsTeam?.id]);
  const isVs = (p: { id: number }) => shown === 'vs' && !!vsTeam && owner.get(p.id)?.team_id === vsTeam.id;
  // the GM's lowest-ranked player under the filters, and how many free agents rank above him
  const vsRead = useMemo(() => {
    if (shown !== 'vs' || !vsTeam) return null;
    const idx = list.map((p, i) => (isVs(p) ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) return null;
    const worst = idx[idx.length - 1];
    return { n: idx.length, worst: list[worst], above: worst + 1 - idx.length };
  }, [shown, vsTeam, list]); // eslint-disable-line react-hooks/exhaustive-deps
  const fromTeam = (p: { id: number }) => (comingSet.has(p.id) ? team(owner.get(p.id)?.team_id ?? 0) : undefined);

  // the count against the roster limit: players on IR free their spot (the limit leaves IR out too)
  const used = rosters.filter((r) => r.team_id === me?.id && r.slot !== 'IR').length;
  const onIr = rosters.filter((r) => r.team_id === me?.id && r.slot === 'IR').length;
  const table = view === 'table' && !projLike(pf.tf);

  return (
    <div className="space-y-3">
      <PageHeader icon={<Search size={22} className="text-blue" />} title="Players"
        sub={<>Roster {used}/{Object.entries(league?.roster ?? {}).reduce((t, [k, v]) => t + (k === 'IR' ? 0 : v), 0)}{onIr > 0 && ` · ${onIr} on IR`} {league?.phase !== 'season' && '· pickups open after the draft'}</>} />
      <div className="scroll-x flex gap-1">
        {([['browse', '🔍 Browse'], ['advisor', '✨ Pickup advisor'], ['compare', '⚖️ Roster vs available']] as const).map(([k, l]) => (
          <button aria-pressed={tab === k} key={k} className={`tab shrink-0 ${tab === k ? 'tab-on' : 'bg-white/[.05]'}`} onClick={() => setTab(k)}>{lead(l)}</button>
        ))}
      </div>
      {tab === 'advisor' ? <PickupAdvisor /> : tab === 'compare' ? <RosterVsAvailable /> : <>
      <div className="under-bar sticky z-20 -mx-3 space-y-1.5 border-b border-line bg-ice/95 px-3 py-2 backdrop-blur">
        <PlayerFilterBar pf={pf}>
          <span className="mx-1 h-5 w-px shrink-0 bg-line" />
          {([['avail', 'Available'], ...(coming.length ? [['coming', '🔓 Coming available']] as const : []), ...(watch.on ? [['watch', `★ Watch list${watch.ids.size ? ` ${watch.ids.size}` : ''}`]] as const : []), ['vs', '⚖️ GM vs available'], ['taken', 'Rostered'], ['all', 'All']] as const).map(([k, l]) => (
            <button aria-pressed={shown === k} key={k} className={`tab px-2.5 py-1 ${shown === k ? 'tab-on' : 'bg-white/[.05]'}`} onClick={() => setWho(k)}>{lead(l)}</button>
          ))}
          <span className="mx-1 h-5 w-px shrink-0 bg-line" />
          <button aria-pressed={!table} className={`tab px-2.5 py-1 ${!table ? 'tab-on' : 'bg-white/[.05]'}`} onClick={() => setView('list')}>List</button>
          <button aria-pressed={table} className={`tab px-2.5 py-1 ${table ? 'tab-on' : 'bg-white/[.05]'} disabled:opacity-40`} disabled={projLike(pf.tf)} title={projLike(pf.tf) ? 'Pick a timeframe with real stats' : 'Every stat in one table'} onClick={() => setView('table')}>Table</button>
        </PlayerFilterBar>
      </div>

      {shown === 'vs' && (
        <div className="card flex flex-wrap items-center gap-x-3 gap-y-2 p-2.5">
          <GmPicker value={vsTeam?.id ?? null} onChange={(id) => setVsGm(id)} allowAll={false} spectators={false} />
          <p className="min-w-0 flex-1 text-xs leading-snug text-mute">
            {vsTeam && <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: vsTeam.color }} />}
            {vsTeam ? <>{vsTeam.id === me?.id ? 'Your' : `${vsTeam.gm_name}’s`} players are in {vsTeam.id === me?.id ? 'your' : 'their'} colour; everyone else is available.{vsRead && vsRead.above > 0 ? <> <b className="text-slate-200">{vsRead.above} available {vsRead.above === 1 ? 'player ranks' : 'players rank'}</b> above {vsRead.worst.name}, the lowest of them on this list.</> : vsRead ? ' None of the available players ranks above any of them here.' : ''}</> : 'Pick a GM to set their players among the available ones.'}
          </p>
        </div>
      )}
      {shown === 'coming' && (
        <p className="px-1 text-xs text-mute">Each team’s top scorer from 2025-26 can’t be kept, so these players are back in the draft pool no matter what. Everyone else who isn’t kept joins them when keepers lock{league?.keeper_deadline ? ` (${new Date(league.keeper_deadline).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })})` : ''}.</p>
      )}
      {table ? (
        <StatTable list={list.slice(0, limit)} pf={pf} onPlayer={(id) => nav(`/player/${id}`)}
          mark={(p) => (isVs(p) ? vsTeam!.color : undefined)}
          badge={(p) => { const r = owner.get(p.id); const f = fromTeam(p); return f ? <span className="ml-1 font-semibold text-emerald-300" title={`${f.name}’s top scorer last season: can’t be kept`}><Ico e="🔓" /> {f.abbrev}</span> : r ? <span className="ml-1 font-semibold" style={{ color: team(r.team_id)?.color }}>{team(r.team_id)?.abbrev}</span> : null; }} />
      ) : (
        <div className="card divide-y divide-white/[.06] xl:columns-2 xl:gap-0 2xl:columns-3">
          {list.slice(0, limit).map((p, i) => {
            const r = owner.get(p.id);
            const l = pf.line(p);
            return (
              <div key={p.id} className="flex break-inside-avoid items-center gap-2 px-2.5 py-2 xl:border-r xl:border-white/[.04]" onClick={() => nav(`/player/${p.id}`)}
                style={isVs(p) ? { background: `color-mix(in oklab, ${vsTeam!.color} 14%, transparent)`, boxShadow: `inset 3px 0 0 ${vsTeam!.color}` } : undefined}>
                {watch.on ? (
                  // the rank, or a gold star for a player on the watch list; tap to star or unstar him
                  <button type="button" aria-label={watch.ids.has(p.id) ? `Stop watching ${p.name}` : `${i + 1}. Watch ${p.name}`} aria-pressed={watch.ids.has(p.id)}
                    className={`-my-2 flex w-7 shrink-0 flex-col items-center justify-center self-stretch ${watch.ids.has(p.id) ? 'text-base text-gold' : 'text-[11px] text-mute'}`}
                    onClick={(e) => { e.stopPropagation(); watch.toggle(p.id).catch(() => {}); }}>
                    {watch.ids.has(p.id) ? '★' : <><span>{i + 1}</span><span className="text-[10px] leading-none text-white/25">☆</span></>}
                  </button>
                ) : <span className="w-6 text-center text-[11px] text-mute">{i + 1}</span>}
                <div className="min-w-0 flex-1"><PlayerRow p={p} say={p.name} /></div>
                {fromTeam(p) ? <span className="chip shrink-0 bg-emerald-500/15 text-emerald-200" title={`${fromTeam(p)!.name}’s top scorer last season: can’t be kept`}><Ico e="🔓" /> {fromTeam(p)!.abbrev}</span> : r && <TeamBadge team={team(r.team_id)} size={22} say={`${team(r.team_id)?.gm_name}'s player`} />}
                {/* what the number is and over what stretch is on the chips above; here only how many games it took */}
                <div className="min-w-12 shrink-0 text-right" title={pf.label}>
                  <div className="num font-display text-[21px] font-extrabold leading-none text-white">{pf.fmt(p)}</div>
                  {l?.gp != null && pf.stat !== 'gp' && <div className="num mt-1 whitespace-nowrap text-[10px] font-semibold leading-none text-mute">{l.gp} GP</div>}
                </div>
              </div>
            );
          })}
          {list.length === 0 && (shown === 'watch' && !watch.loaded ? <div className="h-24 animate-pulse rounded-xl bg-white/[.03]" />
            : shown === 'watch' && !watch.ids.size
            ? <div className="p-6 text-center text-sm text-mute"><div className="mb-1 text-2xl text-gold">☆</div>Nobody on your watch list yet. Tap a player’s rank here, or ☆ Watch on his card, to keep an eye on him: he stays on this list, and you hear about it if he’s dropped.</div>
            : <div className="p-6 text-center text-sm text-mute">No players match.</div>)}
        </div>
      )}
      {list.length > limit && <button className="btn-ghost w-full" onClick={() => setLimit(limit + 100)}>Show more ({list.length - limit} left)</button>}
      {/* nobody through the filters: one tap back to the whole league's players */}
      {list.length === 0 && players.size > 0 && shown !== 'watch' && shown !== 'coming' && (shown !== 'all' || pf.f.q || pf.f.pos !== 'ALL' || pf.f.nhl || pf.f.hideInjured || pf.f.minGp > 0) && (
        <button className="btn-ghost w-full" onClick={() => { pf.set({ q: '', pos: 'ALL', nhl: '', hideInjured: false, minGp: 0 }); setWho('all'); }}>Clear the filters and show everyone</button>
      )}
      </>}
    </div>
  );
}
