// The script that puts the App Store page's pictures there (scripts/store-pictures.mjs, docs/APP-STORE.md §5), against a stand-in
// for App Store Connect that keeps Apple's own rules: it only looks unless it is told to send, the page is touched only once
// every picture is up, nothing is deleted from the library, a second run sends nothing twice, and a version that is with Apple
// is left alone.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { asker, inOrder, picture, placesFor, plan, send } from '../../scripts/store-pictures.mjs';
import { named } from '../../scripts/asc-key.mjs';

const dir = mkdtempSync(join(tmpdir(), 'store-pictures-'));
const png = (name, width, height, colour = 2) => {
  const b = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13]), Buffer.from('IHDR'), Buffer.alloc(8), Buffer.from([8, colour, 0, 0, 0]), randomBytes(300)]);
  b.writeUInt32BE(width, 16); b.writeUInt32BE(height, 20);
  writeFileSync(join(dir, name), b);
  return join(dir, name);
};

// ---- Apple, as its documentation has it ----
const PHONE = 'IPHONE_MEDIUM', TALL = 'IPHONE_LARGE', PAD = 'IPAD_LARGE', WATCH = 'WATCH_ULTRA';
const spec = (specId, w, h, compatiblePlacementTypes) => ({ specId, dimensions: { minWidth: w, maxWidth: w, minHeight: h, maxHeight: h }, compatiblePlacementTypes, alphaAllowed: false });
const REF = {
  features: [{ featureId: 'APP_STORE_VERSIONS', placementPolicies: [{ placementType: 'APP_SCREENSHOT', groupLimits: [{ groupIds: [PHONE, TALL, PAD, WATCH], maxCount: 10 }] }, { placementType: 'PRODUCT_PAGE_HEADER_ASSET', groupLimits: [{ groupIds: [PHONE, PAD], maxCount: 1 }] }] }],
  placementProfileGroups: [[PHONE, 'IPHONE_APP_STORE'], [TALL, 'IPHONE_APP_STORE'], [PAD, 'IPAD_APP_STORE'], [WATCH, 'WATCH_APP_STORE']].map(([placementProfileGroupId, platform]) => ({ placementProfileGroupId, platform })),
  imageSpecs: [spec('phone', 1206, 2622, ['APP_SCREENSHOT']), spec('tall', 1320, 2868, ['APP_SCREENSHOT']), spec('pad', 2064, 2752, ['APP_SCREENSHOT']), spec('watch', 422, 514, ['APP_SCREENSHOT']), spec('top', 5244, 2950, ['PRODUCT_PAGE_HEADER_ASSET'])],
  placementTypes: [
    { placementTypeId: 'APP_SCREENSHOT', specMappings: [{ placementGroupId: TALL, specs: ['tall', 'phone'] }, { placementGroupId: PHONE, specs: ['phone'] }, { placementGroupId: PAD, specs: ['pad'] }, { placementGroupId: WATCH, specs: ['watch'] }] },
    { placementTypeId: 'PRODUCT_PAGE_HEADER_ASSET', specMappings: [{ placementGroupId: PHONE, specs: ['top'] }, { placementGroupId: PAD, specs: ['top'] }] },
  ],
};
function apple({ state = 'PREPARE_FOR_SUBMISSION', broken = null } = {}) {
  const world = { images: new Map(), placements: [], writes: [], parts: new Map(), keyWent: false, touchedEarly: false, broken };
  let n = 0;
  for (const [group, size] of [[PHONE, 'phone'], [PAD, 'pad']]) for (let i = 1; i <= 9; i++) {
    const id = `old-${group}-${i}`;
    world.images.set(id, { fileName: `old-${i}.png`, referenceName: null, state: 'PREPARE_FOR_SUBMISSION', specId: size, category: 'APP_SCREENSHOTS_AND_PREVIEWS' });
    world.placements.push({ id: `on-${id}`, type: 'APP_SCREENSHOT', group, image: id });
  }
  const image = (id) => ({ type: 'appAssetLibraryImages', id, attributes: world.images.get(id) });
  const no = (res, status, code, detail) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ errors: [{ status: `${status}`, code, title: code, detail }] })); };
  const server = createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks), u = new URL(req.url, 'http://x'), path = u.pathname, q = (k) => u.searchParams.get(k), yes = (data, status = 200, more = {}) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ data, ...more })); };
    if (path.startsWith('/blob/')) {   // the upload host: Apple's docs send no key there
      if (req.headers.authorization) world.keyWent = true;
      const [, , id, at] = path.split('/'); world.parts.set(`${id}/${at}`, raw); res.writeHead(200); return res.end();
    }
    if (req.headers.authorization !== 'Bearer a-token') return no(res, 401, 'NOT_AUTHORIZED', 'no');
    if (req.method !== 'GET') world.writes.push(`${req.method} ${path}`);
    const body = raw.length ? JSON.parse(raw).data : null;
    if (path === '/apps/1/appStoreVersions') return yes([{ id: 'mac', attributes: { platform: 'MAC_OS', versionString: '9', appVersionState: 'PREPARE_FOR_SUBMISSION' } }, { id: 'v', attributes: { platform: 'IOS', versionString: '1.0.1', appVersionState: state } }]);
    if (path === '/appAssetLibraryRefData') return yes([{ id: '1', attributes: REF }]);
    if (path === '/apps/1/assetLibrary') return yes({ id: 'lib' });
    if (path === '/appStoreVersions/v/appStoreVersionLocalizations') return yes([{ id: 'en', attributes: { locale: 'en-US' } }]);
    if (path === '/appAssetLibraries/lib/images') return yes([...world.images.keys()].map(image).filter((i) => i.attributes.referenceName === q('filter[referenceName]')));
    if (path === '/appAssetLibraryImages' && req.method === 'POST') {
      const id = `new-${++n}`, size = body.attributes.fileSize, half = Math.floor(size / 2), url = `http://127.0.0.1:${server.address().port}/blob/${id}`;
      world.images.set(id, { ...body.attributes, state: 'AWAITING_UPLOAD', specId: null });
      return yes({ id, attributes: { uploadOperations: [{ method: 'PUT', url: `${url}/0`, offset: 0, length: half, requestHeaders: [{ name: 'Content-Type', value: 'image/png' }] }, { method: 'PUT', url: `${url}/1`, offset: half, length: size - half, requestHeaders: [] }] } }, 201);
    }
    const one = path.match(/^\/appAssetLibraryImages\/([^/]+)$/)?.[1];
    if (one && req.method === 'PATCH') {
      const i = world.images.get(one), got = Buffer.concat([world.parts.get(`${one}/0`) ?? Buffer.alloc(0), world.parts.get(`${one}/1`) ?? Buffer.alloc(0)]);
      if (got.length !== i.fileSize) return no(res, 409, 'STATE_ERROR', 'the bytes received do not match');
      Object.assign(i, { state: 'UPLOAD_COMPLETE', size: `${got.readUInt32BE(16)}x${got.readUInt32BE(20)}`, looked: 0 });
      return yes(image(one));
    }
    if (one) {
      const i = world.images.get(one);
      if (i.state === 'UPLOAD_COMPLETE' && i.looked++ > 0) Object.assign(i, world.broken === i.fileName ? { state: 'FAILED', stateDetails: { errors: [{ code: 'IMAGE_CORRUPT' }] } } : { state: 'PREPARE_FOR_SUBMISSION', specId: REF.imageSpecs.find((s) => `${s.dimensions.minWidth}x${s.dimensions.minHeight}` === i.size).specId });
      return yes(image(one));
    }
    if (path === '/appStoreVersionLocalizations/en/placements') {
      const has = world.placements.filter((p) => p.type === q('filter[placementType]') && (!q('filter[placementGroup]') || p.group === q('filter[placementGroup]')));
      return yes(has.map((p) => ({ id: p.id, attributes: { placementType: p.type, placementGroup: p.group }, relationships: { image: { data: { type: 'appAssetLibraryImages', id: p.image } } } })), 200, { included: has.map((p) => image(p.image)) });
    }
    if (path === '/appAssetLibraryPlacements' && req.method === 'POST') {
      const { placementType: type, placementGroup: group } = body.attributes, id = body.relationships.image.data.id, i = world.images.get(id);
      if (i.state !== 'PREPARE_FOR_SUBMISSION') world.touchedEarly = true;
      if ((type === 'APP_SCREENSHOT') !== (i.category === 'APP_SCREENSHOTS_AND_PREVIEWS')) return no(res, 409, 'ENTITY_ERROR.ATTRIBUTE.INVALID', 'the category does not match');
      if (world.placements.filter((p) => p.type === type && p.group === group).length >= (type === 'APP_SCREENSHOT' ? 10 : 1)) return no(res, 409, 'STATE_ERROR', 'the group is full');
      world.placements.unshift({ id: `at-${++n}`, type, group, image: id });   // not in the order they were made, so the ordering request matters
      return yes({ id: world.placements[0].id }, 201);
    }
    const gone = path.match(/^\/appAssetLibraryPlacements\/([^/]+)$/)?.[1];
    if (gone && req.method === 'DELETE') {
      if ([...world.images.values()].some((i) => ['AWAITING_UPLOAD', 'UPLOAD_COMPLETE'].includes(i.state))) world.touchedEarly = true;
      world.placements = world.placements.filter((p) => p.id !== gone); res.writeHead(204); return res.end();
    }
    if (path === '/appAssetLibraryPlacementOrderingRequests') {
      const ids = body.relationships.orderedPlacements.data.map((d) => d.id), group = body.attributes.placementGroup;
      world.placements = [...world.placements.filter((p) => p.group !== group || p.type !== 'APP_SCREENSHOT'), ...ids.map((id) => world.placements.find((p) => p.id === id))];
      return yes({ id: 'order' }, 201);
    }
    return no(res, 404, 'NOT_FOUND', path);
  });
  world.shown = (group, type = 'APP_SCREENSHOT') => world.placements.filter((p) => p.group === group && p.type === type).map((p) => { const i = world.images.get(p.image); return i.referenceName?.split(' ')[0] ?? i.fileName; });
  return new Promise((ready) => server.listen(0, '127.0.0.1', () => ready({ world, server, ask: asker(() => 'a-token', `http://127.0.0.1:${server.address().port}`) })));
}

