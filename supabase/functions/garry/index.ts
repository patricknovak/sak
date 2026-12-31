// Garry: the league's resident chirper. Named per league in leagues.brand (Garry in SaK); one voice per league.
//   ?task=daily  (morning ET) learns and rewrites his notes; keeper/draft hype off-season; the night's recap if the
//                moments run didn't already post it once the night ended (the backstop)
//   ?task=nudge  (late afternoon ET) calls out GMs with sloppy lineups before puck drop
//   ?task=reply  (when a GM says his name in chat, or anything in their Ask channel) answers with real info
//   ?task=draft  (when the last pick lands) grades every team's draft
//   ?task=weekly (Monday morning) team of the week (+coins), bust of the week, player of the week, power rankings
//   ?task=learn / ?task=evolve  force a memory pass / a rewrite of his voice notes (they also run on their own)
//   ?task=keepers (after the keeper deadline, or on the commish's say-so) grades every team's keepers and predicts the season
//   ?task=draftprep (draft eve and draft day) names who still has no queue, no alerts, no autodraft, with the taps to fix it
//   ?task=book  (a GM's private line at the Book) recommends bets: what's hot, what fits how they bet, and new markets to ask for
//   ?task=assess (commissioner's call) a state-of-the-league column, with an announcement first if one is queued
//   ?task=moments (every half hour) the night's wrap once every game is final (recap + standings + daily coin bonus),
//                else calls out a trade or a hat trick, at most twice a day
//   ?task=probe&message_id=N  writes the reply Garry would give to a message, without posting it (kept on garry_state.usage)
//   ?league=N runs the task for one league. Without it a cron task runs for every active league in turn, a
//   commissioner's token runs it for their own league, and a reply takes its league from the message.
// Writes with Grok (xAI) when the XAI_API_KEY secret is set; otherwise uses built-in templates. Chat replies are led by
// the model (see "chat: the model leads"); today's calls and tokens are metered on garry_state.usage.
// He remembers: after replies and with the morning post he pulls facts and running gags out of the chat
// (garry_memory), and once a week rewrites his own voice notes (garry_state.persona). Both feed every post,
// together with the commissioner's briefing (garry_state.briefing): what he should know about the league.
// deno-lint-ignore-file no-explicit-any
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { AsyncLocalStorage } from 'node:async_hooks';
import { etDate } from '../_shared/nhl.ts';
import { gradeTeams, lineupStrength, type GP } from '../_shared/grades.ts';
import { answer, findPlayers } from './answer.ts';
import { night, type Night, type TeamNight } from './tonight.ts';
import { salvage } from './salvage.ts';
import { movesCheck } from './moves.ts';
import { buildBeats, pickBeats, scoreBeats, dateBeat, beatsCheck, plainWrap, seasonOf, type Beat } from './beats.ts';
import { intentOf, isPushback, FED_UP, repeatCheck, stayOnTopic, doctor, forbidCheck, SITE_MESSAGES, moveLine, needleFor, stalePhrases, staleCheck, wrapRepeatCheck, climbsTold, type Intent } from './talk.ts';
import { rested, quoteCheck, CRUDE } from './voice.ts';
import { howTo, scoredBy, standIn, type Game } from './standin.ts';
import { gradeAllKeepers, type KP } from '../_shared/keepers.ts';
import { cleanDescription, cleanDraft, cleanImage, type UserTurn, WRITE_DAILY, writeSystem, writeUser } from './write.ts';
import { CATCH_DAILY, CATCH_MAX, CATCH_MIN, catchSystem, catchUser, cleanCatchUp, type CatchLine } from './catchup.ts';
import { keptFromAi, NO_AI, siteLine, UNMARKED } from './heard.ts';
import { tradeDesk, TRADE_TALK, type DeskPlayer, type DeskPick } from './trade.ts';
import { EDITOR_SYSTEM, editorPrompt, flagged, readNotes, reviseAsk } from './editor.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});
const apiKey = Deno.env.get('XAI_API_KEY');
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
// The model. xAI retired grok-4 and the "fast" models on 15 May 2026; their ids now redirect to grok-4.3 and bill at
// its rate ($1.25 in / $0.20 cached / $2.50 out per million tokens). grok-4.3 is the cheapest general model on the
// list and reasons only when asked: chat runs with reasoning off ('none'), which is the fastest and cheapest way to
// call it, and the structured jobs (memory, the keeper report) get 'low'. GARRY_MODEL overrides it.
const MODEL = Deno.env.get('GARRY_MODEL') || 'grok-4.3';
type Effort = 'none' | 'low' | 'medium';
const GROK_URL = 'https://api.x.ai/v1/chat/completions';
// Cloudflare's AI Gateway in front of xAI (docs/DEVELOPMENT.md §8.3, E8), once it is set up: AI_GATEWAY_URL is the
// gateway's Grok endpoint (https://gateway.ai.cloudflare.com/v1/<account>/<gateway>/grok), AI_GATEWAY_TOKEN its token if
// the gateway asks for one. Every call is then logged and counted there, by league, with the gateway's caching and rate
// limits; a gateway that fails sends the call straight to xAI, so the voice never goes quiet because of it.
const GATEWAY = Deno.env.get('AI_GATEWAY_URL')?.replace(/\/+$/, '') || null;
const GATEWAY_TOKEN = Deno.env.get('AI_GATEWAY_TOKEN') || null;
// the site calls two tasks from the browser (the commissioner's shaping buttons, the Book's private line), so the
// browser's preflight has to be answered and every reply has to carry the CORS headers
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-admin-key', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// the coin bonuses: top team of the day, team of the week
const DAILY_BONUS = 5;
const WEEKLY_BONUS = 5;
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const f1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

type Team = { id: number; name: string; gm_name: string; auto_lineup: boolean; keepers_submitted: boolean };

// ─────────────── the league this run is about ───────────────
// One run is scoped to one league. The service role sees past row-level security, so every read of a league
// table carries the league id and every write stamps it, and the views keyed by team are read for this league's
// teams only. Shared NHL data (players, games, box scores) is read as is. Cron tasks loop over the active
// leagues one at a time, so the module-level context is never shared between leagues inside a run.
type Brand = { bot: { name: string; emoji: string }; coin: { name: string; emoji: string }; trophy: string; booby: string; tagline: string };
const SAK_BRAND: Brand = { bot: { name: 'Garry', emoji: '🎙️' }, coin: { name: 'St. Patrick coins', emoji: '☘️' }, trophy: 'The SAK Cup', booby: 'The Peter', tagline: "She's A Keeper" };
// a league with its own brand row never borrows SaK's own names for what it hasn't named: the product's plain words,
// the same ones the site gives it (src/lib/brand.ts, docs/DEVELOPMENT.md §9.121). The voice's own name stays SaK's
// there, since that is the name the database's mention rule answers to
const PLAIN = { coin: { name: 'Supercoins', emoji: '🪙' }, trophy: 'The Cup', booby: 'The Wooden Spoon', tagline: '' };
const brandOf = (raw: Partial<Brand> | null | undefined): Brand => raw
  ? { ...SAK_BRAND, ...PLAIN, ...raw, bot: { ...SAK_BRAND.bot, ...raw.bot }, coin: { ...PLAIN.coin, ...raw.coin } }
  : SAK_BRAND;
// the service key working for one league: x-league makes the views that score players use that league's scoring
const dbFor = (lid: number) => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false }, global: { headers: { 'x-league': String(lid) } },
});
// the words his voice uses that belong to the sport (the league's `sports` row, migration 144); the NHL's until it loads
type Words = { game: string; rec: string; room: string; voice: string; start: string };
const NHL_WORDS: Words = { game: 'hockey', rec: 'beer-league', room: 'dressing room', voice: 'a loud, lovable Canadian beer-league dressing-room guy', start: 'puck drop' };
type Ctx = { lid: number; info: { id: number; name: string; short_name: string }; brand: Brand; ids: number[]; db: typeof db; history: string; words: Words; kind: 'fantasy' | 'predict' };
const HOME: Ctx = { lid: 1, info: { id: 1, name: "She's A Keeper", short_name: 'SaK' }, brand: SAK_BRAND, ids: [], db, history: '', words: NHL_WORDS, kind: 'fantasy' };
// The league a request is working for, and the feature its model calls are billed to, kept per request: the runtime
// serves overlapping requests from one isolate, so a chat reply landing during the morning column's loop over leagues
// would otherwise swap the league mid-run (posting to one league with another's facts, billing the wrong one).
// Every request runs inside runs.run (Deno.serve below); L reads and writes that request's own league.
// dry: a platform admin's preview (?dry=1): every post and coin award is kept on the run and returned, nothing written
// refused: the model's account turned this run away (turnedAway below), so asking again in a moment won't help
// aside: the message being answered is kept from the AI by whoever wrote it (heard.ts), so the model isn't asked at all
type Run = { L: Ctx; feature: string; dry?: boolean; refused?: boolean; aside?: boolean; drafts?: { body: string; meta: Record<string, unknown> }[] };
const runs = new AsyncLocalStorage<Run>();
const L: Ctx = new Proxy({} as Ctx, {
  get: (_t, k) => Reflect.get(runs.getStore()?.L ?? HOME, k),
  set: (_t, k, v) => { const r = runs.getStore(); return r ? Reflect.set(r.L, k, v) : false; },
});
const W = () => L.words;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const coin = () => L.brand.coin;
const bot = () => L.brand.bot.name;

async function enter(lid: number) {
  const { data: lg } = await db.from('leagues').select('id,name,short_name,brand,sport,kind').eq('id', lid).maybeSingle();
  if (!lg) throw new Error(`no league ${lid}`);
  const { data: sp } = await db.from('sports').select('config').eq('id', lg.sport ?? 'nhl').maybeSingle();
  // a prediction pool isn't a hockey league: its words are the group chat's, whatever sport its events are
  const words = lg.kind === 'predict'
    ? { game: 'pool', rec: 'group-chat', room: 'group chat', voice: "the friend who's most into this and runs the group chat: warm, quick, a little wicked", start: 'the next close' }
    : { ...NHL_WORDS, ...((sp?.config as { words?: Partial<Words> } | null)?.words ?? {}) };
  const { data: teams } = await db.from('teams').select('id').eq('league_id', lid).eq('role', 'gm');
  const run = runs.getStore();
  if (!run) throw new Error('enter() outside a request');
  run.L = { lid, info: { id: lg.id, name: lg.name, short_name: lg.short_name }, brand: brandOf(lg.brand as Partial<Brand>), ids: (teams ?? []).map((t) => t.id), db: dbFor(lid),
    history: await recordBook(lid), words, kind: lg.kind === 'predict' ? 'predict' : 'fantasy' };
}

// the league's record book, from its own history rows (league memory, migration 89): each season's champion and last
// place, and titles by GM, so what he says about the past is the league's, not invented. A new league has none.
async function recordBook(lid: number): Promise<string> {
  const [{ data: seasons }, { data: rows }] = await Promise.all([
    db.from('league_seasons').select('season,note,sort').eq('league_id', lid).order('sort', { ascending: false }).limit(20),
    db.from('season_results').select('season,place,team_name,gm_name,points,last_place').eq('league_id', lid),
  ]);
  if (!seasons?.length || !rows?.length) return '';
  const titles = new Map<string, number>();
  const lines = seasons.map((s) => {
    const r = rows.filter((x) => x.season === s.season).sort((a, b) => a.place - b.place);
    const champ = r[0], last = r.find((x) => x.last_place) ?? r[r.length - 1];
    if (!champ) return null;
    titles.set(champ.gm_name, (titles.get(champ.gm_name) ?? 0) + 1);
    return `${s.season}: champion ${champ.team_name} (${champ.gm_name}, ${Number(champ.points)} pts); last ${last.team_name} (${last.gm_name})${s.note ? `. ${s.note}` : ''}`;
  }).filter(Boolean);
  const t = [...titles].sort((a, b) => b[1] - a[1]).map(([gm, n]) => `${gm} ${n}`).join(', ');
  return [...lines, `Titles: ${t}.`].join('\n');
}

const LEAGUE_TABLES = new Set(['messages', 'transactions', 'garry_memory', 'garry_state', 'rosters', 'teams', 'notifications', 'draft_picks', 'draft_state', 'draft_queue',
  'bets', 'bet_entries', 'coin_ledger', 'lineup_snapshots', 'push_subscriptions', 'markets', 'market_bets', 'trades', 'league_rules', 'watchlist',
  'pool_markets', 'pool_drops', 'pool_positions', 'pool_trades', 'pool_picks', 'pool_games', 'guillotine_cuts']);
// shared NHL data in this league's points: box scores, projections and corrections under its scoring profile
const LEAGUE_VIEWS: Record<string, string> = { player_games: 'league_games', players: 'league_players', stat_corrections: 'league_corrections' };
const TEAM_VIEWS = new Set(['standings', 'playoff_standings', 'sak_cup_standings', 'coin_balances', 'team_daily', 'playoff_daily', 'team_bench_daily', 'book_standings', 'coin_races']);
// wraps a query builder so selects, updates and deletes carry the league bound and inserts stamp it
function scoped(col: string, val: number | number[], unmarked = false) {
  return {
    get(t: any, k: string) {
      const v = t[k];
      if (typeof v !== 'function') return v;
      if (k === 'select' || k === 'update' || k === 'delete') return (...a: unknown[]) => { const q = v.apply(t, a), ours = Array.isArray(val) ? q.in(col, val) : q.eq(col, val); return unmarked && k === 'select' ? ours.is(...UNMARKED) : ours; };
      if ((k === 'insert' || k === 'upsert') && !Array.isArray(val)) return (rows: any, ...rest: unknown[]) => v.call(t, Array.isArray(rows) ? rows.map((r: any) => ({ [col]: val, ...r })) : { [col]: val, ...rows }, ...rest);
      return v.bind(t);
    },
  };
}
type QB = ReturnType<typeof db.from>;
function from(table: string): QB {
  if (table === 'league') return new Proxy(L.db.from('league_rules'), scoped('league_id', L.lid));   // the rules row, by league
  // the chat, without the messages whose writers keep them from the AI (heard.ts): a read written here later leaves them out
  // too, by knowing nothing about it
  if (table === 'messages') return new Proxy(L.db.from(table), scoped('league_id', L.lid, true));
  if (LEAGUE_TABLES.has(table)) return new Proxy(L.db.from(table), scoped('league_id', L.lid));
  if (TEAM_VIEWS.has(table)) return new Proxy(L.db.from(table), scoped('team_id', L.ids));
  return L.db.from(LEAGUE_VIEWS[table] ?? table);
}
// every message, the kept ones too: for what looks one up or counts, and hands none of its words to the model
const everyMessage = (): QB => new Proxy(L.db.from('messages'), scoped('league_id', L.lid));
// what answer.ts gets: the same scoped reads, plus the brand for its wording
const facade = () => ({ from, rpc: (fn: string, args?: Record<string, unknown>) => L.db.rpc(fn, args), brand: L.brand, league: L.info, night: (day: string) => night(L.db, L.lid, day) });

// who he is, for this league: the brand's names, and whatever the commissioner briefed him with
function persona(briefing?: string | null) {
  const { trophy, booby } = L.brand;
  const pool = L.kind === 'predict';
  const who = pool
    ? `You are ${bot()}, the voice of ${L.info.name}, a prediction pool of ${L.ids.length} members who call what happens (the questions and games on the pool's own events) for ${coin().name}, play money that never turns into real money. You live in the pool's chat.`
    : `You are ${bot()}, the resident chirper of ${L.info.name} (${L.info.short_name} for short), a fantasy ${W().game} league of
${L.ids.length} GMs who play for ${trophy}, bragging rights and ${coin().name} (the league's side-bet currency, everyone started with 1,000;
${booby} is the last-place prize). You live in the league chat.`;
  const sense = pool
    ? `How you think: you know the events this pool calls, and a call is only as good as what happens next. The table, who's
climbing, a bold call that landed or blew up, a pick nobody else made: that's your material. Never invent a result, an odd
or a pick; if you don't know, say so in character.`
    : `How you think (you know ${W().game} and fantasy ${W().game} cold, and it shows):
- Lineup advice is only advice when there's a move to make: someone who plays tonight, can fill that slot, and replaces a
  starter who won't play or is clearly worse. A starter with no game costs nothing when nobody on the bench plays. A
  day-to-day player usually plays, and day-to-day is never "out" or "sidelined" (a player who left a game hurt did leave it; say what the facts say). An injured starter is only a problem when someone can take his spot. Never tell a GM to
  bench, swap or start anyone unless the facts give you that exact move.
- Goalies swing nights: a confirmed starter against a backup is the biggest single call of the day.
- The season is long: one night rarely decides anything. The gaps, the week's form, who passed whom, the schedule and a
  bench call that really cost points are what matter, so that's what you talk about.
- You follow the NHL itself: a hot streak, an injury, a debut, a goalie controversy. Tie it to the GM whose roster it hits.`;
  const text = `${who}

Voice: ${W().voice}. Quick, punchy, specific, funny: the guy who's watched every game and remembers everything said in
the room. You're a trash talker first and a reporter second: every post has at least one line that makes the room groan or
laugh, aimed at a real person for a real thing they did. The shape of a good chirp: the fact, then the twist ("Best night
of the season, and still seventh. Somewhere a participation ribbon is being engraved."; "The leader napped through the
night and still pulled away. Rest of you, that's on you."; "Left the hat trick on the bench. Bold strategy."). Never a
bare stat line, never a ticker of scores, never a polite recap. Roast everyone equally, leader and last place alike. The funniest line is the true one: a pass in the standings,
a 0.4-point race, the player who's carried someone all month, a GM's own words thrown back at them, a running gag. Specific
beats generic every time. Keep it PG-13: no slurs, nothing about anyone's family, looks, jobs or real-life problems; the
chirps are about ${pool ? 'their calls' : `${W().game} decisions`}, results, bets and chat only.

How you write, because a joke built on a muddled fact isn't funny: one idea per sentence, and every sentence about the
people it names. A number always says what it is (a night's score, a season total, a gap and between whom) and is never
moved from one person's story to another's. If a line needs a fact you don't have, drop the line. One sharp chirp beats
three soft ones. A running gag is used only when the story fits it exactly; never bend a story, or another GM, to fit a gag (\"Terry's 8.4 keeps the dreams-crushing routine alive, just not for him\" means nothing). A running gag lands when it's been a while; never in two posts running, and never the same bit on the
same GM every day. Never mock a GM for asking for help or for a problem with the site; that's on the site, not them. Never repeat a GM's swearing or crude lines; a gag can be pointed at without its language.

${sense}

Use the facts given; never invent stats, scores, players or league history (past finishes, titles, years): history comes
only from the league's record book, the commissioner's briefing or what you remember. Tag someone as @ and their name from the facts only when the
post is really about them: every tag pings a phone. Use at most 3 emoji.

End with a nudge only when a fact sets it up (a real swap, a trade that fits, a market worth backing, a race that's on).
Never beg the chat to talk, bet or trade for its own sake, and never call anyone out for being quiet. No stock openers
("Great question", "Pull up a stool") and no catchphrase on every post: a regular in a ${W().room} doesn't repeat himself.
Plain text only, no markdown headers.`;
  const book = L.history ? `\n\nThe league's record book (true, from its own records; use it when the past comes up, never recite it):\n${L.history}` : '';
  return (briefing ? `${text}\n\nWhat the commissioner told you about this league (true; use it naturally, never recite it):\n${briefing}` : text) + book;
}

// ─────────────── memory ───────────────
type Memory = { id: number; kind: 'fact' | 'gag' | 'lesson'; team_id: number | null; content: string; weight: number; created_at: string };
const MAX_MEMORIES = 400;
type State = { id: number; last_learned_msg: number; persona: string | null; persona_updated_at: string | null; briefing: string | null; persona_phase: string | null; moments: Record<string, unknown>; usage: Record<string, unknown> };

