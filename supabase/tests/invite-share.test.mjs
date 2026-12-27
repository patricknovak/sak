// Invite share growth: ?src=share on invite links, share-after-create flag, join_group carries src.
import assert from 'node:assert/strict';
import { inAppName, properBrowser } from '../../src/lib/inApp.ts';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  __testResetAnalytics,
  __testSetGaId,
  initAnalytics,
  readSrcParam,
  setAnalyticsConsent,
  trackJoinGroup,
} from '../../src/lib/analytics.ts';
import {
  consumeShareAfterCreate,
  inviteLinkWithSrc,
  markShareAfterCreate,
} from '../../src/lib/inviteShare.ts';
import { COMING, comingFor, comingOnLink } from '../../src/lib/comingEvents.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

function isArguments(v) {
  return Object.prototype.toString.call(v) === '[object Arguments]';
}

function installDom({ hash = '#/', hostname = 'app.superpoolsai.com' } = {}) {
  const store = new Map();
  const session = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
    get length() { return store.size; },
    key: (i) => [...store.keys()][i] ?? null,
  };
  globalThis.sessionStorage = {
    getItem: (k) => (session.has(k) ? session.get(k) : null),
    setItem: (k, v) => session.set(k, String(v)),
    removeItem: (k) => session.delete(k),
    clear: () => session.clear(),
  };
  globalThis.window = globalThis;
  globalThis.document = {
    title: 'Super Pools',
    head: { appendChild() {} },
    getElementById: () => null,
    createElement: () => ({ async: false, src: '', id: '' }),
  };
  globalThis.dataLayer = [];
  Object.defineProperty(globalThis, 'location', {
    configurable: true,
    value: {
      hostname,
      origin: `https://${hostname}`,
      pathname: '/',
      search: '',
      hash,
      href: `https://${hostname}/${hash}`,
    },
  });
}

{
  assert.equal(inviteLinkWithSrc('abcd', { hostname: 'app.superpoolsai.com' }), 'https://app.superpoolsai.com/j/abcd');
  assert.equal(inviteLinkWithSrc('abcd', { hostname: 'app.superpoolsai.com', src: 'share' }), 'https://app.superpoolsai.com/j/abcd?src=share');
  assert.match(
    inviteLinkWithSrc('xyz9', { hostname: 'localhost', origin: 'http://localhost:5173', pathname: '/', src: 'share' }),
    /#\/join\/xyz9\?src=share$/,
  );
}

{
  // Flag helpers remain for tests; InviteCard no longer auto-shares on mount.
  installDom();
  markShareAfterCreate();
  assert.equal(consumeShareAfterCreate(), true);
  assert.equal(consumeShareAfterCreate(), false, 'flag is one-shot');
}

{
  __testResetAnalytics();
  installDom({ hash: '#/join/abcd?src=share' });
  __testSetGaId('G-TESTID');
  initAnalytics();
  setAnalyticsConsent(true);
  assert.equal(readSrcParam(), 'share');
  trackJoinGroup({ id: 42, src: readSrcParam() });
  const joins = (window.dataLayer || []).filter((e) => isArguments(e) && e[0] === 'event' && e[1] === 'join_group');
  assert.equal(joins.length, 1);
  assert.equal(joins[0][2].src, 'share');
}

{
  __testResetAnalytics();
  installDom({ hash: '#/join/abcd?src=share' });
  __testSetGaId('G-TESTID');
  initAnalytics();
  trackJoinGroup({ id: 99, src: 'share' });
  const joins = (window.dataLayer || []).filter((e) => isArguments(e) && e[0] === 'event' && e[1] === 'join_group');
  assert.equal(joins.length, 0, 'join_group gated on analytics consent');
}

{
  // Create confirmation: mark before openPool on every NewPool path (signed in, a new email account, a name-only host); consume on Pool; funnel event exists.
  const newPool = readFileSync(join(root, 'src/pages/NewPool.tsx'), 'utf8');
  assert.equal((newPool.match(/markShareAfterCreate\(\)/g) || []).length, 3, 'every create path marks share-after-create');
  assert.match(newPool, /markShareAfterCreate\(\);\s*\n\s*await openPool/, 'mark runs immediately before openPool');
  const pool = readFileSync(join(root, 'src/pages/Pool.tsx'), 'utf8');
  assert.match(pool, /consumeShareAfterCreate\(\)/, 'Pool consumes the create flag');
  assert.match(pool, /src:\s*'create'/, 'create confirmation invite uses src=create');
  assert.match(pool, /invite_shared/, 'create confirmation tracks invite_shared on a real share tap');
  assert.match(pool, /setJob\(\{ title: poolName, text: pitch, url: link \}\)/, 'share job text is pitch without a duplicated link');
  const analytics = readFileSync(join(root, 'src/lib/analytics.ts'), 'utf8');
  assert.match(analytics, /FunnelEvent[\s\S]*'invite_shared'/, 'invite_shared is in the FunnelEvent union');
  const sheet = readFileSync(join(root, 'src/components/ShareSheet.tsx'), 'utf8');
  assert.match(sheet, /onShared\?/, 'ShareSheet exposes onShared for real copy/share taps');
}

