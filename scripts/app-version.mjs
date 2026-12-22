// The store app's version and build number, kept in one place: app-version.json at the root.
//
//   version  what the store shows (1.0.1). It moves when a release is something new to a member.
//   build    a plain count, 1, 2, 3: one more for every build sent to TestFlight or Google Play, and it never starts
//            again. Apple wants it rising inside a version and Google wants `versionCode` rising for ever (and under
//            2,100,000,000), so one number that only ever goes up serves both.
//
// The first four builds carried the date and time instead (1.0 (202612220126)), which Apple then holds every later
// build of 1.0 above, so the count starts at 5 on 1.0.1 (docs/DEVELOPMENT.md §9.126).
//
//   node scripts/app-version.mjs               write the file's numbers into the Xcode project and Android's build file
//   node scripts/app-version.mjs bump          one more build, then write
//   node scripts/app-version.mjs version 1.1   a new version for the store, then write
//
// The numbers are written into the projects, so a plain archive carries them and the app and its extensions agree:
// never pass CURRENT_PROJECT_VERSION on the xcodebuild line.
import { readFileSync, writeFileSync } from 'node:fs';

const at = (p) => new URL(`../${p}`, import.meta.url);
const FILE = at('app-version.json'), XCODE = at('ios/App/App.xcodeproj/project.pbxproj'), GRADLE = at('android/app/build.gradle');

export const okVersion = (v) => /^\d+\.\d+(\.\d+)?$/.test(String(v));
// a count, never a date: nothing we will ever ship reaches six figures
export const okBuild = (n) => Number.isInteger(n) && n >= 1 && n < 100000;

export function read() {
  const v = JSON.parse(readFileSync(FILE, 'utf8'));
  if (!okVersion(v.version)) throw new Error(`app-version.json: "${v.version}" is not a version like 1.0.1`);
  if (!okBuild(v.build)) throw new Error(`app-version.json: build ${v.build} is not a plain count`);
  return v;
}

// what each project file says now: every place, so a test can hold them equal
export function written() {
  const x = readFileSync(XCODE, 'utf8'), g = readFileSync(GRADLE, 'utf8');
  return {
    xcodeBuilds: [...x.matchAll(/CURRENT_PROJECT_VERSION = ([^;]+);/g)].map((m) => m[1]),
    xcodeVersions: [...x.matchAll(/MARKETING_VERSION = ([^;]+);/g)].map((m) => m[1]),
    androidCode: g.match(/versionCode (\S+)/)?.[1],
    androidName: g.match(/versionName "([^"]*)"/)?.[1],
  };
}

export function write(v) {
  writeFileSync(FILE, JSON.stringify(v, null, 2) + '\n');
  writeFileSync(XCODE, readFileSync(XCODE, 'utf8')
    .replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${v.build};`)
    .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${v.version};`));
  writeFileSync(GRADLE, readFileSync(GRADLE, 'utf8')
    .replace(/versionCode \S+/, `versionCode ${v.build}`)
    .replace(/versionName "[^"]*"/, `versionName "${v.version}"`));
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const [cmd, arg] = process.argv.slice(2);
  const v = read();
  if (cmd === 'bump') v.build += 1;
  else if (cmd === 'version') {
    if (!okVersion(arg)) throw new Error('give the new version, like 1.1 or 1.0.2');
    v.version = arg;
  } else if (cmd) throw new Error(`unknown: ${cmd} (bump, or version <number>)`);
  write(v);
  console.log(`Super Pools ${v.version} (${v.build})`);
}