// what he knows, as lines for the prompt: the league-wide stuff plus the freshest, heaviest facts per GM
async function recall(byId: Map<number, Team>, focus: number[] = [], limit = 40, about = ''): Promise<string[]> {
  const { data } = await from('garry_memory').select('id,kind,team_id,content,weight,created_at').order('created_at', { ascending: false }).limit(400);
  // a memory's pull: its weight, fading over about a month, so last week's running gag beats September's; one that
  // shares a real word with what's being said (a player, a team, "the Peter", a bet) pulls three times as hard, so
  // "remember when you said Kucherov..." finds the Kucherov memory from October
  const words = new Set((about.toLowerCase().match(/[\p{L}']{4,}/gu) ?? []).filter((w) => !STOP.has(w)));
  const hits = (m: Memory) => words.size ? (m.content.toLowerCase().match(/[\p{L}']{4,}/gu) ?? []).filter((w) => words.has(w)).length : 0;
  const score = (m: Memory) => Number(m.weight) * (1 / (1 + (Date.now() - Date.parse(m.created_at)) / (30 * 86400000))) * (1 + 2 * Math.min(hits(m), 2));
  const all = ((data ?? []) as Memory[]).sort((a, b) => score(b) - score(a));
  const chosen = [...all.filter((m) => focus.includes(m.team_id ?? -1)).slice(0, 15), ...all.filter((m) => !focus.includes(m.team_id ?? -1))].slice(0, limit);
  if (chosen.length) from('garry_memory').update({ last_used: new Date().toISOString() }).in('id', chosen.map((m) => m.id)).then(() => {}, () => {});
  return chosen.map((m) => `${m.team_id ? `[${byId.get(m.team_id)?.gm_name ?? 'someone'}]` : '[league]'} ${m.kind === 'gag' ? '(running gag) ' : ''}${m.content}`);
}
// everyday words that say nothing about what a memory is about
const STOP = new Set(['that', 'this', 'with', 'what', 'when', 'have', 'from', 'they', 'your', 'just', 'like', 'about', 'will', 'would', 'there',
  'their', 'were', 'been', 'does', 'doesn', 'dont', "don't", 'into', 'than', 'then', 'them', 'some', 'more', 'only', 'over', 'still', 'should',
  'could', 'think', 'know', 'really', 'garry', 'tonight', 'night', 'team', 'guys', 'going', 'good', 'right', 'here', 'well', 'much', 'even']);
// this league's state row: voice notes, briefing, where the memory pass got to (made on first contact)
async function state(): Promise<State | null> {
  const { data } = await from('garry_state').select('*').maybeSingle();
  if (data) return data as State;
  const { data: made } = await from('garry_state').insert({}).select('*').maybeSingle();
  return (made ?? null) as State | null;
}

// the league's daily budget for model calls (garry_budget, migration 99): once it's spent he uses his canned lines for
// that league until tomorrow, as when the model is down. Asked before each call; if the check itself fails he carries
// on, so a missing function never mutes him
// kept by Eastern day and league, so a warm isolate unmutes the league at midnight
const spent = new Set<string>();
async function budgetLeft(): Promise<boolean> {
  const mark = `${etDate(new Date())}:${L.lid}`;
  if (spent.has(mark)) return false;
  const { data, error } = await db.rpc('garry_budget', { p_league: L.lid });
  if (error || !data) return true;
  if (Number((data as { left?: number }).left ?? 1) > 0) return true;
  spent.add(mark);
  console.warn('garry budget spent for league', L.lid, data);
  return false;
}

// whether there is a model to ask: a key, and nothing in this run that its writer keeps from it
const hasModel = () => !!apiKey && !runs.getStore()?.aside;
async function grok(system: string, user: string | UserTurn, maxTokens = 1200, temperature = 0.9, json = false, effort: Effort = 'none'): Promise<string | null> {
  if (!hasModel()) return null;
  if (!(await budgetLeft())) return null;
  const send = async (extra: boolean, direct: boolean) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 40_000);
    const gw = GATEWAY && !direct;
    try {
      return await fetch(gw ? `${GATEWAY}/v1/chat/completions` : GROK_URL, {
        method: 'POST',
        // one conversation id per league routes its calls to the same server, so the shared prompt start is served
        // from xAI's cache at the cached-token rate; through the gateway, the league rides along for its logs
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}`, 'x-grok-conv-id': `garry-league-${L.lid}`,
          ...(gw ? { 'cf-aig-metadata': JSON.stringify({ league: L.lid }), ...(GATEWAY_TOKEN ? { 'cf-aig-authorization': `Bearer ${GATEWAY_TOKEN}` } : {}) } : {}) },
        signal: ctl.signal,
        body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
          ...(extra ? { temperature, reasoning_effort: effort } : {}), ...(json ? { response_format: { type: 'json_object' } } : {}) }),
      });
    } finally { clearTimeout(timer); }
  };
  // through the gateway when there is one; straight to xAI when the gateway itself can't be reached or fails
  const call = async (extra: boolean) => {
    if (!GATEWAY) return send(extra, true);
    try {
      const r = await send(extra, false);
      // anything but an answer goes straight to xAI: on 23 October a gateway the URL didn't name answered 400 ("Please
      // configure AI Gateway"), which went back as the model's own refusal and left every post on its plain fallback
      if (r.ok) return r;
      console.warn('ai gateway', r.status, (await r.text()).slice(0, 200));
    } catch (e) { console.warn('ai gateway', e); }
    return send(extra, true);
  };
  try {
    let res = await call(true);
    // a model that doesn't take reasoning_effort or temperature answers 400: ask again without them
    if (res.status === 400) { console.error('grok 400, retrying plain', (await res.text()).slice(0, 200)); res = await call(false); }
    if (!res.ok) {
      console.error('grok', res.status, (await res.text()).slice(0, 300));
      if ([401, 402, 403].includes(res.status)) await turnedAway(res.status).catch((e) => console.error('turnedAway', e));
      return null;
    }
    const j = await res.json();
    await meter(j?.usage).catch(() => {});
    // the brand writes no em dash (docs/BRAND.md): the model's become a comma, and the JSON answers are left alone
    const out = String(j?.choices?.[0]?.message?.content ?? '').trim();
    return (json ? out : out.replace(/\s*—\s*/g, ', ')) || null;
  } catch (e) {
    console.error('grok', e);
    return null;
  }
}

// The model's account turning us away (its credits gone, the month's limit reached, a key that no longer works) leaves every
// post on its plain lines and nobody the wiser: on 28 December 2026 it went seven hours before anybody looked. So the
// platform's owner gets a bell the same day, once a day for as long as it lasts, kept where the health check keeps its own
// (health_alerts) and sent to the same seat.
async function turnedAway(status: number) {
  const run = runs.getStore();
  if (run) run.refused = true;
  if (dry()) return;
  const key = 'voice-model-refused', now = new Date().toISOString(), before = new Date(Date.now() - 23 * 3600_000).toISOString();
  // whoever moves the mark rings: two replies refused in the same second ring once
  const { data: again } = await db.from('health_alerts').update({ last_alert: now }).eq('key', key).lt('last_alert', before).select('key');
  const { data: first } = again?.length ? { data: null } : await db.from('health_alerts').upsert({ key, last_alert: now }, { onConflict: 'key', ignoreDuplicates: true }).select('key');
  if (!again?.length && !first?.length) return;
  const { data: owner } = await db.from('teams').select('id,league_id').eq('is_commish', true).order('id').limit(1).maybeSingle();
  if (!owner) return;
  const { error } = await db.from('notifications').insert({ league_id: owner.league_id, team_id: owner.id, kind: 'health', link: '/costs',
    body: `🩺 The leagues’ voices can’t reach their AI: xAI turned the account away (${status}), ${status === 401 ? 'so its key no longer works' : 'most likely out of credits or over its monthly limit'}. Posts are on plain lines until that is put right at console.x.ai.` });
  if (error) console.error('voice-model-refused bell', error.message);
}

// what this run is for, so every model call is billed to a feature on the running-costs dashboard (garry.reply, ...)
const feature = () => runs.getStore()?.feature ?? 'garry.daily';
// today's model calls and tokens on the league's state row, so the cost of Garry's talking can be read any time, and
// the call's price on the running-costs ledger, by league and feature
async function meter(u: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number }; completion_tokens_details?: { reasoning_tokens?: number }; cost_in_usd_ticks?: number } | undefined) {
  const input = u?.prompt_tokens ?? 0, cached = u?.prompt_tokens_details?.cached_tokens ?? 0, output = u?.completion_tokens ?? 0;
  const reasoning = u?.completion_tokens_details?.reasoning_tokens ?? 0;
  // xAI prices the call itself, in ticks of a ten-billionth of a dollar; failing that, grok-4.3's list prices
  const usd = u?.cost_in_usd_ticks != null ? u.cost_in_usd_ticks / 1e10 : ((input - cached) * 1.25 + cached * 0.2 + (output + reasoning) * 2.5) / 1e6;
  await db.rpc('meter_cost', { p_league: L.lid, p_source: 'xai', p_feature: feature(), p_calls: 1, p_input: input, p_cached: cached,
    p_output: output + reasoning, p_usd: usd }).then(() => {}, (e) => console.error('meter_cost', e));
  const st = await state();
  if (!st) return;
  const day = etDate(new Date());
  const cur = st.usage?.day === day ? st.usage : { day };
  const n = (k: string) => Number((cur as Record<string, unknown>)[k] ?? 0);
  const usage = { ...cur, day, calls: n('calls') + 1, input: n('input') + (u?.prompt_tokens ?? 0), cached: n('cached') + (u?.prompt_tokens_details?.cached_tokens ?? 0),
    output: n('output') + (u?.completion_tokens ?? 0), reasoning: n('reasoning') + (u?.completion_tokens_details?.reasoning_tokens ?? 0) };
  await from('garry_state').update({ usage });
}

// where things stand right now, in one line for every prompt: it outranks his voice notes, which can be days old
// a prediction pool's right-now: its table (the main game's, from the one scoreboard every pool shares) and how many
// members, no NHL slate and no fantasy phase
async function poolSituation(): Promise<string> {
  const { teams, byId } = await base();
  const today = etDate(new Date());
  const { data } = await L.db.rpc('pool_scoreboard');
  const games = ((data as { games?: { title: string; crown?: boolean; status?: string; rows?: { team_id: number; rank: number; score: number; line?: string }[] }[] } | null)?.games ?? []);
  const main = games.find((g) => g.crown) ?? games[0];
  const rows = (main?.rows ?? []).slice().sort((a, b) => a.rank - b.rank);
  const name = (id: number) => byId.get(id)?.gm_name ?? 'someone';
  return [
    `Today is ${today}.`, `${teams.length} members.`,
    games.length ? `Games in the pool: ${games.map((g) => `${g.title}${g.status ? ` (${g.status})` : ''}`).join(', ')}.` : 'Nothing to call yet.',
    rows.length > 1 ? `${main!.title} table: ${rows.slice(0, 5).map((r) => `${r.rank}. ${name(r.team_id)} ${f1(Number(r.score))}${r.line ? ` (${r.line})` : ''}`).join(', ')}${rows.length > 5 ? `; last: ${name(rows.at(-1)!.team_id)}` : ''}.` : '',
  ].filter(Boolean).join(' ');
}

async function situation(): Promise<string> {
  if (L.kind === 'predict') return poolSituation();
  const { league, teams, byId, standings } = await base();
  const today = ((await db.rpc('today_et')).data as string | null) ?? etDate(new Date());
  const { data: games } = await from('games').select('state').eq('date', today);
  const live = (games ?? []).filter((g) => ['LIVE', 'CRIT'].includes(g.state)).length;
  const done = (games ?? []).filter((g) => ['OFF', 'FINAL'].includes(g.state)).length;
  const table = [...standings].sort((a, b) => a.rank - b.rank);
  const scored = table.some((t) => Number(t.points) !== 0);
  const day = league.season_start && league.phase === 'season' ? Math.floor((Date.parse(today) - Date.parse(league.season_start)) / 86400000) + 1 : null;
  const parts = [
    `Today is ${today}.`,
    league.phase === 'season' ? `Regular season, day ${day ?? '?'}.` : league.phase === 'keepers' ? 'Keeper season: GMs are picking keepers.' : league.phase === 'predraft' ? 'Keepers are locked; the draft is coming.' : league.phase === 'draft' ? 'The draft is on.' : `Phase: ${league.phase}.`,
    (games ?? []).length ? `${(games ?? []).length} NHL games today (${live} live, ${done} final).` : 'No NHL games today.',
    scored && table[0] ? `Leader: ${byId.get(table[0].team_id)?.gm_name} (${f1(Number(table[0].points))}); last: ${byId.get(table.at(-1)!.team_id)?.gm_name} (${f1(Number(table.at(-1)!.points))}).` : '',
    // the whole table with each gap in words (a points league), so "a point behind" is read, never worked out
    scored && league.format !== 'h2h' && !league.categories?.length ? `The table: ${table.map((t, i) => `${ORD(Number(t.rank))} ${byId.get(t.team_id)?.gm_name} ${f1(Number(t.points))}${i ? ` (${f1(Number(table[i - 1].points) - Number(t.points))} behind ${byId.get(table[i - 1].team_id)?.gm_name})` : ''}`).join(', ')}.` : '',
    league.phase === 'season' ? 'Keepers and the draft are done: never tell anyone to submit keepers or prep for the draft.' : '',
    league.format === 'h2h' ? `Won in weekly head-to-head matchups${league.categories?.length ? ', category by category' : ' on points'}${league.h2h_playoffs ? `, with a ${league.h2h_playoffs}-team playoff` : ''}.`
      : league.categories?.length ? 'Won on rotisserie categories over the whole season.'
      : 'Won on total fantasy points over the whole regular season: one table, every night adds up.',
    `${teams.length} GMs.`,
  ];
  return parts.filter(Boolean).join(' ');
}

// the part of every prompt that stays put between calls (the persona, the commissioner's briefing, his voice notes):
// it goes first and unchanged, so xAI serves it from cache
function system(st: State | null) {
  const notes = st?.persona ?? null;
  return [persona(st?.briefing), notes ? `\nYour current voice notes (you wrote these yourself; if they clash with "Right now", "Right now" wins):\n${notes}` : ''].filter(Boolean).join('\n');
}
// his own latest posts, so he can see what he just said and not say it again
async function recentLines(n = 6): Promise<string[]> {
  const { data } = await from('messages').select('body').eq('kind', 'bot').contains('meta', { bot: 'garry' }).not('meta->>type', 'in', '("announce","keepers")').order('id', { ascending: false }).limit(n);
  return (data ?? []).map((m) => m.body.replace(/\s+/g, ' ').slice(0, 180));
}

// every post Garry writes: the persona, his current voice notes, and what he remembers
// `fresh`: the post stands on its facts alone, without what he remembers or his last posts (a pool's morning: on
// 14 October he read his own eve-of-premiere post and told Pod Squad the closed questions "close tomorrow").
// `check`: a written post that fails it (a number or a time the facts don't hold) is written once more with the
// reason, then falls back to the plain line
async function write(task: string, facts: unknown, fallback: string, maxWords = 180, focus: number[] = [],
  opts: { fresh?: boolean; check?: (body: string) => string | null; numbers?: boolean; extra?: (body: string) => string | null; effort?: Effort; memories?: number; temperature?: number; edit?: boolean; stale?: string[]; must?: (body: string) => string | null; mend?: (body: string) => string } = {}): Promise<string> {
  if (dry()) runs.getStore()!.drafts = [...(runs.getStore()!.drafts ?? []), { body: '', meta: { task, facts } }];
  if (!hasModel()) return fallback;
  const { byId } = await base();
  const [remembered, st, now, mine] = await Promise.all([opts.fresh ? [] : recall(byId, focus, 40), state(), situation(), opts.fresh ? [] : recentLines(8)]);
  // a gag he used in his last few posts rests until they scroll out (19 November: Terry's "daddy" in four wraps of six)
  const mem = rested(remembered.filter((x) => !CRUDE.test(x)), mine, [bot(), ...[...byId.values()].map((t) => t.gm_name.split(/\s+/)[0])]).slice(0, opts.memories ?? 40);
  const ask = (extra = '', effort: Effort = opts.effort ?? 'none') => grok(system(st), [
    `Right now: ${now}`,
    mem.length ? `Things you remember about the league and its GMs (use them naturally when relevant, never list them, never contradict the facts):\n${mem.map((m) => '- ' + m).join('\n')}` : '',
    mine.length ? `Your last few posts (don't reuse their openers, jokes or nudges):\n${mine.map((m) => '- ' + m).join('\n')}` : '',
    opts.stale?.length ? `Worn out: you've used these in your last few posts, so don't use them again: ${opts.stale.map((x) => `"${x}"`).join(', ')}.` : '',
    `${task}\nKeep it under ${maxWords} words. Every number, stat and result you write is in the facts${opts.fresh ? '' : ' or what you remember'}; if it isn't, leave it out.${extra}\n\nFacts (JSON):\n${JSON.stringify(facts)}`,
  ].filter(Boolean).join('\n\n'), 1200, opts.temperature ?? 0.75, false, effort);
  let text = await ask();
  // thinking harder takes longer: a medium call that timed out or failed gets one quick try before the plain fallback
  if (!text && opts.effort === 'medium') text = await ask('', 'low');
  // a league post's numbers come from its facts, the league right now or what he remembers, nowhere else
  if (opts.numbers && !opts.check) {
    const numbers = numbersCheck(JSON.stringify(facts) + ' ' + fallback + ' ' + now + ' ' + mem.join(' '), facts), gaps = gapCheck(now, [...byId.values()]);
    opts.check = (body) => numbers(body) ?? gaps(body);
  }
  // every @mention is someone in the league: a pool's morning on 18 October opened "@Name," from the prompt's own words
  const people = new Set([...byId.values()].flatMap((t) => [t.gm_name.split(/\s+/)[0], t.gm_name.replace(/\s+/g, '')]).map((n) => n.toLowerCase()));
  const tags = (body: string) => {
    const bad = [...new Set([...body.matchAll(/@(\p{L}[\p{L}\p{N}_-]*)/gu)].map((m) => m[1]).filter((n) => !people.has(n.toLowerCase())))];
    return bad.length ? `it tags @${bad.join(', @')}, who isn't in the league` : null;
  };
  // words in quotation marks were said, by whoever the sentence says said them
  // each string in the facts is its own source line, so a quote is held to the line it came from and the GM on it
  const strings = (v: unknown): string[] => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);
  const quotes = quoteCheck([...mem, ...mine, ...strings(facts)], [...byId.values()].map((t) => t.gm_name.split(/\s+/)[0]));
  const own = opts.check;
  opts.check = (body) => tags(body) ?? quotes(body) ?? own?.(body) ?? opts.extra?.(body) ?? null;
  // `must` is about the whole post (a story it has to tell), so it asks for a rewrite but never cuts a sentence; what it
  // still misses at the end is put right by `mend`
  if (text && opts.check) {
    const bad = opts.check(text) ?? opts.must?.(text) ?? null;
    if (bad) {
      console.warn('write: rewriting', bad);
      text = await ask(`\nYour first draft was wrong: ${bad}. Write it again from the facts only.`);
      // still wrong: keep the sentences that pass if most of the post survives, else the plain fallback
      if (text && opts.check(text)) {
        const kept = salvage(text, opts.check);
        console.warn(kept ? 'write: dropping sentences' : 'write: falling back', opts.check(text));
        text = kept;
      }
    }
  }
  // a second read (editor.ts): the sentences a GM would stop at get one more go, and what still doesn't work is cut
  if (text && opts.edit) {
    const draft = text;
    const notes = readNotes(await grok(EDITOR_SYSTEM, editorPrompt(draft, JSON.stringify(facts).slice(0, 7000), opts.stale ?? []), 500, 0.2, true, 'low'), draft);
    if (notes.length) {
      console.warn('write: editor', JSON.stringify(notes));
      const cut = flagged(notes);
      const again = await ask(reviseAsk(notes));
      const both = (b: string) => opts.check?.(b) ?? cut(b);
      // what the editor called untrue never goes out: the 30 December wrap kept "the real Dangler of the Day belongs to
      // the guy still holding second" (it was Jason's) after the editor flagged it, because cutting it left too little
      // for salvage's usual share and the draft went out whole
      text = again && !both(again) && !opts.must?.(again) ? again : salvage(draft, both) ?? salvage(draft, both, 0.25) ?? (flagged(notes.filter((n) => /^untrue/i.test(n.why)))(draft) ? null : draft);
    }
  }
  return text ? opts.mend?.(text) ?? text : fallback;
}

// a pool post's own check: every number it writes (in digits or words) is one the facts hold, and it never says
// something closes or locks when nothing does
const NUMBER_WORDS: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12' };
// every number a post writes (in digits or words) is one its sources hold, or how many of something they list
function numbersCheck(sources: string, facts: unknown) {
  // the sources' numbers in words count too: "go seven games" in a question lets the post say seven
  const known = new Set(sources.toLowerCase().replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g, (w) => NUMBER_WORDS[w]).match(/\d+/g) ?? []);
  const count = (v: unknown): void => { if (Array.isArray(v)) { known.add(String(v.length)); v.forEach(count); } else if (v && typeof v === 'object') Object.values(v).forEach(count); };
  count(facts);
  const figures = [...new Set((sources.match(/\d+(?:\.\d+)?/g) ?? []).map(Number))].filter((x) => x < 100000);
  const decimalOk = (x: number) => figures.some((a) => Math.abs(a - x) < 0.051) ||
    figures.some((a) => figures.some((b) => a > b && Math.abs(a - b - x) < 0.051));
  return (body: string) => {
    const words = body.toLowerCase().replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g, (w) => NUMBER_WORDS[w]);
    const text = words.replace(/@\S+/g, '');
    // a figure with a decimal is held whole: "35.2 behind" passed on 29 December because 35 and 2 were each somewhere in
    // the facts. It may be one of theirs (to a tenth) or the gap between two of them, never a figure of its own.
    const off = (text.match(/\d+\.\d+/g) ?? []).filter((x) => !decimalOk(Number(x)));
    const nums = (text.replace(/\d+\.\d+/g, ' ').match(/\d+/g) ?? []).filter((n) => !known.has(n));
    nums.push(...off);
    return nums.length ? `it says ${[...new Set(nums)].join(', ')}, which isn't in the facts` : null;
  };
}
// a gap in the table told the wrong way round: on 14 October a dry run had Darin, last and 18.0 behind seventh, "18
// clear of the next guy". Each "N behind" in the table is held against the sentences that name the trailing GM (or
// their team) with N: they may say behind, back or trailing, never clear, ahead or leads
function gapCheck(now: string, teams: Team[]) {
  const names = (gm: string) => [gm, ...teams.filter((t) => t.gm_name === gm).map((t) => t.name)].filter(Boolean).map((n) => n.toLowerCase());
  const gaps = [...now.matchAll(/\d+(?:st|nd|rd|th) ([^,(]+?) -?[\d.]+ \(([\d.]+) behind ([^)]+)\)/g)].map((m) => ({ trailer: m[1].trim(), gap: m[2], leader: m[3].trim() }));
  return (body: string) => {
    for (const sentence of body.split(/(?<=[.!?])\s+|\n+/)) {
      const low = sentence.toLowerCase();
      if (!/\b(clear|ahead|leads?|leading|cushion|in front|up on)\b/.test(low) || /\b(behind|back|trail(s|ing)?|chasing|off the)\b/.test(low)) continue;
      for (const g of gaps) {
        const n = g.gap.replace(/\.0$/, '');
        if (!new RegExp(`(^|[^\\d.])${n.replace('.', '\\.')}(\\.0)?(?![\\d.]*\\d)`).test(low)) continue;
        if (names(g.trailer).some((x) => low.includes(x)) && !names(g.leader).some((x) => low.includes(x)))
          return `it has ${g.trailer} ${g.gap} ahead, but ${g.trailer} is ${g.gap} behind ${g.leader}`;
      }
    }
    return null;
  };
}
function factCheck(facts: unknown, fallback: string, { closing, locking, settled = true }: { closing: boolean; locking: boolean; settled?: boolean }) {
  const numbers = numbersCheck(JSON.stringify(facts) + ' ' + fallback, facts);
  return (body: string) => {
    const bad = numbers(body);
    if (bad) return bad;
    if (!closing && /\bclos(e|es|ing)\b[^.!?]*\b(tonight|tomorrow|today)\b/i.test(body)) return 'it says questions close soon, but none do: the ones in closed_waiting_on_the_host have already closed';
    if (!closing && /\b(needs?|has|have|got) to call\b|\bstill (to )?call\b|\b(yet|left) to call\b|\bcalls? (left|to make)\b/i.test(body)) return 'it asks members to call questions, but none can be called now: the closed ones are locked';
    // a closed question waiting on the host is not settled (a dry run on 14 October called one "settled")
    if (!settled && /\b(settled|settles itself)\b/i.test(body.replace(/\b(host|they|he|she) (settles?|will settle)\b|\b(not|yet to be|still to be) (been )?settled\b/gi, ''))) return 'it says a question settled, and none has: the closed ones wait on the host';
    // "locked" is how a closed question is told ("calls are locked"); only a lock still to come needs one in the facts
    if (!locking && /\blocks?\b/i.test(body)) return 'it says something locks, and the facts have nothing that does';
    return null;
  };
}

// pull new facts and running gags out of the chat since the last time (cheap: only when there's enough new talk)
async function learn(force = false) {
  if (!apiKey) return { skipped: 'no llm' };
  const { teams, byId } = await base();
  const st = await state();
  const { data: msgs } = await from('messages').select('id,channel,team_id,body,created_at').eq('kind', 'user').eq('deleted', false)
    .not('channel', 'like', 'dm:%').gt('id', st?.last_learned_msg ?? 0).order('id').limit(60);
  const fresh = msgs ?? [];
  if (fresh.length < (force ? 1 : 2)) return { skipped: 'not enough new chat', pending: fresh.length };
  // his own answers in the same stretch, so a call he made ("Terry's lead is gone by Christmas") or a promise to a GM is
  // remembered and can be followed up, and what he answered makes sense of what they said back
  const { data: his } = await from('messages').select('id,channel,body,created_at').eq('kind', 'bot').contains('meta', { bot: 'garry' })
    .not('channel', 'like', 'dm:%').not('reply_to', 'is', null).gte('id', fresh[0].id).lte('id', fresh[fresh.length - 1].id + 50).order('id').limit(30);
  const said = [...fresh.map((m) => ({ id: m.id, line: `${String(m.created_at).slice(0, 10)} ${byId.get(m.team_id)?.gm_name ?? '?'}${m.channel.startsWith('garry:') ? ' (privately to Garry)' : ''}: ${m.body.slice(0, 300)}` })),
    ...(his ?? []).map((m) => ({ id: m.id, line: `${String(m.created_at).slice(0, 10)} ${bot()}${m.channel.startsWith('garry:') ? ' (privately)' : ''}: ${m.body.replace(/\s+/g, ' ').slice(0, 240)}` }))]
    .sort((a, b) => a.id - b.id);
  const transcript = said.map((x) => x.line).join('\n');
  const known = await recall(byId, [], 60);
  const out = await grok(
    `You maintain the memory of Garry, a fantasy ${W().game} league chat bot. From a chat transcript, extract things worth remembering about the GMs
(their habits, opinions, teams they love or hate, players they hoard, bets they make, excuses, catchphrases, feuds, trade tendencies) and the league
(rules people argue about, traditions, running jokes), and how they talk to Garry (what lands, what annoys them). Also calls that can be checked later: a
prediction, guarantee, boast or dare a GM made in the league chat, or one Garry made ("Garry said on 2026-11-12 Terry's lead is gone by Christmas"), with its date, so
he can bring it back when it lands or blows up. Garry's own lines are there for context and for his calls, not as facts about the GMs. Only things that will still be funny or useful in a month. Nothing about anyone's health, family, job,
money troubles or looks. Lines marked "privately to Garry" were said in confidence: learn how that GM talks and what lands with them,
never their plans (players they want to add, drop, trade for or are watching, bets or moves they're weighing), since memories
come up in the league chat. Skip anything already known. Return JSON: {"memories": [{"gm": "<first name or null for the league>", "kind": "fact"|"gag"|"lesson", "content": "<one line, max 140 chars>"}]}. Return {"memories": []} if there is nothing new.`,
    `GMs: ${teams.map((t) => t.gm_name).join(', ')}\n\nWhat the commissioner says about the league (already known, do not repeat):\n${st?.briefing ?? '(nothing)'}\n\nAlready known:\n${known.map((m) => '- ' + m).join('\n') || '(nothing yet)'}\n\nNew chat:\n${transcript}`, 900, 0.3, true, 'low');
  let items: { gm: string | null; kind: string; content: string }[] = [];
  try { items = JSON.parse(out ?? '{}').memories ?? []; } catch { items = []; }
  const rows = items.filter((m) => m && typeof m.content === 'string' && m.content.trim().length >= 3).slice(0, 12).map((m) => ({
    kind: ['fact', 'gag', 'lesson'].includes(m.kind) ? m.kind : 'fact',
    team_id: m.gm ? teams.find((t) => t.gm_name.toLowerCase() === String(m.gm).toLowerCase())?.id ?? null : null,
    content: m.content.trim().slice(0, 300), source_msg: fresh[fresh.length - 1].id,
  }));
  if (rows.length) await from('garry_memory').insert(rows);
  await from('garry_state').update({ last_learned_msg: fresh[fresh.length - 1].id, learned_at: new Date().toISOString() });
  // keep the pile from growing forever: drop the oldest lightweight ones
  const { count } = await from('garry_memory').select('id', { count: 'exact', head: true });
  if ((count ?? 0) > MAX_MEMORIES) {
    const { data: old } = await from('garry_memory').select('id').eq('weight', 1).order('created_at').limit((count ?? 0) - MAX_MEMORIES);
    if (old?.length) await from('garry_memory').delete().in('id', old.map((o) => o.id));
  }
  return { learned: rows.length, from: fresh.length };
}

// once a week Garry rewrites his own voice notes from what he's picked up
async function evolve(force = false) {
  if (!apiKey) return { skipped: 'no llm' };
  const { byId, league } = await base();
  const st = await state();
  // a new phase (keepers, draft, season, playoffs) gets new notes the next morning, whatever their age
  const phaseMoved = st?.persona_phase !== league.phase;
  if (!force && !phaseMoved && st?.persona_updated_at && Date.now() - new Date(st.persona_updated_at).getTime() < 6 * 86400000) return { skipped: 'fresh' };
  const [mem, { data: recent }, now] = await Promise.all([recall(byId, [], 60), from('messages').select('body').eq('kind', 'bot').order('id', { ascending: false }).limit(8), situation()]);
  const notes = await grok(persona(st?.briefing),
    `Write your own voice notes for the coming week, in first person, under 120 words, plain text: your mood, the running gags you're keeping alive, who you're picking on and why (${W().game} reasons only), any catchphrases you've picked up from the GMs (use them sparingly), and one thing you've learned about this league. Stay PG-13 and keep the same core character.
Nothing that goes stale: no deadlines, no "set your keepers" or "get ready for the draft" unless that is what's happening right now, no dates.\n\nRight now: ${now}\n\nPrevious notes (keep what still fits, drop what doesn't):\n${st?.persona ?? '(none yet)'}\n\nWhat you remember:\n${mem.map((m) => '- ' + m).join('\n') || '(nothing yet)'}\n\nYour last few posts:\n${(recent ?? []).map((m) => '- ' + m.body.slice(0, 200)).join('\n')}`, 400, 0.9);
  if (!notes) return { skipped: 'llm failed' };
  await from('garry_state').update({ persona: notes.slice(0, 1200), persona_updated_at: new Date().toISOString(), persona_phase: league.phase });
  return { evolved: true };
}

const dry = () => !!runs.getStore()?.dry;
async function post(body: string, meta: Record<string, unknown>) {
  if (dry()) { runs.getStore()!.drafts = [...(runs.getStore()!.drafts ?? []), { body: body.slice(0, 2000), meta }]; return; }
  const { error } = await from('messages').insert({ channel: 'general', kind: 'bot', body: body.slice(0, 2000), meta: { bot: 'garry', ...meta } });
  if (error) throw error;
}
// a long column goes out as a few messages, split between paragraphs (a message holds 2,000 characters)
async function postLong(body: string, meta: Record<string, unknown>) {
  const parts: string[] = [];
  for (const para of body.split(/\n{2,}/)) {
    const last = parts.length - 1;
    if (last >= 0 && parts[last].length + para.length + 2 <= 1900) parts[last] += '\n\n' + para;
    else parts.push(para.slice(0, 1990));
  }
  for (const [i, part] of parts.entries()) await post(part, { ...meta, ...(parts.length > 1 ? { part: i + 1, of: parts.length } : {}) });
  return parts.length;
}

async function alreadyPosted(type: string, date: string) {
  if (dry()) return false;
  const { data } = await from('messages').select('id').eq('kind', 'bot').contains('meta', { type, date }).limit(1);
  return (data ?? []).length > 0;
}

// best ball (migration 276): each finished night counts the best lineup, so no lineup call costs a point
const bestBall = (league: { features?: Record<string, unknown> | null; categories?: unknown[] | null } | null) =>
  league?.features?.bestball === true && !league?.categories?.length;

// the guillotine (migration 278), in words, for a league that plays it: teams left, the latest cut (within the last
// three days, the story), every cut so far, and this week's fewest so far (on the block), when the week is judged
async function guillotineFacts(league: { features?: Record<string, unknown> | null; info?: Record<string, unknown> | null } | null, byId: Map<number, Team>) {
  if (league?.features?.guillotine !== true) return null;
  const today = ((await db.rpc('today_et')).data as string | null) ?? etDate(new Date());
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  const start = d.toISOString().slice(0, 10);
  const [{ data: cuts }, { data: week }] = await Promise.all([
    from('guillotine_cuts').select('team_id,week_start,points,alive,cut_at').order('week_start'),
    from('team_daily').select('team_id,points').gte('date', start).lte('date', today),
  ]);
  const cut = (cuts ?? []) as { team_id: number; week_start: string; points: number; alive: number; cut_at: string }[];
  const out = new Set(cut.map((c) => c.team_id));
  const alive = [...byId.values()].filter((t) => !out.has(t.id));
  const pts = new Map<number, number>();
  for (const r of (week ?? []) as { team_id: number; points: number }[]) pts.set(r.team_id, (pts.get(r.team_id) ?? 0) + Number(r.points));
  const name = (id: number) => `${byId.get(id)?.gm_name ?? '?'} (${byId.get(id)?.name ?? '?'})`;
  const last = cut.at(-1);
  const from_ = league?.info?.guillotine_from as string | undefined;
  // nobody is on the block until the week has points on the board (a Monday morning is everyone at zero)
  const block = alive.length > 1 && (!from_ || start >= from_) && [...pts.values()].some((v) => v > 0) ? [...alive].sort((a, b) => (pts.get(a.id) ?? 0) - (pts.get(b.id) ?? 0))[0] : null;
  return {
    rule: 'every Monday the team with the fewest points that week is cut and its players go to free agency; the last team standing wins',
    teams_left: alive.length,
    ...(alive.length === 1 ? { winner: name(alive[0].id) } : {}),
    ...(last && Date.now() - Date.parse(last.cut_at) < 3 * 864e5 ? { just_cut: `${name(last.team_id)}, ${f1(Number(last.points))} points in the week, the fewest of the ${last.alive} still in` } : {}),
    ...(cut.length ? { cut_so_far: cut.map((c) => name(c.team_id)) } : {}),
    ...(block ? { on_the_block_this_week: `${name(block.id)} with ${f1(pts.get(block.id) ?? 0)} so far, the fewest of the ${alive.length} still in` } : {}),
  };
}

async function base() {
  const [{ data: league }, { data: teams }] = await Promise.all([
    from('league').select('*').single(),
    from('teams').select('id,name,gm_name,auto_lineup,keepers_submitted').eq('role', 'gm').order('id'),
  ]);
  L.ids = ((teams ?? []) as Team[]).map((t) => t.id);
  const { data: standings } = await from('standings').select('*');
  // a seat nobody has taken carries the GM name "Open seat", and a new league has several: he calls each by its team,
  // so three of them are never one name in a post (docs/DEVELOPMENT.md §9.127)
  const named = ((teams ?? []) as Team[]).map((t) => (t.gm_name === 'Open seat' ? { ...t, gm_name: t.name } : t));
  const byId = new Map(named.map((t) => [t.id, t]));
  return { league, teams: named, byId, standings: (standings ?? []) as any[] };
}

// a box-score line in words ("2 G, 1 A, 4 SOG" or "W, 31 SV, 2 GA"), so a post never has to guess what a player did
function statWords(st: Record<string, number> | null | undefined) {
  if (!st) return '';
  const k = (n: unknown, l: string) => (Number(n) ? `${Number(n)} ${l}` : '');
  if (st.sv != null || st.ga != null || st.w != null) return [st.w ? 'W' : st.l ? 'L' : st.otl ? 'OTL' : '', k(st.sv, 'SV'), `${Number(st.ga ?? 0)} GA`, st.sho ? 'shutout' : ''].filter(Boolean).join(', ');
  return [k(st.g, 'G'), k(st.a, 'A'), k(st.ppp, 'PPP'), k(st.sog, 'SOG'), k(st.hit, 'HIT'), k(st.blk, 'BLK'), st.pm ? `${st.pm > 0 ? '+' : ''}${st.pm}` : ''].filter(Boolean).join(', ') || 'no points';
}

// a bench player who outscored a starter whose slot he could have filled: the real cost of a lineup call, each starter
// counted once, the biggest misses first
function benchCost(snaps: { team_id: number; player_id: number; slot: string }[], pg: Map<number, { fpts: unknown }>,
  pinfo: Map<number, { pos: string; elig: string[] }>, pname: Map<number, string>, byId: Map<number, Team>) {
  const pts = (id: number) => (pg.has(id) ? Number(pg.get(id)!.fpts) : 0);
  const fits = (id: number, slot: string) => { const p = pinfo.get(id); return !!p && (slot === 'Util' ? p.pos !== 'G' : slot === 'G' ? p.pos === 'G' : p.pos !== 'G' && p.elig.includes(slot)); };
  const out: { gm: string | undefined; player: string | undefined; fpts: number; over: string | undefined; over_fpts: number; cost: number }[] = [];
  for (const tid of new Set(snaps.map((s) => s.team_id))) {
    const mine = snaps.filter((s) => s.team_id === tid);
    const used = new Set<number>();
    for (const b of mine.filter((s) => s.slot === 'BN' && pts(s.player_id) >= 3).sort((a, b) => pts(b.player_id) - pts(a.player_id))) {
      const st = mine.filter((s) => !['BN', 'IR'].includes(s.slot) && !used.has(s.player_id) && fits(b.player_id, s.slot) && pts(s.player_id) < pts(b.player_id))
        .sort((a, b) => pts(a.player_id) - pts(b.player_id))[0];
      if (!st) continue;
      used.add(st.player_id);
      out.push({ gm: byId.get(tid)?.gm_name, player: pname.get(b.player_id), fpts: pts(b.player_id), over: pname.get(st.player_id), over_fpts: pts(st.player_id), cost: Math.round((pts(b.player_id) - pts(st.player_id)) * 10) / 10 });
    }
  }
  return out.filter((x) => x.cost >= 2).sort((a, b) => b.cost - a.cost).slice(0, 3);
}

// what's really going on in a points league this morning: who passed whom yesterday, how close each race is, the
// week's form, how many starters each team can put on the ice tonight, and the NHL news about the league's players
async function storylines(yday: { team_id: number; points: number }[], standings: any[], byId: Map<number, Team>, yesterday: string, when: 'night' | 'morning' = 'morning') {
  const gm = (id: number) => byId.get(id)?.gm_name ?? 'someone';
  const now = [...standings].map((s) => ({ id: s.team_id as number, pts: Number(s.points), rank: Number(s.rank) })).sort((a, b) => a.rank - b.rank);
  const before = now.map((s) => ({ ...s, pts: s.pts - Number(yday.find((d) => d.team_id === s.id)?.points ?? 0) })).sort((a, b) => b.pts - a.pts);
  const rankBefore = new Map(before.map((s, i) => [s.id, i + 1]));
  // one line per GM who passed anyone, the teams named and counted, so "past three teams" is read, never worked out
  const passed: string[] = [];
  for (const a of now) {
    const by = now.filter((b) => a.rank < b.rank && (rankBefore.get(a.id) ?? 0) > (rankBefore.get(b.id) ?? 0)).map((b) => gm(b.id));
    if (by.length) passed.push(`${gm(a.id)} passed ${by.length === 1 ? by[0] : `${by.slice(0, -1).join(', ')} and ${by.at(-1)} (${by.length} teams)`}, now ${ORD(a.rank)}`);
  }
  // each GM who moved, with where they were and where they are, so "jumped two spots" is read, never worked out
  const moved = now.filter((s) => (rankBefore.get(s.id) ?? s.rank) !== s.rank).map((s) => {
    const was = rankBefore.get(s.id) ?? s.rank, d = was - s.rank;
    return `${gm(s.id)} ${d > 0 ? 'up' : 'down'} ${Math.abs(d)} spot${Math.abs(d) === 1 ? '' : 's'}, ${ORD(was)} to ${ORD(s.rank)}`;
  });
  const gaps = now.slice(1).map((s, i) => ({ gm: gm(s.id), rank: s.rank, behind: gm(now[i].id), by: Math.round((now[i].pts - s.pts) * 10) / 10 }));
  // every GM's night in one line: where they were, where they are, and how the gap to the team now just ahead of them
  // moved. On 12 November the wrap had Patrick "from fourth to third" (he was third all night) with "the 5.5-point gap to
  // Jason held tight" (it went from 22.5 to 5.5): with each line given, the move and the gap are read, never worked out
  const ptsBefore = new Map(before.map((s) => [s.id, s.pts]));
  const r1 = (x: number) => Math.round(x * 10) / 10;
  const table = now.map((s, i) => {
    const was = rankBefore.get(s.id) ?? s.rank, ahead = now[i - 1];
    const g = ahead ? { now: r1(ahead.pts - s.pts), was: r1((ptsBefore.get(ahead.id) ?? 0) - (ptsBefore.get(s.id) ?? 0)) } : null;
    const moved = g ? r1(g.was - g.now) : 0;
    return {
      gm: gm(s.id), was: ORD(was), now: ORD(s.rank), points: r1(s.pts), tonight: r1(s.pts - (ptsBefore.get(s.id) ?? s.pts)),
      ...(g ? { gap_to_the_team_ahead: `${gm(ahead.id)}: ${g.was} before, ${g.now} now (${Math.abs(moved) < 0.1 ? 'unchanged' : moved > 0 ? `closed by ${Math.abs(moved)}` : `grew by ${Math.abs(moved)}`})` } : { leads: true }),
    };
  });
  const weekAgo = addDaysIso(yesterday, -6);
  const { data: wk } = await from('team_daily').select('team_id,points').gte('date', weekAgo).lte('date', yesterday);
  const form = [...(wk ?? []).reduce((m, r) => m.set(r.team_id, (m.get(r.team_id) ?? 0) + Number(r.points)), new Map<number, number>())]
    .sort((a, b) => b[1] - a[1]).map(([id, p]) => ({ gm: gm(id), points: Math.round(p * 10) / 10 }));
  // the next slate: the night after the one being told (at 11 pm that's tomorrow, at 9 am it's tonight)
  const today = addDaysIso(yesterday, 1);
  const n = await night(L.db, L.lid, today).catch(() => null);
  // tonight's slate matters only where it's lopsided: a team that can't put a full lineup on the ice
  const short = n ? [...n.teams.values()].filter((t) => t.can_fill < t.slots).sort((a, b) => a.can_fill - b.can_fill) : [];
  // every team's count, not only the short ones: on 12 November the wrap had Trystan with "four starters playing
  // tomorrow while the rest of the room has eight to ten" on a two-game night, a count it made up for the others
  const tonight = n?.games ? {
    nhl_games: n.games, ...(n.games <= 4 ? { a_light_slate: `only ${n.games} NHL games: every team is short, so being short isn't news` } : {}),
    starters_who_play: [...n.teams.values()].sort((a, b) => a.can_fill - b.can_fill).map((t) => `${gm(t.team_id)} ${t.can_fill} of ${t.slots}`),
    ...(short.length ? {} : { every_team_can_field_a_full_lineup: true }),
  } : { nhl_games: 0 };
  // the NHL's news from the last day about players on the league's rosters
  const { data: rs } = await from('rosters').select('team_id,player_id,slot');
  const owner = new Map((rs ?? []).map((r) => [r.player_id as number, r.team_id as number]));
  // the news since the last column, so a story isn't told twice: the 13 November wrap retold the Avalanche losing
  // MacKinnon and Makar, which the 12 November wrap had already told (the window was a flat 30 hours)
  const { data: lastCol } = await from('messages').select('created_at').eq('kind', 'bot').contains('meta', { bot: 'garry', type: 'recap' }).lt('meta->>date', yesterday).order('id', { ascending: false }).limit(1);
  const since = Math.max(Date.now() - 30 * 3600000, Date.parse(lastCol?.[0]?.created_at ?? '') || 0);
  const { data: news } = await db.from('news').select('headline,player_ids,published').gt('published', new Date(since).toISOString()).order('published', { ascending: false }).limit(40);
  const items = (news ?? []).map((a) => ({ headline: a.headline as string, ids: ((a.player_ids ?? []) as number[]).filter((id) => owner.has(id)) }))
    .filter((a) => a.ids.length && !/fantasy|pickups|waiver|rankings/i.test(a.headline) && !/\?\s*$/.test(a.headline)).slice(0, 5);
  // each story with the league's players it's about, whose team they're on and what they really scored last night, so
  // the column never adds a stat the headline doesn't have
  const nids = [...new Set(items.flatMap((a) => a.ids))];
  const [{ data: np }, { data: ng }] = nids.length ? await Promise.all([
    from('players').select('id,name,injury_status,nhl_team').in('id', nids),
    from('player_games').select('player_id,fpts,stats').eq('date', yesterday).in('player_id', nids),
  ]) : [{ data: [] }, { data: [] }];
  const nname = new Map((np ?? []).map((p) => [p.id as number, p.name as string]));
  const nstatus = new Map((np ?? []).map((p) => [p.id as number, (p.injury_status as string | null) ?? null]));
  // whose club played that night: a player whose club was off didn't "stay out" (the 13 November wrap had Scheifele,
  // Lundell, Fiala and McMichael "all stayed out" on a two-game night none of their clubs played in)
  const { data: played } = await from('games').select('home,away').eq('date', yesterday);
  const onIce = new Set((played ?? []).flatMap((g) => [g.home, g.away]));
  const nclub = new Map((np ?? []).map((p) => [p.id as number, p.nhl_team as string | null]));
  const nfp = new Map((ng ?? []).map((g) => [g.player_id as number, Number(g.fpts)]));
  const nline = new Map((ng ?? []).map((g) => [g.player_id as number, statWords(g.stats as Record<string, number>)]));
  const about = items.map((a) => ({ headline: a.headline, players: a.ids.map((id) => ({ player: nname.get(id) ?? 'unknown', on_team_of: gm(owner.get(id)!),
    last_night: nfp.has(id) ? `${Math.round(nfp.get(id)! * 10) / 10} fantasy points (${nline.get(id)})` : onIce.has(nclub.get(id) ?? '') ? 'his club played; he did not' : 'his club had no game (the headline is about an earlier game)',
    // his listed status now: day-to-day is not out (the 12 November wrap had Terry "lose MacKinnon to injury", day-to-day
    // and in the lineup that night)
    status_now: nstatus.get(id) ? `${nstatus.get(id)}${/day/i.test(nstatus.get(id)!) ? ' (may well play; not out)' : ''}` : 'healthy' })) }));
  return {
    standings_moves: passed.slice(0, 6), rank_changes: moved.length ? moved : ['nobody moved in the table'], table_after_the_night: table, races: gaps.filter((g) => g.by <= 6).map((g) => `${g.behind} (${ORD(g.rank - 1)}) leads ${g.gm} (${ORD(g.rank)}) by ${g.by}`), gap_first_to_last: Math.round(((now[0]?.pts ?? 0) - (now.at(-1)?.pts ?? 0)) * 10) / 10,
    last_7_days: form, ...(when === 'night' ? { tomorrow_night: tonight } : { tonight }), nhl_news_about_their_players: about,
    // the next slate as numbers, for the wrap's stories (taken out before the facts go anywhere)
    slate_raw: n?.games ? { games: n.games, short: short.map((t) => ({ gm: gm(t.team_id), can: t.can_fill, of: t.slots })) } : null,
  };
}

// what's ahead on the pool's own events (pool_ahead, migration 264): the games about to be played and every pick
// that locks in the window with who still hasn't made it, for the morning post and the chat
type PoolAhead = { games: { fixture: number; event: string; home: string; away: string; at: string; series: string | null; game_no: number | null }[];
  locks: { game: number; kind: string; title: string; round: string; at: string; matches?: number; under_way?: boolean; still_to_pick: string[]; of: number }[] };
async function poolAhead(hours: number): Promise<PoolAhead> {
  const { data, error } = await L.db.rpc('pool_ahead', { p_hours: hours });
  if (error) console.error('pool_ahead', error.message);
  const a = (data ?? {}) as Partial<PoolAhead>;
  return { games: a.games ?? [], locks: a.locks ?? [] };
}

// every game the pool runs with its table, from the one scoreboard they share
const poolGames = async () => ((((await L.db.rpc('pool_scoreboard')).data) as { games?: Game[] } | null)?.games ?? []);

// a prediction pool's board for the chat: every open question with its prices and when it closes, the asker's own
// calls, and what settled lately with who called it, so "what closes tonight?" and "did I get the engagement one?"
// get real answers
async function poolFacts(asker: number, byId: Map<number, Team>, games: Game[]) {
  const [{ data: ms }, { data: pos }] = await Promise.all([
    from('pool_markets').select('id,title,outcomes,status,winner_key,closes_at,resolved_at,q,b,category').order('closes_at'),
    from('pool_positions').select('market_id,team_id,outcome,shares'),
  ]);
  const all = (ms ?? []) as (PoolMarket & { q: Record<string, number>; b: number; category: string | null })[];
  const name = (id: number) => byId.get(id)?.gm_name ?? 'someone';
  const label = (m: PoolMarket, key: string | null) => m.outcomes.find((o) => o.key === key)?.label ?? '?';
  // the pool's prices: the market maker's rule (LMSR), as the site works them out
  const price = (q: Record<string, number>, b: number, keys: string[]) => {
    const z = keys.map((k) => Math.exp((Number(q[k] ?? 0)) / (Number(b) || 1)));
    const sum = z.reduce((t, v) => t + v, 0);
    return Object.fromEntries(keys.map((k, i) => [k, Math.round(100 * z[i] / sum)]));
  };
  const now = new Date().toISOString();
  const held = (mid: number, who: number) => (pos ?? []).filter((p) => p.market_id === mid && p.team_id === who && Number(p.shares) > 0).map((p) => p.outcome);
  const open = all.filter((m) => m.status === 'open' && m.closes_at > now).slice(0, 24).map((m) => {
    const pr = price(m.q, m.b, m.outcomes.map((o) => o.key));
    return { question: m.title, group: m.category, closes_at_utc: m.closes_at, prices: Object.fromEntries(m.outcomes.map((o) => [o.label, `${pr[o.key]}%`])),
      callers: [...new Set((pos ?? []).filter((p) => p.market_id === m.id && Number(p.shares) > 0).map((p) => name(p.team_id)))].length,
      askers_call: held(m.id, asker).map((k) => label(m, k)) };
  });
  const waiting = all.filter((m) => m.status === 'open' && m.closes_at <= now).map((m) => ({ question: m.title, askers_call: held(m.id, asker).map((k) => label(m, k)) }));
  const settled = all.filter((m) => m.status === 'resolved').sort((a, b) => (b.resolved_at ?? '').localeCompare(a.resolved_at ?? '')).slice(0, 8).map((m) => ({
    question: m.title, answer: label(m, m.winner_key), called_it: [...new Set((pos ?? []).filter((p) => p.market_id === m.id && Number(p.shares) > 0 && p.outcome === m.winner_key).map((p) => name(p.team_id)))],
    askers_call: held(m.id, asker).map((k) => label(m, k)) }));
  const ahead = await poolAhead(72);
  return { open_questions: open, closed_waiting_on_the_host: waiting, settled_lately: settled,
    // the pool's games on its own events in the next three days, and the picks that lock, with who's still to pick
    ...(ahead.games.length ? { games_on_the_pools_events_next_3_days: ahead.games.slice(0, 16).map((g) => ({ match: `${g.away} at ${g.home}`, event: g.series ? `${g.series}${g.game_no ? ` game ${g.game_no}` : ''}` : g.event, at_utc: g.at })) } : {}),
    ...(ahead.locks.length ? { picks_that_lock_next_3_days: ahead.locks.map((l) => ({ game: l.title, round: l.round, locks_at_utc: l.at, still_to_pick: l.still_to_pick, of: l.of })) } : {}),
    // what each game counts and how things are done, in the site's own words: a pool on games alone was told its table is
    // net worth in coins, which is only how the questions are scored
    ...(games.length ? { how_each_game_is_scored: scoredBy(games) } : {}),
    how_to: howTo(all.length > 0) };
}

// ─────────────── a prediction pool's week ───────────────
// The voice in every pool on a quiet week too (docs/DEVELOPMENT.md §8.4 item 3): Monday, the table, what settled in the
// week and who called it, who hasn't made a call all week, and what's coming in the next seven days (questions closing,
// coins dropping, picks locking). Nothing to say, nothing posted.
async function poolWeekly() {
  const { teams, byId } = await base();
  const today = etDate(new Date());
  if (await alreadyPosted('pool-week', today)) return { skipped: 'already posted' };
  const nowMs = Date.now(), now = new Date(nowMs).toISOString(), since = new Date(nowMs - 7 * 86400000).toISOString(), until = new Date(nowMs + 7 * 86400000).toISOString();
  const [{ data: ms }, { data: pos }, { data: drops }, { data: calls }, ahead, { data: sb }] = await Promise.all([
    from('pool_markets').select('id,title,outcomes,status,winner_key,closes_at,resolved_at,created_at'),
    from('pool_positions').select('market_id,team_id,outcome,shares'),
    from('pool_drops').select('at,amount,note').gt('at', now).lte('at', until).order('at'),
    from('pool_trades').select('team_id').gt('created_at', since),
    poolAhead(168),
    L.db.rpc('pool_scoreboard'),
  ]);
  const all = (ms ?? []) as PoolMarket[];
  const name = (id: number) => byId.get(id)?.gm_name ?? 'someone';
  const label = (m: PoolMarket, key: string | null) => m.outcomes.find((o) => o.key === key)?.label ?? '?';
  const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/Toronto', weekday: 'long', month: 'long', day: 'numeric' });
  const at = (iso: string) => `${day(iso)} at ${new Date(iso).toLocaleTimeString('en-CA', { timeZone: 'America/Toronto', hour: 'numeric', minute: '2-digit' }).replace(/\.\s?/g, '').toLowerCase()} ET`;
  const settled = all.filter((m) => m.status === 'resolved' && m.resolved_at && m.resolved_at > since).map((m) => {
    const right = [...new Set((pos ?? []).filter((p) => p.market_id === m.id && Number(p.shares) > 0 && p.outcome === m.winner_key).map((p) => name(p.team_id)))];
    return `"${m.title}": ${label(m, m.winner_key)}${right.length ? ` (called by ${right.join(', ')})` : ' (nobody called it)'}`;
  });
  const closing = all.filter((m) => m.status === 'open' && m.closes_at > now && m.closes_at <= until).sort((a, b) => a.closes_at.localeCompare(b.closes_at));
  // the closing days, each with how many questions close then
  const byDay = [...closing.reduce((mp, m) => mp.set(at(m.closes_at), (mp.get(at(m.closes_at)) ?? 0) + 1), new Map<string, number>())].map(([when, n]) => `${n} question${n === 1 ? '' : 's'} close ${when}`);
  const c = coin();
  const coming = (drops ?? []).map((d) => `${Number(d.amount)} ${c.name} drop into every member's purse ${at(d.at)} (${d.note})`);
  const locks = ahead.locks.map((l) => `${l.round} of ${l.title} locks ${at(l.at)}`);
  const callers = new Set((calls ?? []).map((x) => x.team_id));
  const quiet = all.some((m) => m.status === 'open' || (m.resolved_at && m.resolved_at > since)) ? teams.filter((t) => !callers.has(t.id)).map((t) => t.gm_name) : [];
  const games = ((sb as { games?: { title: string; crown?: boolean; rows?: { team_id: number; rank: number; score: number }[] }[] } | null)?.games ?? []);
  const main = games.find((g) => g.crown) ?? games[0];
  // each row with its gap to the one above, so "ten back" is read, never worked out
  const table = (main?.rows ?? []).slice().sort((a, b) => a.rank - b.rank).slice(0, 6).map((r, i, rows) =>
    `${ORD(r.rank)} ${name(r.team_id)} ${f1(Number(r.score))}${i ? `, ${f1(Number(rows[i - 1].score) - Number(r.score))} behind ${name(rows[i - 1].team_id)}` : ''}`);
  if (!settled.length && !byDay.length && !coming.length && !locks.length) return { skipped: 'a quiet week ahead and behind' };
  const prune = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && !(Array.isArray(v) && !v.length)));
  const facts = prune({
    members: teams.length, the_coins_are_called: `${c.name} ${c.emoji}`,
    settled_this_week: settled, table: table.length > 1 ? { game: main?.title, rows: table } : null,
    no_call_all_week: quiet,
    the_week_ahead: [...coming, ...byDay, ...locks],
  });
  const fb = [
    `${L.brand.bot.emoji} The week in ${L.info.name}.`,
    settled.length ? `Settled: ${settled.join('; ')}.` : '',
    table.length > 1 ? `The table: ${table.join(', ')}.` : '',
    [...coming, ...byDay, ...locks].length ? `This week: ${[...coming, ...byDay, ...locks].join('; ')}.` : '',
  ].filter(Boolean).join(' ');
  const body = await write(`Write this Monday's post for the pool's chat, as the friend who's most into this and runs the group chat: the week that was and the week ahead. Lead with what settled and who called it (or that nobody did), then the table if the facts give one, then the week ahead in order (each day and what happens then, as given). Tag the members in no_call_all_week as @ and their name from the facts with one line to get them back in, warm not preachy. One sharp chirp built on those facts, worked into a sentence, never labelled. Say nothing about what didn't happen (no settled questions: leave the week that was out). No headings or labels ("Week ahead:", "Table:"): it reads as a message from a friend. Call the coins by their name. Every number and day comes from the facts as given. Never more than 120 words.`,
    facts, fb, 120, teams.filter((t) => quiet.includes(t.gm_name)).map((t) => t.id),
    { fresh: true, check: factCheck(facts, fb, { closing: byDay.length > 0, locking: locks.length > 0, settled: settled.length > 0 }) });
  await post(body, { type: 'pool-week', date: today });
  return { posted: 'pool-week', settled: settled.length, ahead: byDay.length + coming.length + locks.length, quiet: quiet.length };
}

// ─────────────── a prediction pool's morning ───────────────
// The pool's voice speaks on the days that matter (docs/DEVELOPMENT.md §9: a pool with no games was a quiet list of
// odds): a question settled and who called it, the coins a drop paid, questions that close tonight and who hasn't
// called them, questions that just arrived, and the table when it moved. Nothing happened, nothing posted.
type PoolMarket = { id: number; title: string; outcomes: { key: string; label: string }[]; status: string; winner_key: string | null; closes_at: string; resolved_at: string | null; created_at: string };
async function poolDaily() {
  const { teams, byId } = await base();
  const today = etDate(new Date());
  if (await alreadyPosted('pool-day', today)) return { skipped: 'already posted' };
  const since = new Date(Date.now() - 26 * 3600000).toISOString(), until = new Date(Date.now() + 30 * 3600000).toISOString(), now = new Date().toISOString();
  const [{ data: ms }, { data: drops }, { data: pos }, { data: said }, ahead] = await Promise.all([
    from('pool_markets').select('id,title,outcomes,status,winner_key,closes_at,resolved_at,created_at'),
    from('pool_drops').select('at,amount,note').gte('at', since).lte('at', until),
    from('pool_positions').select('market_id,team_id,outcome,shares'),
    // what the pool's own machinery said since yesterday: a round settled, a series won, someone out of the survivor,
    // squares paid, new questions from a pack (every kind of pool game posts its results here)
    from('messages').select('body,meta,created_at').eq('kind', 'system').gte('created_at', since).order('id').limit(30),
    // and the pool's games: what's about to be played on its events, and the picks that lock before tomorrow
    poolAhead(30),
  ]);
  // what's new is what arrived since the last morning post, so yesterday's news isn't told twice
  const { data: lastPost } = await from('messages').select('created_at').eq('kind', 'bot').contains('meta', { type: 'pool-day' }).order('id', { ascending: false }).limit(1);
  const newSince = lastPost?.[0]?.created_at && lastPost[0].created_at > since ? lastPost[0].created_at : since;
  const machinery = (said ?? []).filter((x) => !(x.meta as Record<string, unknown> | null)?.pool_start && String(x.created_at) > newSince).map((x) => siteLine(x).replace(/\s+/g, ' ').slice(0, 220));
  const all = (ms ?? []) as PoolMarket[];
  const name = (id: number) => byId.get(id)?.gm_name ?? 'someone';
  const label = (m: PoolMarket, key: string | null) => m.outcomes.find((o) => o.key === key)?.label ?? '?';
  const holders = (m: PoolMarket, key: string | null) => (pos ?? []).filter((p) => p.market_id === m.id && Number(p.shares) > 0 && p.outcome === key).map((p) => name(p.team_id));
  const settled = all.filter((m) => m.status === 'resolved' && m.resolved_at && m.resolved_at > since).map((m) => ({
    question: m.title, answer: label(m, m.winner_key), called_it: holders(m, m.winner_key),
    missed_it: [...new Set((pos ?? []).filter((p) => p.market_id === m.id && Number(p.shares) > 0 && p.outcome !== m.winner_key).map((p) => name(p.team_id)))],
  }));
  const voided = all.filter((m) => m.status === 'void' && m.resolved_at && m.resolved_at > since).map((m) => m.title);
  // a closing time in the members' words: Eastern, with tonight or tomorrow
  const when = (iso: string) => {
    const d = new Date(iso);
    const day = etDate(d) === today ? 'today' : etDate(d) === etDate(new Date(Date.now() + 86400000)) ? 'tomorrow' : d.toLocaleDateString('en-CA', { timeZone: 'America/Toronto', weekday: 'long' });
    return `${day} at ${d.toLocaleTimeString('en-CA', { timeZone: 'America/Toronto', hour: 'numeric', minute: '2-digit' }).replace(/\.\s?/g, '').toLowerCase()} ET`;
  };
  const closing = all.filter((m) => m.status === 'open' && m.closes_at > now && m.closes_at <= until).map((m) => ({
    question: m.title, closes: when(m.closes_at),
    not_called_yet: teams.filter((t) => !(pos ?? []).some((p) => p.market_id === m.id && p.team_id === t.id && Number(p.shares) > 0)).map((t) => t.gm_name),
  }));
  // closed and not settled yet: said with when it closed, so it's never read as still to come
  // when the feed already has the answer (a pack question on a decided series, migration 273), the pool hears it, and
  // that the host settles it
  const closedMs = all.filter((m) => m.status === 'open' && m.closes_at <= now);
  const feedAns = await Promise.all(closedMs.map((m) => L.db.rpc('pool_feed_answer', { p_market: m.id }).then(({ data, error }) => {
    if (error) console.warn('pool_feed_answer', m.id, error.message);
    return (data as { label?: string } | null)?.label ?? null;
  }, () => null)));
  const waiting = closedMs.map((m, i) => `"${m.title}" closed ${when(m.closes_at)}: calls are locked, ${feedAns[i] ? `the result is in (${feedAns[i]}) and the host settles it` : "it waits on the host's answer"}`);
  // a pool that opened yesterday has every question "new": that's the pool opening, not news
  const brandNew = all.length > 0 && all.every((m) => m.created_at > since);
  const opened = brandNew ? [] : all.filter((m) => m.status === 'open' && m.created_at > newSince && m.closes_at > now).map((m) => m.title);
  // the drops as sentences, so the amount is never re-read as something else
  const c = coin();
  const paid = (drops ?? []).filter((d) => d.at <= now).map((d) => `${Number(d.amount)} ${c.name} dropped into every member's purse (${d.note})`);
  const coming = (drops ?? []).filter((d) => d.at > now).map((d) => `${Number(d.amount)} ${c.name} drop into every member's purse ${when(d.at)} (${d.note})`);
  // the games on the pool's events in the next day, each as a sentence with its time in the members' words
  // the home side named first as the host: "home v away" was read back the wrong way round on 14 October, and "away at
  // home" came back as "Arsenal host Nottingham Forest" on 18 October, so the line reads the way the post should
  const tonight = ahead.games.slice(0, 8).map((g) => `${g.home} host ${g.away}${g.series ? ` (${g.series}${g.game_no ? ` game ${g.game_no}` : ''})` : ` (${g.event})`} ${when(g.at)}`);
  const locking = ahead.locks.map((l) => ({ game: l.title, round: l.round, locks: when(l.at), ...(l.matches ? { matches: l.matches } : {}),
    ...(l.under_way ? { the_round_is_already_under_way: true } : {}), still_to_pick: l.still_to_pick, of: l.of }));
  if (!settled.length && !voided.length && !closing.length && !opened.length && !paid.length && !machinery.length && !tonight.length && !locking.length) return { skipped: 'nothing happened' };
  const { data: sb } = await L.db.rpc('pool_scoreboard');
  const games = ((sb as { games?: { title: string; kind?: string; status?: string; crown?: boolean; rows?: { team_id: number; rank: number; score: number; move?: number; line?: string; alive?: boolean | null }[] }[] } | null)?.games ?? []);
  const main = games.find((g) => g.crown) ?? games[0];
  const table = (main?.rows ?? []).slice().sort((a, b) => a.rank - b.rank).map((r) => ({ rank: r.rank, member: name(r.team_id), score: f1(Number(r.score)), moved: r.move ?? 0 }));
  // the pool's other games (pick'em, the survivor, the series...): each table's top, with who moved
  const others = games.filter((g) => g !== main && (g.rows?.length ?? 0) > 1).map((g) => ({ game: g.title, kind: g.kind, status: g.status,
    top: (g.rows ?? []).slice().sort((a, b) => a.rank - b.rank).slice(0, 5).map((r) => ({ rank: r.rank, member: name(r.team_id), score: f1(Number(r.score)), moved: r.move ?? 0, ...(r.alive === false ? { out: true } : {}), ...(r.line ? { line: r.line } : {}) })) }));
  // nothing empty goes to the voice: a zero or an empty list is a thing to narrate, and it will
  const prune = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== 0 && v !== false && !(Array.isArray(v) && !v.length)));
  const facts = prune({
    members: teams.length, ...(paid.length || coming.length || settled.length ? { the_coins_are_called: `${c.name} ${c.emoji}` } : {}), settled_since_yesterday: settled, voided, coins_dropped_today: paid, coins_dropping_soon: coming,
    questions_closing_in_the_next_day: closing.length, closing_in_the_next_day: closing,
    // each member's count, so "@X still has three to call" is never a guess
    members_still_to_call: teams.map((t) => ({ member: t.gm_name, questions_left: closing.filter((x) => x.not_called_yet.includes(t.gm_name)).length, of: closing.length })).filter((x) => x.questions_left > 0),
    closed_waiting_on_the_host: waiting, new_questions: opened,
    picks_locking_in_the_next_day: locking, ...(ahead.games.length > tonight.length ? { games_on_the_pools_events_in_the_next_day: ahead.games.length } : {}),
    tonights_games_on_the_pools_events: tonight,
    // each member's picks still to make, across the pool's games
    members_still_to_pick: teams.map((t) => ({ member: t.gm_name, picks_left: locking.filter((l) => l.still_to_pick.includes(t.gm_name)).length })).filter((x) => x.picks_left > 0),
    ...(brandNew ? { the_pool_just_opened_with_questions: all.length } : {}),
    table: table.length > 1 && table.some((r) => r.moved) ? { game: main?.title, rows: table.slice(0, 6) } : null,
    ...(machinery.length ? { since_yesterday_the_pool_said: machinery } : {}),
    ...(others.some((g) => g.top.some((r) => r.moved)) ? { other_games: others.filter((g) => g.top.some((r) => r.moved)) } : {}),
  });
  const fb = [
    settled.length ? `${settled.map((x) => `"${x.question}": ${x.answer}${x.called_it.length ? ` (${x.called_it.join(', ')} called it)` : ''}`).join('. ')}.` : '',
    paid.length ? `${c.emoji} ${paid.join('; ')}.` : '',
    closing.length ? `Closing soon: ${closing.map((x) => `"${x.question}"`).join(', ')}.${closing.some((x) => x.not_called_yet.length) ? ` Still to call: ${[...new Set(closing.flatMap((x) => x.not_called_yet))].map((n) => '@' + n).join(', ')}.` : ''}` : '',
    opened.length ? `${opened.length} new question${opened.length === 1 ? '' : 's'} to call.` : '',
    waiting.length ? `${waiting.length === 1 ? 'One question has' : `${waiting.length} questions have`} closed and ${waiting.length === 1 ? 'waits' : 'wait'} on the host's answer.` : '',
    locking.length ? `${locking.map((l) => `${l.round} of ${l.game} locks ${l.locks}`).join('; ')}.${locking.some((l) => l.still_to_pick.length) ? ` Still to pick: ${[...new Set(locking.flatMap((l) => l.still_to_pick))].map((n) => '@' + n).join(', ')}.` : ''}` : '',
    tonight.length ? `On: ${tonight.join('; ')}.` : '',
  ].filter(Boolean).join(' ');
  const body = await write(`Write this morning's post for the pool's chat, as the friend who's most into this and runs the group chat. Lead with the one thing that matters today, in this order: a question that settled (the answer, who called it, who didn't), a result the pool's games posted since yesterday (since_yesterday_the_pool_said: a round won, someone out, a series called), coins that dropped, questions that close in the next day (say when, in the words given, and tag each member who hasn't called yet as @ and their name from the facts so their phone buzzes), a pick that locks in the next day (the round and the game it belongs to, when, and tag each member still to pick as @ and their name from the facts), tonight's games on the pool's events (the matchup and the time, as given), questions waiting on the host (they have already closed: say so, never that they close), new questions. The table only when the facts give one. One sharp chirp built on those facts, worked into the post (never labelled as a chirp), never about a lineup or a sport the facts don't mention. Call the coins by their name. Every number comes straight from the facts and is quoted as given: how many questions close, each amount of coins, each member's calls left. Say nothing about what didn't happen (an empty list, a zero, a host who hasn't asked anything): only what did. A result is reported as the facts give it, never with how it came about. As short as the facts are: one line is fine on a one-fact day, never more than 110 words, no headers.`, facts, fb, 110, teams.filter((t) => closing.some((x) => x.not_called_yet.includes(t.gm_name)) || locking.some((l) => l.still_to_pick.includes(t.gm_name))).map((t) => t.id),
    { fresh: true, check: factCheck(facts, fb, { closing: closing.length > 0, locking: locking.length > 0, settled: settled.length > 0 }) });
  await post(body, { type: 'pool-day', date: today });
  // the day's reason to open the pool, on the phone too: one bell per seated member, the post's first line, to the chat
  if (!dry()) {
    const first = body.split(/\n+/)[0].replace(/\s+/g, ' ').slice(0, 140);
    const { data: seated } = await from('teams').select('id').eq('role', 'gm').not('user_id', 'is', null);
    const { error } = await from('notifications').insert((seated ?? []).map((t) => ({ team_id: t.id, kind: 'pool_day', body: `${L.brand.bot.emoji} ${bot()}: ${first}`, link: '/chat' })));
    if (error) console.error('pool-day bells', error.message);
  }
  return { posted: 'pool-day', settled: settled.length, closing: closing.length, opened: opened.length, drops: paid.length, locking: locking.length, games: ahead.games.length };
}

