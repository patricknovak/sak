import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { bannedTopScorers } from '../lib/keepers';
import { projectedKeepers } from '../lib/grades';
import { fitClass, fitLabel, fitOf, needsOf } from '../lib/draftsim';
import { NeedsStrip, RosterNeeds } from '../components/RosterNeeds';
import { useLeague, useNow } from '../lib/store';
import { rpc, supabase } from '../lib/supabase';
import type { DraftPick, Player } from '../lib/types';
import { countdown, draftOf, fmtDateTime, fmtPts, readable } from '../lib/format';
import { ChatPanel } from '../components/ChatPanel';
import { PlayerRow, PlayerSheet } from '../components/PlayerCard';
import { PlayerFilterBar, useCategoryValues, useDraftValue, usePlayerFilter } from '../components/PlayerFilters';
import { Countdown, Headshot, Sheet, Pos, TeamBadge, TeamName, TeamStack, Toggle, useAction, useToast } from '../components/ui';
import { ClockRing, POS_BG, celebrate, useWide } from '../components/draftkit';
import { PushCard } from '../components/PushCard';
import { DraftReport } from '../components/DraftReport';
import { DraftCall, callOffered } from '../components/DraftCall';
import { SoundToggle, useDraftSounds, useSoundsOn } from '../components/DraftSounds';
import { unlockAudio } from '../lib/sounds';
import { Tv } from 'lucide-react';
import { Ico, lead } from '../components/Ico';

type Tab = 'players' | 'board' | 'queue' | 'team' | 'chat' | 'call';

