// The service worker's push handler (public/sw.js): an alert is shown, and where the push carries the unread count the
// installed app's icon gets it (docs/DEVELOPMENT.md §9.109). Run against a stand-in for the worker's `self`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
function worker(nav) {
  const on = {}, calls = [];
  const self = {
    addEventListener: (name, f) => { on[name] = f; },
    skipWaiting: () => {}, clients: { claim: () => {} },
    registration: { showNotification: (title, o) => { calls.push(['show', title, o.body, o.actions.length]); return Promise.resolve(); } },
    navigator: nav === undefined ? { setAppBadge: (n) => { calls.push(['badge', n]); return Promise.resolve(); }, clearAppBadge: () => { calls.push(['clear']); return Promise.resolve(); } } : nav,
  };
  new Function('self', code)(self);
  const push = async (data) => { const waits = []; on.push({ data: { json: () => data, text: () => JSON.stringify(data) }, waitUntil: (p) => waits.push(p) }); await Promise.all(waits); };
  return { push, calls };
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
console.log('sw-badge: ok');