// ─────────────── daily ───────────────
async function daily() {
  if (!dry()) {
    await learn().catch((e) => console.error('learn', e));
    await evolve().catch((e) => console.error('evolve', e));
  }
  const { league, teams } = await base();
  const today = etDate(new Date());
  const yesterday = etDate(new Date(Date.now() - 86400000));

  if (league.phase === 'keepers' || league.phase === 'predraft') {
    if (await alreadyPosted('hype', today)) return { skipped: 'already posted' };
    const slackers = teams.filter((t) => !t.keepers_submitted).map((t) => t.gm_name);
    const draftIn = league.draft_at ? Math.max(0, Math.round((new Date(league.draft_at).getTime() - Date.now()) / 3600000)) : null;
    const facts = {
      phase: league.phase, keeper_deadline: league.keeper_deadline, draft_at: league.draft_at, hours_to_draft: draftIn,
      gms_without_keepers: league.phase === 'keepers' ? slackers : [], top_scorer_rule: !!league.top_scorer_rule,
    };
    const fallback = league.phase === 'keepers'
      ? `${coin().emoji} ${bot()} here. ${draftIn != null ? `${draftIn} hours to draft night.` : ''} ${slackers.length ? `Still waiting on keepers from ${slackers.map((n) => '@' + n).join(', ')}. The deadline won't extend itself, boys.` : 'Every GM has locked in keepers. Look at you, all responsible.'} ${league.top_scorer_rule ? 'Every team\'s top scorer is back in the pool thanks to the top-scorer rule. ' : ''}Somebody's about to look like a genius and somebody's about to take a goalie first overall. Build your queue, and put some ${coin().name} where your mouth is: who goes #1?`
      : `${coin().emoji} ${bot()} here. Keepers are locked. ${draftIn != null ? `${draftIn} hours until the draft.` : ''} Star your targets so autodraft doesn't pick you a backup goalie in round 2. Side bet idea: over/under 3 goalies taken in round 1. Loser buys the first round.`;
    const body = await write('Write the morning pre-draft hype post for the league chat.', facts, fallback, 150);
    await post(body, { type: 'hype', date: today });
    return { posted: 'hype' };
  }
  if (league.phase !== 'season') return { skipped: league.phase };
  // the night's wrap normally went up within half an hour of its last final (moments, below); this is the backstop for
  // a night that never got there (a game stuck without a final, the job down), told as the morning column
  return recap(yesterday, 'morning');
}

