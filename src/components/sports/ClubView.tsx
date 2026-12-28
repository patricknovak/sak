// A club's page (#/sports/<league>/team/<id>, docs/DEVELOPMENT.md §9.143): where it stands, its last game and its next,
// its season game by game, its roster, who's hurt and its news. The leagues with fan zones lead on to the deep one.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useHolding } from '../Held';
import { ArrowLeft, ChevronRight, Star, Tv } from 'lucide-react';
import { Crest } from '../Crest';
import { Ico } from '../Ico';
import { Fresh } from '../Fresh';
import { useNow } from '../../lib/store';
import { zonePath } from '../../lib/fanVoice';
import { clubIn, dayName, etDate, gameDate, glowIn, lastAndNext, leagueByKey, useClubs, useFeed, type ClubDay, type ClubGame, type FollowedClub, type SportsLeague } from '../../lib/sports';
import { Bones, Heading, Trouble, clock, hide } from './GameCard';
import { StoryCard } from './StoryCard';

const isClubDay = (d: ClubDay) => !!d?.club?.id && Array.isArray(d.games);
// ESPN's letters for a club where the NHL's own (the fan zones') differ
const NHL_CODE: Record<string, string> = { TB: 'TBL', NJ: 'NJD', SJ: 'SJS', LA: 'LAK', UTAH: 'UTA', WAS: 'WSH', MON: 'MTL', CLB: 'CBJ', NAS: 'NSH', VEG: 'VGK' };
// one club's colour coming in from the left of a card
const wash = (glow: string): React.CSSProperties => ({ backgroundImage: `linear-gradient(102deg, color-mix(in oklab, ${glow} 38%, #0b1222) 0%, #0f1729 62%)` });
const TINT = { W: 'bg-emerald-500/20 text-emerald-300', L: 'bg-red-500/15 text-red-300', D: 'bg-white/10 text-slate-200' };

export function FollowClub({ c, small }: { c: FollowedClub; small?: boolean }) {
  const { follows, toggle, full } = useClubs();
  const on = follows(c.league, c.id);
  return (
    <button type="button" onClick={() => toggle(c)} disabled={!on && full} aria-pressed={on} aria-label={`${on ? 'Stop following' : 'Follow'} ${c.name}`} title={!on && full ? 'You follow ten clubs already' : undefined}
      className={`chip inline-flex shrink-0 items-center gap-1 rounded-full text-xs font-bold ring-1 disabled:opacity-40 ${small ? 'h-9 w-9 justify-center' : 'px-3 py-1.5'} ${on ? 'bg-gold/15 text-gold ring-gold/40' : 'bg-white/[.04] text-white/80 ring-white/10'}`}>
      <Star size={small ? 15 : 12} className={on ? 'fill-current' : ''} />{small ? null : on ? 'Following' : 'Follow'}
    </button>
  );
}

function GameRow({ g, l, today }: { g: ClubGame; l: SportsLeague; today: string }) {
  return (
    <Link to={`/sports/${l.key}/game/${g.id}`} className="flex items-center gap-2.5 px-3 py-2">
      <span className="num fits-16 shrink-0 text-[11px] leading-tight text-mute">{g.at ? dayName(gameDate(g), today) : ''}</span>
      <Crest c={clubIn(l, g.opp)} size={28} />
      <span className="min-w-0 flex-1 text-sm font-semibold text-white"><span className="text-mute">{g.home ? 'v' : 'at'}</span> {g.opp.name}{g.state === 'pre' && g.tv.length > 0 && <span className="block text-[11px] font-normal text-mute">{g.tv.join(' · ')}</span>}</span>
      {g.state === 'pre' ? <span className="num shrink-0 text-xs font-bold text-gold">{g.tbd ? 'TBD' : clock(g.at)}</span> : (
        <span className="num flex shrink-0 items-center gap-1.5 text-sm font-black text-white">{g.state === 'in' && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />}{g.us != null && g.them != null ? `${g.us}-${g.them}` : g.detail}{g.won && <b className={`grid h-5 w-5 place-items-center rounded-full text-[10px] ${TINT[g.won]}`}>{g.won}</b>}</span>
      )}
    </Link>
  );
}

