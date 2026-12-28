// What a member has said and the server hasn't answered for (src/lib/unsent.ts, docs/DEVELOPMENT.md §9.162): it goes once,
// in its turn, whatever the line does.
//   node --experimental-strip-types supabase/tests/unsent.test.mjs
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { cutOff, NO_ANSWER, NO_LINE } from '../../src/lib/line.ts';
import { AHEAD, BLIPS, inChat, isIt, LOCKS, metaOf, oneTab, TOO_OLD, TURN, TURNS, unsentQueue } from '../../src/lib/unsent.ts';

mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.parse('2026-12-28T20:00:00Z') });
const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const pass = async (ms) => { for (let t = 0; t < ms; t += 500) { mock.timers.tick(500); await settle(); } };

// a chat, a phone's storage and the line between them. `line`: 'up', 'down' (nothing gets there), 'lost' (it gets there and the
// answer doesn't come back), 'slow' (it hangs until it is let go of), 'heavy' (a photo does, and words get through), 'thin' (a
// photo doesn't get through at all, and words do), or what the server says no with
function world() {
  const w = { line: 'up', rows: [{ id: 50, channel: 'general', team_id: 1, body: 'lol', reply_to: null, created_at: new Date(Date.now() - 60_000).toISOString(), league_id: 5 }], disk: new Map(), looks: 0, posts: [], hanging: [], inHand: new Set(), orphans: [] };
  const write = (x) => { const row = { id: Math.max(...w.rows.map((r) => r.id)) + 1, channel: x.channel, team_id: x.team, body: x.body, reply_to: x.reply_to, created_at: new Date().toISOString(), league_id: x.league, meta: metaOf(x) }; w.rows.push(row); return row; };
  w.write = write;
  // a page over that storage: a second one is the app opened again, or another tab. The app itself asks for no locks
  w.page = ({ locks = true } = {}) => {
    const q = unsentQueue({
      all: () => [...w.disk.values()].map((x) => JSON.parse(x)), put: (x) => void w.disk.set(x.id, JSON.stringify(x)), drop: (x) => void w.disk.delete(x.id),
      send: async (x) => {
        w.posts.push(x.body);
        if (w.line === 'down' || (w.line === 'thin' && x.photo)) return { error: { message: NO_LINE } };
        if (w.line === 'lost') { write(x); return { error: { message: NO_ANSWER } }; }
        if (w.line === 'slow' || (w.line === 'heavy' && x.photo)) await new Promise((r) => w.hanging.push(r));
        if (!['up', 'slow', 'heavy', 'thin'].includes(w.line)) return { error: { message: w.line } };
        return { row: write(x) };
      },
      look: async (x) => { w.looks++; if (w.line === 'down') throw new Error(NO_LINE); return w.rows.find((r) => isIt(x, r)) ?? null; },
      cutOff,
      alone: async (name, fn) => { if (!locks) return fn(); if (w.inHand.has(name)) return undefined; w.inHand.add(name); try { return await fn(); } finally { w.inHand.delete(name); } },
      nobody: (x, why) => void w.orphans.push([x.body, why]),
    });
    q.heard = [];
    q.on((n) => { if (n) q.heard.push('row' in n ? n.row.body : `no: ${n.back.body}`); });
    return q;
  };
  w.said = () => w.rows.slice(1).map((r) => r.body);
  return w;
}
const words = (body, more = {}) => ({ user: 'u1', league: 5, team: 1, channel: 'general', body, reply_to: null, after: 50, ...more });
const left = (q) => q.list().map((x) => x.body);

