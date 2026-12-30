// The App Store page's pictures, put there with the App Store Connect key (docs/APP-STORE.md §5).
//
//   node scripts/store-pictures.mjs <folder>                       what the page has and what would take its place; changes nothing
//   node scripts/store-pictures.mjs <folder> --header <file.png>   the same, with the wide picture for the top of the page
//   ... --send                                                     puts them on the page. Only when Patrick asks.
//
// Every picture goes up first, and the page is touched only once Apple has taken them all. What was on it comes off the page
// and stays in the app's library at Apple, where it can be put back. A run that broke off picks up where it was. Nothing here
// submits a version for review, and a version that is with Apple already is left alone.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { token, fromEnv, ourApp } from './asc-key.mjs';

// the versions whose page can still be changed: not sent yet, or sent back
const OPEN = ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY'];
const SCREEN = { type: 'APP_SCREENSHOT', category: 'APP_SCREENSHOTS_AND_PREVIEWS' }, HEADER = { type: 'PRODUCT_PAGE_HEADER_ASSET', category: 'CREATIVE_ASSETS' };
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// a picture as Apple will see it: a PNG says its size in its first bytes, and whether parts of it can be seen through
export function picture(path) {
  const bytes = readFileSync(path), file = basename(path);
  if (bytes.length < 26 || bytes.toString('latin1', 1, 4) !== 'PNG') throw new Error(`${file} is not a PNG`);
  if (bytes[25] === 4 || bytes[25] === 6) throw new Error(`${file} has transparency, which Apple refuses`);
  const name = file.replace(/\.png$/i, '');
  // the name it goes by in Apple's library, with a mark of its own contents: the same picture is never sent twice
  return { file, name, bytes, width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), known: `${name} ${createHash('sha256').update(bytes).digest('hex').slice(0, 12)}` };
}
// the numbered ones, in their order (iphone-1-home.png); anything else in the folder stays home
export const inOrder = (names) => names.map((n) => [n, /^[a-z]+-(\d+)-.+\.png$/i.exec(n)]).filter(([, m]) => m).sort((a, b) => a[1][1] - b[1][1]).map(([n]) => n);

// Which places on the page take a picture of this size. Apple keeps the list and adds to it with each new phone, so it is read,
// never written down here.
export function placesFor(ref, type, { width, height }) {
  const fits = ({ dimensions: d }) => d.minWidth <= width && width <= d.maxWidth && d.minHeight <= height && height <= d.maxHeight;
  const specs = ref.imageSpecs.filter((s) => s.compatiblePlacementTypes.includes(type) && fits(s)).map((s) => s.specId);
  const limits = ref.features.find((f) => f.featureId === 'APP_STORE_VERSIONS').placementPolicies.filter((p) => p.placementType === type).flatMap((p) => p.groupLimits);
  const platform = (g) => ref.placementProfileGroups.find((p) => p.placementProfileGroupId === g)?.platform ?? '';
  return ref.placementTypes.find((t) => t.placementTypeId === type).specMappings
    .filter((m) => m.specs.some((s) => specs.includes(s)) && /^(IPHONE|IPAD)_APP_STORE$/.test(platform(m.placementGroupId)))
    .map((m) => ({ group: m.placementGroupId, specs: m.specs, most: limits.find((l) => l.groupIds.includes(m.placementGroupId))?.maxCount ?? 0 }))
    .filter((m) => m.most > 0);
}

