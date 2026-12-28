// Every icon and launch screen Super Pools has, drawn from one mark, landing/icon.svg (the faceoff dot): the website's, Android's
// and the iPhone's flat ones (docs/DEVELOPMENT.md §9.144 and §9.150). Change the mark, run this from the repo's root, look, commit:
//   node scripts/app-icons.mjs
// The iPhone's layered icon, ios/App/App/AppIcon.icon, holds the same shapes in four layers for Apple's Icon Composer and is
// changed by hand beside it: Xcode builds that one, and the asset catalog's flat ones are for whatever can't read it.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { initWasm, Resvg } from '@resvg/resvg-wasm';

const root = process.cwd(), at = (...p) => join(root, ...p);
await initWasm(readFileSync(at('node_modules/@resvg/resvg-wasm/index_bg.wasm')));
const NIGHT = '#05080f';
const svg = readFileSync(at('landing/icon.svg'), 'utf8');
const defs = svg.match(/<defs>[\s\S]*?<\/defs>/)[0];
const mark = svg.replace(/^[\s\S]*?<\/defs>/, '').replace(/<rect[^>]*\/>/, '').replace(/<\/svg>\s*$/, '');
const ice = /<circle[^>]*fill="url\(#ice\)"[^>]*\/>/;
// the shape alone, in one colour: what a status bar or a themed Home Screen keeps of it
const shape = (paint) => mark.replace(ice, '').replaceAll('url(#gold)', paint).replaceAll('#fff', paint);
const draw = (inside, box = '0 0 64 64') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${defs}${inside}</svg>`;
const tile = '<rect width="64" height="64" fill="url(#bg)"/>';

const render = (s, w) => new Resvg(s, { fitTo: { mode: 'width', value: w } }).render();
const save = (file, s, w) => writeFileSync(at(file), render(s, w).asPng());
// the same with nothing see-through in it, not even a channel for it: the App Store refuses an icon that has one
function saveSolid(file, s, w) {
  const { pixels, width, height } = render(s, w), rows = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0, o = 0, i = 0; y < height; y++) { o++; for (let x = 0; x < width; x++, i += 4) { rows[o++] = pixels[i]; rows[o++] = pixels[i + 1]; rows[o++] = pixels[i + 2]; } }
  const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 2;
  writeFileSync(at(file), Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]));
}

// the website: the tab's mark, the iPhone's Home Screen (a full square, the phone rounds it), an installed copy on Android
// and a computer, Android's cut-to-any-shape one (the mark inside the middle four fifths), and the small one its status
// bar shows beside an alert, which keeps only the shape: the mark in white on nothing
writeFileSync(at('public/app.svg'), svg);
save('public/app-180.png', draw(tile + mark), 180);
save('public/app-192.png', svg, 192);
save('public/app-512.png', svg, 512);
save('public/app-maskable-512.png', draw(`${tile}<svg viewBox="-5 -5 74 74">${mark}</svg>`), 512);
save('public/alert-96.png', draw(shape('#fff'), '7 7 50 50'), 96);

// the iPhone's asset catalog: by day, by dark (the phone puts its own dark tile behind it) and tinted (greys the phone colours)
const APPLE = 'ios/App/App/Assets.xcassets';
saveSolid(`${APPLE}/AppIcon.appiconset/AppIcon-512@2x.png`, draw(tile + mark), 1024);
save(`${APPLE}/AppIcon.appiconset/AppIcon-dark.png`, draw(mark), 1024);
save(`${APPLE}/AppIcon.appiconset/AppIcon-tinted.png`, draw(`<circle cx="32" cy="32" r="20" fill="#fff" opacity=".14"/>${shape('#f2f2f2')}`), 1024);

// Android's: the ones from before Android 8, square and round, and its layers. A layer is half as big again as what is seen of
// it, for the phone to cut to its own shape and slide about under a finger; the last is what a themed Home Screen paints
const RES = 'android/app/src/main/res', DENSITY = { ldpi: 0.75, mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [name, by] of Object.entries(DENSITY)) {
  const dir = `${RES}/mipmap-${name}`;
  save(`${dir}/ic_launcher.png`, draw(`<rect x="2" y="2" width="60" height="60" rx="13" fill="url(#bg)"/><svg viewBox="-2 -2 68 68">${mark}</svg>`), 48 * by);
  save(`${dir}/ic_launcher_round.png`, draw(`<circle cx="32" cy="32" r="31" fill="url(#bg)"/><svg viewBox="-3 -3 70 70">${mark}</svg>`), 48 * by);
  save(`${dir}/ic_launcher_background.png`, draw(`<rect width="64" height="64" fill="${NIGHT}"/><svg viewBox="-16 -16 96 96"><rect x="-16" y="-16" width="96" height="96" fill="url(#bg)"/></svg>`), 108 * by);
  save(`${dir}/ic_launcher_foreground.png`, draw(mark, '-16 -16 96 96'), 108 * by);
  save(`${dir}/ic_launcher_monochrome.png`, draw(shape('#fff'), '-16 -16 96 96'), 108 * by);
}

// the launch screens, each at the size it has: the mark in the middle of the night
const splash = (file) => {
  const png = readFileSync(at(file)), w = png.readUInt32BE(16), h = png.readUInt32BE(20), m = Math.round(Math.max(w, h) * 0.183);
  save(file, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${defs}<rect width="${w}" height="${h}" fill="${NIGHT}"/><svg x="${(w - m) / 2}" y="${(h - m) / 2}" width="${m}" height="${m}" viewBox="0 0 64 64">${mark}</svg></svg>`, w);
};
for (const f of readdirSync(at(APPLE, 'Splash.imageset')).filter((n) => n.endsWith('.png'))) splash(`${APPLE}/Splash.imageset/${f}`);
for (const d of readdirSync(at(RES)).filter((n) => n.startsWith('drawable'))) for (const f of readdirSync(at(RES, d)).filter((n) => n === 'splash.png')) splash(`${RES}/${d}/${f}`);
console.log('drawn');