export default function Draft() {
  const { me, league, teams, spectators, team, players, rosters, owner, picks, draft, online, draftRoom, refresh } = useLeague();
  const now = useNow(500);
  const { busy, run: runRaw } = useAction();
  const toast = useToast();
  const wide = useWide();
  const run = (fn: () => Promise<unknown>, ok?: string) => runRaw(async () => { await fn(); await refresh(['draft', 'picks', 'league', 'rosters', 'teams']); }, ok);
  const [tab, setTab] = useState<Tab>('players');
  const [report, setReport] = useState(false);
  const [showCall, setShowCall] = useState(false);
  const pf = usePlayerFilter({ tf: 'proj' }, 'draft');
  const [queue, setQueue] = useState<number[]>([]);
  const [detail, setDetail] = useState<number | null>(null);
  const [flash, setFlash] = useState<DraftPick | null>(null);

  const spectator = me?.role === 'spectator';
  const soundOn = useSoundsOn(true);
  useDraftSounds(soundOn);
  // browsers only let audio start after a gesture: the first tap anywhere in the draft room unlocks it
  useEffect(() => {
    const once = () => { unlockAudio(); document.removeEventListener('pointerdown', once); };
    document.addEventListener('pointerdown', once);
    return () => document.removeEventListener('pointerdown', once);
  }, []);
  const season = draft?.season;
  const board = useMemo(() => picks.filter((p) => p.season === season && p.overall).sort((a, b) => a.overall! - b.overall!), [picks, season]);
  const order = useMemo(() => board.filter((p) => p.round === 1).map((p) => p.original_team), [board]);
  const current = board.find((p) => p.overall === draft?.current_overall);
  const myTurn = draft?.status === 'live' && current?.team_id === me?.id;
  const remaining = draft?.status === 'paused' ? (draft.paused_remaining ?? 0) * 1000 : draft?.deadline ? new Date(draft.deadline).getTime() - now : 0;
  const upcoming = board.filter((p) => !p.player_id && p.overall! > (draft?.current_overall ?? 0)).slice(0, 6);
  const myNext = board.find((p) => !p.player_id && p.team_id === me?.id);
  const picksUntilMine = myNext && current ? myNext.overall! - current.overall! : null;
  const made = board.filter((p) => p.player_id).length;

  // my queue
  const loadQueue = useCallback(async () => {
    const { data } = await supabase.from('draft_queue').select('player_id,pos').order('pos');
    setQueue((data ?? []).map((r) => r.player_id));
  }, []);
  useEffect(() => { loadQueue(); }, [loadQueue, made]);
  // quick taps would race delete+insert, so saves run one at a time and always write the latest queue
  const pendingQueue = useRef<number[] | null>(null);
  const savingQueue = useRef(false);
  const saveQueue = async (ids: number[]) => {
    setQueue(ids);
    if (!me) return;
    pendingQueue.current = ids;
    if (savingQueue.current) return;
    savingQueue.current = true;
    try {
      while (pendingQueue.current) {
        const next = pendingQueue.current;
        pendingQueue.current = null;
        const del = await supabase.from('draft_queue').delete().eq('team_id', me.id);
        const ins = next.length ? await supabase.from('draft_queue').insert(next.map((player_id, i) => ({ team_id: me.id, player_id, pos: i }))) : { error: null };
        if (del.error || ins.error) toast('Couldn’t save your queue. Try again.', 'err');
      }
    } finally { savingQueue.current = false; }
  };
  const toggleQueue = (id: number) => saveQueue(queue.includes(id) ? queue.filter((x) => x !== id) : [...queue, id]);

  // pick announcement
  const lastSeen = useRef<number>(made);
  useEffect(() => {
    if (made > lastSeen.current) {
      const latest = [...board].reverse().find((p) => p.player_id);
      if (latest) {
        setFlash(latest); setTimeout(() => setFlash(null), 4200);
        const tc = team(latest.team_id)?.color ?? '#4cc3ff';
        celebrate([tc, '#ffffff', '#f7c548'], latest.team_id === me?.id || latest.overall === 1);
      }
    }
    lastSeen.current = made;
  }, [made]);

  // before keepers are final: a GM's saved keepers are as good as gone, the rest of their roster is coming back
  // to the pool; a GM who hasn't saved yet gets the default (top 6 by last season's points, top scorer excluded)
  // and those players show as "likely kept" rather than disappearing
  const preKeepers = league?.phase === 'keepers';
  const caps = league?.roster as Record<string, number> | undefined;
  const { lockedKept, likelyKept } = useMemo(() => {
    const locked = new Set<number>(), likely = new Set<number>();
    if (preKeepers) for (const t of teams) {
      const rows = rosters.filter((r) => r.team_id === t.id);
      for (const id of projectedKeepers(rows, league?.keepers ?? 6, !!league?.top_scorer_rule)) (t.keepers_submitted ? locked : likely).add(id);
    }
    return { lockedKept: locked, likelyKept: likely };
  }, [preKeepers, teams, rosters, league?.keepers, league?.top_scorer_rule]);
  const taken = (id: number) => (preKeepers ? lockedKept.has(id) : owner.has(id));
  // each team's 2025-26 top scorer can't be kept, so he's a sure thing for the draft
  const banned = useMemo(() => bannedTopScorers(rosters, league?.top_scorer_rule), [rosters, league?.top_scorer_rule]);
  const available = useMemo(() => pf.apply([...players.values()].filter((p) => !taken(p.id))).slice(0, 150), [players, owner, preKeepers, lockedKept, pf.apply]); // eslint-disable-line react-hooks/exhaustive-deps
  const dv = useDraftValue();
  const cvMap = useCategoryValues();
  const cvOn = !!cvMap && cvMap.size > 0;
  const poolRank = useMemo(() => new Map([...players.values()].filter((p) => !taken(p.id)).sort((a, b) => dv(b) - dv(a)).map((p, i) => [p.id, i + 1])), [players, lockedKept, owner, preKeepers, dv]); // eslint-disable-line react-hooks/exhaustive-deps

  const draftPlayer = (p: Player) => run(async () => {
    await rpc('draft_pick', { p_player: p.id });
    setDetail(null);
    await refresh(['draft', 'picks', 'rosters']);
  }, `You drafted ${p.name}!`);

  // my roster as it will stand on draft night: keepers (saved or projected) plus whatever I've drafted
  const myRoster = useMemo(() => {
    const rows = rosters.filter((r) => r.team_id === me?.id);
    const ids = preKeepers ? [...projectedKeepers(rows, league?.keepers ?? 6, !!league?.top_scorer_rule)] : rows.map((r) => r.player_id);
    return ids.map((id) => players.get(id)!).filter(Boolean);
  }, [rosters, me?.id, preKeepers, players, league?.keepers, league?.top_scorer_rule]);
  const myNeeds = useMemo(() => needsOf(myRoster, caps), [myRoster, caps]);
  const fitTag = (p: Player) => fitLabel(fitOf(p, myNeeds), p.pos);
  const bestBy = (k: string) => [...players.values()].filter((p) => !taken(p.id) && !likelyKept.has(p.id) && (k === 'G' ? p.pos === 'G' : p.pos !== 'G' && p.elig.includes(k))).sort((a, b) => dv(b) - dv(a))[0];

  const clockColor = remaining < 10_000 ? 'text-red-400' : remaining < 30_000 ? 'text-amber-300' : 'text-white';
  const status = draft?.status ?? 'scheduled';
  // live: the whole page is one viewport with the columns filling it; before and after, the lobby or the
  // wrap-up sits on top and the page scrolls, so the columns get a fixed working height instead
  const pinned = status === 'live' || status === 'paused';

  const PlayersTab = (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {!spectator && <div className="border-b border-line px-2 py-1.5"><NeedsStrip players={myRoster} caps={caps} /></div>}
      {myTurn && (
        <div className="scroll-x flex gap-1.5 border-b border-line p-2 text-xs">
          <span className="shrink-0 self-center text-mute">Best by position:</span>
          {['C', 'LW', 'RW', 'D', 'G'].map((k) => { const p = bestBy(k); return p ? <button key={k} className={`chip shrink-0 py-1 ${myNeeds.open[k as 'C'] > 0 ? 'border-amber-300/40 bg-amber-500/10' : myNeeds.depth[k].have < myNeeds.depth[k].target ? 'border-sky-300/40 bg-sky-500/10' : ''}`} onClick={() => setDetail(p.id)}><b>{k}</b> {p.last_name} <span className="text-mute">{Math.round(p.proj)}</span></button> : null; })}
        </div>
      )}
      <div className="border-b border-line p-2"><PlayerFilterBar pf={pf} compact /></div>
      <div className="min-h-0 flex-1 divide-y divide-white/[.06] overflow-y-auto">
        {available.map((p, i) => {
          const maybe = preKeepers && likelyKept.has(p.id) && !banned.has(p.id);
          // no badge for a player a category league can't value yet: his board rank says nothing about him
          const value = myTurn && current?.overall && !(cvOn && !cvMap!.has(p.id)) ? (poolRank.get(p.id) ?? 999) - current.overall : 0;
          return (
          <div key={p.id} className="flex items-center gap-2 px-2 py-2">
            <span className="w-6 text-center text-[11px] text-mute">{i + 1}</span>
            <div className="min-w-0 flex-1"><PlayerRow p={p} game={null} dim={maybe} onClick={() => setDetail(p.id)} onInfo={() => setDetail(p.id)} sub={!spectator && !maybe ? <span className={`ml-1 rounded px-1 text-[10px] ${fitClass(fitOf(p, myNeeds))}`}>{fitTag(p)}</span> : null} /></div>
            <div className="w-16 text-right">
              <div className="num text-sm font-semibold">{pf.fmt(p)}</div>
              {maybe
                ? <div className="text-[10px] font-semibold text-amber-300" title="This GM hasn’t saved keepers; by the default rule this player would be kept">{team(owner.get(p.id)!.team_id)?.abbrev} likely kept</div>
                : value > 8 ? <div className="text-[10px] font-semibold text-emerald-300" title="Ranked higher than this pick by projection">+{value} value</div>
                : <div className="whitespace-nowrap text-[10px] text-mute">{pf.label}</div>}
            </div>
            {!spectator && <button className={`grid h-9 w-9 place-items-center rounded-lg text-lg ${queue.includes(p.id) ? 'text-amber-300' : 'text-mute'}`} onClick={() => toggleQueue(p.id)} title="Queue" aria-label={`${p.name} on my queue`} aria-pressed={queue.includes(p.id)}>
              {queue.includes(p.id) ? '★' : '☆'}
            </button>}
            {myTurn && <button className="btn-primary btn-sm shrink-0" disabled={busy} onClick={() => draftPlayer(p)}>Draft</button>}
          </div>
          );
        })}
      </div>
    </div>
  );

  const BoardTab = (
    <div className="min-h-0 flex-1 overflow-auto">
      {board.length === 0 ? <div className="p-6 text-center text-sm text-mute">The draft order hasn’t been set yet.</div> : (
        <table className="w-full table-fixed border-separate border-spacing-1 p-1 text-xs" style={{ minWidth: `${order.length * 6 + 2}rem` }}>
          <thead className="sticky top-0 z-10 bg-[#0b1222]/95 backdrop-blur">
            <tr>
              <th className="w-7" style={{ width: '1.75rem' }} />
              {order.map((t) => (
                <th key={t} className="px-1 py-1 text-left">
                  <Link to={`/team/${t}`} className="flex items-center gap-1 hover:underline"><TeamBadge team={team(t)} size={18} /><span className="truncate">{team(t)?.gm_name}</span></Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="text-center font-bold text-mute">K</td>
              {order.map((t) => (
                <td key={t} className="align-top">
                  <div className="space-y-0.5 rounded-lg border border-gold/20 bg-gold/[.06] p-1">
                    {rosters.filter((r) => r.team_id === t && r.acquired === 'keeper').map((r) => players.get(r.player_id)).filter(Boolean).map((p) => (
                      <div key={p!.id} className="flex items-center gap-1 truncate"><Pos p={p!.pos} className="min-w-0 px-1" /><span className="truncate">{p!.last_name}</span></div>
                    ))}
                  </div>
                </td>
              ))}
            </tr>
            {Array.from({ length: league?.draft_rounds ?? 0 }).map((_, ri) => {
              const round = ri + 1;
              const row = board.filter((p) => p.round === round);
              return (
                <tr key={round}>
                  <td className="text-center font-bold text-mute">{round}</td>
                  {order.map((t) => {
                    const pk = row.find((p) => p.original_team === t);
                    if (!pk) return <td key={t} />;
                    const pl = pk.player_id ? players.get(pk.player_id) : undefined;
                    const isNow = pk.overall === draft?.current_overall && status !== 'done';
                    const traded = pk.team_id !== pk.original_team;
                    return (
                      <td key={t}>
                        <button onClick={() => pl && setDetail(pl.id)}
                          style={pl ? { background: POS_BG[pl.pos], boxShadow: `inset 3px 0 0 ${readable(team(pk.team_id)?.color ?? '#888')}` } : undefined}
                          className={`h-12 w-full rounded-lg border px-1.5 py-1 text-left transition ${isNow ? 'pulse-ring border-goal bg-goal/20' : pl ? 'border-white/10 hover:brightness-125' : 'border-dashed border-white/10'} ${pk.team_id === me?.id && !pl ? 'border-sky-400/60 bg-sky-400/[.06]' : ''}`}>
                          <div className="flex items-center justify-between text-[10px] text-mute">
                            <span>#{pk.overall}{pk.auto ? <> <Ico e="🤖" /></> : ''}</span>
                            {traded && <span title={`Owned by ${team(pk.team_id)?.name}`}>→{team(pk.team_id)?.abbrev}</span>}
                          </div>
                          {pl ? (
                            <div className="flex items-center gap-1"><Pos p={pl.pos} className="min-w-0 px-1" /><span className="truncate font-semibold">{pl.last_name}</span></div>
                          ) : isNow ? <div className="font-semibold text-live">On clock</div> : null}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );

  const QueueTab = (
    <div className="min-h-0 flex-1 overflow-y-auto p-2">
      <div className="card mb-2 flex items-center justify-between gap-2 p-3">
        <div className="text-sm"><div className="font-semibold">Autodraft</div><div className="text-xs text-mute">If on (or your clock runs out) the site picks from your queue, then best available.</div></div>
        <Toggle name="Autodraft" on={!!me?.autodraft} onChange={(v) => run(async () => { await rpc('set_autodraft', { p_on: v }); await refresh(['teams']); }, v ? 'Autodraft on 🤖' : 'Autodraft off')} />
      </div>
      {queue.length === 0 && <div className="p-6 text-center text-sm text-mute">Star (☆) players to line them up here. Your queue is private.</div>}
      <div className="card divide-y divide-white/[.06]">
        {queue.map((id, i) => {
          const p = players.get(id);
          if (!p) return null;
          const gone = taken(id);
          return (
            <div key={id} className="flex items-center gap-2 px-2 py-2">
              <span className="w-5 text-center text-xs text-mute">{i + 1}</span>
              <div className="min-w-0 flex-1"><PlayerRow p={p} game={null} dim={gone} onClick={() => setDetail(id)} onInfo={() => setDetail(id)} /></div>
              <button className="btn-ghost btn-sm" disabled={i === 0} onClick={() => { const n = [...queue]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; saveQueue(n); }}>↑</button>
              <button className="btn-ghost btn-sm" disabled={i === queue.length - 1} onClick={() => { const n = [...queue]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; saveQueue(n); }}>↓</button>
              <button className="btn-ghost btn-sm" onClick={() => toggleQueue(id)}>✕</button>
              {myTurn && !gone && <button className="btn-primary btn-sm" onClick={() => draftPlayer(p)}>Draft</button>}
            </div>
          );
        })}
      </div>
    </div>
  );

  const TeamTab = (
    <div className="min-h-0 flex-1 overflow-y-auto p-2">
      {preKeepers && <div className="mb-2 rounded-xl border border-amber-400/20 bg-amber-500/10 p-2 text-xs text-amber-100">{me?.keepers_submitted ? 'Your saved keepers, as your roster will stand on draft night.' : 'You haven’t saved keepers: this is what the site would keep for you by default.'}</div>}
      <RosterNeeds players={myRoster} caps={caps} onPlayer={setDetail} tag={(p) => { const r = owner.get(p.id); return r?.acquired === 'keeper' || (preKeepers && r) ? 'K' : `#${board.find((b) => b.player_id === p.id)?.overall ?? ''}`; }} />
      {myNext && <div className="mt-2 text-xs text-mute">Your next pick: #{myNext.overall} (round {myNext.round}){picksUntilMine ? ` · ${picksUntilMine} picks away` : ''}</div>}
    </div>
  );

  const Lobby = (
    <div className="card-hero p-4" style={{ '--tc': '#4cc3ff' } as React.CSSProperties}>
      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="label text-white/70">Draft night{league?.draft_at ? ' · puck drops in' : ''}</div>
          <div className="mt-2">{league?.draft_at ? <Countdown ms={new Date(league.draft_at).getTime() - now} /> : <span className="h-display text-3xl">No date yet</span>}</div>
          <div className="mt-1 text-xs text-white/60">{[league?.draft_at && fmtDateTime(league.draft_at), `${league?.pick_seconds}s clock`, `${league?.draft_rounds} rounds`, league?.snake ? 'snake' : 'straight'].filter(Boolean).join(' · ')}</div>
        </div>
        {me?.is_commish && (
          <div className="flex flex-wrap gap-2">
            {!league?.draft_at && <Link to="/commish?to=settings" className="btn-gold"><Ico e="📅" /> Set draft night</Link>}
            <button className="btn-ghost" disabled={busy || league?.phase === 'keepers'} onClick={() => confirm('Randomize the draft order? This is the lottery!') && run(() => rpc('draft_randomize_order'), 'Draft order set 🎲')}><Ico e="🎲" /> Randomize order</button>
            <button className="btn-primary" disabled={busy || !draft?.order_set || league?.phase === 'keepers'} onClick={() => confirm('Start the draft now?') && run(() => rpc('draft_start'), 'Draft is live!')}><Ico e="🟢" /> Start draft</button>
          </div>
        )}
      </div>
      {league?.phase === 'keepers' && <p className="relative mt-3 rounded-xl border border-amber-400/20 bg-amber-500/10 p-2.5 text-xs text-amber-100">Keepers locked for {teams.filter((t) => t.keepers_submitted).length} of {teams.length} GMs: their keepers are out of the Players list, the rest of their rosters are in. Players tagged “likely kept” belong to a GM who hasn’t saved yet.{!spectator && ' Star anyone now to build your queue; kept players drop out automatically.'} {[...players.values()].filter((p) => !taken(p.id)).length} players in the pool.</p>}
      {order.length > 0 && (
        <div className="relative mt-4">
          <div className="label mb-1.5 text-white/70">Draft order</div>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {order.map((t, i) => (
              <div key={t} className="animate-pop flex items-center gap-2 rounded-xl border border-white/10 bg-black/25 px-2 py-1.5" style={{ animationDelay: `${i * 120}ms` }}>
                <span className="num font-display text-lg font-bold text-white/50">{i + 1}</span><TeamBadge team={team(t)} size={24} /><span className="truncate text-sm">{team(t)?.gm_name}</span>
                {online.has(t) && <span className="ml-auto h-2 w-2 rounded-full bg-emerald-400" />}
              </div>
            ))}
          </div>
        </div>
      )}
      <Link to="/draft?t=mock" className="relative mt-4 flex items-center gap-3 rounded-2xl border border-emerald-400/25 bg-emerald-500/10 p-3 transition active:scale-[.98]"><span className="text-2xl"><Ico e="🧪" /></span><span className="flex-1"><span className="block font-bold leading-snug">Dress rehearsal: run {draftOf(league?.draft_at, now)} now</span><span className="mt-0.5 block text-xs leading-snug text-white/70">The real order{(league?.keepers ?? 0) > 0 ? ', traded picks and everyone’s keepers' : ' and any traded picks'}, against bot GMs. See who’ll be there at your picks, then get graded.</span></span><span className="text-sky-300">→</span></Link>
      <Link to="/draft?t=sheet" className="relative mt-3 flex items-center gap-3 rounded-2xl border border-gold/25 bg-gold/[.08] p-3 transition active:scale-[.98]"><span className="text-2xl"><Ico e="📋" /></span><span className="flex-1"><span className="block font-bold leading-snug">Your cheat sheet</span><span className="mt-0.5 block text-xs leading-snug text-white/70">Your gaps, the best 10 available at each, and the odds each one lasts to your next pick. One screen, no scrolling under the clock.</span></span><span className="text-sky-300">→</span></Link>
      {callOffered(league?.info) && <div className="relative mt-3"><DraftCall /></div>}
      <div className="relative mt-3"><PushCard hideWhenOn compact /></div>
      <div className="relative mt-4 flex items-center gap-2 text-xs text-white/70">
        <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,.9)]" />
        <TeamStack teams={[...teams, ...spectators].filter((t) => online.has(t.id))} size={22} />
        <span>{[...teams, ...spectators].filter((t) => online.has(t.id)).length} in the draft room</span>
      </div>
    </div>
  );

  const tabs: { k: Tab; label: string }[] = ([
    { k: 'players', label: 'Players' }, { k: 'board', label: 'Board' }, { k: 'queue', label: `Queue${queue.length ? ` (${queue.length})` : ''}` },
    { k: 'team', label: 'My team' }, { k: 'chat', label: 'Chat' }, ...(callOffered(league?.info) ? [{ k: 'call' as const, label: '🎙️ Call' }] : []),
  ] as { k: Tab; label: string }[]).filter((t) => !spectator || (t.k !== 'queue' && t.k !== 'team'));

  return (
    <div className={`-mx-3 -my-3 flex flex-col overflow-x-hidden sm:-mx-5 lg:m-0 ${pinned ? 'chat-col' : ''}`}>
      {/* clock */}
      {(status === 'live' || status === 'paused') && current ? (
        <div className={`relative overflow-hidden border-b border-white/[.08] px-3 py-2.5 ${myTurn ? 'shadow-[inset_0_0_40px_rgba(239,42,79,.35)]' : ''}`}
          style={{ background: `linear-gradient(110deg, color-mix(in oklab, ${team(current.team_id)?.color ?? '#4cc3ff'} ${myTurn ? 55 : 35}%, #0b1222), #0b1222 70%)` }}>
          <div className="relative flex items-center gap-3">
            <ClockRing frac={status === 'paused' ? 1 : remaining / ((league?.pick_seconds ?? 90) * 1000)} color={readable(team(current.team_id)?.color ?? '#4cc3ff')}>
              <TeamBadge team={team(current.team_id)} size={44} />
            </ClockRing>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-white/60">Round {current.round} · Pick {current.overall} of {board.length}{current.team_id !== current.original_team && ` · via ${team(current.original_team)?.abbrev}`}</div>
              <div className="h-display truncate text-xl leading-tight">{myTurn ? <span className="text-white"><Ico e="⏰" /> Your pick!</span> : <TeamName team={team(current.team_id)} />}</div>
            </div>
            <div className="shrink-0 text-right">
              <div className={`num font-display text-5xl font-extrabold leading-none ${clockColor} ${remaining < 10_000 && status !== 'paused' ? 'animate-pulse' : ''}`}>{status === 'paused' ? <Ico e="⏸" /> : countdown(remaining)}</div>
              {/* the draft room keeps the clock: a pick that runs out is made on the second, and every pick reaches every phone at once */}
              {draftRoom && <div className="mt-1 inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-[.14em] text-emerald-300" title="Live: every pick reaches every phone the moment it's made"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />Live clock</div>}
            </div>
          </div>
          <div className="scroll-x mt-1.5 flex items-center gap-1.5 text-[11px] text-mute">
            <span className="shrink-0">Up next:</span>
            {upcoming.map((p) => <span key={p.id} className={`flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 ${p.team_id === me?.id ? 'bg-sky-500/20 text-sky-200' : 'bg-boards'}`}><TeamBadge team={team(p.team_id)} size={14} />{team(p.team_id)?.gm_name}</span>)}
            {picksUntilMine != null && picksUntilMine > 0 && <span className="ml-auto shrink-0 text-sky-300">You pick in {picksUntilMine}</span>}
          </div>
        </div>
      ) : status === 'done' ? (
        <div className="border-b border-white/[.08] bg-gradient-to-r from-emerald-500/20 via-emerald-500/5 to-emerald-500/20 px-3 py-4 text-center">
          <div className="h-display text-gold-shine text-2xl"><Ico e="🏁" /> Draft complete</div>
          <div className="text-balance text-xs text-mute">{made} picks made. Set your lineup on My Team, then start chirping.</div>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <Link to="/draft?t=analysis" className="btn-gold btn-sm"><Ico e="📈" /> Full draft analysis</Link>
            <button className="btn-ghost btn-sm" onClick={() => setReport(true)}><Ico e="📊" /> Report card</button>
          </div>
        </div>
      ) : (
        <div className="p-3">{Lobby}</div>
      )}

      {/* commish controls */}
      {me?.is_commish && (status === 'live' || status === 'paused') && (
        <div className="flex gap-1.5 border-b border-line bg-rink/60 px-3 py-1.5">
          <span className="self-center text-[11px] text-mute">Commish:</span>
          {status === 'live' ? <button className="btn-ghost btn-sm" onClick={() => run(() => rpc('draft_pause'))}><Ico e="⏸" /> Pause</button>
            : <button className="btn-ghost btn-sm" onClick={() => run(() => rpc('draft_resume'))}><Ico e="▶️" /> Resume</button>}
          <button className="btn-ghost btn-sm" onClick={() => confirm('Undo the last pick?') && run(() => rpc('draft_undo'), 'Pick undone')}><Ico e="↩️" /> Undo</button>
          {!myTurn && <span className="self-center text-[11px] text-mute">Tap a player → “Pick for team” to draft on someone’s behalf</span>}
        </div>
      )}

      {/* mobile tabs, plus sounds and the TV board */}
      <div className="flex items-center gap-1 border-b border-line px-2 py-1.5">
        <div className="scroll-x flex min-w-0 flex-1 gap-1 lg:hidden">
          {tabs.map((t) => <button aria-pressed={tab === t.k} key={t.k} className={`tab ${tab === t.k ? 'tab-on' : ''}`} onClick={() => setTab(t.k)}>{lead(t.label)}</button>)}
        </div>
        <div className="hidden min-w-0 flex-1 truncate text-xs text-mute lg:block"><Ico e="🔊" /> Horn when a pick lands, ticks under ten seconds on your clock. <Ico e="📺" /> TV mode is the full board for the big screen.</div>
        <SoundToggle fallback />
        <Link to="/draft?t=order" className="btn-ghost btn-sm" title="The full pick order, traded picks and keepers"><Ico e="📋" /><span className="hidden sm:inline">Draft list</span></Link>
        <Link to="/draft/tv" className="btn-ghost btn-sm" title="TV mode: the full board for the big screen"><Tv size={16} /><span className="hidden sm:inline">TV mode</span></Link>
      </div>

      {/* phone: one tab at a time; desktop: players | board+queue | chat */}
      {!wide && <div className={`flex min-h-0 ${pinned ? 'flex-1' : 'h-[calc(100dvh-12rem)] min-h-[420px] shrink-0'}`}>
        {tab === 'players' && PlayersTab}
        {tab === 'board' && BoardTab}
        {tab === 'queue' && QueueTab}
        {tab === 'team' && TeamTab}
        {tab === 'chat' && <ChatPanel channel="draft" compact className="flex-1" />}
        {tab === 'call' && <div className="flex min-h-0 flex-1 flex-col p-2"><DraftCall tall /></div>}
      </div>}
      {wide && <div className={`grid min-h-0 grid-cols-[minmax(280px,330px)_minmax(0,1fr)_minmax(250px,300px)] 2xl:grid-cols-[minmax(340px,420px)_minmax(0,1fr)_minmax(300px,380px)] gap-3 pt-3 ${pinned ? 'flex-1' : 'h-[calc(100dvh-6rem)] min-h-[560px] shrink-0 pb-3'}`}>
        <div className="card flex min-h-0 flex-col overflow-hidden">{PlayersTab}</div>
        <div className="flex min-h-0 min-w-0 flex-col gap-3">
          <div className="card flex min-h-0 flex-[3] flex-col overflow-hidden">{BoardTab}</div>
          <div className="card flex min-h-0 flex-[2] flex-col overflow-hidden">
            <div className="flex gap-1 border-b border-line p-1.5">
              <button aria-pressed={tab !== 'team'} className={`tab ${tab !== 'team' ? 'tab-on' : ''}`} onClick={() => setTab('queue')}>Queue</button>
              <button aria-pressed={tab === 'team'} className={`tab ${tab === 'team' ? 'tab-on' : ''}`} onClick={() => setTab('team')}>My team</button>
            </div>
            {spectator ? <div className="p-4 text-sm text-mute"><Ico e="🍿" /> You’re watching as a spectator: no queue, no picks, all the chirps.</div> : tab === 'team' ? TeamTab : QueueTab}
          </div>
        </div>
        <div className="flex min-h-0 flex-col gap-3">
          {!callOffered(league?.info) ? null : showCall ? <DraftCall tall /> : <button className="card flex items-center gap-2 px-3 py-2 text-left text-sm hover:bg-white/[.04]" onClick={() => setShowCall(true)}><span className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-500/15 text-emerald-300"><Ico e="🎙️" /></span><span className="flex-1"><span className="block font-semibold">Voice & video</span><span className="text-xs text-mute">Talk while you draft</span></span><span className="text-sky-300">Open</span></button>}
          <div className="card flex min-h-0 flex-1 flex-col overflow-hidden"><div className="border-b border-line px-3 py-2 text-sm font-semibold"><Ico e="💬" /> Draft chat</div><ChatPanel channel="draft" compact className="flex-1" /></div>
        </div>
      </div>}

      {/* pick announcement */}
      {flash && (() => {
        const p = players.get(flash.player_id!);
        return (
          <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--bar)+32px)] z-[65] flex justify-center px-4">
            <div className="animate-pop shine w-full max-w-sm overflow-hidden rounded-3xl border border-white/15 shadow-[0_30px_80px_-20px_rgba(0,0,0,.9)]"
              style={{ background: `radial-gradient(120% 100% at 0% 0%, ${team(flash.team_id)?.color}, #0b1222 70%)` }}>
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-2 text-[11px] font-bold uppercase tracking-[.2em] text-white/80">
                <span><Ico e="🚨" /> The pick is in</span><span className="num">#{flash.overall}{flash.auto ? ' · auto' : ''}</span>
              </div>
              <div className="flex items-center gap-4 p-4">
                <Headshot p={p} size={76} />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-white/85"><TeamBadge team={team(flash.team_id)} size={18} />{team(flash.team_id)?.name} select</div>
                  <div className="h-display text-shine truncate text-3xl leading-none">{p?.name}</div>
                  <div className="mt-1 flex items-center gap-1.5 text-xs text-white/70"><Pos p={p?.pos ?? 'C'} />{p?.nhl_team} · {fmtPts(p?.proj ?? 0, 0)} proj</div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <Sheet open={report} onClose={() => setReport(false)} title="📊 Draft report card" wide><DraftReport onPlayer={(id) => { setReport(false); setDetail(id); }} /></Sheet>

      <PlayerSheet id={detail} onClose={() => setDetail(null)} actions={detail && !taken(detail) ? (
        <>
          {myTurn && <button className="btn-primary" disabled={busy} onClick={() => draftPlayer(players.get(detail)!)}>Draft {players.get(detail)?.last_name}</button>}
          {me?.is_commish && !myTurn && status === 'live' && (
            <button className="btn-ghost" disabled={busy} onClick={() => confirm(`Pick ${players.get(detail)?.name} for ${team(current?.team_id)?.name}?`) && draftPlayer(players.get(detail)!)}><Ico e="🛠️" /> Pick for {team(current?.team_id)?.abbrev}</button>
          )}
          {!spectator && <button className="btn-ghost" onClick={() => toggleQueue(detail)}>{queue.includes(detail) ? '★ Queued' : '☆ Queue'}</button>}
        </>
      ) : undefined} />
    </div>
  );
}
