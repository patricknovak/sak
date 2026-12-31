// What keeps a page quick as it opens (28 December 2026, docs/DEVELOPMENT.md §9.152 and §9.153): a date's format is built
// once and still says what a fresh one would, on the clock the phone is on now; the league day turns when it did; long
// work done in short pieces comes to the same answer and stops when nobody wants it; and an address leads to its own page.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { mock } from 'node:test';
import { dated, etCalendarToday, etDate, etToday, fmtDate, fmtDateTime, fmtMoney, fmtPts, fmtTime, setLeagueDayHold } from '../../src/lib/format.ts';
import { inOneGo, inSlices } from '../../src/lib/slices.ts';
import { openedAt } from '../../src/lib/pagePaths.ts';

// ───────── dates and numbers ─────────
const zone = process.env.TZ;
const moments = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2026, 9, 3, 23, 5) + i * 5.37 * 86_400_000).toISOString());
// the same formats all the way through, as an app left open on a phone that flies: each time zone's own time is told
for (const tz of ['America/Vancouver', 'America/Toronto', 'Asia/Kolkata', 'America/Vancouver']) {
  process.env.TZ = tz;
  for (const iso of moments) {
    assert.equal(fmtTime(iso), new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }), `${tz} ${iso}`);
    assert.equal(fmtDateTime(iso), new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), `${tz} ${iso}`);
    assert.equal(fmtDate(iso.slice(0, 10)), new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }), `${tz} ${iso}`);
    // the league's own day doesn't move with the reader
    assert.equal(etDate(new Date(iso)), new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)));
  }
}
if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
assert.equal(dated({ month: 'short' })(new Date('not a date')), 'Invalid Date', 'a date that isn’t one says so, as the browser’s own does, and never throws');
for (const v of [0, 1, -3.25, 12.345, 1294.6, 1234567.891]) {
  assert.equal(fmtPts(v), v.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  assert.equal(fmtPts(v, 2), v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
}
assert.deepEqual([fmtPts(-0.4, 0), fmtPts(-0.04), fmtPts(-0), fmtPts(-2, 0)], ['0', '0.0', '0.0', (-2).toLocaleString()]);   // nothing wears no minus
assert.equal(fmtMoney(1200), '$' + (1200).toLocaleString());
assert.equal(fmtMoney(-0.001), '$0');
assert.equal(fmtMoney(12.5), '$' + (12.5).toLocaleString(undefined, { minimumFractionDigits: 2 }));

// the day is worked out once a minute: it turns at midnight Eastern to the second, and a night still going holds it to six
const at = (iso) => mock.timers.setTime(new Date(iso).getTime());
mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-28T04:59:58Z') });
assert.equal(etCalendarToday(), '2026-12-27');
at('2026-12-28T04:59:59.999Z'); assert.equal(etToday(), '2026-12-27');
at('2026-12-28T05:00:00Z'); assert.equal(etToday(), '2026-12-28', 'midnight Eastern, two seconds on');
setLeagueDayHold('2026-12-27');
assert.equal(etToday(), '2026-12-27', 'a game still going holds the league day, at once');
at('2026-12-28T10:59:59Z'); assert.equal(etToday(), '2026-12-27');
at('2026-12-28T11:00:00Z'); assert.equal(etToday(), '2026-12-28', 'six in the morning lets it go whatever the feed says');
at('2026-12-28T08:00:00Z'); setLeagueDayHold(null);
assert.equal(etToday(), '2026-12-28');
mock.timers.reset();

// ───────── long work ─────────
let done = 0;
function* work(parts) { let sum = 0; for (let i = 0; i < parts; i++) { const until = performance.now() + 1; while (performance.now() < until); sum += i; done++; yield; } return sum; }
let drawn = 0;
const painting = setInterval(() => { drawn++; }, 0);
assert.equal(await inSlices(work(40)), 780);
assert.ok(drawn >= 3, `the page draws in between (${drawn} times in 40 ms of work)`);
clearInterval(painting);
assert.equal(inOneGo(work(40)), 780, 'the same answer without a pause');
done = 0;
assert.equal(await inSlices(work(1000), () => done >= 25), undefined, 'left for another page: no answer');
assert.ok(done < 40, `and the work stops there (${done} parts of 1000)`);

// ───────── addresses ─────────
const PAGES = [...readFileSync(new URL('../../src/lib/pages.tsx', import.meta.url), 'utf8').matchAll(/export const (\w+) = page\('([^']+)', .*?(?:, '(fantasy|predict)')?\);$/gm)]
  .map(([, name, path, kind]) => ({ name, at: path, kind }));
assert.ok(PAGES.length > 45, `${PAGES.length} pages`);
const opens = (path, kind) => openedAt(PAGES, path, kind).map((p) => p.name).sort();
assert.deepEqual(opens('/', 'fantasy'), ['Home']);
assert.deepEqual(opens('/', 'predict'), ['PoolHome']);
assert.deepEqual(opens('/?welcome=1', 'predict'), ['PoolHome']);
assert.deepEqual(opens('/fans'), ['FansIndex']);
assert.deepEqual(opens('/fans/about'), ['FansAbout']);
assert.deepEqual(opens('/fans/nfl/KC/outlook'), ['FanPulse', 'FanZone', 'SportFanZone']);
assert.deepEqual(opens('/draft?t=keepers', 'fantasy'), ['DraftCentre']);
assert.deepEqual(opens('/draft/tv', 'fantasy'), ['DraftTV']);
assert.deepEqual(opens('/player/8478402', 'fantasy'), ['PlayerPage']);
assert.deepEqual(opens('/players', 'fantasy'), ['Players'], 'an address that only starts the same is another page');
assert.deepEqual(opens('/team/4', 'fantasy'), ['MyTeam']);
assert.deepEqual(opens('/nowhere'), []);
// every route the app has is one of these pages, and its address leads to it: a page left off the list would open on a
// spinner the first time, and nothing else would say so
const MAIN = readFileSync(new URL('../../src/main.tsx', import.meta.url), 'utf8');
const names = new Set(PAGES.map((p) => p.name));
let routes = 0;
for (const [, path, element] of MAIN.matchAll(/<Route path="([^"]+)" element=\{(.+)\} \/>/g)) {
  const drawnThere = [...element.matchAll(/<(\w+)/g)].map((m) => m[1]).filter((n) => !['Navigate', 'PageOf', 'Reopen', 'TeamOf'].includes(n));
  for (const name of drawnThere) {
    assert.ok(names.has(name), `${name} (${path}) is in src/lib/pages.tsx`);
    assert.ok(openedAt(PAGES, path.replace(/:\w+/g, 'x')).some((p) => p.name === name), `${path} leads to ${name}`);
    routes++;
  }
}
assert.ok(routes > 45, `${routes} routes read`);
// and nothing goes back to React's own `lazy`, whose spinner is held a third of a second however soon the file comes
for (const file of ['src/main.tsx', 'src/lib/pages.tsx', 'src/pages/PublicFans.tsx', 'src/pages/MyTeam.tsx', 'src/pages/DraftCentre.tsx', 'src/components/Layout.tsx'])
  assert.ok(!/\blazy\(|<Suspense/.test(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')), `${file} uses part, not lazy`);

// ───────── a page in one piece: the cards that ask for themselves (§9.192) ─────────
// A card that draws nothing until it has an answer holds its page until then. The journeys watch the ones their accounts
// have; this holds the rest (nobody blocked, no passkeys, no lock on the phone) to the same rule, and the page to waiting
const src = (file) => readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8');
for (const card of ['PushCard', 'AlertKinds', 'BlockedCard', 'LeavePool', 'DeleteAccount', 'Passkeys', 'AppLock', 'AddToCalendar'])
  assert.match(src(`components/${card}.tsx`), /\n  useHolding\(/, `${card} holds the page it stands on until it knows what it will draw`);
assert.match(src('pages/Profile.tsx'), /<Held until=\{whole\}>/, 'the Profile page waits for what it reads itself');
// off is known with nothing asked, so the offer is drawn with the page
assert.match(src('components/PushCard.tsx'), /const on = asked \?\? pushOffAtOnce\(\);\n  useHolding\(on === null\);/);
assert.match(src('lib/push.ts'), /export const pushOffAtOnce = \(\): false \| null => \{\n  if \(!pushSupported\(\)\) return false;\n  if \(isNativeApp\(\)\) return nativePushToken\(\) \? null : false;\n  return Notification\.permission === 'granted' \? null : false;\n\};/);
// ───────── what a page keeps is kept under a name of its own (§9.193) ─────────
// `useKept` and `useLast` hand a page back what was last put under its name, whatever shape that has. Two centres kept
// theirs as `event:<id>` until 31 December 2026: a season in rounds without the series its postseason has, and the NFL's
// season is the one competition named as its sport is, so the series centre could open on the season's and fall over on a
// list it didn't have, every time, since a page that falls over as it is drawn never reads again. A name with something
// written into it (`event:${id}`) is the same name as any other that differs only in what is written in
const keptAs = new Map();
const sources = (dir) => readdirSync(new URL(dir, import.meta.url), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(`${dir}${e.name}/`) : /\.tsx?$/.test(e.name) ? [`${dir}${e.name}`] : []));
for (const file of sources('../../src/')) {
  const text = readFileSync(new URL(file, import.meta.url), 'utf8');
  // the type a call is given may hold brackets and arrows of its own, so it is stepped over, not matched
  for (const m of text.matchAll(/\b(useKept|useLast)\s*(<|\()/g)) {
    let at = m.index + m[0].length;
    if (m[2] === '<') { for (let deep = 1; deep && at < text.length; at++) { const c = text[at]; if (c === '<') deep++; else if (c === '>' && text[at - 1] !== '=') deep--; } at = text.indexOf('(', at) + 1; }
    const name = /^\s*(`[^`]*`|'[^']*')/.exec(text.slice(at))?.[1];
    if (!name) continue; // the hooks themselves, and a name handed in by the part that owns it
    const as = `${m[1]} ${name.slice(1, -1).replace(/\$\{[^}]*\}/g, '*')}`;
    keptAs.set(as, [...(keptAs.get(as) ?? []), file.replace('../../', '')]);
  }
}
assert.ok(keptAs.size > 90, `${keptAs.size} keptAs read`);
for (const [as, files] of keptAs) assert.equal(files.length, 1, `${as} is kept in ${files.length} places (${files.join(', ')}): each needs a name of its own`);
assert.ok(keptAs.has('useKept rounds:*') && keptAs.has('useKept series:*'), 'the two centres keep theirs apart');
// and the league the store itself keeps is opened on as it was written, by whichever release wrote it. Something added to
// it or changed in it comes with a new KEEP_V (src/lib/keep.ts: older copies are then passed over, and the first open
// after that release waits for the server once), or, where every reader takes it as maybe not there (`dayPoints?`), with
// only the line below changed to match. Either way it is decided, not forgotten
const keptLeague = /interface KeptLeague \{\n([\s\S]*?)\n\}/.exec(src('lib/store.tsx'))?.[1].replace(/\s+/g, ' ').trim();
assert.equal(`KEEP_V ${/export const KEEP_V = (\d+);/.exec(src('lib/keep.ts'))?.[1]}: ${keptLeague}`,
  'KEEP_V 1: league: League; brand: Brand; kind: Kind; sport: SportConfig; allTeams: Team[]; players: Map<number, Player>; rosters: Roster[]; '
  + 'picks: DraftPick[]; draft: DraftState | null; standings: Standing[]; playoffs: Standing[]; cup: Standing[]; '
  + 'season: Map<number, PlayerSeason>; windows: Map<number, Record<string, PlayerWindow>>; games: Game[]; notifications: Notification[]; '
  + 'dayPoints?: { day: string; pts: Map<number, DayPoint> };',
  'what the store keeps of a league changed: a device opens on the copy an older release wrote, so raise KEEP_V in src/lib/keep.ts '
  + '(or, for a part every reader takes as maybe missing, leave it) and write the new shape here');

console.log('quick pages tests passed');
