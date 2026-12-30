// The script that puts a build and its notes for the reviewer on the App Store page (scripts/store-build.mjs, docs/APP-STORE.md §4),
// against a stand-in for App Store Connect that keeps Apple's own rules: it only looks unless it is told to send, the build goes
// first and the notes only once the page carries it, a build Apple hasn't finished reading never goes, a version that is with
// Apple is left alone, nothing is ever submitted, and the reviewer's sign-in, which sits in the same box as the notes, is
// never asked for, read or written.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { asker } from '../../scripts/store-pictures.mjs';
import { MOST, NOTES, look, mark, notesFrom, send } from '../../scripts/store-build.mjs';

const SECRET = 'the-reviewers-password';

// ---- Apple, as its documentation has it ----
function apple({ state = 'PREPARE_FOR_SUBMISSION', reading = false, stuck = false, deaf = false, filled = true, crlf = false, on = 'b13' } = {}) {
  const build = (id, version, of, processingState = 'VALID', expired = false) => ({ id, of, attributes: { version, processingState, expired, uploadedDate: `2026-12-${version}T03:47:56-08:00`, minOsVersion: '17.0' } });
  const world = {
    on, writes: [], asked: [], sent: [],
    builds: [build('b12', '12', '1.0.1'), build('b14', '14', '1.0.1', reading ? 'PROCESSING' : 'VALID'), build('b13', '13', '1.0.1'), build('b11', '11', '1.0.1', 'VALID', true), build('b10', '10', '1.0.1', 'INVALID'), build('old14', '14', '1.0')],
    review: filled ? { contactEmail: 'hello@superpoolsai.com', demoAccountName: 'someone', demoAccountPassword: SECRET, demoAccountRequired: true, notes: 'Notes written for build 13.' } : null,
  };
  const no = (res, status, code, detail) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ errors: [{ status: `${status}`, code, title: code, detail }] })); };
  const server = createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks), u = new URL(req.url, 'http://x'), path = u.pathname, q = (k) => u.searchParams.get(k), yes = (data, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ data, links: {} })); };
    if (req.headers.authorization !== 'Bearer a-token') return no(res, 401, 'NOT_AUTHORIZED', 'no');
    world.asked.push(`${req.method} ${path}${u.search}`);
    if (req.method !== 'GET') world.writes.push(`${req.method} ${path}`);
    const body = raw.length ? JSON.parse(raw).data : null;
    if (path === '/apps/1/appStoreVersions') return yes([{ id: 'mac', attributes: { platform: 'MAC_OS', versionString: '9', appVersionState: 'PREPARE_FOR_SUBMISSION' } }, { id: 'v', attributes: { platform: 'IOS', versionString: '1.0.1', appVersionState: state } }]);
    if (path === '/builds') {
      // a sparse answer, as Apple gives one: only the fields that were asked for
      const fields = (q('fields[builds]') ?? '').split(',');
      return yes(world.builds.filter((b) => q('filter[app]') === '1' && b.of === q('filter[preReleaseVersion.version]')).map((b) => ({ type: 'builds', id: b.id, attributes: Object.fromEntries(Object.entries(b.attributes).filter(([k]) => fields.includes(k))) })));
    }
    if (path === '/appStoreVersions/v/relationships/build' && req.method === 'GET') return yes(world.on && { type: 'builds', id: world.on });
    if (path === '/appStoreVersions/v/relationships/build' && req.method === 'PATCH') {
      const b = world.builds.find((x) => x.id === body?.id);
      if (state !== 'PREPARE_FOR_SUBMISSION') return no(res, 409, 'STATE_ERROR', 'the version is not editable');
      if (!b || b.of !== '1.0.1' || b.attributes.processingState !== 'VALID' || b.attributes.expired) return no(res, 409, 'ENTITY_ERROR.RELATIONSHIP.INVALID', 'the build can not be attached');
      if (!stuck) world.on = b.id;
      return yes({ type: 'builds', id: world.on });
    }
    if (path === '/appStoreVersions/v/relationships/appStoreReviewDetail') return yes(world.review && { type: 'appStoreReviewDetails', id: 'r' });
    if (path === '/appStoreReviewDetails/r' && world.review && req.method === 'GET') {
      const fields = q('fields[appStoreReviewDetails]')?.split(',');
      const all = { ...world.review, notes: crlf ? world.review.notes.replace(/\n/g, '\r\n') : world.review.notes };
      return yes({ type: 'appStoreReviewDetails', id: 'r', attributes: fields ? Object.fromEntries(Object.entries(all).filter(([k]) => fields.includes(k))) : all });
    }
    if (path === '/appStoreReviewDetails/r' && world.review && req.method === 'PATCH') {
      world.sent.push(Object.keys(body.attributes));
      if (!deaf) Object.assign(world.review, body.attributes);
      return yes({ type: 'appStoreReviewDetails', id: 'r', attributes: world.review });
    }
    return no(res, 404, 'NOT_FOUND', path);
  });
  return new Promise((ready) => server.listen(0, '127.0.0.1', () => ready({ world, server, ask: asker(() => 'a-token', `http://127.0.0.1:${server.address().port}`) })));
}
const NEW = 'Notes written for build 14.\n\nA second paragraph.';
const seen = (x) => JSON.stringify(x);

