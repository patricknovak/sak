// The site and the store app agree on what the app's own pieces can do. A method the site names and a plugin hasn't got
// is refused by the phone without a word, and the feature silently never happens (docs/DEVELOPMENT.md §9.92, §9.173).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (p) => readFileSync(root + p, 'utf8');
const files = (dir, ext) => readdirSync(root + dir, { recursive: true, encoding: 'utf8' }).filter((f) => ext.test(f)).map((f) => `${dir}/${f}`);

// every plugin of ours, with the methods a phone would find in it
const swift = new Map(), java = new Map();
for (const f of files('ios/App/App', /Plugin\.swift$/)) {
  const s = read(f), name = s.match(/let jsName = "(\w+)"/)[1];
  const said = [...s.matchAll(/CAPPluginMethod\(name: "(\w+)"/g)].map((m) => m[1]);
  for (const m of said) assert.ok(new RegExp(`@objc func ${m}\\(`).test(s), `${f} says it has ${m} and hasn't`);
  swift.set(name, new Set(said));
}
for (const f of files('android/app/src/main/java', /Plugin\.java$/)) {
  const s = read(f);
  java.set(s.match(/@CapacitorPlugin\(name = "(\w+)"/)[1], new Set([...s.matchAll(/@PluginMethod\S*\s+public void (\w+)\(/g)].map((m) => m[1])));
}
const registered = read('ios/App/App/CapacitorView.swift'), activity = read('android/app/src/main/java/com/superpoolsai/app/MainActivity.java');
for (const f of files('ios/App/App', /Plugin\.swift$/)) assert.ok(registered.includes(`${f.split('/').pop().slice(0, -6)}()`), `${f} is registered`);
for (const f of files('android/app/src/main/java', /Plugin\.java$/)) assert.ok(activity.includes(`${f.split('/').pop().slice(0, -5)}.class`), `${f} is registered`);

// and each one the site asks for: the names stand in the call itself, so they can be read here
const asked = [];
for (const f of files('src', /\.tsx?$/)) {
  for (const m of read(f).matchAll(/nativePlugin<\w+>\(([^[]*?),\s*([^;]*?)\)(?:\.then|;)/g)) asked.push({ f, names: [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1]), methods: [...m[2].matchAll(/'(\w+)'/g)].map((x) => x[1]) });
}
assert.ok(asked.length >= 5, 'the calls were found');
for (const { f, names, methods } of asked) {
  assert.ok(names.length && methods.length, `${f} names the plugin and its methods where it asks`);
  for (const m of methods.filter((x) => x !== 'addListener' && !names.includes(x))) {
    assert.ok(names.some((n) => swift.get(n)?.has(m) || java.get(n)?.has(m)), `${f} asks ${names.join(' or ')} for ${m}`);
  }
}
console.log('native plugin tests passed');
