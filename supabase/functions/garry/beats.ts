// The night's wrap, worked out before a word is written (19 November 2026).
//
// Patrick's word after a week of wraps: "very incoherent and inaccurate". The model was handed the whole night as one
// JSON blob (every team, every gap, every starter, the news) and asked to find the story; it found several at once and
// glued them together: "Todd's 5-point night trimmed Jason's gap by 3.3" (the 3.3 was Todd's gap to Patrick), "Trystan's
// 0.8 widened his cushion on Darin by 4.7" (it shrank by 0.2), "couldn't close the four-point gap to Craig" (39 back),
// "Trystan's McDavid add closed the basement gap to 1.9" (1.7, and nobody added McDavid), and on 17 November it skipped
// Darin's 31.7, the best night in the league. So the stories are now chosen and told here, each one a plain sentence
// with its own numbers and the GMs and players it is about, ranked by how much they matter. The model only voices them,
// and `beatsCheck` holds the post to them: every number is one a story gives, a number sits only beside the GMs whose
// story it is, a gap that grew is never "trimmed" (or the other way round), and no player is named who isn't in a story.

export type NightRow = { gm: string; now: number; points: number; tonight: number };
export type Starter = { gm: string; player: string; fpts: number; line: string };
export type BenchMiss = { gm?: string; player?: string; fpts: number; over?: string; over_fpts: number; cost: number };
export type NewsItem = { headline: string; players: { player: string; on_team_of: string; last_night: string; status_now: string }[] };
export type Beat = { kind: string; weight: number; text: string; gms: string[]; players: string[]; nums: string[]; dir?: 'closed' | 'grew' };

const r1 = (x: number) => Math.round((x + (x >= 0 ? 1e-9 : -1e-9)) * 10) / 10;
const n1 = (x: number) => String(r1(x));
const ORD = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
// a number as the check reads it: digits only, no trailing ".0"
const norm = (s: string) => s.replace(/,/g, '').replace(/\.0+$/, '').replace(/^(-?)0+(\d)/, '$1$2');
const numsOf = (text: string) => [...text.matchAll(/-?\d[\d,]*(?:\.\d+)?/g)].map((m) => norm(m[0].replace(/^-/, '')));

function beat(kind: string, weight: number, text: string, gms: string[], players: string[] = [], dir?: 'closed' | 'grew'): Beat {
  return { kind, weight: Math.round(weight * 10) / 10, text, gms: [...new Set(gms)], players: [...new Set(players)], nums: [...new Set(numsOf(text))], ...(dir ? { dir } : {}) };
}