// ---- the notes themselves, as the repo has them ----
const notes = notesFrom();
assert.ok(notes.length <= MOST, 'the box takes 4,000 characters');
assert.ok(!/[^\n]\n[^\n]/.test(notes), 'a paragraph is one line: the box keeps a line end where it is given one');
assert.ok(!/[^\x20-\x7e\n]/.test(notes), 'plain letters only, so they arrive as they were written');
// one copy: the docs point at the file, and neither carries a text of its own that could fall behind
for (const doc of ['docs/APP-STORE.md', 'docs/SUBMIT.md']) {
  const text = readFileSync(join(NOTES, '..', '..', doc), 'utf8');
  assert.ok(text.includes('docs/app-review-notes.txt'), `${doc} says where the notes are`);
  assert.ok(!text.includes(notes.slice(0, 40)), `${doc} carries no copy of the notes`);
}
const dir = mkdtempSync(join(tmpdir(), 'store-build-'));
const file = (name, text) => { writeFileSync(join(dir, name), text); return join(dir, name); };
assert.equal(notesFrom(file('a.txt', '\r\n  One.\r\n\r\nTwo.  \r\n')), 'One.\n\nTwo.', 'as the box keeps them');
assert.throws(() => notesFrom(file('long.txt', 'x'.repeat(MOST + 1))), /4001 characters and the box takes 4000/);
assert.throws(() => notesFrom(file('none.txt', ' \n')), /is empty/);
assert.notEqual(mark('a'), mark('b')); assert.equal(mark(notes).length, 12);

{ // looking changes nothing, and says what is there and what would be
  const { world, server, ask } = await apple();
  const l = await look({ ask, appId: '1', build: '14', notes: NEW });
  assert.deepEqual(world.writes, []);
  assert.deepEqual([l.version, l.state, l.now.number, l.want.number, l.why], ['1.0.1', 'PREPARE_FOR_SUBMISSION', '13', '14', '']);
  assert.deepEqual(l.held.map((b) => [b.number, b.state, b.expired]), [['14', 'VALID', false], ['13', 'VALID', false], ['12', 'VALID', false], ['11', 'VALID', true], ['10', 'INVALID', false]], 'this version’s builds only, the newest first');
  assert.equal(l.review.notes, 'Notes written for build 13.');
  assert.ok(!seen(l).includes(SECRET) && !seen(l).includes('someone'), 'the sign-in is not in what was read');
  // with no build named it is a look and nothing else
  const bare = await look({ ask, appId: '1', notes: NEW });
  assert.deepEqual([bare.want, bare.why], [null, '']);
  await assert.rejects(send({ ask, look: bare }), /say which build/);
  assert.deepEqual(world.writes, []);
  // sending: the build, then the notes, and nothing else in the box
  const said = [];
  await send({ ask, look: l, say: (s) => said.push(s) });
  assert.deepEqual(world.writes, ['PATCH /appStoreVersions/v/relationships/build', 'PATCH /appStoreReviewDetails/r'], 'the build first, then the notes');
  assert.equal(world.on, 'b14'); assert.equal(world.review.notes, NEW);
  assert.deepEqual(world.sent, [['notes']], 'only the notes were written');
  assert.deepEqual([world.review.demoAccountName, world.review.demoAccountPassword, world.review.contactEmail], ['someone', SECRET, 'hello@superpoolsai.com'], 'the sign-in and the contact are as they were');
  assert.deepEqual(said, ['Build 14 is on the page, in place of 13.', 'The notes are on the page, 48 characters.']);
  // again: nothing to do, nothing done
  await send({ ask, look: await look({ ask, appId: '1', build: 14, notes: NEW }), say: (s) => said.push(s) });
  assert.equal(world.writes.length, 2, 'a second run sends nothing twice');
  assert.deepEqual(said.slice(2), ['Build 14 was on the page already.', 'The notes were on the page already.']);
  // the notes alone, when a later commit changed them for the same build
  await send({ ask, look: await look({ ask, appId: '1', build: 14, notes: `${NEW}\n\nA third.` }) });
  assert.deepEqual(world.writes.slice(2), ['PATCH /appStoreReviewDetails/r']);
  // the sign-in was never asked for, and nothing was ever submitted
  for (const a of world.asked.filter((x) => x.includes('/appStoreReviewDetails/') && x.startsWith('GET'))) assert.ok(a.endsWith('?fields[appStoreReviewDetails]=notes'), a);
  assert.ok(!world.asked.some((a) => /submission/i.test(a)), 'nothing is submitted for review');
  server.close();
}

