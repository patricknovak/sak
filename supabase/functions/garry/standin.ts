// The pool's voice without its model (28 December 2026, docs/DEVELOPMENT.md §9.160). That afternoon the account behind the
// model ran out of credits, and the old way out was the fantasy league's keyword answers: a member of a prediction pool
// asking "how does the pool score?" would have been told about power plays and shutouts, and "tell me a joke" got one about
// a goalie. This is the pool's own way out: the table, what closes next, a member's own calls, what settled and how it all
// works, read off the same board the model is given, and an honest "not right now" for the rest. It never guesses.
// Kept apart from index.ts so it can be tested; nothing here reads the database or the clock.
import { kindOf } from '../_shared/boardKinds.ts';
import { FED_UP, intentOf } from './talk.ts';

export type OpenQuestion = { question: string; closes_at_utc: string; prices: Record<string, string>; callers: number; askers_call: string[] };
export type Settled = { question: string; answer: string; called_it: string[]; askers_call: string[] };
export type Lock = { game: string; round: string; locks_at_utc: string; still_to_pick: string[]; of: number };
// what the voice knows of a pool (poolFacts in index.ts)
export type Board = {
  open_questions: OpenQuestion[]; settled_lately: Settled[]; closed_waiting_on_the_host: { question: string; askers_call: string[] }[];
  picks_that_lock_next_3_days?: Lock[]; games_on_the_pools_events_next_3_days?: { match: string; event: string; at_utc: string }[];
};
export type Row = { team_id: number; rank: number; score: number; alive?: boolean | null; line?: string | null };
// one of the pool's games, as pool_scoreboard() gives it
export type Game = { kind: string; title: string; status?: string; link?: string; crown?: boolean; rows?: Row[] };
export type Asked = {
  text: string; bot: string; coin: string; asker: number; names: Map<number, string>; board: Board | null; games: Game[]; now: number;
  choose?: <T>(from: T[]) => T;   // which of a few lines; a test passes its own
  aside?: boolean;                // they keep what they write from the AI, and this is their own line (heard.ts)
};

// The site's own words for the things a new member asks, given to the model and said by the stand-in, so neither improvises
// a tap that isn't there. A pool on games alone has no coins to spend and nothing to ask, so those are left out of it.
export const howTo = (asks: boolean): Record<string, string> => ({
  ...(asks ? { call_a_question: 'Questions tab, tap the question, tap an answer, choose the coins, Call it. A call can be sold back any time before the question closes. 👉 #/questions' } : {}),
  make_your_picks: 'Open the game, make your picks and save them. You can change them until they lock. 👉 #/picks',
  invite_a_friend: 'Any member shares the pool’s link from My pools; the host’s open link is on the Host page. 👉 #/pools',
  ...(asks ? {
    settle_a_question: 'The host opens the question after it closes and taps the answer that happened; everyone holding it is paid a coin a share. 👉 #/questions',
    ask_a_question: 'The host writes new questions on the Host page (members too, where the host allows it). 👉 #/host',
  } : {}),
});
// what each of the pool's games counts, in the Table page's words
export const scoredBy = (games: Game[]): string[] => games.map((g) => `${g.title}. ${kindOf(g.kind).blurb}`);

const TZ = 'America/Toronto';
const dayOf = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: TZ });
const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);

// a time as the pool says it: tonight at 9 pm ET, Sunday at 1 pm ET, January 14 at 8 pm ET
export function whenWords(iso: string, now: number): string {
  const at = Date.parse(iso), d = new Date(at);
  const away = Math.round((noon(dayOf(at)) - noon(dayOf(now))) / 86_400_000);
  const say = (o: Intl.DateTimeFormatOptions) => d.toLocaleString('en-US', { timeZone: TZ, ...o }).replace(/\s/gu, ' ');
  const time = say({ hour: 'numeric', minute: '2-digit' }).replace(':00', '').toLowerCase();
  const evening = Number(say({ hour: '2-digit', hourCycle: 'h23' })) >= 17;
  const day = away === 0 ? (evening ? 'tonight' : 'today') : away === 1 ? 'tomorrow' : away > 1 && away < 7 ? say({ weekday: 'long' }) : say({ month: 'long', day: 'numeric' });
  return `${day} at ${time} ET`;
}

