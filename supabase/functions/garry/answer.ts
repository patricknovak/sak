// Garry's question answering. Works out what a GM is asking, pulls the real numbers, and answers with
// a bit of sass plus a pointer to where in the site to go ("👉 #/team"). The chat turns those into links.
// deno-lint-ignore-file no-explicit-any
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { etDate } from '../_shared/nhl.ts';
import { forecastFromTonight, forecastTeam, winChance, type FPlayer } from '../_shared/forecast.ts';
import { gamesOf, rosPerGame } from '../_shared/lineup.ts';
import type { Night } from './tonight.ts';

// the league-scoped reads from index.ts, plus the league's names for the wording
type Db = {
  from: (table: string) => ReturnType<SupabaseClient['from']>;
  rpc: (fn: string, args?: Record<string, unknown>) => ReturnType<SupabaseClient['rpc']>;
  brand: { bot: { name: string }; coin: { name: string }; booby: string; regular?: string; playoff?: string; trophy?: string }; league: { short_name: string };
  // tonight as the optimizer sees it (tonight.ts): the one source of lineup advice
  night?: (day: string) => Promise<Night>;
};
export interface Answer { text: string; topic: string; facts: Record<string, unknown> }

const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const f1 = (n: number) => (Math.round(Number(n) * 10) / 10).toFixed(1);
const money = (n: number) => '$' + (Math.round(n * 100) / 100).toLocaleString('en-CA', { maximumFractionDigits: 2 });
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const OUT = /^(out|ir|injured reserve|injured|suspension|suspended|long[- ]term)/i;
// surnames that are also everyday words: only count them with the first name
const COMMON = new Set(['power', 'point', 'king', 'price', 'hart', 'stone', 'young', 'white', 'brown', 'green', 'black', 'knight', 'love',
  'lake', 'hill', 'wood', 'rice', 'hope', 'best', 'next', 'free', 'fast', 'mark', 'goal', 'trade', 'deal', 'ward', 'bear', 'marsh', 'bunting',
  'little', 'strong', 'miller', 'foote', 'rielly', 'pick', 'more', 'hunt', 'blue', 'long', 'short', 'glass', 'snow', 'frost', 'day', 'star']);

// a stock opener and closer, for a league whose voice is without its model. He goes by the league's own name for him
const OPEN = (bot: string) => [
  `Oh, you want ${bot}’s help now?`, 'Great question. Shocking, coming from you.', 'Pull up a stool, bud.',
  `${bot}’s got you. This once.`, 'Took you long enough to ask.', 'Easy one. Pay attention.', 'Buckle up, rookie.',
  'I charge 5 coins for this, but fine.', 'Ask and ye shall be chirped.',
];
const CLOSE = (bot: string) => [
  'Now go do something about it.', 'You’re welcome, by the way.', `${bot} out. 🎤`, 'Don’t make me repeat myself.',
  'That’s free advice, which is exactly what your last trade offer was worth.', 'Now stop bugging me and set your lineup.',
];

// the season before this one ("2026-27" -> "2025-26"), for the keeper help
const prevSeason = (s: string) => { const y = Number(String(s).slice(0, 4)); return y ? `${y - 1}-${String(y).slice(2)}` : 'last season’s'; };

