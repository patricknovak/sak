// How Garry talks to a GM who asks him something (11 December 2026). Kept apart from index.ts so it can be tested.
//
// On 10 December Craig asked why his goalie swap wouldn't save. Garry told him four times that "Bench is full" meant 24
// players off IR and that he had to drop or deal someone (24 is the limit, and fine; a saved plan had left a D spot
// empty), ignored every "but" Craig came back with, and ended three answers with Todd's open bet, credited to Terry. Three
// habits made that: he guessed a cause he had no fact for, he said the same thing again when told it was wrong, and he
// padded a help answer with whatever league news was in front of him. So a question is sorted before he answers it; a
// help question gets the team's lineup worked out (`doctor`) and the site's own error messages explained, and no league
// news; a GM pushing back is a sign he was wrong, not a cue to repeat himself; and the answer is checked for each habit.

export type Intent = 'help' | 'advice' | 'roast' | 'joke' | 'banter';

const strip = (text: string, bot: string) => text.replace(new RegExp(`@?\\b${bot}\\b[,:!]?`, 'ig'), ' ').replace(/\s+/g, ' ').trim();

// help: something on the site isn't doing what they want, or how a rule works
const HELP = /\b(why (can|can'?t|cannot|won'?t|isn'?t|doesn'?t|is|does|did|am|do|are)\b|saves?\b|saving|how (do|can|come|does) (i|we|you|it|the|my)\b|how to (set|save|move|add|drop|trade|start|bench|sit|get|make|use|fix|put|pick|change|see|find|turn|switch|claim|join|reply|respond)\b|can'?t (save|move|start|add|drop|bench|sit|swap|get|make|set|put|pick)|cannot|unable|won'?t (save|let|work|go|move)|not (saving|letting|working|showing)|error|prompt|pop[- ]?up|bench is full|too many|locked|is full|roster (is )?full|\bir\b|injured reserve|rules?\b|allowed|am i able|is it possible|what happens|where (do|is|can)|bug|broken|glitch|keeps? (saying|telling))/i;
// advice: what they should do with their team
const ADVICE = /\b(should i|who (do|should|would) (i|you)|start or sit|sit or start|worth (it|a|adding|starting|picking|grabbing)|pick ?up|trade for|good trade|fair trade|accept (it|this|the)|drop (him|her)|who'?s better|better (option|play|pick)|rest of (the )?season|keep or|what (should|do|would) (i|you) do|how should i|what would you do|(reply|respond|answer) to (him|her|them|the|his|this|that|todd|\w+'s)|(this|that|the|his|her|their) (trade )?offer|counter ?offer|accept or (decline|reject)|take (it|the deal)|(is|was) (it|this|that) (a )?(good|fair|bad))\b/i;
const ROAST = /\b(roast|trash ?talk|chirp|rip (on|into)|destroy|clown on|burn)\b/i;
const JOKE = /\b(joke|make me laugh|something funny)\b/i;

export function intentOf(text: string, bot = 'garry'): Intent {
  const t = strip(text, bot);
  if (ROAST.test(t)) return 'roast';
  if (JOKE.test(t)) return 'joke';
  if (HELP.test(t)) return 'help';
  if (ADVICE.test(t)) return 'advice';
  return 'banter';
}

// "but I have 24 active players", "but I can save other days", "fuck off you are not helpful": the GM is telling him
// his last answer was wrong
const PUSH_START = /^(but|no+\b|nope|wrong|that'?s not|not true|still\b|i (already|did|do|have|can|just)|it (still|won'?t|doesn'?t)|should(n'?t| not) be|what\?|huh\b)/i;
const PUSH_ANY = /\b(not helpful|no help|unhelpful|you'?re wrong|you are wrong|that'?s wrong|not true|makes no sense|useless|fuck off|still (can'?t|won'?t|doesn'?t|not)|already (did|tried|have)|but (i )?(can'?t|cannot|it won'?t|it doesn'?t|still)|didn'?t (help|work)|doesn'?t (help|work)|not what i asked|read (my|the) (question|message))\b/i;
export function isPushback(text: string, bot = 'garry') {
  const t = strip(text, bot);
  return PUSH_START.test(t) || PUSH_ANY.test(t);
}

// a GM swore at him or told him off: the answer concedes, it doesn't chirp back
export const FED_UP = /\b(fuck off|piss off|shut up|useless|not helpful|you suck|worthless|go away)\b/i;

