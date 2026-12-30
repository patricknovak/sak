// The Lock Screen game night: the card's numbers from the live room's night (src/lib/nightState.ts)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nightState, lastName } from '../functions/_shared/nightState.ts';

const states = { live: (s) => s === 'LIVE', final: (s) => s === 'FINAL' };
const names = { team: (id) => ({ 1: 'Hip Czechs', 2: 'Terry', 3: 'Jason' })[id], player: (id) => ({ 97: 'Connor McDavid', 29: 'Leon Draisaitl' })[id] ?? 'Someone', did: () => 'Goal' };
const night = {
  games: [{ id: 1, state: 'LIVE' }, { id: 2, state: 'FUT' }, { id: 3, state: 'FINAL' }],
  snaps: [
    { team_id: 1, player_id: 97, slot: 'C', game_id: 1 }, { team_id: 1, player_id: 29, slot: 'BN', game_id: 1 },
    { team_id: 1, player_id: 5, slot: 'D', game_id: 2 }, { team_id: 1, player_id: 6, slot: 'G', game_id: 3 },
    { team_id: 2, player_id: 8, slot: 'LW', game_id: 3 },
  ],
  pgs: [{ game_id: 1, player_id: 97, fpts: 3.5 }, { game_id: 1, player_id: 29, fpts: 9 }, { game_id: 3, player_id: 6, fpts: 2 }, { game_id: 3, player_id: 8, fpts: 7.25 }],
};
const s = nightState(night, 1, [1, 2, 3], names, states);
assert.equal(s.points, 5.5, 'starters only: the bench does not count');
assert.equal(s.rank, 2);
assert.equal(s.of, 3, 'a team with nobody dressed still ranks');
assert.equal(s.live, 1);
assert.equal(s.left, 1);
assert.equal(s.lead, 'Terry 7.3');
assert.equal(s.final, false);
assert.equal(s.line, 'McDavid leads your night, 3.5', 'with nothing just in, the best of the night');

const hit = nightState(night, 1, [1, 2, 3], names, states, [{ kind: 'p', team: 2, player: 8, d: 3 }, { kind: 'p', team: 1, player: 97, d: 3.5, what: { g: 1 } }, { kind: 'g' }]);
assert.equal(hit.line, 'McDavid: goal, +3.5', 'the last thing one of your own starters did');

const lead = nightState(night, 2, [1, 2, 3], names, states);
assert.equal(lead.rank, 1);
assert.equal(lead.lead, '', 'no leader line when it is you');
assert.equal(lead.line, 'Someone leads your night, 7.3');

const tie = nightState({ ...night, pgs: [{ game_id: 1, player_id: 97, fpts: 3 }, { game_id: 3, player_id: 8, fpts: 3 }] }, 2, [1, 2, 3], names, states);
assert.equal(tie.rank, 1, 'tied teams share the better place');
const level = nightState({ ...night, pgs: [] }, 3, [1, 2, 3], names, states);
assert.equal(level.rank, 0, 'while everyone is level nobody is first');
assert.equal(level.line, 'Nobody in your lineup yet');

const done = nightState({ ...night, games: night.games.map((g) => ({ ...g, state: 'FINAL' })) }, 1, [1, 2, 3], names, states);
assert.equal(done.final, true);
assert.equal(done.line, 'McDavid leads your night, 3.5');
assert.equal(nightState(night, 9, [1, 2, 3], names, states), null, 'a spectator has no night');
assert.equal(lastName('Connor McDavid'), 'McDavid');
assert.equal(lastName('Trevor van Riemsdyk'), 'van Riemsdyk');
assert.equal(lastName('Cher'), 'Cher');
const quiet = nightState({ ...night, pgs: [], snaps: night.snaps.filter((x) => x.game_id === 2) }, 1, [1, 2], names, states);
assert.equal(quiet.line, '', 'before anything has happened the counts say it all');
assert.equal(quiet.left, 1);
// what the server sends: nothing when the card is the same, whatever order the database hands the keys back in
const { sameNight, loudChange } = await import('../functions/_shared/liveActivityRules.ts');
const shuffled = Object.fromEntries(Object.entries(s).reverse());
assert.equal(sameNight(shuffled, s), true);
assert.equal(sameNight(null, s), false);
assert.equal(sameNight({ ...s, live: 2 }, s), false);
assert.equal(loudChange({ ...s, live: 2 }, s), false, 'a count that changed can wait its turn');
assert.equal(loudChange({ ...s, points: 1 }, s), true);
assert.equal(loudChange(null, s), true);
// on a watch the card cuts a long line down to who and what it was worth, by the words the rule writes (brief, NightLiveActivity.swift)
const card = readFileSync(new URL('../../ios/App/Widgets/NightLiveActivity.swift', import.meta.url), 'utf8');
const cuts = [...card.match(/for said in \[(.*?)\] \{/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
assert.deepEqual(cuts, [': ', ' leads your night, ']);
assert.ok(done.line.includes(cuts[1]) && hit.line.includes(cuts[0]));
console.log('lock night: ok');
