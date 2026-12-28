// The service worker's push handler (public/sw.js): an alert is shown, and where the push carries the unread count the
// installed app's icon gets it (docs/DEVELOPMENT.md §9.109). Run against a stand-in for the worker's `self`.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const code = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
function worker(nav) {
  const on = {}, calls = [], shown = [];
  const self = {
    addEventListener: (name, f) => { on[name] = f; },
    skipWaiting: () => {}, clients: { claim: () => {} },
    registration: { showNotification: (title, o) => { calls.push(['show', title, o.body, o.actions.length]); shown.push(o); return Promise.resolve(); } },
    navigator: nav === undefined ? { setAppBadge: (n) => { calls.push(['badge', n]); return Promise.resolve(); }, clearAppBadge: () => { calls.push(['clear']); return Promise.resolve(); } } : nav,
  };
  new Function('self', code)(self);
  const push = async (data) => { const waits = []; on.push({ data: { json: () => data, text: () => JSON.stringify(data) }, waitUntil: (p) => waits.push(p) }); await Promise.all(waits); };
  return { push, calls, shown };
}

let w = worker();
await w.push({ title: 'Trade offer', body: 'Sam sent you an offer', badge: 3, actions: [{ action: 'open', title: 'See it', url: './#/trades' }] });
assert.deepEqual(w.calls, [['badge', 3], ['show', 'Trade offer', 'Sam sent you an offer', 1]]);
w = worker();
await w.push({ title: 'All read', body: '', badge: 0 });
assert.deepEqual(w.calls.map((c) => c[0]), ['clear', 'show']);
// no count in the message (an older push function, a count that couldn't be read): the icon keeps what it showed
w = worker();
await w.push({ title: 'Injury', body: 'Northwind is out' });
assert.deepEqual(w.calls.map((c) => c[0]), ['show']);
// a browser with no Badging API, and one whose call is refused: the alert still shows
w = worker({});
await w.push({ title: 'Injury', body: 'x', badge: 2 });
assert.deepEqual(w.calls.map((c) => c[0]), ['show']);
const calls = [];
w = worker({ setAppBadge: () => { calls.push('tried'); return Promise.reject(new Error('no')); }, clearAppBadge: () => Promise.resolve() });
await w.push({ title: 'Injury', body: 'x', badge: 2 });
assert.deepEqual([calls, w.calls.map((c) => c[0])], [['tried'], ['show']]);
// the picture on an alert: the Super Pools mark, or the crest the push function names; every file it can name is there
w = worker();
await w.push({ title: 'A pool', body: 'x' });
await w.push({ title: 'SAK Superleague', body: 'x', icon: './icon-192.png' });
await w.push({});
assert.deepEqual(w.shown.map((o) => o.icon), ['./app-192.png', './icon-192.png', './app-192.png']);
assert.equal(w.calls.at(-1)[1], 'Super Pools');
for (const o of w.shown) for (const f of [o.icon, o.badge]) assert.ok(existsSync(new URL(`../../public/${f}`, import.meta.url)), f);
console.log('sw-badge: ok');
