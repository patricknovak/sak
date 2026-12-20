// The files that let a link open the store app instead of the browser (docs/DEVELOPMENT.md §9.66): Apple's
// apple-app-site-association (Universal Links, and the app's saved passwords) and Google's assetlinks.json (App Links).
// They claim only the links that already lead somewhere real: invites (/j/), pools (/p/) and the fan zones (/fans);
// everything else on the address stays in the browser. Each names the app by its signing identity, which exists only
// once the store accounts do: APPLE_TEAM_ID (ten letters and digits, from the Apple Developer account; Planetterrian Ventures' is in wrangler.jsonc) and
// ANDROID_CERT_SHA256 (the Play app signing key's SHA-256, colon separated; several with commas). Until a value is set
// its file answers 404 and links simply keep opening the site.
export const APP_ID = 'com.superpoolsai.app';
const PATHS = ['/j/*', '/p/*', '/fans', '/fans/*'];

export interface AppLinkEnv { APPLE_TEAM_ID?: string; ANDROID_CERT_SHA256?: string }

const json = (body: unknown) => new Response(JSON.stringify(body), {
  headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' },
});
const none = () => new Response('Not found', { status: 404 });

export function appleAssociation(env: AppLinkEnv) {
  const team = (env.APPLE_TEAM_ID ?? '').trim();
  if (!/^[A-Z0-9]{10}$/.test(team)) return none();
  const id = `${team}.${APP_ID}`;
  return json({
    applinks: { details: [{ appIDs: [id], components: PATHS.map((p) => ({ '/': p })) }] },
    webcredentials: { apps: [id] },
  });
}

export function androidAssetLinks(env: AppLinkEnv) {
  const prints = (env.ANDROID_CERT_SHA256 ?? '').split(',').map((s) => s.trim().toUpperCase())
    .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  if (!prints.length) return none();
  return json([{
    relation: ['delegate_permission/common.handle_all_urls', 'delegate_permission/common.get_login_creds'],
    target: { namespace: 'android_app', package_name: APP_ID, sha256_cert_fingerprints: prints },
  }]);
}
