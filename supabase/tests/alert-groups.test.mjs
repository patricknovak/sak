// What rings a member's phone: the groups (supabase/functions/_shared/alertGroups.ts) and migration 400's list
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ALERT_GROUPS, ALERT_GROUP_IDS, alertGroup, alertRings } from '../functions/_shared/alertGroups.ts';

const sql = readFileSync(new URL('../migrations/20261005000400_push_prefs.sql', import.meta.url), 'utf8');
const inSql = sql.match(/_push_groups\(\)[\s\S]*?select array\[([^\]]+)\]/)[1].split(',').map((x) => x.trim().replace(/'/g, ''));
assert.deepEqual(inSql, ALERT_GROUP_IDS, 'the database takes exactly the groups the site shows');

const kinds = ALERT_GROUPS.flatMap((g) => g.kinds);
assert.equal(new Set(kinds).size, kinds.length, 'a kind of alert is in one group');
assert.equal(alertGroup('injury'), 'injury');
assert.equal(alertGroup('pool_closing'), 'calls');
assert.equal(alertGroup('health'), null, 'the commissioner\'s health check is in no group');
assert.equal(alertRings('injury', ['injury', 'trade']), false);
assert.equal(alertRings('lineup', ['injury', 'trade']), true);
assert.equal(alertRings('health', ALERT_GROUP_IDS), true, 'a kind in no group always rings');
assert.equal(alertRings('trade', null), true);
for (const g of ALERT_GROUPS) assert.ok(g.title && g.blurb && !/—/.test(g.title + g.blurb), g.id);
console.log('alert groups: ok');
