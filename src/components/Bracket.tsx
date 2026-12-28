// The bracket (migration 185): every series from a round through to the final, picked before the round's first game.
// Round by round on a phone: a first-round series offers its two clubs; a later one, the two winners picked in the
// series below it, so changing an early pick clears the later ones it broke. Once it locks, each pick shows right,
// wrong or still alive, and everyone's champion shows. The host can fill one in for a member who asked.
// The NFL from wild card weekend (migration 375) reseeds: the 1 seed sits out the wild card round, then meets the lowest
// seed left in its conference while the other two meet, so a divisional game offers the pair the member's own wild card
// picks make, and a pick from there on is right when its team won a game of that round, whichever game it was.
// The playoff rehearsal (22 December 2026): only a full bracket can be saved, so one being filled in is kept on the
// phone until it is; the tiebreak on screen goes in with the bracket; a pick whose matchup changed before the lock (a
// seed corrected) is asked again; and someone who comes in after the lock is told so.
import { useEffect, useMemo, useState } from 'react';
import { Check, Crown, Lock, Minus, Plus, Trophy } from 'lucide-react';
import { useLeague } from '../lib/store';
import { rpc } from '../lib/supabase';
import { Section, TeamBadge, useAction } from './ui';
import { ShareButton, useCardBrand } from './ShareButton';
import { shareCard } from '../lib/shareCard';
import { Crest } from './Crest';
import { hueOf } from '../lib/clubOf';
import { clubGlow } from '../lib/format';
import { lastGameOf, type Club, type Words } from '../pages/Picks';
import { thisDevice } from '../lib/platform';

export interface BSeries {
  id: number; round: number; label: string; short: string | null; best_of: number; pos: number; next: number | null;
  high: Club | null; low: Club | null; high_wins: number; low_wins: number; winner: number | null; state: 'scheduled' | 'live' | 'final';
  starts_at: string | null; points: number;
  conf?: string | null;   // 'AFC' or 'NFC' (migration 375)
}
export interface BracketData {
  locks_at: string | null; locked: boolean; series: BSeries[]; mine: Record<string, number> | null; picked: number;
  // how many games each series goes, where the host added a bonus for calling it (migration 228)
  lengths?: Record<string, number> | null; games_bonus?: number;
  champions: { team_id: number; club: number }[] | null;
  tiebreak: { locks_at: string | null; locked: boolean; mine: number | null; label: string | null };
  // a reseeding bracket (migration 375): every seed, and each conference's 1 seed, who sits out the wild card round
  reseed?: { seeds: Record<string, number>; byes: { conf: string; club: Club }[] } | null;
}

// a club's colour behind the pick it was given, held bright enough to see
const fill = (c: Club) => { const own = hueOf(c); return own ? clubGlow(null, own) : 'rgb(var(--gold-rgb))'; };
const lockText = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'when the first game is set');

// the bracket being filled in, kept on this phone. `base` is the saved bracket it started from: one saved since, on
// another phone, wins over what was left here.
interface Kept { base: string; winners: Record<string, number> | null; lengths: Record<string, number> | null; runs: number | null }
const readKept = (key: string | null, base: string): Kept | null => {
  if (!key) return null;
  try { const k = JSON.parse(localStorage.getItem(key) ?? 'null') as Kept | null; return k && k.base === base && typeof k === 'object' ? k : null; } catch { return null; }
};