// the how-to answers, in the league's own rules (SaK's read exactly as they always did)
const help = (db: Db, league: any): Record<string, string> => ({
  lineup: 'Lineup tab (bottom menu): tap a player, then tap the slot he should go to. Players lock when their game starts. Or open ⚙️ Lineup tools: “Optimize today” sets the best lineup in one tap, and Auto-pilot (Day / Week / Season) does it for you every morning. Pin anyone you always want in (📌) or never want in (🚫). 👉 #/team',
  trade: 'Tap any team name to open their page, switch to “Scout & trade”, tick the players or picks you want, then Build trade and add what you’re sending. Picks are tradable up to two drafts ahead, and a deal can carry a Future Considerations line for terms you can’t settle today. The commish approves accepted deals. 👉 #/trades',
  pickup: `Players tab → “Available”, tap a player → ➕ Add (you’ll pick who to drop if you’re full). You get ${league?.max_acquisitions ?? 10} free pickups for the season and playoffs${Number(league?.playoff_bonus_acq) ? `, +${league.playoff_bonus_acq} more when the playoffs start` : ''}. ${Number(league?.extra_acq_fee) && league?.features?.money !== false ? `Extras cost ${money(Number(league.extra_acq_fee))} each.` : 'No paying for extras: trade another GM for their spares.'} 👉 #/players`,
  keeper: Number(league?.keepers ?? 6) > 0
    ? `More → Keepers: tick up to ${league?.keepers ?? 6} from your ${prevSeason(league?.season ?? '')} roster and hit Save before the deadline. ${league?.top_scorer_rule !== false ? `Your ${prevSeason(league?.season ?? '')} top scorer can’t be kept. ` : ''}Miss the deadline and the site keeps your top ${league?.keepers ?? 6} by points for you. 👉 #/keepers`
    : 'This league has no keepers: every player goes back into the draft each season. 👉 #/draft',
  draft: 'The Draft tab is the draft room: star players to build your queue, flip on Autodraft if you’ll be away, and practise first in the mock draft. Turn on phone alerts so you get buzzed when you’re on the clock. 👉 #/draft',
  bet: `Side Bets (More menu) → New bet: pick an opponent (or leave it open), terms, and ${db.brand.coin.name}${league?.features && league.features.money !== true ? '' : ' and/or real money'}. Head-to-head bets track your fantasy points automatically. 👉 #/bets`,
  alerts: `My Profile → Alerts → Turn on alerts. On iPhone add ${db.league.short_name} to your Home Screen first (Share → Add to Home Screen), open it from there, then turn alerts on. 👉 #/profile`,
  player: 'Tap any player anywhere for his full page: stats, where his points come from, game log, career, news and upcoming games. 👉 #/players',
  features: 'More → League Features lists everything the site does. Comment on any of it, suggest new features, and upvote the ideas you want most; the commish marks them planned, building or shipped. 👉 #/features?t=ideas',
  chat: `Trash Talk is the main room, each GM has a DM, and “Ask ${db.brand.bot.name}” is your private line to me. Say my name anywhere and I’ll show up.`,
  // how the league is won: its format (migrations 117, 118, 120, 121)
  format: (() => {
    const cats: string[] = league?.categories ?? [];
    const catList = cats.map((c) => c.toUpperCase()).join(', ');
    const spots = Number(league?.h2h_playoffs ?? 0);
    const playoffs = spots >= 2 ? ` The top ${spots} make a playoff bracket over the season’s last weeks, one week a round; a tie goes to the higher seed.` : '';
    if (league?.format === 'h2h') return cats.length
      ? `Head-to-head categories: one opponent a week (Monday to Sunday). Your starters’ totals go up against theirs in ${cats.length} categories (${catList}); win more of them to win the week. The table is wins, losses and ties.${playoffs} 👉 #/standings`
      : `Head-to-head: one opponent a week (Monday to Sunday), and whoever’s starters score more fantasy points wins the week. The table is wins, losses and ties, points for breaks ties.${playoffs} 👉 #/standings`;
    if (cats.length) return `Rotisserie in ${cats.length} categories (${catList}): every team is ranked in each one on its starters’ season totals. First in a category earns as many points as there are teams, last earns one; the most roto points wins. 👉 #/standings`;
    return `One season-long total: every fantasy point your starters score from opening night counts, the bench and IR never do, and the most points wins. 👉 #/standings`;
  })(),
});

async function base(db: Db) {
  const [{ data: league }, { data: teams }, { data: standings }, { data: playoffs }] = await Promise.all([
    db.from('league').select('*').single(),
    db.from('teams').select('id,name,gm_name,abbrev,auto_mode,keepers_submitted').eq('role', 'gm').order('id'),
    db.from('standings').select('*'),
    db.from('playoff_standings').select('*'),
  ]);
  // an open seat is called by its team, as in every post (index.ts base)
  const named = ((teams ?? []) as any[]).map((t) => (t.gm_name === 'Open seat' ? { ...t, gm_name: t.name } : t));
  return { league: league as any, teams: named, standings: (standings ?? []) as any[], playoffs: (playoffs ?? []) as any[] };
}

// the name list, kept ten minutes in a warm isolate: every chat reply looks names up (here and in index.ts's player
// cards), and the list is twenty pages of the same NHL players either way
type Named = { id: number; name: string; last_name: string | null; proj: number };
let names: { at: number; all: Named[] } | null = null;
async function nameList(db: Db): Promise<Named[]> {
  if (names && Date.now() - names.at < 600_000) return names.all;
  const all: Named[] = [];
  // page by id until empty: the API may cap each page below what we ask for
  for (let from = 0; from < 20000;) {
    const { data } = await db.from('players').select('id,name,last_name,proj').order('id').range(from, from + 999);
    if (!data?.length) break;
    all.push(...((data ?? []) as any[]));
    from += data.length;
  }
  if (all.length) names = { at: Date.now(), all };
  return all;
}