const TABS = [['games', 'Games'], ['news', 'News'], ['roster', 'Roster'], ['hurt', 'Injuries']] as const;
export function ClubView({ league: l, id }: { league: SportsLeague; id: string }) {
  const feed = useFeed<ClubDay>('sport-team', { sport: l.path, id }, 300_000, isClubDay);
  const now = useNow(60_000), today = etDate(now);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('games');
  const [all, setAll] = useState(false);
  const d = feed.data;
  const { next } = lastAndNext(d?.games ?? []);
  const done = [...(d?.games ?? [])].filter((g) => g.state === 'post').reverse(), ahead = (d?.games ?? []).filter((g) => g.state !== 'post');
  const five = done.filter((g) => g.won).slice(0, 5).reverse();
  const code = d?.club.abbrev ? (l.key === 'nhl' ? NHL_CODE[d.club.abbrev] ?? d.club.abbrev : d.club.abbrev) : null;
  const tabs = TABS.filter(([k]) => k === 'games' || (k === 'news' && d?.news.length) || (k === 'roster' && d?.roster.length) || (k === 'hurt' && d?.injuries.length));
  return (
    <div className="space-y-4">
      <Link to={`/sports/${l.key}`} className="chip inline-flex items-center gap-1 text-xs font-bold text-gold"><ArrowLeft size={14} /> <Ico e={l.mark} /> {l.name}</Link>
      <Fresh at={feed.at} busy={feed.busy} stale={feed.stale} err={!!feed.err} live={next?.state === 'in'} every={900_000} onRefresh={feed.refresh} />
      {!d ? feed.err ? <Trouble what="The club" /> : <Bones n={4} /> : (
        <>
          <div className="card-hero p-4" style={{ '--tc': glowIn(l, d.club) } as React.CSSProperties}>
            <div className="flex items-center gap-3">
              <Crest c={clubIn(l, d.club)} size={68} />
              <div className="min-w-0 flex-1">
                <h2 className="text-balance text-xl font-black leading-tight text-white">{d.club.name}</h2>
                <div className="text-sm text-slate-200">{[d.club.record, d.club.standing].filter(Boolean).join(' · ')}</div>
                {five.length > 0 && <div className="mt-1.5 flex gap-1" aria-label={`Last ${five.length}: ${five.map((g) => g.won).join(', ')}`}>{five.map((g) => <b key={g.id} className={`grid h-5 w-5 place-items-center rounded-full text-[10px] ${TINT[g.won!]}`}>{g.won}</b>)}</div>}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <FollowClub c={{ league: l.key, id: d.club.id, name: d.club.name, short: d.club.short, abbrev: d.club.abbrev, logo: d.club.logo, color: d.club.color }} />
              {l.fans && code && <Link to={zonePath(l.fans, code)} className="chip inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-white">Fan zone <ChevronRight size={13} /></Link>}
            </div>
          </div>
          {next && (
            <Link to={`/sports/${l.key}/game/${next.id}`} className={`card flex items-center gap-3 p-3 ${next.state === 'in' ? 'ring-1 ring-red-400/30' : ''}`} style={wash(glowIn(l, next.opp))}>
              <Crest c={clubIn(l, next.opp)} size={40} />
              <div className="min-w-0 flex-1"><div className={`text-[10px] font-black uppercase tracking-[.16em] ${next.state === 'in' ? 'text-red-300' : 'text-gold'}`}>{next.state === 'in' ? 'On now' : 'Next'}</div><div className="font-bold text-white">{next.home ? 'v' : 'at'} {next.opp.name}</div>
                <div className="text-xs text-mute">{next.state === 'in' ? next.detail : `${next.at ? dayName(gameDate(next), today) : ''}, ${next.tbd ? 'time to be set' : clock(next.at)}`}</div>
                {next.tv.length > 0 && <div className="flex items-center gap-1 text-[11px] text-mute"><Tv size={11} />{next.tv.join(' · ')}</div>}</div>
              {next.state === 'in' && next.us != null && <span className="num text-2xl font-black text-white">{next.us}-{next.them}</span>}
              <ChevronRight size={16} className="text-mute" />
            </Link>
          )}
          <div className="flex gap-1 rounded-full bg-white/[.04] p-1" role="tablist">{tabs.map(([k, n]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`flex-1 rounded-full px-2 py-2 text-xs font-bold ${tab === k ? 'bg-white text-[#0b1220]' : 'text-white/75'}`}>{n}</button>)}</div>
          {tab === 'games' && (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              {ahead.length > 0 && <section className="space-y-2"><Heading>Coming up</Heading><div className="card divide-y divide-white/[.05]">{ahead.slice(0, all ? 200 : 6).map((g) => <GameRow key={g.id} g={g} l={l} today={today} />)}</div></section>}
              {done.length > 0 && <section className="space-y-2"><Heading>Results</Heading><div className="card divide-y divide-white/[.05]">{done.slice(0, all ? 200 : 6).map((g) => <GameRow key={g.id} g={g} l={l} today={today} />)}</div></section>}
              {!d.games.length && <div className="card p-6 text-center text-sm text-mute lg:col-span-2">No games listed right now.</div>}
              {!all && (ahead.length > 6 || done.length > 6) && <button type="button" onClick={() => setAll(true)} className="btn-ghost w-full lg:col-span-2">The whole season</button>}
            </div>
          )}
          {tab === 'news' && <div className="grid gap-2 lg:grid-cols-2">{d.news.map((s) => <StoryCard key={s.id} s={s} now={now} path={l.path} />)}</div>}
          {tab === 'roster' && d.roster.map((r, i) => (
            <section key={i} className="space-y-2">{r.name && <Heading>{r.name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/ (Or|And) /g, (x) => x.toLowerCase())}</Heading>}
              <div className="card grid sm:grid-cols-2 sm:gap-x-4">{r.rows.map((p) => (
                <div key={p.id + p.name} className="flex items-center gap-3 px-3 py-2">
                  <span className="num fits-6 shrink-0 text-right text-xs font-bold text-mute">{p.num}</span>
                  {p.headshot ? <img src={p.headshot} alt="" className="h-9 w-9 shrink-0 rounded-full bg-white/[.06] object-cover" loading="lazy" onError={hide} /> : null}
                  <div className="min-w-0 flex-1"><div className="text-sm font-semibold text-white">{p.name}</div><div className="text-[11px] text-mute">{[p.pos, p.age ? `${p.age} years old` : null].filter(Boolean).join(' · ')}</div></div>
                  {p.hurt && !/active/i.test(p.hurt) && <span className="shrink-0 rounded-full bg-amber-400/15 px-2 py-px text-[10px] font-bold text-amber-200">{p.hurt}</span>}
                </div>
              ))}</div>
            </section>
          ))}
          {tab === 'hurt' && <div className="card divide-y divide-white/[.05]">{d.injuries.map((r) => <div key={r.name} className="px-3 py-2.5"><div className="flex flex-wrap items-center gap-x-2"><span className="font-semibold text-white">{r.name}</span><span className="text-[11px] text-mute">{r.pos}</span><span className="text-[11px] font-bold text-amber-200">{r.status}</span></div><div className="text-[11px] text-mute">{[r.part, r.back ? `back about ${new Date(r.back + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })}` : null].filter(Boolean).join(' · ')}</div>{r.note && <div className="mt-0.5 text-xs text-slate-300">{r.note}</div>}</div>)}</div>}
        </>
      )}
    </div>
  );
}

