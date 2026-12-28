import { Fragment, useEffect, useMemo, useState } from 'react';
import { useSticky } from '../lib/sticky';
import { Link, useSearchParams } from 'react-router-dom';
import { useLeague, useNow, useSport } from '../lib/store';
import { positionKeys } from '../lib/sport';
import { useRead } from '../lib/back';
import { got, rpc, realtimeChannel, supabase } from '../lib/supabase';
import type { DraftPick, Player, Trade } from '../lib/types';
import { ago, fmtDateTime, fmtPts } from '../lib/format';
import { PlayerRow, PlayerTag } from '../components/PlayerCard';
import { Empty, Facts, LoadError, Section, TeamBadge, TeamName, useAction, PageHeader, Coin } from '../components/ui';
import { FutureConsiderations, FutureConsiderationsField, useFutureConsiderationsOn } from '../components/FutureConsiderations';
import { AfterNo, TradeAnalysis, TradeCompare, TradeFinder, TradeFit, useTradeValuer, usePickupStatus, type BuildSpec } from '../components/TradeTools';
import { PlayerPeek, ScoutBar, StatStrip, sortPlayers, useScout, useScoutCtx } from '../components/TradeScout';
import { TradeBlock } from '../components/TradeBlock';
import { activeAfter, dropOrder, evaluateSide, gradeSide, type Side } from '../lib/trade';
import { gradeColor } from '../lib/grades';
import { irOk } from '../lib/lineup';
import { Repeat2 } from 'lucide-react';
import { useBrand } from '../lib/brand';
import { Ico, lead } from '../components/Ico';
import { Held } from '../components/Held';
import { useKept, useLast } from '../lib/keepState';
import { isBlank, type MItem } from '../lib/tradeDraft';
import { useOffer } from '../lib/useOffer';

// choosing who goes to make room: the weakest first, tap to swap one for another
function DropPick({ pool, need, value, onChange, worth }: { pool: Player[]; need: number; value: Set<number>; onChange: (v: Set<number>) => void; worth: (p: Player) => number }) {
  return (
    <div className="flex flex-wrap gap-1">
      {pool.slice(0, 10).map((p) => {
        const on = value.has(p.id);
        return (
          <button aria-pressed={on} key={p.id} type="button" onClick={() => { const n = new Set(value); if (on) n.delete(p.id); else { if (n.size >= need) n.delete([...n][0]); n.add(p.id); } onChange(n); }}
            className={`rounded-full border px-2 py-0.5 text-xs ${on ? 'border-amber-300 bg-amber-400/25 text-amber-50' : 'border-white/10 bg-white/[.04] text-slate-300'}`}>
            {on ? <Ico e="✂️" /> : ''}{p.name} <span className="text-mute">{p.elig.join('/')} · {Math.round(worth(p))} pts left</span>
          </button>
        );
      })}
    </div>
  );
}


// how the league's trades are filtered. A countered offer was replaced by its counter, so it fell through with the rest
type ListView = 'open' | 'done' | 'dead' | 'all';
// the usual reasons for a no, one tap each
const DECLINE_WHY = ['Not enough coming back', 'Need a D', 'Need a goalie', 'Not moving him', 'Not right now'];
const DEAD = ['declined', 'cancelled', 'vetoed', 'failed', 'countered'];
const LIST_VIEWS: { key: ListView; label: string; empty: string }[] = [
  { key: 'open', label: 'Open', empty: 'No open offers' },
  { key: 'done', label: 'Done deals', empty: 'No done deals yet' },
  { key: 'dead', label: 'Fell through', empty: 'Nothing fell through' },
  { key: 'all', label: 'All', empty: 'No trades yet' },
];

const NO_TRADES: Trade[] = [];