// One question to App Store Connect. What it answers with is quoted by its code and its words; the key is in neither.
export function asker(jwt, api = 'https://api.appstoreconnect.apple.com/v1') {
  return async function ask(method, path, body) {
    for (let left = 3; ; left--) {
      const r = await fetch(path.startsWith('http') ? path : `${api}${path}`, { method, headers: { authorization: `Bearer ${jwt()}`, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
      if (r.ok) return r.status === 204 ? null : r.json();
      if (method === 'GET' && left > 1 && (r.status === 429 || r.status >= 500)) { await wait(2000); continue; }
      const said = await r.json().catch(() => ({}));
      const why = r.status === 401 ? 'the key was refused' : r.status === 403 ? 'the key’s role may not do this' : (said.errors ?? []).map((e) => `${e.code}: ${e.detail ?? e.title}`).join('; ') || `status ${r.status}`;
      throw new Error(`App Store Connect, ${method} ${path.replace(api, '').split('?')[0]}: ${why}`);
    }
  };
}
export async function all(ask, path) {
  const data = [], included = [];
  for (let next = path; next;) { const j = await ask('GET', next); data.push(...j.data); included.push(...(j.included ?? [])); next = j.links?.next; }
  return { data, included };
}

// The iPhone and iPad version whose page can still be changed. One that is with Apple is nobody's to touch from here.
export async function openVersion(ask, appId) {
  const versions = (await all(ask, `/apps/${appId}/appStoreVersions?fields[appStoreVersions]=platform,versionString,appVersionState&limit=20`)).data.filter((v) => v.attributes.platform === 'IOS');
  const version = versions.find((v) => OPEN.includes(v.attributes.appVersionState));
  if (!version) throw new Error(`no version’s page can be changed now: ${versions.map((v) => `${v.attributes.versionString} is ${v.attributes.appVersionState}`).join(', ') || 'there is none'}`);
  return version;
}

// What the page has and what would take its place: read, and nothing else.
export async function plan({ ask, appId, pictures, header }) {
  const version = await openVersion(ask, appId);
  const ref = (await ask('GET', '/appAssetLibraryRefData?filter[features]=APP_STORE_VERSIONS')).data[0].attributes;
  const library = (await ask('GET', `/apps/${appId}/assetLibrary`)).data.id;
  const pages = [];
  for (const l of (await all(ask, `/appStoreVersions/${version.id}/appStoreVersionLocalizations?fields[appStoreVersionLocalizations]=locale&limit=50`)).data) {
    const has = async ({ type }) => {
      const { data, included } = await all(ask, `/appStoreVersionLocalizations/${l.id}/placements?filter[placementType]=${type}&sort=placementGroupPosition&include=image&fields[appAssetLibraryImages]=fileName,referenceName&limit=50`);
      return data.map((p) => { const image = p.relationships?.image?.data?.id, a = included.find((i) => i.id === image)?.attributes; return { id: p.id, group: p.attributes.placementGroup, image, name: a?.referenceName || a?.fileName || 'unnamed' }; });
    };
    const spots = [];
    const screens = await has(SCREEN);
    for (const size of new Set(pictures.map((p) => `${p.width} x ${p.height}`))) {
      const these = pictures.filter((p) => `${p.width} x ${p.height}` === size), open = placesFor(ref, SCREEN.type, these[0]);
      // a size more than one place takes goes where the page has pictures of that kind already
      const place = open.find((o) => screens.some((s) => s.group === o.group)) ?? open[0];
      if (!place) throw new Error(`no place on the page takes ${size} (${these.map((p) => p.file).join(', ')})`);
      if (these.length > place.most) throw new Error(`${place.group} takes ${place.most} pictures, and the folder has ${these.length}`);
      spots.push({ ...SCREEN, ...place, now: screens.filter((s) => s.group === place.group), next: these });
    }
    if (header) {
      const open = placesFor(ref, HEADER.type, header), tops = await has(HEADER);
      if (!open.length) throw new Error(`no header takes ${header.width} x ${header.height}`);
      for (const place of open) spots.push({ ...HEADER, ...place, now: tops.filter((s) => s.group === place.group), next: [header] });
    }
    const filled = new Set(spots.map((s) => s.group));
    pages.push({ id: l.id, locale: l.attributes.locale, spots, left: screens.filter((s) => !filled.has(s.group)) });
  }
  return { version: version.attributes.versionString, state: version.attributes.appVersionState, library, pages };
}

// Puts them there: every picture up and taken by Apple, then each place on the page in turn.
export async function send({ ask, plan: { library, pages }, say = () => {}, pause = 3000 }) {
  const images = new Map();   // a picture's known name to its id in Apple's library
  const wanted = new Map();   // the same picture in two places goes up once, and has to suit both
  for (const s of pages.flatMap((p) => p.spots)) for (const x of s.next) wanted.set(x.known, { ...x, category: s.category, suits: [...(wanted.get(x.known)?.suits ?? []), s.specs] });
  const queue = [...wanted.values()];
  await Promise.all([1, 2, 3].map(async () => { for (let p; (p = queue.shift());) images.set(p.known, await taken({ ask, library, p, say, pause })); }));
  for (const page of pages) for (const spot of page.spots) {
    const next = spot.next.map((p) => images.get(p.known)), keep = spot.now.filter((n) => next.includes(n.image));
    // the ones coming off go first: a place holds ten, and the old set and the new are more
    for (const n of spot.now) if (!keep.includes(n)) await ask('DELETE', `/appAssetLibraryPlacements/${n.id}`);
    const at = new Map(keep.map((n) => [n.image, n.id]));
    for (const image of next) if (!at.has(image)) at.set(image, (await ask('POST', '/appAssetLibraryPlacements', { data: { type: 'appAssetLibraryPlacements', attributes: { placementType: spot.type, placementGroup: spot.group },
      relationships: { image: { data: { type: 'appAssetLibraryImages', id: image } }, appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: page.id } } } } })).data.id);
    const read = async () => (await all(ask, `/appStoreVersionLocalizations/${page.id}/placements?filter[placementType]=${spot.type}&filter[placementGroup]=${spot.group}&sort=placementGroupPosition&limit=50`)).data.map((p) => p.id);
    const order = next.map((image) => at.get(image)), same = (ids) => ids.join() === order.join();
    if (!same(await read())) {
      await ask('POST', '/appAssetLibraryPlacementOrderingRequests', { data: { type: 'appAssetLibraryPlacementOrderingRequests', attributes: { placementGroup: spot.group },
        relationships: { orderedPlacements: { data: order.map((id) => ({ type: 'appAssetLibraryPlacements', id })) }, appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: page.id } } } } });
      if (!same(await read())) throw new Error(`${page.locale}, ${spot.group}: the page is not in the order asked for; look at it in App Store Connect`);
    }
    say(`${page.locale}, ${spot.group}: ${spot.next.map((p) => p.name).join(', ')}`);
  }
}

