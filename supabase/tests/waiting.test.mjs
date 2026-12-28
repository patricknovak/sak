// What waits for a way through to the server, and when each is asked again (src/lib/waiting.ts, docs/DEVELOPMENT.md §9.156).
//   node --experimental-strip-types supabase/tests/waiting.test.mjs
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { LONGEST, SOON, waitingList } from '../../src/lib/waiting.ts';

mock.timers.enable({ apis: ['setTimeout', 'Date'] });
const settle = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
// time goes by a second at a time, as it does on a phone
const pass = async (ms) => { for (let t = 0; t < ms; t += 1000) { mock.timers.tick(1000); await settle(); } };

// no signal: nothing is asked for again until something gets through, and then all of it at once
{
  let open = false, questions = 0, firsts = 0;
  const asked = { a: 0, b: 0 };
  const list = waitingList({ through: async () => { questions++; return open; }, first: () => { firsts++; } });
  const offA = list.wait(() => { asked.a++; });
  await pass(4000);
  const offB = list.wait(() => { asked.b++; });
  await pass(60_000);
  assert.deepEqual(asked, { a: 0, b: 0 }, 'nothing is asked for while nothing gets through');
  assert.ok(questions >= 5 && questions <= 7, `one small question every ten seconds, not one for each (${questions})`);
  open = true;
  await pass(SOON);
  assert.deepEqual(asked, { a: 1, b: 1 }, 'and all of it the moment something does');
  assert.equal(firsts, 1, 'a sign-in lent time is called in before any of it');
  offA(); offB();
  const before = questions;
  await pass(120_000);
  assert.equal(questions, before, 'with nothing waiting, nothing is asked');
}

// turned down for a reason of its own while the rest goes through: less and less often, and it holds nobody back
{
  let own = 0, other = 0;
  const list = waitingList({ through: async () => true });
  const off = list.wait(() => { own++; });
  await pass(10 * 60_000);
  assert.ok(own >= 5 && own <= 7, `asked ${own} times in ten minutes`);
  const t = Date.now();
  let when = 0;
  const off2 = list.wait(() => { other++; when ||= Date.now(); });
  await pass(SOON + 1000);
  assert.equal(other, 1, 'one that has just been lost is asked for in ten seconds');
  assert.ok(when - t <= SOON + 1000);
  off2();
  // the most it ever waits
  const then = own;
  await pass(LONGEST + SOON);
  assert.ok(own > then, 'and never given up on');
  off();
}

// the phone says it has its connection back: everything at once, without waiting for the next question
{
  let n = 0;
  const list = waitingList({ through: async () => false });
  const off = list.wait(() => { n++; });
  list.back();
  assert.equal(n, 1);
  off();
  list.back();
  assert.equal(n, 1, 'what has come back is not asked for again');
}

// put away, or known to have no connection: not even the small question goes out
{
  let looking = false, questions = 0, n = 0;
  const list = waitingList({ through: async () => { questions++; return true; }, looking: () => looking });
  const off = list.wait(() => { n++; });
  await pass(5 * 60_000);
  assert.deepEqual([questions, n], [0, 0]);
  looking = true;
  await pass(SOON);
  assert.deepEqual([questions, n], [1, 1], 'and asked for within ten seconds of being looked at');
  off();
}

console.log('waiting: what couldn’t be read is asked for again when there is a way through');
