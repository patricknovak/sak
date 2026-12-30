// Press and hold the app's icon: the places this member has, and no other (src/lib/iconActions.ts, docs/DEVELOPMENT.md §9.172)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { iconActions } from '../../src/lib/iconActions.ts';
import { symbolFor } from '../../src/lib/symbols.ts';

const league = (kind, more = {}) => ({ league_id: 1, slug: 'x', name: 'X', kind, status: 'active', role: 'gm', ...more });
const titles = (mine) => iconActions(mine).map((a) => a.title);
assert.deepEqual(titles([league('fantasy')]), ['My lineup', 'Live scores', 'Chat', 'My pools']);
assert.deepEqual(titles([league('predict'), league('fantasy')]), ['My lineup', 'Live scores', 'Chat', 'My pools'], 'a GM who is in a pool too keeps the lineup');
assert.deepEqual(titles([league('predict'), league('predict', { role: 'commish' })]), ['My picks', 'The table', 'Chat', 'My pools'], 'nobody in pools only is offered a lineup');
assert.deepEqual(titles([league('fantasy', { role: 'spectator' })]), ['Live scores', 'Standings', 'Chat', 'My pools'], 'nor is somebody who only watches');
assert.deepEqual(titles([]), ['Start a pool', 'Fan zones']);

const file = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const pages = file('src/lib/pages.tsx'), android = file('android/app/src/main/java/com/superpoolsai/app/GlancePlugin.java');
const all = [[league('fantasy')], [league('predict')], [league('fantasy', { role: 'spectator' })], []].flatMap(iconActions);
for (const a of all) {
  assert.ok(pages.includes(`page('${a.route}'`), `${a.title} opens a page there is: ${a.route}`);
  assert.ok(a.title.length <= 14 && a.sub.length <= 36, `${a.title} fits the phone's own menu`);
  assert.ok(a.id === 'pools' || android.includes(`case "${a.id}"`), `Android has a picture for ${a.id}`);
}
// one list for everybody is what this took the place of: a phone puts such a list ahead of the member's own
assert.ok(!file('ios/App/App/Info.plist').includes('UIApplicationShortcutItems'));
assert.ok(!file('android/app/src/main/AndroidManifest.xml').includes('android.app.shortcuts'));

// an iPad's menu bar (§9.173): every page in the dock and in More has a picture of its own there
const listed = [...new Set([...file('src/components/Layout.tsx').matchAll(/\bto: ['`](\/[^'`]*)['`]/g)].map((m) => m[1]))];
assert.ok(listed.length > 25, 'the lists were found');
for (const to of listed) assert.notEqual(symbolFor(to), 'square.grid.2x2', `${to} has a picture in src/lib/symbols.ts`);
console.log('icon action tests passed');
