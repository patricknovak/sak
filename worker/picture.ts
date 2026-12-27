// The NFL playoff picture and bracket, drawn as HTML at the edge (15 December 2026) for the marketing site's
// /nfl-playoff-bracket page. People search "NFL playoff picture" and "NFL playoff bracket" all of December and January;
// the page answers with the real thing, in the page's own HTML so a search engine reads it without running a script,
// and puts a pool for the group chat one tap away.
//
// Two states, from the same page:
//   before the field is set   the seeds as the standings stand (nhl-hub's fan-sport-league table, ESPN's playoffSeed):
//                             seven a conference, the 1 seed's bye, the three wild card games if the season ended
//                             today, and the next teams in the hunt
//   once the field is set     the real bracket from the app's own series (competition nfl-post-2026, filed by the feed
//                             on the night the field is set): every round, each game's teams, time and winner
// Pure functions: worker/landing.ts fetches the data and puts the HTML in the page; supabase/tests/nfl-picture.test.mjs
// tests the drawing. Every word that comes from a feed is escaped.

export interface PictureClub {
  name: string; short?: string | null; code?: string | null;
  conf?: string | null; seed?: number | null; w?: number | null; l?: number | null; d?: number | null; note?: string | null;
}
export interface BracketSeries {
  round: number; label?: string | null; short?: string | null; sort?: number | null;
  high_club?: number | null; low_club?: number | null; winner?: number | null; state?: string | null; starts_at?: string | null;
}
export interface BracketClub { id: number; name: string; short?: string | null }

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
// a team is its seed and its name, as on the site's other football pages (25 December 2026): no club's logo is drawn,
// and nothing on the page loads from another company's picture host
const record = (c: PictureClub) => (c.w == null || c.l == null ? '' : `${c.w}-${c.l}${c.d ? `-${c.d}` : ''}`);

const CONFS = ['AFC', 'NFC'] as const;

// the field as it stands: seeds 1 to 7 in each conference, each once; anything else is no picture to draw
export function seedsOf(clubs: PictureClub[]) {
  const out: Record<string, PictureClub[]> = {};
  for (const cf of CONFS) {
    const list = clubs.filter((c) => c.conf === cf && Number.isInteger(c.seed) && (c.seed as number) >= 1).sort((a, b) => (a.seed as number) - (b.seed as number));
    const top = list.slice(0, 7);
    if (top.map((c) => c.seed).join() !== '1,2,3,4,5,6,7') return null;
    out[cf] = list;
  }
  return out;
}

const teamRow = (c: PictureClub, extra = '') => `<li class="pc-team${extra}"><span class="pc-seed">${esc(c.seed)}</span><span class="pc-name">${esc(c.name)}</span><span class="pc-rec">${esc(record(c))}</span>${c.note ? `<span class="pc-note">${esc(c.note)}</span>` : ''}</li>`;
const game = (hi: PictureClub, lo: PictureClub) => `<li class="pc-game"><span class="pc-side"><span class="pc-seed">${esc(lo.seed)}</span><b>${esc(lo.short || lo.name)}</b></span><span class="pc-at">at</span><span class="pc-side"><span class="pc-seed">${esc(hi.seed)}</span><b>${esc(hi.short || hi.name)}</b></span></li>`;

// before the field is set: the picture if the season ended today
// `at` is when the standings were read, never when the page was drawn: the two can be hours apart
export function pictureHtml(clubs: PictureClub[], at: string | null | undefined): string | null {
  const s = seedsOf(clubs);
  if (!s) return null;
  const conf = (cf: string) => {
    const l = s[cf], seed = (n: number) => l[n - 1];
    const hunt = l.slice(7, 10);
    return `<div class="pc-conf">
  <h3 class="display">${cf}</h3>
  <p class="pc-bye"><span class="pc-seed">1</span><span><b>${esc(seed(1).name)}</b> hold the 1 seed and the only bye</span></p>
  <div class="label">Wild card games if the season ended today</div>
  <ul class="pc-games">${game(seed(2), seed(7))}${game(seed(3), seed(6))}${game(seed(4), seed(5))}</ul>
  <div class="label">The seven seeds</div>
  <ol class="pc-seeds">${l.slice(0, 7).map((c) => teamRow(c)).join('')}</ol>${hunt.length ? `
  <div class="label">In the hunt</div>
  <ol class="pc-seeds pc-hunt">${hunt.map((c) => teamRow(c, ' out')).join('')}</ol>` : ''}
</div>`;
  };
  return `<p class="pc-asof">${Number.isFinite(Date.parse(at ?? '')) ? `The standings as of ${esc(sheetWhen(at!))}.` : 'The standings as we last read them.'} The seeds move every week until the last Sunday of the season.</p>
<div class="pc-grid">${CONFS.map(conf).join('')}</div>`;
}

const ET = (iso: string) => new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET';