// one picture in Apple's library, there already or sent now, once Apple has read it and found it the size we meant
async function taken({ ask, library, p, say, pause }) {
  const fields = 'fields[appAssetLibraryImages]=referenceName,state,stateDetails,specId';
  const known = (await all(ask, `/appAssetLibraries/${library}/images?filter[referenceName]=${encodeURIComponent(p.known)}&${fields}&limit=50`)).data
    .find((i) => i.attributes.referenceName === p.known && !['AWAITING_UPLOAD', 'FAILED', 'REJECTED', 'ARCHIVED'].includes(i.attributes.state));
  let id = known?.id;
  if (!id) {
    const { data } = await ask('POST', '/appAssetLibraryImages', { data: { type: 'appAssetLibraryImages', attributes: { fileName: p.file, fileSize: p.bytes.length, category: p.category, referenceName: p.known },
      relationships: { assetLibrary: { data: { type: 'appAssetLibraries', id: library } } } } });
    id = data.id;
    // the address each part goes to is Apple's own, good for a while and for anyone who has it: no key goes with it, and it is never printed
    await Promise.all(data.attributes.uploadOperations.map(async (o) => {
      const r = await fetch(o.url, { method: o.method, headers: Object.fromEntries((o.requestHeaders ?? []).map((h) => [h.name, h.value])), body: p.bytes.subarray(o.offset, o.offset + o.length) });
      if (!r.ok) throw new Error(`${p.file} did not go up (status ${r.status}); run this again to pick up from here`);
    }));
    await ask('PATCH', `/appAssetLibraryImages/${id}`, { data: { type: 'appAssetLibraryImages', id, attributes: { uploaded: true } } });
  }
  for (let tries = 60; tries; tries--) {
    const a = (await ask('GET', `/appAssetLibraryImages/${id}?${fields}`)).data.attributes;
    if (a.state === 'FAILED') throw new Error(`Apple could not use ${p.file}: ${JSON.stringify(a.stateDetails)}. The page was not touched`);
    if (!['AWAITING_UPLOAD', 'UPLOAD_COMPLETE'].includes(a.state)) {
      if (!p.suits.every((specs) => specs.includes(a.specId))) throw new Error(`Apple read ${p.file} as another size. The page was not touched`);
      say(`${p.file}: ${known ? 'in the library already' : 'sent'}`);
      return id;
    }
    await wait(pause);
  }
  throw new Error(`Apple is still reading ${p.file}. The page was not touched; run this again in a few minutes`);
}

async function main(args) {
  const at = args.indexOf('--header'), head = at >= 0 ? args[at + 1] : null, folder = args.find((a, i) => !a.startsWith('--') && (at < 0 || i !== at + 1));
  if (!folder || (at >= 0 && !head)) throw new Error('usage: node scripts/store-pictures.mjs <folder> [--header <file.png>] [--send]');
  const pictures = inOrder(readdirSync(folder)).map((f) => picture(join(folder, f)));
  if (!pictures.length) throw new Error('no numbered pictures in that folder (iphone-1-home.png)');
  const key = fromEnv(), jwt = () => token(key), ask = asker(jwt), app = await ourApp(jwt());
  if (!app) throw new Error('this key’s team does not have Super Pools');
  const p = await plan({ ask, appId: app.id, pictures, header: head ? picture(head) : null });
  console.log(`${app.name} ${p.version} (${p.state})`);
  for (const page of p.pages) {
    for (const s of page.spots) console.log(`\n${page.locale}, ${s.type === HEADER.type ? 'the header' : 'pictures'}, ${s.group}\n  now:  ${s.now.map((n) => n.name).join(', ') || 'none'}\n  next: ${s.next.map((n) => n.name).join(', ')}`);
    if (page.left.length) console.log(`\n${page.locale}: ${page.left.length} in ${[...new Set(page.left.map((l) => l.group))].join(', ')} stay as they are`);
  }
  if (!args.includes('--send')) return console.log('\nNothing was changed. --send puts them there.');
  console.log('');
  await send({ ask, plan: p, say: console.log });
  console.log('\nThe page has the new pictures. The old ones are still in the app’s library. Nothing was submitted for review.');
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.slice(2)).catch((e) => { console.error(`store-pictures: ${e.message}`); process.exitCode = 1; });