export function BracketGame({ gameId, data, status, reload, actAs, words }: {
  gameId: number; data: BracketData; status: 'open' | 'done'; reload: () => void; actAs?: { team: number; name: string };
  words: Words & { guess: number };
}) {
  const { teams, me } = useLeague();
  const { busy, run } = useAction();
  const open = status === 'open' && !data.locked;
  // the bracket being filled in: the saved one (or a blank slate for a member the host picks for)
  const saved = actAs ? {} : data.mine ?? {};
  const keepKey = open && !actAs && me ? `sak-bracket-${gameId}-${me.id}` : null;
  const base = JSON.stringify([data.mine, data.lengths ?? null]);
  const [kept] = useState(() => readKept(keepKey, base));
  const [draft, setDraft] = useState<Record<string, number> | null>(kept?.winners ?? null);
  const bonus = data.games_bonus ?? 0;
  const savedLens = actAs ? {} : data.lengths ?? {};
  const [lensDraft, setLensDraft] = useState<Record<string, number> | null>(kept?.lengths ?? null);
  const lens = lensDraft ?? savedLens;
  const [runs, setRuns] = useState<number | null>(kept?.runs ?? null);
  const [onPhone, setOnPhone] = useState(false);
  useEffect(() => {
    if (!keepKey) return;
    try {
      if (draft || lensDraft || runs != null) { localStorage.setItem(keepKey, JSON.stringify({ base, winners: draft, lengths: lensDraft, runs } satisfies Kept)); setOnPhone(true); }
      else { localStorage.removeItem(keepKey); setOnPhone(false); }
    } catch { setOnPhone(false); }
  }, [keepKey, base, draft, lensDraft, runs]);
  const byId = useMemo(() => new Map(data.series.map((s) => [s.id, s])), [data.series]);
  const rounds = useMemo(() => [...new Set(data.series.map((s) => s.round))].sort((a, b) => a - b), [data.series]);
  const feeders = (s: BSeries) => data.series.filter((x) => x.next === s.id).sort((a, b) => a.pos - b.pos);
  const clubs = new Map<number, Club>();
  data.series.forEach((s) => { if (s.high) clubs.set(s.high.id, s.high); if (s.low) clubs.set(s.low.id, s.low); });
  const rs = data.reseed ?? null;
  rs?.byes.forEach((b) => clubs.set(b.club.id, b.club));
  const seedOf = (id: number | undefined) => (id != null ? rs?.seeds[String(id)] : undefined);
  const inRound = (round: number, conf?: string | null) => data.series.filter((x) => x.round === round && (conf == null || x.conf === conf)).sort((a, b) => a.pos - b.pos);
  // reseeding: a wild card game offers its two teams; a divisional game the 1 seed and the lowest seed the member sent
  // through (the conference's first) or the other two (its second); a championship its conference's two divisional
  // winners, the Super Bowl the two champions
  const reseeded = (s: BSeries, p: Record<string, number>): (Club | null)[] => {
    const pick = (x: BSeries) => (p[String(x.id)] ? clubs.get(p[String(x.id)]) ?? null : null);
    if (s.round === 1) return [s.high, s.low];
    if (s.round === 2) {
      const bye = rs?.byes.find((b) => b.conf === s.conf)?.club ?? null;
      const first = inRound(2, s.conf)[0]?.id === s.id;
      const through = inRound(1, s.conf).map((x) => p[String(x.id)]).filter((x): x is number => !!x).sort((a, b) => (seedOf(a) ?? 99) - (seedOf(b) ?? 99));
      if (through.length < 3) return first ? [bye, null] : [null, null];
      return first ? [bye, clubs.get(through[2]) ?? null] : [clubs.get(through[0]) ?? null, clubs.get(through[1]) ?? null];
    }
    return inRound(s.round - 1, s.round === 4 ? null : s.conf).map(pick);
  };
  // who a series offers: its two clubs in the first round, else the two winners picked below it
  const offers = (s: BSeries, p: Record<string, number>): (Club | null)[] => {
    if (rs) return reseeded(s, p);
    const f = feeders(s);
    if (!f.length) return [s.high, s.low];
    return f.map((x) => (p[String(x.id)] ? clubs.get(p[String(x.id)]) ?? null : null));
  };
  // the picks still on offer: a matchup corrected after they were made takes the ones it broke, round by round
  const fits = (p: Record<string, number>) => {
    const next = { ...p };
    [...data.series].sort((a, b) => a.round - b.round || a.pos - b.pos).forEach((x) => {
      const v = next[String(x.id)];
      if (v != null && !offers(x, next).some((c) => c?.id === v)) delete next[String(x.id)];
    });
    return next;
  };
  const picks = open ? fits(draft ?? saved) : saved;
  // someone here after the lock with no bracket of their own watches the real games
  const watching = !open && !actAs && !data.mine;
  const options = (s: BSeries) => (watching ? [s.high, s.low] : offers(s, picks));
  // did a team win a game of this round (a reseeded pick is right whichever game it was)
  const wonIn = (round: number, club: number) => data.series.some((x) => x.round === round && x.state === 'final' && x.winner === club);
  // a pick changed: later picks that relied on the old winner go
  const choose = (s: BSeries, club: number) => {
    if (rs) {
      // reseeding: any later pick the new picks no longer offer goes, round by round
      setDraft(fits({ ...picks, [String(s.id)]: club }));
      return;
    }
    const next = { ...picks, [String(s.id)]: club };
    let cur: BSeries | undefined = s;
    const old = picks[String(s.id)];
    while (cur?.next) {
      const up: BSeries = byId.get(cur.next)!;
      if (old && next[String(up.id)] === old) delete next[String(up.id)];
      cur = up;
    }
    setDraft(next);
  };
  const total = data.series.length;
  const done = data.series.filter((s) => picks[String(s.id)]).length;
  const final = data.series.find((s) => s.next == null);
  const champ = final ? clubs.get(picks[String(final.id)] ?? -1) : undefined;
  const dirty = JSON.stringify(picks) !== JSON.stringify(saved) || (lensDraft != null && JSON.stringify(lensDraft) !== JSON.stringify(savedLens));
  const out = new Set<number>();
  data.series.forEach((s) => { if (s.state === 'final' && s.winner) { const l = s.winner === s.high?.id ? s.low?.id : s.high?.id; if (l) out.add(l); } });
  const tbv = runs ?? data.tiebreak.mine ?? words.guess;
  const broken = !actAs && !!data.mine && draft == null && done < total;
  const save = () => run(async () => {
    const pick = { winners: picks, ...(bonus ? { lengths: lens } : {}) };
    try {
      if (actAs) await rpc('pool_host_pick', { p_game: gameId, p_team: actAs.team, p_pick: { thing: 'bracket', pick } });
      else await rpc('pool_game_pick', { p_game: gameId, p_thing: 'bracket', p_pick: pick });
    } catch (e) {
      // the lock passed or a matchup moved while this was open: show it as it stands
      reload();
      throw e;
    }
    setDraft(null); setLensDraft(null);
    // the tiebreak on screen goes in with it
    if (!actAs && data.tiebreak.label && tbv !== data.tiebreak.mine) {
      try { await rpc('pool_game_pick', { p_game: gameId, p_thing: 'tiebreak', p_pick: { runs: tbv } }); }
      catch {
        // the bracket is in whatever became of this: show it as saved, with the number kept on screen and its own button
        setRuns(tbv); reload();
        throw new Error('Your picks are saved, but the tiebreaker isn’t. Save it again on its own.');
      }
    }
    setRuns(null); reload();
  }, actAs ? `${actAs.name}'s bracket is in` : 'Your bracket is in');
  const cardBrand = useCardBrand();
  // my bracket as a picture, once it locks: the final first, then each round down, as far as eight picks go
  const shareMine = () => {
    const rows = [...data.series].sort((a, b) => b.round - a.round || a.pos - b.pos).slice(0, 8).map((s) => {
      const pick = saved[String(s.id)], c = clubs.get(pick);
      const decided = s.state === 'final' && s.winner != null;
      const hit = rs ? wonIn(s.round, pick) : decided && s.winner === pick;
      return { q: s.high && s.low ? `${s.short ?? s.label} · ${s.high.short ?? s.high.name} v ${s.low.short ?? s.low.name}` : s.label, answer: c?.short ?? c?.name ?? '–',
        right: hit ? true : rs ? (out.has(pick) ? false : null) : decided ? false : out.has(pick) ? false : null };
    });
    const ch = final ? clubs.get(saved[String(final.id)] ?? -1) : undefined;
    const hits = data.series.filter((s) => (rs ? wonIn(s.round, saved[String(s.id)]) : s.state === 'final' && s.winner != null && s.winner === saved[String(s.id)])).length;
    return shareCard({ kind: 'sheet', eyebrow: 'My bracket', brand: cardBrand, who: '', title: ch ? `${ch.name} to win it all` : 'My bracket',
      score: `${hits} right so far`, rows },
      ch ? `My bracket has ${ch.name} all the way.` : 'My bracket.');
  };

  // before the lock, the challenge (15 December 2026): the champion and the last two rounds only, never the whole
  // bracket (the room's picks stay hidden until the lock, and so do most of mine), with the pool's link to join and fill
  // one in. The share card carries the link and a QR code (src/lib/shareCard.ts).
  const shareChallenge = () => {
    const top = Math.max(...data.series.map((s) => s.round));
    const rows = [...data.series].filter((s) => s.round >= top - 1).sort((a, b) => b.round - a.round || a.pos - b.pos).map((s) => {
      const c = clubs.get(saved[String(s.id)]);
      return { q: s.next == null ? 'Champion' : (s.short ?? s.label), answer: c?.short ?? c?.name ?? '–', right: null };
    });
    const ch = final ? clubs.get(saved[String(final.id)] ?? -1) : undefined;
    return shareCard({ kind: 'sheet', eyebrow: 'Beat my bracket', brand: cardBrand, who: '', title: ch ? `${ch.name} to win it all` : 'My bracket is in',
      score: data.locks_at ? `Locks ${new Date(data.locks_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : 'Before the lock', rows },
      ch ? `My bracket has ${ch.name} winning it all. Think you can beat it? Fill yours in before it locks.` : 'My bracket is in. Think you can beat it? Fill yours in before it locks.',
      undefined, { ask: 'Join free:' });
  };

  return (
    <div className="space-y-4">
      {/* the champion and how far along the bracket is */}
      <div className="card-hero relative flex items-center gap-3.5 overflow-hidden p-4" data-champion={champ?.short ?? undefined}
        style={hueOf(champ) && champ ? { backgroundImage: `linear-gradient(104deg, color-mix(in oklab, ${fill(champ)} 58%, #0b1222) 0%, #101a30 68%)` } : undefined}>
        {champ ? <span className="relative shrink-0"><Crest c={champ} size={60} /></span>
          : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gold/20"><Trophy className="h-6 w-6 text-gold" /></span>}
        <div className="min-w-0 flex-1">
          <div className="label flex items-center gap-1.5 text-white/75">{champ && <Trophy className="h-3.5 w-3.5 text-gold" />}{actAs ? `${actAs.name}'s champion` : 'Your champion'}</div>
          <div className="text-balance font-display text-2xl font-extrabold leading-tight text-white">{champ ? champ.name : <span className="text-white/50">{watching ? 'No bracket this time' : 'Not picked yet'}</span>}</div>
          <div className="mt-0.5 text-xs text-white/70">{open ? <>{done} of {total} picked · <span className="whitespace-nowrap">locks {lockText(data.locks_at)}</span></> : data.locked ? 'Locked' : 'Over'}</div>
        </div>
        {!open && <Lock className="h-4 w-4 shrink-0 text-mute" />}
      </div>
      {broken && <p className="card p-4 text-sm leading-relaxed text-amber-200">A matchup changed since you picked. Fill the open spots and save again before the lock.</p>}
      {watching && status === 'open' && (
        <p className="card p-4 text-sm leading-relaxed text-white/80">
          The bracket locked at the first game{data.locks_at ? `, ${lockText(data.locks_at)}` : ''}, so it can&rsquo;t take new picks. Follow it here, and play whatever else is open on Home. The host can still add a playoff game that starts from now.
        </p>
      )}
      {rs && open && (
        <p className="px-1 text-xs leading-relaxed text-mute">
          The NFL reseeds. Each conference&rsquo;s 1 seed sits out wild card weekend, then plays the lowest seed left; the other two play each other. Your wild card picks set your divisional games.
        </p>
      )}

      {rounds.map((r) => {
        const list = data.series.filter((s) => s.round === r).sort((a, b) => a.pos - b.pos);
        return (
          <Section key={r} title={list[0]?.label ?? `Round ${r}`} right={<span className="text-xs text-mute">{list[0]?.points} {list[0]?.points === 1 ? 'pt' : 'pts'} each{bonus && (list[0]?.best_of ?? 1) > 1 ? ` · +${bonus} for the games` : ''}</span>}>
            <div className="grid gap-2 sm:grid-cols-2">
              {list.map((s) => {
                const opts = options(s);
                const mine = picks[String(s.id)];
                const decided = s.state === 'final' && s.winner != null;
                // a reseeded game's own score shows only when it is the pair this bracket has there
                const ownGame = !rs || s.round === 1 || (!!s.high && !!s.low && opts.every((c) => c && (c.id === s.high?.id || c.id === s.low?.id)));
                return (
                  <div key={s.id} className="card p-2.5">
                    <div className="mb-1.5 flex items-center justify-between px-1 text-[10px] font-black uppercase tracking-[.14em]">
                      <span className="text-white">{s.short ?? s.label}</span>
                      <span className="text-mute">{!ownGame ? (decided ? 'Played' : '') : decided ? (s.best_of === 1 ? 'Final' : `Final ${Math.max(s.high_wins, s.low_wins)}-${Math.min(s.high_wins, s.low_wins)}`) : s.state === 'live' ? (s.best_of === 1 ? 'Live' : `${s.high_wins}-${s.low_wins}`) : s.best_of === 1 ? (s.starts_at ? new Date(s.starts_at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '') : `Best of ${s.best_of}`}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {opts.map((c, i) => {
                        if (!c) return <div key={i} className="grid min-h-12 place-items-center rounded-xl border border-dashed border-white/10 px-2 text-center text-[11px] text-mute">{!open ? 'To be decided' : s.best_of === 1 ? 'Pick the game before' : 'Pick the series before'}</div>;
                        const on = mine === c.id;
                        const right = on && (rs ? wonIn(s.round, c.id) : decided && s.winner === c.id);
                        const wrong = on && !right && (rs ? out.has(c.id) : decided ? s.winner !== c.id : out.has(c.id));
                        const seed = seedOf(c.id);
                        return (
                          <button key={c.id} type="button" aria-pressed={on} disabled={!open || busy} onClick={() => choose(s, c.id)}
                            style={on && !right && !wrong && hueOf(c) ? { background: `linear-gradient(104deg, color-mix(in oklab, ${fill(c)} 62%, #0f1729), color-mix(in oklab, ${fill(c)} 26%, #0f1729))`, ['--tw-ring-color' as string]: `color-mix(in oklab, ${fill(c)} 62%, white)` } : undefined}
                            className={`flex min-h-14 min-w-0 items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-semibold ring-1 transition active:scale-[.985] disabled:cursor-default
                              ${right ? 'bg-emerald-400/20 text-emerald-100 ring-emerald-400/50' : wrong ? 'bg-red-500/10 text-red-200/80 ring-red-400/30 line-through' : on ? 'bg-gold/15 text-white ring-gold' : `bg-white/[.03] text-slate-200 ring-white/10 enabled:hover:bg-white/[.07] ${mine ? 'opacity-60' : ''}`}`}>
                            {/* the tick sits on the crest, so a long name has the rest of the tile on a small phone */}
                            <span className="relative shrink-0"><Crest c={c} size={30} />
                              {on && !wrong && <span className="absolute -bottom-1 -right-1 grid h-3.5 w-3.5 place-items-center rounded-full bg-white text-[#0b1220] shadow-[0_2px_6px_rgba(0,0,0,.5)]"><Check className="h-2.5 w-2.5" strokeWidth={4} /></span>}</span>
                            <span className="min-w-0 flex-1 text-balance leading-tight">{seed != null && <span className="num mr-1 text-[11px] font-bold text-mute">{seed}</span>}{c.name}</span>
                          </button>
                        );
                      })}
                    </div>
                    {/* how many games: the fewest the series can take to the most, a bonus when it goes exactly that long */}
                    {bonus > 0 && s.best_of > 1 && mine && (() => {
                      const need = Math.floor(s.best_of / 2) + 1, len = lens[String(s.id)];
                      const went = decided ? s.high_wins + s.low_wins : null;
                      return (
                        <div className="mt-1.5 flex items-center gap-1.5 px-1">
                          <span className="text-[11px] text-mute">In</span>
                          {Array.from({ length: s.best_of - need + 1 }, (_, i) => need + i).map((n) => {
                            const on = len === n, hit = on && went === n && s.winner === mine;
                            return (
                              <button aria-pressed={on} key={n} type="button" disabled={!open || busy} onClick={() => setLensDraft({ ...lens, [String(s.id)]: n })}
                                className={`num h-7 min-w-7 rounded-lg px-1.5 text-[12px] font-bold ring-1 transition disabled:cursor-default
                                  ${hit ? 'bg-emerald-400/20 text-emerald-100 ring-emerald-400/50' : on && went != null ? 'bg-red-500/10 text-red-200/80 ring-red-400/30' : on ? 'bg-gold/15 text-white ring-gold' : 'bg-white/[.03] text-slate-300 ring-white/10'}`}>{n}</button>
                            );
                          })}
                          {went != null && <span className="ml-auto text-[11px] text-mute">went {went}</span>}
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          </Section>
        );
      })}

      {open && (
        <div className="space-y-3">
          {!actAs && data.tiebreak.label && (
            <div className="card flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-white">Tiebreaker: total {words.score} in {lastGameOf(data.tiebreak.label, data.series.every((x) => x.best_of === 1))}</div>
                <div className="text-xs text-mute">Closest breaks a tie on points. It goes in with your bracket and locks with it.</div>
              </div>
              <div className="flex items-center gap-1.5">
                <button type="button" aria-label="One fewer" disabled={busy || tbv <= 0} onClick={() => setRuns(Math.max(0, tbv - 1))} className="grid h-10 w-10 place-items-center rounded-xl bg-white/[.06] ring-1 ring-white/10 disabled:opacity-30"><Minus className="h-4 w-4" /></button>
                <div className="num grid h-10 w-12 place-items-center rounded-xl bg-black/30 text-xl font-black text-white">{tbv}</div>
                <button type="button" aria-label="One more" disabled={busy || tbv >= words.cap} onClick={() => setRuns(Math.min(words.cap, tbv + 1))} className="grid h-10 w-10 place-items-center rounded-xl bg-white/[.06] ring-1 ring-white/10 disabled:opacity-30"><Plus className="h-4 w-4" /></button>
              </div>
              {!!data.mine && !dirty && runs != null && runs !== data.tiebreak.mine && (
                <button type="button" className="btn-ghost w-full" disabled={busy} onClick={() => run(async () => { await rpc('pool_game_pick', { p_game: gameId, p_thing: 'tiebreak', p_pick: { runs: tbv } }); setRuns(null); reload(); }, 'Tiebreaker saved')}>Save {tbv} {words.score}</button>
              )}
            </div>
          )}
          {onPhone && done > 0 && done < total && <p className="px-1 text-xs leading-relaxed text-mute">Kept on this {thisDevice()} while you finish. Only a full bracket counts, so lock it in before the first game.</p>}
          <button type="button" className="btn-gold w-full py-3" disabled={busy || done < total || (!dirty && !actAs && !!data.mine)} onClick={save}>
            {done < total ? `${total - done} still to pick` : actAs ? `Save ${actAs.name}'s bracket` : data.mine ? (dirty ? 'Save my changes' : 'Your bracket is in') : 'Lock in my bracket'}
          </button>
        </div>
      )}

      {open && !actAs && data.mine && !dirty && (
        <div className="card flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-white">Your bracket is in. Who can beat it?</div>
            <div className="text-xs text-mute">Send your champion to the group chat with the pool&rsquo;s link. The rest of your picks stay hidden until the lock.</div>
          </div>
          <ShareButton className="btn-gold w-full" label="Challenge friends" heading="Beat my bracket" make={shareChallenge} />
        </div>
      )}
      {data.locked && !actAs && data.mine && <ShareButton className="btn-ghost w-full" label="Share my bracket" make={shareMine} />}

      {data.champions && data.champions.length > 0 && (
        <Section title="Everyone's champion">
          <div className="card divide-y divide-white/[.05] p-1">
            {data.champions.map((c) => {
              const t = teams.find((x) => x.id === c.team_id), club = clubs.get(c.club);
              return (
                <div key={c.team_id} className="flex items-center gap-3 px-3 py-2">
                  <TeamBadge team={t} size={28} />
                  <span className="min-w-0 flex-1 break-words text-sm font-semibold text-white">{t?.gm_name ?? t?.name}</span>
                  {club && <span className={`flex shrink-0 items-center gap-1.5 text-sm ${out.has(c.club) ? 'text-mute' : 'text-slate-200'}`}><span className={out.has(c.club) ? 'faded' : ''}><Crest c={club} size={20} /></span>{club.short ?? club.name}{!out.has(c.club) && <Crown className="h-3.5 w-3.5 text-gold" />}</span>}
                </div>
              );
            })}
          </div>
        </Section>
      )}
    </div>
  );
}
