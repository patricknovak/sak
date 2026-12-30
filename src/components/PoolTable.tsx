// The pool's Table (migration 169): every game the pool runs, one tap apart, each ranked the same way whatever its kind.
// The main game leads; the arrows count from where the day began; a row that can no longer finish first says so.
import { useEffect, useMemo, useState } from 'react';
import { useForVisit, useKept } from '../lib/keepState';
import { useHolding } from './Held';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, Dices } from 'lucide-react';
import { useLeague } from '../lib/store';
import { rpc, supabase } from '../lib/supabase';
import { kindOf, outOfIt, type BoardGame, type BoardRow } from '../lib/poolScoreboard';
import { allLevel } from '../lib/poolHero';
import { Coins } from './Pool';
import { Facts, Fit, Rank, TeamBadge } from './ui';
import { said as ours } from '../lib/plainWords';
import { counted, percent } from '../lib/format';
import { FOLD_PAST, shownChips } from '../lib/poolGames';

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

// up or down since the day began (drawn in ui, shared with the league's standings)
export { Move } from './ui';
import { Move } from './ui';
import { Ico, lead } from './Ico';

// a score as its kind counts it: coins, points or weeks survived
function BoardScore({ g, v }: { g: BoardGame; v: number }) {
  const k = kindOf(g.kind);
  if (k.coins) return <Coins n={v} />;
  return <>{fmt(v)}<span className="ml-1 font-sans text-[11px] font-bold text-mute">{k.unit(v)}</span></>;
}

// the same in a tile: coins run to four figures and a phone fits three tiles across, so it takes the size it has room for
function FitScore({ g, v }: { g: BoardGame; v: number }) {
  const k = kindOf(g.kind);
  return k.coins ? <Fit coin text={Math.round(v).toLocaleString()} /> : <Fit text={fmt(v)} unit={k.unit(v)} />;
}