{ // a build Apple is still reading does not go, and neither do notes written for it
  const { world, server, ask } = await apple({ reading: true });
  const l = await look({ ask, appId: '1', build: '14', notes: NEW });
  assert.match(l.why, /still reading build 14/);
  await assert.rejects(send({ ask, look: l }), /still reading build 14/);
  // nor one Apple doesn't hold for this version, one that expired, or one it couldn't use
  for (const [n, why] of [['99', /holds no build 99 of 1\.0\.1: it holds 14, 13, 12, 11, 10/], ['11', /build 11 has expired/], ['10', /could not use build 10 \(INVALID\)/]]) {
    await assert.rejects(look({ ask, appId: '1', build: n, notes: NEW }).then((x) => send({ ask, look: x })), why);
  }
  assert.deepEqual(world.writes, []); assert.equal(world.review.notes, 'Notes written for build 13.');
  server.close();
}

{ // a version that is with Apple is left alone
  const { world, server, ask } = await apple({ state: 'WAITING_FOR_REVIEW' });
  await assert.rejects(look({ ask, appId: '1', build: '14', notes: NEW }), /no version’s page can be changed now: 1\.0\.1 is WAITING_FOR_REVIEW/);
  assert.deepEqual(world.writes, []);
  server.close();
}

{ // the page didn't take the build: it says so, and the notes for it stay home
  const { world, server, ask } = await apple({ stuck: true });
  await assert.rejects(send({ ask, look: await look({ ask, appId: '1', build: '14', notes: NEW }) }), /does not carry build 14 .* notes were left as they were/);
  assert.deepEqual(world.writes, ['PATCH /appStoreVersions/v/relationships/build']); assert.equal(world.review.notes, 'Notes written for build 13.');
  server.close();
}

{ // the page didn't keep the notes: it says so
  const { server, ask } = await apple({ deaf: true });
  await assert.rejects(send({ ask, look: await look({ ask, appId: '1', build: '14', notes: NEW }) }), /not the ones that were sent/);
  server.close();
}

{ // nobody has filled the box in: nothing is half done
  const { world, server, ask } = await apple({ filled: false });
  const l = await look({ ask, appId: '1', build: '14', notes: NEW });
  assert.equal(l.review, null);
  await assert.rejects(send({ ask, look: l }), /App Review Information/);
  assert.deepEqual(world.writes, []); assert.equal(world.on, 'b13');
  server.close();
}

{ // no build on the page yet, and Apple's own line ends: the same notes are the same notes
  const { world, server, ask } = await apple({ on: null, crlf: true });
  world.review.notes = NEW;
  const l = await look({ ask, appId: '1', build: '14', notes: NEW }), said = [];
  assert.equal(l.now, null);
  await send({ ask, look: l, say: (s) => said.push(s) });
  assert.deepEqual(world.writes, ['PATCH /appStoreVersions/v/relationships/build']);
  assert.deepEqual(said, ['Build 14 is on the page.', 'The notes were on the page already.']);
  server.close();
}

rmSync(dir, { recursive: true, force: true });
console.log('store build: ok');
