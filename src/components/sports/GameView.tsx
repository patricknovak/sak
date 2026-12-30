// A game's own page (#/sports/<league>/game/<id>, docs/DEVELOPMENT.md §9.143): what a fan left the app for. Before it
// starts: each side's chance, form, meetings, who's out and where it's on. While it's on: the score, the clock, the last
// few plays and the numbers, read again every 20 seconds. After: how it went, the scoring, the box score, the clips.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ExternalLink, MapPin, Play, Tv, Users } from 'lucide-react';
import { Crest } from '../Crest';
import { meet } from '../GameTile';
import { Ico } from '../Ico';
import { Fresh } from '../Fresh';
import { slides } from '../ui';
import { clubIn, glowIn, homeFirst, useFeed, type BoxGroup, type GamePage, type GameSide, type LineupMan, type SportsLeague, type Star } from '../../lib/sports';
import { versus } from '../../lib/format';
import { hueOf } from '../../lib/clubOf';
import { Bones, Heading, Trouble, hide, time } from './GameCard';
import { said } from '../../lib/plainWords';
import { photosShown } from '../../lib/features';

const Face = ({ s }: { s: Star | null }) => !s ? null : s.headshot ? <img src={s.headshot} alt="" className="h-9 w-9 shrink-0 rounded-full bg-white/[.06] object-cover" loading="lazy" onError={hide} /> : null;

function Big({ s, l, state }: { s: GameSide; l: SportsLeague; state: GamePage['state'] }) {
  const body = (
    <>
      <Crest c={clubIn(l, s)} size={64} />
      <div className="text-balance text-center text-sm font-bold leading-tight text-white">{s.rank ? <span className="num mr-1 text-[10px] text-slate-300">{s.rank}</span> : null}{s.short ?? s.name}</div>
      {s.record && <div className="num text-[11px] text-slate-300">{s.record}</div>}
    </>
  );
  const cls = `flex min-w-0 flex-1 flex-col items-center gap-1.5 ${state === 'post' && !s.winner ? 'opacity-70' : ''}`;
  return s.id ? <Link to={`/sports/${l.key}/team/${s.id}`} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}