// ───────── on the screen at once, gone when it is there ─────────
{
  const w = world(), q = w.page();
  w.line = 'slow';
  q.say(words('First'));
  assert.deepEqual(left(q), ['First'], 'it is there to be drawn before anything has answered');
  assert.equal(q.list()[0].waiting, undefined);
  // what is said meanwhile waits its turn, and is on the screen under it
  q.say(words('Second')); q.say(words('Third', { channel: 'garry:1' }));
  await settle();
  assert.deepEqual([left(q), w.posts], [['First', 'Second', 'Third'], ['First']]);
  w.line = 'up'; w.hanging.shift()();
  await settle();
  assert.deepEqual([left(q), w.said(), w.posts.length, w.looks, w.disk.size], [[], ['First', 'Second', 'Third'], 3, 0, 0], 'in the order they were said, each once');
  assert.deepEqual(q.heard, ['First', 'Second', 'Third']);
}

// ───────── with no way through it waits, through a closed app too ─────────
{
  const w = world(), q = w.page();
  w.line = 'down';
  q.say(words('From the tunnel')); q.say(words('Still in it'));
  await settle();
  assert.equal(q.list()[0].waiting, undefined, 'a blip is not told of');
  await pass(BLIPS[0] + BLIPS[1] + 1000);
  assert.deepEqual([left(q), q.list()[0].waiting, w.posts], [['From the tunnel', 'Still in it'], NO_LINE, ['From the tunnel']], 'what was said after it waits behind it');
  // the app is closed, and opened out in the open by the same member: another account's sign-in sends nothing of theirs
  const again = w.page();
  w.line = 'up'; w.looks = 0;
  await again.run('somebody else');
  assert.deepEqual(w.said(), []);
  await again.run('u1');
  assert.deepEqual([left(again), w.said()], [[], ['From the tunnel', 'Still in it']]);
  assert.equal(w.looks, 1, 'the one that had gone out was looked for first, the one that had not was not');
}

// ───────── a blip: it goes by itself a moment later, and nobody is told ─────────
{
  const w = world(), q = w.page();
  w.line = 'down';
  q.say(words('On the way out of the door'));
  await settle();
  w.line = 'up';
  await pass(BLIPS[0]);
  assert.deepEqual([left(q), w.said()], [[], ['On the way out of the door']]);
}

// ───────── the answer lost on its way back: found in the chat, never sent twice ─────────
{
  const w = world(), q = w.page();
  w.line = 'lost';
  q.say(words('lol'));
  await settle();
  assert.deepEqual([left(q), q.list()[0].waiting], [['lol'], NO_ANSWER], 'twenty seconds with no answer is long enough to say so');
  w.line = 'up';
  await q.run('u1');
  assert.deepEqual([left(q), w.said(), w.posts.length], [[], ['lol'], 1]);
  // the same word a minute earlier was not it
  assert.equal(w.rows[0].body, 'lol');

  // and one that never got there is sent, though those words are in the chat already
  w.line = 'down';
  q.say(words('lol', { after: 51 }));
  await pass(5000);
  w.line = 'up';
  await q.run('u1');
  assert.deepEqual(w.said(), ['lol', 'lol']);
}

// ───────── seen in the chat before the answer came: that settles it ─────────
{
  const w = world(), q = w.page();
  w.line = 'slow';
  q.say(words('Goal')); q.say(words('Goal'));
  await settle();
  const row = w.write(q.list()[0]);
  // the chat draws the row and not the two of them, and the same words said again are still on their way
  assert.deepEqual([...inChat(q.list(), w.rows).values()].map((r) => r.id), [row.id]);
  q.settle(w.rows);
  assert.equal(q.list().length, 1);
  assert.equal(q.list()[0].after, row.id, 'and its own row will come after this one');
  assert.equal(inChat(q.list(), w.rows).size, 0);
}

// ───────── turned down: the words come back, and what was said after goes on ─────────
{
  const w = world(), q = w.page();
  w.line = 'You can’t post there just now.';
  q.say(words('Not allowed'));
  await settle();
  assert.deepEqual([left(q), q.heard, w.disk.size], [[], ['no: Not allowed'], 0]);
  assert.deepEqual(w.orphans, [['Not allowed', 'You can’t post there just now.']], 'nobody had the chat open: its words are kept');
  const off = q.on((n) => !!n && 'back' in n);
  q.say(words('Nor this'));
  await settle();
  assert.equal(w.orphans.length, 1, 'somebody took these back');
  off();
}

