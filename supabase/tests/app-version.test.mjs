// The store app's version and build number live in app-version.json and are written into the Xcode project and Android's
// build file by scripts/app-version.mjs. The first four TestFlight builds carried the date and time as their number
// (1.0 (202612220126)): this holds the build to a plain count and every place to the same numbers
// (docs/DEVELOPMENT.md §9.126).
import assert from 'node:assert/strict';
import { read, written, okBuild, okVersion } from '../../scripts/app-version.mjs';

const v = read(), w = written();
assert.ok(okVersion(v.version) && okBuild(v.build), 'the file holds a version and a plain count');
assert.ok(!okBuild(202612220126) && !okBuild(0) && !okBuild(1.5) && okBuild(5), 'a date is not a build number');
assert.ok(!okVersion('1') && !okVersion('1.0-beta') && okVersion('1.0.1') && okVersion('2.3'), 'a version is two or three numbers');

// every target of the iPhone app, the widget and the share extension, in both configurations
assert.equal(w.xcodeBuilds.length, 6, 'the app and its two extensions, debug and release, each name a build');
assert.equal(w.xcodeVersions.length, 6);
for (const b of w.xcodeBuilds) assert.equal(b, String(v.build), `Xcode says build ${b}, the file ${v.build}: run npm run app:version`);
for (const m of w.xcodeVersions) assert.equal(m, v.version, `Xcode says version ${m}, the file ${v.version}: run npm run app:version`);
// Android's is the same count, which Google wants rising for ever
assert.equal(w.androidCode, String(v.build), 'Android’s versionCode is the build');
assert.equal(w.androidName, v.version, 'Android’s versionName is the version');
// Apple holds every later build of 1.0 above the dated ones, so the count can only be used on a later version
const [a, b, c = 0] = v.version.split('.').map(Number);
assert.ok(a > 1 || b > 0 || c > 0, 'version 1.0 is closed to plain build numbers');
console.log('app version tests passed');
