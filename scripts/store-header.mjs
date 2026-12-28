// The picture at the head of the App Store page (docs/APP-STORE.md §5): two clubs of ours face to face over a lit faceoff
// circle. One "universal" picture, 5244 x 2950 with nothing see-through, which Apple cuts to each place it shows (the head of
// the page on a phone and on a tablet, the search results): the faces and the words keep inside the part every cut keeps.
//   node scripts/store-header.mjs <file.png>
import { chromium } from 'playwright';
import { emblem } from '../src/lib/crestKit.ts';
import { NFL } from '../src/data/crests/nfl.ts';
import { FONTS } from './store/poster.mjs';

const OUT = process.argv[2] ?? 'store-header.png';
// in points, two pixels each. SAFE is Apple's: the part of a universal picture that is never cut or covered
const W = 2622, H = 1475, CX = W / 2, SAFE = { x: 960.5, y: 330, w: 701, h: 481 };
const FACE = 338, TOP = SAFE.y - 11, EYES = TOP + FACE / 2;         // the faces, and the line the light between them runs along
const ICE = 806, RING = { y: 1044, rx: 655, ry: 168 };              // where the ice begins, and the circle as it lies on it
const WARM = '#f0701e', COLD = '#2fa4ec', GOLD = '#f7c548';

let seed = 7; // the same picture every time
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const many = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('');
const f = (v, n = 0) => v.toFixed(n);
const pick = (...of) => of[Math.floor(rnd() * of.length)];
const layer = (inside, style = '') => `<div class="l" style="${style}"><svg viewBox="0 0 ${W} ${H}">${inside}</svg></div>`;
const art = (e, paint) => `data:image/svg+xml,${encodeURIComponent(emblem({ ...e, pal: { ...e.pal, ...paint } }))}`;
const FOX = art(NFL.KC, { r: WARM }), BISON = art(NFL.BUF, { b: COLD, n: '#0D2C52', r: '#FFC83D' });

// the stands: thousands of small lights in curved rows, brighter near the ice, and phones held up out of focus
const crowd = many(4200, () => {
  const row = Math.floor(rnd() * 34), x = rnd() * W, y = 210 + row * 17 - ((x - CX) / CX) ** 2 * 150 * (1 - row / 44) + rnd() * 10;
  const tint = rnd() < 0.16 ? '#fff' : x < CX ? pick('#ff9a4d', '#ff9a4d', GOLD) : pick('#4cc3ff', '#4cc3ff', '#8fd8ff');
  return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(0.9 + rnd() * 1.9, 1)}" fill="${tint}" opacity="${f((0.12 + 0.75 * rnd() ** 3) * (0.3 + 0.7 * (row / 34)), 2)}"/>`;
});
const phones = many(130, () => {
  const x = rnd() * W, y = 330 + rnd() * 430 - ((x - CX) / CX) ** 2 * 90;
  return `<circle cx="${f(x)}" cy="${f(y)}" r="${f(5 + rnd() * 15, 1)}" fill="${x < CX ? pick('#ff8a3c', '#ffc46b') : pick('#3fb2f5', '#a5e0ff')}" opacity="${f(0.05 + rnd() * 0.2, 2)}"/>`;
});
// the lights in the roof, and a beam from each to the middle of the ice
const LAMPS = [-1180, -930, -690, -460, -240, 240, 460, 690, 930, 1180].map((dx) => ({ dx, x: CX + dx, y: 30 + (dx / 1180) ** 2 * 80, warm: dx < 0 }));
const beams = LAMPS.map(({ dx, x, y, warm }) => {
  const to = CX + dx * 0.16, half = 120 + Math.abs(dx) * 0.06;
  return `<polygon points="${x - 6},${y} ${x + 6},${y} ${f(to + half)},985 ${f(to - half)},985" fill="url(#${warm ? 'warm' : 'cold'})" opacity="${f(0.62 - Math.abs(dx) / 2900, 2)}"/>`;
}).join('');
const lamps = LAMPS.map(({ x, y, warm }) => {
  const c = warm ? '#ffb060' : '#78d0ff';
  return `<circle cx="${x}" cy="${f(y)}" r="30" fill="${c}" filter="url(#wide)" opacity=".8"/><ellipse cx="${x}" cy="${f(y)}" rx="70" ry="2.6" fill="${c}" filter="url(#thin)" opacity=".8"/><circle cx="${x}" cy="${f(y)}" r="6.5" fill="#fff"/>`;
}).join('');
const skates = many(90, () => `<path d="M${f(rnd() * W)} ${f(ICE + 24 + rnd() ** 1.4 * 640)}q${f(30 + rnd() * 160)} ${f((rnd() - 0.5) * 26)} ${f(60 + rnd() * 320)} ${f((rnd() - 0.5) * 8)}" stroke="#cfe6ff" stroke-width="${f(0.5 + rnd() * 0.9, 1)}" opacity="${f(0.03 + rnd() * 0.1, 2)}" fill="none"/>`);

