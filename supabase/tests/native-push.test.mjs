// Alerts and Lock Screen cards through Apple (supabase/functions/_shared/nativePush.ts): the signed token Apple checks
// before it takes a push. Apple is stood in for here, so this holds the token to what Apple documents: an ES256 token
// whose `kid` is the key's ten-character id, whose `iss` is the team, signed by that key.
import assert from 'node:assert/strict';
import { webcrypto as crypto } from 'node:crypto';

const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const pkcs8 = Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64');
const pem = `-----BEGIN PRIVATE KEY-----\n${pkcs8.match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----`;
// the id pasted the way the file is named, which is how it was first entered on the live project
const secrets = { APNS_KEY_ID: 'AuthKey_ABCDE12345', APNS_TEAM_ID: 'TEAM123456', APNS_KEY: pem };
globalThis.Deno = { env: { get: (k) => secrets[k] } };

const { apnsCheck, apnsKeyId, fcmCheck, sendApns, sendApnsActivity } = await import('../functions/_shared/nativePush.ts');

assert.equal(apnsKeyId('ABCDE12345'), 'ABCDE12345');
assert.equal(apnsKeyId('AuthKey_ABCDE12345'), 'ABCDE12345');
assert.equal(apnsKeyId(' AuthKey_ABCDE12345.p8\n'), 'ABCDE12345');
assert.equal(apnsKeyId('"ABCDE12345"'), 'ABCDE12345');

const calls = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return new Response('', { status: 200 }); };
try {
  assert.equal(await sendApnsActivity('a'.repeat(160), { points: 12 }, { loud: true }), 'sent');
  assert.equal(await sendApns('b'.repeat(64), { title: 'T', body: 'B', route: '/team', tag: 'injury-1' }), 'sent');
} finally { globalThis.fetch = realFetch; }

assert.equal(calls.length, 2);
const [card, alert] = calls;
assert.equal(card.url, `https://api.push.apple.com/3/device/${'a'.repeat(160)}`);
assert.equal(card.init.headers['apns-push-type'], 'liveactivity');
assert.equal(card.init.headers['apns-topic'], 'com.superpoolsai.app.push-type.liveactivity');
assert.equal(card.init.headers['apns-priority'], '10');
const body = JSON.parse(card.init.body);
assert.equal(body.aps.event, 'update');
assert.deepEqual(body.aps['content-state'], { points: 12 });
assert.ok(body.aps['stale-date'] > body.aps.timestamp);
assert.equal(alert.init.headers['apns-push-type'], 'alert');
assert.equal(alert.init.headers['apns-topic'], 'com.superpoolsai.app');

// the token: three parts, the key's own id, the team, a time, and a signature the key's public half accepts
const auth = card.init.headers.authorization;
assert.match(auth, /^bearer [\w-]+\.[\w-]+\.[\w-]+$/);
const [h, c, sig] = auth.slice(7).split('.');
const json = (x) => JSON.parse(Buffer.from(x, 'base64url').toString());
assert.deepEqual(json(h), { alg: 'ES256', kid: 'ABCDE12345' });
assert.equal(json(c).iss, 'TEAM123456');
assert.ok(Math.abs(json(c).iat - Date.now() / 1000) < 60);
assert.equal(Buffer.from(sig, 'base64url').length, 64, 'r and s side by side, the form a token carries');
assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, Buffer.from(sig, 'base64url'), Buffer.from(`${h}.${c}`)), 'signed by the key');
// one token serves both pushes (Apple refuses a new one more often than every twenty minutes)
assert.equal(alert.init.headers.authorization, auth);

// asking Apple whether it takes the key, with no phone: "no such phone" is a yes, a 403 names what's wrong
const answer = (status, reason) => async (url) => { asked.push(String(url)); return new Response(JSON.stringify({ reason }), { status }); };
const asked = [];
try {
  globalThis.fetch = answer(400, 'BadDeviceToken');
  assert.deepEqual(await apnsCheck(), { state: 'ok' });
  assert.equal(asked[0], `https://api.push.apple.com/3/device/${'0'.repeat(64)}`);
  globalThis.fetch = answer(403, 'InvalidProviderToken');
  assert.deepEqual(await apnsCheck(), { state: 'refused', reason: 'InvalidProviderToken' });
  globalThis.fetch = answer(503, 'ServiceUnavailable');
  assert.deepEqual(await apnsCheck(), { state: 'unsure', reason: 'ServiceUnavailable' });
  globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
  assert.equal((await apnsCheck()).state, 'unsure');
  // no Firebase account in the secrets yet: off, and nobody is asked
  globalThis.fetch = async () => { throw new Error('not asked'); };
  assert.deepEqual(await fcmCheck(), { state: 'off' });
  delete secrets.APNS_KEY;
  assert.deepEqual(await apnsCheck(), { state: 'off' });
} finally { globalThis.fetch = realFetch; }