// once the field is set: the real bracket, round by round
export function bracketHtml(series: BracketSeries[], clubs: BracketClub[], seeds: Map<string, number> = new Map()): string | null {
  const named = series.filter((x) => x.high_club && x.low_club);
  if (!named.length) return null;
  const byId = new Map(clubs.map((c) => [c.id, c]));
  const rounds = [...new Set(series.map((x) => x.round))].sort((a, b) => a - b);
  const side = (id: number | null | undefined, x: BracketSeries) => {
    const c = id ? byId.get(id) : undefined;
    if (!c) return '<span class="pc-side tbd">To be decided</span>';
    const sd = seeds.get(c.name);
    const won = x.winner != null && x.winner === id, lost = x.winner != null && x.winner !== id;
    return `<span class="pc-side${won ? ' won' : lost ? ' lost' : ''}">${sd ? `<span class="pc-seed">${sd}</span>` : ''}<b>${esc(c.short || c.name)}</b></span>`;
  };
  const roundHtml = (r: number) => {
    const list = series.filter((x) => x.round === r).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
    const title = (list[0]?.label ?? `Round ${r}`).replace(/^(AFC|NFC)\s+/i, '');
    return `<div class="pc-round"><div class="label">${esc(title)}</div><ul class="pc-games">${list.map((x) => `<li class="pc-game${x.state === 'live' ? ' live' : ''}">${side(x.low_club, x)}<span class="pc-at">${x.state === 'final' ? 'final' : x.state === 'live' ? 'live' : 'at'}</span>${side(x.high_club, x)}${x.starts_at && x.state !== 'final' ? `<span class="pc-when">${esc(ET(x.starts_at))}</span>` : ''}</li>`).join('')}</ul></div>`;
  };
  return `<p class="pc-asof">The field is set. The bracket fills in as each game ends.</p>
<div class="pc-rounds">${rounds.map(roundHtml).join('')}</div>`;
}

// ───────────── the printable bracket with the teams on it (27 December 2026) ─────────────
// /printable-nfl-playoff-bracket prints blank, or with the fourteen teams beside their seeds. A sheet of paper can't be
// corrected once it is on a wall, so this answers only when it can vouch for every line, and null (the blank sheet)
// otherwise:
//   projected   until the regular season is over: the seeds in the standings, the time they were read printed with them.
//               Standings read more than twelve hours ago are too old to hand anyone.
//   set         the six wild card games are filed with both teams, and the seeds, read after the season ended, agree
//               with every one of them (2 v 7, 3 v 6, 4 v 5, in the right conference; the 1 seeds in no wild card game)
// Between the last game and the games being filed there is no sheet with teams: the seeds are not confirmed yet.
export interface SheetField { state: 'projected' | 'set'; teams: Record<'AFC' | 'NFC', string[]>; at: string }
const SEASON_OVER = Date.parse('2027-01-11T05:00:00Z');   // midnight Eastern after the last regular-season Sunday
const SEEDS_FINAL = Date.parse('2027-01-11T03:00:00Z');   // seeds read before the last game's end can't be the final ones
const TOO_OLD = 12 * 3_600_000;

export function sheetField(clubs: PictureClub[], at: string | null | undefined, series: BracketSeries[], named: BracketClub[], now = Date.now()): SheetField | null {
  const read = Date.parse(at ?? ''), s = seedsOf(clubs);
  if (!s || !Number.isFinite(read)) return null;
  const top = { AFC: s.AFC.slice(0, 7), NFC: s.NFC.slice(0, 7) };
  const names = [...top.AFC, ...top.NFC].map((c) => c.name);
  if (names.some((n) => !n) || new Set(names).size !== 14) return null;
  const field = (state: SheetField['state']): SheetField => ({ state, at: new Date(read).toISOString(),
    teams: { AFC: top.AFC.map((c) => c.short || c.name), NFC: top.NFC.map((c) => c.short || c.name) } });
  const wild = series.filter((x) => x.round === 1 && x.high_club && x.low_club);
  if (!wild.length) return now < SEASON_OVER && now - read <= TOO_OLD ? field('projected') : null;
  if (wild.length !== 6 || read < SEEDS_FINAL) return null;
  const byId = new Map(named.map((c) => [c.id, c.name]));
  const place = new Map(CONFS.flatMap((cf) => top[cf].map((c) => [c.name, { cf, seed: c.seed as number }] as const)));
  const games = new Set<string>();
  for (const x of wild) {
    const hi = place.get(byId.get(x.high_club!) ?? ''), lo = place.get(byId.get(x.low_club!) ?? '');
    if (!hi || !lo || hi.cf !== lo.cf || hi.seed + lo.seed !== 9 || hi.seed > lo.seed || hi.seed === 1) return null;
    games.add(`${hi.cf}${hi.seed}`);
  }
  return games.size === 6 ? field('set') : null;
}

// the marketing pages' own way of writing a date: Sunday 27 December 2026, 10:56 am
const part = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', ...o }).format(new Date(iso));
const sheetWhen = (iso: string) => `${part(iso, { weekday: 'long' })} ${part(iso, { day: 'numeric' })} ${part(iso, { month: 'long' })} ${part(iso, { year: 'numeric' })}, ${part(iso, { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, ' ').toLowerCase()} Eastern`;
// the words that go with it: the line printed on the sheet, the button, and the line beside the buttons on the page
export function sheetWords(f: SheetField) {
  return f.state === 'set'
    ? { note: '<b>The field is set.</b> These are the 14 teams.', teams: 'With the teams', page: 'The field is set, so the 14 teams are filled in. Would you rather write them in yourself? Choose Blank.' }
    : { note: `<b>If the season ended today.</b> Not the final field. These are the seeds as of ${esc(sheetWhen(f.at))}. The real field is set on the night of Sunday 10 January 2027.`,
        teams: 'If the season ended today', page: 'The field is set on the night of Sunday 10 January. Until then the teams are only the seeds as they stand, and the sheet says so, with the date.' };
}