// the faceoff circle, drawn flat and laid down by the page (rotateX), with the marks of a dial round it
const dial = many(120, (i) => { const a = (i / 120) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), to = i % 10 ? 562 : 580; return `M${f(c * 548, 1)} ${f(s * 548, 1)}L${f(c * to, 1)} ${f(s * to, 1)}`; });
const circle = (ink, w, style, marks = '') => `<svg viewBox="-620 -620 1240 1240" style="${style}"><g fill="none" stroke="${ink}"><circle r="500" stroke-width="${w}"/>${marks}</g><circle r="38" fill="${ink}"/></svg>`;
// what stands on it: a curtain of light all the way round, and sparks going up
const around = (a, k = 1) => [CX + Math.cos(a) * RING.rx * k, RING.y + Math.sin(a) * RING.ry * k];
const curtain = many(220, (i) => {
  const a = (i / 220) * 2 * Math.PI + rnd() * 0.02, [x, y] = around(a);
  return `<path d="M${f(x, 1)} ${f(y, 1)}v-${f(120 + rnd() ** 2 * 430)}" stroke="url(#shaft)" stroke-width="${f(1 + rnd() * 5, 1)}" opacity="${f((0.1 + rnd() * 0.34) * (Math.sin(a) > 0 ? 0.75 : 1), 2)}"/>`;
});
const sparks = many(260, () => {
  const lift = rnd() ** 1.5, [x, y] = around(rnd() * Math.PI * 2, 0.82 + 0.2 * rnd()), r = (0.7 + rnd() * 1.7) * (1.15 - lift * 0.5);
  return `<ellipse cx="${f(x)}" cy="${f(y - lift * 780)}" rx="${f(r, 1)}" ry="${f(r * (1 + rnd() * 2.6), 1)}" fill="${x < CX ? '#ffdca6' : '#d0f1ff'}" opacity="${f((0.3 + rnd() * 0.7) * (1 - lift * 0.6), 2)}"/>`;
});
const face = (src, x, style) => `<img class="face" src="${src}" style="left:${x}px;${style}">`;
const LEFT = CX - FACE - 8, RIGHT = CX + 8, HALO = 'mix-blend-mode:screen;filter:blur(54px) saturate(1.9) brightness(1.1);opacity:.9;transform:scale(1.2)';
const edge = (glow) => `filter:drop-shadow(0 0 22px rgba(${glow},.7)) drop-shadow(0 18px 26px rgba(0,0,0,.55))`;
const beam = (id, a, b) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}" stop-opacity=".7"/><stop offset=".5" stop-color="${b}" stop-opacity=".2"/><stop offset="1" stop-color="${b}" stop-opacity="0"/></linearGradient>`;