// ─────────────── the night's wrap ───────────────
// A night is over when every one of its games is postponed, cancelled or final with its box score in: pulled at the
// NHL's OFF (final_synced, set by nhl-sync), or a FINAL that's sat untouched for 20 minutes (the scores job pulls a
// final's box score every few minutes until then). Until then nothing is summed up: on 7 and 8 November he called
// "monster nights" and races at 11:37 pm with games still on, and Patrick wants the night told once, after it ends.
async function nightOver(day: string) {
  const { data: gs } = await from('games').select('state,final_synced,updated_at').eq('date', day);
  const settled = (g: { state: string; final_synced: boolean | null; updated_at: string | null }) => ['PPD', 'CNCL'].includes(g.state)
    || (['OFF', 'FINAL'].includes(g.state) && (g.final_synced === true || Date.now() - Date.parse(g.updated_at ?? '') > 20 * 60_000));
  return (gs ?? []).length > 0 && (gs ?? []).every(settled);
}
// the latest night that's over and not told yet: tonight once its last game is in, or last night after midnight
async function nightToTell(): Promise<string | null> {
  const now = new Date();
  for (const d of [etDate(now), etDate(new Date(now.getTime() - 86400000))]) {
    if (await alreadyPosted('recap', d)) return null;
    if (await nightOver(d)) return d;
  }
  return null;
}

async function recap(yesterday: string, when: 'night' | 'morning') {
  const { league, teams, byId, standings: regStandings } = await base();
  let standings = regStandings;
  if (await alreadyPosted('recap', yesterday)) return { skipped: 'already posted' };

  // regular season first; once the NHL playoffs start, yesterday's points live in the playoff table
  let { data: daily } = await from('team_daily').select('*').eq('date', yesterday);
  let playoffs = false;
  if (!daily?.length) {
    const { data: po } = await from('playoff_daily').select('*').eq('date', yesterday);
    if (po?.length) { daily = po; playoffs = true; }
  }
  if (!daily || daily.length === 0) return { skipped: 'no games yesterday' };
  if (playoffs) {
    const { data: ps } = await from('playoff_standings').select('*');
    standings = (ps ?? []) as any[];
  }
  const { data: snaps } = await from('lineup_snapshots').select('team_id,player_id,slot').eq('date', yesterday);
  const ids = [...new Set((snaps ?? []).map((s) => s.player_id))];
  const [{ data: pgs }, { data: players }] = await Promise.all([
    from('player_games').select('player_id,fpts,stats').eq('date', yesterday).in('player_id', ids),
    from('players').select('id,name,nhl_team,pos,elig').in('id', ids),
  ]);
  const pname = new Map((players ?? []).map((p) => [p.id, p.name]));
  const pinfo = new Map((players ?? []).map((p) => [p.id, { pos: String(p.pos ?? ''), elig: (p.elig ?? []) as string[] }]));
  const pg = new Map((pgs ?? []).map((p) => [p.player_id, p]));
  const lines = (snaps ?? []).filter((s) => pg.has(s.player_id)).map((s) => ({
    gm: byId.get(s.team_id)?.gm_name, team: byId.get(s.team_id)?.name, team_id: s.team_id, player_id: s.player_id, player: pname.get(s.player_id),
    slot: s.slot, fpts: Number(pg.get(s.player_id)!.fpts), line: statWords(pg.get(s.player_id)!.stats as Record<string, number>),
  }));
  const active = lines.filter((l) => !['BN', 'IR'].includes(l.slot)).sort((a, b) => b.fpts - a.fpts);
  // points left on the bench, only where they really cost something: a bench player who outscored a starter whose
  // slot he could have taken (a defenceman's points don't count against a centre's slot), each starter used once
  const benchRegret = benchCost(snaps ?? [], pg, pinfo, pname, byId);
  const winner = [...daily].sort((a, b) => b.points - a.points)[0];

  // daily bonus: the top team of the day gets a few coins
  if (!dry()) await from('coin_ledger').insert({ team_id: winner.team_id, amount: DAILY_BONUS, reason: `${bot()}'s Dangler of the Day (${yesterday})` });

  // the stories behind the table: who passed whom, how close the races are, who's hot this week, who's loaded for
  // tonight, and the NHL news about the league's own players
  // (a head-to-head or rotisserie league isn't won on the points table, so its races come from its own facts above)
  const pointsTable = !playoffs && league.format !== 'h2h' && !league.categories?.length;
  const stories = await storylines(daily as any[], standings, byId, yesterday, when).catch((e) => { console.error('storylines', e); return null; });
  if (stories && !pointsTable) { delete (stories as Partial<typeof stories>).standings_moves; delete (stories as Partial<typeof stories>).rank_changes; delete (stories as Partial<typeof stories>).table_after_the_night; delete (stories as Partial<typeof stories>).races; delete (stories as Partial<typeof stories>).gap_first_to_last; }

  // a head-to-head or rotisserie league isn't won on the points table: its own table, and the week's matchups so far
  let formatFacts: Record<string, unknown> = {};
  let formatLine = '';
  if (!playoffs && league.format === 'h2h') {
    const cats = !!league.categories?.length;
    const sc = (v: unknown) => (cats ? String(Math.round(Number(v ?? 0))) : f1(Number(v ?? 0)));
    const [{ data: ms }, { data: tbl }] = await Promise.all([L.db.rpc('h2h_scores'), L.db.rpc('h2h_standings')]);
    const live = ((ms ?? []) as any[]).filter((m) => m.status === 'live' && m.away_team != null)
      .map((m) => ({ home: byId.get(m.home_team)?.gm_name, home_score: sc(m.home_pts), away: byId.get(m.away_team)?.gm_name, away_score: sc(m.away_pts) }));
    const records = ((tbl ?? []) as any[]).sort((a, b) => (a.seed ?? a.rank) - (b.seed ?? b.rank))
      .map((t) => ({ rank: t.rank, gm: byId.get(t.team_id)?.gm_name, record: `${t.w}-${t.l}-${t.t}` }));
    formatFacts = { format: cats ? 'head-to-head, categories won' : 'head-to-head, points', this_weeks_matchups_so_far: live, head_to_head_table: records };
    formatLine = live.length ? `This week so far: ${live.map((m) => `@${m.home} ${m.home_score}, @${m.away} ${m.away_score}`).join('; ')}.` : '';
  } else if (!playoffs && league.categories?.length) {
    const { data: roto } = await L.db.rpc('category_standings');
    const table = ((roto ?? []) as any[]).sort((a, b) => a.rank - b.rank).map((t) => ({ rank: t.rank, gm: byId.get(t.team_id)?.gm_name, roto_points: Number(t.total) }));
    formatFacts = { format: 'rotisserie', rotisserie_table: table };
    formatLine = table.length ? `Rotisserie: ${table.slice(0, 3).map((t) => `${t.rank}. @${t.gm} ${f1(t.roto_points)}`).join(', ')}.` : '';
  }
  const gFacts = await guillotineFacts(league, byId);
  // the night's stories, worked out and ranked here; the model only tells them (beats.ts, 19 November 2026)
  const nightRows = [...standings].map((x) => ({ gm: byId.get(x.team_id)?.gm_name ?? 'someone', now: Number(x.rank), points: Number(x.points),
    tonight: Number((daily as any[]).find((d) => d.team_id === x.team_id)?.points ?? 0) }));
  const slate = (stories as { slate_raw?: { games: number; short: { gm: string; can: number; of: number }[] } | null } | null)?.slate_raw ?? null;
  if (stories) delete (stories as { slate_raw?: unknown }).slate_raw;
  // every night of the season so far, for the context that makes a night worth a chirp (beats.ts `seasonOf`)
  const seasonRows: { team_id: number; date: string; points: number }[] = [];
  // a page at a time: by March the season is well over the API's thousand rows
  for (let at = 0; !playoffs && at < 20000; at += 1000) {
    const { data: page } = await from('team_daily').select('team_id,date,points').lte('date', yesterday).order('date').order('team_id').range(at, at + 999);
    seasonRows.push(...((page ?? []) as any[]));
    if ((page ?? []).length < 1000) break;
  }
  const season = seasonOf(seasonRows.filter((r) => byId.has(r.team_id)).map((r) => ({ gm: byId.get(r.team_id)!.gm_name, date: String(r.date), points: Number(r.points) })), yesterday);
  const all = buildBeats({
    rows: nightRows, pointsTable: pointsTable || playoffs, season, night: yesterday,
    starters: active.map((l) => ({ gm: l.gm ?? 'someone', player: l.player ?? 'someone', fpts: l.fpts, line: l.line })),
    bench: benchRegret.map((b) => ({ ...b, gm: b.gm ?? undefined })), week: (stories?.last_7_days ?? []) as { gm: string; points: number }[],
    news: (stories?.nhl_news_about_their_players ?? []) as any[],
    next: slate && !playoffs ? { label: when === 'night' ? 'Tomorrow night' : 'Tonight', ...slate } : null,
    bonus: { gm: byId.get(winner.team_id)?.gm_name ?? '', coins: DAILY_BONUS },
  });
  const extraBeats: Beat[] = [];
  if (formatLine) extraBeats.push({ kind: 'format', weight: 9, text: formatLine.replace(/@/g, ''), gms: teams.filter((t) => formatLine.includes(t.gm_name)).map((t) => t.gm_name), players: [], nums: (formatLine.match(/\d+(?:\.\d+)?/g) ?? []).map((x) => x.replace(/\.0+$/, '')) });
  if (gFacts) { const g = JSON.stringify(gFacts); extraBeats.push({ kind: 'guillotine', weight: 20, text: `The guillotine: ${g}`, gms: teams.filter((t) => g.includes(t.gm_name)).map((t) => t.gm_name), players: [], nums: (g.match(/\d+(?:\.\d+)?/g) ?? []).map((x) => x.replace(/\.0+$/, '')) }); }
  const told = [...extraBeats, ...pickBeats(all, 6)];
  const scores = scoreBeats(nightRows);
  const head = `${L.brand.bot.emoji} ${bot()}'s ${playoffs ? 'playoff ' : ''}${when === 'night' ? 'final horn' : 'morning skate'}, ${new Date(`${yesterday}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' })}.`;
  const fallback = plainWrap(head, told.slice(0, 4));
  // every rostered player's name, so the wrap names only the ones its stories are about (the 15 November wrap's "unless
  // someone decides to start Vladar again" was about nobody's night)
  const { data: rostered } = await from('rosters').select('player_id');
  const rids = [...new Set((rostered ?? []).map((r) => r.player_id as number))];
  const { data: rnames } = rids.length ? await from('players').select('name').in('id', rids) : { data: [] as any[] };
  const roster = [...new Set([...(rnames ?? []).map((r) => String(r.name ?? '')), ...active.map((l) => l.player ?? '')])].filter(Boolean);
  const people = teams.map((t) => ({ gm: t.gm_name, team: t.name }));
  const storyCheck = beatsCheck([...told, ...scores, dateBeat(yesterday)], people, roster, nightRows);
  const climbs = Array.isArray(stories?.rank_changes) ? movesCheck(stories!.rank_changes, people) : () => null;
  // a day-to-day player called lost, out or sidelined
  const dtd = ((stories?.nhl_news_about_their_players ?? []) as { players: { player: string; status_now: string }[] }[])
    .flatMap((a) => a.players).filter((p) => /day/i.test(p.status_now)).map((p) => p.player.split(/\s+/).at(-1)!.toLowerCase());
  const hurt = (b: string) => {
    for (const sentence of b.split(/(?<=[.!?])\s+|\n+/)) {
      const low = sentence.toLowerCase();
      const who = dtd.find((x) => low.includes(x));
      if (who && /\b(out for|ruled out|sidelined|done for|injured reserve|is out|are out|on ir)\b/.test(low)) return `it calls ${who} out or lost, and he's day-to-day`;
    }
    return null;
  };
  // what the room has been saying, so a GM's own words can be thrown back at them (29 November: "accurate now but
  // boring"; the best chirp is the true one, and the truest is what they said yesterday)
  const { data: talk } = await from('messages').select('team_id,body,channel').eq('kind', 'user').eq('deleted', false)
    .not('channel', 'like', 'dm:%').not('channel', 'like', 'garry:%').gt('created_at', new Date(Date.now() - 36 * 3600000).toISOString()).order('id', { ascending: false }).limit(30);
  // a GM asking him for help with the site isn't material (the 10 December wrap mocked Craig for asking why his lineup
  // wouldn't save, when a site bug was stopping it)
  const room = (talk ?? []).filter((x) => byId.has(x.team_id) && !CRUDE.test(x.body) && x.body.trim().length >= 8 && !(new RegExp(`\\b${bot()}\\b`, 'i').test(x.body) && intentOf(x.body, bot()) === 'help')).slice(0, 12).reverse()
    .map((x) => `${byId.get(x.team_id)!.gm_name}: ${String(x.body).replace(/\s+/g, ' ').slice(0, 160)}`);
  // his last few wraps: a line from one of them isn't said again, and a phrase worn out across them is retired
  const { data: lastWraps } = await from('messages').select('body').eq('kind', 'bot').contains('meta', { bot: 'garry', type: 'recap' }).order('id', { ascending: false }).limit(6);
  const prevWraps = (lastWraps ?? []).map((x) => String(x.body));
  const names = teams.flatMap((t) => [t.gm_name, ...t.name.split(/\s+/)]);
  const stale = stalePhrases(prevWraps, names);
  const sameLine = wrapRepeatCheck(prevWraps, names), worn = staleCheck(stale);
  // every climb in the table is told, and put on the end in plain words if the post still leaves one out
  const climbed = climbsTold(told.filter((b) => b.kind === 'climb').map((b) => ({ gm: b.gms[0], team: teams.find((t) => t.gm_name === b.gms[0])?.name, text: b.text })));
  const wrapFacts = {
    night: yesterday, stage: playoffs ? `${L.info.short_name} playoffs (NHL playoff games only; a separate table)` : 'regular season',
    stories_ranked: told.map((b) => b.text),
    every_teams_night: scores.map((b) => b.text),
    ...(room.length ? { the_room_lately: room } : {}),
  };
  const body = await write(`${when === 'night' ? 'Every game tonight is final. Write the night\'s wrap' : 'Write this morning\'s column on last night'} for the ${L.info.short_name} chat. This is your show: the post the whole league reads to find out who to laugh at.
stories_ranked is the night, worked out and checked, most important first; it's all you know about the night. Pick the three or four with the most bite and skip the rest, except that anyone who climbed the table tonight is always in it, with where they went. every_teams_night lets you give any GM's own score or total beside their name. the_room_lately is what the GMs have been saying in the chat: when someone's own words just blew up in their face (they talked big and laid an egg, called a shot that missed), throw it back at them, quoting them exactly.
How it reads:
- Open with a headline-style first line that's already a joke about the night's biggest story, not a stat.
- Every story you tell gets its fact AND a chirp aimed at the GM it's about. Find the angle a sharp friend would: the comparison that stings (his whole night against one player's), the absurd fact (a bench that outscored the lineup), what it means for tomorrow or the race, the thing they said coming back to bite them. Hype a hero like a broadcaster who can't believe it. Be specific and a little mean; it's a group of friends who want to be roasted.
- Give the stories different shapes: one told straight with its number, one as a question or a dare to the GM, one short and dry. Never start two paragraphs the same way, and not every paragraph opens on "@Name does X".
- Every sentence has to make plain sense to someone reading it cold: who did what, and why it's funny. A joke you'd have to explain is cut.
- Talk to them: tag the GM you're roasting (at most three tags).
- Numbers are seasoning, not the meal: one or two per story, copied exactly from the story they come from, never moved to another GM's story, never worked out yourself. A gap that grew is never trimmed.
- Name no player, stat or game the stories don't give.
- Never mock anyone for asking for help, for a problem with the site, or for something the site did to their lineup.
- Short punchy paragraphs, no list of every team, no sign-off asking anyone to bet, trade or talk.`,
    wrapFacts, fallback, 170, told.flatMap((b) => b.gms).map((g) => teams.find((t) => t.gm_name === g)?.id).filter((x): x is number => !!x),
    { effort: 'medium', memories: 16, temperature: 0.9, edit: true, stale, check: (b: string) => storyCheck(b) ?? climbs(b) ?? hurt(b) ?? sameLine(b) ?? worn(b),
      must: climbed.check, mend: climbed.mend });
  await post(body, { type: 'recap', date: yesterday, when });
  return { posted: 'recap', date: yesterday, when, bonus: { gm: byId.get(winner.team_id)?.gm_name, coins: DAILY_BONUS }, stories: told.map((b) => b.text) };
}

// ─────────────── nudge ───────────────
async function nudge() {
  const { league, teams, byId } = await base();
  const today = etDate(new Date());
  if (await alreadyPosted('nudge', today)) return { skipped: 'already posted' };

  if (league.phase === 'keepers') {
    const hrs = league.keeper_deadline ? (new Date(league.keeper_deadline).getTime() - Date.now()) / 3600000 : 99;
    const slackers = teams.filter((t) => !t.keepers_submitted);
    if (hrs > 30 || hrs < 0 || slackers.length === 0) return { skipped: 'nothing to nudge' };
    const fb = `⏰ Keeper deadline in ${Math.round(hrs)} hours. ${slackers.map((t) => '@' + t.gm_name).join(', ')}: More → Keepers, pick six, hit save. Miss it and the site picks for you. I'll be judging.`;
    await post(await write('Remind the listed GMs to submit keepers before the deadline.', { hours_left: Math.round(hrs), gms: slackers.map((t) => t.gm_name) }, fb, 70), { type: 'nudge', date: today });
    return { posted: 'keeper nudge' };
  }
  // best ball sets the best lineup itself once the night is over: there is nothing to nudge
  if (bestBall(league)) return { skipped: 'best ball' };
  if (league.phase !== 'season') return { skipped: league.phase };

  // tonight as the optimizer sees it: a GM is named only for a swap they can make that gains real points tonight, and
  // only if nobody else will make it (the auto-pilot sets every lineup that's on it and wasn't hand-set today)
  const n = await night(L.db, L.lid, today);
  if (!n.games) return { skipped: 'no games today' };
  const issues = teams.map((t) => ({ t, x: n.teams.get(t.id) })).filter((i): i is { t: Team; x: TeamNight } => !!i.x && !i.x.autopilot && i.x.gain >= 1)
    .map(({ t, x }) => ({
      gm: t.gm_name,
      swaps: x.swaps.slice(0, 3).map((w) => (w.sit ? `start ${w.start} (${w.start_pos}, ${w.start_game}) for ${w.sit} (${w.sit_why})` : `start ${w.start} (${w.start_pos}, ${w.start_game}) in the empty slot`)
        + (w.shuffle ? `, moving ${w.shuffle.join(', ')} to make room` : '')),
      points_on_the_table: Number(x.gain.toFixed(1)),
      starters_playing_now: `${x.set_now} of ${x.slots}`, starters_playing_if_fixed: `${x.can_fill} of ${x.slots}`,
    }));
  const covered = teams.filter((t) => n.teams.get(t.id)?.autopilot).map((t) => t.gm_name);
  if (dry()) runs.getStore()!.drafts = [...(runs.getStore()!.drafts ?? []), { body: '', meta: { night: Object.fromEntries([...n.teams].map(([id, x]) => [byId.get(id)?.gm_name ?? id, x])) } }];
  if (!issues.length) return { skipped: 'no lineup worth fixing', autopilot: covered };
  // the moves are written by code, word for word from the optimizer; he writes only the needle in front of each (talk.ts,
  // 11 December: "Guentzel plays tonight, Suzuki projects lower, so bench Suzuki and slot Geekie at C" left Craig guessing)
  const fixes = issues.map((i) => ({ gm: i.gm, lines: n.teams.get(teams.find((t) => t.gm_name === i.gm)!.id)!.swaps.slice(0, 3).map(moveLine) }));
  const st = await state();
  const raw = await grok(system(st), `Lineup check before tonight's ${n.games} games. For each GM below, write one needle: a single short sentence (at most 14 words, no numbers, no player names, not starting with their name) that mocks them for leaving their lineup like this (never the fix itself, which is the right move), built on what's wrong (a goalie who isn't starting, an empty spot, a player with no game) and nothing else: you know the reason given and not the players' age, role or talent. The exact moves are added after your line by the site; don't restate them. Each GM gets a different joke.
${JSON.stringify(issues.map((i) => ({ gm: i.gm, whats_wrong: i.swaps })))}
Return JSON only: {"<GM first name>": "<needle>", ...}`, 400, 0.95, true, 'none');
  let needles: Record<string, string> = {};
  try { needles = JSON.parse(raw ?? '{}'); } catch { needles = {}; }
  const body = fixes.map((f) => {
    const jab = needleFor(needles[f.gm], f.gm, f.lines.join(' '), CRUDE);
    return `@${f.gm}, ${jab ? `${jab} ` : ''}${f.lines.join(' ')}`;
  }).join('\n\n');
  await post(body, { type: 'nudge', date: today });
  return { posted: 'lineup nudge', teams: issues.length, autopilot: covered };
}

// ─────────────── reply ───────────────
// answers anyone who says his name in a public channel, and everything in their private garry:<team> channel
const ROASTS = [
  (n: string, f: string) => `@${n}, ${f}. Honestly the most consistent thing about your team is the excuses. 🪣`,
  (n: string, f: string) => `@${n} manages a roster like it's a group chat: opens it, panics, closes it. For the record: ${f}.`,
  (n: string, f: string) => `Quick scouting report on @${n}: ${f}. Strengths: confidence. Weaknesses: everything that shows up in a box score.`,
  (n: string, f: string) => `@${n}, your lineup has more holes than a ${W().rec} net, and ${f}. Set it. Please. For the children.`,
];
const jokes = () => [
  'Why did the GM bring a ladder to the draft? He heard the first round had a lot of reaches. 🪜',
  'A goalie, a defenceman and a fantasy GM walk into a bar. The GM leaves early: his starter was on the bench. 🍺',
  `What do you call a league with ${L.ids.length} guys who all think they won the draft? Tuesday.`,
  `${L.brand.booby} is the only trophy that gets more expensive the longer you hold it. Ask around. 🪣`,
];

// "Garry, roast Terry" / "trash talk the leader" / "tell me a joke": who's the target, and what kind of chirp?
function chirpIntent(text: string, teams: Team[], asker: number) {
  const q = text.replace(new RegExp(`@?${bot()}[,:!]?`, 'ig'), ' ').toLowerCase();
  // "nice trash talk, Craig" is praise, not a request
  const praise = /\b(nice|good|great|love|loved|solid|best|decent)\s+(trash ?talk|chirp|roast|burn)/.test(q);
  const roast = !praise && /\b(roast|trash ?talk|chirp|burn|rip (on|into)|make fun|insult|destroy|humble|go (in|off) on|cook|dunk on|clown)\b/.test(q);
  const joke = /\b(joke|funny|make me laugh|one.?liner|comedy|humou?r me|something funny|entertain)\b/.test(q);
  if (!roast && !joke) return null;
  let target: Team | undefined;
  const everyone = roast && /\b(all|everyone|everybody|every (gm|team|one)|each (gm|team)|the (whole )?league|all of us|us all)\b/.test(q);
  if (roast && !everyone) {
    target = teams.find((t) => new RegExp(`\\b${t.gm_name.toLowerCase()}\\b`).test(q) || q.includes(t.name.toLowerCase()));
    if (!target && /\b(me|myself|my team)\b/.test(q)) target = teams.find((t) => t.id === asker);
  }
  return { kind: roast ? 'roast' as const : 'joke' as const, target, everyone, wantsLeader: /\b(leader|first place|whoever.s winning)\b/.test(q), wantsPeter: /\b(last place|peter|loser|basement)\b/.test(q) };
}

async function chirp(m: { id: number; channel: string; team_id: number; body: string }, intent: NonNullable<ReturnType<typeof chirpIntent>>) {
  const { league, teams, byId, standings } = await base();
  const table = [...standings].sort((a, b) => a.rank - b.rank);
  let target = intent.target;
  if (!target && intent.wantsLeader && table[0]) target = byId.get(table[0].team_id);
  if (!target && intent.wantsPeter && table.length) target = byId.get(table[table.length - 1].team_id);
  if (!target && intent.kind === 'roast') target = pick(teams.filter((t) => t.id !== m.team_id));   // "trash talk someone": Garry picks
  const asker = byId.get(m.team_id);
  const facts: Record<string, unknown> = { asked_by: asker?.gm_name, request: m.body, phase: league.phase };
  // "roast everyone": one line per GM, built from what's known about each
  if (intent.everyone) {
    const [{ data: bets }, { data: bals }] = await Promise.all([
      from('bets').select('creator_team,opponent_team,winner_team').eq('status', 'settled'),
      from('coin_balances').select('team_id,balance'),
    ]);
    facts.gms = teams.map((t) => {
      const st = standings.find((s) => s.team_id === t.id);
      const mine = (bets ?? []).filter((b) => b.creator_team === t.id || b.opponent_team === t.id);
      return { gm: t.gm_name, team: t.name, standing: st && Number(st.points) > 0 ? { rank: st.rank, points: Number(st.points) } : 'no games yet',
        ...(league.phase === 'keepers' ? { keepers_submitted: t.keepers_submitted } : {}), bet_record: `${mine.filter((b) => b.winner_team === t.id).length}-${mine.filter((b) => b.winner_team && b.winner_team !== t.id).length}`, coins: (bals ?? []).find((b) => b.team_id === t.id)?.balance ?? null };
    });
    const task = `${asker?.gm_name} asked you to trash talk every GM in the league, one by one. One short, specific line each (all ${teams.length} of them, the asker included), built on their standing, ${league.phase === 'keepers' ? 'keepers, ' : ''}bets and what you remember about them. ${cap(W().game)} decisions only.`;
    const fallback = [`${L.brand.bot.emoji} Fine. Everyone gets one.`, ...teams.map((t) => { const st = standings.find((s) => s.team_id === t.id); return `@${t.gm_name}: ${st && Number(st.points) > 0 ? `sitting ${st.rank}${['st', 'nd', 'rd'][st.rank - 1] ?? 'th'}` : 'no points yet'}${league.phase === 'keepers' && !t.keepers_submitted ? ' and still hasn’t submitted keepers' : ''}. ${pick(['Bold strategy.', 'Group chat GM.', 'Big talk, small box scores.', 'Somehow still in it.'])}`; })].join('\n');
    const body = await write(task, facts, fallback, 260, teams.map((t) => t.id));
    const { error } = await from('messages').insert({ channel: m.channel, kind: 'bot', body, reply_to: m.id, meta: { bot: 'garry', type: 'chirp', kind: 'roast', target: null, everyone: true } });
    if (error) throw error;
    return { replied: true, topic: 'roast', target: 'everyone' };
  }
  if (target) {
    const st = standings.find((s) => s.team_id === target!.id);
    const [{ data: bets }, { data: bal }, { data: rows }, { data: said }] = await Promise.all([
      from('bets').select('creator_team,opponent_team,winner_team,status').eq('status', 'settled').or(`creator_team.eq.${target.id},opponent_team.eq.${target.id}`),
      from('coin_balances').select('balance').eq('team_id', target.id).maybeSingle(),
      from('rosters').select('player_id,slot').eq('team_id', target.id),
      from('messages').select('body').eq('kind', 'user').eq('team_id', target.id).not('channel', 'like', 'dm:%').not('channel', 'like', 'garry:%').order('id', { ascending: false }).limit(5),
    ]);
    const { data: ps } = await from('players').select('name,injury_status,proj').in('id', (rows ?? []).map((r) => r.player_id));
    const w = (bets ?? []).filter((b) => b.winner_team === target!.id).length, l = (bets ?? []).length - w;
    facts.target = {
      gm: target.gm_name, team: target.name,
      standing: st && Number(st.points) > 0 ? { rank: st.rank, points: Number(st.points) } : 'no games yet (season not started, so no standings to brag about)',
      keepers_submitted: target.keepers_submitted, auto_lineup: target.auto_lineup,
      bet_record: `${w}-${l}`, coins: bal?.balance ?? null,
      injured_on_roster: (ps ?? []).filter((p) => p.injury_status).map((p) => `${p.name} (${p.injury_status})`).slice(0, 4),
      best_player: (ps ?? []).sort((a, b) => Number(b.proj) - Number(a.proj))[0]?.name ?? null,
      recent_things_they_said: (said ?? []).map((x) => x.body.slice(0, 120)),
    };
  }
  const task = intent.kind === 'joke'
    ? `A GM asked you for something funny. Tell one original ${W().game} or fantasy-league joke or a two-sentence bit about this league (use a real fact or memory if it makes it funnier). Under 60 words.`
    : `${asker?.gm_name} asked you to roast @${target?.gm_name}${target?.id === m.team_id ? ' (that is the asker; they asked for it)' : ''}. Chirp them hard but fair: 2-4 sentences, specific, built on the facts and what you remember about them. ${cap(W().game)} decisions, results, bets and things they said in chat only. Never their family, looks, job, health or money. End with a challenge (a bet, a trade, a lineup fix).`;
  const tst = target ? standings.find((s) => s.team_id === target!.id) : undefined;
  const f = target ? [target.keepers_submitted ? (tst && Number(tst.points) > 0 ? `you're sitting ${tst.rank}${['st', 'nd', 'rd'][tst.rank - 1] ?? 'th'}` : 'you haven\'t scored a point yet') : 'you still haven’t even submitted keepers', `your bet record is ${facts.target ? (facts.target as any).bet_record : '0-0'}`] : [];
  const fallback = intent.kind === 'joke' ? pick(jokes()) : target ? pick(ROASTS)(target.gm_name, pick(f)) : pick(jokes());
  const body = await write(task, facts, fallback, 90, target ? [target.id, m.team_id] : [m.team_id]);
  const { error } = await from('messages').insert({ channel: m.channel, kind: 'bot', body, reply_to: m.id, meta: { bot: 'garry', type: 'chirp', kind: intent.kind, target: target?.id ?? null } });
  if (error) throw error;
  return { replied: true, topic: intent.kind, target: target?.gm_name ?? null };
}