// The season behind each GM's night (29 November 2026). After the rebuild Patrick found the wraps accurate and dull:
// "Darin's 20.6 earned him the Dangler of the Day ... Patrick tacked another 7 onto his cushion". The stories said what
// happened and nothing about why it was funny, so the model read them back like a ticker. What makes a night worth a
// chirp is the context: his best night of the season and he's still seventh, the leader asleep and pulling away anyway,
// last place for the ninth straight night, second place for the first time since October. That is worked out here
// from every night of the season, so the jokes stand on facts the check already holds.
export type Season = { prev_best: number; prev_worst: number; avg: number; nights: number; danglers: number; rank_streak: number; last_here: string | null; ever_here: boolean };
export function seasonOf(days: { gm: string; date: string; points: number }[], tonight: string): Map<string, Season> {
  const dates = [...new Set(days.map((d) => d.date))].filter((d) => d <= tonight).sort();
  const gms = [...new Set(days.map((d) => d.gm))];
  const pts = new Map(days.map((d) => [`${d.gm}|${d.date}`, d.points]));
  const total = new Map(gms.map((g) => [g, 0]));
  const rankOn = new Map<string, Map<string, number>>();
  const danglers = new Map(gms.map((g) => [g, 0]));
  for (const date of dates) {
    for (const g of gms) total.set(g, total.get(g)! + (pts.get(`${g}|${date}`) ?? 0));
    const order = [...gms].sort((a, b) => total.get(b)! - total.get(a)!);
    rankOn.set(date, new Map(order.map((g, i) => [g, i + 1])));
    const played = gms.filter((g) => pts.has(`${g}|${date}`));
    const top = [...played].sort((a, b) => pts.get(`${b}|${date}`)! - pts.get(`${a}|${date}`)!)[0];
    if (top && pts.get(`${top}|${date}`)! > 0) danglers.set(top, danglers.get(top)! + 1);
  }
  const out = new Map<string, Season>();
  for (const g of gms) {
    const before = dates.filter((d) => d < tonight && pts.has(`${g}|${d}`)).map((d) => pts.get(`${g}|${d}`)!);
    const now = rankOn.get(tonight)?.get(g) ?? 0;
    let streak = 0;
    for (let i = dates.length - 1; i >= 0 && rankOn.get(dates[i])?.get(g) === now; i--) streak++;
    // the last night before this run that they stood here or higher
    const earlier = dates.slice(0, Math.max(0, dates.length - streak)).filter((d) => (rankOn.get(d)?.get(g) ?? 99) <= now);
    out.set(g, {
      prev_best: before.length ? Math.max(...before) : 0, prev_worst: before.length ? Math.min(...before) : 0,
      avg: before.length ? before.reduce((a, b) => a + b, 0) / before.length : 0, nights: before.length + (pts.has(`${g}|${tonight}`) ? 1 : 0),
      danglers: danglers.get(g)!, rank_streak: streak, last_here: earlier.at(-1) ?? null, ever_here: earlier.length > 0,
    });
  }
  return out;
}
const DAY = (iso: string) => { const [, m, d] = iso.split('-').map(Number); return `${d} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1]}`; };