export default function Trades() {
  const { me, teams, team, rosters, players, picks, league, season } = useLeague();
  const FILTERS = ['all', ...positionKeys(useSport()), 'picks'];
  const brand = useBrand();
  const now = useNow(30_000);
  const [params, setParams] = useSearchParams();
  const { busy, run } = useAction();
  const [known, setTrades] = useKept<Trade[] | null>('trades', null);
  const trades = known ?? NO_TRADES;
  // the offer in the builder, kept until it is sent (src/lib/tradeDraft.ts)
  const { partner, mode, setMode, offer, change, clear } = useOffer();
  const { note, future, extras, parties, drops: myDrops } = offer;
  const fcOn = useFutureConsiderationsOn();
  // only sent when there's something in it, so an offer never depends on the line being in the database yet
  const fcArg = () => (fcOn && future.trim() ? { p_future: future.trim() } : {});
  // unused free-agent pickups and the league's coins can go in a deal too
  const pkStatus = usePickupStatus();
  const [coinFree, setCoinFree] = useLast<Map<number, number>>('trades.coins', new Map());
  useRead(async () => got(await supabase.from('coin_balances').select('team_id,balance,escrow')) as { team_id: number; balance: number; escrow: number }[] | null,
    (d) => setCoinFree(new Map((d ?? []).map((c) => [c.team_id, Number(c.balance) - Number(c.escrow)]))));
  const pkLeft = (t: number) => pkStatus.find((x) => x.team_id === t)?.remaining ?? 0;
  const { v: valuer, rosterMax, sched, irOf, irCap, irAny } = useTradeValuer();
  const extrasN = extras.givePk + extras.getPk + extras.giveCoins + extras.getCoins;
  // scouting while you pick: what shows beside each player, a peek under any of them, and a side-by-side tray
  const scout = useScout({}, 'trades');
  const sctx = useScoutCtx();
  const [peek, setPeek] = useState<number | null>(null);
  const [compare, setCompare] = useLast<Set<number>>('trades.compare', new Set());
  const compareList = [...compare].map((id) => players.get(id)).filter((p): p is Player => !!p);
  const ownerOf = (id: number) => rosters.find((r) => r.player_id === id)?.team_id ?? 0;
  // the builder can show one position (or only picks) at a time
  const [posFilter, setPosFilter] = useSticky<string>('trades:pos', 'all');

  const [lost, load] = useRead(async () => got(await supabase.from('trades').select('*, trade_items(*)').order('id', { ascending: false }).limit(60)) as Trade[] | null, (d) => setTrades(d ?? []));
  // each trade's lines in the chat (the offer, the agreement, the deal done) and how many comments they have: the card
  // links to the talk
  const [talk, setTalk] = useLast<Map<number, { line: number; n: number }>>('trades.talk', new Map());
  const talked = trades.map((t) => t.id).join(',');
  useEffect(() => {
    if (!talked) return;
    (async () => {
      const { data: lines } = await supabase.from('messages').select('id, meta').eq('kind', 'system').eq('channel', 'general').in('meta->>trade', talked.split(','));
      if (!lines) return;
      const ls = lines as { id: number; meta: { trade?: number } }[];
      const { data: cs } = ls.length ? await supabase.from('messages').select('reply_to').eq('deleted', false).in('reply_to', ls.map((l) => l.id)) : { data: [] };
      const n = new Map<number, number>();
      for (const c of (cs ?? []) as { reply_to: number }[]) n.set(c.reply_to, (n.get(c.reply_to) ?? 0) + 1);
      const m = new Map<number, { line: number; n: number }>();
      // the newest line is where the talk is (the trade going through), the comments on every line count
      for (const l of ls.sort((a, b) => a.id - b.id)) {
        const t = Number(l.meta?.trade);
        m.set(t, { line: l.id, n: (m.get(t)?.n ?? 0) + (n.get(l.id) ?? 0) });
      }
      setTalk(m);
    })();
  }, [talked]);
  useEffect(() => {
    const ch = realtimeChannel('trades-page').on('postgres_changes', { event: '*', schema: 'public', table: 'trades' }, load).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const assets = (tid: number) => ({
    players: rosters.filter((r) => r.team_id === tid).map((r) => players.get(r.player_id)!).filter(Boolean).sort((a, b) => b.proj - a.proj),
    picks: picks.filter((p) => p.team_id === tid && !p.player_id).sort((a, b) => a.season.localeCompare(b.season) || a.round - b.round),
  });
  const mine = me ? assets(me.id) : { players: [], picks: [] };
  const theirs = partner ? assets(partner) : { players: [], picks: [] };
  // what is in the deal, less anyone (or any pick) that has moved since it was put there
  const still = (ids: Set<number>, have: { id: number }[]) => { const on = [...ids].filter((id) => have.some((x) => x.id === id)); return on.length === ids.size ? ids : new Set(on); };
  const give = still(offer.give, mine.players), get = still(offer.get, theirs.players), givePicks = still(offer.givePicks, mine.picks), getPicks = still(offer.getPicks, theirs.picks);
  const mitems = offer.items.filter((i) => (i.player_id ? ownerOf(i.player_id) : picks.find((k) => k.id === i.pick_id)?.team_id) === i.from);
  const flip = (s: Set<number>, set: (x: Set<number>) => void, id: number) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); set(n); };
  const valueOf = (ids: Set<number>) => [...ids].reduce((t, id) => t + (season.get(id)?.fpts ?? players.get(id)?.proj ?? 0), 0);
  const pastDeadline = league?.trade_deadline && now > new Date(league.trade_deadline).getTime();
  const pickLabel = (k: DraftPick, side: number) => `${k.season} R${k.round} pick${k.original_team !== side ? ` (via ${team(k.original_team)?.abbrev})` : ''}${k.overall ? ` · #${k.overall}` : ''}`;

  // the offer being countered, if any: sending the counter closes it as countered and links the two (migration 101)
  const countering = params.get('counter') ? trades.find((t) => t.id === Number(params.get('counter')) && t.status === 'proposed') : undefined;
  const propose = () => run(async () => {
    // sent as a new offer, the one it answers would stay open beside it
    if (params.get('counter') && !known) throw new Error('The offer you are answering hasn’t loaded yet. Try again in a moment.');
    await rpc('propose_trade', { p_to: partner, p_give: [...give], p_get: [...get], p_give_picks: [...givePicks], p_get_picks: [...getPicks], p_note: note || null,
      p_give_pickups: extras.givePk, p_get_pickups: extras.getPk, p_give_coins: extras.giveCoins, p_get_coins: extras.getCoins, p_drops: needDrops > 0 ? [...myDrops] : [],
      ...(countering && countering.from_team === partner ? { p_counter: countering.id } : {}), ...fcArg() });
    clear(); setParams({}); load();
  }, countering ? 'Counter-offer sent' : 'Trade offer sent');
  const proposeMulti = () => run(async () => {
    await rpc('propose_multi_trade', { p_items: mitems, p_note: note || null, p_drops: needDropsM > 0 ? [...myDrops] : [], ...fcArg() });
    clear(); load();
  }, 'Multi-team offer sent 📨');

  // analysis inputs for the two-team builder
  const twoSides: Side[] = useMemo(() => {
    if (!me || !partner) return [];
    const pk = (ids: Set<number>) => picks.filter((k) => ids.has(k.id));
    const myAfter = [...mine.players.filter((p) => !give.has(p.id)), ...theirs.players.filter((p) => get.has(p.id))];
    const theirAfter = [...theirs.players.filter((p) => !get.has(p.id)), ...mine.players.filter((p) => give.has(p.id))];
    return [
      { team: me.id, before: mine.players, after: myAfter, picksOut: pk(givePicks), picksIn: pk(getPicks), ir: irOf(me.id), irCap, irAny, drops: [...myDrops],
        pickupsOut: extras.givePk, pickupsIn: extras.getPk, pickupsLeft: pkLeft(me.id), coinsOut: extras.giveCoins, coinsIn: extras.getCoins },
      { team: partner, before: theirs.players, after: theirAfter, picksOut: pk(getPicks), picksIn: pk(givePicks), ir: irOf(partner), irCap, irAny,
        pickupsOut: extras.getPk, pickupsIn: extras.givePk, pickupsLeft: pkLeft(partner), coinsOut: extras.getCoins, coinsIn: extras.giveCoins },
    ];
  }, [me, partner, mine.players, theirs.players, give, get, givePicks, getPicks, picks, extras, myDrops, pkStatus, rosters]); // eslint-disable-line react-hooks/exhaustive-deps

  // multi-team: everyone involved, and each roster after the deal
  const allParties = me ? [me.id, ...parties] : [];
  const multiSides: Side[] = useMemo(() => allParties.map((t) => {
    const before = assets(t).players;
    const out = new Set(mitems.filter((i) => i.from === t && i.player_id).map((i) => i.player_id!));
    const inn = mitems.filter((i) => i.to === t && i.player_id).map((i) => players.get(i.player_id!)).filter((p): p is Player => !!p);
    return { team: t, before, after: [...before.filter((p) => !out.has(p.id)), ...inn], ir: irOf(t), irCap, irAny, pickupsLeft: pkLeft(t), drops: t === me?.id ? [...myDrops] : [],
      picksOut: picks.filter((k) => mitems.some((i) => i.from === t && i.pick_id === k.id)), picksIn: picks.filter((k) => mitems.some((i) => i.to === t && i.pick_id === k.id)) };
  }), [allParties.join(','), mitems, rosters, players, picks, myDrops, pkStatus]); // eslint-disable-line react-hooks/exhaustive-deps
  // how many players you'd be over the roster limit after the deal you're building (you name who goes)
  // the database's count (a hurt player coming in can take an open IR slot), so the drops asked for here are the ones it takes
  const activeOf = (ps: Player[], t: number) => activeAfter({ before: rosters.filter((r) => r.team_id === t).map((r) => players.get(r.player_id)).filter((p): p is Player => !!p), after: ps, ir: irOf(t), irCap, irAny });
  const needDrops = me && partner && twoSides[0] ? Math.max(0, activeOf(twoSides[0].after, me.id) - rosterMax) : 0;
  const myMulti = me ? multiSides.find((x) => x.team === me.id) : undefined;
  const needDropsM = me && myMulti ? Math.max(0, activeOf(myMulti.after, me.id) - rosterMax) : 0;
  const need = mode === 'two' ? needDrops : needDropsM;
  const myAfterNow = mode === 'two' ? twoSides[0]?.after ?? [] : myMulti?.after ?? [];
  const dropPool = dropOrder(myAfterNow, myAfterNow.filter((p) => me && mine.players.includes(p) && !irOf(me.id).has(p.id)), valuer);
  useEffect(() => {
    // start from the weakest players; the GM can swap in anyone else
    if (need === 0) { if (myDrops.size) change({ drops: new Set() }); return; }
    const keep = [...myDrops].filter((id) => dropPool.some((p) => p.id === id)).slice(0, need);
    for (const p of dropPool) { if (keep.length >= need) break; if (!keep.includes(p.id)) keep.push(p.id); }
    if (keep.length !== myDrops.size || keep.some((id) => !myDrops.has(id))) change({ drops: new Set(keep) });
  }, [need, dropPool.map((p) => p.id).join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  const mitem = (from: number, key: 'player_id' | 'pick_id', id: number) => mitems.find((i) => i.from === from && i[key] === id);
  const toggleM = (from: number, key: 'player_id' | 'pick_id', id: number) => {
    const cur = mitem(from, key, id);
    change({ items: cur ? mitems.filter((i) => i !== cur) : [...mitems, { from, to: allParties.find((t) => t !== from)!, [key]: id }] });
  };
  const setDest = (item: MItem, to: number) => change({ items: mitems.map((i) => (i === item ? { ...i, to } : i)) });

  // what a side sends, line by line; a player is a tag that opens his card (injury, tonight, news) right here
  const describe = (t: Trade, side: number, to?: number) => (t.trade_items ?? []).filter((i) => !i.release && i.from_team === side && (to == null || i.to_team === to)).map((i): { k: string; n: React.ReactNode } => {
    const n = itemText(i, side);
    const p = i.player_id ? players.get(i.player_id) : undefined;
    return { k: `${i.id}`, n: p ? <PlayerTag p={p} /> : lead(n) };
  });
  const itemText = (i: NonNullable<Trade['trade_items']>[number], side: number) => {
    if (i.player_id) return players.get(i.player_id)?.name ?? 'Player';
    if (i.pickups) return `🎟️ ${i.pickups} free-agent pickup${i.pickups > 1 ? 's' : ''}`;
    if (i.coins) return `${brand.coin.emoji} ${i.coins} ${brand.coin.name}`;
    const pk = picks.find((p) => p.id === i.pick_id);
    return pk ? `${pk.season} R${pk.round} pick${pk.original_team !== side ? ` (via ${team(pk.original_team)?.abbrev})` : ''}` : 'Pick';
  };
  const partiesOf = (t: Trade) => t.parties ?? [t.from_team, t.to_team];
  // a pending trade as sides: each team's roster now, and after the deal
  const sidesOf = (t: Trade): Side[] => {
    const ps = partiesOf(t);
    const items = t.trade_items ?? [];
    const dest = (i: { from_team: number; to_team: number | null }) => i.to_team ?? ps.find((x) => x !== i.from_team)!;
    const moves = items.filter((i) => !i.release);
    const sum = (f: (i: (typeof items)[number]) => boolean, k: 'pickups' | 'coins') => moves.filter(f).reduce((n, i) => n + (i[k] ?? 0), 0);
    return ps.map((tid) => {
      const before = assets(tid).players;
      const out = new Set(moves.filter((i) => i.from_team === tid && i.player_id).map((i) => i.player_id!));
      const inn = moves.filter((i) => dest(i) === tid && i.from_team !== tid && i.player_id).map((i) => players.get(i.player_id!)).filter((p): p is Player => !!p);
      return { team: tid, before, after: [...before.filter((p) => !out.has(p.id)), ...inn], ir: irOf(tid), irCap, irAny, pickupsLeft: pkLeft(tid),
        drops: items.filter((i) => i.release && i.from_team === tid).map((i) => i.player_id!),
        pickupsOut: sum((i) => i.from_team === tid, 'pickups'), pickupsIn: sum((i) => dest(i) === tid && i.from_team !== tid, 'pickups'),
        coinsOut: sum((i) => i.from_team === tid, 'coins'), coinsIn: sum((i) => dest(i) === tid && i.from_team !== tid, 'coins'),
        picksOut: picks.filter((k) => moves.some((i) => i.from_team === tid && i.pick_id === k.id)),
        picksIn: picks.filter((k) => moves.some((i) => dest(i) === tid && i.from_team !== tid && i.pick_id === k.id)) };
    });
  };
  const [openTrade, setOpenTrade] = useState<number | null>(null);
  // accepting an offer that leaves you over the roster limit: name who goes first
  const [accepting, setAccepting] = useState<{ id: number; need: number; pool: Player[]; drops: Set<number> } | null>(null);
  // turning an offer down: one tap for the usual reasons (or the GM's own words), so the GM who made it knows what
  // would work next time (migration 386: 106 offers, one trade, and not one no said why)
  const [declining, setDeclining] = useState<{ id: number; reason: string } | null>(null);
  const decline = (t: Trade, reason: string) => run(async () => { await rpc('decline_trade', { p_trade: t.id, p_reason: reason.trim() || null }); setDeclining(null); load(); }, 'Declined');
  const accept = (t: Trade, drops: number[] = []) => run(async () => { await rpc('respond_trade', { p_trade: t.id, p_accept: true, p_drops: drops }); setAccepting(null); load(); },
    t.parties ? 'Accepted. Waiting on the others.' : 'Accepted! Off to the commish.');
  const tryAccept = (t: Trade) => {
    if (!me) return;
    const mineSide = sidesOf(t).find((x) => x.team === me.id);
    const n = mineSide ? Math.max(0, activeOf(mineSide.after, me.id) - rosterMax) : 0;
    if (!n) { accept(t); return; }
    const pool = dropOrder(mineSide!.after, mineSide!.after.filter((p) => mine.players.includes(p) && !irOf(me.id).has(p.id)), valuer);
    setAccepting({ id: t.id, need: n, pool, drops: new Set(pool.slice(0, n).map((p) => p.id)) });
  };
  // offers waiting on you open with the full assessment showing
  const isOpen = (t: Trade) => openTrade === t.id || (canRespond(t) && openTrade !== -t.id);
  const gradesOf = (t: Trade) => sidesOf(t).map((sd) => gradeSide(evaluateSide(sd, valuer, rosterMax, sched), { coin: brand.coin.name }));
  const canRespond = (t: Trade) => !!me && t.status === 'proposed' && (t.parties ? partiesOf(t).includes(me.id) && t.from_team !== me.id && !(t.accepted_by ?? []).includes(me.id) : t.to_team === me.id);

  const groups = useMemo(() => ({
    incoming: trades.filter((t) => canRespond(t)),
    outgoing: trades.filter((t) => t.status === 'proposed' && !canRespond(t) && !!me && partiesOf(t).includes(me.id)),
    league: trades.filter((t) => t.status === 'proposed' && !(me && partiesOf(t).includes(me.id))),
    review: trades.filter((t) => t.status === 'accepted'),
    done: trades.filter((t) => !['proposed', 'accepted'].includes(t.status)),
  }), [trades, me]); // eslint-disable-line react-hooks/exhaustive-deps

  // the league's trades under one filter (see the list at the foot of the page). Open leaves out the offers waiting on
  // this GM and the ones waiting on the commish: those sit at the top with their buttons
  const [listView, setListView] = useSticky<ListView>('trades:list', 'open');
  const lists = useMemo(() => ({
    open: [...groups.outgoing, ...groups.league].sort((a, b) => b.id - a.id),
    done: trades.filter((t) => t.status === 'approved'),
    dead: trades.filter((t) => DEAD.includes(t.status)),
    all: trades,
  }), [trades, groups]);
  const shown = lists[listView] ?? lists.open;

  // a trade as a card. A render function, not a component made inside this page: a component defined in here would be a
  // new type on every render (the clock ticks, live scores land), so React would rebuild the card and everything in it,
  // and the analysis tabs and filters a GM had open would snap back to their defaults
  // a line of what a side sends: the bullet keeps its own column, so a player whose chips (IR, out tonight, news) don't
  // fit beside his name wraps under the name rather than leaving the bullet alone on a line of its own
  const bullet = 'flex items-start gap-1.5';
  const tradeCard = (t: Trade, children?: React.ReactNode) => {
    const ps = partiesOf(t);
    return (
      <div className="card p-3">
        <div className="mb-2 flex items-center justify-between text-xs text-mute">
          <span>#{t.id} · {ago(t.created_at, now)}{t.parties && <> · {t.parties.length}-team trade</>}{t.counter_of && <> · <Ico e="↩️" /> counter to #{t.counter_of}</>}</span>
          <span className={`chip ${t.status === 'approved' ? 'text-emerald-300' : ['vetoed', 'declined', 'failed'].includes(t.status) ? 'text-red-300' : t.status === 'countered' ? 'text-sky-300' : ''}`}>{t.status}</span>
        </div>
        <div className={`grid gap-3 ${ps.length > 2 ? 'sm:grid-cols-3' : 'grid-cols-2'}`}>
          {ps.map((side) => (
            <div key={side}>
              <div className="mb-1 flex items-center gap-1.5 text-sm"><TeamBadge team={team(side)} size={20} /><TeamName link team={team(side)} className="min-w-0 break-words leading-tight" />
                {t.parties && t.status === 'proposed' && <span className="ml-auto text-xs" title={(t.accepted_by ?? []).includes(side) ? 'Accepted' : 'Waiting'}>{(t.accepted_by ?? []).includes(side) ? <Ico e="✅" /> : <Ico e="⏳" />}</span>}</div>
              <div className="text-xs text-mute">sends</div>
              {t.parties ? (
                <ul className="space-y-0.5 text-sm">{ps.filter((o) => o !== side).flatMap((o) => describe(t, side, o).map((d) => <li key={`${o}-${d.k}`} className={bullet}><span aria-hidden>•</span><span className="min-w-0">{d.n} <span className="text-mute">→ {team(o)?.abbrev}</span></span></li>))}{describe(t, side).length === 0 && <li className="text-mute">nothing</li>}</ul>
              ) : (
                <ul className="space-y-0.5 text-sm">{describe(t, side).map((d) => <li key={d.k} className={bullet}><span aria-hidden>•</span><span className="min-w-0">{d.n}</span></li>)}{describe(t, side).length === 0 && <li className="text-mute">nothing</li>}</ul>
              )}
              {(t.trade_items ?? []).filter((i) => i.release && i.from_team === side).map((i) => <div key={i.id} className="mt-0.5 text-xs text-amber-200"><Ico e="✂️" /> drops {players.get(i.player_id!)?.name ?? 'a player'} to make room</div>)}
            </div>
          ))}
        </div>
        <FutureConsiderations text={t.future_considerations} className="mt-2" />
        {(t.status === 'proposed' || t.status === 'accepted') && (() => {
          const gs = gradesOf(t);
          return (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-white/[.03] px-2 py-1.5 text-xs">
              <span className="text-mute">Grades</span>
              {gs.map((g) => <span key={g.team} className="flex items-center gap-1"><TeamBadge team={team(g.team)} size={16} />{team(g.team)?.gm_name}<b className={`h-display text-base ${gradeColor(g.grade)}`}>{g.grade}</b></span>)}
              <button type="button" aria-expanded={isOpen(t)} className="reach ml-auto text-sky-300 hover:underline" onClick={() => setOpenTrade(isOpen(t) ? -t.id : t.id)}>{isOpen(t) ? 'Hide' : 'Full assessment & stats'}</button>
            </div>
          );
        })()}
        {isOpen(t) && <div className="mt-2"><TradeAnalysis sides={sidesOf(t)} compact /></div>}
        {t.note && <p className="mt-2 rounded-lg bg-boards px-2 py-1 text-xs italic">“{t.note}”</p>}
        {t.review_note && <p className="mt-1 text-xs text-mute">Commish: {t.review_note}</p>}
        {t.status === 'declined' && t.decline_reason && <p className="mt-1 text-xs text-red-200/90">Why not: “{t.decline_reason}”</p>}
        {talk.get(t.id) && (
          <Link to={`/chat?m=${talk.get(t.id)!.line}`} className="mt-2 flex items-center gap-2 rounded-xl border border-gold/25 bg-gold/[.08] px-3 py-2 text-sm font-semibold text-gold transition hover:bg-gold/[.14]">
            <Ico e="💬" /> {talk.get(t.id)!.n ? `${talk.get(t.id)!.n} comment${talk.get(t.id)!.n === 1 ? '' : 's'} in the chat` : 'Talk about it in the chat'}<span className="ml-auto text-xs">→</span>
          </Link>
        )}
        {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
      </div>
    );
  };

  // the short résumé under each player in the builder: this season if it's started, else last season; a figure nobody has
  // (the NHL's older reports are gone) is left out
  const statFacts = (p: Player): string[] => {
    const s = season.get(p.id);
    const t = (s && s.gp ? s.totals : p.last_stats) as Record<string, number | null> | null;
    const gp = s && s.gp ? s.gp : (p.last_stats?.gp ?? 0);
    if (!t || !gp) return ['no NHL games'];
    const of = (...kinds: [string, string][]) => kinds.flatMap(([k, name]) => (t[k] == null ? [] : [`${t[k]} ${name}`]));
    const fp = s && s.gp ? s.fpts : p.last_fp;
    return [...(s && s.gp ? [] : ['’25-26']), ...(fp == null ? [] : [`${fmtPts(fp, 1)} FP`]), `${gp} GP`,
      ...(p.pos !== 'G' ? of(['g', 'G'], ['a', 'A'], ['ppp', 'PPP'], ['sog', 'SOG'], ['hit', 'H'], ['blk', 'B'])
        : [...of(['w', 'W']), ...(t.sa ? [`${((t.sv ?? 0) / t.sa).toFixed(3).replace(/^0/, '')} SV%`] : []), ...of(['sho', 'SO'])])];
  };
  const buildFromFinder = (b: BuildSpec) => {
    const q: Record<string, string> = { with: String(b.partner), give: b.give.map((x) => x.id).join(','), get: b.get.map((x) => x.id).join(',') };
    if (b.givePicks?.length) q.givePicks = b.givePicks.map((k) => k.id).join(',');
    if (b.getPicks?.length) q.getPicks = b.getPicks.map((k) => k.id).join(',');
    if (b.givePk) q.givePk = String(b.givePk);
    if (b.getPk) q.getPk = String(b.getPk);
    setParams(q);
    document.getElementById('trade-builder')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  // a counter: the offer turned around in the builder (what they asked of you is what you send, what they offered is
  // what you get, picks, pickups and coins included), ready to change and send back
  const counter = (t: Trade) => {
    if (!me) return;
    const items = (t.trade_items ?? []).filter((i) => !i.release);
    const mineOut = items.filter((i) => i.from_team === me.id), theirsOut = items.filter((i) => i.from_team === t.from_team);
    const ids = (xs: typeof items, k: 'player_id' | 'pick_id') => xs.map((i) => i[k]).filter((x): x is number => x != null).join(',');
    const sum = (xs: typeof items, k: 'pickups' | 'coins') => xs.reduce((n, i) => n + (i[k] ?? 0), 0);
    const q: Record<string, string> = { with: String(t.from_team), counter: String(t.id), give: ids(mineOut, 'player_id'), get: ids(theirsOut, 'player_id') };
    if (ids(mineOut, 'pick_id')) q.givePicks = ids(mineOut, 'pick_id');
    if (ids(theirsOut, 'pick_id')) q.getPicks = ids(theirsOut, 'pick_id');
    if (sum(mineOut, 'pickups')) q.givePk = String(sum(mineOut, 'pickups'));
    if (sum(theirsOut, 'pickups')) q.getPk = String(sum(theirsOut, 'pickups'));
    if (sum(mineOut, 'coins')) q.giveCoins = String(sum(mineOut, 'coins'));
    if (sum(theirsOut, 'coins')) q.getCoins = String(sum(theirsOut, 'coins'));
    setParams(q, { state: { future: t.future_considerations ?? '' } });
    // the builder is further down the page: take the GM there once it has the deal in it
    window.setTimeout(() => document.getElementById('trade-builder')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };
  // a declined offer goes back in the builder as it was sent, to change and send again
  const again = (t: Trade) => {
    if (!me) return;
    const items = (t.trade_items ?? []).filter((i) => !i.release);
    const mineOut = items.filter((i) => i.from_team === me.id), theirsOut = items.filter((i) => i.from_team === t.to_team);
    const ids = (xs: typeof items, k: 'player_id' | 'pick_id') => xs.map((i) => i[k]).filter((x): x is number => x != null).join(',');
    const sum = (xs: typeof items, k: 'pickups' | 'coins') => xs.reduce((n, i) => n + (i[k] ?? 0), 0);
    const q: Record<string, string> = { with: String(t.to_team), give: ids(mineOut, 'player_id'), get: ids(theirsOut, 'player_id') };
    if (ids(mineOut, 'pick_id')) q.givePicks = ids(mineOut, 'pick_id');
    if (ids(theirsOut, 'pick_id')) q.getPicks = ids(theirsOut, 'pick_id');
    if (sum(mineOut, 'pickups')) q.givePk = String(sum(mineOut, 'pickups'));
    if (sum(theirsOut, 'pickups')) q.getPk = String(sum(theirsOut, 'pickups'));
    if (sum(mineOut, 'coins')) q.giveCoins = String(sum(mineOut, 'coins'));
    if (sum(theirsOut, 'coins')) q.getCoins = String(sum(theirsOut, 'coins'));
    setParams(q, { state: { future: t.future_considerations ?? '' } });
    window.setTimeout(() => document.getElementById('trade-builder')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };
  // after a no: under the offering GM's own declined two-team offer of the last two weeks (AfterNo in TradeTools)
  const afterNo = (t: Trade) => {
    if (!me || me.role === 'spectator' || pastDeadline || t.status !== 'declined' || t.parties || t.from_team !== me.id || t.to_team == null) return undefined;
    if (now - Date.parse(t.created_at) > 14 * 86400e3) return undefined;
    const pl = (side: number) => (t.trade_items ?? []).filter((i) => !i.release && i.from_team === side && i.player_id != null).map((i) => i.player_id!);
    return <AfterNo partner={t.to_team} give={pl(me.id)} get={pl(t.to_team)} reason={t.decline_reason} onBuild={buildFromFinder} onAgain={() => again(t)} />;
  };
  // (a render function too, for the same reason: its scroll position and open peeks survive the page refreshing)
  const assetList = ({ tid, players: ps, picks: ks, isOn, onFlip, dest }: { tid: number; players: Player[]; picks: DraftPick[]; isOn: (k: 'player_id' | 'pick_id', id: number) => boolean; onFlip: (k: 'player_id' | 'pick_id', id: number) => void; dest?: (k: 'player_id' | 'pick_id', id: number) => React.ReactNode }) => (
    <div className="max-h-[32rem] divide-y divide-white/[.06] overflow-y-auto rounded-xl border border-line">
      {sortPlayers(ps, scout.sort, sctx).filter((p) => isOn('player_id', p.id) || posFilter === 'all' || (posFilter !== 'picks' && (p.pos === posFilter || p.elig.includes(posFilter)))).map((p) => {
        const on = isOn('player_id', p.id), cmp = compare.has(p.id);
        return (
          <div key={p.id} className={`px-2 py-1.5 ${on ? 'bg-sky-500/15' : ''}`}>
            <div className="flex items-center gap-2">
              <input type="checkbox" checked={on} onChange={() => onFlip('player_id', p.id)} className="h-4 w-4 shrink-0 accent-sky-400" aria-label={`${p.name} in the deal`} />
              <div className="min-w-0 flex-1"><PlayerRow p={p} sub={<span className="basis-full"><Facts of={statFacts(p)} /></span>} /></div>
              {on && dest?.('player_id', p.id)}
              <button aria-pressed={cmp} type="button" title={cmp ? 'Take out of the comparison' : 'Compare side by side'} aria-label={`Compare ${p.name}`} onClick={() => { const n = new Set(compare); n.has(p.id) ? n.delete(p.id) : n.add(p.id); setCompare(n); }}
                className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg border text-sm ${cmp ? 'border-gold/60 bg-gold/20' : 'border-white/10 text-mute'}`}><Ico e="⚖️" /></button>
              <button aria-expanded={peek === p.id} type="button" title="Every number, past and future" aria-label={`More numbers: ${p.name}`} onClick={() => setPeek(peek === p.id ? null : p.id)}
                className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg border text-xs ${peek === p.id ? 'border-sky-400/60 bg-sky-500/20' : 'border-white/10 text-mute'}`}>{peek === p.id ? '▴' : '▾'}</button>
            </div>
            <div className="mt-1 flex justify-end pl-6"><StatStrip p={p} s={scout} c={sctx} /></div>
            {peek === p.id && <div className="mt-1.5"><PlayerPeek p={p} c={sctx} /></div>}
          </div>
        );
      })}
      {ks.filter((k) => isOn('pick_id', k.id) || posFilter === 'all' || posFilter === 'picks').map((k) => (
        <label key={`pk${k.id}`} className={`flex cursor-pointer items-center gap-2 px-2 py-2 text-sm ${isOn('pick_id', k.id) ? 'bg-sky-500/15' : ''}`}>
          <input type="checkbox" checked={isOn('pick_id', k.id)} onChange={() => onFlip('pick_id', k.id)} className="h-5 w-5 accent-sky-400" />
          <span className="flex-1"><Ico e="📋" /> {pickLabel(k, tid)}</span>
          {isOn('pick_id', k.id) && dest?.('pick_id', k.id)}
        </label>
      ))}
    </div>
  );

  // show one position at a time (or only picks) in the asset lists; whatever is already in the deal stays visible
  const posBar = (
    <div className="scroll-x flex items-center gap-1">
      <span className="label mr-1 shrink-0">Show</span>
      {FILTERS.map((f) => <button aria-pressed={posFilter === f} key={f} onClick={() => setPosFilter(f)} className={`shrink-0 rounded-full px-2.5 py-1.5 text-[11px] font-semibold ${posFilter === f ? 'bg-gold text-ice' : 'bg-white/[.05] text-mute'}`}>{f === 'all' ? 'Everyone' : f === 'picks' ? <><Ico e="📋" /> Picks</> : f}</button>)}
    </div>
  );
  // a hurt player coming in takes an IR slot the deal leaves open (the database's count), so say so rather than let the
  // roster number look wrong
  const toIr = (() => {
    if (!me) return [];
    const had = new Set(mine.players.map((p) => p.id)), ir = irOf(me.id);
    const free = Math.max(0, irCap - myAfterNow.filter((p) => had.has(p.id) && ir.has(p.id)).length);
    return myAfterNow.filter((p) => !had.has(p.id) && irAny.has(p.id) && irOk(p.injury_status)).slice(0, free);
  })();
  const irNote = toIr.length > 0 && (
    <div className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/[.04] p-2.5 text-xs text-slate-300">
      <span aria-hidden><Ico e="🩹" /></span>
      <span>{toIr.map((p, i) => <Fragment key={p.id}>{i > 0 && ' and '}<PlayerTag p={p} /></Fragment>)} {toIr.length === 1 ? 'comes in hurt and goes' : 'come in hurt and go'} straight to your open IR {toIr.length === 1 ? 'slot' : 'slots'}, so {toIr.length === 1 ? 'he doesn’t' : 'they don’t'} count against your roster.</span>
    </div>
  );
  // over the limit: name who goes with the deal
  const dropBox = need > 0 && (
    <div className="space-y-1.5 rounded-xl border border-amber-400/30 bg-amber-500/10 p-2.5">
      <div className="text-xs text-amber-100"><Ico e="✂️" /> You'd have {rosterMax + need} active players, {need} over the limit. Pick {need === 1 ? 'who goes' : `the ${need} who go`} with the trade (only if it goes through). The weakest you can spare is picked to start:</div>
      <DropPick pool={dropPool} need={need} value={myDrops} onChange={(drops) => change({ drops })} worth={valuer.player} />
    </div>
  );

  return (
    <div className="space-y-5">
      <PageHeader icon={<Repeat2 size={22} className="text-blue" />} title="Trades" sub={<>Deadline {league?.trade_deadline ? fmtDateTime(league.trade_deadline) : 'TBD'}</>}
        right={lists.open.length > 0 && (
          // the open offers sit under the trade builder; on a phone that's a long way down, so the header jumps there
          <button type="button" className="btn-ghost btn-sm" onClick={() => { setListView('open'); document.getElementById('trade-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
            {lists.open.length} open {lists.open.length === 1 ? 'offer' : 'offers'} ↓
          </button>
        )} />

      <Held until={known !== null || lost}>
      {groups.incoming.length > 0 && (
        <Section title="Offers for you">
          <div className="space-y-2">{groups.incoming.map((t) => (
            <Fragment key={t.id}>{tradeCard(t, <>
              {accepting?.id === t.id ? (
                <div className="w-full space-y-1.5 rounded-xl border border-amber-400/30 bg-amber-500/10 p-2 text-sm">
                  <div className="text-xs text-amber-100">This puts you {accepting.need} over the roster limit. Pick {accepting.need === 1 ? 'who goes' : `the ${accepting.need} who go`} with the trade (only if it goes through). Weakest you can spare first:</div>
                  <DropPick pool={accepting.pool} need={accepting.need} value={accepting.drops} onChange={(d) => setAccepting({ ...accepting, drops: d })} worth={valuer.player} />
                  <div className="flex gap-2">
                    <button className="btn-primary btn-sm" disabled={busy || accepting.drops.size !== accepting.need} onClick={() => accept(t, [...accepting.drops])}>Accept and drop {accepting.drops.size}</button>
                    <button className="btn-ghost btn-sm" onClick={() => setAccepting(null)}>Not yet</button>
                  </div>
                </div>
              ) : <button className="btn-primary" disabled={busy} onClick={() => tryAccept(t)}>Accept</button>}
              {declining?.id === t.id ? (
                <div className="w-full space-y-2 rounded-xl border border-red-400/25 bg-red-500/[.08] p-2.5">
                  <div className="text-xs font-semibold text-red-100">Tell {team(t.from_team)?.gm_name ?? 'them'} why (optional): it goes with the no</div>
                  <div className="flex flex-wrap gap-1.5">
                    {DECLINE_WHY.map((w) => (
                      <button aria-pressed={declining.reason === w} key={w} type="button" onClick={() => setDeclining({ id: t.id, reason: w })}
                        className={`chip min-h-8 ${declining.reason === w ? 'border-gold/60 bg-gold/15 text-gold' : ''}`}>{w}</button>
                    ))}
                  </div>
                  <input className="input" maxLength={140} placeholder="Or in your own words" value={declining.reason}
                    onChange={(e) => setDeclining({ id: t.id, reason: e.target.value })} />
                  <div className="flex gap-2">
                    <button className="btn-sm rounded-lg bg-red-500/80 px-3 font-bold text-white disabled:opacity-50" disabled={busy} onClick={() => decline(t, declining.reason)}>Decline</button>
                    <button className="btn-ghost btn-sm" onClick={() => setDeclining(null)}>Not yet</button>
                  </div>
                </div>
              ) : <button className="btn-ghost" disabled={busy} onClick={() => setDeclining({ id: t.id, reason: '' })}>Decline</button>}
              {!t.parties && declining?.id !== t.id && <button className="btn-ghost" disabled={busy} onClick={() => counter(t)}>Counter</button>}
            </>)}</Fragment>
          ))}</div>
        </Section>
      )}

      {groups.review.length > 0 && (
        <Section title="Awaiting commissioner review">
          <div className="space-y-2">{groups.review.map((t) => (
            <Fragment key={t.id}>{tradeCard(t, <>
              {me?.is_commish ? (
                <>
                  <button className="btn-primary" disabled={busy} onClick={() => run(async () => { await rpc('review_trade', { p_trade: t.id, p_approve: true, p_note: null }); load(); }, 'Trade approved')}><Ico e="✅" /> Approve</button>
                  <button className="btn-ghost text-red-300" disabled={busy} onClick={() => { const n = prompt('Reason for veto?'); if (n !== null) run(async () => { await rpc('review_trade', { p_trade: t.id, p_approve: false, p_note: n }); load(); }, 'Trade vetoed'); }}><Ico e="🚫" /> Veto</button>
                </>
              ) : <span className="text-xs text-mute">Auto-approves {league?.trade_review_hours ?? 24}h after acceptance unless the commish steps in.</span>}
            </>)}</Fragment>
          ))}</div>
        </Section>
      )}

      {!pastDeadline && league?.phase !== 'draft' && (
        <Section title="📣 The trade block" right={<span className="text-xs text-mute">who's selling, who's buying</span>}>
          <TradeBlock onBuild={buildFromFinder} />
        </Section>
      )}

      {me?.role !== 'spectator' && !pastDeadline && league?.phase !== 'draft' && (
        <Section title="🧭 Who needs what" right={<span className="text-xs text-mute">position ranks, best partners</span>}>
          <TradeFit onPick={(t) => { setParams({ with: String(t) }); document.getElementById('trade-builder')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} />
        </Section>
      )}

      {me?.role !== 'spectator' && !pastDeadline && league?.phase !== 'draft' && (
        <Section title="Find a trade">
          <TradeFinder onBuild={buildFromFinder} />
        </Section>
      )}

      <Section title="Propose a trade">
        <div id="trade-builder" />
        {me?.role === 'spectator' ? <div className="card p-4 text-sm text-mute"><Ico e="🍿" /> Spectators can watch the trade market, not play it. Join as a GM and this opens up.</div> : pastDeadline ? <div className="card p-4 text-sm text-mute">The trade deadline has passed. See you in the offseason.</div> : (
          <div className="card space-y-3 p-3">
            <div className="flex flex-wrap gap-1">
              <button aria-pressed={mode === 'two'} className={`tab ${mode === 'two' ? 'tab-on' : 'bg-white/[.05]'}`} onClick={() => setMode('two')}>Two teams</button>
              <button aria-pressed={mode === 'multi'} className={`tab ${mode === 'multi' ? 'tab-on' : 'bg-white/[.05]'}`} onClick={() => setMode('multi')}>Three or more teams</button>
              {!isBlank(offer) && <button type="button" className="reach ml-auto self-center px-1 text-xs text-mute hover:text-white" onClick={() => { clear(); if (partner) setParams({ with: String(partner) }, { replace: true }); }}>Start over</button>}
            </div>

            {mode === 'two' && (
              <>
                <div className="scroll-x flex gap-1.5">
                  {teams.filter((t) => t.id !== me?.id).map((t) => (
                    <button aria-pressed={partner === t.id} key={t.id} onClick={() => setParams({ with: String(t.id) })}
                      className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm ${partner === t.id ? 'border-white bg-white text-ice' : 'border-line bg-boards'}`}>
                      <TeamBadge team={t} size={20} />{t.gm_name}
                    </button>
                  ))}
                </div>
                {partner && countering && countering.from_team === partner && (
                  <div className="rounded-xl border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-100"><Ico e="↩️" /> Countering {team(partner)?.gm_name}’s offer #{countering.id}: it’s loaded below the other way round. Change anything, then send. Sending it closes their offer as countered.</div>
                )}
                {partner && (
                  <>
                    <ScoutBar s={scout} hasG={[...mine.players, ...theirs.players].some((p) => p.pos === 'G')} />
                    {posBar}
                    {compareList.length > 0 && <TradeCompare moving={compareList.map((p) => ({ p, to: ownerOf(p.id) }))} title="Side by side" showTo={false} onClear={() => setCompare(new Set())} />}
                    <div className="grid gap-3 sm:grid-cols-2">
                      {[{ label: 'You send', tid: me!.id, a: mine, sel: give, set: (give: Set<number>) => change({ give }), psel: givePicks, pset: (givePicks: Set<number>) => change({ givePicks }), pk: 'givePk' as const, cn: 'giveCoins' as const },
                        { label: `${team(partner)?.gm_name} sends`, tid: partner, a: theirs, sel: get, set: (get: Set<number>) => change({ get }), psel: getPicks, pset: (getPicks: Set<number>) => change({ getPicks }), pk: 'getPk' as const, cn: 'getCoins' as const }].map((col) => (
                        <div key={col.label} className="min-w-0">
                          <div className="label mb-1 flex justify-between"><span>{col.label}</span><span>{fmtPts(valueOf(col.sel), 0)} pts value</span></div>
                          {assetList({ tid: col.tid, players: col.a.players, picks: col.a.picks,
                            isOn: (k, id) => (k === 'player_id' ? col.sel.has(id) : col.psel.has(id)),
                            onFlip: (k, id) => (k === 'player_id' ? flip(col.sel, col.set, id) : flip(col.psel, col.pset, id)) })}
                          <div className="mt-2 grid grid-cols-2 gap-2">
                            <label className="rounded-xl border border-white/[.08] bg-white/[.03] px-2 py-1.5 text-[11px] text-mute"><Ico e="🎟️" /> Free-agent pickups <span className="text-slate-400">({pkLeft(col.tid)} left)</span>
                              <input className="input mt-1 py-1" type="number" min={0} max={pkLeft(col.tid)} value={extras[col.pk] || ''} placeholder="0"
                                onChange={(e) => change({ extras: { ...extras, [col.pk]: Math.max(0, Math.min(pkLeft(col.tid), Math.floor(Number(e.target.value) || 0))) } })} /></label>
                            <label className="rounded-xl border border-white/[.08] bg-white/[.03] px-2 py-1.5 text-[11px] text-mute"><Coin /> {brand.coin.name} <span className="text-slate-400">({Math.max(0, coinFree.get(col.tid) ?? 0)} free)</span>
                              <input className="input mt-1 py-1" type="number" min={0} max={Math.max(0, coinFree.get(col.tid) ?? 0)} value={extras[col.cn] || ''} placeholder="0"
                                onChange={(e) => change({ extras: { ...extras, [col.cn]: Math.max(0, Math.min(Math.max(0, coinFree.get(col.tid) ?? 0), Math.floor(Number(e.target.value) || 0))) } })} /></label>
                          </div>
                        </div>
                      ))}
                    </div>
                    {irNote}
                    {dropBox}
                    <TradeAnalysis sides={twoSides} />
                    <input className="input" placeholder="Sweeten it with a message (optional)" value={note} onChange={(e) => change({ note: e.target.value })} />
                    {fcOn && <FutureConsiderationsField value={future} onChange={(future) => change({ future })} />}
                    {extrasN > 0 && <div className="rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-xs text-slate-300">Also in the deal: {[extras.givePk && `you send ${extras.givePk} pickup${extras.givePk > 1 ? 's' : ''}`, extras.giveCoins && `you send ${extras.giveCoins} coins`, extras.getPk && `you get ${extras.getPk} pickup${extras.getPk > 1 ? 's' : ''}`, extras.getCoins && `you get ${extras.getCoins} coins`].filter(Boolean).join(' · ')}. Pickups are this season's free adds; a spare one is worth more to a GM who's out of them than to you.</div>}
                    <button className="btn-primary w-full" disabled={busy || give.size + get.size + givePicks.size + getPicks.size + extrasN === 0 || myDrops.size !== needDrops} onClick={propose}>{countering && countering.from_team === partner ? 'Send counter-offer to' : 'Send offer to'} {team(partner)?.name}</button>
                    {give.size > 0 && get.size === 0 && getPicks.size + extras.getPk + extras.getCoins > 0 && <div className="text-center text-[11px] text-mute">Players for picks, pickups or coins, nothing back: that works. Their roster has to have room, or they'll name a drop when they accept.</div>}
                  </>
                )}
              </>
            )}

            {mode === 'multi' && me && (
              <>
                <div className="text-xs text-mute">Pick two or more GMs. Tick any asset on any team, then choose where it goes. Every GM has to accept before the commish reviews it.</div>
                <div className="scroll-x flex gap-1.5">
                  {teams.filter((t) => t.id !== me.id).map((t) => {
                    const on = parties.includes(t.id);
                    return (
                      <button aria-pressed={on} key={t.id} onClick={() => { const n = on ? parties.filter((x) => x !== t.id) : [...parties, t.id]; change({ parties: n, items: mitems.filter((i) => [me.id, ...n].includes(i.from) && [me.id, ...n].includes(i.to)) }); }}
                        className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm ${on ? 'border-white bg-white text-ice' : 'border-line bg-boards'}`}>
                        <TeamBadge team={t} size={20} />{t.gm_name}{on && ' ✓'}
                      </button>
                    );
                  })}
                </div>
                {parties.length >= 2 && (
                  <>
                    <ScoutBar s={scout} />
                    {posBar}
                    {compareList.length > 0 && <TradeCompare moving={compareList.map((p) => ({ p, to: ownerOf(p.id) }))} title="Side by side" showTo={false} onClear={() => setCompare(new Set())} />}
                    <div className={`grid gap-3 ${allParties.length > 2 ? 'lg:grid-cols-3 sm:grid-cols-2' : 'sm:grid-cols-2'}`}>
                      {allParties.map((tid) => {
                        const a = assets(tid);
                        const Dest = (k: 'player_id' | 'pick_id', id: number) => {
                          const it = mitem(tid, k, id)!;
                          return (
                            <select aria-label="Goes to" className="shrink-0 rounded-lg border border-white/10 bg-black/40 px-1 py-0.5 text-[11px]" value={it.to} onClick={(e) => e.preventDefault()} onChange={(e) => setDest(it, Number(e.target.value))}>
                              {allParties.filter((o) => o !== tid).map((o) => <option key={o} value={o}>→ {team(o)?.abbrev}</option>)}
                            </select>
                          );
                        };
                        return (
                          <div key={tid} className="min-w-0">
                            <div className="label mb-1 flex items-center gap-1.5"><TeamBadge team={team(tid)} size={16} />{tid === me.id ? 'You send' : `${team(tid)?.gm_name} sends`}</div>
                            {assetList({ tid, players: a.players, picks: a.picks, isOn: (k, id) => !!mitem(tid, k, id), onFlip: (k, id) => toggleM(tid, k, id), dest: Dest })}
                          </div>
                        );
                      })}
                    </div>
                    {mitems.length > 0 && (
                      <div className={`grid gap-2 rounded-xl border border-white/10 bg-black/25 p-2.5 text-xs ${allParties.length > 2 ? 'sm:grid-cols-3' : 'grid-cols-2'}`}>
                        {allParties.map((tid) => (
                          <div key={tid} className="min-w-0">
                            <div className="label mb-1">{tid === me.id ? 'You' : team(tid)?.gm_name} get{tid === me.id ? '' : 's'}</div>
                            {mitems.filter((i) => i.to === tid).map((i, n) => <div key={n} className="truncate">{i.player_id ? <span className="font-semibold">{players.get(i.player_id)?.name}</span> : <span className="text-gold"><Ico e="📋" /> {(() => { const k = picks.find((x) => x.id === i.pick_id); return k ? `${k.season} R${k.round}` : 'pick'; })()}</span>} <span className="text-mute">from {team(i.from)?.abbrev}</span></div>)}
                            {mitems.filter((i) => i.to === tid).length === 0 && <div className="text-mute">Nothing yet</div>}
                          </div>
                        ))}
                      </div>
                    )}
                    {irNote}
                    {dropBox}
                    <TradeAnalysis sides={multiSides} />
                    <input className="input" placeholder="Sweeten it with a message (optional)" value={note} onChange={(e) => change({ note: e.target.value })} />
                    {fcOn && <FutureConsiderationsField value={future} onChange={(future) => change({ future })} />}
                    <button className="btn-primary w-full" disabled={busy || mitems.length === 0 || !allParties.every((t) => mitems.some((i) => i.from === t || i.to === t)) || myDrops.size !== needDropsM} onClick={proposeMulti}>
                      Send {allParties.length}-team offer to {parties.map((t) => team(t)?.gm_name).join(' and ')}
                    </button>
                    {!allParties.every((t) => mitems.some((i) => i.from === t || i.to === t)) && mitems.length > 0 && <div className="text-center text-[11px] text-amber-200">Every team in the deal has to send or receive something.</div>}
                  </>
                )}
              </>
            )}
          </div>
        )}
      </Section>

      <Section id="trade-list" title="League trades">
        {/* one list with a filter, open first: a league's old declined and withdrawn offers soon outnumber the live ones,
            and a GM who wants to see what's on the table shouldn't have to scroll past them. The choice sticks for the
            visit (useSticky), so stepping into a player's card and back keeps it. */}
        {!known ? (lost ? <LoadError what="the league’s trades" onRetry={load} /> : <div className="card h-24 animate-pulse" />) : <>
        <div role="tablist" aria-label="Which trades" className="mb-2.5 flex gap-1 rounded-full border border-white/[.07] bg-white/[.04] p-1 tight:rounded-3xl">
          {LIST_VIEWS.map((v) => {
            const n = lists[v.key].length, on = listView === v.key;
            return (
              <button key={v.key} type="button" role="tab" aria-selected={on} onClick={() => setListView(v.key)}
                className={`flex min-w-0 flex-auto items-center justify-center gap-1 whitespace-nowrap rounded-full px-2 py-1.5 text-[12.5px] font-semibold transition-colors tight:flex-col tight:whitespace-normal tight:rounded-2xl tight:px-1 tight:leading-tight ${on ? 'bg-white text-ice shadow' : 'text-slate-300 hover:bg-white/[.06]'}`}>
                {v.label}
                <span className={`rounded-full px-1.5 text-[10.5px] tabular-nums ${on ? 'bg-ice/10' : v.key === 'open' && n > 0 ? 'bg-gold/20 text-gold' : 'bg-white/10 text-mute'}`}>{n}</span>
              </button>
            );
          })}
        </div>
        {/* offers waiting on you and trades waiting on the commish keep their buttons up top; say so rather than draw them twice */}
        {(listView === 'open' || listView === 'all') && groups.incoming.length + groups.review.length > 0 && (
          <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="mb-2 flex w-full items-center gap-2 rounded-xl border border-gold/25 bg-gold/[.07] px-3 py-2 text-left text-xs text-slate-200">
            <Ico e="⬆️" />
            <span className="min-w-0 flex-1">{[groups.incoming.length > 0 && `${groups.incoming.length} offer${groups.incoming.length > 1 ? 's' : ''} for you to answer`, groups.review.length > 0 && `${groups.review.length} awaiting the commissioner`].filter(Boolean).join(' and ')}, at the top of the page.</span>
          </button>
        )}
        {shown.length === 0 ? (
          <div className="card"><Empty icon={listView === 'open' ? '📭' : '🤝'} title={LIST_VIEWS.find((v) => v.key === listView)!.empty}>
            {listView === 'open' ? (lists.all.length > 0 ? 'Nothing on the table right now. Build one above.' : 'The league wants trades. Go make one.') : listView === 'done' ? 'Once the commish signs off on a deal, it lands here.' : listView === 'dead' ? 'Nobody has turned an offer down. Yet.' : 'The league wants trades. Go make one.'}
          </Empty></div>
        ) : (
          <div className="space-y-2">{shown.map((t) => <Fragment key={t.id}>{tradeCard(t, groups.outgoing.includes(t) ? <>
            {t.from_team === me?.id ? <button className="btn-ghost" disabled={busy} onClick={() => run(async () => { await rpc('cancel_trade', { p_trade: t.id }); load(); }, 'Offer withdrawn')}>Withdraw</button>
              : <span className="text-xs text-mute">You accepted. Waiting on {partiesOf(t).filter((p) => !(t.accepted_by ?? []).includes(p)).map((p) => team(p)?.gm_name).join(', ')}.</span>}
          </> : afterNo(t))}</Fragment>)}</div>
        )}
        </>}
      </Section>
      </Held>
    </div>
  );
}