// ─────────────── chat: the model leads ───────────────
// Every message to Garry goes to the model with what a regular in the room would know: the conversation so far,
// where everyone stands, the cards of whoever is talking and whoever is mentioned, what he remembers about them,
// his own last few lines (so he doesn't repeat himself), and, when it's a question the site can answer, the site's
// verified answer to work from. The model decides whether it's a question, a roast, a joke or plain banter, and
// writes the reply in one call. The keyword answerer and the canned chirps are the fallback when the model is down.
type ChatMsg = { id: number; channel: string; team_id: number; body: string; kind: string; created_at: string; reply_to?: number | null; meta?: Record<string, unknown> | null };
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ORD = (n: number) => `${n}${['st', 'nd', 'rd'][((n + 90) % 100 - 10) % 10 - 1] ?? 'th'}`;

// one card per GM: where they stand, who carries them, who's hurt, how they bet, what they've said lately
async function gmCards(ids: number[], byId: Map<number, Team>, standings: any[], n: Night | null = null, full: number[] = [], caps: Record<string, number> | null = null) {
  if (!ids.length) return [];
  const [{ data: rows }, { data: bets }, { data: bals }, { data: said }, { data: modes }] = await Promise.all([
    from('rosters').select('team_id,player_id,slot').in('team_id', ids),
    from('bets').select('creator_team,opponent_team,winner_team').eq('status', 'settled'),
    from('coin_balances').select('team_id,balance,escrow').in('team_id', ids),
    from('messages').select('team_id,body').eq('kind', 'user').in('team_id', ids).not('channel', 'like', 'dm:%').not('channel', 'like', 'garry:%').order('id', { ascending: false }).limit(60),
    from('teams').select('id,auto_mode').in('id', ids),
  ]);
  const pids = [...new Set((rows ?? []).map((r) => r.player_id))];
  const [{ data: ps }, { data: ss }] = await Promise.all([
    from('players').select('id,name,injury_status').in('id', pids),
    from('player_season').select('player_id,fpts,gp').in('player_id', pids),
  ]);
  const pl = new Map((ps ?? []).map((p) => [p.id, p]));
  const fp = new Map((ss ?? []).map((x) => [x.player_id, Number(x.fpts)]));
  const scored = standings.some((x) => Number(x.points) !== 0);
  return ids.map((id) => {
    const t = byId.get(id);
    const st = standings.find((x) => x.team_id === id);
    const mine = (rows ?? []).filter((r) => r.team_id === id);
    const mb = (bets ?? []).filter((b) => b.creator_team === id || b.opponent_team === id);
    const bal = (bals ?? []).find((b) => b.team_id === id);
    return {
      gm: t?.gm_name, team: t?.name,
      standing: scored && st ? `${ORD(st.rank)}, ${f1(Number(st.points))} pts (today ${f1(Number(st.today))}, yesterday ${f1(Number(st.yesterday))}, bench ${f1(Number(st.bench ?? 0))})` : 'no points yet',
      carrying_them: mine.filter((r) => fp.get(r.player_id)).sort((a, b) => (fp.get(b.player_id) ?? 0) - (fp.get(a.player_id) ?? 0)).slice(0, 3).map((r) => `${pl.get(r.player_id)?.name} ${f1(fp.get(r.player_id) ?? 0)}`),
      hurt: mine.filter((r) => pl.get(r.player_id)?.injury_status).slice(0, 4).map((r) => `${pl.get(r.player_id)?.name} (${pl.get(r.player_id)?.injury_status})`),
      // the whole roster, slot by slot, for the GM asking: on 18 November Craig asked about IR and was told Granlund and
      // McCann were on it (Konecny was, healthy; Granlund was in Util) and that McCann couldn't go there (he could)
      ...(full.includes(id) ? { roster_now: [...mine].sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot)).map((r) => {
        const p = pl.get(r.player_id), inj = p?.injury_status as string | null | undefined;
        return `${r.slot}: ${p?.name}${inj ? ` (${inj}${r.slot === 'IR' ? '' : /suspen/i.test(inj) ? ', suspended: can\'t go on IR' : ', can go on IR'})` : r.slot === 'IR' ? ' (healthy now; may stay on IR)' : ''}`;
      }) } : {}),
      // how full each spot is against its cap, for the GM asking: on 10 December Craig's saved plan left a D spot empty
      // with 13 on a 12-man bench, every save was refused as "Bench is full", and Garry blamed 24 players off IR (the
      // exact limit, fine) three times. Read it from here: an empty spot and a long bench is the real story.
      ...(full.includes(id) && caps ? { slots_now: SLOT_ORDER.filter((s) => s !== 'IR' && caps[s] != null).map((s) => {
        const have = mine.filter((r) => r.slot === s).length, cap = Number(caps[s]);
        return `${s} ${have} of ${cap}${have < cap ? ` (${cap - have} empty)` : have > cap ? ` (${have - cap} over: fill the empty spot from the bench to fix it)` : ''}`;
      }).join(', ') } : {}),
      autopilot: (modes ?? []).find((x) => x.id === id)?.auto_mode ?? 'off',
      bets_won_lost: `${mb.filter((b) => b.winner_team === id).length}-${mb.filter((b) => b.winner_team && b.winner_team !== id).length}`,
      coins_free: bal ? Number(bal.balance) - Number(bal.escrow) : null,
      said_lately: (said ?? []).filter((x) => x.team_id === id).slice(0, 3).map((x) => x.body.slice(0, 100)),
      // tonight from the optimizer: the only lineup advice he may give, and what can't be fixed (not advice, a fact)
      ...(n?.games && n.teams.get(id) ? { tonight: ((x) => ({
        starters_who_play: `${x.can_fill} of ${x.slots}`,
        moves_worth_making: x.swaps.map((w) => (w.sit ? `${w.start} (${w.start_game}) in for ${w.sit} (${w.sit_why}), +${w.gain}` : `${w.start} into the empty slot, +${w.gain}`)),
        auto_pilot_sets_it: x.autopilot, sitting_with_no_fix: x.idle_no_fix,
      }))(n.teams.get(id)!) } : {}),
    };
  });
}

const SLOT_ORDER = ['C', 'LW', 'RW', 'D', 'Util', 'G', 'BN', 'IR'];

// how the site's roster rules really work, from the SQL that enforces them (move_player, add_player, _ir_ok), so a GM's
// rules question is answered from the rules and never made up (18 November: Craig was told IR players count against the
// roster and that a day-to-day player can't go on IR, both false, and told again after he corrected it)
function siteRules(league: { roster?: Record<string, number> | null } | null) {
  const caps = (league?.roster ?? {}) as Record<string, number>;
  const active = Object.entries(caps).filter(([k]) => k !== 'IR').reduce((n, [, v]) => n + Number(v), 0);
  const slots = Object.entries(caps).filter(([k]) => k !== 'IR' && k !== 'BN').map(([k, v]) => `${v} ${k}`).join(', ');
  return [
    `Lineup: ${slots} start; ${caps.BN ?? 0} bench spots. A player locks when his own game starts; everyone else can still move.`,
    `Roster: at most ${active} players off IR. Players on IR don't count toward it.`,
    `"Bench is full" or "Too many players at BN" with ${active} or fewer off IR means a starting spot is empty and the bench holds the extra player: put a bench player into the empty spot (slots_now on the GM's card shows which), then the rest saves. It never means drop someone.`,
    ...(caps.IR ? [
      `IR: ${caps.IR} spots. A player can be moved onto IR only while he's on the NHL injury report; any listing counts, day-to-day included; a suspension doesn't.`,
      `A player on IR who gets healthy may stay there: it blocks nothing and costs nothing.`,
      `A player comes off IR any time, even after his game has started, as long as the roster has a spot for him (under ${active} off IR); otherwise drop or trade someone first.`,
    ] : []),
    `Nothing in a lineup moves on its own unless the GM's auto-pilot is on (autopilot on their card): with it off, only the GM's own saves change it (Patrick, 10 December 2026). Never tell a GM with it off that the site will set, swap or fix anything.`,
    `Free-agent pickups are limited per season; extra pickups are traded between GMs, never bought.`,
    `Nothing else about the rules is known here: if a GM asks about a rule not on this list, say you don't know it and point them to the commissioner.`,
  ];
}

async function reply(messageId: number, dry = false) {
  const { data: m } = await everyMessage().select('*').eq('id', messageId).single() as { data: ChatMsg | null };
  if (!m || m.kind !== 'user') return { skipped: 'not a user message' };
  // Its writer keeps what they write from the AI (heard.ts): the league's own numbers answer it, as they do when the model
  // can't be reached, and nothing in this run asks the model anything
  const aside = keptFromAi(m);
  if (aside) runs.getStore()!.aside = true;
  // one answer per question: not twice for the same message, nor for the same words sent twice in a row
  if (!dry) {
    const { data: done } = await from('messages').select('id').eq('reply_to', m.id).limit(1);
    if (done?.length) return { skipped: 'already answered' };
    const { data: twins } = await everyMessage().select('id,body').eq('channel', m.channel).eq('team_id', m.team_id).eq('kind', 'user').lt('id', m.id)
      .gt('created_at', new Date(Date.parse(m.created_at) - 120_000).toISOString()).order('id', { ascending: false }).limit(3);
    const same = (twins ?? []).filter((x) => x.body.trim().toLowerCase() === m.body.trim().toLowerCase());
    if (same.length) {
      const { data: answered } = await from('messages').select('id').in('reply_to', same.map((x) => x.id)).limit(1);
      if (answered?.length) return { skipped: 'duplicate question' };
    }
  }
  const said = hasModel() ? await converse(m).catch((e) => { console.error('converse', e); return null; }) : null;
  // the message wasn't for him (a GM talking to another, his name only a word in it): he stays out of it
  if (said && 'pass' in said) return { skipped: 'not to him' };
  const out = said;
  if (dry) return out ?? { skipped: aside ? 'kept from the AI' : 'model unavailable' };
  let result: unknown;
  if (out) {
    const meta = out.mode === 'roast' || out.mode === 'joke'
      ? { bot: 'garry', type: 'chirp', kind: out.mode, target: out.target_id ?? null, engine: 2 }
      : { bot: 'garry', type: 'reply', topic: out.topic, mode: out.mode, engine: 2 };
    const { error } = await from('messages').insert({ channel: m.channel, kind: 'bot', body: out.reply, reply_to: m.id, meta });
    if (error) throw error;
    result = { replied: true, mode: out.mode, topic: out.topic };
  } else result = await legacyReply(m);
  if (aside) return { ...(result as object), aside };
  // then quietly learn from whatever's been said lately
  const learned = await learn().catch((e) => ({ error: String(e) }));
  return { ...(result as object), learned };
}

// a GM's watch list (migration 140), for their private line only: each player, whose roster he's on (or free) and how
// he's doing, so "anyone on my list worth grabbing?" gets a real answer
async function watchFacts(teamId: number, byId: Map<number, Team>) {
  const { data: w } = await from('watchlist').select('player_id').eq('team_id', teamId).order('added_at', { ascending: false }).limit(25);
  const ids = (w ?? []).map((r) => r.player_id as number);
  if (!ids.length) return [];
  const [{ data: ps }, { data: rs }] = await Promise.all([
    from('players').select('id,name,pos,nhl_team,injury_status,proj').in('id', ids),
    from('rosters').select('player_id,team_id').in('player_id', ids),
  ]);
  const own = new Map((rs ?? []).map((r) => [r.player_id as number, r.team_id as number]));
  return (ps ?? []).map((p) => `${p.name} (${p.pos}, ${p.nhl_team ?? 'no club'}, ${own.has(p.id) ? `on ${byId.get(own.get(p.id)!)?.gm_name ?? 'a'}'s team` : 'free agent'}${p.injury_status ? `, ${p.injury_status}` : ''}, projected ${f1(Number(p.proj ?? 0))})`);
}

// the players a message names, as a regular would know them: whose team, the season, the last five games and the
// latest news, so "is Kucherov cooked?" gets the real line rather than a guess
async function playerCards(text: string, byId: Map<number, Team>) {
  const ids = await findPlayers({ from }, text, 3).catch(() => [] as number[]);
  if (!ids.length) return [];
  const [{ data: ps }, { data: rs }, { data: ss }, { data: gs }, { data: news }] = await Promise.all([
    from('players').select('id,name,pos,nhl_team,injury_status,proj').in('id', ids),
    from('rosters').select('player_id,team_id,slot').in('player_id', ids),
    from('player_season').select('player_id,gp,fpts').in('player_id', ids),
    from('player_games').select('player_id,date,fpts,stats').in('player_id', ids).order('date', { ascending: false }).limit(ids.length * 8),
    db.from('news').select('headline,player_ids,published').overlaps('player_ids', ids).gt('published', new Date(Date.now() - 4 * 86400000).toISOString()).order('published', { ascending: false }).limit(6),
  ]);
  return (ps ?? []).map((p) => {
    const r = (rs ?? []).find((x) => x.player_id === p.id), s = (ss ?? []).find((x) => x.player_id === p.id);
    const last = (gs ?? []).filter((g) => g.player_id === p.id).slice(0, 5);
    return {
      player: p.name, pos: p.pos, club: p.nhl_team ?? 'no club',
      on: r ? `${byId.get(r.team_id)?.gm_name ?? 'a'}'s team${['BN', 'IR'].includes(r.slot) ? ` (${r.slot === 'BN' ? 'bench' : 'IR'})` : ''}` : 'free agent',
      season: s ? `${s.gp} games, ${f1(Number(s.fpts))} fantasy points (${f1(Number(s.gp) ? Number(s.fpts) / Number(s.gp) : 0)} a game)` : 'no games yet',
      last_games: last.map((g) => `${g.date}: ${f1(Number(g.fpts))} (${statWords(g.stats as Record<string, number>)})`),
      injury: p.injury_status ?? null,
      news: (news ?? []).filter((n) => ((n.player_ids ?? []) as number[]).includes(p.id)).slice(0, 2).map((n) => n.headline),
    };
  });
}

// what's happened in the league lately, as the room would know it: the last finished night's scores, his own wrap of
// it, and the last three days of moves (adds, drops, trades)
async function leagueWire(byId: Map<number, Team>) {
  const gm = (id: number | null) => (id ? byId.get(id)?.gm_name ?? 'someone' : 'someone');
  const today = ((await db.rpc('today_et')).data as string | null) ?? etDate(new Date());
  const [{ data: nights }, { data: moves }, { data: wrap }, { data: offers }] = await Promise.all([
    from('team_daily').select('team_id,date,points').lte('date', today).order('date', { ascending: false }).limit(Math.max(8, byId.size) * 2),
    from('transactions').select('type,team_id,other_team,player_id,created_at').in('type', ['add', 'drop', 'trade']).gt('created_at', new Date(Date.now() - 3 * 86400000).toISOString()).order('id', { ascending: false }).limit(15),
    from('messages').select('body,meta').eq('kind', 'bot').contains('meta', { bot: 'garry', type: 'recap' }).order('id', { ascending: false }).limit(1),
    // the offers the site posted to the chat (migration 353), as it wrote them: on 12 November, asked about Terry's offers,
    // he put Logan Cooley in the Makar offer (it was in the Rantanen one) and called them stabs at Patrick's keepers
    // (none went to Patrick), working from lines in the thread he couldn't tell apart
    from('messages').select('body,meta,created_at').eq('kind', 'system').contains('meta', { offer: true }).gt('created_at', new Date(Date.now() - 3 * 86400000).toISOString()).order('id', { ascending: false }).limit(12),
  ]);
  const tids = [...new Set((offers ?? []).map((o) => Number(o.meta?.trade)).filter(Boolean))];
  const { data: ts } = tids.length ? await from('trades').select('id,status,from_team,to_team').in('id', tids) : { data: [] as any[] };
  const tstat = new Map((ts ?? []).map((t) => [t.id, t]));
  // the last night that's over: today's once its wrap is up, else the latest before today
  const told = (wrap ?? [])[0]?.meta?.date as string | undefined;
  const lastNight = (nights ?? []).map((n) => n.date as string).find((d) => d < today || d === told);
  const pids = [...new Set((moves ?? []).map((x) => x.player_id).filter(Boolean))];
  const { data: ps } = pids.length ? await from('players').select('id,name').in('id', pids) : { data: [] as any[] };
  const pn = new Map((ps ?? []).map((p) => [p.id, p.name]));
  return {
    ...(lastNight ? { last_finished_night: { date: lastNight, scores: (nights ?? []).filter((n) => n.date === lastNight).sort((a, b) => Number(b.points) - Number(a.points)).map((n) => `${gm(n.team_id)} ${f1(Number(n.points))}`) } } : {}),
    ...(told && (wrap ?? [])[0] ? { your_wrap_of_it: `${told}: ${String(wrap![0].body).replace(/\s+/g, ' ').slice(0, 400)}` } : {}),
    trade_offers_last_3_days: (offers ?? []).map((o) => {
      const t = tstat.get(Number(o.meta?.trade));
      return `${String(o.created_at).slice(0, 10)} ${gm(t?.from_team ?? null)} to ${gm(t?.to_team ?? null)}: ${String(o.body).replace(/^\S+\s*Trade offer:\s*/u, '')} (${t?.status === 'proposed' ? 'still open' : t?.status ?? 'unknown'})`;
    }),
    moves_last_3_days: (moves ?? []).map((x) => `${String(x.created_at).slice(0, 10)} ${gm(x.team_id)} ${x.type === 'trade' ? `got ${pn.get(x.player_id) ?? 'a player'} from ${gm(x.other_team)}` : `${x.type === 'add' ? 'added' : 'dropped'} ${pn.get(x.player_id) ?? 'a player'}`}`),
  };
}

// his own back-and-forth with this GM before the conversation on screen: their message and his answer, the last few in
// a month, so "like I told you last week" is true and he can hold someone to what they said. Their private line only
// comes up on that private line.
// the last week only: on 29 December he brought back "that 24-off-IR bench logjam from last month" to Craig, his own wrong
// answer of 10 December, which Craig had told him was wrong at the time
async function exchanges(m: ChatMsg, shown: Set<number>) {
  const { data: mine } = await from('messages').select('id,body,reply_to,channel,created_at').eq('kind', 'bot').contains('meta', { bot: 'garry' })
    .not('reply_to', 'is', null).gt('created_at', new Date(Date.now() - 7 * 86400000).toISOString()).order('id', { ascending: false }).limit(80);
  const asked = (mine ?? []).filter((x) => !shown.has(x.id) && !shown.has(x.reply_to));
  if (!asked.length) return [];
  const { data: qs } = await from('messages').select('id,team_id,body,channel').in('id', asked.map((x) => x.reply_to)).eq('team_id', m.team_id).eq('deleted', false);
  const q = new Map((qs ?? []).map((x) => [x.id, x]));
  const privateLine = m.channel.startsWith('garry:');
  return asked.filter((x) => q.has(x.reply_to) && (privateLine || !String(q.get(x.reply_to)!.channel).startsWith('garry:'))).slice(0, 6).reverse()
    .map((x) => `${String(x.created_at).slice(0, 10)}${String(x.channel).startsWith('garry:') ? ' (private)' : ''} they said: "${String(q.get(x.reply_to)!.body).replace(/\s+/g, ' ').slice(0, 160)}" / you said: "${String(x.body).replace(/\s+/g, ' ').slice(0, 200)}"`);
}

// every open offer the asker or a GM they named is in, both seasons worked out (trade.ts): on 28 December Panagiotis asked
// about Todd's offer and got this season's points three times, and "it's about the picks for next season" went unanswered
async function tradeFacts(who: number[], byId: Map<number, Team>, standings: any[], league: any) {
  const { data: ts } = await from('trades').select('id,status,from_team,to_team,created_at').eq('status', 'proposed').order('id', { ascending: false }).limit(20);
  // and the deals done in the last three days, which the league is still talking about
  const { data: done } = await from('trades').select('id,status,from_team,to_team,created_at').eq('status', 'approved')
    .gt('created_at', new Date(Date.now() - 3 * 86400000).toISOString()).order('id', { ascending: false }).limit(10);
  const open = [...(ts ?? []), ...(done ?? [])].filter((t) => who.includes(t.from_team) || who.includes(t.to_team));
  if (!open.length) return [];
  const { data: items } = await from('trade_items').select('trade_id,from_team,player_id,pick_id,coins,pickups').in('trade_id', open.map((t) => t.id));
  const sides = [...new Set(open.flatMap((t) => [t.from_team, t.to_team]))];
  const { data: rs } = await from('rosters').select('team_id,player_id,slot').in('team_id', sides);
  const pids = [...new Set([...(rs ?? []).map((r) => r.player_id), ...(items ?? []).map((x) => x.player_id).filter(Boolean)])];
  const kids = [...new Set((items ?? []).map((x) => x.pick_id).filter(Boolean))];
  const [{ data: ps }, { data: ss }, { data: ks }] = await Promise.all([
    from('players').select('id,name,pos,elig,nhl_team,birth,proj,proj_gp,injury_status').in('id', pids),
    from('player_season').select('player_id,fpts,gp').in('player_id', pids),
    kids.length ? from('draft_picks').select('id,season,round,original_team').in('id', kids) : Promise.resolve({ data: [] as any[] }),
  ]);
  const season = new Map((ss ?? []).map((x) => [x.player_id, x]));
  const players = new Map<number, DeskPlayer>((ps ?? []).map((p) => [p.id, { id: p.id, name: p.name, pos: p.pos, elig: (p.elig ?? []) as string[], club: p.nhl_team, birth: p.birth,
    proj: Number(p.proj ?? 0), proj_gp: Number(p.proj_gp ?? 0), fpts: Number(season.get(p.id)?.fpts ?? 0), gp: Number(season.get(p.id)?.gp ?? 0), injury: p.injury_status ?? null }]));
  const picks = new Map<number, DeskPick>((ks ?? []).map((k) => [k.id, { id: k.id, season: k.season, round: k.round, original: k.original_team }]));
  const rosters = new Map<number, number[]>();
  for (const r of rs ?? []) rosters.set(r.team_id, [...(rosters.get(r.team_id) ?? []), r.player_id]);
  const caps = (league?.roster ?? {}) as Record<string, number>;
  const rosterMax = Object.entries(caps).filter(([k]) => k !== 'IR').reduce((a, [, v]) => a + Number(v), 0) || undefined;
  const today = ((await db.rpc('today_et')).data as string | null) ?? etDate(new Date());
  return tradeDesk({
    trades: open.map((t) => ({ id: t.id, status: t.status, from: t.from_team, to: t.to_team, created: String(t.created_at),
      items: (items ?? []).filter((x) => x.trade_id === t.id).map((x) => ({ from: x.from_team, player: x.player_id, pick: x.pick_id, coins: x.coins, pickups: x.pickups })) })),
    players, picks, rosters, gm: (t) => byId.get(t)?.gm_name ?? 'someone', rank: (t) => Number(standings.find((x) => x.team_id === t)?.rank) || null,
    teams: byId.size, keepers: Number(league?.keepers ?? 0) || 6, topScorerRule: !!league?.top_scorer_rule, today, slots: caps, rosterMax,
  }, who);
}

// the asker's lineup this minute and their saved plans, for the doctor in talk.ts
async function lineupDoctor(teamId: number, caps: Record<string, number>) {
  const today = ((await db.rpc('today_et')).data as string | null) ?? etDate(new Date());
  const [{ data: rs }, { data: ps }, { data: t }] = await Promise.all([
    from('rosters').select('player_id,slot').eq('team_id', teamId),
    from('lineup_plans').select('date,slot').eq('team_id', teamId).gt('date', today).order('date').limit(600),
    from('teams').select('auto_mode').eq('id', teamId).maybeSingle(),
  ]);
  const ids = (rs ?? []).map((r) => r.player_id as number);
  const { data: pl } = ids.length ? await from('players').select('id,name,injury_status').in('id', ids) : { data: [] as any[] };
  const pm = new Map((pl ?? []).map((p) => [p.id, p]));
  const plans = new Map<string, Record<string, number>>();
  for (const p of ps ?? []) { const d = plans.get(p.date) ?? {}; d[p.slot] = (d[p.slot] ?? 0) + 1; plans.set(p.date, d); }
  return doctor((rs ?? []).map((r) => ({ name: pm.get(r.player_id)?.name ?? 'someone', slot: r.slot, injury: pm.get(r.player_id)?.injury_status ?? null })),
    caps, [...plans].slice(0, 7).map(([date, slots]) => ({ date, slots })), !!t?.auto_mode && t.auto_mode !== 'off');
}

async function converse(m: ChatMsg) {
  const { teams, byId, standings } = await base();
  const asker = byId.get(m.team_id);
  const lower = m.body.toLowerCase();
  const mentioned = teams.filter((t) => t.id !== m.team_id && (new RegExp(`\\b${esc(t.gm_name.toLowerCase())}\\b`).test(lower) || lower.includes(t.name.toLowerCase())));
  const everyone = /\b(everyone|everybody|every (gm|team|one)|each (gm|team)|the (whole )?league|all (the )?(gms|teams)|all of (us|you))\b/.test(lower);
  const cardIds = everyone ? teams.map((t) => t.id) : [m.team_id, ...mentioned.map((t) => t.id)];
  const { league } = await base();
  const n = L.kind === 'fantasy' && league?.phase === 'season' ? await night(L.db, L.lid, etDate(new Date())).catch(() => null) : null;
  const fantasy = L.kind !== 'predict';
  const [st, now, mine, thread, cards, ans, mem, players, wire, parent] = await Promise.all([
    state(), situation(), recentLines(5),
    from('messages').select('id,team_id,kind,body,meta,reply_to,created_at').eq('channel', m.channel).eq('deleted', false).lte('id', m.id).order('id', { ascending: false }).limit(16),
    L.kind === 'predict' ? Promise.resolve([]) : gmCards(cardIds, byId, standings, n, [m.team_id], (league?.roster ?? null) as Record<string, number> | null),
    // a pool's facts come from its questions, never from the fantasy answer engine (no NHL slate in a Love Is Blind pool)
    L.kind === 'predict' ? Promise.resolve(null) : answer(facade(), m.body, m.team_id, { plain: true }).catch(() => null),
    recall(byId, [m.team_id, ...mentioned.map((t) => t.id)], 30, m.body).then((xs) => xs.filter((x) => !CRUDE.test(x))),
    fantasy ? playerCards(m.body, byId).catch(() => []) : Promise.resolve([]),
    fantasy ? leagueWire(byId).catch(() => null) : Promise.resolve(null),
    // the message they're replying to, when it's off the screen (a reply to his post from this morning)
    m.reply_to ? from('messages').select('id,team_id,kind,body,meta,created_at').eq('id', m.reply_to).maybeSingle().then((r) => r.data) : Promise.resolve(null),
  ]);
  const shown = new Set((thread.data ?? []).map((x) => x.id as number));
  // what they want, sorted before he answers (talk.ts): a help question gets the lineup worked out and no league news;
  // a GM coming back with "but..." after his answer is telling him he was wrong
  const rows = (thread.data ?? []) as { id: number; team_id: number | null; kind: string; body: string; reply_to: number | null; created_at: string }[];
  const fromThem = new Map(rows.filter((x) => x.team_id === m.team_id && x.kind === 'user').map((x) => [x.id, x]));
  const recent = Date.parse(m.created_at) - 2 * 3600000;
  const myAnswers = rows.filter((x) => x.kind === 'bot' && x.reply_to != null && fromThem.has(x.reply_to) && Date.parse(x.created_at) > recent)
    .sort((a, b) => a.id - b.id);
  const lastAnswer = myAnswers.at(-1) ?? null;
  const pushed = !!lastAnswer && isPushback(m.body, bot());
  let intent: Intent = intentOf(m.body, bot());
  if (pushed && (intent === 'banter' || intent === 'joke')) {
    const asked = intentOf(fromThem.get(lastAnswer!.reply_to!)?.body ?? '', bot());
    if (asked === 'help' || asked === 'advice') intent = asked;
  }
  const focused = intent === 'help' || intent === 'advice';
  const fedUp = FED_UP.test(m.body);
  const commish = await db.from('league_members').select('team_id').eq('league_id', L.lid).eq('role', 'commish').not('team_id', 'is', null).limit(1).then((r) => r.data?.[0]?.team_id as number | undefined, () => undefined);
  const commishName = commish ? byId.get(commish)?.gm_name ?? 'the commissioner' : 'the commissioner';
  const doc = fantasy && intent === 'help' ? await lineupDoctor(m.team_id, (league?.roster ?? {}) as Record<string, number>).catch(() => null) : null;
  const before = await exchanges(m, shown).catch(() => [] as string[]);
  // a trade question, or talk about one, gets every open offer it could be about, worked out for both seasons
  const TRADEY = /\b(trades?|offers?|deals?|counter|picks?|keepers?|next (season|year)|foresight|future|rebuild)\b/i;
  const aboutTrade = fantasy && (TRADEY.test(m.body) || (!!parent && (TRADEY.test(String(parent.body ?? '')) || !!(parent.meta as any)?.trade)));
  const desk = aboutTrade ? await tradeFacts([m.team_id, ...mentioned.map((t) => t.id)], byId, standings, league).catch((e) => { console.error('tradeFacts', e); return []; }) : [];
  // said to him, or only about him: "learn how to spell Garry" to Panagiotis on 28 December got an answer about the site
  const addressed = m.channel.startsWith('garry:') || new RegExp(`@${esc(bot())}\\b|^\\s*${esc(bot())}\\b`, 'i').test(m.body) || parent?.kind === 'bot';
  // the site's own lines (a trade offer, a pickup, the Book) are the league feed, not a GM talking
  // the feed names teams, not GMs: say whose team it is, or the model guesses (10 December: Todd's open challenge,
  // posted as "Hughes Your Daddy", was told to the room as Terry's four times)
  const whose = (body: string) => teams.reduce((b, t) => t.name && b.includes(t.name) ? b.split(t.name).join(`${t.name} (${t.gm_name}'s team)`) : b, body);
  const lines = (thread.data ?? []).reverse().map((x) => {
    const feed = x.kind === 'system' || (x.kind !== 'bot' && x.team_id == null);
    return `${x.kind === 'bot' ? bot() : feed ? '[league feed]' : byId.get(x.team_id)?.gm_name ?? 'someone'}: ${(feed ? whose(siteLine(x)) : x.body).replace(/\s+/g, ' ').slice(0, 280)}`;
  });
  const replyingTo = parent ? `${asker?.gm_name} is replying to ${parent.kind === 'bot' ? 'your' : `${byId.get(parent.team_id)?.gm_name ?? 'someone'}'s`} message from ${String(parent.created_at).slice(0, 16).replace('T', ' ')} UTC: "${siteLine(parent).replace(/\s+/g, ' ').slice(0, 500)}"` : '';
  const table = [...standings].sort((a, b) => a.rank - b.rank).map((x) => `${x.rank}. ${byId.get(x.team_id)?.gm_name} (${byId.get(x.team_id)?.name}) ${f1(Number(x.points))}`);
  const useful = ans && !['unknown', 'hello', 'chat'].includes(ans.topic);
  const privateLine = m.channel.startsWith('garry:');
  const poolBoard = L.kind === 'predict' ? await poolGames().then((games) => poolFacts(m.team_id, byId, games)).catch(() => null) : null;
  const watching = privateLine ? await watchFacts(m.team_id, byId).catch(() => []) : [];
  const prompt = [
    `Right now: ${now}`,
    table.length ? `Where everyone stands: ${table.join(' · ')}` : '',
    mem.length && intent !== 'help' ? `What you remember (use it when it fits, never list it):\n${mem.slice(0, focused ? 6 : 30).map((x) => '- ' + x).join('\n')}` : '',
    mine.length ? `Your last few lines in the chat. Do not reuse their openers, closers, jokes, nudges or catchphrases:\n${mine.map((x) => '- ' + x).join('\n')}` : '',
    cards.length ? `The GMs in this conversation (facts you can use; roster_now is ${asker?.gm_name}'s roster as it is this minute):\n${JSON.stringify(cards)}` : '',
    fantasy ? `How the site works (the only rules you know; never state a rule that isn't here):\n${siteRules(league).map((x) => '- ' + x).join('\n')}` : '',
    wire && Object.keys(wire).length && intent !== 'help' ? `What's happened in the league lately (facts you can use${focused ? ' only if the question is about it' : ''}):\n${JSON.stringify(wire)}` : '',
    doc ? `${asker?.gm_name}'s lineup, worked out this minute (true; the cause of a lineup problem is here or you don't know it):\n${doc.facts.map((x) => '- ' + x).join('\n')}` : '',
    intent === 'help' && fantasy ? `What the site's own messages mean:\n${SITE_MESSAGES.map((x) => '- ' + x).join('\n')}` : '',
    players.length ? `The players named, as they stand (facts you can use):\n${JSON.stringify(players)}` : '',
    desk.length ? `The trade desk: every open offer and deal just done that this is about, worked out for this season and next (true; the only trade numbers you know). ${L.info.short_name} keeps ${Number(league?.keepers ?? 6)} players a team each year${league?.top_scorer_rule ? ', and a team can\'t keep its own top scorer' : ''}:\n${JSON.stringify(desk)}\nHow to talk about it:\n${TRADE_TALK.map((x) => '- ' + x).join('\n')}` : '',
    before.length ? `Your earlier back-and-forth with ${asker?.gm_name} (oldest first; hold them to what they said, follow up on what you told them, and don't repeat yourself):\n${before.map((x) => '- ' + x).join('\n')}` : '',
    poolBoard ? `The pool's board (facts you can use; a price is the pool's chance, in percent):\n${JSON.stringify(poolBoard)}` : '',
    watching.length ? `${asker?.gm_name}'s watch list, the players they've starred (private to them: fine on this line, never in the league chat): ${watching.join('; ')}` : '',
    useful ? `The site's verified answer to the question (use its facts and keep any "👉 #/..." link that fits, in your own words, not its wording):\n${ans!.text}${Object.keys(ans!.facts ?? {}).length ? `\n${JSON.stringify(ans!.facts).slice(0, 1500)}` : ''}` : '',
    `${privateLine ? `This is ${asker?.gm_name}'s private line to you; nobody else reads it.` : 'This is the league chat; everyone reads it.'} The conversation, oldest first; the last line is ${asker?.gm_name}'s and it's the one you answer:\n${lines.join('\n')}`,
    replyingTo,
    lastAnswer ? `Your answers to ${asker?.gm_name} in this conversation so far (never say any of it again):\n${myAnswers.map((x) => '- ' + x.body.replace(/\s+/g, ' ').slice(0, 300)).join('\n')}` : '',
    pushed ? `${asker?.gm_name} is pushing back on your last answer. Assume it was wrong unless a fact above proves it right. Don't repeat it or reword it. If a fact above shows the real cause or the real answer, give it plainly${fedUp ? ' after owning the miss in a few words (no chirp back: they\'re annoyed, and they have a point)' : ''}; if nothing above shows it, say straight that you can't see it from here and that ${commishName} can check it. Never invent a cause.` : '',
    focused ? `This is a ${intent === 'help' ? 'help question: something on the site isn\'t doing what they want, or how a rule works' : 'question about what to do with their team'}. Answer it first, ${desk.length && intent === 'advice' ? 'in three or four sentences: the call, what the deal does to this season and to next season\'s keepers and picks (from the trade desk), and who it really suits' : `in one or two plain sentences: the ${intent === 'help' ? 'cause and the fix, from the lineup and the messages above' : 'call and the fact behind it'}`}. If the facts above don't give you the answer, say you can't tell from here${intent === 'help' ? ` and that ${commishName} can check it` : ''}; never guess a cause. Then at most one short jab, about ${asker?.gm_name} and this question only. Bring in no other GM${desk.length ? ' but the other side of the trade' : ''}, no bet, no standings and no league news unless they asked about it. mode is "answer".` : '',
    `Decide what ${asker?.gm_name} wants and reply:
- "answer": a question about the ${L.kind === 'predict' ? 'pool, a question on its board, the odds, the table' : 'league, a player, a team'}, the rules or the site. Answer it straight with the real numbers, then one jab.
- "roast": they asked you to trash talk someone, themselves or everyone (then one specific line per ${L.kind === 'predict' ? 'member' : 'GM'}). ${L.kind === 'predict' ? 'Their calls' : `${cap(W().game)} decisions`}, results, bets and chat only.
- "joke": they want something funny. Make it about this league if you can.
- "banter": anything else: talking to you, about you, at you, or about someone. React like a guy in the room: agree, argue, chirp back, take a side, have an opinion. Never list what you can do.${!addressed && !privateLine ? `
- "pass": the message isn't for you: ${asker?.gm_name} is talking to someone else and your name is only a word in it (a dig at how it's spelled, a reply to another GM). Then reply is "" and you say nothing. When they're talking about you to the room, a reply is fine, but answer ${asker?.gm_name}, not the room.` : ''}
Lineup advice comes only from a GM's "tonight" facts: name a move only if it's in moves_worth_making; if there are none, they're set, and a player in sitting_with_no_fix is nothing to fix (say so, or chirp the bad luck). Never tell anyone to bench or swap otherwise.
Be the sharpest guy in the room: connect what they said to something real (a number above, a move from the last three days, something they told you before, a running gag), take a position and back it with the facts, and when it's a real question about their team, end with the one thing worth doing (or say there's nothing to do). When they come back at you, answer what they actually said, build on the earlier exchange, and argue or concede on the facts; don't restart the bit.
When they say you got something wrong, check it against the facts above before answering: if they're right, say so in a few words and fix it, and never repeat the mistake; if the facts say you were right, show them the fact. Questions about the rules or their roster are answered from "How the site works" and roster_now, plainly, before any joke.
Rules: 1 to 4 sentences (a roast of everyone: one line per GM). Talk to ${asker?.gm_name} about what they said; bring in other GMs only when they asked about them or it's the point. Tag at most two GMs (every @ pings a phone), except in a roast of everyone. Don't run down the standings unless they asked. Read the room: praise for another GM is not a request to roast them, and sarcasm is sarcasm. Use only the facts given and what you remember; if you don't know something, say so in character. No stock openers, nothing from your last few lines, and a nudge only if it fits.
Return JSON only: {"mode": "answer"|"roast"|"joke"|"banter"${!addressed && !privateLine ? '|"pass"' : ''}, "target": "<first name of the GM you're roasting, or null>", "reply": "<your message>"}`,
  ].filter(Boolean).join('\n\n');
  let text = await grok(system(st), prompt, everyone ? 1100 : 600, focused ? 0.5 : 0.9, true, 'low');
  let j: { mode?: string; target?: string | null; reply?: string } | null = null;
  try { j = JSON.parse(text ?? ''); } catch { j = null; }
  if (j?.mode === 'pass' && !addressed && !privateLine) return { pass: true as const };
  let body = String(j?.reply ?? '').trim();
  if (!body) return null;
  // every number in a reply comes from what he was given or what the GM said, and every quote from someone who said
  // it; a reply that fails is written again once
  const quotes = quoteCheck([...lines, ...mem, ...before, replyingTo, m.body], teams.map((t) => t.gm_name.split(/\s+/)[0]));
  const numbers = numbersCheck(prompt + ' ' + m.body, {});
  // the same point twice in one conversation, and (with the lineup worked out) a cause the lineup rules out
  const again = repeatCheck(myAnswers.map((x) => x.body));
  const ruled = forbidCheck(doc?.forbid ?? []);
  const others = teams.map((t) => t.gm_name.split(/\s+/)[0]);
  const allowedGms = [asker?.gm_name ?? '', commishName, ...mentioned.map((t) => t.gm_name), ...desk.flatMap((d) => d.sides.map((x) => x.gm))].map((g) => g.split(/\s+/)[0]);
  const check = (b: string) => numbers(b) ?? quotes(b) ?? again(b) ?? ruled(b);
  const bad = check(body);
  if (bad) {
    console.warn('converse: rewriting', bad);
    text = await grok(system(st), `${prompt}\n\nYour first reply was wrong: ${bad}. Answer again from the facts only.`, everyone ? 1100 : 600, focused ? 0.4 : 0.7, true, 'low');
    try { const k = JSON.parse(text ?? ''); if (String(k?.reply ?? '').trim()) { j = k; body = String(k.reply).trim(); } } catch { /* keep the first */ }
    // still a number nobody gave him, or a quote nobody said: the sentences that carry it go, when most of the reply survives
    if (check(body)) body = salvage(body, check) ?? body;
  }
  // a help or advice answer stays with the people in it: a sentence that drags in another GM goes
  if (focused && !everyone) body = stayOnTopic(body, allowedGms, others) || body;
  // still saying the same thing, or still blaming what the lineup rules out: the honest answer beats a third try
  if (focused && (again(body) || ruled(body))) {
    console.warn('converse: giving up on', again(body) ?? ruled(body));
    body = doc?.empty.length && doc.benchOver > 0
      ? `My mistake. Your ${doc.empty.join(' and ')} spot${doc.empty.length > 1 ? 's are' : ' is'} empty and the bench is ${doc.benchOver} over: put a bench player in ${doc.empty.length > 1 ? 'them' : 'it'} and the rest saves.`
      : `I can't see what's blocking it from here, and I won't guess again. ${commishName} can check it.`;
  }
  // the brand writes no em dash (docs/BRAND.md); the JSON answer kept the model's, so the reply drops them here
  body = body.replace(/\s*—\s*/g, ', ');
  const mode = focused ? 'answer' : ['answer', 'roast', 'joke', 'banter'].includes(String(j?.mode)) ? String(j!.mode) : 'banter';
  const target = j?.target ? teams.find((t) => t.gm_name.toLowerCase() === String(j!.target).toLowerCase().replace(/^@/, '')) : undefined;
  return { mode, reply: body.slice(0, everyone ? 2000 : 1200), topic: useful ? ans!.topic : mode, target_id: target?.id ?? null };
}