export function buildBeats(input: {
  rows: NightRow[]; starters: Starter[]; bench: BenchMiss[]; week: { gm: string; points: number }[]; news: NewsItem[];
  next?: { label: string; games: number; short: { gm: string; can: number; of: number }[] } | null; bonus?: { gm: string; coins: number } | null;
  pointsTable: boolean; season?: Map<string, Season>; night?: string;
}): Beat[] {
  const sea = input.season ?? new Map<string, Season>();
  const out: Beat[] = [];
  const rows = [...input.rows].sort((a, b) => a.now - b.now);
  const before = [...rows].sort((a, b) => (b.points - b.tonight) - (a.points - a.tonight));
  const was = new Map(before.map((r, i) => [r.gm, i + 1]));
  const byNow = new Map(rows.map((r) => [r.now, r]));
  const last = rows.length;
  const tops = (gm: string, k = 2) => input.starters.filter((s) => s.gm === gm && s.fpts > 0).sort((a, b) => b.fpts - a.fpts).slice(0, k);
  const said = (s: Starter) => `${s.player} ${n1(s.fpts)}${s.line && s.line !== 'no points' ? ` (${s.line})` : ''}`;

  // the night's best and worst scores
  const night = [...rows].sort((a, b) => b.tonight - a.tonight);
  const hi = night[0], lo = night.at(-1);
  if (hi) {
    const t = tops(hi.gm);
    out.push(beat('best_night', 6 + Math.max(0, hi.tonight - (night[1]?.tonight ?? 0)) / 3,
      `${hi.gm} had the best night in the league, ${n1(hi.tonight)} points${night[1] ? ` (next best: ${night[1].gm} ${n1(night[1].tonight)})` : ''}${t.length ? `, led by ${list(t.map(said))}` : ''}${input.bonus?.gm === hi.gm ? `; that's the Dangler of the Day, ${input.bonus.coins} coins` : ''}`,
      [hi.gm, ...(night[1] ? [night[1].gm] : [])], t.map((s) => s.player)));
    const h = sea.get(hi.gm);
    if (h) {
      const angle = [
        h.nights > 3 && hi.tonight > h.prev_best ? `${hi.gm}'s best night of the season (the old best was ${n1(h.prev_best)})` : '',
        h.danglers > 1 && h.danglers >= Math.max(...[...sea.values()].map((x) => x.danglers)) ? `the most Danglers in the league, ${h.danglers}` : h.danglers === 1 && h.nights > 5 ? `${hi.gm}'s first Dangler of the season` : '',
        hi.now >= last - 1 && last > 3 ? `and ${hi.gm} is still ${ORD(hi.now)}${hi.now === last ? ', dead last' : ''}` : '',
      ].filter(Boolean);
      if (angle.length) out[out.length - 1] = beat('best_night', out.at(-1)!.weight + angle.length, `${out.at(-1)!.text}: ${angle.join('; ')}`, out.at(-1)!.gms, out.at(-1)!.players);
    }
  }
  if (lo && lo !== hi && night.length > 2) {
    const h = sea.get(lo.gm);
    const angle = [
      lo.tonight < 0 ? 'negative: an empty lineup would have scored more' : '',
      h && h.nights > 3 && lo.tonight < h.prev_worst ? `${lo.gm}'s worst night of the season` : h && h.avg > 0 && lo.tonight < h.avg / 3 ? `under ${fractionUnder(lo.tonight / h.avg)} of ${lo.gm}'s usual night (${n1(h.avg)})` : '',
      lo.now === 1 ? 'from the team in first place' : '',
    ].filter(Boolean);
    out.push(beat('worst_night', 2.5 + (lo.now === 1 ? 1.5 : 0) + (lo.tonight <= 1 ? 1 : 0) + angle.length * 0.8,
      `${lo.gm} had the quietest night: ${n1(lo.tonight)} points, the fewest in the league${angle.length ? `; ${angle.join('; ')}` : ''}`, [lo.gm]));
  }

  // the best single player on anyone's ice, when it isn't already the best night's own story
  const star = [...input.starters].sort((a, b) => b.fpts - a.fpts)[0];
  if (star && !(hi && tops(hi.gm).some((s) => s.player === star.player))) {
    out.push(beat('star', 3 + star.fpts / 4, `${star.player} was the best starter in the league: ${n1(star.fpts)} points (${star.line}) for ${star.gm}`, [star.gm], [star.player]));
  }
  // a starter who cost his GM points
  const dud = [...input.starters].sort((a, b) => a.fpts - b.fpts)[0];
  if (dud && dud.fpts < 0) {
    out.push(beat('dud', 1.5 + Math.abs(dud.fpts), `${dud.player} went negative for ${dud.gm}: ${n1(dud.fpts)} points (${dud.line})`, [dud.gm], [dud.player]));
  }

  if (input.pointsTable) {
    // every pass, with where they were and where they are now
    for (const r of rows) {
      const w = was.get(r.gm) ?? r.now;
      if (w <= r.now) continue;
      const passed = rows.filter((o) => (was.get(o.gm) ?? o.now) < w && o.now > r.now).map((o) => o.gm);
      const ahead = byNow.get(r.now - 1), behind = byNow.get(r.now + 1);
      const h = sea.get(r.gm);
      // a climb back to somewhere they were last week is no news; a month away, or never, is
      const away = h?.last_here ? (Date.parse(input.night ?? h.last_here) - Date.parse(h.last_here)) / 86400000 : 0;
      const first = h && h.nights > 5 ? (!h.ever_here ? `, the first time ${r.gm} has been this high all season` : h.last_here && away >= 14 ? `, the first time ${r.gm} has been this high since ${DAY(h.last_here)}` : '') : '';
      out.push(beat('climb', 7 + (w - r.now - 1) + (first ? 1 : 0),
        `${r.gm} passed ${list(passed)} and moved from ${ORD(w)} to ${ORD(r.now)}${r.now === 1 ? ', into first place' : ''}${first}` +
          (behind && passed.includes(behind.gm) ? `; ${behind.gm} is now ${n1(r.points - behind.points)} behind` : '') +
          (ahead ? `; ${r.gm} is ${n1(ahead.points - r.points)} behind ${ahead.gm} (${ORD(ahead.now)})` : ''),
        [r.gm, ...passed, ...(ahead ? [ahead.gm] : [])]));
    }
    // each gap that moved, between a team and the one just ahead of it, told the way it went
    for (const r of rows) {
      const ahead = byNow.get(r.now - 1);
      if (!ahead) continue;
      const gb = r1((ahead.points - ahead.tonight) - (r.points - r.tonight)), ga = r1(ahead.points - r.points);
      // they passed each other, or this team climbed tonight: the climb tells it, with the gap it's left with
      if (gb < 0 || (was.get(r.gm) ?? r.now) > r.now) continue;
      const d = r1(gb - ga), close = ga <= 3 ? 3 : ga <= 8 ? 1.5 : 0, edge = ahead.now === 1 ? 1.5 : r.now === last ? 1 : 0;
      const top = ahead.now === 1, basement = r.now === last;
      const told = d > 0
        ? (top ? `${r.gm} (${ORD(r.now)}) cut ${ahead.gm}'s lead at the top` : `${r.gm} (${ORD(r.now)}${basement ? ', last' : ''}) closed the gap to ${ahead.gm} (${ORD(ahead.now)})`)
        : (top ? `${ahead.gm}'s lead at the top over ${r.gm} (${ORD(r.now)})` : `${ahead.gm}'s (${ORD(ahead.now)}) gap over ${r.gm} (${ORD(r.now)}${basement ? ', last' : ''})`);
      const lead = sea.get(ahead.gm);
      // the leader pulling away on a night below his own average: the best chirp in the table
      const coast = top && d < 0 && lead && lead.nights > 5 && ahead.tonight < lead.avg ? `, on a below-average night for ${ahead.gm} (${n1(ahead.tonight)} against a usual ${n1(lead.avg)})` : '';
      const reign = top && lead && lead.rank_streak >= 5 ? `; ${ahead.gm} has been first for ${lead.rank_streak} straight nights` : '';
      if (Math.abs(d) >= 0.5) {
        out.push(beat('gap', 2 + Math.abs(d) / 3 + close + edge + (coast ? 1.5 : 0) + (reign ? 0.5 : 0),
          (d > 0 ? `${told} from ${n1(gb)} to ${n1(ga)}, by ${n1(d)}` : `${told} grew from ${n1(gb)} to ${n1(ga)}, by ${n1(-d)}${coast}`) + reign,
          [r.gm, ahead.gm], [], d > 0 ? 'closed' : 'grew'));
      } else if (ga <= 3) {
        out.push(beat('gap', 2 + close, `${r.gm} is still only ${n1(ga)} behind ${ahead.gm} (${ORD(ahead.now)})`, [r.gm, ahead.gm]));
      }
    }
    if (!rows.some((r) => (was.get(r.gm) ?? r.now) !== r.now)) out.push(beat('no_moves', 0.5, 'Nobody changed places in the table', []));
    // a long stay in the basement
    const cellar = byNow.get(last), cs = cellar ? sea.get(cellar.gm) : null;
    if (cellar && cs && cs.rank_streak >= 5) out.push(beat('basement', 2 + Math.min(cs.rank_streak, 30) / 10, `${cellar.gm} is last for the ${ORD(cs.rank_streak)} straight night`, [cellar.gm]));
  }

  // points left on a bench, where the bench player could have taken that starter's slot
  for (const b of input.bench.slice(0, 2)) {
    if (!b.gm || !b.player || !b.over) continue;
    out.push(beat('bench', 3 + b.cost / 2, `${b.gm} left ${b.player} on the bench for ${n1(b.fpts)} points while ${b.over} scored ${n1(b.over_fpts)} in a slot he could have filled: ${n1(b.cost)} points lost`, [b.gm], [b.player, b.over]));
  }
  // the week's form, when it's lopsided
  const wk = [...input.week].sort((a, b) => b.points - a.points);
  if (wk.length > 2 && wk[0].points - wk[1].points >= 8) out.push(beat('week', 2.5, `${wk[0].gm} has the most points over the last 7 days, ${n1(wk[0].points)}, ${n1(wk[0].points - wk[1].points)} more than anyone else`, [wk[0].gm]));
  if (wk.length > 2 && wk.at(-2)!.points - wk.at(-1)!.points >= 8) out.push(beat('week', 2, `${wk.at(-1)!.gm} has the fewest points over the last 7 days, ${n1(wk.at(-1)!.points)}`, [wk.at(-1)!.gm]));

  // the NHL's news about the league's own players, each as it stands
  for (const a of input.news.slice(0, 3)) {
    const ps = a.players.slice(0, 2);
    if (!ps.length) continue;
    out.push(beat('news', 2.5 + (ps.some((p) => p.status_now !== 'healthy') ? 1 : 0),
      `NHL news: "${a.headline}". ${ps.map((p) => `${p.player} is on ${p.on_team_of}'s team; last night: ${p.last_night}; status now: ${p.status_now}`).join('. ')}`,
      ps.map((p) => p.on_team_of), ps.map((p) => p.player)));
  }
  // the next slate, only when a team can't fill its lineup and the rest can
  const nx = input.next;
  if (nx && nx.games > 4 && nx.short.length && nx.short.length <= 3) {
    out.push(beat('next', 1.5 + nx.short.length * 0.3, `${nx.label}: ${nx.games} NHL games, and ${list(nx.short.map((s) => `${s.gm} can only dress ${s.can} of ${s.of} starters`))}`, nx.short.map((s) => s.gm)));
  }
  return out.sort((a, b) => b.weight - a.weight);
}