// innings, quarters, periods or halves, and the total
function Lines({ g, sport }: { g: GamePage; sport: string }) {
  const n = Math.max(g.home?.lines.length ?? 0, g.away?.lines.length ?? 0);
  if (!n || sport === 'soccer') return null;
  return (
    <div {...slides('The score by period')} className="scroll-x border-t border-white/[.06] px-3 py-2">
      <table className="num w-full min-w-[260px] text-xs">
        <thead><tr className="text-[10px] text-mute"><th className="text-left font-semibold"><span className="sr-only">Team</span></th>{Array.from({ length: n }, (_, i) => <th key={i} className="w-7 font-semibold">{sport !== 'baseball' && i >= (sport === 'hockey' ? 3 : 4) ? 'OT' : i + 1}</th>)}<th className="w-9 font-bold text-white">T</th></tr></thead>
        <tbody>{[g.away, g.home].map((s, k) => s && <tr key={k} className="text-slate-300"><td className="py-0.5 text-left font-bold text-white">{s.abbrev ?? s.short}</td>{Array.from({ length: n }, (_, i) => <td key={i} className="text-center">{s.lines[i] ?? ''}</td>)}<td className="text-center font-black text-white">{s.score ?? ''}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

function Chance({ g, l }: { g: GamePage; l: SportsLeague }) {
  const c = g.chance;
  if (!c || !g.home || !g.away) return null;
  const flip = homeFirst(l), [away, home] = colours(g, l);
  const bar = [<span key="a" style={{ width: `${100 - c.home}%`, background: away }} />, <span key="h" style={{ width: `${c.home}%`, background: home }} />];
  const say = [<span key="a">{g.away.abbrev} {100 - c.home}%</span>, <span key="h">{g.home.abbrev} {c.home}%</span>];
  const y = (v: number) => 40 - (v / 100) * 40;
  const line = c.line.map((v, i) => `${((i / Math.max(1, c.line.length - 1)) * 300).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <section className="space-y-2">
      <Heading>{g.state === 'post' ? 'How the game swung' : 'Chance to win'}</Heading>
      <div className="card space-y-2 p-3">
        {g.state !== 'post' && (
          <>
            <div className="num flex justify-between text-sm font-black text-white">{flip ? say.reverse() : say}</div>
            <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">{flip ? bar.reverse() : bar}</div>
          </>
        )}
        {c.line.length > 1 && (
          <div>
            <div className="text-[10px] text-mute">{g.home.short} ahead</div>
            <svg viewBox="0 0 300 40" className="h-20 w-full" preserveAspectRatio="none" role="img" aria-label={`${g.home.short}'s chance to win through the game, now ${c.home}%`}>
              {/* the home side's colour while it was ahead, the visitors' while they were */}
              <defs>{[['line', 1], ['fill', 0.22]].map(([k, o]) => <linearGradient key={k} id={`swing-${k}`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="40">{[[0, home], [0.5, home], [0.5, away], [1, away]].map(([at, c], i) => <stop key={i} offset={at} stopColor={String(c)} stopOpacity={o} />)}</linearGradient>)}</defs>
              <polygon points={`0,20 ${line} 300,20`} fill="url(#swing-fill)" />
              <line x1="0" x2="300" y1="20" y2="20" stroke="currentColor" className="text-white/20" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
              <polyline points={line} fill="none" stroke="url(#swing-line)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
            </svg>
            <div className="text-[10px] text-mute">{g.away.short} ahead</div>
          </div>
        )}
        <p className="text-[11px] text-mute">ESPN’s numbers, {c.line.length ? 'play by play' : 'before the start'}.</p>
      </div>
    </section>
  );
}

// the two clubs' colours, apart enough to read side by side: the visitors', then the home side's
const colours = (g: GamePage, l: SportsLeague) => versus(g.away && hueOf(clubIn(l, g.away)), g.home && hueOf(clubIn(l, g.home)));
const amount = (v: string) => { const m = /^(\d+(?:\.\d+)?)(?:%)?$/.exec(v.trim()); return m ? Number(m[1]) : null; };
function Stats({ g, l }: { g: GamePage; l: SportsLeague }) {
  if (!g.stats.length) return null;
  const flip = homeFirst(l), [away, home] = colours(g, l), order = <T,>(a: T, h: T) => (flip ? [h, a] : [a, h]);
  const [one, two] = order(g.away, g.home), [left, right] = order(away, home);
  return (
    <section className="space-y-2">
      <Heading>Team numbers</Heading>
      <div className="card divide-y divide-white/[.05] px-3">
        <div className="flex items-center justify-between py-2 text-xs font-black text-white"><span className="flex items-center gap-2">{one && <Crest c={clubIn(l, one)} size={26} />}{one?.abbrev}</span><span className="flex items-center gap-2">{two?.abbrev}{two && <Crest c={clubIn(l, two)} size={26} />}</span></div>
        {g.stats.map((s) => {
          const [x, y] = order(s.away, s.home), a = amount(x), h = amount(y), sum = (a ?? 0) + (h ?? 0);
          return (
            <div key={s.label} className="py-2">
              <div className="num flex items-baseline justify-between gap-2 text-sm"><span className="font-bold text-white">{x}</span><span className="text-center text-[11px] text-mute">{s.label}</span><span className="font-bold text-white">{y}</span></div>
              {a != null && h != null && sum > 0 && <div className="mt-1 flex h-1.5 gap-0.5 overflow-hidden rounded-full"><span style={{ width: `${(a / sum) * 100}%`, background: left }} /><span className="flex-1" style={{ background: right }} /></div>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Box({ group }: { group: BoxGroup }) {
  return (
    <div className="card overflow-hidden">
      {group.name && <div className="border-b border-white/[.06] px-3 py-2 text-[10px] font-black uppercase tracking-[.16em] text-mute">{group.name}</div>}
      <div {...slides(group.name || 'The box score')} className="scroll-x">
        <table className="num w-full text-[12px]">
          <thead><tr className="text-[10px] uppercase text-mute"><th className="sticky left-0 z-10 bg-rink py-1.5 pl-3 pr-2 text-left font-semibold">Player</th>{group.cols.map((c, i) => <th key={i} className="px-1.5 py-1.5 text-right font-semibold">{c}</th>)}</tr></thead>
          <tbody>
            {group.rows.map((r, i) => (
              <tr key={i} className={`border-t ${r.bench && !group.rows[i - 1]?.bench && i > 0 ? 'border-white/20' : 'border-white/[.04]'}`}>
                <td className="sticky left-0 z-10 bg-rink py-1.5 pl-3 pr-2 text-left"><span className="whitespace-nowrap font-semibold text-white">{r.name}</span>{r.pos && <span className="ml-1 text-[10px] text-mute">{r.pos}</span>}</td>
                {group.cols.map((_, k) => <td key={k} className="whitespace-nowrap px-1.5 py-1.5 text-right text-slate-300">{r.cells[k] ?? ''}</td>)}
              </tr>
            ))}
            {group.totals.some(Boolean) && <tr className="border-t border-white/20 font-bold text-white"><td className="sticky left-0 z-10 bg-rink py-1.5 pl-3 text-left">Team</td>{group.cols.map((_, k) => <td key={k} className="whitespace-nowrap px-1.5 text-right">{group.totals[k] ?? ''}</td>)}</tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
const Men = ({ rows }: { rows: LineupMan[] }) => (
  <div className="divide-y divide-white/[.05]">{rows.map((r, i) => <div key={i} className="flex items-baseline gap-2 px-3 py-1.5 text-sm"><span className="num fits-6 shrink-0 text-right text-xs text-mute">{r.num}</span><span className="min-w-0 flex-1 font-semibold text-white">{r.name}{r.on && <span className="ml-1.5 text-[10px] font-bold text-emerald-300">came on</span>}{r.off && <span className="ml-1.5 text-[10px] font-bold text-red-300">went off</span>}</span><span className="text-[11px] text-mute">{r.pos}</span></div>)}</div>
);

export function GameView({ league: l, id }: { league: SportsLeague; id: string }) {
  const [every, setEvery] = useState(120_000);
  const feed = useFeed<GamePage>('sport-game', { sport: l.path, id }, every, (d) => Array.isArray(d?.stats) && !!d.state);
  const g = feed.data;
  const want = g?.state === 'in' ? 20_000 : g?.state === 'post' ? 0 : 120_000;
  if (g && want !== every) setEvery(want);
  const [tab, setTab] = useState<'game' | 'box'>('game');
  const flip = homeFirst(l), sideKeys = flip ? (['home', 'away'] as const) : (['away', 'home'] as const);
  const [side, setSide] = useState<'away' | 'home'>(sideKeys[0]);
  const [one, two] = flip ? [g?.home, g?.away] : [g?.away, g?.home];
  const sport = l.path.split('/')[0];
  const live = g?.state === 'in';
  const has = !!g && (g.box.length > 0 || g.lineups.length > 0);
  const name = (home: boolean) => (home ? g?.home : g?.away)?.abbrev ?? '';
  const box = g?.box.find((b) => b.home === (side === 'home')), eleven = g?.lineups.find((b) => b.home === (side === 'home'));
  const pill = (on: boolean) => `flex-1 rounded-full px-3 py-2 text-sm font-bold ${on ? 'bg-white text-[#0b1220]' : 'text-white/75'}`;
  return (
    <div className="space-y-4">
      <Link to={`/sports/${l.key}`} className="chip inline-flex items-center gap-1 text-xs font-bold text-gold"><ArrowLeft size={14} /> <Ico e={l.mark} /> {l.name}</Link>
      <Fresh at={feed.at} busy={feed.busy} live={live} stale={feed.stale} err={!!feed.err} every={every || 21_600_000} onRefresh={feed.refresh} />
      {!g ? feed.err ? <Trouble what="The game" /> : <Bones n={4} /> : (
        <>
          <div className={`relative overflow-hidden rounded-[22px] ring-1 ring-inset ${live ? 'ring-red-400/40' : 'ring-white/10'}`} style={meet(glowIn(l, one), glowIn(l, two), 56)}>
            {g.note && <div className="px-3 pt-3 text-center text-[11px] font-semibold text-slate-200">{g.note}</div>}
            <div className="flex items-start gap-2 p-4">
              {one && <Big s={one} l={l} state={g.state} />}
              <div className="flex shrink-0 flex-col items-center gap-1 pt-2 text-center">
                {g.state === 'pre' ? <div className={`font-display font-extrabold leading-none text-white ${g.tbd ? 'text-lg' : 'text-[28px]'}`}>{g.tbd ? 'Time to be set' : time(g.start)}</div>
                  : <div className="flex items-center gap-2.5 whitespace-nowrap font-display text-[46px] font-extrabold leading-none text-white">{one?.score ?? ''}<span className="text-2xl text-white/40">–</span>{two?.score ?? ''}</div>}
                <div className={`text-[11px] font-bold ${live ? 'text-red-200' : 'text-slate-300'}`}>{g.state === 'pre' && g.start ? new Date(g.start).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : g.detail}</div>
                {(g.away?.shootout || g.home?.shootout) && <div className="num text-[11px] text-slate-300">Shootout {one?.shootout ?? 0}-{two?.shootout ?? 0}</div>}
              </div>
              {two && <Big s={two} l={l} state={g.state} />}
            </div>
            <Lines g={g} sport={sport} />
          </div>
          {has && <div className="flex gap-1 rounded-full bg-white/[.04] p-1" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'game'} className={pill(tab === 'game')} onClick={() => setTab('game')}>Game</button>
            <button type="button" role="tab" aria-selected={tab === 'box'} className={pill(tab === 'box')} onClick={() => setTab('box')}>{g.box.length ? 'Box score' : 'Lineups'}</button>
          </div>}
          {has && tab === 'box' ? (
            <div className="space-y-3">
              <div className="flex gap-1.5">{sideKeys.map((k) => <button key={k} type="button" onClick={() => setSide(k)} aria-pressed={side === k} className={`flex-1 rounded-full px-3 py-2 text-xs font-bold ring-1 ${side === k ? 'bg-gold text-[#0b1220] ring-gold' : 'bg-white/[.04] text-white/80 ring-white/10'}`}>{g[k]?.short ?? g[k]?.name}</button>)}</div>
              {box?.groups.map((x, i) => <Box key={i} group={x} />)}
              {eleven && <div className="card overflow-hidden"><div className="border-b border-white/[.06] px-3 py-2 text-[10px] font-black uppercase tracking-[.16em] text-mute">Starting eleven{eleven.formation ? ` · ${eleven.formation}` : ''}</div><Men rows={eleven.starters} />{eleven.subs.length > 0 && <><div className="border-y border-white/[.06] px-3 py-2 text-[10px] font-black uppercase tracking-[.16em] text-mute">Bench</div><Men rows={eleven.subs} /></>}</div>}
              {!box && !eleven && <div className="card p-6 text-center text-sm text-mute">Nothing listed for this side yet.</div>}
            </div>
          ) : (
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[repeat(2,minmax(0,1fr))]">
              {g.recap && (
                <section className="space-y-2 lg:col-span-2">
                  <Heading>{g.state === 'pre' ? 'Preview' : 'The story'}</Heading>
                  <a href={g.recap.link ?? undefined} target="_blank" rel="noreferrer" className="card block overflow-hidden sm:flex">
                    {g.recap.image && !/stitcher/.test(g.recap.image) && <img src={g.recap.image} alt="" className="aspect-video w-full object-cover sm:w-64" loading="lazy" onError={hide} />}
                    <div className="space-y-1 p-3"><div className="font-bold leading-snug text-white">{g.recap.headline}</div>{g.recap.text && g.recap.text !== g.recap.headline && <p className="text-sm text-slate-300">{g.recap.text.replace(/^[—–\s]+/, '')}</p>}{g.recap.link && <span className="inline-flex items-center gap-1 text-xs font-bold text-gold">Read it on ESPN <ExternalLink size={11} /></span>}</div>
                  </a>
                </section>
              )}
              {g.recent.length > 0 && <section className="space-y-2"><Heading live>Latest</Heading><div className="card divide-y divide-white/[.05]">{g.recent.map((p, i) => <div key={i} className="flex gap-3 px-3 py-2 text-sm"><span className="num fits-14 shrink-0 text-[11px] leading-5 text-mute">{p.when}</span><span className={i ? 'text-slate-300' : 'font-semibold text-white'}>{p.text}</span></div>)}</div></section>}
              {g.scoring.length > 0 && (
                <section className="space-y-2"><Heading>{sport === 'soccer' ? 'Goals and red cards' : 'Scoring'}</Heading>
                  <div className="card divide-y divide-white/[.05]">{g.scoring.map((p, i) => (
                    <div key={i} className="flex items-baseline gap-2.5 px-3 py-2 text-sm">
                      <span className="num fits-14 shrink-0 text-[11px] text-mute">{p.when}</span>
                      <span className="w-9 shrink-0 text-[11px] font-black text-white">{p.home == null ? '' : name(p.home)}</span>
                      <span className="min-w-0 flex-1 text-slate-200">{p.text}{p.tag && !/^goal$/i.test(p.tag) && <span className="ml-1.5 rounded bg-white/10 px-1 text-[10px] font-bold text-slate-200">{p.tag}</span>}</span>
                      {p.score && <span className="num shrink-0 font-black text-white">{p.score}</span>}
                    </div>
                  ))}</div>
                </section>
              )}
              <Chance g={g} l={l} />
              {g.leaders.length > 0 && (
                <section className="space-y-2"><Heading>{g.state === 'pre' ? 'Season leaders' : 'Top performers'}</Heading>
                  <div className="card divide-y divide-white/[.05]">{g.leaders.map((c) => (
                    <div key={c.cat} className="px-3 py-2">
                      <div className="mb-1 text-center text-[10px] font-bold uppercase tracking-wider text-mute">{c.cat}</div>
                      <div className="flex gap-3">{(flip ? [c.home, c.away] : [c.away, c.home]).map((s, k) => <div key={k} className={`flex min-w-0 flex-1 items-center gap-2 ${k ? 'flex-row-reverse text-right' : ''}`}><Face s={s} /><div className="min-w-0">{s && <><div className="break-words text-sm font-semibold leading-tight text-white">{s.name}</div><div className="num text-[11px] text-slate-300">{s.line}</div></>}</div></div>)}</div>
                    </div>
                  ))}</div>
                </section>
              )}
              <Stats g={g} l={l} />
              {g.form.length > 0 && (
                <section className="space-y-2"><Heading>{g.state === 'pre' ? 'Coming in' : 'Before this one'}</Heading>
                  <div className="card divide-y divide-white/[.05]">{g.form.map((f) => (
                    <div key={String(f.home)} className="space-y-1.5 px-3 py-2.5"><div className="text-sm font-bold text-white">{(f.home ? g.home : g.away)?.short}</div>
                      <div className="flex flex-wrap gap-1.5">{f.games.map((x, i) => <span key={i} className="num inline-flex items-center gap-1 rounded-full bg-white/[.05] py-0.5 pl-0.5 pr-2 text-[11px] text-slate-300"><b className={`grid h-5 w-5 place-items-center rounded-full text-[10px] ${x.won === 'W' ? 'bg-emerald-500/20 text-emerald-300' : x.won === 'L' ? 'bg-red-500/15 text-red-300' : 'bg-white/10 text-slate-200'}`}>{x.won}</b>{x.away ? '@ ' : ''}{x.opp} {x.score}</span>)}</div>
                    </div>
                  ))}{g.meetings && <div className="px-3 py-2 text-xs text-slate-300">This season: {g.meetings}</div>}</div>
                </section>
              )}
              {g.state !== 'post' && g.out.length > 0 && (
                <section className="space-y-2"><Heading>Who’s hurt</Heading>
                  <div className="grid gap-2 sm:grid-cols-2">{g.out.map((o) => <div key={String(o.home)} className="card px-3 py-2.5"><div className="mb-1 text-sm font-bold text-white">{(o.home ? g.home : g.away)?.short}</div>{o.rows.map((r) => <div key={r.name} className="flex items-baseline gap-2 py-0.5 text-xs"><span className="min-w-0 flex-1 text-slate-200">{r.name}{r.pos && <span className="ml-1 text-mute">{r.pos}</span>}</span><span className="text-right text-mute">{[r.status, r.part].filter(Boolean).join(', ')}</span></div>)}</div>)}</div>
                </section>
              )}
              {g.clips.length > 0 && (
                <section className="space-y-2 lg:col-span-2"><Heading>Clips on ESPN</Heading>
                  <div className="scroll-x flex gap-2">{g.clips.map((c) => <a key={c.link} href={c.link} target="_blank" rel="noreferrer" className="card w-52 shrink-0 overflow-hidden"><div className={`relative bg-white/[.04] ${photosShown() ? 'aspect-video' : 'h-9'}`}>{c.image && <img src={c.image} alt="" className="h-full w-full object-cover" loading="lazy" onError={hide} />}<span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-bold text-white"><Play size={10} className="fill-current" />{c.secs ? `${Math.floor(c.secs / 60)}:${String(c.secs % 60).padStart(2, '0')}` : 'Watch'}</span></div><div className="p-2 text-xs font-semibold leading-snug text-white">{c.headline}</div></a>)}</div>
                </section>
              )}
              <section className="card space-y-1.5 p-3 text-sm text-slate-300 lg:col-span-2">
                {g.venue && <div className="flex gap-2"><MapPin size={15} className="mt-0.5 shrink-0 text-mute" />{g.venue}{g.city ? `, ${g.city}` : ''}{g.weather ? ` · ${g.weather}` : ''}</div>}
                {g.tv.length > 0 && <div className="flex gap-2"><Tv size={15} className="mt-0.5 shrink-0 text-mute" />On TV in the US: {g.tv.join(', ')}</div>}
                {g.attendance && <div className="flex gap-2"><Users size={15} className="mt-0.5 shrink-0 text-mute" />{g.attendance.toLocaleString()} there</div>}
                {g.odds && <div className="text-mute">Line: {[g.odds.line, g.odds.total ? said`over/under ${g.odds.total}` : null].filter(Boolean).join(', ')}</div>}
                {g.link && <a href={g.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-gold">This game on ESPN <ExternalLink size={12} /></a>}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
