// The Xcode project is edited by hand here (no Mac in the loop), and two files given the same id is silent: Xcode
// keeps one and drops the other. Build 202612210502 went to TestFlight without the app's privacy manifest that way
// (docs/DEVELOPMENT.md §9.94). Every object in the project has an id of its own.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const text = readFileSync(new URL('../../ios/App/App.xcodeproj/project.pbxproj', import.meta.url), 'utf8');
const seen = new Map();
for (const m of text.matchAll(/^\t\t([0-9A-F]{24}) (?:\/\* (.*?) \*\/ )?= \{/gm)) {
  assert.ok(!seen.has(m[1]), `two objects share the id ${m[1]}: "${seen.get(m[1])}" and "${m[2]}"`);
  seen.set(m[1], m[2] ?? '');
}
assert.ok(seen.size > 40, 'the project was read');
// and what must ship in the app is in a build phase
for (const f of ['PrivacyInfo.xcprivacy in Resources', 'AppLockPlugin.swift in Sources', 'LiveNightPlugin.swift in Sources', 'ShareInPlugin.swift in Sources', 'ShareViewController.swift in Sources', 'SuperPoolsShare.appex in Embed Foundation Extensions']) {
  assert.ok([...seen.values()].includes(f), `${f} is built`);
}
console.log('xcode project tests passed');