const sentencesOf = (body: string) => body.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
const COMMON = new Set(['the', 'and', 'you', 'your', 'that', 'this', 'with', 'for', 'are', 'was', 'his', 'her', 'its', "it's", 'but', 'not', 'just',
  'all', 'any', 'can', "can't", 'has', 'have', 'had', 'from', 'than', 'then', 'they', 'them', 'their', 'there', 'what', 'when', 'who', 'one',
  'out', 'now', 'get', 'got', 'still', 'tonight', 'night', 'right', 'here', 'into', 'over', 'only', 'more', 'been', 'will', 'would', 'about']);
const ONES: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
  eleven: '11', twelve: '12', twenty: '20', thirty: '30' };
const words = (s: string) => {
  const t = s.toLowerCase().replace(/[’]/g, "'").replace(/\b(twenty|thirty)[- ](one|two|three|four|five|six|seven|eight|nine)\b/g, (_, a, b) => String(Number(ONES[a]) + Number(ONES[b])));
  return new Set((t.match(/[\p{L}\p{N}']{3,}/gu) ?? []).map((w) => ONES[w] ?? w.replace(/'s$/, '')).filter((w) => !COMMON.has(w)));
};

// the same point twice: a sentence of the new answer that is mostly a sentence he already sent this GM in this
// conversation (Craig's four answers all said "24 off IR, drop or deal someone", and three said Terry's bet)
export function repeatCheck(previous: string[], told = 'which you already told them') {
  const before = previous.flatMap(sentencesOf).map(words).filter((w) => w.size >= 4);
  return (body: string): string | null => {
    for (const s of sentencesOf(body)) {
      const w = words(s);
      if (w.size < 5) continue;
      for (const p of before) {
        const shared = [...w].filter((x) => p.has(x)).length;
        if (shared / w.size >= 0.5 && shared >= 4) return `it says again "${s}", ${told}`;
      }
    }
    return null;
  };
}

// a help or advice answer is about the people in the conversation: a sentence that brings in another GM goes (Todd's
// bet, credited to Terry, at the end of three answers to Craig about his goalie)
export function stayOnTopic(body: string, allowed: string[], everyone: string[]): string {
  const others = everyone.filter((g) => !allowed.some((a) => a.toLowerCase() === g.toLowerCase()));
  const named = (s: string) => others.some((g) => new RegExp(`(^|[^\\p{L}])@?${g}(?![\\p{L}])`, 'iu').test(s));
  const lines = body.split('\n').map((line) => line.split(/(?<=[.!?])\s+/).filter((s) => !named(s)).join(' ').trim());
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ─────────────── the lineup doctor ───────────────
// What's true of a team's lineup this minute and in its saved plans, worked out rather than guessed, with what each
// thing means and the fix, plus the claims an answer may not make given it.
export type Row = { name: string; slot: string; injury?: string | null };
export type Plan = { date: string; slots: Record<string, number> };
export const STARTING = ['C', 'LW', 'RW', 'D', 'Util', 'G'];

export function doctor(rows: Row[], caps: Record<string, number>, plans: Plan[], autopilot: boolean) {
  const facts: string[] = [];
  const forbid: { re: RegExp; why: string }[] = [];
  const count = (s: string) => rows.filter((r) => r.slot === s).length;
  const max = Object.entries(caps).filter(([k]) => k !== 'IR').reduce((n, [, v]) => n + Number(v), 0);
  const off = rows.filter((r) => r.slot !== 'IR').length;
  const empty = STARTING.filter((s) => caps[s] != null && count(s) < Number(caps[s]));
  const bench = count('BN'), benchCap = Number(caps.BN ?? 0);
  facts.push(off <= max
    ? `Players off IR: ${off} of ${max}, the most allowed is ${max}, so the roster is within the limit${off === max ? ' (full: a pickup needs a drop, and a player on IR comes off only with a drop)' : ''}. The count off IR never stops a lineup change.`
    : `Players off IR: ${off} of ${max}, ${off - max} over the limit: drop or trade someone, or move an injured player to IR, before anything else saves.`);
  if (off <= max) {
    forbid.push({ re: /\b(drop|deal|trade|cut|release)\b[^.!?]{0,25}\b(someone|somebody|anyone|a player|one of)\b/i, why: `it tells them to drop or deal someone, and with ${off} of ${max} off IR the roster limit isn't what's stopping them` });
    forbid.push({ re: new RegExp(`\\b(${off}|${max})\\s+(off ir|active|players)\\b[^.!?]{0,60}\\b(full|lock|locks|locked|block|blocks|maxed|stops?)\\b`, 'i'), why: `it blames ${off} players off IR, and ${off} of ${max} is within the limit` });
  }
  const spots = STARTING.filter((s) => caps[s] != null).map((s) => `${s} ${count(s)} of ${caps[s]}`);
  facts.push(`Lineup now: ${spots.join(', ')}, bench ${bench} of ${benchCap}${caps.IR != null ? `, IR ${count('IR')} of ${caps.IR}` : ''}.`);
  if (empty.length) facts.push(`Empty starting spot${empty.length > 1 ? 's' : ''} now: ${empty.map((s) => `${s} (${Number(caps[s]) - count(s)} empty)`).join(', ')}. Putting a bench player who can play ${empty.length > 1 ? 'them' : 'it'} there scores points and shortens the bench.`);
  if (bench > benchCap) facts.push(empty.length
    ? `The bench holds ${bench}, ${bench - benchCap} over its ${benchCap}, because ${empty.length > 1 ? 'starting spots are' : 'a starting spot is'} empty. That is what "Bench is full" or "Too many players at BN" is about: fill ${empty.join(' and ')} from the bench and the bench is back to ${benchCap}. A swap that doesn't make the bench longer saves even now.`
    : `The bench holds ${bench}, ${bench - benchCap} over its ${benchCap}.`);
  for (const p of plans) {
    const pe = STARTING.filter((s) => caps[s] != null && (p.slots[s] ?? 0) < Number(caps[s]));
    const pb = p.slots.BN ?? 0;
    if (pe.length || pb > benchCap) facts.push(`Their saved plan for ${p.date} leaves ${pe.length ? pe.map((s) => `${s} at ${p.slots[s] ?? 0} of ${caps[s]}`).join(', ') : 'every spot full'}${pb > benchCap ? ` with ${pb} on the bench` : ''}: unless they fix the plan, that day starts that way${autopilot ? ' (the auto-pilot fills an empty spot from the bench that morning)' : ''}.`);
  }
  const hurt = rows.filter((r) => r.injury && r.slot !== 'IR' && !/suspen/i.test(r.injury)).map((r) => `${r.name} (${r.injury}, in ${r.slot})`);
  if (hurt.length && caps.IR != null && count('IR') < Number(caps.IR)) facts.push(`On the injury report and not on IR, so they can go there: ${hurt.join(', ')}.`);
  facts.push(autopilot
    ? 'Auto-pilot: on. It sets the lineup before the games on any day they haven\'t set it by hand.'
    : 'Auto-pilot: off. Nothing in this lineup moves unless they save it themselves; never say the site, the auto-pilot or anyone else will change it.');
  if (!autopilot) forbid.push({ re: /\b(auto[- ]?pilot|the site|the guard|night'?s guard|garry|i)\s+(will|'ll|is going to|are going to|sets?|fix(es)?|swaps?|takes? care)\b/i, why: 'it says the site will change their lineup, and their auto-pilot is off: nothing moves unless they save it' });
  return { facts, forbid, empty, benchOver: bench - benchCap, off, max };
}

export function forbidCheck(forbid: { re: RegExp; why: string }[]) {
  return (body: string) => forbid.find((f) => f.re.test(body))?.why ?? null;
}

// what the site's own messages mean, from the SQL that raises them (move_player, _apply_lineup, set_lineup_plans,
// add_player), so "it says X" is read, not guessed
export const SITE_MESSAGES = [
  '"Bench is full" / "Too many players at BN": the change would leave more players on the bench than it holds. Nearly always a starting spot is empty (see the lineup doctor): fill it from the bench. A change that doesn\'t make the bench longer still saves.',
  '"Too many players at <spot> on <date>": a saved plan for that day puts more players in that spot than it holds.',
  '"<spot> is full: pick someone to swap with": moving a player into a full spot needs a swap partner.',
  '"<player> is locked: his game has started": once a player\'s own game starts he stays where he is that night (coming off IR is the exception).',
  '"<player> can\'t play <spot>": he isn\'t eligible at that position.',
  '"<player> isn\'t on the injury report": only a player on the NHL injury report goes on IR; suspended players can\'t.',
  '"No roster spot to bring <player> off IR": the roster already has the most players allowed off IR; that one does need a drop or trade.',
  '"Roster is full": adding a free agent needs a drop.',
  '"You\'ve used all of your free-agent pickups": extra pickups are traded between GMs.',
  '"Today\'s lineup is set live on the lineup page": plans are for later days; today is set on the lineup itself.',
];

// ─────────────── the lineup nudge ───────────────
// the move itself is written by code, the needle by him: on 10 December the nudge read "Guentzel plays tonight, Suzuki
// projects lower, so bench Suzuki and slot Geekie at C", and on 2 December "sitting Fowler, Vasilevskiy and Morrissey for
// Markstrom, Levi and Montour" left it unclear who should start
export type Move = { start: string; start_pos: string; start_game: string; sit: string | null; sit_why: string | null; gain: number; shuffle?: string[] };
export function moveLine(w: Move) {
  // two moves to make room read fine; six (Craig's on 15 December) is a paragraph, and Best lineup makes them in one tap
  const room = !w.shuffle?.length ? '' : w.shuffle.length <= 2 ? `, moving ${w.shuffle.join(', ')}` : `, with ${w.shuffle.length} others changing spots to fit (Best lineup on My Team does it in one tap)`;
  return `Start ${w.start} (${w.start_game})${w.sit ? `, bench ${w.sit} (${w.sit_why})` : ' in the empty spot'}${room}: +${Number(w.gain).toFixed(1)}.`;
}

// the needle in front of the moves: one line with no numbers and no names, since the @ already names the GM and the moves
// name the players ("@Craig, Craig, plugging Seider in for Walker is like giving a life preserver to a fish", 12 December)
export function needleFor(raw: unknown, gm: string, lines: string, crude: RegExp = /$^/): string | null {
  if (typeof raw !== 'string') return null;
  const first = gm.split(/\s+/)[0];
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let x = raw.trim().replace(/\s*—\s*/g, ', ').replace(new RegExp(`^@?${esc(first)}[,:!]?\\s+`, 'i'), '');
  if (!x || /\d/.test(x) || x.split(/\s+/).length > 18 || crude.test(x)) return null;
  // what he can't know from the moves: who's a rookie, a star, the future ("Sticking with the unproven rookie over the
  // proven starter" put Askarov, the starter, on the wrong side, 19 December; "Leaving the rookie on the bench again" was
  // about Erik Karlsson, 29 December)
  if (/\b(rookies?|veterans?|vets?|proven|unproven|future|prospects?|kids?|young|old|aging|stars?|superstars?|best|elite|franchise|captain|shooters?|snipers?)\b/i.test(x)) return null;
  // a player's name from the moves: any capitalised word of four letters or more that the move lines also carry
  const names = new Set([...lines.matchAll(/\b[A-Z][\p{L}'-]{3,}\b/gu)].map((m) => m[0]).filter((w) => !/^(Start|Bench|Moving)$/.test(w)));
  if ([...x.matchAll(/\b[A-Z][\p{L}'-]{3,}\b/gu)].some((m) => names.has(m[0]))) return null;
  return x[0].toUpperCase() + x.slice(1);
}

// ─────────────── the column, night after night ───────────────
// The wraps from 13 to 29 December told the leader "sleeping on the throne" or "napping at the top" after "N straight
// nights on top" in eight of fourteen, and someone "stormed" up the table in three: each true, and the same joke every
// morning. A phrase of three words he has used in two of his last few posts is worn out; the writer is told which, and
// the editor holds him to it. Names and numbers don't count (a GM's name in three posts is no tic).
const THIN = new Set([...COMMON, 'a', 'an', 'of', 'to', 'in', 'on', 'at', 'is', 'it', 'he', 'him', 'as', 'by', 'or', 'be', 'so', 'up', 'off', 'back', 'another', 'points', 'point']);
// the table's own words: every wrap says where someone is and by how much, so "from fifth to third" or "points behind
// first" is no tic (the 29 December wrap lost Craig's climb into third to a check that took the table's words for one)
const TABLE = new Set(['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'last', 'place', 'behind', 'ahead', 'lead',
  'gap', 'table', 'bottom', 'moved', 'moves', 'passed', 'passes', 'climbs', 'climbed', 'jumps', 'jumped', 'season', 'best', 'worst']);
const plainWord = (w: string) => !THIN.has(w) && !TABLE.has(w) && w.length > 2;
export function stalePhrases(previous: string[], names: string[], max = 12): string[] {
  const who = new Set(names.map((n) => n.toLowerCase()));
  const grams = (body: string) => {
    const ws = (body.toLowerCase().replace(/[’]/g, "'").match(/[\p{L}']+/gu) ?? []).map((w) => w.replace(/'s$/, '')).filter((w) => !who.has(w));
    const out = new Set<string>();
    for (let k = 0; k + 2 < ws.length; k++) {
      const g = ws.slice(k, k + 3);
      if (g.filter(plainWord).length >= 2) out.add(g.join(' '));
    }
    return out;
  };
  const count = new Map<string, number>();
  for (const p of previous) for (const g of grams(p)) count.set(g, (count.get(g) ?? 0) + 1);
  return [...count].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, max).map(([g]) => g);
}
// a worn-out phrase in a new post
export function staleCheck(stale: string[]) {
  return (body: string): string | null => {
    const low = ' ' + (body.toLowerCase().replace(/[’]/g, "'").match(/[\p{L}']+/gu) ?? []).map((w) => w.replace(/'s$/, '')).join(' ') + ' ';
    const hit = stale.find((g) => low.includes(` ${g} `));
    return hit ? `it says "${hit}" again, which you've used in your last few posts: find a new way to say it` : null;
  };
}

// a line from one of his last wraps, said again: four words running, names and numbers aside, two of them his own
// (not the table's). The looser check for a conversation (repeatCheck) took "Craig jumps from fifth to third with 23.8,
// putting Todd and Patrick now looking up at him" on 29 December for an old line, since every wrap names the same GMs
// and places, and the night's biggest story was cut.
export function wrapRepeatCheck(previous: string[], names: string[]) {
  const who = new Set(names.map((n) => n.toLowerCase()));
  const run = (s: string) => (s.toLowerCase().replace(/[’]/g, "'").match(/[\p{L}']+/gu) ?? []).map((w) => w.replace(/'s$/, '')).filter((w) => !who.has(w));
  const seen = new Set<string>();
  for (const p of previous) for (const s of sentencesOf(p)) {
    const ws = run(s);
    for (let k = 0; k + 3 < ws.length; k++) { const g = ws.slice(k, k + 4); if (g.filter(plainWord).length >= 2) seen.add(g.join(' ')); }
  }
  return (body: string): string | null => {
    for (const s of sentencesOf(body)) {
      const ws = run(s);
      for (let k = 0; k + 3 < ws.length; k++) if (seen.has(ws.slice(k, k + 4).join(' '))) return `it says again "${s}", a line from one of your last wraps: say something new`;
    }
    return null;
  };
}

// the table moving is always told: every GM who climbed tonight is named in the wrap (29 December: Craig went from fifth
// to third and the wrap said nothing; he asked why). `climbs` are the climb stories, mover first.
export type Climb = { gm: string; team?: string; text: string };
export function climbsTold(climbs: Climb[]) {
  // named in a sentence that says where they went or that they went up
  const PLACE = /\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+(st|nd|rd|th)|pass(es|ed)?|climb\w*|jump\w*|leap\w*|vault\w*|mov(e|es|ed|ing)|up)\b/i;
  const named = (body: string, c: Climb) => body.split(/(?<=[.!?])\s+|\n+/).some((s) => PLACE.test(s) && [c.gm.split(/\s+/)[0], ...(c.team ? [c.team] : [])]
    .some((n) => new RegExp(`(^|[^\\p{L}])@?${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'iu').test(s)));
  return {
    check: (body: string): string | null => {
      const left = climbs.filter((c) => !named(body, c));
      return left.length ? `it leaves out ${left.map((c) => `${c.gm}'s climb (${c.text})`).join(' and ')}: a move up the table is always told` : null;
    },
    // what's still missing goes on the end in plain words, so the story is never lost to a rewrite
    mend: (body: string): string => {
      const left = climbs.filter((c) => !named(body, c));
      return left.length ? `${body.trim()}\n\n${left.map((c) => c.text.charAt(0).toUpperCase() + c.text.slice(1).replace(/;.*$/, '') + '.').join(' ')}` : body;
    },
  };
}
