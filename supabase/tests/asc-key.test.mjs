// The App Store Connect key helper (scripts/asc-key.mjs, docs/DEVELOPMENT.md §9.128): the token Apple is sent is the
// shape Apple asks for and is signed by the key it names, and a Mac that wasn't given the key is told which names are
// missing and never a value. The build script keeps the rules that keep a number from going up twice.
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { token, fromEnv, BUNDLE } from '../../scripts/asc-key.mjs';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const now = Date.UTC(2026, 11, 22, 4, 0, 0);
const t = token({ keyId: 'TESTKEY123', issuer: '11111111-2222-3333-4444-555555555555', pem, now });
const [h, b, s] = t.split('.');
const json = (x) => JSON.parse(Buffer.from(x, 'base64url').toString());
assert.deepEqual(json(h), { alg: 'ES256', kid: 'TESTKEY123', typ: 'JWT' });
const body = json(b);
assert.equal(body.iss, '11111111-2222-3333-4444-555555555555');
assert.equal(body.aud, 'appstoreconnect-v1');
assert.equal(body.iat, now / 1000);
assert.ok(body.exp - body.iat > 0 && body.exp - body.iat <= 1200, 'Apple takes a token good for twenty minutes at most');
// signed the way Apple reads it: 64 raw bytes, not DER
assert.equal(Buffer.from(s, 'base64url').length, 64);
assert.ok(verify('sha256', Buffer.from(`${h}.${b}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')), 'the key named signed it');
assert.ok(!t.includes(String(pem).split('\n')[1]), 'the key itself is nowhere in the token');

// a Mac without the key hears which names are missing, and only names
assert.throws(() => fromEnv({}), /not set on this Mac: ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH/);
assert.throws(() => fromEnv({ ASC_KEY_ID: 'K', ASC_ISSUER_ID: 'I' }), /not set on this Mac: ASC_KEY_PATH$/);
assert.throws(() => fromEnv({ ASC_KEY_ID: 'K', ASC_ISSUER_ID: 'I', ASC_KEY_PATH: 'keys/AuthKey.p8' }), /full path/);
try { fromEnv({ ASC_KEY_ID: 'K', ASC_ISSUER_ID: 'SECRET-ISSUER', ASC_KEY_PATH: '/nowhere/AuthKey_K.p8' }); assert.fail('read a file that is not there'); }
catch (e) { assert.match(e.message, /can't be read/); assert.ok(!/SECRET-ISSUER|nowhere/.test(e.message), 'no value in the message'); }

assert.equal(BUNDLE, 'com.superpoolsai.app');

// The build script: the rules that matter are in it, in words a search finds.
const sh = readFileSync(new URL('../../scripts/ios-release.sh', import.meta.url), 'utf8');
assert.ok(!/CURRENT_PROJECT_VERSION|MARKETING_VERSION/.test(sh.replace(/^\s*#.*$/gm, '')), 'the build number is never passed on the xcodebuild line (§9.126)');
for (const flag of ['-authenticationKeyPath', '-authenticationKeyID', '-authenticationKeyIssuerID', '-allowProvisioningUpdates']) assert.ok(sh.includes(flag), `${flag} is passed`);
assert.match(sh, /<key>manageAppVersionAndBuildNumber<\/key>\s*<false\/>/, 'Xcode never renumbers the build on its way up');
assert.match(sh, /asc-key\.mjs unsent/, 'an upload first asks Apple whether this number has gone up');
assert.match(sh, /mode="\$\{1:-archive\}"/, 'with no word it builds and uploads nothing');
assert.ok(!/\bcat\b[^\n]*ASC_KEY_PATH|echo[^\n]*\$\{?ASC_(KEY_ID|ISSUER_ID)/.test(sh), 'nothing prints the key or its ids');

console.log('asc key tests passed');