const shots = ['home', 'bracket', 'squares', 'question', 'table', 'chat', 'written', 'lineup', 'night'];
const files = shots.flatMap((s, i) => [png(`iphone-${i + 1}-${s}.png`, 1206, 2622), png(`ipad-${i + 1}-${s}.png`, 2064, 2752)]);
const pictures = inOrder(files.map((f) => f.slice(dir.length + 1))).map((f) => picture(join(dir, f)));
const named9 = (kind) => shots.map((s, i) => `${kind}-${i + 1}-${s}`);
const top = picture(png('header.png', 5244, 2950));

// the folder: the numbered ones in their order, ten after nine, and the loose ones left out
assert.deepEqual(inOrder(['iphone-10-more.png', 'raw-iphone-home.png', 'iphone-2-b.png', 'iphone-1-a.png', 'notes.txt', '.DS_Store']), ['iphone-1-a.png', 'iphone-2-b.png', 'iphone-10-more.png']);
assert.throws(() => picture(png('clear.png', 1206, 2622, 6)), /transparency/);
writeFileSync(join(dir, 'not.png'), 'GIF89a and then some more of it'); assert.throws(() => picture(join(dir, 'not.png')), /not a PNG/);
// a place on the page is Apple's to say: phones and tablets only, and only where the size fits
assert.deepEqual(placesFor(REF, 'APP_SCREENSHOT', { width: 1206, height: 2622 }).map((p) => p.group), [TALL, PHONE]);
assert.deepEqual(placesFor(REF, 'APP_SCREENSHOT', { width: 422, height: 514 }), []);
assert.deepEqual(placesFor(REF, 'PRODUCT_PAGE_HEADER_ASSET', top).map((p) => [p.group, p.most]), [[PHONE, 1], [PAD, 1]]);

