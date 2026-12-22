// The buttons under an alert: one list (supabase/functions/_shared/alertActions.ts) that the app's AppDelegate.swift
// must repeat exactly, since an iPhone only draws buttons it was told about before the alert arrived.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ALERT_CATEGORIES, alertCategory, actionPath } from '../functions/_shared/alertActions.ts';

// every category: one or two buttons, distinct ids, a page of the site
const routes = readFileSync(new URL('../../src/main.tsx', import.meta.url), 'utf8');
for (const c of ALERT_CATEGORIES) {
  assert.ok(c.actions.length >= 1 && c.actions.length <= 2, `${c.id}: one or two buttons`);
  assert.equal(new Set(c.actions.map((a) => a.id)).size, c.actions.length, `${c.id}: distinct ids`);
  for (const a of c.actions) {
    assert.ok(a.title.length <= 22, `${c.id}/${a.id}: a short title`);
    assert.ok(routes.includes(`path="${a.path.split('?')[0]}"`), `${c.id}/${a.id}: ${a.path} is a page`);
    assert.notEqual(a.id, 'tap', 'tap is the alert itself');
  }
}
assert.equal(new Set(ALERT_CATEGORIES.map((c) => c.id)).size, ALERT_CATEGORIES.length);

// the Swift list is the same list
const swift = readFileSync(new URL('../../ios/App/App/AppDelegate.swift', import.meta.url), 'utf8');
const block = swift.slice(swift.indexOf('static let alertButtons'), swift.indexOf('private func registerAlertButtons'));
const inSwift = [...block.matchAll(/\("(\w+)", \[(.*?)\]\),/g)].map((m) => ({ id: m[1], actions: [...m[2].matchAll(/\("(\w+)", "([^"]+)"\)/g)].map((x) => ({ id: x[1], title: x[2] })) }));
assert.deepEqual(inSwift, ALERT_CATEGORIES.map((c) => ({ id: c.id, actions: c.actions.map((a) => ({ id: a.id, title: a.title })) })), 'AppDelegate.swift names the same categories and buttons');

assert.equal(alertCategory('injury')?.id, 'lineup');
assert.equal(alertCategory('pool_closing')?.id, 'calls');
assert.equal(alertCategory('health'), null);
assert.equal(alertCategory(null), null);
assert.equal(actionPath('trade', 'trades'), '/trades');
assert.equal(actionPath('trade', 'tap'), null);
assert.equal(actionPath(undefined, 'team'), null);
console.log('alert actions tests passed');

// "Set my lineup" lands on the fix: My Team with the Best lineup sheet open, which saves nothing by itself
assert.equal(actionPath('lineup', 'team'), '/team?best=1');
assert.equal(actionPath('night', 'team'), '/team');
