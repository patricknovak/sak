// The App Store page's build and its notes for the reviewer, put there with the App Store Connect key (docs/APP-STORE.md §4).
//
//   node scripts/store-build.mjs              what the page has and what Apple holds; changes nothing
//   node scripts/store-build.mjs 14           the same, and what putting build 14 there would change
//   node scripts/store-build.mjs 14 --send    puts build 14 on the page, then the notes. Only when Patrick asks.
//   ... --show                                with any of them: the notes the page has now, in full
//
// The notes tell the reviewer what is in the build, so the two go together: docs/app-review-notes.txt as this checkout has it,
// put on the page only once the page carries the build that was asked for. Run it from the commit the build was made from, or
// from a later one that changed nothing the notes speak of. Nothing here submits a version for review, a version that is with
// Apple already is left alone, and the reviewer's sign-in is never asked for, read or written: Patrick types it on the page.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { token, fromEnv, ourApp } from './asc-key.mjs';
import { all, asker, openVersion } from './store-pictures.mjs';

export const NOTES = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'app-review-notes.txt');
export const MOST = 4000;   // what the Notes box takes

// Notes as the box keeps them: one text with nothing around it. Apple hands line ends back its own way, so they are read one way.
const plain = (s) => (s ?? '').replace(/\r\n?/g, '\n').trim();
export function notesFrom(path = NOTES) {
  const text = plain(readFileSync(path, 'utf8'));
  if (!text) throw new Error(`${path} is empty`);
  if (text.length > MOST) throw new Error(`the notes are ${text.length} characters and the box takes ${MOST}`);
  return text;
}
// a text told from another without printing either
export const mark = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);

// the build the page carries, by Apple's id for it, or null
const buildOn = async (ask, version) => (await ask('GET', `/appStoreVersions/${version}/relationships/build`)).data?.id ?? null;
// The notes in the App Review Information box, and nothing else of it: the same box holds the reviewer's sign-in, which is
// never asked for. Null when nobody has filled the box in yet.
async function reviewOf(ask, version) {
  const id = (await ask('GET', `/appStoreVersions/${version}/relationships/appStoreReviewDetail`)).data?.id;
  if (!id) return null;
  return { id, notes: plain((await ask('GET', `/appStoreReviewDetails/${id}?fields[appStoreReviewDetails]=notes`)).data.attributes?.notes) };
}

// What the page has, what Apple holds and what would change: read, and nothing else.
export async function look({ ask, appId, build = null, notes }) {
  const v = await openVersion(ask, appId), version = v.attributes.versionString;
  const held = (await all(ask, `/builds?filter[app]=${appId}&filter[preReleaseVersion.version]=${version}&fields[builds]=version,uploadedDate,processingState,expired&limit=50`)).data
    .map((b) => ({ id: b.id, number: b.attributes.version, state: b.attributes.processingState, expired: !!b.attributes.expired, sent: b.attributes.uploadedDate ?? '' }))
    .sort((a, b) => b.number - a.number);
  const on = await buildOn(ask, v.id), want = build == null ? null : held.find((b) => b.number === `${build}`) ?? null;
  // why the build asked for can't go on the page, when it can't
  const why = build == null ? '' : !want ? `Apple holds no build ${build} of ${version}${held.length ? `: it holds ${held.map((b) => b.number).join(', ')}` : ''}`
    : want.expired ? `build ${build} has expired at Apple`
    : want.state === 'PROCESSING' ? `Apple is still reading build ${build}; try again in a few minutes`
    : want.state !== 'VALID' ? `Apple could not use build ${build} (${want.state})` : '';
  return { id: v.id, version, state: v.attributes.appVersionState, held, now: on && (held.find((b) => b.id === on) ?? { id: on, number: 'one of another version' }), want, why, review: await reviewOf(ask, v.id), notes };
}

// Puts them there: the build, read back, and only then the notes, read back.
export async function send({ ask, look: l, say = () => {} }) {
  if (!l.want || l.why) throw new Error(l.why || 'say which build goes on the page');
  if (!l.review) throw new Error('nobody has filled in App Review Information on the page yet: do that once in App Store Connect, and the notes go in from here after');
  if (l.now?.id !== l.want.id) {
    await ask('PATCH', `/appStoreVersions/${l.id}/relationships/build`, { data: { type: 'builds', id: l.want.id } });
    if (await buildOn(ask, l.id) !== l.want.id) throw new Error(`the page does not carry build ${l.want.number} after it was asked to, and the notes were left as they were; look at it in App Store Connect`);
    say(`Build ${l.want.number} is on the page${l.now ? `, in place of ${l.now.number}` : ''}.`);
  } else say(`Build ${l.want.number} was on the page already.`);
  if (l.review.notes === l.notes) return say('The notes were on the page already.');
  await ask('PATCH', `/appStoreReviewDetails/${l.review.id}`, { data: { type: 'appStoreReviewDetails', id: l.review.id, attributes: { notes: l.notes } } });
  if ((await reviewOf(ask, l.id))?.notes !== l.notes) throw new Error('the notes on the page are not the ones that were sent; look at them in App Store Connect');
  say(`The notes are on the page, ${count(l.notes)}.`);
}

const count = (s) => `${s.length.toLocaleString('en-US')} characters`;

async function main(args) {
  const build = args.find((a) => /^\d+$/.test(a)) ?? null, sending = args.includes('--send');
  if (args.some((a) => a !== build && a !== '--send' && a !== '--show') || (sending && !build)) throw new Error('usage: node scripts/store-build.mjs [build number] [--show] [--send]');
  const notes = notesFrom(), key = fromEnv(), jwt = () => token(key), ask = asker(jwt), app = await ourApp(jwt());
  if (!app) throw new Error('this key’s team does not have Super Pools');
  const l = await look({ ask, appId: app.id, build, notes });
  console.log(`${app.name} ${l.version} (${l.state})\n`);
  console.log(`The build on the page: ${l.now?.number ?? 'none'}`);
  console.log(`Apple holds for ${l.version}: ${l.held.map((b) => `${b.number} (${b.expired ? 'expired' : b.state}${b.sent ? `, sent ${b.sent.slice(0, 10)}` : ''})`).join(', ') || 'no build'}`);
  if (build) console.log(l.why ? `Build ${build} can’t go on the page: ${l.why}.` : l.now?.id === l.want.id ? `Build ${build} is the one on the page.` : `Build ${build} would take its place.`);
  const same = l.review?.notes === notes;
  console.log(`\nThe notes on the page: ${l.review ? `${count(l.review.notes)}, mark ${mark(l.review.notes)}` : 'App Review Information is not filled in yet'}`);
  console.log(`The notes in docs/app-review-notes.txt: ${count(notes)}, mark ${mark(notes)}. ${same ? 'They are the same.' : 'They differ.'}`);
  if (args.includes('--show') && l.review) console.log(`\n---- on the page now ----\n${l.review.notes}\n----`);
  if (!sending) return console.log(`\nNothing was changed. ${build ? '--send puts the build there, then the notes.' : 'Name a build and add --send to put it there with the notes.'}`);
  console.log('');
  await send({ ask, look: l, say: console.log });
  console.log('\nNothing was submitted for review.');
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.slice(2)).catch((e) => { console.error(`store-build: ${e.message}`); process.exitCode = 1; });
