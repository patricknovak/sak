// The store app's icon and launch screen (docs/DEVELOPMENT.md §9.66), drawn from the Super Pools mark (landing/icon.svg,
// the faceoff dot) into assets/. Then `npx @capacitor/assets generate` (Node 24, the colours below) writes every size
// into ios/ and android/; it also offers to rewrite the website's own icons and manifest, which stay as they are, so
// put public/ back with git afterwards. Run from the repo's root: node scripts/app-icons.mjs
//   npx @capacitor/assets generate --iconBackgroundColor '#05080f' --iconBackgroundColorDark '#05080f' \
//     --splashBackgroundColor '#05080f' --splashBackgroundColorDark '#05080f' && git checkout -- public && rm -rf icons
import { readFileSync, writeFileSync } from 'node:fs';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
const root = process.cwd();
await initWasm(readFileSync(`${root}/node_modules/@resvg/resvg-wasm/index_bg.wasm`));
// a gradient can't paint a straight line (it has no height to spread over), so the faceoff hashes are drawn in plain gold
const svg = readFileSync(`${root}/landing/icon.svg`, 'utf8').replace('<g stroke="url(#gold)"', '<g stroke="#f7c548"');
const png = (s, w) => new Resvg(s, { fitTo: { mode: 'width', value: w } }).render().asPng();
const defs = svg.match(/<defs>[\s\S]*?<\/defs>/)[0];
const mark = svg.replace(/^[\s\S]*?<\/defs>/, '').replace(/<rect[^>]*\/>/, '').replace(/<\/svg>\s*$/, '');
// the store icon: a full square (the phone rounds its own corners)
writeFileSync(`${root}/assets/icon-only.png`, png(svg.replace('rx="14"', 'rx="0"'), 1024));
// Android's adaptive icon: the mark on its own, inside the middle two thirds, over the night-blue
writeFileSync(`${root}/assets/icon-foreground.png`, png(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-16 -16 96 96">${defs}${mark}</svg>`, 1024));
writeFileSync(`${root}/assets/icon-background.png`, png(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${defs}<rect width="64" height="64" fill="url(#bg)"/></svg>`, 1024));
const splash = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2732 2732">${defs}<rect width="2732" height="2732" fill="#05080f"/><svg x="1116" y="1116" width="500" height="500" viewBox="0 0 64 64">${mark}</svg></svg>`;
writeFileSync(`${root}/assets/splash.png`, png(splash, 2732));
writeFileSync(`${root}/assets/splash-dark.png`, png(splash, 2732));
console.log('ok');