// ───────── taken back ─────────
{
  const w = world(), q = w.page();
  w.line = 'down';
  const x = q.say(words('Better not')); q.say(words('This one is fine'));
  await pass(5000);
  assert.equal(q.take(x.id)?.body, 'Better not');
  w.line = 'up';
  await q.run('u1');
  assert.deepEqual(w.said(), ['This one is fine']);
}

// ───────── last night's: only on the member's word ─────────
{
  const w = world(), q = w.page();
  w.line = 'down';
  q.say(words('What a save'));
  await pass(5000);
  mock.timers.setTime(Date.now() + TOO_OLD);
  w.line = 'up';
  const later = w.page();
  later.say(words('Morning'));
  await settle();
  assert.deepEqual([left(later), w.said()], [['What a save'], ['Morning']], 'it doesn’t go by itself, and holds nothing up');
  later.anyway(later.list()[0].id);
  await settle();
  assert.deepEqual([left(later), w.said()], [[], ['Morning', 'What a save']]);
}

// ───────── a photo: known by its name, and words don't wait behind one ─────────
{
  const w = world(), q = w.page(), photo = (n) => ({ path: `5/1/${n}.webp`, w: 4, h: 3 });
  w.line = 'thin';
  q.say(words('📷 Photo', { photo: photo('rink') })); q.say(words('That is my view tonight'));
  await pass(BLIPS[0] + BLIPS[1] + 1000);
  assert.deepEqual([left(q), w.said(), q.list()[0].waiting], [['📷 Photo'], ['That is my view tonight'], NO_LINE]);
  // the answer lost: it is there under its own name, whatever else was said with no caption
  w.write({ ...words('📷 Photo'), photo: photo('another') });
  w.line = 'lost';
  await q.run('u1');
  assert.equal(left(q).length, 1);
  w.line = 'up';
  const posts = w.posts.length;
  await q.run('u1');
  assert.deepEqual([left(q), w.posts.length - posts, w.rows.filter((r) => r.meta?.image?.path === photo('rink').path).length], [[], 0, 1]);
  // and words are never taken for a photo's
  w.line = 'down';
  q.say(words('📷 Photo', { after: 50 }));
  await pass(5000);
  assert.equal(inChat(q.list(), w.rows).size, 0);
}
// ───────── kept from the AI (§9.164): the mark goes with the words however late they get there, and they are still that message ─────────
{
  const w = world(), q = w.page();
  w.line = 'lost';
  q.say(words('Between us', { no_ai: true }));
  await pass(BLIPS[0] + BLIPS[1] + 1000);
  w.line = 'up';
  await q.run('u1');
  assert.deepEqual([left(q), w.rows.filter((r) => r.body === 'Between us').map((r) => r.meta)], [[], [{ no_ai: true }]]);
  assert.deepEqual([metaOf({}), metaOf({ photo: { path: 'a', w: 1, h: 1 }, no_ai: true })], [null, { image: { path: 'a', w: 1, h: 1 }, no_ai: true }]);
}
for (const locks of [true, false]) {
  const w = world(), q = w.page({ locks }), photo = (n) => ({ path: `5/1/${n}.webp`, w: 4, h: 3 }), up = () => w.posts.filter((b) => b === '📷 Photo').length;
  // a quick one is there before the words about it
  q.say(words('📷 Photo', { photo: photo('quick') })); q.say(words('My seat tonight'));
  await pass(TURN);
  assert.deepEqual([w.said(), left(q)], [['📷 Photo', 'My seat tonight'], []]);
  // one that takes its time is given a moment, and then the words go: these at the foot of the same room, one in another at once
  w.line = 'heavy';
  q.say(words('📷 Photo', { photo: photo('slow') })); q.say(words('To the voice', { channel: 'garry:1' })); q.say(words('And the view')); q.say(words('Of the ice'));
  await settle();
  assert.deepEqual(w.said().slice(2), ['To the voice']);
  await pass(TURN * (AHEAD - 1));
  assert.equal(w.said().length, 3);
  await pass(TURN);
  assert.deepEqual([w.said().slice(3), left(q)], [['And the view', 'Of the ice'], ['📷 Photo']], 'they wait for it once, not each in turn');
  // whatever sets things going again meanwhile, the one on its way is not started a second time, and a second waits for it
  q.say(words('📷 Photo', { photo: photo('next') }));
  await q.run('u1'); await q.run('u1');
  assert.equal(up(), 2);
  w.hanging.shift()();
  await settle();
  assert.deepEqual([up(), left(q)], [3, ['📷 Photo']]);
  w.hanging.shift()();
  await settle();
  assert.deepEqual([w.rows.filter((r) => r.meta).map((r) => r.meta.image.path.slice(4, -5)), left(q)], [['quick', 'slow', 'next'], []]);
}

