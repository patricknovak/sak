// Tidies up after the TestFlight button (.github/workflows/testflight.yml, docs/DEVELOPMENT.md §9.128). Signing on a
// GitHub Mac makes a new "Created via API" development certificate every time, and Apple caps how many a team may hold
// (the word games' upload failed on that cap on 3 November 2026). This revokes the one this run made and no other: it
// must be a development certificate whose private key is in this Mac's own keychain. The certificate that signs for
// the store stays with Apple and is never touched.
//
//   node scripts/testflight-certs.mjs    needs ASC_KEY_ID, ASC_ISSUER_ID and ASC_KEY_PATH, like scripts/asc-key.mjs
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { fromEnv, token } from './asc-key.mjs';

const API = 'https://api.appstoreconnect.apple.com/v1/certificates';

// the SHA-1 marks of the development identities `security find-identity` lists
export const marks = (listing) => new Set([...listing.matchAll(/\)\s+([0-9A-F]{40})\s+"[^"]*Development[^"]*"/g)].map((m) => m[1]));

// of Apple's certificates, the ones with those marks
export const ours = (certs, local) => certs.filter((c) => c.attributes?.certificateContent
  && local.has(createHash('sha1').update(Buffer.from(c.attributes.certificateContent, 'base64')).digest('hex').toUpperCase()));

async function main() {
  const local = marks(execFileSync('security', ['find-identity', '-v', '-p', 'codesigning'], { encoding: 'utf8' }));
  if (!local.size) return console.log('This run made no development certificate.');
  const headers = { authorization: `Bearer ${token(fromEnv())}` };
  const r = await fetch(`${API}?filter[certificateType]=DEVELOPMENT,IOS_DEVELOPMENT&limit=200`, { headers });
  if (!r.ok) throw new Error(`App Store Connect answered ${r.status}`);
  const found = ours((await r.json()).data ?? [], local);
  for (const c of found) {
    const gone = await fetch(`${API}/${c.id}`, { method: 'DELETE', headers });
    if (!gone.ok) throw new Error(`App Store Connect answered ${gone.status}`);
  }
  console.log(`Revoked ${found.length} development certificate(s) that this run made.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => { console.error(`testflight-certs: ${e.message}`); process.exitCode = 1; });
}
