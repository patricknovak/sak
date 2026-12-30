// A phone builds a date's or a number's format from the ground up each time one is asked for, and a page asks thousands of
// times as it draws: half of what My Team did as it opened was asking what day it is. Each format is built once, the first
// time it is wanted, and the day is worked out once a minute (28 December 2026, docs/DEVELOPMENT.md §9.152). A format keeps
// the time zone it was built in, so one on the reader's own clock is built again when a phone lands in another.
export const dated = (options: Intl.DateTimeFormatOptions, locale?: string) => {
  let f: Intl.DateTimeFormat | undefined, zone = 0;
  return (d: Date) => {
    if (Number.isNaN(d.getTime())) return 'Invalid Date';
    const now = options.timeZone ? 0 : new Date().getTimezoneOffset();
    if (!f || now !== zone) { f = new Intl.DateTimeFormat(locale, options); zone = now; }
    return f.format(d);
  };
};
const NUMBERS = new Map<string, Intl.NumberFormat>();
const numbered = (v: number, least: number, most: number) => {
  const k = `${least}-${most}`;
  let f = NUMBERS.get(k);
  if (!f) NUMBERS.set(k, f = new Intl.NumberFormat(undefined, { minimumFractionDigits: least, maximumFractionDigits: most }));
  return f.format(Math.abs(v) < 0.5 / 10 ** most ? 0 : v);   // a hair below nothing is written 0, never "-0"
};

// a moment's day in the league's own time zone, and the day and the hour it is there now
export const etDate = dated({ timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }, 'en-CA');
const etClock = dated({ timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }, 'en-US');
let et = { minute: NaN, day: '', hour: 0 };
const eastern = () => {
  const now = new Date(), minute = Math.floor(now.getTime() / 60_000);
  if (minute !== et.minute) et = { minute, day: etDate(now), hour: Number(etClock(now)) };
  return et;
};
export const etCalendarToday = () => eastern().day;
// the league day: it stays on the previous date until that night's last game is final (the store sets the hold
// while one is still going), and turns over at 6 am ET no matter what, the same rule as the server's today_et()
let dayHold: string | null = null;
export const setLeagueDayHold = (d: string | null) => { dayHold = d; };
export const etToday = () => {
  const { day, hour } = eastern();
  return dayHold && dayHold < day && hour < 6 ? dayHold : day;
};

export const fmtPts = (n: number | null | undefined, d = 1) =>
  n == null ? '—' : numbered(Number(n), d, d);

// A figure that wears its sign takes the sign from what is shown: one that rounds to nothing has none, so a page never
// reads "−0" or "+0.0" (docs/DEVELOPMENT.md §9.151). `withSign` is for a figure with a format of its own.
export const withSign = (fmt: (v: number) => string) => (v: number) => {
  const shown = fmt(Math.abs(v));
  return `${!/[1-9]/.test(shown) ? '' : v > 0 ? '+' : '−'}${shown}`;
};
export const signed = (v: number, d = 1) => withSign((x) => x.toFixed(d))(v);

// A share of one whole (0.805) as a whole percentage. A share that sits exactly halfway between two whole numbers goes to
// the even one, so the two sides of one thing always add up to 100, whichever page writes them and whether it writes one
// side or both: 80.5 and 19.5 read 80 and 20, where rounding each one up read 81 and 20 (docs/DEVELOPMENT.md §9.184). A
// feed's chances come to three places and a small pool's picks split into eighths, so halves are common. Three or more
// shares are each the nearest whole number and may come to a point or two either side of 100: no page says they add up.
export const percent = (share: number) => {
  const x = share * 100, under = Math.floor(x + 1e-9);
  return Math.abs(x - under - 0.5) < 1e-6 ? under + (under % 2) : Math.round(x);
};

// to the cent, and never "$-0" (an empty total negated, or a rounding crumb below a cent)
export const fmtMoney = (n: number | null | undefined) => {
  if (n == null || Number.isNaN(Number(n))) return '—';
  const v = Math.round(Number(n) * 100) / 100 || 0;
  return '$' + numbered(v, v % 1 ? 2 : 0, 2);
};