// ───────── two tabs of one browser ─────────
{
  const w = world(), q = w.page(), other = w.page();
  w.line = 'slow';
  q.say(words('Once'));
  await pass(500);
  other.say(words('And this in the other tab'));
  await pass(5 * TURN);
  assert.deepEqual(w.posts, ['Once'], 'the other tab leaves alone what this one has in hand, and says nothing ahead of it');
  w.line = 'up'; w.hanging.shift()();
  await pass(TURN);
  assert.deepEqual([w.said(), w.posts.length, left(q), left(other)], [['Once', 'And this in the other tab'], 2, [], []]);

  // a tab put to sleep with one in hand doesn't hold up the rest for good
  const asleep = String(q.say(words('In hand')).id);
  await settle();
  w.disk.set(Number(asleep), JSON.stringify({ ...words('Still in hand'), id: Number(asleep), at: Date.now(), tries: 1 }));
  w.inHand.add(asleep);
  const awake = w.page();
  awake.say(words('Anybody there'));
  await pass(TURN * TURNS + 1000);
  assert.deepEqual([w.said().at(-1), left(awake)], ['Anybody there', ['Still in hand']]);
}

// ───────── the browser's locks, and the browsers that have none, lose one, or never say ─────────
{
  let went = 0;
  const fn = async () => { went++; return 'settled'; };
  const tried = async (locks) => { went = 0; let got = 'nothing yet'; oneTab(locks)('a', fn).then((x) => { got = x; }); await settle(); return [got, went]; };
  let held = null;
  const well = (free) => ({ request: async (_, __, f) => { held = f(free ? {} : null); return held; } });
  assert.deepEqual(await tried(well(true)), ['settled', 1]);
  assert.ok(held instanceof Promise, 'the lock is held for as long as the message is in hand');
  assert.deepEqual(await tried(well(false)), [undefined, 0], 'another tab has it');
  assert.deepEqual(await tried(undefined), ['settled', 1]);
  assert.deepEqual(await tried({ request: () => Promise.reject(new Error('no locks here')) }), ['settled', 1]);
  assert.deepEqual(await tried({ request: () => { throw new Error('nor here'); } }), ['settled', 1]);
  // one that never says is waited for this long, and let go of at once if it speaks up after
  let late, got = 'nothing yet';
  went = 0;
  oneTab({ request: (_, __, f) => { late = f; return new Promise(() => {}); } })('a', fn).then((x) => { got = x; });
  await pass(LOCKS - 500);
  assert.deepEqual([got, went], ['nothing yet', 0]);
  await pass(500);
  assert.deepEqual([got, went, late({}), went], ['settled', 1, undefined, 1]);
}

mock.timers.reset();
console.log('unsent tests passed');