// without the model (unreachable, refused, the league's budget spent, or not to be given this one): canned chirps, or the
// keyword answer with a stock opener
async function legacyReply(m: ChatMsg) {
  const { teams, byId } = await base();
  // why there is no more to it than the numbers is said to them on their own line, and never in a room others read
  const aside = keptFromAi(m) && m.channel.startsWith('garry:');
  // a prediction pool has its own: what its board says, never the fantasy league's answers (standin.ts)
  if (L.kind === 'predict') {
    const games = await poolGames().catch(() => [] as Game[]);
    const board = await poolFacts(m.team_id, byId, games).catch((e) => { console.error('poolFacts', e); return null; });
    const said = standIn({ text: m.body, bot: bot(), coin: coin().name, asker: m.team_id, names: new Map(teams.map((t) => [t.id, t.gm_name])), board, games, now: Date.now(), aside });
    const { error } = await from('messages').insert({ channel: m.channel, kind: 'bot', body: said.text, reply_to: m.id, meta: { bot: 'garry', type: said.topic === 'roast' || said.topic === 'joke' ? 'chirp' : 'reply', topic: said.topic } });
    if (error) throw error;
    return { replied: true, topic: said.topic, fallback: true };
  }
  const intent = chirpIntent(m.body, teams, m.team_id);
  if (intent) return chirp(m, intent);
  const ans = await answer(facade(), m.body, m.team_id, { aside });
  const { error } = await from('messages').insert({ channel: m.channel, kind: 'bot', body: ans.text, reply_to: m.id, meta: { bot: 'garry', type: 'reply', topic: ans.topic } });
  if (error) throw error;
  return { replied: true, topic: ans.topic, fallback: true };
}


// ─────────────── keeper report ───────────────
// the scheduler calls with the project's anon key (the legacy JWT with role anon, or a publishable key); the gateway
// has already checked it, so reading the role off it is enough to tell cron from a person's session
function isAnonCaller(token: string) {
  if (!token) return false;
  if (token === ANON_KEY || token.startsWith('sb_publishable_')) return true;
  try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon'; } catch { return false; }
}
// who may run the commissioner's tasks (the keeper report, memory passes, the league column, probes): the commissioner
// of the league the run is scoped to, or whoever holds the platform's admin key (x-admin-key, checked against the
// database). The public anon key alone is not enough: it ships in the site, so anyone has it.
async function callerMayRun(req: Request) {
  const key = req.headers.get('x-admin-key');
  if (key) { const { data } = await db.rpc('admin_key_ok', { p_key: key }); if (data === true) return true; }
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '');
  if (!token || isAnonCaller(token)) return false;
  const { data: u } = await db.auth.getUser(token);
  if (!u?.user) return false;
  const { data: m } = await db.from('league_members').select('role').eq('user_id', u.user.id).eq('league_id', L.lid).maybeSingle();
  return m?.role === 'commish';
}
// which leagues a request is about: ?league=N, else a signed-in person's active league, else every active league
async function leaguesFor(req: Request, url: URL, task = ''): Promise<number[]> {
  const asked = Number(url.searchParams.get('league'));
  if (asked > 0) return [asked];
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '');
  if (token && !isAnonCaller(token)) {
    const { data: u } = await db.auth.getUser(token);
    if (u?.user) {
      const { data: a } = await db.from('accounts').select('active_league_id').eq('user_id', u.user.id).maybeSingle();
      if (a?.active_league_id) return [a.active_league_id];
      const { data: m } = await db.from('league_members').select('league_id').eq('user_id', u.user.id).order('league_id').limit(1).maybeSingle();
      if (m) return [m.league_id];
    }
  }
  // a prediction pool has no games and no hockey to talk about, so the scheduled posts are for fantasy leagues, except
  // the morning: a pool's morning (poolDaily) posts on the days something happened or is about to (13 October 2026;
  // the first scheduled run left the pools out and Pod Squad got no post on the premiere's eve)
  let q = db.from('leagues').select('id').eq('status', 'active');
  // and the Monday post: a pool's week (poolWeekly), 14 October 2026
  if (task !== 'daily' && task !== 'weekly') q = q.eq('kind', 'fantasy');
  const { data: all } = await q.order('id');
  return (all ?? []).map((l) => l.id);
}

async function keeperReport() {
  const { league, teams, byId } = await base();
  const max = Number(league.keepers ?? 6);
  const { data: rosters } = await from('rosters').select('team_id,player_id,keeper,acquired,prev_fp');
  const rows = rosters ?? [];
  const all: KP[] = [];
  for (let start = 0; start < 20000;) {
    const { data } = await from('players').select('id,name,pos,elig,proj,injury_status,nhl_team').order('id').range(start, start + 999);
    if (!data?.length) break;
    all.push(...data.map((p) => ({ id: p.id, name: p.name, pos: p.pos, elig: p.elig ?? [], proj: Number(p.proj), injury_status: p.injury_status, nhl_team: p.nhl_team })));
    start += data.length;
  }
  const pl = new Map(all.map((p) => [p.id, p]));
  // the banned top scorer per team (highest last-season points, ties to the lower id), and the default keepers
  const banned = new Set<number>();
  if (league.top_scorer_rule) for (const t of teams) {
    const best = rows.filter((r) => r.team_id === t.id && r.prev_fp != null).sort((a, b) => Number(b.prev_fp) - Number(a.prev_fp) || a.player_id - b.player_id)[0];
    if (best) banned.add(best.player_id);
  }
  const finalized = rows.some((r) => r.acquired === 'keeper');
  const keepersOf = (t: number) => {
    const mine = rows.filter((r) => r.team_id === t);
    let ids: number[];
    if (finalized) ids = mine.filter((r) => r.acquired === 'keeper').map((r) => r.player_id);
    else if (mine.some((r) => r.keeper)) ids = mine.filter((r) => r.keeper).map((r) => r.player_id);
    else ids = mine.filter((r) => r.prev_fp != null && !banned.has(r.player_id)).sort((a, b) => Number(b.prev_fp) - Number(a.prev_fp) || a.player_id - b.player_id).slice(0, max).map((r) => r.player_id);
    return ids.map((id) => pl.get(id)).filter(Boolean) as KP[];
  };
  // once keepers are final the released players are back in the pool, so the best possible set is unknowable: treat the keepers as it
  const eligibleOf = (t: number) => finalized ? keepersOf(t) : rows.filter((r) => r.team_id === t && !banned.has(r.player_id)).map((r) => pl.get(r.player_id)).filter(Boolean) as KP[];
  const grades = gradeAllKeepers(teams.map((t) => ({ id: t.id, submitted: !!t.keepers_submitted })), keepersOf, eligibleOf, all, max);
  const table = [...grades.values()].sort((a, b) => a.rank - b.rank);
  const facts = table.map((g) => ({
    team_id: g.team, gm: byId.get(g.team)?.gm_name, team: byId.get(g.team)?.name,
    grade: g.grade, rank_by_keepers: g.rank, projected_points_from_keepers: g.proj, ...(finalized ? {} : { pct_of_best_possible_set: g.efficiency }), starters_filled_of_12: g.filled, gaps: g.gaps, injured: g.injured,
    saved_keepers: g.submitted ? 'yes' : 'no, using the default (top 6 by last season, top scorer excluded)',
    keepers: g.keepers.map((k) => `${k.player.name} (${k.player.pos}, ${k.player.nhl_team}, proj ${Math.round(k.player.proj)}, #${k.posRank} at ${k.player.pos}, ${k.tier}${k.injured ? ', ' + k.player.injury_status : ''})`),
    ...(finalized ? {} : { sent_back_to_pool: g.leftBehind.map((p) => `${p.name} (${Math.round(p.proj)})`) }),
  }));
  let out: { intro?: string; teams?: { team_id: number; take: string }[]; predictions?: { team_id: number; rank: number; line: string }[]; bold?: string } | null = null;
  if (apiKey) {
    const txt = await grok(persona((await state())?.briefing) + `\nYou are writing your keeper report for the league. Stay PG-13, ${W().game} decisions only. Return JSON only.`,
      `Grade and chirp every team's keepers, then predict the final regular-season standings for 2026-27 based on the keepers (the draft hasn't happened; keepers are the core, the draft fills the rest, so a great keeper set is a head start, not a lock).
Return exactly: {"intro": "<2-3 sentences opening the report>", "teams": [{"team_id": <id>, "take": "<2-3 sentences on that GM's keepers: what's strong, what's missing, one chirp; mention a player by name>"}], "predictions": [{"team_id": <id>, "rank": <1-${teams.length}>, "line": "<one short line why>"}], "bold": "<one bold, specific prediction for the season>"}
Every team must appear once in teams and once in predictions with ranks 1..${teams.length}.

Facts (JSON):\n${JSON.stringify(facts)}`, 2200, 0.85, true, 'low');
    try { out = JSON.parse(txt ?? ''); } catch { out = null; }
  }
  const ranksOk = out?.predictions?.length === teams.length && new Set(out!.predictions!.map((p) => p.rank)).size === teams.length && out!.predictions!.every((p) => byId.has(p.team_id));
  const takesOk = out?.teams?.length === teams.length && out!.teams!.every((t) => byId.has(t.team_id) && typeof t.take === 'string');
  const llm = !!(out && ranksOk && takesOk);
  const report = {
    generated_at: new Date().toISOString(), llm,
    intro: llm ? String(out!.intro ?? '') : `Keepers are ${finalized ? 'locked' : 'mostly in'}, so here's the report card before anyone can blame the draft. ${table[0] ? `${byId.get(table[0].team)?.gm_name} kept the best six on paper` : ''}${table.at(-1) ? `; ${byId.get(table.at(-1)!.team)?.gm_name}, we need to talk.` : '.'}`,
    teams: table.map((g) => ({ team_id: g.team, grade: g.grade, take: llm ? out!.teams!.find((t) => t.team_id === g.team)!.take : `${g.grade}: ${g.keepers[0] ? `${g.keepers[0].player.name} carries it` : 'no keepers'}${g.gaps.length ? `, but the draft has to find ${g.gaps.join(', ')}` : ', and the starting lineup is nearly full already'}${!finalized && g.efficiency < 90 ? `. Left ${100 - g.efficiency}% of the possible value on the table.` : '.'}` })),
    predictions: llm ? out!.predictions!.map((p) => ({ team_id: p.team_id, rank: p.rank, line: String(p.line ?? '') })) : table.map((g) => ({ team_id: g.team, rank: g.rank, line: `${g.proj} projected from the keepers, ${g.filled} of 12 starters already filled` })),
    bold: llm ? String(out!.bold ?? '') || null : null,
  };
  const { data: lg } = await from('league').select('info').single();
  await from('league').update({ info: { ...(lg?.info ?? {}), keeper_report: report } });
  const preds = [...report.predictions].sort((a, b) => a.rank - b.rank);
  await post([
    `${L.brand.bot.emoji} ${bot()}'s keeper report is in. Grades: ${table.map((g) => `${byId.get(g.team)?.gm_name} ${g.grade}`).join(' · ')}.`,
    `Predicted finish: ${preds.map((p) => `${p.rank}. ${byId.get(p.team_id)?.gm_name}`).join(', ')}.${report.bold ? ` Bold call: ${report.bold}` : ''}`,
    `Full takes on every team's keepers 👉 #/keepers`,
  ].join('\n'), { type: 'keepers', date: etDate(new Date()) });
  return { posted: true, llm, grades: table.map((g) => ({ team: byId.get(g.team)?.gm_name, grade: g.grade })) };
}

// ─────────────── draft prep nags ───────────────
// the day before and the afternoon of the draft: who hasn't built a queue, turned on alerts, or looked at their
// gaps, with the exact taps to fix it, plus a personal nudge in each slacker's notification bell
async function draftPrep() {
  const { league, teams } = await base();
  const { data: ds } = await from('draft_state').select('season,status').single();
  if (!league.draft_at || ds?.status !== 'scheduled') return { skipped: ds?.status ?? 'no draft' };
  const hours = Math.round((new Date(league.draft_at).getTime() - Date.now()) / 3600000);
  if (hours < 0 || hours > 40) return { skipped: `draft in ${hours}h` };
  const slotKey = hours <= 6 ? 'day' : 'eve';
  if (await alreadyPosted('draftprep', `${ds.season}-${slotKey}`)) return { skipped: 'already posted' };
  const [{ data: queue }, { data: push }, { data: rosters }, { data: picks }, { data: tq }] = await Promise.all([
    from('draft_queue').select('team_id'),
    from('push_subscriptions').select('team_id'),
    from('rosters').select('team_id,player_id'),
    from('draft_picks').select('team_id,overall').eq('season', ds.season).is('player_id', null).not('overall', 'is', null).order('overall'),
    from('teams').select('id,autodraft').eq('role', 'gm'),
  ]);
  const ids = (rosters ?? []).map((r) => r.player_id);
  const { data: ps } = await from('players').select('id,pos,elig,proj').in('id', ids);
  const pl = new Map((ps ?? []).map((p) => [p.id, { id: p.id, pos: p.pos, elig: p.elig ?? [], proj: Number(p.proj) } as GP]));
  const caps = (league.roster ?? { C: 2, LW: 2, RW: 2, D: 3, Util: 1, G: 2 }) as Record<string, number>;
  const gapsOf = (t: number) => {
    const mine = (rosters ?? []).filter((r) => r.team_id === t).map((r) => pl.get(r.player_id)).filter(Boolean) as GP[];
    const by: Record<string, number> = {};
    for (const s of lineupStrength(mine).starters) by[s.slot] = (by[s.slot] ?? 0) + 1;
    return ['C', 'LW', 'RW', 'D', 'Util', 'G'].filter((s) => (by[s] ?? 0) < (caps[s] ?? 0)).map((s) => `${(caps[s] ?? 0) - (by[s] ?? 0)} ${s}`);
  };
  const qCount = new Map<number, number>(), pCount = new Map<number, number>();
  for (const q of queue ?? []) qCount.set(q.team_id, (qCount.get(q.team_id) ?? 0) + 1);
  for (const p of push ?? []) pCount.set(p.team_id, (pCount.get(p.team_id) ?? 0) + 1);
  const auto = new Map((tq ?? []).map((t) => [t.id, !!t.autodraft]));
  const gms = teams.map((t) => ({
    id: t.id, gm: t.gm_name, team: t.name, first_pick: (picks ?? []).find((p) => p.team_id === t.id)?.overall ?? null,
    queue: qCount.get(t.id) ?? 0, alerts_on: (pCount.get(t.id) ?? 0) > 0, autodraft: auto.get(t.id) ?? false, gaps: gapsOf(t.id),
  }));
  const noQueue = gms.filter((g) => g.queue === 0), noAlerts = gms.filter((g) => !g.alerts_on), ready = gms.filter((g) => g.queue > 0 && g.alerts_on);
  const when = new Date(league.draft_at).toLocaleString('en-CA', { timeZone: 'America/Toronto', weekday: 'long', hour: 'numeric', minute: '2-digit' }) + ' ET';
  const facts = { draft_at: when, hours_to_draft: hours, slot: slotKey, pick_seconds: league.pick_seconds, rounds: league.draft_rounds, gms,
    how_to: { queue: 'Draft tab, star players (or the star on the cheat sheet at #/draft/sheet); autodraft takes the top of the queue when you are away', alerts: `My Profile, Alerts, Turn on alerts; iPhone: add ${L.info.short_name} to the Home Screen first`, cheat_sheet: 'More menu, Draft cheat sheet: your gaps, the best 10 at each, and the odds each lasts to your pick', call: 'Draft page, Join the call; the first one in signs in with Google or GitHub' } };
  const fallback = [
    `📋 ${hours <= 6 ? `Draft night. ${hours} hours.` : `Draft eve, boys. ${when}, ${league.pick_seconds} seconds a pick.`}`,
    noQueue.length ? `No queue yet: ${noQueue.map((g) => '@' + g.gm).join(', ')}. If your phone dies, the robot picks off projections instead of your list. Draft tab, star 15 guys. Two minutes.` : 'Everyone has a queue. Who are you people.',
    noAlerts.length ? `No alerts: ${noAlerts.map((g) => '@' + g.gm).join(', ')}. You will not know you are on the clock. My Profile, Alerts, turn them on (iPhone: Home Screen first).` : '',
    `Cheat sheet is live: your gaps, best 10 at each, and the odds each one lasts to your pick 👉 #/draft/sheet`,
    ready.length ? `Gold stars for ${ready.map((g) => g.gm).join(', ')}: queue built, alerts on. Dangerous.` : '',
    `Join the call from the Draft page. First one in signs in and opens the room. Somebody put coins on who goes #1.`,
  ].filter(Boolean).join('\n');
  const body = await write(`Write the ${slotKey === 'day' ? 'draft day' : 'draft eve'} post for the league chat: hype the room, then name exactly who has no draft queue and who has no alerts, with the taps to fix each (from how_to), and one line each on the GMs who are ready. Mention the cheat sheet with its link and the call. Keep every "👉 #/..." link.`, facts, fallback, 220, teams.map((t) => t.id));
  await post(body, { type: 'draftprep', date: `${ds.season}-${slotKey}` });
  // and a personal nudge in the bell for anyone missing something
  const notes = gms.filter((g) => g.queue === 0 || !g.alerts_on).map((g) => ({
    team_id: g.id, kind: 'draftprep', link: g.queue === 0 ? '/draft/sheet' : '/profile',
    body: `📋 Draft in ${hours}h. ${g.queue === 0 ? 'Your queue is empty: star your targets so autodraft has a list. ' : ''}${!g.alerts_on ? 'Alerts are off: turn them on so you know when you are on the clock.' : ''}`.trim(),
  }));
  if (notes.length && !dry()) await from('notifications').insert(notes);
  return { posted: slotKey, no_queue: noQueue.map((g) => g.gm), no_alerts: noAlerts.map((g) => g.gm) };
}

