// The filter in front of a post (src/lib/postGuard.ts, §9.130): slurs and threats are refused however they are spelt,
// and a league's ordinary trash talk, names and places go through.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CARRIES_WORDS, mayCall, mayPost } from '../../src/lib/postGuard.ts';

const turn = (s) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));
const slur = turn('avttre'), other = turn('snttbg'), line = turn('xvyy lbhefrys');

for (const bad of [slur, `you ${slur}`, `${slur}s`, slur.toUpperCase(), slur.replace('i', '1'), slur.split('').join('.'), slur.split('').join(' '), slur.replace('e', 'é'),
  slur.replace('i', 'iiii'), `what a ${other}!`, `${other}s`, `go ${line}`, line.replace(' ', '  '), turn('xlf'), `I’ll ${turn('encr')} you`]) {
  assert.equal(mayPost(bad), false, `refused: ${turn(bad.toLowerCase())}`);
}
for (const good of ['Your goalie is a pylon and your trades are worse', 'What the hell was that, you absolute clown', 'Holy shit, five goals', 'I’m going to destroy you this week',
  'Niger won 2-1 in Niamey', 'a chink in the armour', 'Despicable me', 'my transmission died', 'Raccoon night in Raleigh', 'He kills penalties', 'Kiké Hernández homered', 'Scunthorpe United',
  'He had 15 shots on 5 on 3', 'I C E  C O L D', 'the grapes are ripe', 'Hakeem skyscraper', '', '   ', '👍👍', 'suspicious', 'spicy wings', 'herbs and spices']) {
  assert.equal(mayPost(good), true, `goes through: ${good}`);
}
// a title and a body are read apart, and nothing at all is fine
assert.equal(mayPost('A fine title', `and ${slur}`), false);
assert.equal(mayPost(null, undefined, 'hello'), true);
// one check in rpc() for every function that carries words to other people, however deep in what it is handed they sit
assert.equal(mayCall('pool_create', { p: { title: 'Who wins?', rule: '', outcomes: [{ label: 'Ana' }, { label: `a ${slur}` }] } }), false);
assert.equal(mayCall('propose_trade', { p_to: 3, p_give: [1, 2], p_note: `take it, ${other}` }), false);
assert.equal(mayCall('propose_trade', { p_to: 3, p_give: [1, 2], p_note: null }), true);
assert.equal(mayCall('update_my_team', { p_name: 'Barn Owls', p_motto: null, p_color: '#c8102e', p_auto_lineup: false }), true);
assert.equal(mayCall('pool_start', undefined), true);
// a password is nobody's to read, and whoever reports a message may quote it
assert.equal(mayCall('commish_add_spectator', { p_name: 'Ana', p_password: slur }), true);
assert.equal(mayCall('chat_report', { p_message: 1, p_note: slur }), true);

// every name on the list is a function the site calls, and every function the site hands typed words to is on it
const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${dir}/${e.name}`] : []));
const src = files(fileURLToPath(new URL('../../src', import.meta.url))).filter((f) => !f.endsWith('postGuard.ts')).map((f) => readFileSync(f, 'utf8')).join('\n');
for (const fn of CARRIES_WORDS) assert.ok(src.includes(`'${fn}'`), `${fn} is called somewhere`);
const TYPED = /\bp_(?:note|reason|desc|title|body|text|motto|name|sections|brand|terms)\b|(?:^|\s)p:/;
// the platform's own admins write or read these, and the last three are handed choices and times, never typed words
const OFF = new Set(['request_league', 'create_league', 'cost_set_fixed', 'fan_moderate', 'platform_game_fix', 'request_market', 'preview_market', 'pool_edit']);
for (const [, fn, args] of src.matchAll(/rpc(?:<[^(]*>)?\(\s*'([a-z_0-9]+)',\s*\{([^;]{0,400})/g)) {
  if (TYPED.test(args.split(/\brpc\b/)[0])) assert.ok(CARRIES_WORDS.has(fn) || OFF.has(fn), `${fn} carries words and isn't in CARRIES_WORDS`);
}
console.log('post guard tests passed');
