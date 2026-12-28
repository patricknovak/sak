// The store app in a simulator with nobody signed in: the made-up world of the App Store's pictures (scripts/store/world.mjs)
// put inside the packed pages, for a look in the phone's own browser engine and at its own edges.
//   npm run app:sync && node scripts/app-demo.mjs ios [POND|SUNDAY|SUNDAY_OPEN|AWARDS] ["/,/team,/chat>Everyone,/players@900"] [seconds a page]
// then build and run it in Xcode (or Android Studio, with android). It shows each page in turn and begins again.
// It only touches the pages packed into this folder, which git ignores and the next `npm run app:sync` writes afresh, as
// every store build does before it starts: none of this can reach a phone. scripts/app-demo.mjs web <folder> writes the same into a copy of dist/.
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const [where = 'ios', pool = 'POND', pages = '/', every = '8'] = process.argv.slice(2).filter((x, i, all) => !(all[0] === 'web' && i === 1));
const folder = { ios: 'ios/App/App/public', android: 'android/app/src/main/assets/public', web: process.argv[3] }[where];
if (!folder) { console.error('say ios, android or web <folder>'); process.exit(64); }
if (where === 'web') cpSync('dist', folder, { recursive: true });
if (!existsSync(`${folder}/index.html`)) { console.error(`${folder} has no pages yet: npm run app:sync first`); process.exit(66); }

const built = await build({ configFile: false, logLevel: 'error', publicDir: false, build: { write: false, minify: true, lib: { entry: fileURLToPath(new URL('./store/demo.mjs', import.meta.url)), formats: ['iife'], name: 'madeUp' } } });
writeFileSync(`${folder}/made-up.js`, [built].flat()[0].output[0].code);
const html = readFileSync(`${folder}/index.html`, 'utf8').replace(/\n?.*made-up\.js.*\n?/, '');
const first = html.indexOf('<script');
writeFileSync(`${folder}/index.html`, `${html.slice(0, first)}<script>window.DEMO = ${JSON.stringify({ pool, pages: pages.split(','), every: Number(every) })}</script><script src="./made-up.js"></script>\n    ${html.slice(first)}`);
console.log(`${folder}: ${pool}, ${pages}, ${every} s a page`);
