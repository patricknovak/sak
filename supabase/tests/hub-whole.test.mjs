// What each of the sports feed's answers can't be drawn without (src/lib/hubWhole.ts, docs/DEVELOPMENT.md §9.178): an
// answer that lacks it is a read that failed, where it used to take the whole screen down.
//   node --experimental-strip-types supabase/tests/hub-whole.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NEEDS, whole } from '../../src/lib/hubWhole.ts';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
// the smallest answer a rule takes: every list empty, every part with nothing in it but what is asked of it
const least = (n) => ({ ...Object.fromEntries((n.lists ?? []).map((k) => [k, []])), ...Object.fromEntries((n.parts ?? []).map((k) => [k, n.within?.[k] ? least(n.within[k]) : {}])) });
const without = (d, k) => { const { [k]: _, ...rest } = d; return rest; };
const NOTHING = [undefined, null, '', 'down', 0, 12, false, true];

assert.deepEqual(Object.keys(NEEDS).sort(), ['fan', 'fan-history', 'fan-league', 'fan-office', 'fan-sport', 'fan-sport-history', 'fan-sport-league', 'leaders', 'schedule', 'standings', 'team'],
  'the tasks that have a rule: a new one is added here with its page');

for (const [task, n] of Object.entries(NEEDS)) {
  const full = least(n);
  assert.equal(whole(task, full), true, `${task}: an answer with every part, even with nothing in them, is whole`);
  assert.equal(whole(task, { ...full, ttl: 5000, refreshing: true, stale: true, more: [1] }), true, `${task}: and what else it carries doesn't matter`);
  // the made-up league's feed, and anything else with nothing in it
  for (const none of [{}, [], [full], ...NOTHING]) assert.equal(whole(task, none), false, `${task}: ${JSON.stringify(none) ?? 'undefined'} is not an answer`);
  assert.ok((n.lists ?? []).length + (n.parts ?? []).length > 0, `${task}: a rule names something`);
  for (const k of n.lists ?? []) {
    assert.equal(whole(task, without(full, k)), false, `${task}: without ${k}`);
    for (const wrong of [null, {}, 'x', 3]) assert.equal(whole(task, { ...full, [k]: wrong }), false, `${task}: ${k} as ${JSON.stringify(wrong)} is not a list`);
  }
  for (const k of n.parts ?? []) {
    assert.equal(whole(task, without(full, k)), false, `${task}: without ${k}`);
    for (const wrong of [null, [], 'x', 3]) assert.equal(whole(task, { ...full, [k]: wrong }), false, `${task}: ${k} as ${JSON.stringify(wrong)} is not a part`);
  }
  for (const [k, inner] of Object.entries(n.within ?? {})) {
    assert.ok((n.parts ?? []).includes(k), `${task}: what is asked within ${k} is asked of a part that is asked for`);
    for (const j of [...(inner.lists ?? []), ...(inner.parts ?? [])]) assert.equal(whole(task, { ...full, [k]: without(full[k], j) }), false, `${task}: ${k} without ${j}`);
  }
}

// a task with no rule passes as it came, since its readers guard for themselves; nothing at all is never an answer
for (const task of ['scores', 'news', 'game', 'lines', 'sport-scores', 'anything']) {
  for (const d of [{}, { games: [] }, { items: null }, []]) assert.equal(whole(task, d), true, `${task}: ${JSON.stringify(d)}`);
  for (const d of [null, undefined]) assert.equal(whole(task, d), false, `${task}: nothing at all`);
}

// ---- held to the feed: a rule never asks for what the function doesn't build, or the page could never be read at all
const hub = read('supabase/functions/nhl-hub/index.ts');
const BUILT_BY = { standings: 'standings', schedule: 'schedule', leaders: 'leaders', team: 'club', fan: 'fanBuild', 'fan-history': 'historyBuild', 'fan-office': 'officeBuild', 'fan-league': 'fanLeagueBuild',
  'fan-sport-league': 'fanSportLeagueBuild', 'fan-sport': 'fanSportClubBuild', 'fan-sport-history': 'fanSportHistoryBuild' };
