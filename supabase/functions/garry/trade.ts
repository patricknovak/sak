// A trade as a keeper league weighs it (30 December 2026). Kept apart from index.ts, with no imports, so the node tests
// can load it.
//
// On 28 December Panagiotis asked what to do with Todd's offer (Raymond, Clarke, Zibanejad and two 2027-28 picks for
// Eichel, Makar and two later picks). Garry said reject it because Makar and Eichel carry his points, three times, and
// when Todd said "Garry still thinks you're playing for this season... it's about the picks for next season" he had
// nothing, because nothing he was given went past this season's points. SaK keeps six players a year and the team's top
// scorer can't be one of them, so a deal is two questions: what it does to the rest of this season, and what it does
// to the six you keep and the picks you draft with. This works out both, from the numbers, and the model only tells it.

export type DeskPlayer = { id: number; name: string; pos: string; elig?: string[]; club: string | null; birth: string | null; proj: number; proj_gp: number; fpts: number; gp: number; injury: string | null };
export type DeskPick = { id: number; season: string; round: number; original: number };
export type DeskItem = { from: number; player?: number | null; pick?: number | null; coins?: number | null; pickups?: number | null };
export type DeskTrade = { id: number; status: string; from: number; to: number; created: string; items: DeskItem[] };
export type DeskInput = {
  trades: DeskTrade[];
  players: Map<number, DeskPlayer>;
  picks: Map<number, DeskPick>;
  rosters: Map<number, number[]>;          // team -> player ids on it now (IR included)
  gm: (team: number) => string;
  rank: (team: number) => number | null;   // where the team stands now
  teams: number;
  keepers: number;                         // how many a team keeps
  topScorerRule: boolean;
  today: string;                           // YYYY-MM-DD, Eastern
  seasonEnd?: string;                      // the regular season's last day, for games left
  slots?: Record<string, number>;          // the starting spots (SaK: C 2, LW 2, RW 2, D 3, Util 1, G 2)
  rosterMax?: number;                      // how many a roster holds off IR; unknown means it's full now
};

const f1 = (x: number) => (Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/, '');
const ORD = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

// age on 1 October of the season a keeper is kept for: what matters is how old he'll be next year
export function ageNextSeason(birth: string | null, today: string): number | null {
  if (!birth) return null;
  const [y, m] = today.split('-').map(Number);
  const next = new Date(Date.UTC(m >= 7 ? y + 1 : y, 9, 1));
  const b = new Date(`${birth}T00:00:00Z`);
  let a = next.getUTCFullYear() - b.getUTCFullYear();
  if (next.getUTCMonth() < b.getUTCMonth() || (next.getUTCMonth() === b.getUTCMonth() && next.getUTCDate() < b.getUTCDate())) a--;
  return a;
}

// next season as a keeper is worth it: this season's projection a game over 82 games, bent by age (young players still
// climbing, thirty-somethings sliding), the plain rule of thumb and never more than that. A game rate this season beats
// the preseason projection once he has played a third of a season.
export function nextSeason(p: DeskPlayer, today: string): number {
  const projRate = p.proj_gp > 0 ? p.proj / p.proj_gp : 0;
  const played = p.gp > 0 ? p.fpts / p.gp : projRate;
  const w = Math.min(1, p.gp / 27);
  const rate = projRate * (1 - w) + played * w;
  const age = ageNextSeason(p.birth, today) ?? 27;
  const bend = age <= 22 ? 1.08 : age <= 24 ? 1.04 : age <= 29 ? 1 : age <= 31 ? 0.96 : age <= 33 ? 0.9 : 0.82;
  return rate * 78 * bend;
}

