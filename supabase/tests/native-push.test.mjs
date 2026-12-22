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

const { apnsKeyId, sendApns, sendApnsActivity } = await import('../functions/_shared/nativePush.ts');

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

console.log('native push tests passed');