// ── Your clubs, on My sports: each one's score now, else its last result and its next game
function ClubTile({ c }: { c: FollowedClub }) {
  const l = leagueByKey(c.league)!;
  const [every, setEvery] = useState(300_000);
  const { data: d, err } = useFeed<ClubDay>('sport-team', { sport: l.path, id: c.id }, every, isClubDay);
  useHolding(!d && !err);
  const now = useNow(60_000), today = etDate(now);
  const { last, next } = lastAndNext(d?.games ?? []);
  const live = next?.state === 'in';
  const want = live ? 60_000 : 300_000;
  if (want !== every) setEvery(want);
  return (
    <Link to={`/sports/${l.key}/team/${c.id}`} className={`card flex w-64 shrink-0 flex-col gap-2 p-3 sm:w-auto ${live ? 'ring-1 ring-red-400/30' : ''}`} style={wash(glowIn(l, c))}>
      <div className="flex items-center gap-2.5"><Crest c={clubIn(l, c)} size={40} /><div className="min-w-0 flex-1"><div className="font-bold leading-tight text-white">{c.short ?? c.name}</div><div className="text-[11px] text-slate-300">{[l.short, d?.club.record].filter(Boolean).join(' · ')}</div></div></div>
      {!d ? <div className="text-xs text-mute">{err ? 'Didn’t load' : 'Loading…'}</div> : (
        <div className="space-y-1 text-xs">
          {live && <div className="num font-bold text-red-300"><span className="mr-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-red-400 align-middle" />{next.us}-{next.them} {next.home ? 'v' : 'at'} {next.opp.name}, {next.detail}</div>}
          {!live && last && <div className="text-slate-300">{last.won && <b className={`mr-1.5 inline-grid h-4 w-4 place-items-center rounded-full text-[9px] ${TINT[last.won]}`}>{last.won}</b>}<span className="num font-bold text-white">{last.us}-{last.them}</span> {last.home ? 'v' : 'at'} {last.opp.name}, {last.at ? dayName(gameDate(last), today) : ''}</div>}
          {!live && next && <div className="text-slate-300"><span className="font-bold text-gold">Next</span> {next.home ? 'v' : 'at'} {next.opp.name}, {next.at ? dayName(gameDate(next), today) : ''}{next.tbd ? '' : ` ${clock(next.at)}`}</div>}
          {!live && !next && <div className="text-mute">No game on the schedule.</div>}
        </div>
      )}
    </Link>
  );
}
export function YourClubs({ onPick }: { onPick: () => void }) {
  const { clubs } = useClubs();
  if (!clubs.length) return (
    <button type="button" onClick={onPick} className="card flex w-full items-center gap-3 p-3 text-left">
      <Star size={20} className="shrink-0 text-gold" /><span className="min-w-0 flex-1"><span className="block font-bold text-white">Follow your clubs</span><span className="block text-xs text-mute">Their score, last result and next game stay at the top, and their stories come first</span></span><ChevronRight size={16} className="text-mute" />
    </button>
  );
  return <section className="space-y-2"><Heading>Your clubs</Heading><div className="scroll-x -mx-1 flex gap-2 px-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:px-0 xl:grid-cols-3">{clubs.map((c) => <ClubTile key={c.league + c.id} c={c} />)}</div></section>;
}
