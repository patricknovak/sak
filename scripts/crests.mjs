// The drawing board for the clubs' crests (docs/DEVELOPMENT.md §9.144; docs/BRAND.md says what one may show). Run from the
// repo's root with node --experimental-strip-types scripts/crests.mjs, then:
//   sheet nhl /tmp/nhl.png        a league's crests on one page, each one big and at the sizes the app draws (nhl, nfl,
//                                 nba, mlb, soccer or other; name clubs after the file to see only those)
//   fit nhl                       measures the square each emblem sits in, outline and all, and writes it into its `box` in
//                                 src/data/crests: run it after changing a drawing's shape, or its edge is cut off
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { emblem } from '../src/lib/crestKit.ts';
import { crestSvg, symbolSvg } from '../src/lib/crest.ts';
import { NHL } from '../src/data/crests/nhl.ts';
import { NFL } from '../src/data/crests/nfl.ts';
import { NBA } from '../src/data/crests/nba.ts';
import { MLB } from '../src/data/crests/mlb.ts';
import { LEAGUES } from '../src/data/crests/leagues.ts';
import { SOCCER } from '../src/data/crests/soccer.ts';

const DRAWN = { nhl: NHL, nfl: NFL, nba: NBA, mlb: MLB, leagues: LEAGUES };
const url = (svg) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
const [, , what, league, file = '/tmp/crests.png', ...only] = process.argv;
const browser = await chromium.launch(), page = await browser.newPage({ deviceScaleFactor: 1.5 });

if (what === 'fit') {
  const path = `src/data/crests/${league}.ts`, FROM = -100, SIDE = 300, PX = 1200;
  let source = readFileSync(path, 'utf8');
  await page.setContent(`<canvas width=${PX} height=${PX}></canvas>`);
  for (const [code, e] of Object.entries(DRAWN[league])) {
    const [x0, y0, x1, y1] = await page.evaluate(async ([src, px]) => {
      const img = new Image(); img.src = src; await img.decode();
      const c = document.querySelector('canvas').getContext('2d', { willReadFrequently: true }); c.clearRect(0, 0, px, px); c.drawImage(img, 0, 0, px, px);
      const d = c.getImageData(0, 0, px, px).data, on = [px, px, 0, 0];
      for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) if (d[(y * px + x) * 4 + 3] > 40) { on[0] = Math.min(on[0], x); on[1] = Math.min(on[1], y); on[2] = Math.max(on[2], x + 1); on[3] = Math.max(on[3], y + 1); }
      return on;
    }, [url(emblem({ ...e, box: [FROM, FROM, SIDE] })), PX]);
    if (Math.min(x0, y0) <= 0 || Math.max(x1, y1) >= PX) throw new Error(`${code} is drawn too far out to measure`);
    const k = SIDE / PX, side = Math.max(x1 - x0, y1 - y0) * k + 1.2, box = [(x0 + x1) / 2 * k + FROM - side / 2, (y0 + y1) / 2 * k + FROM - side / 2, side].map((v) => +v.toFixed(1));
    const at = source.search(new RegExp(`^  ${code}: \\{`, 'm')), from = source.indexOf('box: [', at), to = source.indexOf(']', from) + 1;
    if (at < 0 || from - at > 60) throw new Error(`${code} has no box to write into`);
    if (source.slice(from, to) !== `box: [${box.join(', ')}]`) { console.log(code, source.slice(from + 5, to), 'is now', `[${box.join(', ')}]`); source = source.slice(0, from) + `box: [${box.join(', ')}]` + source.slice(to); }
  }
  writeFileSync(path, source);
} else {
  const nice = (n) => n.replace(/\b[a-z]/g, (c) => c.toUpperCase());
  const list = league === 'soccer' ? Object.keys(SOCCER).map((n) => ({ sport: 'soccer', name: n, short: n.replace(/[^a-z]/g, '').slice(0, 3), say: nice(n) }))
    : league === 'other' ? [...Object.keys(LEAGUES).map((k) => ({ short: k, say: k })), ...[['DUKE', '#00539B'], ['IOWA', '#FFCD00'], ['UK', '#0033A0'], ['XYZ', null]].map(([k, color]) => ({ sport: 'ncaab', short: k, color, say: `${k}, not drawn` })), { sport: 'soccer', short: 'NYC', name: 'Nobody City', color: '#F5E050', say: 'A soccer club not drawn' }]
      : Object.keys(DRAWN[league]).map((k) => ({ sport: league, short: k, say: k }));
  const img = (c, px) => `<img src="${url(crestSvg(c, px < 26))}" width="${px}" height="${px}">`;
  await page.setViewportSize({ width: 1360, height: 600 });
  await page.setContent(`<style>body{margin:0;background:radial-gradient(900px 500px at 20% 0,#14264d,transparent),#070c18;color:#cfdbf5;font:700 13px system-ui;padding:20px}
    .g{display:grid;grid-template-columns:repeat(6,1fr);gap:26px 10px;text-align:center}.s{display:flex;gap:10px;align-items:center;justify-content:center;height:52px}</style>
    <div class="g">${list.filter((c) => !only.length || only.includes(c.say) || only.includes(c.short)).map((c) => `<div>${img(c, 176)}<div class="s">${[44, 32, 26, 18].map((px) => img(c, px)).join('')}<img style="opacity:.16" src="${url(symbolSvg(c))}" width="50" height="50"></div>${c.say}</div>`).join('')}</div>`);
  await page.screenshot({ path: file, fullPage: true });
}
await browser.close();