// the players a message names (full name, or a surname that isn't an everyday word), at most `max`
export async function findPlayers(db: Pick<Db, 'from'>, q: string, max = 2) {
  const all = await nameList(db as Db);
  const text = ' ' + norm(q).replace(/[^a-z' ]/g, ' ') + ' ';
  const full = all.filter((p) => p.name.length > 5 && text.includes(' ' + norm(p.name) + ' '));
  if (full.length) return full.slice(0, max).map((p) => p.id);
  // by last name alone: when two players share it (Cale and Taylor Makar), the better one is who they mean
  const best = new Map<string, (typeof all)[number]>();
  for (const p of all) {
    if (!p.last_name || p.last_name.length < 4 || COMMON.has(norm(p.last_name)) || !text.includes(' ' + norm(p.last_name) + ' ')) continue;
    const k = norm(p.last_name);
    if (!best.has(k) || Number(p.proj) > Number(best.get(k)!.proj)) best.set(k, p);
  }
  return [...best.values()].slice(0, max).map((p) => p.id);
}

// plain: just the facts and the link, no greeting or sign-off (the chat engine writes its own words around them)
// a head-to-head points matchup's chance for one side, as the site's matchup card shows it (_shared/forecast.ts): the
// points on the board plus the rest of the week played out with each roster; null when nothing can be worked out
async function matchupChance(db: Db, league: any, m: any, side: number): Promise<number | null> {
  if (m.away_team == null || m.status === 'final' || league.categories?.length) return null;
  const today = String((await db.rpc('today_et')).data ?? etDate(new Date()));
  const teamsIn = [m.home_team, m.away_team];
  const { data: rows } = await db.from('rosters').select('team_id,player_id,slot').in('team_id', teamsIn).neq('slot', 'IR');
  const ids = [...new Set(((rows ?? []) as any[]).map((r) => r.player_id))];
  if (!ids.length) return null;
  const [{ data: ps }, { data: ss }, { data: gs }] = await Promise.all([
    db.from('players').select('id,pos,elig,proj,proj_gp,nhl_team,injury_status').in('id', ids),
    db.from('player_season').select('player_id,gp,fpts').in('player_id', ids),
    db.from('games').select('id,date,home,away,state').gte('date', m.status === 'upcoming' ? m.starts : today).lte('date', m.ends),
  ]);
  const season = new Map(((ss ?? []) as any[]).map((x) => [x.player_id, x]));
  const players = new Map(((ps ?? []) as any[]).map((p) => {
    const s = season.get(p.id), pg = p.proj_gp == null ? null : Number(p.proj_gp);
    return [p.id, { ...p, proj_gp: pg, proj: rosPerGame(Number(p.proj), p.pos, Number(s?.gp ?? 0), Number(s?.fpts ?? 0), pg) * gamesOf({ pos: p.pos, proj_gp: pg }) } as FPlayer];
  }));
  // tonight's games already on are in the points; only the ones to come are forecast, in the slots still open
  const begun = new Set(((gs ?? []) as any[]).filter((g) => g.date === today && !['FUT', 'PRE', 'PPD', 'CNCL'].includes(g.state)).map((g) => g.id));
  const ahead = ((gs ?? []) as any[]).filter((g) => !begun.has(g.id));
  const from = m.status === 'upcoming' ? m.starts : today;
  const caps = (league.roster ?? {}) as Record<string, number>;
  const rest = (t: number) => {
    const mine = ((rows ?? []) as any[]).filter((r) => r.team_id === t);
    const roster = mine.map((r) => players.get(r.player_id)).filter((p): p is FPlayer => !!p);
    if (from !== today || !begun.size) return forecastTeam(t, roster, ahead, caps, from, 0, m.ends).ros;
    const held: Record<string, number> = {};
    for (const r of mine) {
      if (r.slot === 'BN') continue;
      const club = players.get(r.player_id)?.nhl_team;
      const g = club ? ((gs ?? []) as any[]).find((y) => y.date === today && (y.home === club || y.away === club)) : undefined;
      if (g && begun.has(g.id)) held[r.slot] = (held[r.slot] ?? 0) + 1;
    }
    return forecastFromTonight(t, roster, ahead, caps, today, m.ends, held);
  };
  const hr = rest(m.home_team), ar = rest(m.away_team);
  // a week whose games aren't in the schedule yet has nothing to go on (the site shows no chance either)
  if (m.status === 'upcoming' && hr + ar <= 0) return null;
  const now = (v: unknown) => (m.status === 'upcoming' ? 0 : Number(v ?? 0));
  const home = winChance(now(m.home_pts), hr, now(m.away_pts), ar);
  return side === m.home_team ? home : 1 - home;
}

// `aside`: they keep what they write from the AI, and this is their own line (heard.ts)
export async function answer(db: Db, question: string, askerTeam: number, opts: { plain?: boolean; aside?: boolean } = {}): Promise<Answer> {
  const q = norm(question.replace(new RegExp(`@?${db.brand.bot.name}[,:!]?`, 'ig'), ' ')).trim();
  const { league, teams, standings, playoffs } = await base(db);
  const HELP = help(db, league);
  const byId = new Map(teams.map((t) => [t.id, t]));
  const me = byId.get(askerTeam);
  const gm = me ? '@' + me.gm_name : 'bud';
  // the league day: after midnight it's still last night until its final game ends
  const today = ((await db.rpc('today_et')).data as string | null) ?? etDate(new Date());
  const has = (re: RegExp) => re.test(q);
  // "how do I…" wants instructions; "how's my lineup" / "how is Makar" wants the facts
  const howTo = has(/\b(how (do|can|does|to|should|would)|where|help|can i|what do i|explain|show me)\b/);
  const reply = (topic: string, body: string, facts: Record<string, unknown> = {}) =>
    ({ topic, facts, text: (opts.plain ? body : `${gm} ${topic === 'hello' ? '' : pick(OPEN(db.brand.bot.name))} ${body} ${topic === 'hello' ? '' : pick(CLOSE(db.brand.bot.name))}`).replace(/\s+/g, ' ').trim() });
  const inPlayoffs = playoffs.some((t) => Number(t.points) !== 0);
  const table = [...(inPlayoffs ? playoffs : standings)].sort((a, b) => a.rank - b.rank);
  const scored = table.some((t) => Number(t.points) !== 0);

  // ── greetings and thanks
  if (!q || /^(hi|hey|yo|sup|hello|thanks|thank you|ty|cheers)\b[\s!.?]*$/.test(q)) {
    return reply('hello', (/thank|ty|cheers/.test(q) ? `Anytime. ${db.brand.bot.name}’s always here, unlike your goalie. ` : 'You rang? ') + 'Ask me anything: standings, your lineup, a player, tonight’s games, trades, pickups, the draft, bets, rules or the prize money.');
  }

  // ── a specific player
  const pids = has(/\b(my team|my lineup|my roster|standings|trade|draft|rules)\b/) ? [] : await findPlayers(db, question);
  if (pids.length) {
    const [{ data: ps }, { data: own }, { data: season }, { data: games }] = await Promise.all([
      db.from('players').select('id,name,pos,nhl_team,proj,last_fp,rank,injury_status,injury_note').in('id', pids),
      db.from('rosters').select('player_id,team_id,slot').in('player_id', pids),
      db.from('player_season').select('player_id,gp,fpts,fpts14,gp14').in('player_id', pids),
      db.from('games').select('date,home,away,start_utc').gte('date', today).order('start_utc').limit(200),
    ]);
    const lines = (ps ?? []).map((p: any) => {
      const o = (own ?? []).find((r: any) => r.player_id === p.id);
      const s = (season ?? []).find((r: any) => r.player_id === p.id);
      const next = (games ?? []).find((g: any) => g.home === p.nhl_team || g.away === p.nhl_team);
      const owner = o ? (o.team_id === askerTeam ? `yours (${o.slot})` : `owned by ${byId.get(o.team_id)?.name} (${byId.get(o.team_id)?.gm_name})`) : 'a free agent, so go grab him';
      const form = s && s.gp ? ` ${f1(s.fpts)} ${db.league.short_name} pts in ${s.gp} games this season${s.gp14 ? `, ${f1(s.fpts14)} over his last ${s.gp14}` : ''}.` : ` ${f1(p.last_fp)} ${db.league.short_name} pts last season, projected ${Math.round(p.proj)} (#${p.rank ?? '–'} overall).`;
      const note = p.injury_note ? (p.injury_note.length > 110 ? p.injury_note.slice(0, 110).replace(/\s+\S*$/, '') + '…' : p.injury_note) : '';
      const inj = p.injury_status ? ` Heads up: listed ${p.injury_status}${note ? ` (${note})` : ''}.` : '';
      const nxt = next ? ` Next up: ${next.home === p.nhl_team ? 'vs ' + next.away : '@ ' + next.home} on ${next.date}.` : '';
      return `${p.name} (${p.pos}, ${p.nhl_team ?? 'no NHL team'}) is ${owner}.${form}${inj}${nxt} 👉 #/player/${p.id}`;
    });
    return reply('player', lines.join(' '), { players: lines });
  }

  // ── how-to help
  const topics: [RegExp, string][] = [
    [/\b(lineups?|line ups?|start(ing|ers?)?|sit|bench(ed)?|slots?|auto.?set|auto.?pilot|optimi[sz]e|pins?)\b/, 'lineup'],
    [/\b(trades?|trading|deals?|offers?|swaps?)\b/, 'trade'],
    [/\b(pick ?ups?|add|adds|drop|drops|waivers?|free agents?|fa)\b/, 'pickup'],
    [/\b(keepers?|keep|keeping)\b/, 'keeper'],
    [/\b(drafts?|mock|queue|autodraft|on the clock)\b/, 'draft'],
    [/\b(bets?|betting|wagers?|coins?|st\.? patrick)\b/, 'bet'],
    [/\b(alerts?|notifications?|notify|push|buzz)\b/, 'alerts'],
    [/\b(features?|suggest\w*|ideas?|wish ?list|request)\b/, 'features'],
    // how the league is won; "categories" means the format only in a league that plays them (elsewhere it's the scoring),
    // and a GM asking about "my matchup" wants the score, which the standings answer gives
    [league?.categories?.length
      ? /\b(format|head.to.head|h2h|rotisserie|roto|categor(y|ies)|bracket|how (do|does) (we|you|i|the league) win)\b/
      : /\b(format|head.to.head|h2h|rotisserie|roto|bracket|how (do|does) (we|you|i|the league) win)\b/, 'format'],
  ];
  const topic = topics.find(([re]) => re.test(q))?.[1];

  // ── standings
  // a question about a bet ("am I winning my bet?") is the Book's, not the table's
  if ((has(/\b(standing|standings|leader|leading|winning|first place|last place|in first|in last|peter|rank|table|who.?s up|points race|where am i)\b/)
      || (league.format === 'h2h' && has(/\b(my matchup|matchup|this week|who am i (playing|against)|my opponent|my (chances|odds)|chance to win|will i win|am i winning)\b/) && !howTo))
      && !has(/\b(bets?|wagers?)\b/)) {
    const ord = (n: number) => `${n}${['st', 'nd', 'rd'][n - 1] ?? 'th'}`;
    // a head-to-head league is ranked by wins, and a GM wants this week's matchup too
    if (league.format === 'h2h') {
      const [{ data: rows }, { data: games }] = await Promise.all([db.rpc('h2h_standings'), db.rpc('h2h_scores')]);
      const tbl = [...((rows ?? []) as any[])].sort((a, b) => (a.seed ?? a.rank) - (b.seed ?? b.rank));
      const ms = (games ?? []) as any[];
      const week = ms.find((m) => m.status === 'live')?.week ?? ms.find((m) => m.status === 'upcoming')?.week;
      const m = ms.find((x) => x.week === week && (x.home_team === askerTeam || x.away_team === askerTeam));
      const top3 = tbl.slice(0, 3).map((t) => `${t.rank}. ${byId.get(t.team_id)?.gm_name} ${t.w}-${t.l}-${t.t}`).join(', ');
      const mine = tbl.find((t) => t.team_id === askerTeam);
      const opp = m ? (m.home_team === askerTeam ? m.away_team : m.home_team) : null;
      // a category league (migration 121) scores a week in categories won
      const cats = !!league.categories?.length;
      const sc = (v: any) => (cats ? String(Math.round(Number(v ?? 0))) : f1(v));
      const unit = cats ? ' categories' : '';
      const chance = m && opp ? await matchupChance(db, league, m, askerTeam).catch(() => null) : null;
      const pctTxt = chance == null ? '' : ` Your chance to win it: ${chance > 0 && chance < 1 ? Math.min(99, Math.max(1, Math.round(chance * 100))) : Math.round(chance * 100)}%.`;
      const vs = m && opp ? ` This week (${m.status === 'live' ? 'live' : 'starts ' + m.starts}): you ${sc(m.home_team === askerTeam ? m.home_pts : m.away_pts)}${unit}, ${byId.get(opp)?.gm_name} ${sc(m.home_team === askerTeam ? m.away_pts : m.home_pts)}.${pctTxt}` : m ? ' You have the week off.' : '';
      // the playoffs (migration 120): the asker's latest playoff game once they're on, else where the line sits
      const spots = Number(league.h2h_playoffs ?? 0);
      let po = '';
      if (spots >= 2) {
        const { data: br } = await db.rpc('h2h_bracket');
        const bracket = (br ?? []) as any[];
        const rounds = Math.max(0, ...bracket.map((g) => g.round));
        const name = (r: number) => ['final', 'semifinal', 'quarterfinal'][rounds - r] ?? `round ${r}`;
        if (bracket[0]?.seeded) {
          const final = bracket.find((g) => g.round === rounds);
          const g = bracket.filter((x) => x.high_team === askerTeam || x.low_team === askerTeam).pop();
          const other = g && (g.high_team === askerTeam ? g.low_team : g.high_team);
          const pts = (id: number) => sc(id === g.high_team ? g.high_pts : g.low_pts);
          if (final?.status === 'final') po = ` ${byId.get(final.winner)?.gm_name} won the final${final.winner === askerTeam ? ': that’s you, champ' : ''}.`;
          else if (!g) po = ' You missed the playoffs; enjoy the view.';
          else if (g.status === 'bye') po = ` You had a bye through the ${name(g.round)}.`;
          else if (g.status === 'final' && g.winner !== askerTeam) po = ` Your playoffs ended in the ${name(g.round)}: ${byId.get(other)?.gm_name} ${pts(other)}, you ${pts(askerTeam)}.`;
          else if (g.status === 'final') po = ` You won your ${name(g.round)}, ${pts(askerTeam)} to ${pts(other)}; next round to come.`;
          else {
            const live = g.status === 'live';
            const who = !other ? 'opponent to be decided' : live ? `you ${pts(askerTeam)}, ${byId.get(other)?.gm_name} ${pts(other)}` : `you vs ${byId.get(other)?.gm_name}`;
            po = ` Playoffs, ${name(g.round)} (${live ? 'live' : 'starts ' + g.starts}): ${who}.`;
          }
        } else if (mine) {
          po = (mine.seed ?? mine.rank) <= spots ? ` The top ${spots} make the playoffs: you’re in if it ended today.` : ` The top ${spots} make the playoffs: you’re outside the line right now.`;
        }
      }
      return reply('standings', `${tbl.length && tbl.some((t) => t.w + t.l + t.t > 0) ? `Head-to-head: ${top3}.` : 'No week finished yet, so everyone’s 0-0-0.'}${mine ? ` You’re ${ord(mine.rank)} at ${mine.w}-${mine.l}-${mine.t}.` : ''}${vs}${po} 👉 #/standings`, { top3, mine, matchup: m, win_chance: chance });
    }
    // a rotisserie league is ranked by category points
    if (league.categories?.length) {
      const { data: rows } = await db.rpc('category_standings');
      const tbl = [...((rows ?? []) as any[])].sort((a, b) => a.rank - b.rank);
      const top3 = tbl.slice(0, 3).map((t) => `${t.rank}. ${byId.get(t.team_id)?.gm_name} ${f1(t.total)}`).join(', ');
      const mine = tbl.find((t) => t.team_id === askerTeam);
      const weak = mine ? Object.entries(mine.cats as Record<string, { pts: number }>).sort((a, b) => a[1].pts - b[1].pts)[0] : null;
      return reply('standings', `Rotisserie: ${top3}.${mine ? ` You’re ${ord(mine.rank)} with ${f1(mine.total)} roto points${weak ? `; your weakest category is ${weak[0].toUpperCase()}` : ''}.` : ''} 👉 #/standings`, { top3, mine });
    }
    if (!scored) {
      const last = [...table].pop();
      return reply('standings', `Nobody’s scored yet: the season starts ${league.season_start ?? 'soon'}. Everyone’s tied at zero, which is the best some of you will ever look. 👉 #/standings`, { last });
    }
    const mine = table.find((t) => t.team_id === askerTeam);
    const lead = table[0], last = table[table.length - 1];
    const top3 = table.slice(0, 3).map((t) => `${t.rank}. ${byId.get(t.team_id)?.gm_name} ${f1(t.points)}`).join(', ');
    const you = mine ? ` You’re ${mine.rank}${['st', 'nd', 'rd'][mine.rank - 1] ?? 'th'} with ${f1(mine.points)}${mine.team_id !== lead.team_id ? `, ${f1(lead.points - mine.points)} back of ${byId.get(lead.team_id)?.gm_name}` : ', leading the pack'}.` : '';
    return reply('standings', `${inPlayoffs ? 'Playoff race' : 'Standings'}: ${top3}.${you}${!inPlayoffs ? ` ${db.brand.booby} watch: ${byId.get(last.team_id)?.gm_name} at ${f1(last.points)}.` : ''} 👉 #/standings`, { top3, mine });
  }

  // ── coins
  if (topic === 'bet' && !howTo || has(/\b(balance|how many coins|my coins)\b/)) {
    const { data: bal } = await db.from('coin_balances').select('*').eq('team_id', askerTeam).maybeSingle();
    return reply('bet', `You’ve got ${bal ? Number(bal.balance) - Number(bal.escrow) : 0} ${db.brand.coin.name} free to bet${bal?.escrow ? ` (${bal.escrow} tied up in live bets)` : ''}. ${HELP.bet}`);
  }

  // ── how-to questions get instructions
  if (howTo && topic) return reply(topic, HELP[topic]);

  // ── injuries on the asker's roster
  if (has(/\b(injur\w*|hurt|suspend\w*)\b/)) {
    const { data: rows } = await db.from('rosters').select('player_id,slot').eq('team_id', askerTeam);
    const { data: ps } = await db.from('players').select('id,name,injury_status').in('id', (rows ?? []).map((r: any) => r.player_id)).not('injury_status', 'is', null);
    if (!ps?.length) return reply('injuries', 'Your whole roster is healthy. Enjoy it, it never lasts. 👉 #/nhl?t=injuries');
    return reply('injuries', `On your roster: ${ps.map((p: any) => `${p.name} (${p.injury_status})`).join(', ')}. Stash the long-term guys on IR and pick up a body. 👉 #/nhl?t=injuries`);
  }

  // ── scoring
  if (has(/\b(scoring|counts?|points (for|per)|worth|power ?play|shots?|hits?|blocks?|plus.?minus|pim|faceoffs?|shutouts?|saves?)\b/) && !has(/\bmy\b/)) {
    const sk = league.scoring?.skater ?? {}, go = league.scoring?.goalie ?? {};
    const fmt = (o: Record<string, number>) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k.toUpperCase()} ${v > 0 ? '+' : ''}${v}`).join(', ');
    return reply('scoring', `Skaters: ${fmt(sk)}. Goalies: ${fmt(go)}. Anything not listed is worth zero. Tap any player to see exactly where his points come from. 👉 #/league?t=rules`);
  }

  // ── the asker's own lineup
  if (has(/\b(my (team|lineup|line up|roster|guys|players)|who should i (start|sit|play)|am i set|set my|tonight for me|my starters)\b/) || (topic === 'lineup' && !howTo)) {
    const [{ data: rows }, { data: games }] = await Promise.all([
      db.from('rosters').select('player_id,slot,pin').eq('team_id', askerTeam),
      db.from('games').select('home,away,start_utc,state').eq('date', today),
    ]);
    const ids = (rows ?? []).map((r: any) => r.player_id);
    const { data: ps } = await db.from('players').select('id,name,nhl_team,injury_status,proj').in('id', ids);
    const pl = new Map((ps ?? []).map((p: any) => [p.id, p]));
    const playing = new Set((games ?? []).filter((g: any) => !['PPD', 'CNCL'].includes(g.state)).flatMap((g: any) => [g.home, g.away]));
    const starters = (rows ?? []).filter((r: any) => !['BN', 'IR'].includes(r.slot));
    const idle = starters.filter((r: any) => !playing.has(pl.get(r.player_id)?.nhl_team));
    const benchPlaying = (rows ?? []).filter((r: any) => r.slot === 'BN' && playing.has(pl.get(r.player_id)?.nhl_team)).sort((a: any, b: any) => pl.get(b.player_id).proj - pl.get(a.player_id).proj);
    const hurt = starters.filter((r: any) => OUT.test(pl.get(r.player_id)?.injury_status ?? ''));
    const cap = league.roster as Record<string, number>;
    const empty = ['C', 'LW', 'RW', 'D', 'Util', 'G'].reduce((n, s) => n + Math.max(0, (cap[s] ?? 0) - starters.filter((r: any) => r.slot === s).length), 0);
    const issues: string[] = [];
    if (empty) issues.push(`${empty} empty starting slot${empty > 1 ? 's' : ''}`);
    if (hurt.length) issues.push(`you’re starting injured ${hurt.map((r: any) => pl.get(r.player_id).name).join(', ')}`);
    if (idle.length && benchPlaying.length) issues.push(`${idle.length} starter${idle.length > 1 ? 's have' : ' has'} no game today while ${benchPlaying.slice(0, 3).map((r: any) => pl.get(r.player_id).name).join(', ')} sit${benchPlaying.length > 1 ? '' : 's'} on your bench`);
    const pilot = me?.auto_mode && me.auto_mode !== 'off' ? ` Auto-pilot is on (${me.auto_mode} mode), so I set it every morning, but I won’t touch it after you move someone yourself.` : ' Pro tip: turn on Auto-pilot in ⚙️ Lineup tools and let the robot do your job.';
    // the real answer: the same best lineup the site's Optimize and the auto-pilot work out, so the advice is only ever a
    // move you can make (someone who plays tonight, can fill the slot, and gains you points)
    const n = league.phase === 'season' && db.night ? await db.night(today).catch(() => null) : null;
    const t = n?.teams.get(askerTeam);
    if (n && t) {
      const sw = t.swaps.slice(0, 4).map((w) => (w.sit ? `${w.start} (${w.start_game}) in for ${w.sit} (${w.sit_why})` : `${w.start} (${w.start_game}) into the empty slot`) + (w.shuffle ? `, shuffling ${w.shuffle.join(', ')}` : ''));
      const stuck = t.idle_no_fix.length ? ` ${t.idle_no_fix.join(', ')} ${t.idle_no_fix.length > 1 ? 'are' : 'is'} sitting tonight and nobody on your bench who plays can take ${t.idle_no_fix.length > 1 ? 'those spots' : 'the spot'}, so there’s nothing to do there but a pickup.` : '';
      const body = !n.games ? 'No NHL games today, so there’s nothing to set.'
        : t.swaps.length ? `Best lineup tonight is worth about ${f1(t.gain)} more: ${sw.join('; ')}.${t.autopilot ? ' Auto-pilot makes these before puck drop.' : ' ⚙️ Lineup tools → “Optimize today” does it in one tap.'}${stuck}`
        : `You’re set: ${t.can_fill} of ${t.slots} starters play tonight and nobody on the bench would do better.${stuck}`;
      return reply('my-lineup', body + ' 👉 #/team', { can_fill: t.can_fill, slots: t.slots, swaps: t.swaps, idle_no_fix: t.idle_no_fix, autopilot: t.autopilot });
    }
    const body = league.phase !== 'season'
      ? `No lineups to set until the season starts. For now, worry about your keepers and your draft queue.`
      : issues.length
        ? `Your lineup’s a mess: ${issues.join('; ')}. Hit ⚙️ Lineup tools → “Optimize today” and I’ll sort it in one tap.${pilot}`
        : `Your lineup looks clean: ${starters.length - idle.length} starters play today and nobody useful is rotting on the bench.${pilot}`;
    return reply('my-lineup', body + ' 👉 #/team', { issues });
  }

  // ── tonight's games
  if (has(/\b(tonight|today|games|schedule|who plays|playing)\b/)) {
    const { data: games } = await db.from('games').select('home,away,start_utc,state').eq('date', today).order('start_utc');
    const { data: rows } = await db.from('rosters').select('player_id,slot').eq('team_id', askerTeam);
    const { data: ps } = await db.from('players').select('id,name,nhl_team').in('id', (rows ?? []).map((r: any) => r.player_id));
    const playing = new Set((games ?? []).flatMap((g: any) => [g.home, g.away]));
    const mine = (ps ?? []).filter((p: any) => playing.has(p.nhl_team)).map((p: any) => p.name);
    if (!games?.length) return reply('tonight', 'No NHL games today. Go outside, touch some grass, maybe propose a trade.');
    return reply('tonight', `${games.length} game${games.length > 1 ? 's' : ''} today: ${games.slice(0, 6).map((g: any) => `${g.away} @ ${g.home}`).join(', ')}${games.length > 6 ? '…' : ''}. ${mine.length ? `You’ve got ${mine.length} guys playing: ${mine.slice(0, 6).join(', ')}.` : 'None of your guys play. Brutal.'} 👉 #/team`, { games: games.length, mine });
  }

  // ── free agents
  if (topic === 'pickup' && !howTo || has(/\b(best (available|free agents?)|who should i (add|pick up|grab))\b/)) {
    const { data: owned } = await db.from('rosters').select('player_id');
    const taken = new Set((owned ?? []).map((r: any) => r.player_id));
    const { data: ps } = await db.from('players').select('id,name,pos,nhl_team,proj,injury_status').order('proj', { ascending: false }).limit(150);
    const fa = (ps ?? []).filter((p: any) => !taken.has(p.id) && !OUT.test(p.injury_status ?? '')).slice(0, 4);
    return reply('pickup', `Best healthy free agents by projection: ${fa.map((p: any) => `${p.name} (${p.pos}, ${Math.round(p.proj)})`).join(', ')}. ${HELP.pickup}`, { fa });
  }

  // ── the draft
  if (topic === 'draft' && !howTo || has(/\b(when is the draft|draft (time|order|night)|my (next )?pick)\b/)) {
    const { data: ds } = await db.from('draft_state').select('*').single();
    const { data: next } = await db.from('draft_picks').select('overall,round').eq('season', ds?.season).eq('team_id', askerTeam).is('player_id', null).not('overall', 'is', null).order('overall').limit(1);
    const when = league.draft_at ? new Date(league.draft_at).toLocaleString('en-CA', { timeZone: 'America/Toronto', weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET' : 'TBD';
    const status = ds?.status === 'live' ? `It’s live right now, pick #${ds.current_overall} is on the clock${next?.[0] ? `, and you’re up at #${next[0].overall}` : ''}.`
      : ds?.status === 'done' ? 'It’s done. Go look at your report card and weep.'
      : `Draft night is ${when}: ${league.draft_rounds} rounds, ${league.pick_seconds}s a pick, snake order.${ds?.order_set && next?.[0] ? ` Your first pick is #${next[0].overall}.` : ' The order isn’t set yet.'}`;
    return reply('draft', `${status} ${HELP.draft}`, { status });
  }

  // ── keepers
  if (topic === 'keeper' && !howTo) {
    const when = league.keeper_deadline ? new Date(league.keeper_deadline).toLocaleString('en-CA', { timeZone: 'America/Toronto', weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET' : 'TBD';
    const waiting = teams.filter((t) => !t.keepers_submitted).map((t) => t.gm_name);
    return reply('keeper', `Keeper deadline: ${when}. ${me?.keepers_submitted ? 'You’re locked in.' : 'You haven’t saved yours yet. Tick tock.'} Still waiting on: ${waiting.join(', ') || 'nobody, miraculously'}. ${HELP.keeper}`);
  }


  // ── money
  if (has(/\b(money|prize|pot|payout|paid|pay|fund|entry|fee|how much)\b/)) {
    // money is a league option (league_rules.features); a league without it plays for pride and coins
    if (league.features && league.features.money !== true) {
      return reply('money', `No money in this league: it’s for bragging rights and ${db.brand.coin.name}, which can’t be bought or cashed out. Last place still gets ${db.brand.booby}. 👉 #/league?t=rules`);
    }
    // three pots, the same split as the Money page (src/lib/prizes.ts): the regular season, the playoffs (NHL playoff
    // games only) and the full year; the regular season's share is what the other two leave
    const n = teams.length, entry = Number(league.entry_fee), fund = Number(league.sak_fee);
    const poShare = Number(league.playoff_share ?? 25) / 100, cupShare = Number(league.cup_share ?? 25) / 100;
    const regShare = Math.max(0, 1 - poShare - cupShare);
    const pool = (entry - fund) * n, split = (league.prize_split ?? [60, 30, 10]).map(Number);
    const pots = (amt: number) => split.map((p: number, i: number) => `${['1st', '2nd', '3rd'][i]} ${money(amt * p / 100)}`).join(', ');
    const pot = (label: string, share: number) => `${label} (${Math.round(share * 100)}%, ${money(pool * share)}): ${pots(pool * share)}.`;
    const line = [pot(`${db.brand.regular ?? "The regular season prize"}, the regular season`, regShare), poShare > 0 ? pot(`${db.brand.playoff ?? "The playoff prize"}, playoff games only`, poShare) : '',
      cupShare > 0 ? pot(`${db.brand.trophy ?? "The full-year trophy"}, the full year`, cupShare) : ''].filter(Boolean).join(' ');
    return reply('money', `${n} GMs × ${money(entry)}, with ${money(fund)} each to the ${db.league.short_name} Fund, makes a ${money(pool)} pool (fund: ${money(fund * n)}). ${line} Last place pays for ${db.brand.booby}. 👉 #/league?t=money`);
  }

  // ── rules and deadlines
  if (has(/\b(rule|rules|deadline|limit|how many (pickups|keepers)|allowed)\b/)) {
    const td = league.trade_deadline ? new Date(league.trade_deadline).toLocaleDateString('en-CA', { timeZone: 'America/Toronto', month: 'long', day: 'numeric' }) : 'TBD';
    // the rules this league plays by: only one with keepers keeps anybody, and the three races are the money's
    const keep = Number(league.keepers ?? 0) > 0 ? `Keep ${league.keepers}${league.top_scorer_rule !== false ? ' (not your top scorer)' : ''}, ` : '';
    const won = league.features?.money === true || !league.features ? 'The regular season, the playoffs and the full year are three separate races.' : HELP.format.replace(/ 👉 \S+$/, '');
    const extra = Number(league.playoff_bonus_acq ?? 3);
    return reply('rules', `${keep}${league.max_acquisitions} free pickups (${extra ? `+${extra} in the playoffs, ` : ''}trade for more), trade deadline ${td}, and lineups lock at each player’s puck drop. ${won} Full rulebook: 👉 #/league?t=rules`);
  }

  if (topic) return reply(topic, HELP[topic]);
  if (has(/\b(chat|dm|message|ask)\b/)) return reply('chat', HELP.chat);

  return reply('unknown', `${opts.aside ? 'You keep your messages from the AI, so I answer from the league’s own numbers' : 'No idea what you’re on about, but here’s what I know'}: standings, your lineup, any player by name, tonight’s games, injuries, free agents, trades, keepers, the draft, bets and coins, scoring, rules and prize money. Try “${db.brand.bot.name}, who should I pick up?” or “${db.brand.bot.name}, how’s Makar doing?”`);
}