console.log('invite share tests passed');

// What a pool is waiting on (src/lib/comingEvents.ts, docs/DEVELOPMENT.md §9.47): said within the month, on the league
// the pool plays, until the first game; and on an invite only for an event on the list.
const at = (iso) => Date.parse(iso);
const nfl = [{ id: 'nfl' }];
assert.equal(comingFor(nfl, at('2026-12-22T19:00:00Z')).id, 'nfl-post-2026');
assert.equal(comingFor(nfl, at('2027-01-16T21:29:00Z')).id, 'nfl-post-2026');
assert.equal(comingFor(nfl, at('2027-01-16T21:30:00Z')), null, 'the first game has started');
assert.equal(comingFor(nfl, at('2026-12-01T19:00:00Z')), null, 'more than a month away');
assert.equal(comingFor([...nfl, { id: 'nfl-post-2026' }], at('2026-12-22T19:00:00Z')), null, 'the pool has it');
assert.equal(comingFor([{ id: 'epl' }], at('2026-12-22T19:00:00Z')), null);
for (const none of [null, undefined, []]) assert.equal(comingFor(none), null);
assert.equal(comingFor([{ id: 'nba-2026-27' }], at('2026-12-22T19:00:00Z')), null, 'March Madness is not December’s news');
assert.equal(comingFor([{ id: 'nba-2026-27' }], at('2027-03-01T19:00:00Z')).id, 'ncaam-2027');

assert.equal(comingOnLink('nfl-post-2026', at('2026-12-22T19:00:00Z')), 'The playoff bracket opens the night the field is set, Sunday January 10.');
// a sheet printed in December is still on the wall in January: from the day after it opens the line says when it locks
assert.equal(comingOnLink('nfl-post-2026', at('2027-01-11T04:59:00Z')), 'The playoff bracket opens the night the field is set, Sunday January 10.');
for (const day of ['2027-01-11T05:00:00Z', '2027-01-16T17:00:00Z']) assert.equal(comingOnLink('nfl-post-2026', at(day)), 'The playoff bracket locks at the first game, Saturday, January 16 at 4:30 PM Eastern.', day);
assert.equal(comingOnLink('nfl-post-2026', at('2027-01-17T00:00:00Z')), null);
for (const x of ['toString', '__proto__', '<b>hi</b>', '', null, undefined]) assert.equal(comingOnLink(x, at('2026-12-22T19:00:00Z')), null);

for (const [id, c] of Object.entries(COMING)) assert.ok(at(c.remind) < at(c.until), `${id}: the reminder comes before the first game`);

const app = { hostname: 'app.superpoolsai.com' };
assert.equal(inviteLinkWithSrc('abc123def456', { ...app, src: 'create', next: 'nfl-post-2026' }), 'https://app.superpoolsai.com/j/abc123def456?src=create&next=nfl-post-2026');
assert.equal(inviteLinkWithSrc('abc123def456', { ...app, src: 'share' }), 'https://app.superpoolsai.com/j/abc123def456?src=share');
assert.equal(inviteLinkWithSrc('abc123def456', { ...app, next: 'nfl-post-2026' }), 'https://app.superpoolsai.com/j/abc123def456?next=nfl-post-2026');
assert.equal(inviteLinkWithSrc('abc123def456', app), 'https://app.superpoolsai.com/j/abc123def456');

// a browser inside another app is told apart by its user agent; a phone's own browsers and the Home Screen copy are not one
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)', DROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 9 Build/BP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36';
for (const [ua, name] of [
  [`${IOS} Mobile/22H20 Instagram 410.0.0.29.70 (iPhone15,2; iOS 18_7)`, 'Instagram'], [`${IOS} Mobile/22H20 [FBAN/FBIOS;FBAV/540.0.0.40;]`, 'Facebook'], [`${IOS} Mobile/22H20 [FBAN/MessengerForiOS;FBAV/540.0.0.40;]`, 'Messenger'],
  [`${DROID} [FB_IAB/FB4A;FBAV/540.0.0.40.70;]`, 'Facebook'], [DROID, 'this app'], [`${IOS} Mobile/22H20`, 'this app'],
  [`${IOS} Version/26.0 Mobile/15E148 Safari/604.1`, null], [`${IOS} CriOS/143.0.7499.92 Mobile/15E148 Safari/604.1`, null], [`${IOS} FxiOS/145.0 Mobile/15E148 Safari/605.1.15`, null],
  ['Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36', null], ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15', null],
]) assert.equal(inAppName(ua), name, ua);
assert.equal(inAppName(`${IOS} Mobile/22H20`, true), null, 'a Home Screen copy has a web view\'s user agent');
assert.equal(properBrowser(IOS), 'Safari');
assert.equal(properBrowser(DROID), 'Chrome');
console.log('coming events tests passed');