const builder = (name) => {
  const at = hub.indexOf(`\nasync function ${name}(`);
  assert.ok(at >= 0, `nhl-hub has ${name}()`);
  const end = hub.indexOf('\n}\n', at);
  return hub.slice(at, end);
};
// a name in an object the function makes: `rows: ...`, or `clubs,` where the value has the name already
const named = (text, k) => new RegExp(`(?:^|[{,\\s])${k}\\s*[:,}]`).test(text);
assert.equal(named('return { asOf, rows: [] }', 'rows') && named('{ clubs, stats, games }', 'stats') && named('{ a, news }', 'news'), true);
assert.equal(named('{ skatersPrev: [] }', 'skaters') || named('{ leagueGoalies }', 'goalies') || named('const rows = []', 'rows'), false, 'the measure tells a name from one that starts or ends like it');
for (const [task, n] of Object.entries(NEEDS)) {
  const text = builder(BUILT_BY[task]), answer = text.slice(text.lastIndexOf('\n  return {'));
  assert.ok(answer.startsWith('\n  return {'), `${task}: ${BUILT_BY[task]}() ends on the answer it builds`);
  for (const k of [...(n.lists ?? []), ...(n.parts ?? [])]) assert.ok(named(answer, k), `${task}: the feed's answer has ${k}`);
  for (const inner of Object.values(n.within ?? {})) for (const k of [...(inner.lists ?? []), ...(inner.parts ?? [])]) assert.ok(named(text, k), `${task}: the feed builds ${k}`);
}

// ---- held at both doors: fresh from the feed, and from the copies the phone keeps
const door = read('src/lib/nhlhub.ts');
assert.match(door, /r\?\.ok && body && !body\.error && whole\(task, body\)/, 'the edge’s answer is asked whether it is whole, and the function is asked when it isn’t');
assert.match(door, /if \(!whole\(task, data\)\) throw new Error\(NOT_WHOLE\);\s+return withoutPhotos\(data as T\);/, 'the function’s answer is whole or the read failed');
const keep = read('src/lib/hubKeep.ts');
assert.match(keep, /const had = \(\) => \{ const d = mem\.get\(id\)\?\.body; return whole\(task, d\) \? \(d as T\) : null; \};/, 'the copy in hand is shown only whole');
assert.equal((keep.match(/mem\.get\(id\)/g) ?? []).length, 1, 'and nothing else reads it past that rule');
assert.match(keep, /keptCopy<T>\(id\)\.then\(\(d\) => \{ if \(live && !fresh && whole\(task, d\)\)/, 'the copy kept between visits too');
// what was lost stays lost, and said, until an answer lands, so the wait between asks grows (src/lib/waiting.ts)
assert.match(keep, /failed: s\.id === id && s\.failed, lost: s\.id === id && !!s\.lost \}\)\)/);

// ---- held to the pages: every answer read through the kept copies has a rule, or is one whose readers guard for themselves
const GUARDED = ['scores', 'news']; // `games ?? []`, `items ?? []`
const pages = ['src/pages/NHL.tsx', 'src/pages/FanZone.tsx', 'src/pages/FansIndex.tsx', 'src/components/NhlMore.tsx', 'src/components/NhlTop.tsx', 'src/components/HomeCards.tsx', 'src/components/LiveNight.tsx', 'src/components/fan/SportBits.tsx'].map(read).join('\n');
const asked = [...new Set([...pages.matchAll(/use(?:Kept)?Hub<[^(]*>\('([\w-]+)'/g)].map((m) => m[1]))].sort();
assert.deepEqual(asked, [...Object.keys(NEEDS), ...GUARDED].sort(), 'a new answer read through useKeptHub gets its rule in hubWhole.ts, or joins the guarded ones here');
// and nobody reads the kept copies from a file this test doesn't know
const SRC = new URL('../../src/', import.meta.url);
const { readdirSync } = await import('node:fs');
const files = (dir) => readdirSync(new URL(dir, SRC), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}${e.name}/`) : /\.tsx?$/.test(e.name) ? [`${dir}${e.name}`] : []));
const readers = files('').filter((f) => f !== 'lib/hubKeep.ts' && /useKeptHub[<(]/.test(read(`src/${f}`))).sort();
assert.deepEqual(readers, ['components/HomeCards.tsx', 'components/LiveNight.tsx', 'components/NhlMore.tsx', 'components/NhlTop.tsx', 'components/fan/SportBits.tsx', 'pages/FanZone.tsx', 'pages/FansIndex.tsx', 'pages/NHL.tsx']);
// the guarded ones do guard
for (const [file, guard] of [['src/pages/NHL.tsx', 'night.data.games ?? []'], ['src/components/NhlTop.tsx', 'feedToday.games ?? []'], ['src/components/HomeCards.tsx', 'from.data.games ?? []'], ['src/components/LiveNight.tsx', 'feed.data.games ?? []'],
  ['src/components/NhlTop.tsx', 'stories.data.items ?? []'], ['src/components/NhlMore.tsx', 'stories.data.items ?? NO_STORIES'], ['src/components/HomeCards.tsx', '.data?.items']]) assert.ok(read(file).includes(guard), `${file}: ${guard}`);

console.log('hub answers: one without its numbers is a read that failed, never a page taken down');