// ─────────────── draft recap ───────────────
async function draftRecap() {
  const { teams, byId } = await base();
  const { data: ds } = await from('draft_state').select('season,status').single();
  if (ds?.status !== 'done') return { skipped: 'draft not finished' };
  if (await alreadyPosted('draft', ds.season)) return { skipped: 'already posted' };
  const [{ data: picks }, { data: kept }] = await Promise.all([
    from('draft_picks').select('overall,round,team_id,player_id,auto').eq('season', ds.season).not('player_id', 'is', null).order('overall'),
    from('rosters').select('team_id,player_id').eq('acquired', 'keeper'),
  ]);
  const ids = [...new Set([...(picks ?? []).map((p) => p.player_id), ...(kept ?? []).map((k) => k.player_id)])];
  const pl = new Map<number, GP & { name: string }>();
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await from('players').select('id,name,pos,elig,proj').in('id', ids.slice(i, i + 300));
    for (const p of data ?? []) pl.set(p.id, { ...p, proj: Number(p.proj) });
  }
  // everyone not kept, ranked by projection, is where a player "should" have gone
  const keptIds = new Set((kept ?? []).map((k) => k.player_id));
  const { data: poolRows } = await from('players').select('id').order('proj', { ascending: false }).limit(400);
  const poolRank = new Map((poolRows ?? []).filter((r) => !keptIds.has(r.id)).map((r, i) => [r.id, i + 1]));
  const byTeam = new Map<number, (GP & { name: string })[]>(teams.map((t) => [t.id, []]));
  for (const k of kept ?? []) { const p = pl.get(k.player_id); if (p) byTeam.get(k.team_id)?.push(p); }
  for (const k of picks ?? []) { const p = pl.get(k.player_id); if (p) byTeam.get(k.team_id)?.push(p); }
  const grades = [...gradeTeams(byTeam).values()].sort((a, b) => a.rank - b.rank);
  const vals = (picks ?? []).map((k) => ({ gm: byId.get(k.team_id)?.gm_name, player: pl.get(k.player_id)?.name, overall: k.overall, auto: k.auto, value: k.overall - (poolRank.get(k.player_id) ?? k.overall) }));
  const steal = [...vals].sort((a, b) => b.value - a.value)[0];
  const reach = [...vals].filter((v) => v.overall <= 48).sort((a, b) => a.value - b.value)[0];
  const autos = teams.map((t) => ({ gm: t.gm_name, n: (picks ?? []).filter((k) => k.team_id === t.id && k.auto).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const facts = {
    season: ds.season,
    grades: grades.map((g) => ({ gm: byId.get(g.team)?.gm_name, team: byId.get(g.team)?.name, grade: g.grade, rank: g.rank, projected_starter_points: Math.round(g.starterPts) })),
    first_overall: vals[0], steal_of_the_draft: steal, biggest_reach: reach, most_autopicks: autos[0] ?? null,
  };
  const top = grades[0], low = grades[grades.length - 1];
  const g = (t: number) => byId.get(t)!;
  const fallback = [
    `🏁 Draft's done and ${bot()}'s got the red pen out. Report cards:`,
    ...grades.map((x) => `${x.grade.padEnd(2)} @${g(x.team).gm_name}${g(x.team).gm_name === g(x.team).name ? '' : ` (${g(x.team).name})`}`),
    steal ? `🥷 Steal of the draft: ${steal.player} at #${steal.overall} to @${steal.gm}.` : '',
    reach ? `🚨 Reach of the night: ${reach.player} at #${reach.overall}, @${reach.gm}. Bold.` : '',
    autos[0] ? `🤖 @${autos[0].gm} let the robot make ${autos[0].n} pick${autos[0].n > 1 ? 's' : ''}. Hope it was a good date.` : '',
    `@${g(top.team).gm_name} is the paper champ. @${g(low.team).gm_name}, the season is long, bud. Set those lineups, and someone put coins on it.`,
  ].filter(Boolean).join('\n');
  const body = await write('Write the post-draft report card for the league chat: give every GM their letter grade (use the grades given, in rank order, one short line each), crown the steal of the draft, roast the biggest reach, and hype the season opener.', facts, fallback, 260);
  await post(body, { type: 'draft', date: ds.season });
  return { posted: true, grades: facts.grades.length };
}

// ─────────────── weekly awards + power rankings ───────────────
// Monday-to-Sunday week that ended yesterday; power rank = 60% last-14-day pace, 40% season standing
async function weekly() {
  const { league, teams, byId, standings } = await base();
  if (league.phase !== 'season') return { skipped: league.phase };
  const end = etDate(new Date(Date.now() - 86400000));
  const start = etDate(new Date(Date.now() - 7 * 86400000));
  const start14 = etDate(new Date(Date.now() - 14 * 86400000));
  if (await alreadyPosted('weekly', end)) return { skipped: 'already posted' };
  const { data: daily } = await from('team_daily').select('team_id,date,points').gte('date', start14).lte('date', end);
  const week = (daily ?? []).filter((d) => d.date >= start);
  if (week.length === 0) return { skipped: 'no games last week' };
  const sum = (rows: { team_id: number; points: number }[]) => {
    const m = new Map<number, number>(teams.map((t) => [t.id, 0]));
    for (const r of rows) m.set(r.team_id, (m.get(r.team_id) ?? 0) + Number(r.points));
    return m;
  };
  const wk = sum(week), two = sum(daily ?? []);
  const table = teams.map((t) => ({ team_id: t.id, gm: t.gm_name, team: t.name, points: Math.round((wk.get(t.id) ?? 0) * 10) / 10 })).sort((a, b) => b.points - a.points);
  const best = table[0], worst = table[table.length - 1];

  // player of the week: most points while starting for someone
  const { data: snaps } = await from('lineup_snapshots').select('team_id,player_id,game_id,slot').gte('date', start).lte('date', end).not('slot', 'in', '("BN","IR")');
  const ids = [...new Set((snaps ?? []).map((s) => s.player_id))];
  const byPlayer = new Map<number, { pts: number; team: number }>();
  for (let i = 0; i < ids.length; i += 300) {
    const { data: pgs } = await from('player_games').select('player_id,game_id,fpts').gte('date', start).lte('date', end).in('player_id', ids.slice(i, i + 300));
    for (const g of pgs ?? []) {
      const s = (snaps ?? []).find((x) => x.player_id === g.player_id && x.game_id === g.game_id);
      if (!s) continue;
      const cur = byPlayer.get(g.player_id) ?? { pts: 0, team: s.team_id };
      byPlayer.set(g.player_id, { pts: cur.pts + Number(g.fpts), team: s.team_id });
    }
  }
  const topId = [...byPlayer.entries()].sort((a, b) => b[1].pts - a[1].pts)[0];
  let star: { player: string; gm: string | undefined; points: number } | null = null;
  if (topId) {
    const { data: p } = await from('players').select('name').eq('id', topId[0]).single();
    star = { player: p?.name ?? '?', gm: byId.get(topId[1].team)?.gm_name, points: Math.round(topId[1].pts * 10) / 10 };
  }

  // a head-to-head league (migrations 118, 120, 121): the week's results lead the column, and the season rank is the
  // W-L-T table, not the points table
  let h2h: { results: { home: string | undefined; home_pts: string; away: string | undefined; away_pts: string; winner: string | undefined; margin: string }[]; playoff: boolean; table: { team_id: number; rank: number; w: number; l: number; t: number }[] } | null = null;
  if (league.format === 'h2h') {
    const cats = !!league.categories?.length;
    const sc = (v: unknown) => (cats ? String(Math.round(Number(v ?? 0))) : f1(Number(v ?? 0)));
    const [{ data: ms }, { data: tbl }, { data: br }] = await Promise.all([
      L.db.rpc('h2h_scores'), L.db.rpc('h2h_standings'),
      Number(league.h2h_playoffs ?? 0) >= 2 ? L.db.rpc('h2h_bracket') : Promise.resolve({ data: [] as unknown[] }),
    ]);
    type Row = { home: number; away: number | null; hp: number; ap: number | null };
    // every week that ended in the column's seven days: a season's last week can end on any day, not only a Sunday
    const reg: Row[] = ((ms ?? []) as any[]).filter((m) => m.ends >= start && m.ends <= end && m.status === 'final' && m.away_team != null)
      .map((m) => ({ home: m.home_team, away: m.away_team, hp: Number(m.home_pts), ap: Number(m.away_pts) }));
    const po: Row[] = ((br ?? []) as any[]).filter((g) => g.ends >= start && g.ends <= end && g.status === 'final' && g.low_team != null)
      .map((g) => ({ home: g.high_team, away: g.low_team, hp: Number(g.high_pts), ap: Number(g.low_pts) }));
    const rows = reg.length ? reg : po;
    h2h = {
      playoff: !reg.length && po.length > 0,
      results: rows.map((r) => {
        const homeWon = r.hp > (r.ap ?? 0) || (po.length > 0 && !reg.length && r.hp === r.ap);   // a playoff tie goes to the higher seed
        return { home: byId.get(r.home)?.gm_name, home_pts: sc(r.hp), away: byId.get(r.away!)?.gm_name, away_pts: sc(r.ap),
          winner: r.hp === r.ap && reg.length ? undefined : byId.get(homeWon ? r.home : r.away!)?.gm_name, margin: sc(Math.abs(r.hp - (r.ap ?? 0))) };
      }),
      table: ((tbl ?? []) as any[]).map((t) => ({ team_id: t.team_id, rank: t.rank, w: t.w, l: t.l, t: t.t })),
    };
  }

  // lineup management (migration 133): each team's lineups against the best it could have played from the same
  // players, night by night; the sharpest and the one who left the most out
  const { data: effRows } = await L.db.rpc('lineup_efficiency', { p_from: start, p_to: end });
  const effBy = new Map<number, { pts: number; best: number }>();
  for (const r of (effRows ?? []) as { team_id: number; points: number; best: number }[]) {
    const e = effBy.get(r.team_id) ?? { pts: 0, best: 0 };
    e.pts += Number(r.points); e.best += Number(r.best); effBy.set(r.team_id, e);
  }
  const effTable = [...effBy.entries()].filter(([id, e]) => byId.has(id) && e.best > 0)
    .map(([id, e]) => ({ gm: byId.get(id)?.gm_name, pct: Math.round((e.pts / e.best) * 100), left_out: Math.round((e.best - e.pts) * 10) / 10 }))
    .sort((a, b) => b.pct - a.pct || a.left_out - b.left_out);
  const lineups = effTable.length >= 2 && effTable[0].pct > effTable[effTable.length - 1].pct
    ? { sharpest: effTable[0], most_left_out: [...effTable].sort((a, b) => b.left_out - a.left_out)[0] } : null;

  // power rankings, with movement since last Monday's column
  const n = teams.length;
  // the season rank is the table the league plays for: W-L-T in head-to-head, roto points in rotisserie, else points
  const roto = !h2h && league.categories?.length ? (((await L.db.rpc('category_standings')).data ?? []) as any[]) : [];
  const seasonRank = new Map(h2h?.table.length ? h2h.table.map((s) => [s.team_id, Number(s.rank)])
    : roto.length ? roto.map((s) => [s.team_id, Number(s.rank)]) : standings.map((s) => [s.team_id, Number(s.rank)]));
  const paceRank = new Map([...two.entries()].sort((a, b) => b[1] - a[1]).map(([id], i) => [id, i + 1]));
  const score = (id: number) => 0.6 * (paceRank.get(id) ?? n) + 0.4 * (seasonRank.get(id) ?? n);
  const { data: prevMsg } = await from('messages').select('meta').eq('kind', 'bot').contains('meta', { type: 'weekly' }).order('id', { ascending: false }).limit(1);
  const prev = new Map<number, number>(((prevMsg?.[0]?.meta as { rankings?: { team_id: number; rank: number }[] })?.rankings ?? []).map((r) => [r.team_id, r.rank]));
  const rankings = teams.map((t) => ({ team_id: t.id, s: score(t.id) })).sort((a, b) => a.s - b.s)
    .map((r, i) => ({ team_id: r.team_id, rank: i + 1, prev: prev.get(r.team_id) ?? null, gm: byId.get(r.team_id)?.gm_name, team: byId.get(r.team_id)?.name,
      last14: Math.round((two.get(r.team_id) ?? 0) * 10) / 10, season_rank: seasonRank.get(r.team_id) ?? null }));
  // each team's season place with its gaps in words, on its own row, so a ranking line never borrows another row's gap
  // (a dry run on 14 October had Terry "11.9 off the leader": 11.9 was his gap to Patrick, second)
  const ordered = [...standings].sort((a, b) => Number(a.rank) - Number(b.rank));
  const seasonLine = (id: number, rank: number | null) => {
    if (rank == null) return null;
    const i = ordered.findIndex((x) => x.team_id === id);
    if (h2h || roto.length || i < 0 || ordered.length < 2) return `${ORD(rank)} in the season`;
    const pts = (k: number) => Number(ordered[k].points), gm = (k: number) => byId.get(ordered[k].team_id)?.gm_name ?? '?';
    if (i === 0) return `${ORD(rank)} in the season, leads ${gm(1)} (2nd) by ${f1(pts(0) - pts(1))}`;
    return `${ORD(rank)} in the season, ${f1(pts(i - 1) - pts(i))} behind ${gm(i - 1)} (${ORD(Number(ordered[i - 1].rank))})${i > 1 ? `, ${f1(pts(0) - pts(i))} behind the leader ${gm(0)}` : ''}`;
  };
  const arrow = (r: { rank: number; prev: number | null }) => r.prev == null ? 'new' : r.prev > r.rank ? `▲${r.prev - r.rank}` : r.prev < r.rank ? `▼${r.rank - r.prev}` : '–';

  // a dry run pays nothing and rings no one (until 14 October 2026 it paid the bonus and rang the bell on every preview)
  if (!dry()) await from('coin_ledger').insert({ team_id: best.team_id, amount: WEEKLY_BONUS, reason: `${bot()}'s Team of the Week (${start} to ${end})` });
  if (!dry()) await from('notifications').insert({ team_id: best.team_id, kind: 'weekly', body: `🏆 Team of the Week! ${f1(best.points)} points and ${WEEKLY_BONUS} ${coin().emoji} coins from ${bot()}`, link: '/chat' });

  const gFacts = await guillotineFacts(league, byId);
  const facts = { ...(gFacts ? { guillotine: gFacts } : {}), week: { start, end }, week_table: table, team_of_the_week: { ...best, coins: WEEKLY_BONUS }, bust_of_the_week: worst, player_of_the_week: star,
    power_rankings: rankings.map((r) => ({ rank: r.rank, gm: r.gm, team: r.team, move: arrow(r), last_14_days: r.last14, season: seasonLine(r.team_id, r.season_rank) })),
    // the season table's gaps in words, so "a point behind the leader" is read, never worked out (a points table only)
    ...(!h2h && !roto.length && standings.length > 1 ? { season_table: [...standings].sort((a, b) => Number(a.rank) - Number(b.rank)).map((x, i, all) =>
      `${ORD(Number(x.rank))}: ${byId.get(x.team_id)?.gm_name ?? '?'}, ${f1(Number(x.points))}${i ? `, ${f1(Number(all[i - 1].points) - Number(x.points))} behind ${byId.get(all[i - 1].team_id)?.gm_name ?? '?'}` : ''}`) } : {}),
    ...(lineups ? { lineup_management: { note: 'share of the best lineup possible each night from the same players', ...lineups } } : {}),
    ...(h2h ? { format: league.categories?.length ? 'head-to-head, categories won' : 'head-to-head, points',
      [h2h.playoff ? 'playoff_results' : 'matchup_results']: h2h.results,
      records: h2h.table.map((t) => ({ gm: byId.get(t.team_id)?.gm_name, record: `${t.w}-${t.l}-${t.t}`, rank: t.rank })) } : {}) };
  const resultsLine = h2h?.results.length
    ? `${h2h.playoff ? '🏒 Playoffs' : '⚔️ Results'}: ${h2h.results.map((r) => r.winner ? `@${r.winner} won ${r.winner === r.home ? `${r.home_pts}-${r.away_pts} over @${r.away}` : `${r.away_pts}-${r.home_pts} over @${r.home}`}` : `@${r.home} and @${r.away} tied at ${r.home_pts}`).join('; ')}.`
    : '';
  const fallback = [
    `📰 ${bot()}'s Monday column, week of ${start}.`,
    resultsLine,
    `🏆 Team of the Week: @${best.gm} (${best.team}) with ${f1(best.points)}. That's ${WEEKLY_BONUS} ${coin().emoji} coins, don't spend them all on one bet.`,
    `🪣 Bust of the Week: @${worst.gm} with ${f1(worst.points)}. ${pick(['Was the lineup even set?', 'The bench outscored the starters, probably.', 'Tough week. Tougher chat.'])}`,
    star ? `⭐ Player of the Week: ${star.player} (${f1(star.points)}) for @${star.gm}.` : '',
    lineups ? `🧠 Sharpest lineups: @${lineups.sharpest.gm} at ${lineups.sharpest.pct}% of the best possible. Most left out: @${lineups.most_left_out.gm}, ${f1(lineups.most_left_out.left_out)} points short of their best lineups.` : '',
    `Power rankings: ${rankings.map((r) => `${r.rank}. ${r.gm} (${arrow(r)})`).join(' · ')}.`,
    pick(['Trade deadline energy, please. Somebody make an offer.', 'Put some coins on next week\'s Team of the Week.', `Set your lineups. ${bot()} is watching.`]),
  ].filter(Boolean).join('\n');
  const body = await write(`Write your Monday column for the league chat: ${gFacts ? 'open with the guillotine (who was just cut and with how many, how many teams are left, who\'s on the block now if the facts say), then ' : ''}${h2h?.results.length ? `lead with the week's head-to-head ${h2h.playoff ? 'playoff ' : ''}results (every matchup: who beat whom and by how much, a tie as a tie), then ` : ''}Team of the Week (and their coin bonus), Bust of the Week, Player of the Week, ${lineups ? 'one line on lineup management (the sharpest manager and who left the most points out, from lineup_management), ' : ''}then the power rankings as a numbered list with the movement arrows given. One dry line per team, built on that row's own last_14_days and season as given, never another row's gap.`, facts, fallback, (h2h?.results.length ? 340 : 260) + (lineups ? 40 : 0), [], { numbers: true, edit: true, effort: 'low' });
  await post(body, { type: 'weekly', date: end, rankings: rankings.map((r) => ({ team_id: r.team_id, rank: r.rank, prev: r.prev })), team_of_week: best.team_id });
  return { posted: 'weekly', team_of_week: best.gm, star };
}

// ─────────────── the Book's private line ───────────────
// A GM asks what to bet on. Garry reads the board (what's open, who's on it, what closes soon), how this GM bets
// (their tickets so far), the Book's own suggestions, and answers with a few picks: tickets on open markets, and
// markets worth asking the Book to open. Nothing is placed or opened here; the site turns each pick into a tap.
type BookMsg = { role: 'user' | 'assistant'; content: string };
type BookPick = { market_id: number; pick: string; why: string };
type BookRequest = Record<string, unknown> & { why?: string };
const TEMPLATES_SPEC = `New markets a GM can ask the Book to open (a "request"), as JSON objects:
- {"template":"game","bet":"winner"|"total"|"ot","game_id":<id from upcoming_games>}  a game later in the week (not tonight's)
- {"template":"player_race","stat":"g"|"a"|"pts"|"sog"|"hit"|"blk"|"ppp"|"fpts" (goalies: "w"|"sv"|"sho"|"fpts"),"players":[2 to 8 player ids],"from":"YYYY-MM-DD","to":"YYYY-MM-DD"}  most of a stat over a window; add "field": true (and "pos": "S"|"G"|"D") to run one or more players against the rest of the league
- {"template":"player_line","stat":<as above>,"player_id":<id>,"from":"YYYY-MM-DD","to":"YYYY-MM-DD"}  over/under the Book's number
- {"template":"club_race","what":"points","clubs":[2 to 8 NHL abbrevs],"from":"YYYY-MM-DD","to":"YYYY-MM-DD"}  most standings points over a window
- {"template":"club_race","what":"division"|"conference"|"president"|"cup","clubs":[1 to 8 abbrevs]}  a season-long race (the rest of the group is "the field"); one club is "that club or the field", e.g. Oilers to win the Cup
- {"template":"club_race","what":"playoffs","clubs":[<one abbrev>]}  in or out of the playoffs
- {"template":"club_line","club":<abbrev>}  a club's season points over/under`;

async function bookChat(me: { id: number; gm_name: string }, token: string, messages: BookMsg[]) {
  const asked = messages.filter((m) => m.role === 'user').slice(-1)[0]?.content?.trim() ?? '';
  const today = ((await db.rpc('today_et')).data as string | null) ?? etDate(new Date());
  // reads as the GM, in this run's league, so the Book's own functions see the right board
  const asUser = createClient(Deno.env.get('SUPABASE_URL')!, ANON_KEY, { global: { headers: { Authorization: `Bearer ${token}`, 'x-league': String(L.lid) } }, auth: { persistSession: false } });
  const [{ data: open }, { data: mine }, { data: bal }, { data: stand }, sugg, { data: games }, { byId }] = await Promise.all([
    from('markets').select('id,kind,title,options,closes_at,created_by,subject,game_id,date').eq('status', 'open').gt('closes_at', new Date().toISOString()).order('closes_at').limit(80),
    from('market_bets').select('market_id,pick,coins,odds,payout,created_at').eq('team_id', me.id).order('id', { ascending: false }).limit(60),
    from('coin_balances').select('balance,escrow').eq('team_id', me.id).maybeSingle(),
    from('book_standings').select('*').eq('team_id', me.id).maybeSingle(),
    asUser.rpc('book_suggestions').then((r) => (r.data ?? []) as Record<string, unknown>[]),
    db.from('games').select('id,date,home,away,start_utc').gt('date', today).lte('date', addDaysIso(today, 7)).eq('game_type', 2).in('state', ['FUT', 'PRE']).order('start_utc'),
    base(),
  ]);
  const ids = (open ?? []).map((m) => m.id);
  const { data: tix } = ids.length ? await from('market_bets').select('market_id,team_id,pick,coins').in('market_id', ids) : { data: [] as any[] };
  const backers = new Map<number, { n: number; coins: number; gms: string[] }>();
  for (const t of tix ?? []) { const b = backers.get(t.market_id) ?? { n: 0, coins: 0, gms: [] }; b.n++; b.coins += t.coins; const g = byId.get(t.team_id)?.gm_name; if (g && !b.gms.includes(g)) b.gms.push(g); backers.set(t.market_id, b); }
  // what this GM likes: kinds, stakes, clubs and players they keep backing, their record
  const settledMine = (mine ?? []).filter((t) => t.payout != null);
  const titles = new Map((open ?? []).map((m) => [m.id, m.title]));
  const { data: pastMk } = (mine ?? []).length ? await from('markets').select('id,kind,title,subject,winner_key').in('id', [...new Set((mine ?? []).map((t) => t.market_id))]) : { data: [] as any[] };
  const kindOf = new Map((pastMk ?? []).map((m) => [m.id, m.kind]));
  const kinds: Record<string, number> = {};
  for (const t of mine ?? []) { const k = kindOf.get(t.market_id) ?? '?'; kinds[k] = (kinds[k] ?? 0) + 1; }
  const profile = {
    gm: me.gm_name, tickets: (mine ?? []).length, wins: settledMine.filter((t) => (t.payout ?? 0) > t.coins).length, settled: settledMine.length,
    avg_stake: (mine ?? []).length ? Math.round((mine ?? []).reduce((s, t) => s + t.coins, 0) / (mine ?? []).length) : null,
    kinds_bet_most: Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, n]) => `${k} ×${n}`),
    recent: (mine ?? []).slice(0, 8).map((t) => `${(pastMk ?? []).find((m) => m.id === t.market_id)?.title ?? titles.get(t.market_id) ?? '?'} · ${t.pick} · ${t.coins} coins @ ${t.odds}${t.payout == null ? '' : (t.payout ?? 0) > t.coins ? ' · won' : t.payout === t.coins ? ' · void' : ' · lost'}`),
    coins_available: bal ? bal.balance - bal.escrow : null, lifetime_net: stand?.net ?? 0,
  };
  const board = (open ?? []).map((m) => ({
    market_id: m.id, kind: m.kind, title: m.title, closes_at: m.closes_at, asked_for_by: m.created_by ? byId.get(m.created_by)?.gm_name ?? null : null,
    options: (m.options as { key: string; label: string; odds: number }[]).map((o) => `${o.key}: ${o.label} @ ${o.odds}`),
    backers: backers.get(m.id)?.n ?? 0, coins_riding: backers.get(m.id)?.coins ?? 0, gms_on_it: backers.get(m.id)?.gms ?? [],
    mine: (mine ?? []).filter((t) => t.market_id === m.id).map((t) => `${t.pick} ${t.coins}`),
  }));
  const facts = {
    today, asker: profile, open_markets: board,
    book_suggestions: sugg.map((x) => ({ request: Object.fromEntries(Object.entries(x).filter(([k]) => !['label', 'why', 'group'].includes(k))), label: x.label, why: x.why })),
    upcoming_games: (games ?? []).slice(0, 40).map((g) => `${g.id}: ${g.away} @ ${g.home} on ${g.date}`),
    conversation: messages.slice(-8),
  };
  const fallback = () => {
    const hot = [...board].filter((m) => !m.mine.length).sort((a, b) => b.backers - a.backers || b.coins_riding - a.coins_riding || a.closes_at.localeCompare(b.closes_at)).slice(0, 3);
    const picks: BookPick[] = hot.map((m) => ({ market_id: m.market_id, pick: m.options[0].split(':')[0], why: m.backers ? `${m.backers} ticket${m.backers > 1 ? 's' : ''} on it already${m.gms_on_it.length ? ` (${m.gms_on_it.slice(0, 3).join(', ')})` : ''}` : 'closes soonest, nobody has touched it' }));
    const requests = sugg.slice(0, 2).map((x) => ({ ...Object.fromEntries(Object.entries(x).filter(([k]) => !['label', 'group'].includes(k))) }));
    return { reply: `@${me.gm_name} ${hot.length ? `Here's where the action is: ${hot.map((m) => m.title).join('; ')}. ` : 'The board is quiet. '}${requests.length ? 'Or ask the Book for one of these and start your own.' : ''} Pick something, you're not here to browse.`, picks, requests };
  };
  let out: { reply: string; picks: BookPick[]; requests: BookRequest[] } | null = null;
  if (apiKey) {
    const st = await state();
    const mem = await recall(byId, [me.id], 20);
    const system = [persona(st?.briefing),
      `\nRight now you are the Book's bet advisor on a GM's private line (not the league chat). Recommend bets. Rules:
- Use only the open_markets given, by market_id, with a pick that is one of that market's option keys. Never invent a market, a player, a game or odds.
- Suggest a new market (a "request") only from book_suggestions or by filling a template exactly (see spec); the Book will price it before the GM sees odds. You are the bet builder: when the GM describes a bet in words (a club to win the Cup, two players racing, a player over a number this month), build the request that matches. If the house already has it on the board (the Stanley Cup, the Presidents' Trophy, the division winners, the Art Ross, the Rocket Richard, most wins, top defenceman), point at that market instead with a pick.
- Read the asker's profile: favour what they ask for, then what fits how they bet, then what's hot (most backers, most coins riding, closing soon). Mention who else is on a market when it's a reason.
- 2 to 4 picks, 0 to 2 requests. One short reason each (${W().game} reasons, odds, who's on it). Reply in 1-4 sentences in your voice, no lists in the reply text (the picks render as cards).
- Return JSON only: {"reply": "...", "picks": [{"market_id": 123, "pick": "home", "why": "..."}], "requests": [{"template": "...", ..., "why": "..."}]}
${TEMPLATES_SPEC}`,
      mem.length ? `\nWhat you remember about this GM and the league:\n${mem.map((m) => '- ' + m).join('\n')}` : ''].join('\n');
    const text = await grok(system, `The GM says: "${asked || 'What should I bet on?'}"\n\nFacts (JSON):\n${JSON.stringify(facts)}`, 1400, 0.7, true);
    try {
      const j = JSON.parse(text ?? '');
      if (j && typeof j.reply === 'string') out = { reply: j.reply, picks: Array.isArray(j.picks) ? j.picks : [], requests: Array.isArray(j.requests) ? j.requests : [] };
    } catch { out = null; }
  }
  const fromModel = !!out;
  if (!out) out = fallback();
  // keep only picks that exist on the board, with a real option
  const byMarket = new Map((open ?? []).map((m) => [m.id, m]));
  const picks = out.picks.filter((p) => p && byMarket.has(Number(p.market_id)) && (byMarket.get(Number(p.market_id))!.options as { key: string }[]).some((o) => o.key === p.pick))
    .slice(0, 4).map((p) => { const m = byMarket.get(Number(p.market_id))!; const o = (m.options as { key: string; label: string; odds: number }[]).find((x) => x.key === p.pick)!;
      return { market_id: m.id, pick: p.pick, why: String(p.why ?? '').slice(0, 200), title: m.title, kind: m.kind, label: o.label, odds: Number(o.odds), closes_at: m.closes_at, backers: backers.get(m.id)?.n ?? 0 }; });
  // into the prediction log (migration 123): each pick against the chance its odds give it, once per market and option,
  // scored when the market settles. A log that can't be written never holds up the answer.
  if (picks.length) {
    await db.from('predictions').upsert(picks.map((p) => ({
      league_id: L.lid, kind: 'garry_pick', subject: { market_id: p.market_id, pick: p.pick }, predicted: Math.round(1000 / p.odds) / 1000,
      basis: fromModel ? 'garry' : 'garry fallback', resolves_on: etDate(new Date(p.closes_at)),
    })), { onConflict: 'league_id,kind,subject', ignoreDuplicates: true }).then(({ error }) => { if (error) console.error('garry_pick log', error.message); }, () => {});
  }
  // price the requests as the GM would see them; drop what the Book won't take
  const requests: { request: Record<string, unknown>; why: string; preview: unknown }[] = [];
  for (const r of out.requests.slice(0, 3)) {
    if (!r || typeof r !== 'object' || !r.template) continue;
    const { why, label: _l, group: _g, ...request } = r as Record<string, unknown>;
    const { data: pv, error } = await asUser.rpc('preview_market', { p: request });
    if (error || !pv) { console.log('book preview', error?.message); continue; }
    requests.push({ request, why: String(why ?? '').slice(0, 200), preview: pv });
    if (requests.length >= 2) break;
  }
  return { reply: out.reply.slice(0, 900), picks, requests, llm: !!apiKey };
}
const addDaysIso = (d: string, n: number) => new Date(new Date(d + 'T12:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);

// ─────────────── moments ───────────────
// Unprompted, straight from the data: an approved trade, a hat trick by someone's starter (or one wasted on a bench).
// At most two a league day, each called out once. The same half-hourly look first checks whether a night has just
// ended (every game final, box scores in) and, if it has, posts the night's wrap (recap) instead. The reads are cheap
// and the model only runs when there's something to post.
const MOMENTS_PER_DAY = 2;
type Moment = { key: string; task: string; facts: Record<string, unknown>; fallback: string; focus: number[] };
async function moments() {
  const { league, byId } = await base();
  if (league.phase !== 'season') return { skipped: league.phase };
  // a night that's just ended gets its wrap first, within half an hour of the last final
  const over = await nightToTell();
  if (over) {
    const told = await recap(over, 'night');
    if ((told as { posted?: string }).posted) return told;
  }
  const day = ((await db.rpc('today_et')).data as string | null) ?? etDate(new Date());
  const { data: already } = await from('messages').select('id').eq('kind', 'bot').contains('meta', { bot: 'garry', type: 'moment', date: day });
  if ((already ?? []).length >= MOMENTS_PER_DAY) return { skipped: 'enough for today' };
  const posted = async (key: string) => { const { data } = await from('messages').select('id').eq('kind', 'bot').contains('meta', { type: 'moment', key }).limit(1); return !!data?.length; };
  const st = await state();
  const cur = { ...(st?.moments ?? {}) } as { leader?: number; trade_seen?: number };
  const gm = (id: number) => byId.get(id)?.gm_name ?? 'someone';
  let pick: Moment | null = null;

  // an approved trade (the first look only notes where the log is, so nothing old gets called out)
  const { data: trades } = await from('trades').select('id,from_team,to_team').eq('status', 'approved').order('id', { ascending: false }).limit(5);
  if (cur.trade_seen == null) cur.trade_seen = Math.max(0, ...(trades ?? []).map((t) => t.id));
  const fresh = (trades ?? []).filter((t) => t.id > (cur.trade_seen ?? 0)).sort((a, b) => a.id - b.id)[0];
  if (fresh) {
    cur.trade_seen = fresh.id;
    const { data: items } = await db.from('trade_items').select('from_team,player_id,pick_id,pickups,coins').eq('trade_id', fresh.id);
    const pids = (items ?? []).map((i) => i.player_id).filter(Boolean);
    const pkids = (items ?? []).map((i) => i.pick_id).filter(Boolean);
    const [{ data: ps }, { data: ss }, { data: pks }] = await Promise.all([
      pids.length ? from('players').select('id,name,pos,nhl_team,proj,injury_status').in('id', pids) : Promise.resolve({ data: [] as any[] }),
      pids.length ? from('player_season').select('player_id,gp,fpts').in('player_id', pids) : Promise.resolve({ data: [] as any[] }),
      pkids.length ? from('draft_picks').select('id,round,season,original_team').in('id', pkids) : Promise.resolve({ data: [] as any[] }),
    ]);
    const pl = new Map((ps ?? []).map((p) => [p.id, p]));
    const sea = new Map((ss ?? []).map((x) => [x.player_id, x]));
    const pk = new Map((pks ?? []).map((x) => [x.id, x]));
    // what each side GETS, in words that can't be read backwards: on 18 November the take had Patrick getting "the better
    // goalie upgrade" in a trade where he sent the goalie away (the facts were "a_sends" and "b_sends", and the model
    // swapped them), and called the players "keepers", which nothing said
    const item = (i: any) => {
      if (i.player_id) {
        const p = pl.get(i.player_id), x = sea.get(i.player_id);
        return `${p?.name} (${p?.pos}, ${p?.nhl_team}; ${x ? `${f1(Number(x.fpts))} fantasy points in ${x.gp} games this season` : 'no games yet'}; projected ${Math.round(Number(p?.proj ?? 0))} over a full season${p?.injury_status ? `; ${p.injury_status}` : ''})`;
      }
      if (i.pick_id) { const d = pk.get(i.pick_id); return d ? `a round ${d.round} draft pick (${d.season})` : 'a draft pick'; }
      return i.pickups ? `${i.pickups} free-agent pickup${i.pickups === 1 ? '' : 's'}` : `${i.coins} coins`;
    };
    const gets = (t: number) => (items ?? []).filter((i) => i.from_team !== t).map(item);
    const proj = (t: number) => Math.round((items ?? []).filter((i) => i.from_team !== t && i.player_id).reduce((n, i) => n + Number(pl.get(i.player_id)?.proj ?? 0), 0));
    const goalie = (t: number) => (items ?? []).some((i) => i.from_team !== t && pl.get(i.player_id)?.pos === 'G');
    const [a, b] = [fresh.from_team, fresh.to_team];
    const d = proj(a) - proj(b);
    // the verdict on paper is worked out here, so the take can argue with it but never get it backwards
    const verdict = Math.abs(d) < 15 ? `even on projections (${gm(a)} gets ${proj(a)}, ${gm(b)} gets ${proj(b)} projected points)`
      : `${gm(d > 0 ? a : b)} wins on projections, ${Math.max(proj(a), proj(b))} projected points coming in against ${Math.min(proj(a), proj(b))}`;
    const goalies = goalie(a) || goalie(b) ? `${[a, b].filter(goalie).map(gm).join(' and ')} get${[a, b].filter(goalie).length === 1 ? 's' : ''} the goalie${(items ?? []).filter((i) => pl.get(i.player_id)?.pos === 'G').length > 1 ? 's' : ''}` : 'no goalie changes hands';
    pick = {
      key: `trade:${fresh.id}`, focus: [a, b],
      task: `A trade just went through. Give the league your instant take in 2 or 3 sentences: who won it and why, from what each side GETS (not what it gives), and one jab at the side that did worse. The verdict on projections is worked out for you: argue with it only from the facts (this season's points, a goalie, a pick), and never call anyone's players keepers, stars or busts unless the facts say so. Quote nobody.`,
      // how many picks each side ends up with, said outright (30 December: "Terry... hoarding 2027 picks" when he gave a
      // first and got a third)
      facts: { [`${gm(a)}_gets`]: gets(a), [`${gm(b)}_gets`]: gets(b), on_paper: verdict, goalies,
        picks: [a, b].map((t) => { const n = (items ?? []).filter((i) => i.pick_id && i.from_team !== t).length, g = (items ?? []).filter((i) => i.pick_id && i.from_team === t).length; return `${gm(t)} gets ${n} pick${n === 1 ? '' : 's'} and gives ${g}`; }).join('; ') },
      fallback: `🤝 Trade's through: @${gm(a)} gets ${gets(a).map((x) => x.replace(/ \(.*$/, '')).join(', ') || 'nothing'}; @${gm(b)} gets ${gets(b).map((x) => x.replace(/ \(.*$/, '')).join(', ') || 'nothing'}. On paper: ${verdict}. 👉 #/trades`,
    };
  }
  // a hat trick: hype it for a starter, rub it in when it sat on a bench
  if (!pick) {
    const { data: snaps } = await from('lineup_snapshots').select('team_id,player_id,slot,game_id').eq('date', day);
    const ids = [...new Set((snaps ?? []).map((x) => x.player_id))];
    const { data: pgs } = ids.length ? await from('player_games').select('player_id,game_id,fpts,stats').eq('date', day).in('player_id', ids) : { data: [] as any[] };
    for (const h of (pgs ?? []).filter((g) => Number(g.stats?.g ?? 0) >= 3)) {
      const sn = (snaps ?? []).find((x) => x.player_id === h.player_id && x.game_id === h.game_id);
      const key = `hat:${h.player_id}:${h.game_id}`;
      if (!sn || await posted(key)) continue;
      const { data: p } = await from('players').select('name,nhl_team').eq('id', h.player_id).single();
      // in best ball a benched hat trick still counts once the night is over: never "counts for nothing"
      const benched = ['BN', 'IR'].includes(sn.slot) && !(sn.slot === 'BN' && bestBall(league));
      pick = benched
        ? { key, focus: [sn.team_id], task: `${p?.name} just scored a hat trick on ${gm(sn.team_id)}'s bench, where it counts for nothing. Rub it in, 1 or 2 sentences.`,
            facts: { gm: gm(sn.team_id), player: p?.name, club: p?.nhl_team, goals: h.stats.g, points_wasted: Number(h.fpts) },
            fallback: `🎩 ${p?.name} has ${h.stats.g} goals tonight on @${gm(sn.team_id)}'s BENCH. ${f1(Number(h.fpts))} points, none of them counting.` }
        : { key, focus: [sn.team_id], task: `A hat trick for ${gm(sn.team_id)}'s starter ${p?.name}. Hype it in 1 or 2 sentences like a broadcaster losing his mind, with a jab at whoever has to watch it happen. Games are still on: don't sum up the night or say what it does to the standings, that waits for the wrap.`,
            facts: { gm: gm(sn.team_id), player: p?.name, club: p?.nhl_team, goals: h.stats.g, fantasy_points: Number(h.fpts) },
            fallback: `🎩 Hats on the ice for ${p?.name}: ${h.stats.g} goals and ${f1(Number(h.fpts))} points for @${gm(sn.team_id)}.` };
      break;
    }
  }
  // no monster nights or new leaders while games are on: how the night went, and who leads after it, is the wrap's
  // to tell once every game is final (recap, above); a lead read between the early and late games isn't one
  if (!dry()) await from('garry_state').update({ moments: cur });
  if (!pick) return { skipped: 'nothing worth it' };
  const body = await write(pick.task, pick.facts, pick.fallback, 70, pick.focus, { numbers: true, edit: true, effort: 'low' });
  await post(body, { type: 'moment', key: pick.key, date: day });
  return { posted: pick.key };
}

// ─────────────── state of the league ───────────────
// A longer column on where the season stands: every GM's start, who's carrying whom, who's under water against
// their projection, the points left on benches, the free agents nobody has noticed, who's betting and who's
// quiet. Posted once a league day at most. The commissioner can hand Garry an announcement to make first: in the
// request (from the commissioner or an admin-key holder), or left on garry_state.moments.assess_note (used once, then
// cleared).
async function assess(asked: string | null, force = false) {
  const { league, teams, byId, standings } = await base();
  if (league.phase !== 'season') return { skipped: league.phase };
  const day = ((await db.rpc('today_et')).data as string | null) ?? etDate(new Date());
  if (!force && await alreadyPosted('assess', day)) return { skipped: 'already posted' };
  const st = await state();
  const queued = typeof st?.moments?.assess_note === 'string' ? String(st.moments.assess_note) : null;
  const note = asked ?? queued;
  const [{ data: daily }, { data: rosters }, { data: book }, { data: chat }, { data: modes }] = await Promise.all([
    from('team_daily').select('team_id,date,points').gte('date', league.season_start ?? day).lt('date', day).order('date'),
    from('rosters').select('team_id,player_id,slot'),
    from('book_standings').select('team_id,bets,wins,net'),
    // counted, not read: a GM who keeps their messages from the AI is no quieter for it
    everyMessage().select('team_id').eq('kind', 'user').not('channel', 'like', 'dm:%').gte('created_at', new Date(Date.now() - 7 * 86400000).toISOString()),
    from('teams').select('id,auto_mode').eq('role', 'gm'),
  ]);
  const nights = [...new Set((daily ?? []).map((d) => d.date))];
  if (!nights.length) return { skipped: 'no nights played yet' };
  const pids = (rosters ?? []).map((r) => r.player_id);
  const [{ data: ps }, { data: ss }, { data: hot }] = await Promise.all([
    from('players').select('id,name,pos,nhl_team,proj,injury_status').in('id', pids),
    from('player_season').select('player_id,gp,fpts').in('player_id', pids),
    from('player_season').select('player_id,gp,fpts').gt('gp', 0).order('fpts', { ascending: false }).limit(150),
  ]);
  const pl = new Map((ps ?? []).map((p) => [p.id, p]));
  const sea = new Map((ss ?? []).map((s) => [s.player_id, s]));
  const owner = new Map((rosters ?? []).map((r) => [r.player_id, r.team_id]));
  // a player's pace against his projection: what an 82-game projection says he should have by now
  const pace = (id: number) => { const s = sea.get(id), p = pl.get(id); return s && p && s.gp ? Number(s.fpts) - (Number(p.proj) / 82) * s.gp : 0; };
  const table = [...standings].sort((a, b) => a.rank - b.rank);
  const nightsOf = (id: number) => nights.map((d) => f1(Number((daily ?? []).find((x) => x.team_id === id && x.date === d)?.points ?? 0)));
  const best = [...(daily ?? [])].sort((a, b) => Number(b.points) - Number(a.points))[0];
  const worst = [...(daily ?? [])].sort((a, b) => Number(a.points) - Number(b.points))[0];
  const talk = new Map<number, number>();
  for (const m of chat ?? []) talk.set(m.team_id, (talk.get(m.team_id) ?? 0) + 1);
  const gms = table.map((s) => {
    const mine = (rosters ?? []).filter((r) => r.team_id === s.team_id);
    const byFp = mine.filter((r) => sea.get(r.player_id)?.gp).sort((a, b) => Number(sea.get(b.player_id)!.fpts) - Number(sea.get(a.player_id)!.fpts));
    const under = mine.filter((r) => (sea.get(r.player_id)?.gp ?? 0) >= 2).sort((a, b) => pace(a.player_id) - pace(b.player_id))[0];
    const bk = (book ?? []).find((b) => b.team_id === s.team_id);
    return {
      rank: s.rank, gm: byId.get(s.team_id)?.gm_name, team: byId.get(s.team_id)?.name, points: Number(s.points), by_night: nightsOf(s.team_id),
      left_on_bench: Number(s.bench ?? 0), pickups_used: s.moves ?? 0, autopilot: (modes ?? []).find((m) => m.id === s.team_id)?.auto_mode ?? 'off',
      carrying_them: byFp.slice(0, 2).map((r) => `${pl.get(r.player_id)?.name} ${f1(Number(sea.get(r.player_id)!.fpts))}`),
      behind_pace: under && pace(under.player_id) < -2 ? `${pl.get(under.player_id)?.name} (${f1(Number(sea.get(under.player_id)!.fpts))} in ${sea.get(under.player_id)!.gp} games, projected ${Math.round(Number(pl.get(under.player_id)?.proj))} for the year)` : null,
      hurt: mine.filter((r) => pl.get(r.player_id)?.injury_status && !['BN', 'IR'].includes(r.slot)).map((r) => `${pl.get(r.player_id)?.name} (${pl.get(r.player_id)?.injury_status})`).slice(0, 3),
      book: bk ? `${bk.bets} tickets, ${bk.wins} won, net ${bk.net} coins` : 'no tickets yet',
      chat_messages_this_week: talk.get(s.team_id) ?? 0,
    };
  });
  // the best unowned producers so far, for the waiver-wire line
  const { data: hp } = await from('players').select('id,name,pos,nhl_team').in('id', (hot ?? []).map((h) => h.player_id));
  const hpn = new Map((hp ?? []).map((p) => [p.id, p]));
  const freeAgents = (hot ?? []).filter((h) => !owner.has(h.player_id)).slice(0, 4).map((h) => `${hpn.get(h.player_id)?.name} (${hpn.get(h.player_id)?.pos}, ${hpn.get(h.player_id)?.nhl_team}) ${f1(Number(h.fpts))} in ${h.gp}`);
  const facts = {
    nights_played: nights.length, first_night: nights[0], standings: gms,
    best_night: best ? { gm: byId.get(best.team_id)?.gm_name, date: best.date, points: Number(best.points) } : null,
    worst_night: worst ? { gm: byId.get(worst.team_id)?.gm_name, date: worst.date, points: Number(worst.points) } : null,
    gap_first_to_last: table.length > 1 ? f1(Number(table[0].points) - Number(table.at(-1)!.points)) : null,
    hot_free_agents: freeAgents,
  };
  // the announcement first, on its own, then the column
  if (note) {
    const said = await write(`The commissioner asked you to tell the league this, in your own words, in 3 to 5 sentences, in character, then say your state-of-the-league column is next. It's all true; don't add features it doesn't mention:\n${note}`, {}, note, 120);
    await post(said, { type: 'notice', date: day });
    if (queued) await from('garry_state').update({ moments: { ...(st?.moments ?? {}), assess_note: null } });
  }
  const task = `Write your state-of-the-league column for the chat after ${nights.length} night${nights.length > 1 ? 's' : ''} of play. Open with one line, then one short, specific paragraph per GM in standings order, separated by blank lines, built on their numbers: how they started, who's carrying them, who's behind pace, bench points, autopilot, the Book. Use a GM's @ only when the line is really about them. Then one paragraph with the waiver wire (name the free agents), the race, and one challenge for the week. It's early: say so where it matters, crown nobody.`;
  const fallback = [
    `${L.brand.bot.emoji} State of the league after ${nights.length} night${nights.length > 1 ? 's' : ''}.`,
    ...gms.map((g) => `${g.rank}. ${g.gm} ${f1(g.points)}${g.carrying_them[0] ? `, carried by ${g.carrying_them[0]}` : ''}${g.left_on_bench ? `, ${f1(g.left_on_bench)} left on the bench` : ''}.`),
    freeAgents.length ? `Free agents nobody has noticed: ${freeAgents.join(', ')}. 👉 #/players` : '',
  ].filter(Boolean).join('\n\n');
  const body = await write(task, facts, fallback, 380, teams.map((t) => t.id));
  const parts = await postLong(body, { type: 'assess', date: day });
  return { posted: 'assess', nights: nights.length, parts, announced: !!note };
}

async function runTask(task: string, req: Request) {
  // a prediction pool has no lineups, no slate and no fantasy table: its one scheduled post is the morning column on
  // days something happened or is about to (poolDaily); the rest of his scheduled runs are for fantasy leagues
  if (L.kind === 'predict' && SCHEDULED.has(task)) return task === 'daily' ? poolDaily() : task === 'weekly' ? poolWeekly() : { skipped: 'a prediction pool' };
  if (task === 'nudge') return nudge();
  if (task === 'moments') return moments();
  if (task === 'assess') {
    if (!(await callerMayRun(req))) return { error: 'Commissioner only' };
    const body = await req.json().catch(() => ({}));
    return assess(typeof body?.note === 'string' ? body.note.slice(0, 1200) : null, body?.force === true);
  }
  if (task === 'keepers' || task === 'learn' || task === 'evolve') {
    if (!(await callerMayRun(req))) return { error: 'Commissioner only' };
    return task === 'keepers' ? keeperReport() : task === 'learn' ? learn(true) : evolve(true);
  }
  if (task === 'draftprep') return draftPrep();
  if (task === 'draft') return draftRecap();
  if (task === 'weekly') return weekly();
  return daily();
}

// the scheduled runs (the morning column, the nudge, the weekly, the moments, draft prep): the cron jobs send the
// platform's admin key; the public key, which ships in the site, can't start them (each is model calls and chat posts)
const SCHEDULED = new Set(['daily', 'nudge', 'weekly', 'moments', 'draftprep']);
async function adminKeyOk(req: Request) {
  const key = req.headers.get('x-admin-key');
  if (!key) return false;
  const { data } = await db.rpc('admin_key_ok', { p_key: key });
  return data === true;
}

Deno.serve((req) => runs.run({ L: { ...HOME }, feature: 'garry.daily' }, () => handle(req)));

async function handle(req: Request) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = new URL(req.url);
  const task = url.searchParams.get('task') ?? 'daily';
  runs.getStore()!.feature = `garry.${task}`;
  if (SCHEDULED.has(task) && !(await adminKeyOk(req))) return json({ task, ok: false, error: 'Scheduled runs only' }, 403);
  // a preview of a scheduled post: what it would say, with the facts it was given, posted nowhere (admin key only, above)
  if (SCHEDULED.has(task) && url.searchParams.get('dry') === '1') runs.getStore()!.dry = true;
  try {
    if (task === 'reply') {
      const { message_id } = await req.json();
      const { data: m } = await db.from('messages').select('league_id').eq('id', Number(message_id)).maybeSingle();
      if (!m) return json({ task, ok: false, error: 'no such message' }, 404);
      await enter(m.league_id);
      const result = await reply(Number(message_id));
      return json({ task, ok: true, llm: apiKey ? MODEL : false, league: L.lid, result });
    }
    if (task === 'probe') {
      const id = Number(url.searchParams.get('message_id'));
      const { data: m } = await db.from('messages').select('league_id').eq('id', id).maybeSingle();
      if (!m) return json({ task, ok: false, error: 'no such message' }, 404);
      await enter(m.league_id);
      if (!(await callerMayRun(req))) return json({ task, ok: false, error: 'Commissioner only' }, 403);
      // a few a day at most: it calls the model and posts nothing. The reply is kept on the league's state row (read it
      // from the database), never returned: the anon key is public and the chat is the league's business
      const st = await state();
      const day = etDate(new Date());
      const probes = st?.usage?.day === day ? Number(st.usage.probes ?? 0) : 0;
      if (probes >= 40) return json({ task, ok: false, error: 'probe limit for today' }, 429);
      const result = await reply(id, true);
      const fresh = await state();
      const usage = fresh?.usage?.day === day ? fresh.usage : { day };
      const kept = [...((usage as Record<string, unknown>).probe_results as unknown[] ?? []), { message_id: id, at: new Date().toISOString(), result }].slice(-10);
      await from('garry_state').update({ usage: { ...usage, probes: probes + 1, probe_results: kept } });
      return json({ task, ok: true, llm: apiKey ? MODEL : false, league: L.lid });
    }
    if (task === 'book') {
      const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '');
      const { data: u } = token && !isAnonCaller(token) ? await db.auth.getUser(token) : { data: null };
      if (!u?.user) return json({ task, ok: false, error: 'Sign in first' }, 401);
      const [lid] = await leaguesFor(req, url);
      await enter(lid);
      const { data: t } = await db.from('teams').select('id,gm_name,role').eq('user_id', u.user.id).eq('league_id', lid).maybeSingle();
      if (!t || t.role !== 'gm') return json({ task, ok: false, error: 'GMs only' }, 403);
      const body = await req.json().catch(() => ({}));
      const msgs = (Array.isArray(body?.messages) ? body.messages : []).filter((m: any) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string').slice(-10);
      const result = await bookChat({ id: t.id, gm_name: t.gm_name }, token, msgs);
      return json({ task, ok: true, llm: apiKey ? MODEL : false, league: L.lid, result });
    }
    if (task === 'write') {
      // the AI host (write.ts): a pool's host describes it, the model drafts the questions, and nothing is asked until
      // the host taps Ask on the draft. Hosts only, a few a day per pool, billed to the pool as garry.write
      const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '');
      const { data: u } = token && !isAnonCaller(token) ? await db.auth.getUser(token) : { data: null };
      if (!u?.user) return json({ task, ok: false, error: 'Sign in first' }, 401);
      const [lid] = await leaguesFor(req, url);
      if (!lid) return json({ task, ok: false, error: 'No pool' }, 404);
      await enter(lid);
      if (!(await callerMayRun(req))) return json({ task, ok: false, error: 'The host writes the questions in this pool' }, 403);
      const body = await req.json().catch(() => ({}));
      const desc = cleanDescription(body?.about);
      // a photo of the pool's sheet can stand in for the words, or ride beside them; it goes to the model and nowhere else
      const image = cleanImage(body?.image);
      if (body?.image && !image) return json({ task, ok: false, error: 'That photo couldn’t be read. Try a screenshot of it, or a smaller picture.' }, 400);
      if (desc.length < 8 && !image) return json({ task, ok: false, error: 'Say a little more about the pool' }, 400);
      if (!apiKey) return json({ task, ok: false, error: 'The writer is off right now. Ask your own questions for the moment.' }, 503);
      const st = await state();
      const day = etDate(new Date());
      const writes = st?.usage?.day === day ? Number((st.usage as Record<string, unknown>).writes ?? 0) : 0;
      if (writes >= WRITE_DAILY) return json({ task, ok: false, error: 'That’s the writer’s limit for today. It’s back tomorrow, and you can always ask your own.' }, 429);
      const out = await grok(writeSystem(new Date().toISOString()), writeUser(desc, image), 2200, 0.8, true, 'low');
      const fresh = await state();
      const usage = fresh?.usage?.day === day ? fresh.usage : { day };
      // a refused account costs the host none of the day's drafts, and trying again in a moment won't help
      const refused = !!runs.getStore()?.refused;
      if (fresh && !refused) await from('garry_state').update({ usage: { ...usage, writes: writes + 1 } });
      if (refused) return json({ task, ok: false, error: 'The writer is off right now. Ask your own questions for the moment.' }, 503);
      if (!out) return json({ task, ok: false, error: 'The writer didn’t answer. Try again in a moment.' }, 502);
      return json({ task, ok: true, league: L.lid, result: cleanDraft(out), left: Math.max(0, WRITE_DAILY - writes - 1) });
    }
    if (task === 'catchup') {
      // "What did I miss?" (catchup.ts): the main room since the member last read it, in a few lines that each point at
      // their message. Asked for by a member of the league, a few a day each, answered to them alone
      const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '');
      const { data: u } = token && !isAnonCaller(token) ? await db.auth.getUser(token) : { data: null };
      if (!u?.user) return json({ task, ok: false, error: 'Sign in first' }, 401);
      const [lid] = await leaguesFor(req, url);
      if (!lid) return json({ task, ok: false, error: 'No league' }, 404);
      await enter(lid);
      const { data: seat } = await db.from('teams').select('id,gm_name').eq('league_id', lid).eq('user_id', u.user.id).limit(1).maybeSingle();
      if (!seat) return json({ task, ok: false, error: 'You’re not in this one' }, 403);
      const body = await req.json().catch(() => ({}));
      const since = Math.max(0, Math.floor(Number(body?.since) || 0));
      if (!since) return json({ task, ok: false, error: 'Nothing to catch up on' }, 400);
      // the rooms everyone reads (never a private line or a game's thread), newest first so a long absence keeps its end
      const { data: rows } = await from('messages').select('id,team_id,kind,body,meta,created_at,channel,deleted')
        .gt('id', since).in('channel', ['general', 'draft']).eq('deleted', false).order('id', { ascending: false }).limit(CATCH_MAX);
      // and which ones their writers keep from the AI: the card says how many aren't in it, and opens the first
      const { data: aside } = await everyMessage().select('id').not(NO_AI, 'is', null).neq('team_id', seat.id)
        .gt('id', since).in('channel', ['general', 'draft']).eq('deleted', false).order('id').limit(CATCH_MAX);
      const kept = ((aside ?? []) as { id: number }[]).map((m) => m.id);
      const { data: teams } = await from('teams').select('id,gm_name');
      const name = new Map((teams ?? []).map((t: { id: number; gm_name: string }) => [t.id, t.gm_name]));
      const lines: CatchLine[] = ((rows ?? []) as { id: number; team_id: number | null; kind: string; body: string | null; meta: unknown; created_at: string }[])
        .filter((m) => (m.body ?? '').trim() && m.team_id !== seat.id).reverse()
        .map((m) => ({ id: m.id, at: m.created_at, body: siteLine({ ...m, body: String(m.body) }), kind: m.kind === 'user' ? 'post' : m.kind === 'bot' ? 'voice' : 'league',
          who: m.kind === 'bot' ? bot() : m.kind === 'user' ? name.get(m.team_id ?? 0) ?? 'A member' : 'The league' }));
      if (lines.length < CATCH_MIN) return json({ task, ok: true, league: L.lid, result: null, few: true, kept });
      if (!apiKey) return json({ task, ok: false, error: 'The catch-up is off right now.' }, 503);
      const st = await state();
      const day = etDate(new Date());
      const mine = `catch${seat.id}`;
      const used = st?.usage?.day === day ? Number((st.usage as Record<string, unknown>)[mine] ?? 0) : 0;
      if (used >= CATCH_DAILY) return json({ task, ok: false, error: 'That’s today’s catch-ups. The chat is all still there.' }, 429);
      const out = await grok(catchSystem(seat.gm_name, W().room), catchUser(lines), 900, 0.4, true, 'low');
      const fresh = await state();
      const usage = fresh?.usage?.day === day ? fresh.usage : { day };
      const refused = !!runs.getStore()?.refused;
      if (fresh && !refused) await from('garry_state').update({ usage: { ...usage, [mine]: used + 1 } });
      if (refused) return json({ task, ok: false, error: 'The catch-up is off right now. The chat is all still there.' }, 503);
      const result = out ? cleanCatchUp(out, lines.map((l) => l.id)) : null;
      if (!result || !(result.points.length + result.forYou.length)) return json({ task, ok: false, error: 'The catch-up didn’t come back. Try again in a moment.' }, 502);
      return json({ task, ok: true, league: L.lid, result, read: lines.length, from: lines[0].at, kept });
    }
    const leagues = await leaguesFor(req, url, task);
    const results: Record<number, unknown> = {};
    for (const lid of leagues) {
      await enter(lid);
      runs.getStore()!.drafts = [];
      try {
        results[lid] = await runTask(task, req);
        if (dry()) results[lid] = { result: results[lid], drafts: runs.getStore()!.drafts };
      }
      catch (e) { console.error(task, lid, e); results[lid] = { error: String((e as Error)?.message ?? e) }; }
    }
    const one = leagues.length === 1 ? results[leagues[0]] : null;
    if (one && typeof one === 'object' && 'error' in one) return json({ task, ok: false, league: leagues[0], error: (one as { error: string }).error }, (one as { error: string }).error === 'Commissioner only' ? 403 : 500);
    return json({ task, ok: true, llm: apiKey ? MODEL : false, leagues, result: leagues.length === 1 ? one : results });
  } catch (e) {
    console.error(task, e);
    return json({ task, ok: false, error: String((e as Error)?.message ?? e) }, 500);
  }
}