// the night's date, which the post may give ("Monday the 17th")
export function dateBeat(day: string): Beat {
  const [y, m, d] = day.split('-').map(Number);
  return { kind: 'date', weight: 0, text: day, gms: [], players: [], nums: [String(y), String(m), String(d)] };
}

// every team's night and season total, one line each: the post may give any GM's own score or total beside their name
export function scoreBeats(rows: NightRow[]): Beat[] {
  return rows.map((r) => beat('score', 0, `${r.gm}: ${n1(r.tonight)} tonight, ${n1(r.points)} for the season, ${ORD(r.now)}`, [r.gm]));
}

// the stories the wrap tells: the best night always, then the heaviest, at most `k`
export function pickBeats(all: Beat[], k = 6): Beat[] {
  const best = all.find((b) => b.kind === 'best_night');
  // a night is more than its gaps: at most three of them, so the bench call, the egg and the basement get told
  let gaps = 0;
  const rest = all.filter((b) => b !== best && b.kind !== 'no_moves' && (b.kind !== 'gap' || ++gaps <= 3));
  return [...(best ? [best] : []), ...rest].slice(0, k).sort((a, b) => b.weight - a.weight);
}

const WORDS: Record<string, string> = { zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12', first: '1', second: '2', third: '3', fourth: '4', fifth: '5', sixth: '6', seventh: '7', eighth: '8', ninth: '9', tenth: '10' };
const wordsToDigits = (s: string) => s.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\b/gi, (w) => WORDS[w.toLowerCase()]);
// small counts read as words ("one night", "two goals") and 0 are never a story's number
const FREE = new Set(['0', '1', '2']);
const CLOSE = /\b(clos(e|ed|es|ing)|cut|cuts|trim(med|s)?|shr[ai]nk|shrunk|narrow(ed|s)?|chipp?(ed)?|sliced?|shav(ed|es?)|ate into|reel(ed)? in)\b/i;
const GREW = /\b(gr[eo]w(n|s)?|widen(ed|s)?|stretch(ed|es)?|extend(ed|s)?|pull(ed)? away|built|padd?(ed)?|grows)\b/i;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// the post held to its stories. `people` names each GM and their team; `roster` is every player on a league roster
// who holds a role tonight, so a line can't hand it to someone else (the 4 December wrap opened "Jason slept on the lead
// for 48 nights straight then watched it shrink by 17": the lead and the 48 nights were Terry's, the 17 was Jason's night)
const LEADS = /\b((his|her|their) lead\b|on the lead\b|(sits?|sitting|stays?|still|remains?|parked) (in )?first\b|on top\b|in first\b|first place\b|top spot\b|atop\b|nights? (straight )?(on top|in first|at the top|first))/i;
const LASTS = /\b((sits?|sitting|stays?|still|remains?|parked|plants?|stuck) (dead )?(in )?last\b|in the (basement|cellar)\b|last place\b|straight nights? (in )?last)/i;
// asleep on a night they topped the league (the 10 December wrap: "Jason naps his way to 33", the night's best score)
const COAST = /\b(naps?|napp(ing|ed)|coast(s|ed|ing)?|sleeps?|sleeping|slept|asleep|snooz\w*|phones? (it )?in|phoned (it )?in|mails? it in|mailed it in)\b/i;
// the smallest plain fraction a night stays under: 0.8 against a usual 15.9 is under a tenth, not "barely a third" (the
// 11 December wrap)
export function fractionUnder(r: number) {
  return r < 0.1 ? 'a tenth' : r < 0.2 ? 'a fifth' : r < 0.25 ? 'a quarter' : 'a third';
}
// a fraction in the wrap is one a story gives, said the way the story says it: "under a third" can't become "about a third"
const FRACTION = /\b(?:(barely|about|roughly|nearly|almost|around|just|close to|only|under|less than|not even|below)\s+)?(a|one)[- ](third|quarter|fifth|tenth)\b/gi;
const NEAR = /^(barely|about|roughly|nearly|almost|around|just|close to|only)$/i;
const TOPNIGHT = /(?<!(second|third|fourth|\d+(st|nd|rd|th)?)[- ])\b(the dangler|dangler of the (day|night)|league[- ]high|night'?s high|top night|best night in the league|highest (score|total) of the night)\b/i;
export function beatsCheck(beats: Beat[], people: { gm: string; team: string }[], roster: string[], table: { gm: string; now: number }[] = []) {
  const allowed = new Set(beats.flatMap((b) => b.nums));
  const rounded = new Set([...allowed].map((n) => String(Math.round(Number(n)))));
  const named = new Set(beats.flatMap((b) => b.players).flatMap((p) => [p, p.split(/\s+/).slice(1).join(' ')]).map((s) => s.toLowerCase()).filter(Boolean));
  const gmRe = people.map((p) => ({ gm: p.gm, re: new RegExp(`(^|[^\\p{L}])(${esc(p.gm.split(/\s+/)[0])}|${esc(p.team)})(?![\\p{L}])`, 'iu') }));
  // a roster player is named by his full name or his last name, capitalised as a name is
  const players = roster.map((full) => {
    const lastName = full.split(/\s+/).slice(1).join(' ');
    return { full, re: new RegExp(`(^|[^\\p{L}])(${esc(full)}|${esc(lastName)})(?![\\p{L}])`, 'u') };
  }).filter((p) => p.full.includes(' '));
  return (body: string): string | null => {
    for (const m of body.matchAll(FRACTION)) {
      const frac = `a ${m[3].toLowerCase()}`;
      const home = beats.find((b) => b.text.includes(`under ${frac}`) || b.text.includes(frac));
      if (!home) return `it says ${m[0].trim()}, which none of the stories has`;
      if (home.text.includes(`under ${frac}`) && m[1] && NEAR.test(m[1])) return `it says ${m[0].trim()}, and the story says under ${frac}`;
    }
    // a fraction is not a number: "a third" is not 3
    const text = wordsToDigits(body.replace(/@/g, '').replace(FRACTION, (x) => x.replace(/\b(third|quarter|fifth|tenth)\b/i, 'part')));
    for (const n of numsOf(text)) {
      if (FREE.has(n) || allowed.has(n) || (!n.includes('.') && rounded.has(n))) continue;
      return `it says ${n}, which none of the stories has`;
    }
    // each clause on its own: "Jason cut Terry's lead to 47.6, while Todd posted 20.7" is two stories in one sentence
    // a clause that names nobody is still about whoever its sentence was on ("@Trystan logs night eleven in last place
    // while the 1.8-point cushion above him got thicker", 29 November: the 1.8 was Darin's gap to Panagiotis); a full
    // stop or a semicolon starts a new thought
    for (const thought of text.split(/(?<=[.!?])\s+|\n+|[;:]\s*/)) {
     let before: string[] = [];
     for (const clause of thought.split(/[,–]\s*|\s+(?=(?:while|whereas|meanwhile|but|as)\b)/i)) {
      const nums = numsOf(clause).filter((n) => !FREE.has(n));
      const own = gmRe.filter((g) => g.re.test(clause)).map((g) => g.gm);
      const gms = own.length ? own : before;
      if (own.length) before = own;
      for (const n of nums) {
        const homes = beats.filter((b) => b.nums.includes(n) || (!n.includes('.') && b.nums.some((x) => String(Math.round(Number(x))) === n)));
        if (!homes.length || !gms.length) continue;
        // a gap or a pass is between the GMs it names, and nobody else in the clause (the 16 November wrap: "Todd's
        // 5-point night trimmed Jason's gap by 3.3", the 3.3 was Todd's gap to Patrick); any other number belongs to
        // at least one GM the clause names
        const fits = homes.some((b) => !b.gms.length || (b.kind === 'gap' || b.kind === 'climb' ? gms.every((g) => b.gms.includes(g)) : gms.some((g) => b.gms.includes(g))));
        if (!fits) return `it puts ${n} beside ${gms.join(' and ')}, but ${n} is from ${[...new Set(homes.flatMap((b) => b.gms))].join(' and ')}'s story`;
        // a gap told the wrong way: grew called closed, or closed called grew
        const dirs = new Set(homes.map((b) => b.dir).filter(Boolean));
        if (dirs.size === 1) {
          const dir = [...dirs][0];
          if (dir === 'grew' && CLOSE.test(clause) && !GREW.test(clause)) return `it says a gap closed with ${n}, and that gap grew`;
          if (dir === 'closed' && GREW.test(clause) && !CLOSE.test(clause)) return `it says a gap grew with ${n}, and that gap closed`;
        }
      }
     }
    }
    // a role told about one GM alone is that GM's: the lead, last place, the night's best score
    if (table.length) {
      const first = table.filter((r) => r.now === 1).map((r) => r.gm), lastAt = Math.max(...table.map((r) => r.now));
      const last = table.filter((r) => r.now === lastAt).map((r) => r.gm);
      const top = beats.find((b) => b.kind === 'best_night')?.gms ?? [];
      for (const thought of text.split(/(?<=[.!?])\s+|\n+|[;:]\s*|,\s*(?=(?:while|but|and)\b)|\s+(?=(?:while|whereas|as the rest|as everyone)\b)/)) {
        const gms = gmRe.filter((g) => g.re.test(thought)).map((g) => g.gm);
        // the coast is told of whoever the thought opens on, up to the next GM it names ("Jason naps his way to 33 and
        // still stretches the lead on Terry")
        const at = (g: string) => thought.search(gmRe.find((x) => x.gm === g)!.re);
        const lead = [...gms].sort((a, b) => at(a) - at(b));
        // unless the stories say it was a below-average night for them anyway (a quiet slate, 2 December)
        if (lead.length && top.includes(lead[0]) && !beats.some((b) => b.text.includes(`below-average night for ${lead[0]}`))) {
          const upTo = lead.length > 1 ? thought.slice(0, at(lead[1])) : thought;
          if (COAST.test(upTo)) return `it says ${lead[0]} coasted, and ${lead[0]} had the night's best score`;
        }
        if (gms.length !== 1) continue;
        const [g] = gms;
        if (LEADS.test(thought) && !first.includes(g)) return `it gives ${g} the lead, and ${first.join(' and ')} is first`;
        if (LASTS.test(thought) && !last.includes(g)) return `it puts ${g} in last, and ${last.join(' and ')} is last`;
        if (top.length && TOPNIGHT.test(thought) && !top.includes(g)) return `it gives ${g} the night's best score, and that was ${top.join(' and ')}`;
      }
    }
    for (const p of players) {
      const m = body.match(p.re);
      if (m && !named.has(m[2].toLowerCase())) return `it names ${p.full}, who isn't in any of tonight's stories`;
    }
    return null;
  };
}

// the wrap without the model: the stories as they are
export function plainWrap(head: string, beats: Beat[]) {
  const best = beats.filter((b) => b.kind === 'best_night');
  return [head, ...[...best, ...beats.filter((b) => b.kind !== 'best_night')].slice(0, 4).map((b) => `${b.text}.`)].join(' ');
}