const clock = dated({ hour: 'numeric', minute: '2-digit' });
export const fmtTime = (iso: string) => clock(new Date(iso));

// when the side bets settle, on the reader's own clock (the settle-bets job, 12:45 UTC, the morning after the last game day)
export const settleTime = () => fmtTime(`${new Date().toISOString().slice(0, 10)}T12:45:00Z`);

const dayAndClock = dated({ weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const fmtDateTime = (iso: string) => dayAndClock(new Date(iso));

// a sentence that ends on a time. A Canadian or British phone writes "7:30 p.m.", which has its own full stop already
export const stop = (s: string) => (s.endsWith('.') ? s : `${s}.`);

// a count with its word, said right for one too: "1 starter", "3 starters". A word whose plural isn't an s gives both
export const counted = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// a game's title said inside a sentence: "won the bracket", where the title alone is "The bracket". Only our own
// plain titles change; a name a host gave ("The Office Cup") stays as they wrote it
export const inLine = (title: string) => title.replace(/^The (?=\p{Ll})/u, 'the ');

const dayInFull = dated({ weekday: 'short', month: 'short', day: 'numeric' }), monthAndDay = dated({ month: 'short', day: 'numeric' });
export const fmtDate = (d: string) => dayInFull(new Date(d + 'T12:00:00'));

export function ago(iso: string, now = Date.now()) {
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 45) return 'now';
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.round(s / 86400)}d`;
  return monthAndDay(new Date(iso));
}

// the same as words in a sentence: "just now", "4m ago", "on Dec 20"
export function agoSaid(iso: string, now = Date.now()) {
  const a = ago(iso, now);
  return a === 'now' ? 'just now' : /^\d+[mhd]$/.test(a) ? `${a} ago` : `on ${a}`;
}

// its parts are held together by hard spaces: "locks in 21h" and "17m" on two lines reads as two times
export function countdown(ms: number) {
  if (ms <= 0) return '0:00';
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (d > 0) return `${d}d\u00a0${h}h\u00a0${m}m`;
  if (h > 0) return `${h}h\u00a0${String(m).padStart(2, '0')}m`;
  return `${m}:${String(sec).padStart(2, '0')}`;
}

export const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

export const NHL_TEAMS: Record<string, string> = {
  ANA: 'Anaheim', BOS: 'Boston', BUF: 'Buffalo', CAR: 'Carolina', CBJ: 'Columbus', CGY: 'Calgary', CHI: 'Chicago',
  COL: 'Colorado', DAL: 'Dallas', DET: 'Detroit', EDM: 'Edmonton', FLA: 'Florida', LAK: 'Los Angeles', MIN: 'Minnesota',
  MTL: 'Montréal', NJD: 'New Jersey', NSH: 'Nashville', NYI: 'NY Islanders', NYR: 'NY Rangers', OTT: 'Ottawa',
  PHI: 'Philadelphia', PIT: 'Pittsburgh', SEA: 'Seattle', SJS: 'San Jose', STL: 'St. Louis', TBL: 'Tampa Bay',
  TOR: 'Toronto', UTA: 'Utah', VAN: 'Vancouver', VGK: 'Vegas', WPG: 'Winnipeg', WSH: 'Washington',
};

// primary colours for NHL clubs, used behind player headshots
export const NHL_COLORS: Record<string, string> = {
  ANA: '#F47A38', BOS: '#FFB81C', BUF: '#003087', CAR: '#CE1126', CBJ: '#002654', CGY: '#C8102E', CHI: '#CF0A2C',
  COL: '#6F263D', DAL: '#006847', DET: '#CE1126', EDM: '#FF4C00', FLA: '#C8102E', LAK: '#A2AAAD', MIN: '#154734',
  MTL: '#AF1E2D', NJD: '#CE1126', NSH: '#FFB81C', NYI: '#00539B', NYR: '#0038A8', OTT: '#C52032', PHI: '#F74902',
  PIT: '#FCB514', SEA: '#99D9D9', SJS: '#006D75', STL: '#0070B9', TBL: '#002868', TOR: '#00205B', UTA: '#71AFE5',
  VAN: '#00843D', VGK: '#B4975A', WPG: '#041E42', WSH: '#C8102E',
};

// a club's colour as light behind its game: several clubs' first colour is a navy that disappears on these pages and one
// is a pale blue that glares, so the shade is held between the two and the hue kept
const LIGHT = new Map<string, string>();
export function clubGlow(abbr: string | null | undefined, hex = (abbr && NHL_COLORS[abbr]) || '#33415C') {
  const had = LIGHT.get(hex);
  if (had) return had;
  const n = parseInt(hex.slice(1), 16), [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  const h = d === 0 ? 0 : 60 * (hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4);
  const out = `hsl(${Math.round(h)} ${Math.round(Math.min(sat, 0.85) * 100)}% ${Math.round(Math.max(0.34, Math.min(0.5, l)) * 100)}%)`;
  LIGHT.set(hex, out);
  return out;
}

// two clubs side by side in one bar or on one card: each in its own colour, except that the second turns pale when the
// two would read as one (Dallas and New England are both navy, Las Vegas and Atlanta's black are both grey)
export function versus(a: string | null | undefined, b: string | null | undefined): [string, string] {
  const one = clubGlow(null, a ?? undefined), two = clubGlow(null, b ?? undefined);
  const read = (c: string) => (/hsl\((\d+) (\d+)%/.exec(c) ?? []).slice(1).map(Number);
  const [h1, s1] = read(one), [h2, s2] = read(two);
  const grey1 = s1 < 18, grey2 = s2 < 18, gap = Math.min(Math.abs(h1 - h2), 360 - Math.abs(h1 - h2));
  return [one, (grey1 && grey2) || (!grey1 && !grey2 && gap < 26) ? '#cbd5e1' : two];
}

// what is written on a club's own colour: white, or the night colour on a pale one (Pittsburgh's gold)
export const onClub = (hex: string | null | undefined) => {
  if (!hex) return '#0b1220';
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 140 ? '#0b1220' : '#fff';
};

export const teamLogo = (abbr: string | null | undefined) =>
  abbr ? `https://assets.nhle.com/logos/nhl/svg/${abbr}_dark.svg` : '';

// how bright a colour is to the eye (WCAG's own measure, 0 to 1): what decides whether words can be read on it, or in it
const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const bright = ([r, g, b]: number[]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const parts = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

// a team's or a club's colour for words on the app's dark cards: the same hue, as strong as it was, made lighter only until
// it reads clearly (4.5 to 1) on the lightest card there is. A deep red, a purple and a royal blue were names in the dark
// (28 December 2026, docs/DEVELOPMENT.md §9.151); a colour that reads as it is stays as it is
const WORDS = new Map<string, string>();
export function readable(hex: string) {
  const had = WORDS.get(hex);
  if (had) return had;
  const own = parts(hex);
  let out = hex;
  if (bright(own) < 0.27) {
    const [r, g, b] = own.map((c) => c / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2;
    const sat = d === 0 ? 0 : Math.min(0.92, d / (1 - Math.abs(2 * l - 1)));
    const h = d === 0 ? 0 : 60 * (hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4);
    const at = (L: number) => [0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return Math.round(255 * (L - sat * Math.min(L, 1 - L) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); });
    let L = l;
    while (L < 1 && bright(at(L)) < 0.27) L += 0.01;
    out = `rgb(${at(Math.min(1, L))})`;
  }
  WORDS.set(hex, out);
  return out;
}

// a member's own bubble in the chat, in their team's colour, and the words on it: deepened until white reads on it, or
// left bright under dark words where deepening it would turn it to mud (yellow, lime, a pale blue)
export function bubble(hex: string | null | undefined) {
  const own = parts(/^#[0-9a-f]{6}$/i.test(hex ?? '') ? hex! : '#2f6fed'), light = bright(own) > 0.3;
  const mix = (to: number, k: number) => `rgb(${own.map((c) => Math.round(c + (to - c) * k))})`;
  if (light) return { ink: '#0b1220', background: `linear-gradient(160deg, ${mix(255, 0.14)}, ${mix(0, 0.06)})` };
  let k = 0;
  while (k < 1 && bright(own.map((c) => c * (1 - k))) > 0.17) k += 0.02;
  return { ink: '#ffffff', background: `linear-gradient(160deg, ${mix(0, k)}, ${mix(0, Math.min(1, k + 0.22))})` };
}

export const STAT_LABELS: Record<string, string> = {
  g: 'G', a: 'A', pts: 'P', pm: '+/-', pim: 'PIM', ppg: 'PPG', ppa: 'PPA', ppp: 'PPP', shg: 'SHG', sha: 'SHA', shp: 'SHP',
  gwg: 'GWG', sog: 'SOG', fow: 'FW', fol: 'FL', hit: 'HIT', blk: 'BLK',
  gs: 'GS', w: 'W', l: 'L', ga: 'GA', sa: 'SA', sv: 'SV', sho: 'SO', otl: 'OTL', gp: 'GP',
};

// one night in a player's log, what matters first and in the same order every night: "1 G · 1 A · +2 · 4 SOG · 8 of 16 FO".
// Points are left out beside the goals and assists that make them, and shots against beside the saves
const NIGHT = ['w', 'l', 'otl', 'sho', 'sv', 'ga', 'g', 'a', 'ppp', 'shp', 'gwg', 'pm', 'sog', 'hit', 'blk', 'pim'];
const ALONE = new Set(['w', 'l', 'otl', 'sho']);
export function gameLine(stats: Record<string, number | null | undefined>): string[] {
  const n = (k: string) => Number(stats[k] ?? 0);
  const out = NIGHT.filter((k) => n(k) !== 0).map((k) => (k === 'pm' ? `${n(k) > 0 ? '+' : '\u2212'}${Math.abs(n(k))}` : ALONE.has(k) ? STAT_LABELS[k] : `${n(k)} ${STAT_LABELS[k]}`));
  if (n('fow') + n('fol') > 0) out.push(`${n('fow')} of ${n('fow') + n('fol')} FO`);
  return out;
}

// every stat the scoring editor offers, in Yahoo's order
export const SCORING_STATS: { skater: [string, string][]; goalie: [string, string][] } = {
  skater: [
    ['g', 'Goals'], ['a', 'Assists'], ['pts', 'Points'], ['pm', 'Plus/Minus'], ['pim', 'Penalty Minutes'],
    ['ppg', 'Powerplay Goals'], ['ppa', 'Powerplay Assists'], ['ppp', 'Powerplay Points'],
    ['shg', 'Shorthanded Goals'], ['sha', 'Shorthanded Assists'], ['shp', 'Shorthanded Points'],
    ['gwg', 'Game-Winning Goals'], ['sog', 'Shots on Goal'], ['fow', 'Faceoffs Won'], ['fol', 'Faceoffs Lost'],
    ['hit', 'Hits'], ['blk', 'Blocks'],
  ],
  goalie: [
    ['gs', 'Games Started'], ['w', 'Wins'], ['l', 'Losses'], ['otl', 'Overtime Losses'], ['ga', 'Goals Against'],
    ['sa', 'Shots Against'], ['sv', 'Saves'], ['sho', 'Shutouts'],
  ],
};

// fantasy points for one stat line under the league's scoring
export function calcFpts(stats: Record<string, number | null | undefined>, weights: Record<string, number>) {
  let t = 0;
  for (const [k, w] of Object.entries(weights)) t += w * Number(stats[k] ?? 0);
  return Math.round(t * 100) / 100;
}

// the list a player is on, in words (the injury report's own codes)
export const INJURY_LIST: Record<string, string> = {
  IR: 'Injured reserve', 'IR-LT': 'Long-term IR', 'IR-NR': 'Non-roster IR', OUT: 'Out', O: 'Out', 'Day-To-Day': 'Day to day', DD: 'Day to day',
};
// days from the league day to the injury report's expected return (negative once it has passed)
export const daysUntil = (d: string) => Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${etToday()}T12:00:00Z`)) / 864e5);
// a draft as someone planning for it says it: tonight's, tomorrow's, or the draft while it is further off or has no date
export const draftOf = (at: string | null | undefined, now = Date.now()): string => {
  if (!at) return 'the draft';
  const day = (t: number) => { const d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000; };
  const n = day(new Date(at).getTime()) - day(now);
  return n === 0 ? 'tonight’s draft' : n === 1 ? 'tomorrow’s draft' : 'the draft';
};
export const inDays = (n: number) => (n <= 0 ? 'the report’s date has passed' : n === 1 ? 'tomorrow' : n < 14 ? `in ${n} days` : `in about ${Math.round(n / 7)} weeks`);
// when he's expected back, for a tooltip or a line: "back ~Oct 27", or null with no date on the report. The date is the
// report's estimate, so it reads as approximate; once it has passed it is "back any day".
export function injuryBack(ret: string | null | undefined) {
  if (!ret) return null;
  return daysUntil(ret) <= 0 ? 'back any day' : `back ~${fmtDate(ret).replace(/^\w+, /, '')}`;
}

// short label + colour for injury/suspension status
export function injuryBadge(status: string | null | undefined) {
  if (!status) return null;
  const s = status.toLowerCase();
  if (s.includes('susp')) return { label: 'SUSP', cls: 'border-orange-700 bg-orange-900/50 text-orange-300' };
  if (s.includes('day')) return { label: 'DTD', cls: 'border-amber-700 bg-amber-900/40 text-amber-300' };
  if (s.includes('reserve') || s === 'ir') return { label: 'IR', cls: 'border-red-800 bg-red-900/50 text-red-300' };
  return { label: 'OUT', cls: 'border-red-800 bg-red-900/50 text-red-300' };
}

// Who to call a seat where only the GM is named (the bank, the book, a bet, the night's race). A seat nobody has taken
// yet carries the GM name "Open seat" (fantasy_start, account_delete), and a new league has several: there the team's
// own name tells them apart (docs/DEVELOPMENT.md §9.127). Where the team's name is already beside it, print gm_name.
type Seat = { name: string; gm_name: string };
export function gmOf(t: Seat): string;
export function gmOf(t: Seat | null | undefined): string | undefined;
export function gmOf(t: Seat | null | undefined) {
  return !t ? undefined : t.gm_name === 'Open seat' ? t.name : t.gm_name;
}
// The line under a member's own name (the sidebar, Profile). A pool's seat goes by the person's name, so the GM name under
// it said the same thing twice: there it says what they are in the pool.
export const seatLine = (t: Seat & { is_commish: boolean }, pool: boolean) =>
  !pool ? `GM ${t.gm_name}` : [t.gm_name !== t.name && t.gm_name, t.is_commish ? 'Host' : 'Member'].filter(Boolean).join(' · ');

// names in a sentence: "Sam", "Sam and Jo", "Sam, Jo and Priya"
export const andList = (names: string[]) => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

// a colour on offer (a pool's, a team's) in a word: said aloud, "#0891b2" is six letters and numbers
const COLOR_WORDS: Record<string, string> = {
  '#c8102e': 'red', '#e11d48': 'crimson', '#ea580c': 'burnt orange', '#f59e0b': 'amber', '#16a34a': 'green', '#0f766e': 'teal',
  '#0891b2': 'cyan', '#1d4ed8': 'blue', '#7c3aed': 'violet', '#db2777': 'pink', '#111827': 'black', '#64748b': 'grey',
  '#fb7185': 'coral', '#38bdf8': 'sky blue', '#f7c548': 'gold', '#34d399': 'mint', '#c4b5fd': 'lavender', '#f97316': 'orange',
};
export const colorWord = (hex: string) => COLOR_WORDS[hex] ?? hex;