const nth = (n: number) => `${n}${['st', 'nd', 'rd'][((n + 90) % 100 - 10) % 10 - 1] ?? 'th'}`;
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[‘’]/g, "'");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// a score in the game's own words: 1,240 Supercoins, 34 pts, 3 weeks
function scoreWords(kind: string, n: number, coin: string) {
  const k = kindOf(kind), v = (k.coins ? Math.round(n) : Math.round(n * 10) / 10).toLocaleString('en-US');
  return k.coins ? `${v} ${coin}` : `${v} ${k.unit(n)}`;
}

// ─────────────── what they are asking about ───────────────
// words that say nothing about which question on the board is meant
const SMALL = new Set(`the and you your yours our ours who whom whose what when where why how which will would can could should shall does did done has have had was were are
  is not isn't won't don't didn't his her him she they them their its it's this that these those there here for from with about into over under than then too very just like
  get gets got make makes made take takes say says said tell think know see look going gonna next last first new any some all more most less least one two three
  question questions call calls called pick picks picked pool pools table board answer answers chance chances odds percent price prices likely favourite favorite
  close closes closing lock locks tonight today tomorrow week weekend right wrong now still doing done win wins winner winning won score scores please thanks yes maybe
  many much coin coins point points people member members game games match matches play plays playing start starts settle settled result results happen happened
  place rank standings leader leading ahead behind left good set anything everything something nothing everyone anyone`.split(/\s+/));