// the rest of this season: his game rate over the games his club has left
export function restOfSeason(p: DeskPlayer, today: string, seasonEnd = ''): number {
  const projRate = p.proj_gp > 0 ? p.proj / p.proj_gp : 0;
  const played = p.gp > 0 ? p.fpts / p.gp : projRate;
  const w = Math.min(1, p.gp / 27);
  const rate = projRate * (1 - w) + played * w;
  const left = seasonEnd ? Math.max(0, (Date.parse(`${seasonEnd}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000) * (82 / 190) : Math.max(0, 82 - p.gp);
  return rate * Math.min(Math.max(0, 82 - p.gp), Math.round(left));
}

// the six a team would keep if keepers were picked today: best next-season value, at most two goalies, and not its top
// scorer when the rule is on (the one with the most points this season, as far as anyone can tell today)
export function keeperSet(ids: number[], players: Map<number, DeskPlayer>, n: number, topScorerRule: boolean, today: string) {
  const ps = ids.map((id) => players.get(id)).filter((p): p is DeskPlayer => !!p);
  const top = topScorerRule ? [...ps].sort((a, b) => b.fpts - a.fpts || a.id - b.id)[0] ?? null : null;
  const out: DeskPlayer[] = [];
  let g = 0;
  for (const p of [...ps].sort((a, b) => nextSeason(b, today) - nextSeason(a, today))) {
    if (out.length >= n) break;
    if (top && p.id === top.id) continue;
    if (p.pos === 'G') { if (g >= 2) continue; g++; }
    out.push(p);
  }
  return { keep: out, top, value: out.reduce((s, p) => s + nextSeason(p, today), 0) };
}

// only who starts scores: the rest of the season as the best lineup a roster can put out, spot by spot (a player fills
// his own positions, any skater the Util). Three good players for two great ones can be more points on paper and fewer
// in the lineup.
const START: Record<string, number> = { C: 2, LW: 2, RW: 2, D: 3, Util: 1, G: 2 };
export function lineupValue(ids: number[], i: DeskInput) {
  const slots = { ...(i.slots ?? START) };
  delete slots.BN; delete slots.IR;
  const ps = ids.map((id) => i.players.get(id)).filter((p): p is DeskPlayer => !!p && !/^(out|injured reserve|ir)/i.test(p.injury ?? ''))
    .map((p) => ({ p, v: restOfSeason(p, i.today, i.seasonEnd) })).sort((a, b) => b.v - a.v);
  const open = { ...slots };
  let total = 0;
  for (const { p, v } of ps) {
    const can = [...new Set([p.pos, ...(p.elig ?? [])])].filter((s) => (open[s] ?? 0) > 0);
    const spot = can[0] ?? (p.pos !== 'G' && (open.Util ?? 0) > 0 ? 'Util' : null);
    if (!spot) continue;
    open[spot]--; total += v;
  }
  return total;
}

export function pickLine(k: DeskPick, i: DeskInput) {
  const r = i.rank(k.original);
  // the draft's first round comes after every team's keepers, so a round-1 pick is about the (keepers x teams + 1)th
  // player off the board; a worse team now usually picks earlier, which is the part nobody can promise
  const firstOverall = i.keepers * i.teams + (k.round - 1) * i.teams + 1;
  return `${k.season} round ${k.round} pick (${i.gm(k.original)}'s own${r ? `, ${i.gm(k.original)} ${ORD(r)} now` : ''}; with ${i.keepers} keepers a team it's somewhere around the ${ORD(firstOverall)} to ${ORD(firstOverall + i.teams - 1)} player taken)`;
}

function playerLine(p: DeskPlayer, i: DeskInput) {
  const age = ageNextSeason(p.birth, i.today);
  return `${p.name} (${p.pos}, ${p.club ?? 'no club'}${age != null ? `, ${age} next season` : ''}${p.injury ? `, ${p.injury}` : ''}): ${f1(p.fpts)} in ${p.gp} games this season, about ${f1(restOfSeason(p, i.today, i.seasonEnd))} more to come, about ${f1(nextSeason(p, i.today))} next season`;
}

// every open offer the asker (or a GM they name) is in, both seasons worked out for both sides
export function tradeDesk(i: DeskInput, who: number[]) {
  // a deal just done is read the same way, from the rosters as they were before it (30 December: Patrick asked about
  // Darin and Terry's trade an hour after it went through, and the answer had Terry giving up Draisaitl, whom he got)
  const open = i.trades.filter((t) => (t.status === 'proposed' || t.status === 'approved') && (who.includes(t.from) || who.includes(t.to)));
  return open.map((t) => {
    const done = t.status === 'approved';
    const sides = [t.from, t.to].map((team) => {
      const other = team === t.from ? t.to : t.from;
      const gives = t.items.filter((x) => x.from === team), gets = t.items.filter((x) => x.from === other);
      const pl = (xs: DeskItem[]) => xs.map((x) => (x.player ? i.players.get(x.player) : null)).filter((p): p is DeskPlayer => !!p);
      const pk = (xs: DeskItem[]) => xs.map((x) => (x.pick ? i.picks.get(x.pick) : null)).filter((k): k is DeskPick => !!k);
      const now = i.rosters.get(team) ?? [];
      const before = done ? [...now.filter((id) => !pl(gets).some((p) => p.id === id)), ...pl(gives).map((p) => p.id)] : now;
      const after = done ? now : [...before.filter((id) => !pl(gives).some((p) => p.id === id)), ...pl(gets).map((p) => p.id)];
      // coins and free-agent pickups go with a deal too, and are the sweetener as often as not
      const extras = (xs: DeskItem[]) => [
        ...xs.filter((x) => Number(x.coins) > 0).map((x) => `${x.coins} coins`),
        ...xs.filter((x) => Number(x.pickups) > 0).map((x) => `${x.pickups} free-agent pickup${Number(x.pickups) > 1 ? 's' : ''}`),
      ];
      const kb = keeperSet(before, i.players, i.keepers, i.topScorerRule, i.today);
      const ka = keeperSet(after, i.players, i.keepers, i.topScorerRule, i.today);
      const rest = (ps: DeskPlayer[]) => ps.reduce((s, p) => s + restOfSeason(p, i.today, i.seasonEnd), 0);
      // a full roster that takes in more than it sends drops its weakest to make room
      const extra = after.length - (i.rosterMax ?? before.length);
      const dropped = extra > 0 ? after.filter((id) => !pl(gets).some((p) => p.id === id)).map((id) => i.players.get(id)).filter((p): p is DeskPlayer => !!p)
        .sort((a, b) => restOfSeason(a, i.today, i.seasonEnd) - restOfSeason(b, i.today, i.seasonEnd)).slice(0, extra) : [];
      const kept = after.filter((id) => !dropped.some((p) => p.id === id));
      const lb = lineupValue(before, i), la = lineupValue(kept, i);
      const notes: string[] = [];
      for (const p of pl(gives)) if (kb.top?.id === p.id) notes.push(`${p.name} is ${i.gm(team)}'s top scorer today, so under the top-scorer rule ${i.gm(team)} couldn't keep him next season anyway`);
      for (const p of pl(gets)) if (ka.top?.id === p.id) notes.push(`${p.name} would be ${i.gm(team)}'s top scorer after the deal, so he couldn't be one of ${i.gm(team)}'s keepers either`);
      const stays = (p: DeskPlayer) => ka.keep.some((k) => k.id === p.id);
      return {
        gm: i.gm(team),
        gives: [...pl(gives).map((p) => playerLine(p, i)), ...pk(gives).map((k) => pickLine(k, i)), ...extras(gives)],
        gets: [...pl(gets).map((p) => playerLine(p, i)), ...pk(gets).map((k) => pickLine(k, i)), ...extras(gets)],
        rest_of_this_season: `the players ${i.gm(team)} gets are worth about ${f1(rest(pl(gets)))} more points, the ones going about ${f1(rest(pl(gives)))}; in ${i.gm(team)}'s best lineup that's about ${f1(la - lb).replace(/^(?!-)/, '+')} the rest of the way${dropped.length ? `, after dropping ${dropped.map((p) => p.name).join(' and ')} to make room` : ''}`,
        keepers_if_picked_today: { before: kb.keep.map((p) => p.name), after: ka.keep.map((p) => p.name), next_season_value: `${f1(kb.value)} before, ${f1(ka.value)} after (${ka.value - kb.value >= 0 ? '+' : ''}${f1(ka.value - kb.value)})` },
        players_coming_in_worth_keeping: pl(gets).filter(stays).map((p) => p.name),
        picks: `gives ${pk(gives).length}, gets ${pk(gets).length}`,
        ...(notes.length ? { the_top_scorer_rule: notes } : {}),
      };
    });
    return { offer: done ? `${i.gm(t.from)} and ${i.gm(t.to)} made this trade on ${t.created.slice(0, 10)}; it's done, and the rosters now are the "after"`
      : `${i.gm(t.from)} offered ${i.gm(t.to)} on ${t.created.slice(0, 10)} (still open)`, sides };
  });
}

// how he talks about a trade, once the desk is in front of him
export const TRADE_TALK = [
  'This is a keeper league: a trade is two questions, the rest of this season and the keepers and picks for next. Give both, from the trade desk, and say which one the deal is really about.',
  'A side that loses this season and wins next (or the other way) is a real choice, not a bad deal: say who it suits (a team chasing the title, a team building for next year) and where the GM asking stands.',
  'Picks are guesses: a pick is worth roughly the player taken in that range, and a team that finishes lower usually picks earlier. Never promise what a pick turns into.',
  'Use the top-scorer rule notes when there are any: a player his team can\'t keep anyway is worth only this season to them.',
  'Numbers come from the desk exactly as written ("about" stays "about"); never work out a new one.',
  'Who gave what is in each side\'s gives and gets: a player in a GM\'s gets is one he took on, never one he gave up.',
];