const html = `<!doctype html><meta charset="utf8"><style>${FONTS}
*{margin:0;box-sizing:border-box}body{position:relative;width:${W}px;height:${H}px;overflow:hidden;background:#050810}
.l{position:absolute;inset:0}.l>svg{position:absolute;inset:0;width:100%;height:100%}
.sky{background:radial-gradient(1150px 640px at 27% 40%,rgba(240,112,30,.52),rgba(150,52,10,.2) 50%,transparent 76%),radial-gradient(1150px 640px at 73% 40%,rgba(44,159,232,.52),rgba(14,74,150,.22) 50%,transparent 76%),linear-gradient(180deg,#060a16 0,#0b1226 40%,#070c1a 56%)}
.dim{background:linear-gradient(180deg,rgba(5,8,16,.8) 0,transparent 26%,transparent 46%,rgba(5,8,16,.5) 54%,transparent 56%)}
.boards{top:${ICE - 36}px;height:40px;bottom:auto;background:linear-gradient(180deg,transparent,rgba(190,214,245,.26) 60%,rgba(232,242,255,.5) 78%,rgba(247,197,72,.5) 84%,rgba(10,18,40,.9) 92%);-webkit-mask-image:linear-gradient(90deg,#000 24%,transparent 40%,transparent 60%,#000 76%);filter:blur(1px)}
.ice{top:${ICE}px;background:radial-gradient(1000px 330px at 33% 26%,rgba(255,140,60,.42),transparent 72%),radial-gradient(1000px 330px at 67% 26%,rgba(76,195,255,.44),transparent 72%),linear-gradient(180deg,#10203f 0,#0b1734 22%,#070d20 66%,#04070f)}
.floor{position:absolute;left:50%;top:985px;width:0;height:0;perspective:1700px}.floor svg{position:absolute;left:-760px;top:-760px;width:1520px;height:1520px;transform:rotateX(76deg)}
.face{position:absolute;top:${TOP}px;width:${FACE}px;height:${FACE}px}
.words{position:absolute;left:0;right:0;top:663px;text-align:center;font:900 81px/.86 Head;text-transform:uppercase;filter:drop-shadow(0 6px 22px rgba(3,6,14,.85))}
.words span{display:inline-block;padding:.04em .08em;color:transparent;-webkit-background-clip:text;background-clip:text}
.a{background-image:linear-gradient(180deg,#fff 30%,#d5deef)}.b{font-style:italic;background-image:linear-gradient(180deg,#fff0be 8%,${GOLD} 52%,#e09214)}
.dark{background:radial-gradient(1650px 1000px at 50% 46%,transparent 50%,rgba(3,5,12,.7) 100%),linear-gradient(0deg,rgba(3,5,12,.75),transparent 20%)}
</style><svg width="0" height="0" style="position:absolute"><defs>
<filter id="wide" x="-400%" y="-400%" width="900%" height="900%"><feGaussianBlur stdDeviation="16"/></filter><filter id="thin" x="-50%" y="-600%" width="200%" height="1300%"><feGaussianBlur stdDeviation="2.4"/></filter>
${beam('warm', '#ffd2a0', '#ff9a4d')}${beam('cold', '#cdeeff', '#4cc3ff')}
<linearGradient id="shaft" gradientUnits="userSpaceOnUse" x1="0" y1="1210" x2="0" y2="560"><stop offset="0" stop-color="#fff0c4"/><stop offset=".45" stop-color="#ffd673" stop-opacity=".55"/><stop offset="1" stop-color="#ffd673" stop-opacity="0"/></linearGradient>
<linearGradient id="split"><stop offset="0" stop-color="#ff7a1f"/><stop offset=".46" stop-color="#ffb35c"/><stop offset=".5" stop-color="#fff"/><stop offset=".54" stop-color="#9adfff"/><stop offset="1" stop-color="#1f9bf0"/></linearGradient></defs></svg>
<div class="l sky"></div>${layer(crowd)}${layer(phones, 'filter:blur(3px)')}<div class="l dim"></div><div class="l boards"></div><div class="l ice"></div>${layer(skates)}
${layer(beams, 'filter:blur(9px);mix-blend-mode:screen')}
${layer(`<ellipse cx="${CX}" cy="1025" rx="600" ry="130" fill="#ff9d1f" opacity=".3"/>`, 'filter:blur(46px);mix-blend-mode:screen')}
<div class="floor">${circle('#f7a928', 34, 'filter:blur(30px)')}${circle('#ffcf5a', 18, 'filter:blur(7px)')}${circle('#fff6dc', 9, '', `<circle r="438" stroke-width="2" opacity=".55"/><path d="${dial}" stroke-width="3" opacity=".6"/>`)}</div>
<div class="l" style="mix-blend-mode:screen;background:radial-gradient(660px 760px at 50% ${RING.y}px,rgba(255,176,64,.27),rgba(255,170,70,.1) 46%,transparent 72%)"></div>
${layer(curtain, 'filter:blur(1.6px);mix-blend-mode:screen')}${layer(sparks, 'mix-blend-mode:screen')}
${face(FOX, LEFT, HALO)}${face(BISON, RIGHT, HALO)}
${layer(`<ellipse cx="${CX}" cy="${EYES}" rx="74" ry="226" fill="url(#split)" opacity=".7"/><ellipse cx="${CX}" cy="${EYES}" rx="20" ry="150" fill="#fff" opacity=".8"/><ellipse cx="${CX}" cy="${EYES}" rx="760" ry="12" fill="url(#split)"/>`, 'filter:blur(18px);mix-blend-mode:screen')}
${layer(`<ellipse cx="${CX}" cy="${EYES}" rx="3.4" ry="178" fill="#fff"/><ellipse cx="${CX}" cy="${EYES}" rx="620" ry="2.2" fill="url(#split)"/>`, 'filter:blur(2px);mix-blend-mode:screen')}
<div class="l dark"></div>${layer(lamps, 'mix-blend-mode:screen')}
${face(FOX, LEFT, edge('255,140,50'))}${face(BISON, RIGHT, edge('80,190,255'))}
<div class="words"><span class="a">Call it before</span><br><span class="b">your friends do</span></div>`;

const browser = await chromium.launch({ channel: process.env.CHANNEL }), page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
await page.setContent(html);
await page.evaluate(() => Promise.all([document.fonts.load('900 20px Head'), document.fonts.load('italic 900 20px Head'), ...[...document.images].map((m) => m.decode())]));
// what has to stay inside the part every cut keeps
const out = await page.evaluate((s) => [...document.querySelectorAll('.words span')].map((e) => e.getBoundingClientRect()).filter((r) => r.left < s.x || r.right > s.x + s.w || r.bottom > s.y + s.h + 8).length, SAFE);
if (out) throw new Error('the words reach outside the part every cut keeps');
await page.screenshot({ path: OUT });
await browser.close();
console.log(`${OUT}: ${W * 2} x ${H * 2}`);