const keys = (s: string) => new Set((plain(s).match(/[\p{L}\p{N}']{3,}/gu) ?? []).map((w) => w.replace(/'s$/, '')).filter((w) => !SMALL.has(w)));

// the question on the board a member is talking about: the words they share, a rare word counting for more than one that
// half the board has. Null when nothing on the board is clearly meant.
function meant<T extends { question: string }>(text: string, from: { of: T; words: Set<string> }[]): T | null {
  const said = [...keys(text)];
  if (!said.length) return null;
  const often = new Map(said.map((w) => [w, from.filter((x) => x.words.has(w)).length]));
  let best: T | null = null, top = 0;
  for (const x of from) {
    const hit = said.filter((w) => x.words.has(w));
    const weight = hit.reduce((n, w) => n + 1 / (often.get(w) ?? 1), 0);
    if ((weight >= 0.25 || hit.length > 1) && weight > top) { top = weight; best = x.of; }
  }
  return best;
}

// first names that are words too
const WORDY = new Set(['will', 'mark', 'may', 'art', 'rob', 'sue', 'pat', 'bill', 'guy', 'drew', 'chase', 'rich', 'frank', 'grace', 'hope', 'faith', 'joy', 'dawn', 'june', 'april', 'august', 'max', 'jack', 'ray', 'gene', 'win', 'day', 'love', 'nick', 'josh', 'summer', 'rose', 'page', 'major']);

const HELLO = /^(hi|hey|hello|yo|sup|hiya|good (morning|evening|afternoon)|thanks?( you)?|thx|ty|cheers|nice( one)?|great|cool|ok(ay)?|lol|haha)\b[\s!.?]*$/;
const PRAISE = /\b(nice|good|great|love|loved|solid|best|decent) (trash ?talk|chirp|roast|burn|joke|one)\b/;
const SCORING = /\bhow (do|does|did|is|are|can|will) .*\b(scor(e|es|ed|ing)|win|won|work|works|rank(s|ed)?|count(s|ed)?|decided)\b|\b(scoring|rules?|what counts)\b/;
const INVITE = /\b(invit\w*|add (a |my )?(friend|mate|buddy|someone|people)|share the (link|pool)|join code|(pool's|the|a|my) link)\b/;
const NEWQ = /\b((ask|add|make|write|suggest|create|start) (a |an |my |our |another |some )?(new )?questions?|new questions?)\b/;
const UNDO = /\b(sell|undo|take (it|that|them|my \w+) back|cancel (my|a|the) (picks?|calls?|answers?)|change (my|a|the) (mind|picks?|calls?|answers?)|switch|get out of)\b/;
const HOWTO = /\bhow (do|can|to|should) (i |you |we )?(call|pick|play|enter|make|start|answer)\b/;
const PAID = /\b(who settles?|when .*\b(settled?|paid|pay out)|how .*\b(settled?|paid|pay out))\b/;
const MINE = /\b(my (own )?(calls?|picks?|answers?|questions?)|(did|have) i\b|am i right|how did i)\b/;
const TABLE = /\b(standings?|table|leader(board)?s?|leading|winning|rank(ing|ed)?|where am i|(how|where) (am|are|is|do) (i|we|he|she|they)\b.*|net worth|coins|balance)\b/;
const TABLE_LOOSE = /\b(leads?|ahead|behind|places?|first|last|doing|going|scores?|points|worth|top|bottom)\b/;
const STILLIN = /\bstill (in|alive|standing)\b/;
const MISSED = /\b((did|have) i miss(ed)?|what i missed|catch me up|catch up|fill me in|update me|what'?s (new|been happening|going on))\b/;
const WHOLEFT = /\bwho('s| is| has| still)? .*\b(left|missing|still|yet|hasn'?t|haven'?t|forgot(ten)?)\b|\bwho (hasn'?t|haven'?t|still)\b/;
const WHOIN = /\b(who('s| is| else is)? (in|playing|here)|how many (people|members|of us|players)( are)?)\b/;
const RESULTS = /\b(settled?|results?|resolved|who (called|got|was right|won)|outcomes?)\b/;
const RESULTS_LOOSE = /\b(happened|answers?)\b/;
const NEXT = /\b(clos(e|es|ing)|locks?|locking|deadlines?|still (to|have|need)|am i (done|set|in|good)|coming up|upcoming|games?|match(es)?|who plays|schedule)\b/;
const NEXT_LOOSE = /\b(due|next|left|to ?do|need to|when|tonight|today|tomorrow|week|weekend|playing)\b/;
const DONE = /\b(am i (done|set|good|in)|(do|have) i (still )?(have|need|got)|what do i (still )?(have|need)|still (have|need) to|left to (do|pick|call)|did i forget)\b/;
const GAMES = /\b(games?|match(es)?|who plays|who.s playing|schedule|fixtures?)\b/;
const CHANCE = /\b(odds|chances?|likely|prices?|percent|favou?rites?)\b/;
const CHANCE_LOOSE = /\b(who will|who wins|will|think)\b/;

// ─────────────── the answers ───────────────
export function standIn(a: Asked): { topic: string; text: string } {
  const choose = a.choose ?? (<T>(from: T[]): T => from[Math.floor(Math.random() * from.length)]);
  const q = plain(a.text).replace(new RegExp(`@?\\b${esc(plain(a.bot))}\\b[,:!]?`, 'g'), ' ').replace(/\s+/g, ' ').trim();
  const b = a.board;
  const open = (b?.open_questions ?? []).slice().sort((x, y) => x.closes_at_utc.localeCompare(y.closes_at_utc));
  const locks = (b?.picks_that_lock_next_3_days ?? []).slice().sort((x, y) => x.locks_at_utc.localeCompare(y.locks_at_utc));
  const settled = b?.settled_lately ?? [], waiting = b?.closed_waiting_on_the_host ?? [];
  // the games with a table to read, the main one first, and what is still going before what is over
  const games = a.games.filter((g) => (g.rows?.length ?? 0) > 0)
    .sort((x, y) => Number(!!y.crown) - Number(!!x.crown) || Number(y.status !== 'done') - Number(x.status !== 'done'));
  const asks = a.games.some((g) => g.kind === 'questions') || open.length + settled.length + waiting.length > 0;
  const myName = a.names.get(a.asker) ?? '';
  const who = (id: number) => (id === a.asker ? 'you' : a.names.get(id) ?? 'someone');
  const out = (topic: string, text: string, to = '') => ({ topic, text: `${text}${to ? ` 👉 #${to}` : ''}`.replace(/ {2,}/g, ' ').trim() });
  const callsPage = asks ? '/questions' : games[0]?.link ?? '/standings';
  const sorted = (g: Game) => (g.rows ?? []).slice().sort((x, y) => x.rank - y.rank);
  const gameOf = (l: Lock) => (/^the /.test(l.round) ? l.game : `${l.game} (${l.round})`);
  const isOver = (g: Game) => g.status === 'done' && g.kind !== 'questions';
  const level = (g: Game) => new Set((g.rows ?? []).map((r) => Number(r.score))).size < 2;

  // the members a message names, besides the one asking. A name that is also a word ("will Taylor say yes?") counts only
  // with its capital, and not where a sentence starts
  const named = [...a.names].filter(([id, n]) => id !== a.asker && [n, n.split(/\s+/)[0]].some((x) => x.length > 1
    && (WORDY.has(plain(x)) ? new RegExp(`(@|[\\p{L},] )${esc(x)}(?![\\p{L}])`, 'u').test(a.text) : new RegExp(`(^|[^\\p{L}])${esc(plain(x))}(?![\\p{L}])`, 'u').test(q)))).map(([id]) => id);

  // the games it names ("the pick'em"), and whether it says anything besides who, when and the pool's own words: "what's
  // on tonight?" is about the pool, "will it rain tonight?" is not
  const words = keys(a.text), titled = (g: Game) => [...keys(g.title)];
  const gamed = games.filter((g) => titled(g).some((w) => words.has(w)));
  const known = new Set([...games.flatMap(titled), ...[...a.names.values()].flatMap((n) => (plain(n).match(/[\p{L}\p{N}']+/gu) ?? []))]);
  const bare = ![...words].some((w) => !known.has(w));
  const unknown = () => out('unknown', `${a.aside ? 'You keep your messages from the AI, so I answer from the pool’s own board.' : 'I can’t answer that one right now, and I won’t guess.'} I can tell you where you stand, what closes next, how your calls are doing, what settled and how the pool scores.`, callsPage);

  // one game's table: who leads, who is next, and where the ones asked about stand. `long` for the game the answer opens on
  const tableOf = (g: Game, about: number[], long: boolean): string => {
    const rows = sorted(g), full = (r: Row) => scoreWords(g.kind, Number(r.score), a.coin), short = (r: Row) => scoreWords(g.kind, Number(r.score), '').split(' ')[0];
    if (rows.length < 2) return '';
    const asked = about.map((t) => rows.find((r) => r.team_id === t)).filter((r): r is Row => !!r);
    // a game that is over has been won, not led (the questions are only between two of them)
    const over = isOver(g);
    // last one standing counts who is left, not points
    if (rows.some((r) => r.alive != null)) {
      if (over) { const won = rows.filter((r) => r.alive); return `${g.title} is over: ${won.length ? `${list(won.slice(0, 4).map((r) => who(r.team_id)))}${won.length > 4 ? ` and ${won.length - 4} more` : ''} won it` : 'nobody was left'}.`; }
      const left = rows.filter((r) => r.alive), out = asked.filter((r) => !r.alive);
      return `${g.title}: ${left.length} of ${rows.length} still in${left.length && (long || left.length < 4) ? ` (${list(left.slice(0, 6).map((r) => who(r.team_id)))}${left.length > 6 ? ` and ${left.length - 6} more` : ''})` : ''}.${out.map((r) => ` ${cap(who(r.team_id))}${r.team_id === a.asker ? ' are' : ' is'} ${lower(r.line ?? 'out')}.`).join('')}`;
    }
    if (level(g)) return `Nobody is ahead in ${g.title} yet: all ${rows.length} of you are level.`;
    const top = rows.filter((r) => r.rank === rows[0].rank);
    const lead = top.length > 1 ? `${cap(list(top.slice(0, 4).map((r) => who(r.team_id))))}${top.length > 4 ? ` and ${top.length - 4} more` : ''} ${over ? 'shared' : 'share the lead in'} ${g.title} with ${full(top[0])}`
      : top[0].team_id === a.asker ? `You ${over ? 'won' : 'lead'} ${g.title} with ${full(top[0])}${long ? `, and ${who(rows[1].team_id)} ${over ? 'was' : 'is'} next with ${short(rows[1])}` : ''}`
      : `${who(top[0].team_id)} ${over ? 'won' : 'leads'} ${g.title} with ${full(top[0])}${long && !about.includes(rows[1].team_id) ? `, then ${who(rows[1].team_id)} with ${short(rows[1])}` : ''}`;
    const rest = asked.filter((r) => r.rank !== rows[0].rank)
      .map((r) => `${who(r.team_id)}${r.team_id === a.asker ? ' are' : ' is'} ${nth(r.rank)}${long ? ` of ${rows.length}` : ''} with ${short(r)}${long && r.line ? ` (${lower(r.line)})` : ''}`);
    return long ? [`${lead}.`, ...rest.map((x) => `${cap(x)}.`)].join(' ') : `${[lead, ...rest].join('; ')}.`;
  };

  const standing = () => {
    if (!games.some((g) => (g.rows?.length ?? 0) > 1)) return out('standings', games.length ? 'You are the only one in here so far, so you are winning. Bring somebody to beat.' : 'There is no table yet: it starts with the first call.', games.length ? '/pools' : callsPage);
    const about = named.length ? named.slice(0, 2) : [a.asker];
    const show = (gamed.length ? gamed : STILLIN.test(q) ? games.filter((g) => g.rows!.some((r) => r.alive != null)) : games).filter((g) => (g.rows?.length ?? 0) > 1)
      // one that is over is told only when it is asked about, or when nothing else is going
      .filter((g, _i, all) => gamed.length || !isOver(g) || all.every(isOver)).slice(0, 3);
    if (!show.length) return unknown();
    return out('standings', show.map((g, i) => tableOf(g, about, i === 0)).filter(Boolean).join(' '), '/standings');
  };

  // what is about to close or lock, and whether they are in on it
  const lockLine = (l: Lock) => `${gameOf(l)} locks ${whenWords(l.locks_at_utc, a.now)}, and you ${l.still_to_pick.includes(myName) ? 'still have picks to make' : 'are in'}.`;
  const next = () => {
    const soon = locks.slice(0, 2).map(lockLine);
    const close = open.slice(0, locks.length ? 1 : 2).map((o, i) => `“${o.question}” closes ${whenWords(o.closes_at_utc, a.now)}${o.askers_call.length ? `, and you called ${list(o.askers_call)}` : i ? '' : ', and you haven’t called it'}.`);
    const left = open.filter((o) => !o.askers_call.length).length;
    const more = open.length > 1 && left ? ` You have ${left === open.length ? `all ${left}` : `${left} of ${open.length}`} open questions still to call.` : '';
    if (!soon.length && !close.length) return out('next', `Nothing closes or locks in the next few days.${waiting.length ? ` “${waiting[0].question}” is closed and waits on the host’s answer.` : ''}`, callsPage);
    const lockFirst = soon.length > 0 && (!close.length || locks[0].locks_at_utc <= open[0].closes_at_utc);
    return out('next', (lockFirst ? [...soon, ...close] : [...close, ...soon]).join(' ') + more, lockFirst ? '/picks' : '/questions');
  };
  // "am I done?": what they still owe in the next few days, and nothing else
  const owed = () => {
    const picks = locks.filter((l) => l.still_to_pick.includes(myName)), calls = open.filter((o) => !o.askers_call.length && Date.parse(o.closes_at_utc) - a.now < 3 * 86_400_000);
    const set = /\bam i\b/.test(q), yes = !set && /^(so )?(do|have|did) i\b/.test(q);
    const later = open.filter((o) => !o.askers_call.length);
    if (!picks.length && !calls.length) return out('next', `${yes ? 'No, you' : 'You'} are all set for the next few days.${later.length ? ` Still to call after that: “${later[0].question}”, which closes ${whenWords(later[0].closes_at_utc, a.now)}${later.length > 1 ? `, and ${later.length - 1} more` : ''}.` : ''}`, later.length ? '/questions' : '/standings');
    return out('next', [set ? 'Not quite.' : yes ? 'Yes.' : '', ...picks.slice(0, 2).map(lockLine), ...calls.slice(0, 2).map((o) => `“${o.question}” closes ${whenWords(o.closes_at_utc, a.now)}, and you haven’t called it.`), calls.length > 2 ? `And ${calls.length - 2} more after that.` : ''].filter(Boolean).join(' '), picks.length ? '/picks' : '/questions');
  };
  const slate = (b?.games_on_the_pools_events_next_3_days ?? []);
  const onNext = () => out('games', `${slate.slice(0, 4).map((g) => `${g.match}, ${whenWords(g.at_utc, a.now)}`).join('; ')}${slate.length > 4 ? `; and ${slate.length - 4} more in the next three days` : ''}.`, games.some((g) => g.kind !== 'questions') ? '/picks' : callsPage);

  // their own calls: the ones still open at today's chance, what waits, and how the last few went
  const mine = () => {
    const on = open.filter((o) => o.askers_call.length), done = settled.filter((s) => s.askers_call.length);
    const right = done.filter((s) => s.askers_call.includes(s.answer));
    const said: string[] = [];
    if (on.length) said.push(`You have ${on.length === 1 ? 'one call' : `${on.length} calls`} open: ${list(on.slice(0, 3).map((o) => `${o.askers_call.map((c) => `${c}${o.prices[c] ? ` at ${o.prices[c]}` : ''}`).join(' and ')} on “${o.question}”`))}${on.length > 3 ? `, plus ${on.length - 3} more` : ''}.`);
    if (done.length) {
      const miss = done.find((s) => !s.askers_call.includes(s.answer)), hit = right[0];
      said.push(done.length === 1 ? `The last one to settle you ${hit ? 'got right' : 'missed'}: “${done[0].question}” was ${done[0].answer}.`
        : `Of the last ${done.length} to settle you got ${right.length === done.length ? 'every one' : right.length || 'none'}${hit ? `: ${hit.answer} on “${hit.question}”` : ''}${miss ? `${hit ? ', but' : ':'} “${miss.question}” was ${miss.answer}` : ''}.`);
    }
    // what they have picked in the pool's other games, in that game's own words ("34 right from 51 picked")
    for (const g of games.filter((x) => x.kind !== 'questions').slice(0, 2)) {
      const r = g.rows?.find((x) => x.team_id === a.asker);
      if (r?.line) said.push(`${g.title}: ${lower(r.line)}.`);
    }
    if (!said.length) return out('calls', open.length ? `You haven’t called anything yet, and ${open.length === 1 ? 'one question is' : `${open.length} questions are`} open.` : 'You have no calls in yet, and nothing is open to call right now.', callsPage);
    return out('calls', said.join(' '), on.length || done.length ? '/questions' : games.find((x) => x.kind !== 'questions')?.link ?? callsPage);
  };

  // who is still to pick, for the friend who chases the others
  const left = () => {
    const l = locks.find((x) => x.still_to_pick.length) ?? locks[0];
    if (l) return out('left', l.still_to_pick.length ? `Still to pick in ${gameOf(l)}: ${list(l.still_to_pick.slice(0, 8).map((n) => (n === myName ? 'you' : n)))}${l.still_to_pick.length > 8 ? ` and ${l.still_to_pick.length - 8} more` : ''}. It locks ${whenWords(l.locks_at_utc, a.now)}.`
      : `Everybody is in for ${gameOf(l)}. It locks ${whenWords(l.locks_at_utc, a.now)}.`, '/picks');
    const o = open[0];
    return o ? out('left', `“${o.question}” is the next to close, ${whenWords(o.closes_at_utc, a.now)}, and ${o.callers} of ${a.names.size} ${o.callers === 1 ? 'has' : 'have'} called it.`, '/questions') : out('left', 'Nothing is waiting on anybody right now.', callsPage);
  };

  const results = (most = 3) => {
    if (!settled.length) return out('results', waiting.length ? `Nothing has settled yet. “${waiting[0].question}” is closed and waits on the host’s answer.` : 'Nothing has settled yet.', callsPage);
    const said = settled.slice(0, most).map((s) => `“${s.question}” was ${s.answer} (${s.called_it.length ? `called by ${list(s.called_it.slice(0, 4).map((n) => (n === myName ? 'you' : n)))}${s.called_it.length > 4 ? ` and ${s.called_it.length - 4} more` : ''}` : 'nobody called it'}).`);
    return out('results', said.join(' '), '/questions');
  };

  const chances = (o: OpenQuestion) => {
    const p = Object.entries(o.prices).sort((x, y) => parseFloat(y[1]) - parseFloat(x[1]));
    return `The pool has “${o.question}” at ${list(p.slice(0, 4).map(([k, v]) => `${k} ${v}`))}${p.length > 4 ? `, with ${p.length - 4} more behind` : ''}. It closes ${whenWords(o.closes_at_utc, a.now)}, and you ${o.askers_call.length ? `called ${list(o.askers_call)}` : 'haven’t called it'}.`;
  };

  const roast = () => {
    const g = games.find((x) => (x.rows?.length ?? 0) > 1 && !level(x) && !x.rows!.some((r) => r.alive != null));
    const rows = g ? sorted(g) : [];
    const others = [...a.names.keys()].filter((id) => id !== a.asker);
    const target = named[0] ?? (/\b(me|myself|my)\b/.test(q) ? a.asker : /\b(leader|first|winning|top)\b/.test(q) ? (rows.find((r) => r.rank === rows[0].rank && r.team_id !== a.asker) ?? rows[0])?.team_id : /\b(last|bottom|loser)\b/.test(q) ? rows[rows.length - 1]?.team_id : undefined)
      ?? (others.length ? choose(others) : a.asker);
    const at = `@${a.names.get(target) ?? 'you'}`, r = rows.find((x) => x.team_id === target);
    if (!g || !r) return out('roast', choose([`${at} hasn’t done anything worth roasting yet, and that is the roast.`, `I went looking for something to say about ${at}’s calls. Nothing yet. Even the table is waiting.`]));
    const fact = `${nth(r.rank)} of ${rows.length} in ${g.title} with ${scoreWords(g.kind, Number(r.score), a.coin)}`;
    const line = r.rank === rows[0].rank ? choose(['Enjoy the view. Everyone below you can see it too, and they all brought ladders.', 'Being right this often is a lot of fun for exactly one person.'])
      : r.rank === rows[rows.length - 1].rank ? choose(['Somebody has to hold the table up, and you were kind enough to lie down.', 'The good news is that every call from here looks like a comeback.'])
      : choose(['Not high enough to brag, not low enough for a good story.', 'The middle of the table: where confident calls go to rest.']);
    return out('roast', `${at}, ${fact}. ${line}`, '/standings');
  };

  const how = (k: string) => out('how', howTo(asks)[k] ?? 'The host can show you that one.');

  if (!q || HELLO.test(q) || PRAISE.test(q)) return out('hello', `${/thank|thx|\bty\b|cheers/.test(q) ? 'Any time.' : PRAISE.test(q) || /nice|great|cool|lol|haha/.test(q) ? 'I do my best work in here.' : 'Here.'} Ask me where you stand, what closes next, how your calls are doing or what settled.`);
  if (FED_UP.test(a.text)) return out('sorry', 'Fair. Right now I can only read you what is on the pool’s own board, so the host is the one to ask.');
  const intent = intentOf(a.text, esc(a.bot));
  if (intent === 'roast') return roast();
  if (intent === 'joke') return out('joke', choose([
    'Why did the group chat start a pool? Because being right quietly was never going to be enough.',
    'There are two kinds of people in here: the ones who called it, and the ones who were just about to.',
    'The host settles the questions. I settle the arguments. The host has the easier job.',
    'Everybody here saw it coming. The table has a different memory.']));
  if (SCORING.test(q) && !HOWTO.test(q)) {
    const kinds = games.length ? games : a.games;
    if (!kinds.length) return out('scoring', 'The table starts with the first call.', callsPage);
    return out('scoring', scoredBy(kinds.slice(0, 4)).join('\n'), '/standings');
  }
  if (INVITE.test(q)) return how('invite_a_friend');
  if (NEWQ.test(q)) return how('ask_a_question');
  if (asks && PAID.test(q)) return how('settle_a_question');
  if (UNDO.test(q) || HOWTO.test(q)) return how(asks && !/\bpicks?\b/.test(q) ? 'call_a_question' : 'make_your_picks');
  const board = [
    ...open.map((o) => ({ of: { question: o.question, open: o as OpenQuestion | null, done: null as Settled | null }, words: keys(`${o.question} ${Object.keys(o.prices).join(' ')}`) })),
    ...settled.map((s) => ({ of: { question: s.question, open: null as OpenQuestion | null, done: s as Settled | null }, words: keys(`${s.question} ${s.answer}`) })),
    ...waiting.map((w) => ({ of: { question: w.question, open: null as OpenQuestion | null, done: null as Settled | null }, words: keys(w.question) })),
  ];
  const tables = TABLE.test(q) || STILLIN.test(q) || ((bare || named.length > 0) && TABLE_LOOSE.test(q));
  const one = tables && (named.length || gamed.length) ? null : meant(a.text, board);
  if (one) return out('question', one.open ? chances(one.open) : one.done
    ? `“${one.question}” is settled: ${one.done.answer}${one.done.called_it.length ? `, called by ${list(one.done.called_it.slice(0, 4).map((n) => (n === myName ? 'you' : n)))}` : ', and nobody called it'}.${one.done.askers_call.length && !one.done.askers_call.includes(one.done.answer) ? ` You said ${list(one.done.askers_call)}.` : ''}`
    : `“${one.question}” is closed and waits on the host’s answer.`, '/questions');
  if (MISSED.test(q) && !/\b(lock|clos|deadline)/.test(q)) return out('missed', `${results(2).text.replace(/ 👉 \S+$/, '')} ${next().text}`);
  if (STILLIN.test(q) && games.some((g) => g.rows!.some((r) => r.alive != null))) return standing();
  if (WHOLEFT.test(q)) return left();
  if (WHOIN.test(q)) return out('members', `${a.names.size} of you are in: ${list([...a.names].slice(0, 10).map(([id]) => who(id)))}${a.names.size > 10 ? ` and ${a.names.size - 10} more` : ''}.`, '/standings');
  if (MINE.test(q) && !DONE.test(q)) return mine();
  if (tables || (gamed.length && !NEXT.test(q) && !DONE.test(q))) return standing();
  if (RESULTS.test(q) || (bare && RESULTS_LOOSE.test(q))) return results();
  if (DONE.test(q)) return owed();
  if (slate.length && GAMES.test(q) && !/\b(lock|clos|deadline)/.test(q)) return onNext();
  if (NEXT.test(q) || (bare && NEXT_LOOSE.test(q))) return next();
  if (named.length) return standing();
  if (open.length && (CHANCE.test(q) || (bare && CHANCE_LOOSE.test(q)))) return out('question', open.slice(0, 2).map(chances).join(' '), '/questions');
  return unknown();
}
