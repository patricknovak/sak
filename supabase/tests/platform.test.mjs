// The store app (src/lib/platform.ts): a link that opens the app lands on the page it names, and inside the app the site
// acts as app.superpoolsai.com for links and live rooms.
import assert from 'node:assert/strict';
import { isNativeApp, linkToRoute, liveOrigin, nativePlatform, remoteAsset, siteHostname } from '../../src/lib/platform.ts';

// links the Worker answers, as the app's pages
assert.equal(linkToRoute('https://app.superpoolsai.com/j/AB12CD'), '/join/AB12CD');
assert.equal(linkToRoute('https://app.superpoolsai.com/j/AB12CD?src=share'), '/join/AB12CD?src=share');
assert.equal(linkToRoute('https://app.superpoolsai.com/p/podsquad'), '/p/podsquad');
assert.equal(linkToRoute('https://app.superpoolsai.com/p/podsquad/'), '/p/podsquad');
assert.equal(linkToRoute('https://app.superpoolsai.com/p/podsquad/q/12'), '/p/podsquad/q/12');
assert.equal(linkToRoute('https://app.superpoolsai.com/fans/EDM/outlook'), '/fans/EDM/outlook');
assert.equal(linkToRoute('https://app.superpoolsai.com/fans'), '/fans');
assert.equal(linkToRoute('https://app.superpoolsai.com/#/team'), '/team');
assert.equal(linkToRoute('https://app.superpoolsai.com/'), '/');
assert.equal(linkToRoute('https://sak.superpoolsai.com/#/scoreboard'), '/scoreboard');
// not ours, or not a link
assert.equal(linkToRoute('https://evil.example.com/j/AB12CD'), null);
assert.equal(linkToRoute('https://superpoolsai.com.evil.io/j/AB12CD'), null);
assert.equal(linkToRoute('not a link'), null);

// on the web (no native shell): the page's own address
globalThis.location = { hostname: 'app.superpoolsai.com', host: 'app.superpoolsai.com', protocol: 'https:' };
assert.equal(isNativeApp(), false);
assert.equal(nativePlatform(), 'web');
assert.equal(siteHostname(), 'app.superpoolsai.com');
assert.equal(liveOrigin(), 'wss://app.superpoolsai.com');
assert.equal(remoteAsset('promo.mp4'), 'promo.mp4');

// inside the app: capacitor://localhost acts as the one app
globalThis.location = { hostname: 'localhost', host: 'localhost', protocol: 'capacitor:' };
globalThis.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' };
assert.equal(isNativeApp(), true);
assert.equal(nativePlatform(), 'ios');
assert.equal(siteHostname(), 'app.superpoolsai.com');
assert.equal(liveOrigin(), 'wss://app.superpoolsai.com');
assert.equal(remoteAsset('promo.mp4'), 'https://app.superpoolsai.com/promo.mp4');

// and the invite link a member shares from the app is the short one that unfurls, never capacitor://localhost
const { inviteLinkWithSrc } = await import('../../src/lib/inviteShare.ts');
assert.equal(inviteLinkWithSrc('AB12CD'), 'https://app.superpoolsai.com/j/AB12CD');
delete globalThis.Capacitor;

// the Worker's app-link files: nothing until the store identities exist, then exactly the app and the paths
const { appleAssociation, androidAssetLinks } = await import('../../worker/appLinks.ts');
assert.equal(appleAssociation({}).status, 404);
assert.equal(androidAssetLinks({ ANDROID_CERT_SHA256: 'nope' }).status, 404);
const aasa = await appleAssociation({ APPLE_TEAM_ID: 'ABCDE12345' }).json();
assert.deepEqual(aasa.applinks.details[0].appIDs, ['ABCDE12345.com.superpoolsai.app']);
assert.deepEqual(aasa.applinks.details[0].components.map((c) => c['/']), ['/j/*', '/p/*', '/fans', '/fans/*']);
const fp = Array.from({ length: 32 }, () => 'ab').join(':');
const links = await androidAssetLinks({ ANDROID_CERT_SHA256: fp }).json();
assert.equal(links[0].target.package_name, 'com.superpoolsai.app');
assert.deepEqual(links[0].target.sha256_cert_fingerprints, [fp.toUpperCase()]);

console.log('platform tests passed');
