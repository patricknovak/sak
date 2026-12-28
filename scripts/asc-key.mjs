// The App Store Connect API key, as the iPhone build uses it (scripts/ios-release.sh, docs/DEVELOPMENT.md §9.128).
//
// The key signs and uploads a build with no Apple ID signed in to Xcode. It lives on the Mac that builds and nowhere
// else: three environment variables name it, and this file never prints what is in it.
//
//   ASC_KEY_ID      the key's id (the XXXXXXXXXX in AuthKey_XXXXXXXXXX.p8)
//   ASC_ISSUER_ID   the team's issuer id, from App Store Connect, Users and Access, Integrations
//   ASC_KEY_PATH    where the .p8 file is on this Mac, as a full path
//
//   node scripts/asc-key.mjs check    the key works, its team has Super Pools, and whether this build has gone up
//   node scripts/asc-key.mjs unsent   the same, and it fails when app-version.json's build is already at Apple
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { read } from './app-version.mjs';

export const BUNDLE = 'com.superpoolsai.app';
const API = 'https://api.appstoreconnect.apple.com/v1';

const b64 = (x) => Buffer.from(x).toString('base64url');

// Apple's token: ES256, good for at most twenty minutes; ten is plenty for a build's questions.
export function token({ keyId, issuer, pem, now = Date.now() }) {
  const at = Math.floor(now / 1000);
  const head = b64(JSON.stringify({ alg: 'ES256', kid: keyId, typ: 'JWT' }));
  const body = b64(JSON.stringify({ iss: issuer, iat: at, exp: at + 600, aud: 'appstoreconnect-v1' }));
  const sig = sign('sha256', Buffer.from(`${head}.${body}`), { key: createPrivateKey(pem), dsaEncoding: 'ieee-p1363' });
  return `${head}.${body}.${b64(sig)}`;
}

// The key's three names when the shell has none: from the small file every app that builds on this Mac reads, as
// scripts/ios-release.sh does. Only those three lines are taken from it.
export function named(env = process.env, file = env.ASC_ENV_FILE ?? `${homedir()}/.appstoreconnect/asc.env`) {
  if (env.ASC_KEY_ID) return env;
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { return env; }
  return { ...env, ...Object.fromEntries([...text.matchAll(/^(ASC_KEY_ID|ASC_ISSUER_ID|ASC_KEY_PATH)="?([^"\r\n]*)"?\s*$/gm)].map((m) => [m[1], m[2]])) };
}

// what the Mac was given: the names of what is missing, never a value
export function fromEnv(env = named()) {
  const missing = ['ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_KEY_PATH'].filter((k) => !env[k]);
  if (missing.length) throw new Error(`not set on this Mac: ${missing.join(', ')}`);
  if (!env.ASC_KEY_PATH.startsWith('/')) throw new Error('ASC_KEY_PATH must be a full path (xcodebuild takes no other)');
  let pem;
  try { pem = readFileSync(env.ASC_KEY_PATH, 'utf8'); } catch { throw new Error('the file ASC_KEY_PATH names can\'t be read'); }
  return { keyId: env.ASC_KEY_ID, issuer: env.ASC_ISSUER_ID, pem };
}

async function ask(path, jwt) {
  const r = await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${jwt}` } });
  if (r.status === 401) throw new Error('Apple refused the key (401): the key id, the issuer id or the file is not this team\'s, or the key was revoked');
  if (r.status === 403) throw new Error('Apple took the key but its role may not read this (403)');
  if (!r.ok) throw new Error(`App Store Connect answered ${r.status}`);
  return r.json();
}

// The app this key's team holds under our bundle id, or null: a key from another team sees no such app.
export async function ourApp(jwt) {
  const j = await ask(`/apps?filter[bundleId]=${BUNDLE}&fields[apps]=name,bundleId&limit=5`, jwt);
  const a = (j.data ?? []).find((x) => x.attributes?.bundleId === BUNDLE);
  return a ? { id: a.id, name: a.attributes.name } : null;
}

// Has this version's build number gone up already? Apple refuses a second one, after the whole archive is made.
export async function sent(jwt, appId, { version, build }) {
  const j = await ask(`/builds?filter[app]=${appId}&filter[version]=${build}&filter[preReleaseVersion.version]=${version}&fields[builds]=version,uploadedDate&limit=1`, jwt);
  return (j.data ?? []).length > 0;
}

async function main(cmd) {
  if (cmd !== 'check' && cmd !== 'unsent') throw new Error('usage: node scripts/asc-key.mjs check | unsent');
  const jwt = token(fromEnv());
  const app = await ourApp(jwt);
  if (!app) throw new Error(`this key's team has no app ${BUNDLE}: it is another team's key, so nothing was built`);
  const v = read();
  const gone = await sent(jwt, app.id, v);
  console.log(`The key works and its team has ${app.name} (${BUNDLE}, Apple ID ${app.id}).`);
  console.log(gone ? `Build ${v.version} (${v.build}) is already at Apple: the next one needs npm run app:bump.` : `Build ${v.version} (${v.build}) has not been sent.`);
  if (gone && cmd === 'unsent') process.exitCode = 3;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv[2]).catch((e) => { console.error(`asc-key: ${e.message}`); process.exitCode = process.exitCode || 1; });
}