// the chips that switch between games, the main one first and crowned
export function GameChips({ games, sel, onPick }: { games: BoardGame[]; sel: string; onPick: (key: string) => void }) {
  // a pool that has played for months has more finished games than open ones, and a chip for each pushed the table
  // off the screen. Past two they fold behind one chip, as they do on the pool's home; the one being read always shows
  const [all, setAll] = useState(false);
  if (games.length < 2) return null;
  const folds = games.filter((g) => g.status === 'done').length > FOLD_PAST;
  const shown = shownChips(games, sel, all);
  return (
    <div className="flex flex-wrap gap-1.5">
      {shown.map((g) => (
        <button aria-pressed={g.key === sel} key={g.key} type="button" onClick={() => onPick(g.key)}
          className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ring-1 transition ${g.key === sel ? 'bg-gold text-ice ring-gold' : 'bg-white/[.04] text-slate-200 ring-white/10 hover:bg-white/[.08]'}`}>
          <Ico e={g.crown ? '👑' : kindOf(g.kind).icon} plain={g.key === sel} className="shrink-0" />{g.title}
          {g.status === 'done' && <span className={`rounded-full px-1.5 py-px text-[9px] uppercase tracking-wider ${g.key === sel ? 'bg-black/15' : 'bg-white/10 text-mute'}`}>Final</span>}
        </button>
      ))}
      {folds && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)}
          className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold text-mute ring-1 ring-white/10 transition hover:text-white">
          {all ? 'Hide the finished games' : counted(games.length - shown.length, 'finished game')}<ChevronDown className={`h-3.5 w-3.5 transition ${all ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      )}
    </div>
  );
}

// what the caller needs, in words, from the game's own numbers: first clinched, who can still catch the leader, or how
// much there is to make up and what's left to do it with (a game with no "still possible", or one in coins, says nothing)
function needLine(g: BoardGame, m: NonNullable<BoardGame['mine']>, meId: number, name: (id: number) => string): string | null {
  if (g.status !== 'open' || m.possible == null || kindOf(g.kind).coins) return null;
  const others = g.rows.filter((r) => r.team_id !== meId);
  const left = m.possible - m.score;
  if (m.rank === 1) {
    if (!others.length) return null;
    const chasing = others.filter((r) => r.possible == null || r.possible >= m.score).length;
    return chasing === 0 ? 'First is yours: nobody can catch you now.'
      : `${chasing === 1 ? 'One member' : `${chasing} members`} can still catch you, with ${fmt(left)} still possible for you.`;
  }
  const lead = g.rows[0];
  if (!lead) return null;
  if (m.possible < lead.score) return `Out of first: even every pick right from here leaves you ${fmt(lead.score - m.possible)} short of ${name(lead.team_id)}.`;
  return `Make up ${fmt(m.behind)} on ${name(lead.team_id)}, with ${fmt(left)} still possible for you.`;
}

// the caller's place in a game, as the hero of its table
export function MyPlace({ g, solo }: { g: BoardGame; solo?: boolean }) {
  const { teams, me } = useLeague();
  const m = g.mine;
  const k = kindOf(g.kind);
  const second = g.rows.find((r) => r.rank > 1), beside = m?.rank === 1 ? g.rows.filter((r) => r.rank === 1 && r.team_id !== me?.id) : [];
  // alone in the pool there is no place to have; with company, there is one once somebody is ahead (28 December 2026)
  const alone = g.members < 2, level = !alone && allLevel(g, k.coins);
  const who = (id: number) => { const t = teams.find((x) => x.id === id); return t?.gm_name ?? t?.name ?? 'the leader'; };
  const need = m && me ? needLine(g, m, me.id, who) : null;
  const tile = 'min-w-0 overflow-hidden rounded-2xl bg-black/25 px-3 py-2 ring-1 ring-white/10';
  return (
    <div className="relative overflow-hidden rounded-3xl border border-gold/25 p-4" style={{ background: 'radial-gradient(120% 120% at 0% 0%, rgb(var(--gold-rgb)/.22), transparent 60%), linear-gradient(160deg,#18142c,#0b1222 75%)' }}>
      <div className="flex items-start gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gold/20 text-2xl" aria-hidden>{lead(k.icon)}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-bold uppercase tracking-[.2em] text-gold">
            {g.crown && !solo && <span><Ico e="👑" /> Main game</span>}<span className={g.status === 'open' ? 'text-emerald-300' : 'text-mute'}>{g.status === 'open' ? '● On' : 'Final'}</span>
          </div>
          <div className="break-words font-display text-xl font-extrabold leading-tight text-white">{g.title}</div>
          <p className="mt-0.5 text-xs leading-snug text-mute">{ours(k.blurb)}</p>
        </div>
      </div>
      {m ? (
        <div className={`mt-3 grid gap-2 ${alone ? '' : 'grid-cols-3'}`}>
          {!alone && <div className={tile}><div className="label">Place</div>
            <div className="flex items-baseline gap-1.5 font-display text-2xl font-extrabold text-white">{level ? '–' : ordinal(m.rank)}<Move n={m.move} /></div>
            <div className="text-[11px] text-mute">of {g.members}</div></div>}
          <div className={tile}><div className="label">{k.coins ? 'Worth' : 'Score'}</div>
            <div className="@container font-display font-extrabold leading-8 text-white"><FitScore g={g} v={m.score} /></div>
            <div className="text-[11px] text-mute">{m.line ?? ''}</div></div>
          {!alone && <div className={tile}><div className="label">{m.rank === 1 ? 'Lead' : 'To first'}</div>
            <div className="@container font-display font-extrabold leading-8 text-white">{m.rank === 1 ? (second && !beside.length ? <FitScore g={g} v={m.score - second.score} /> : <Fit text="Level" />) : <FitScore g={g} v={m.behind} />}</div>
            {/* what is still possible is said once, in the sentence below: here it was the best total they could end on,
                53, over a sentence saying 22 (28 December 2026) */}
            <div className="text-[11px] text-mute">{m.rank > 1 ? 'behind' : beside.length === 1 ? `with ${who(beside[0].team_id)}` : beside.length ? (second ? `with ${beside.length} others` : 'with everyone') : 'over 2nd'}</div></div>}
        </div>
      ) : <p className="mt-3 text-sm text-mute">You’re watching this one: members’ places are below.</p>}
      {(alone || (need && !level)) && <p className="mt-2.5 text-[13px] leading-snug text-slate-200">{alone ? 'Just you so far. The table starts when someone joins.' : need}</p>}
      <Link to={g.link} className="reach mt-3 inline-flex items-center gap-1 text-sm font-semibold text-sky-300">Open {g.title.replace(/^The /, 'the ')} <ChevronRight size={14} /></Link>
    </div>
  );
}

// one game's table
export function BoardRows({ g, extra }: { g: BoardGame; extra?: (r: BoardRow) => React.ReactNode }) {
  const { teams, me } = useLeague();
  const level = allLevel(g, kindOf(g.kind).coins);   // nobody ahead of anybody: no medals yet
  return (
    <div className="card divide-y divide-white/[.05] p-1">
      {g.rows.map((r) => {
        const t = teams.find((x) => x.id === r.team_id);
        const out = outOfIt(g, r), gone = r.alive === false || out;
        // the chip already says "Still in" or "Won it": the line only adds what the chip doesn't
        const said = r.alive === true && /^(Still in|Won it)$/.test(r.line ?? '') ? null : r.line, more = extra?.(r);
        return (
          <div key={r.team_id} className={`flex items-center gap-3 rounded-xl px-3 py-3 ${r.team_id === me?.id ? 'bg-gold/[.07]' : ''}`}>
            <div className="flex w-7 shrink-0 flex-col items-center gap-0.5"><Rank n={level ? null : r.rank} /><Move n={r.move} size={10} /></div>
            <span className={`shrink-0 ${gone ? 'faded' : ''}`}><TeamBadge team={t} size={36} /></span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className={`break-words font-semibold ${gone ? 'text-mute' : 'text-white'}`}>{t?.gm_name ?? t?.name}</span>
                {r.alive === true && <span className="rounded-full bg-emerald-400/15 px-1.5 py-px text-[10px] font-bold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-400/30">{g.status === 'done' ? 'Won it' : 'Still in'}</span>}
                {out && <span className="rounded-full bg-white/[.06] px-1.5 py-px text-[10px] font-bold uppercase tracking-wider text-mute ring-1 ring-white/10">Can’t catch first</span>}
              </div>
              <div className="text-xs text-mute"><Facts of={[said, more]} /></div>
            </div>
            <div className="shrink-0 text-right">
              <div className={`num font-display text-xl font-extrabold ${r.rank === 1 && !level ? 'text-gold' : gone ? 'text-mute' : 'text-white'}`}><BoardScore g={g} v={r.score} /></div>
              {r.possible != null && g.status === 'open' && <div className="text-[11px] text-mute">up to {fmt(r.possible)}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// each member's chance of finishing first (migrations 175, 176, 182, 186, 189, 218 and 298): a pick'em, Pick the series, or
// a locked Rank the teams, bracket, box pool, prop sheet or win totals still open is played out a thousand times; anything else has none yet
// Each read plays the game out afresh, so two reads a minute apart say 30% and 29%: the pool's home and its Table told a
// member two chances. The answer is kept for three minutes, for as long as the table it was worked out from stands, and
// a result that lands while a page is open asks again (28 December 2026).
const KEEP_CHANCES = 180_000;
const playedOut = new Map<string, { at: number; by: Promise<Map<number, number>> }>();
function askChances(id: number, key: string) {
  const had = playedOut.get(key);
  if (had && Date.now() - had.at < KEEP_CHANCES) return had.by;
  const by = rpc<{ team_id: number; chance: number }[]>('pool_game_chances', { p_game: id })
    .then((r) => new Map((r ?? []).map((x) => [x.team_id, Number(x.chance)] as const)));
  playedOut.set(key, { at: Date.now(), by });
  by.catch(() => { if (playedOut.get(key)?.by === by) playedOut.delete(key); });   // a failed read is asked again
  return by;
}

// undefined while the first answer is on its way; null when there is none to give
export function useChances(g: BoardGame | undefined): Map<number, number> | null | undefined {
  // opens on what this phone was last told
  const [said, setSaid, notSaid] = useKept<{ id: number; by: [number, number][] } | null>('pool.chances', null);
  const id = g && (g.kind === 'pickem' || g.kind === 'series' || g.kind === 'rank' || g.kind === 'bracket' || g.kind === 'players' || g.kind === 'props' || g.kind === 'wins') && g.status === 'open' && g.key.startsWith('game:') ? Number(g.key.slice(5)) : null;
  const key = id && g ? `${id}|${g.rows.map((r) => `${r.team_id}:${r.score}:${r.possible ?? ''}`).join()}` : null;
  useEffect(() => {
    if (!id || !key) return;
    let live = true;
    askChances(id, key).then((by) => { if (live) setSaid({ id, by: [...by] }); }, () => { if (live) notSaid({ id, by: [] }); });
    return () => { live = false; };
  }, [id, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return useMemo(() => (!id ? null : said?.id !== id ? undefined : said.by.length ? new Map(said.by) : null), [id, said]);
}

const pctOf = (x: number) => (x > 0 && x < 0.01 ? '<1%' : x > 0.99 && x < 1 ? '>99%' : `${percent(x)}%`);

// the caller's chance day by day, from the prediction log (each day's first look writes it, migration 175); null while it is
// on its way
interface Day { predicted: number; day: string }
function useChanceTrend(g: BoardGame, team: number | undefined): Day[] | null {
  const id = g.key.startsWith('game:') ? g.key.slice(5) : null;
  const [days, missed] = useForVisit<Day[]>(id && team ? `trend:${id}:${team}` : null, async () => {
    const { data } = await supabase.from('predictions').select('predicted,subject').eq('kind', 'pool_win').eq('subject->>game', id!).eq('subject->>team_id', String(team)).order('made_at').limit(120);
    return data && (data as { predicted: number; subject: { date: string } }[]).map((r) => ({ predicted: Number(r.predicted), day: r.subject.date }));
  });
  return !id || !team || missed ? [] : days;
}

// a chance's days as a small line, scaled to its own range so a move from 18% to 31% reads, with a soft fill below
function TrendLine({ values, level, w = 84, h = 30 }: { values: number[]; level?: boolean; w?: number; h?: number }) {
  const lo = Math.min(...values), hi = Math.max(...values), span = Math.max(hi - lo, 0.04);
  const x = (i: number) => 2 + (i / (values.length - 1)) * (w - 4);
  const y = (v: number) => h - 3 - ((v - lo) / span) * (h - 6);
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const up = values[values.length - 1] >= values[0];
  const c = level ? 'rgb(148 163 184)' : up ? 'rgb(110 231 183)' : 'rgb(252 165 165)';
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <defs><linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={c} stopOpacity=".28" /><stop offset="1" stopColor={c} stopOpacity="0" /></linearGradient></defs>
      <path d={`${line}L${x(values.length - 1).toFixed(1)},${h}L${x(0).toFixed(1)},${h}Z`} fill="url(#trend-fill)" />
      <path d={line} fill="none" stroke={c} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r={2.5} fill={c} />
    </svg>
  );
}

// the caller's chance beside the favourite's, and every member's as one bar
export function ChanceCard({ g, chances }: { g: BoardGame; chances: Map<number, number> }) {
  const { teams, me } = useLeague();
  const days = useChanceTrend(g, me?.id), trend = days ?? [];
  useHolding(!days);
  const rows = [...chances.entries()].sort((a, b) => b[1] - a[1]);
  const mine = me ? chances.get(me.id) : undefined;
  const [favId, fav] = rows[0] ?? [0, 0];
  const name = (id: number) => { const t = teams.find((x) => x.id === id); return t?.gm_name ?? t?.name ?? ''; };
  const shown = rows.filter(([, c]) => c >= 0.005);
  // the line is red or green only for a move the figures beside it show
  const still = trend.length > 1 && pctOf(trend[0].predicted) === pctOf(mine ?? trend[trend.length - 1].predicted);
  return (
    <div className="card p-4">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gold/15"><Dices className="h-5 w-5 text-gold" /></span>
        <div className="min-w-0 flex-1">
          <div className="label">Chance to win</div>
          <div className="flex flex-wrap items-baseline gap-x-2">
            {mine != null ? <span className="font-display text-3xl font-extrabold text-white">{pctOf(mine)}</span> : null}
            <span className="text-balance text-sm text-mute">{mine != null ? (favId === me?.id ? 'you’re the favourite' : pctOf(mine) === pctOf(fav) ? `level with ${name(favId)}` : `${name(favId)} is the favourite at ${pctOf(fav)}`) : `${name(favId)} has the best chance, at ${pctOf(fav)}`}</span>
          </div>
        </div>
        {/* how it has moved, a day at a time */}
        {trend.length > 1 && (
          <div className="shrink-0 text-right">
            <TrendLine values={trend.map((t) => t.predicted)} level={still} />
            <div className="text-[10px] text-mute">{still ? 'the same as on' : `from ${pctOf(trend[0].predicted)} on`} {new Date(trend[0].day + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })}</div>
          </div>
        )}
      </div>
      {/* every member's share of the thousand runs, the favourite first; each part names its member on hover and below */}
      <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-white/[.06]">
        {shown.map(([id, c], i) => {
          const t = teams.find((x) => x.id === id);
          return <span key={id} title={`${name(id)} ${pctOf(c)}`} className={i ? 'ml-0.5' : ''} style={{ width: `${c * 100}%`, background: id === me?.id ? 'rgb(var(--gold-rgb))' : t?.color ?? 'rgb(148 163 184)', opacity: id === me?.id ? 1 : 0.7 }} />;
        })}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-mute">
        {shown.slice(0, 4).map(([id, c]) => <span key={id} className={id === me?.id ? 'font-semibold text-gold' : ''}>{name(id)} {pctOf(c)}</span>)}
        {shown.length > 4 && <span>+{shown.length - 4} more</span>}
      </div>
      <p className="mt-2 text-[11px] leading-snug text-mute">{g.kind === 'players'
        ? `The rest of the box pool played out a thousand times: every player's points in his club's games still to come drawn around what he's expected to score, the same for everyone who took him.`
        : g.kind === 'bracket'
        ? `The rest of the bracket played out a thousand times: each series from where it stands as an even match, game by game, the next round between the winners drawn below it.`
        : g.kind === 'rank'
        ? `The rest of the postseason played out a thousand times: every series game by game as an even match, the last round from the winners before it; each win pays what you ranked its club.`
        : g.kind === 'series'
        ? `${g.title} played out a thousand times from here: each series game by game from where it stands, its chances from how the pool picked it; a series you haven’t picked yet as a guess.`
        : `The ${g.title.replace(/^The /, '')} played out a thousand times from here: each match drawn from the market’s view where there is one, else from how the pool picked it; a match you haven’t picked as a guess.`}</p>
    </div>
  );
}