{ // looking changes nothing, and says what is there and what would be
  const { world, server, ask } = await apple();
  const p = await plan({ ask, appId: '1', pictures, header: top });
  assert.equal(p.version, '1.0.1'); assert.deepEqual(world.writes, []);
  assert.deepEqual(p.pages[0].spots.map((s) => [s.group, s.type, s.now.length, s.next.length]), [[PHONE, 'APP_SCREENSHOT', 9, 9], [PAD, 'APP_SCREENSHOT', 9, 9], [PHONE, 'PRODUCT_PAGE_HEADER_ASSET', 0, 1], [PAD, 'PRODUCT_PAGE_HEADER_ASSET', 0, 1]], 'where the page has pictures of that kind already');
  // sending: all nine in order in both places, the header in both, the old ones off the page and still in the library
  await send({ ask, plan: p, pause: 1 });
  assert.deepEqual(world.shown(PHONE), named9('iphone')); assert.deepEqual(world.shown(PAD), named9('ipad'));
  assert.deepEqual([world.shown(PHONE, 'PRODUCT_PAGE_HEADER_ASSET'), world.shown(PAD, 'PRODUCT_PAGE_HEADER_ASSET')], [['header'], ['header']]);
  assert.equal([...world.images.keys()].filter((k) => k.startsWith('old-')).length, 18, 'nothing leaves the library');
  assert.equal([...world.images.keys()].filter((k) => k.startsWith('new-')).length, 19, 'the header went up once for both places');
  assert.ok(!world.touchedEarly, 'the page was not touched before every picture was ready');
  assert.ok(!world.keyWent, 'the key never goes to the upload address');
  // again: nothing to do, nothing done
  const before = world.writes.length;
  await send({ ask, plan: await plan({ ask, appId: '1', pictures, header: top }), pause: 1 });
  assert.equal(world.writes.length, before, 'a second run sends nothing twice');
  // one picture drawn again: only that one goes up, and it takes its own place
  png('iphone-3-squares.png', 1206, 2622);
  const redrawn = pictures.map((x) => (x.file === 'iphone-3-squares.png' ? picture(join(dir, x.file)) : x));
  await send({ ask, plan: await plan({ ask, appId: '1', pictures: redrawn }), pause: 1 });
  assert.deepEqual(world.shown(PHONE), named9('iphone'));
  assert.deepEqual(world.writes.slice(before).map((w) => w.split('/')[1]).sort(), ['appAssetLibraryImages', 'appAssetLibraryImages', 'appAssetLibraryPlacementOrderingRequests', 'appAssetLibraryPlacements', 'appAssetLibraryPlacements']);
  server.close();
}
{ // a picture Apple can't use stops it with the page as it was, and the next run sends only what is missing
  const { world, server, ask } = await apple({ broken: 'ipad-4-question.png' });
  await assert.rejects(async () => send({ ask, plan: await plan({ ask, appId: '1', pictures }), pause: 1 }), /could not use ipad-4-question\.png.*IMAGE_CORRUPT.*not touched/);
  assert.deepEqual(world.shown(PHONE), shots.map((_, i) => `old-${i + 1}.png`)); assert.ok(!world.writes.some((w) => w.includes('Placement')));
  const up = () => world.writes.filter((w) => w === 'POST /appAssetLibraryImages').length, first = up();
  await new Promise((done) => setTimeout(done, 50));   // the ones already on their way land
  world.broken = null;
  await send({ ask, plan: await plan({ ask, appId: '1', pictures }), pause: 1 });
  assert.deepEqual([world.shown(PHONE), world.shown(PAD)], [named9('iphone'), named9('ipad')]);
  assert.ok(up() - first <= 18 - first + 1, `${up() - first} went up again after ${first}`);
  server.close();
}
for (const state of ['WAITING_FOR_REVIEW', 'IN_REVIEW', 'READY_FOR_DISTRIBUTION']) {
  const { world, server, ask } = await apple({ state });
  await assert.rejects(plan({ ask, appId: '1', pictures }), new RegExp(`1\\.0\\.1 is ${state}`)); assert.deepEqual(world.writes, []);
  server.close();
}
{ // a size no place takes is said before anything goes up, and a refused key is said without the key
  const { world, server, ask } = await apple();
  await assert.rejects(plan({ ask, appId: '1', pictures: [picture(png('iphone-1-odd.png', 1000, 2000))] }), /takes 1000 x 2000 \(iphone-1-odd\.png\)/); assert.deepEqual(world.writes, []);
  await assert.rejects(plan({ ask: asker(() => 'SECRET', `http://127.0.0.1:${server.address().port}`), appId: '1', pictures }), (e) => /the key was refused/.test(e.message) && !/SECRET/.test(e.message));
  server.close();
}
// the key's names come from the shell, or from the small file on the Mac, three lines of it and no others
writeFileSync(join(dir, 'asc.env'), 'ASC_KEY_ID="K1"\nASC_ISSUER_ID=I1\r\nASC_KEY_PATH="/a b/AuthKey_K1.p8"\nPATH=/evil\n');
const got = named({ HOME: '/x' }, join(dir, 'asc.env'));
assert.deepEqual([got.ASC_KEY_ID, got.ASC_ISSUER_ID, got.ASC_KEY_PATH, got.PATH], ['K1', 'I1', '/a b/AuthKey_K1.p8', undefined]);
assert.equal(named({ ASC_KEY_ID: 'mine' }, join(dir, 'asc.env')).ASC_KEY_ID, 'mine'); assert.deepEqual(named({}, join(dir, 'none')), {});
rmSync(dir, { recursive: true });
console.log('store pictures: ok');