// Whose alerts a phone has (src/lib/alertSeat.ts, docs/DEVELOPMENT.md §9.188): the app hears who is signed in and signs the
// device up for them. Apple's own reviewer started the app with nobody signed in and it asked the database anyway; and
// somebody who signed in after the start had no alerts until the next start from cold.
const { ringsNext, AFTER_FIRST_SCREEN } = await import('../../src/lib/alertSeat.ts');
const heard = (words) => { let rings; return words.map((user) => { const n = ringsNext(rings, user); rings = n.rings; return n.wait; }); };
assert.deepEqual(heard(['pat']), [AFTER_FIRST_SCREEN], 'signed in as the app starts: once the first screen is up');
assert.deepEqual(heard([null]), [null], 'nobody signed in as it starts: the database is asked nothing');
assert.deepEqual(heard([null, 'pat']), [null, 0], 'somebody signs in later: at once');
assert.deepEqual(heard(['pat', 'pat', 'pat']), [AFTER_FIRST_SCREEN, null, null], 'a sign-in renewed is the same member');
assert.deepEqual(heard(['pat', null, 'pat']), [AFTER_FIRST_SCREEN, null, 0], 'signing out let the device go, so the same member back is signed up again');
assert.deepEqual(heard(['pat', null, 'alex', 'alex']), [AFTER_FIRST_SCREEN, null, 0, null], 'the device answers to whoever has it now');
assert.ok(AFTER_FIRST_SCREEN >= 3000, 'never in the first screen\'s way');

// and the app's own side holds to it: nothing signs a device up on a bare timer, "Turn off" stays off, and signing out
// lets the device go while there is still a sign-in to ask with
const { readFileSync } = await import('node:fs');
const src = (f) => readFileSync(new URL(`../../src/lib/${f}`, import.meta.url), 'utf8');
const native = src('native.ts'), guest = src('guest.ts');
assert.ok(!/setTimeout\(\(\) => \{ void refreshNativePush\(\); \}/.test(native), 'no sign-up on a timer of its own');
assert.match(native, /onAuthStateChange\(\(_e, s\) => alertsFor\(s\?\.user\?\.id \?\? null\)\)/, 'the app hears who is signed in');
assert.match(native, /async function refreshNativePush\(\) \{\n  if \(!nativePushToken\(\) \|\|/, 'a device whose member turned alerts off is left off');
const out = guest.indexOf("await supabase.auth.signOut({ scope: 'local' })");
assert.ok(guest.indexOf('await letAlertsGo()') > 0 && guest.indexOf('await letAlertsGo()') < out, 'the device is let go before the sign-out');

// A browser's alerts (src/lib/push.ts, §9.189): its subscription is one address every seat signed up on rings at, so it is
// one member's. The layout used to sign whoever was signed in up beside whoever had left.
const { browserKeeps, NOBODY } = await import('../../src/lib/alertSeat.ts');
assert.ok(browserKeeps('pat', 'pat'), 'a browser\'s alerts stay its member\'s');
assert.ok(!browserKeeps('pat', 'alex'), 'somebody else found signed in is never signed up beside them');
assert.ok(browserKeeps(null, 'pat'), 'a browser from before it kept whose they were is the member\'s who has it');
assert.ok(!browserKeeps(NOBODY, 'pat') && !browserKeeps(NOBODY, 'alex'), 'what a sign-out was ending is no one\'s');
const push = src('push.ts'), layout = readFileSync(new URL('../../src/components/Layout.tsx', import.meta.url), 'utf8');
assert.ok(!/push_subscribe/.test(layout) && /pushHere\(who\)/.test(layout), 'the layout asks the one rule, and signs nobody up itself');
const going = push.slice(push.indexOf('export async function letBrowserGo()'));
assert.ok(going.indexOf('setPushFor(NOBODY)') > 0 && going.indexOf('setPushFor(NOBODY)') < going.indexOf("rpc('push_unsubscribe'"), 'a sign-out says the address is no one\'s before it asks anybody anything');
assert.ok(guest.indexOf('letBrowserGo()') > 0 && guest.indexOf('letBrowserGo()') < out, 'a browser is let go before the sign-out too');

// Signing out is this device only (§9.189). The library's default ends every sign-in the member has, so a sign-out in a
// browser signed their phone out an hour later. Every call says how far it reaches; the one bare call left is the one
// after an account is deleted, when there is nothing left to end.
const { readdirSync } = await import('node:fs');
const root = new URL('../../src/', import.meta.url);
const signOuts = readdirSync(root, { recursive: true }).filter((f) => /\.tsx?$/.test(f)).flatMap((f) =>
  [...readFileSync(new URL(f, root), 'utf8').matchAll(/supabase\.auth\.signOut\(([^)]*)\)/g)].map((m) => `${f.replace(/\\/g, '/')} ${m[1]}`)).sort();
assert.deepEqual(signOuts, [
  'components/DeleteAccount.tsx ',
  "lib/guest.ts { scope: 'local' }",
  "lib/seatKeep.ts { scope: 'local' }",
  // a new password, set from a reset code or on the profile: that is what signs out everywhere else
  "pages/Login.tsx { scope: 'others' }",
  "pages/Profile.tsx { scope: 'others' }",
], 'a new way to sign out goes through signOut() in src/lib/guest.ts');

console.log('native push tests passed');
