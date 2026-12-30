// The Lock Screen card for a pool's game day (supabase/functions/_shared/poolNightState.ts)
import assert from 'node:assert/strict';
import { poolNightState } from '../functions/_shared/poolNightState.ts';

const name = (id) => ({ 1: 'Patrick', 2: 'Dana', 3: 'Sam' })[id] ?? '';
const rows = [{ team_id: 2, rank: 1, score: 11 }, { team_id: 1, rank: 2, score: 9.5 }, { team_id: 3, rank: 3, score: 4 }];
const g = (id, state, away, home, as = null, hs = null, kickoff = `2026-12-20T1${id}:00:00Z`) => ({ id, state, away, home, away_score: as, home_score: hs, kickoff });
const day = [g(3, 'scheduled', 'DAL', 'PHI'), g(1, 'live', 'BUF', 'KC', 17, 21), g(2, 'final', 'NYJ', 'MIA', 3, 30)];

const s = poolNightState(day, rows, 1, name);
assert.deepEqual(s, { points: 9.5, rank: 2, of: 3, live: 1, left: 1, line: 'BUF 17, KC 21', lead: 'Dana 11', final: false });

assert.equal(poolNightState(day, rows, 2, name).lead, '', 'the leader is told nothing about first place');
assert.equal(poolNightState(day, rows, 9, name), null, 'not on the table: no card');
assert.equal(poolNightState([], rows, 1, name), null, 'no games today: no card');

const many = [g(1, 'live', 'A', 'B', 1, 0), g(2, 'live', 'C', 'D', 2, 2), g(3, 'live', 'E', 'F'), g(4, 'live', 'G', 'H')];
assert.equal(poolNightState(many, rows, 1, name).line, 'A 1, B 0 · C 2, D 2 · +2', 'two scores fit, the rest are counted');

const early = poolNightState([g(2, 'scheduled', 'DAL', 'PHI'), g(1, 'scheduled', 'BUF', 'KC')], rows, 1, name);
assert.equal(early.line, 'Next: BUF at KC', 'before the first game, the first to start');
assert.equal(early.left, 2);

const over = poolNightState([g(1, 'final', 'BUF', 'KC', 17, 21), g(2, 'postponed', 'NYJ', 'MIA')], rows, 1, name);
assert.equal(over.final, true, 'a postponed game does not hold the day open');
assert.equal(over.line, 'Today’s games are in');

// the same read twice says the same thing, whatever order the rows and games arrive in
assert.deepEqual(poolNightState([...day].reverse(), [...rows].reverse(), 1, name), s);
const level = poolNightState(day, [{ team_id: 1, rank: 1, score: 0 }, { team_id: 2, rank: 1, score: 0 }], 1, name);
assert.equal(level.lead, '', 'nobody has scored: no leader named');
assert.equal(level.rank, 0, 'and nobody is first');
console.log('lock-pool: ok');
