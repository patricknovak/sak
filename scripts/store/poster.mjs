// One App Store picture: a headline, a sentence and the app's own screen on a plain phone or tablet, over a night sky that
// runs on from each picture to the next, so the row reads as one in the store. A part of the screen can stand out of it
// (`pop`): the same pixels, larger, over the place they came from. No Apple product art and no price (docs/APP-STORE.md §5).
import { readFileSync } from 'node:fs';

const font = (file) => `url(data:font/woff2;base64,${readFileSync(new URL(`../../landing/fonts/${file}`, import.meta.url)).toString('base64')})`;
export const FONTS = `@font-face{font-family:Head;font-weight:900;src:${font('barlow-condensed-900.woff2')}}
@font-face{font-family:Head;font-weight:900;font-style:italic;src:${font('barlow-condensed-900-italic.woff2')}}
@font-face{font-family:Body;font-weight:100 900;src:${font('inter.woff2')}}`;
// an accent: its light, itself, its dark, as r,g,b
export const INK = { gold: ['255,240,190', '247,197,72', '224,146,20'], ice: ['214,242,255', '76,195,255', '20,120,214'], rose: ['255,224,230', '251,113,133', '225,60,96'], violet: ['236,228,255', '167,139,250', '118,80,232'], green: ['214,255,236', '52,211,153', '10,150,104'] };

// the two shapes, in points: the picture, the headline's width, the sentence's, their place, the device's width, corner, edge and top
const SHAPE = {
  iphone: { w: 402, h: 874, text: 340, wide: 354, top: 34, copy: 16.5, max: 86, device: 344, round: 50, edge: 8, y: 232 },
  ipad: { w: 1032, h: 1376, text: 560, wide: 820, top: 46, copy: 25, max: 150, device: 868, round: 46, edge: 14, y: 338 },
};
const bars = `<svg viewBox="0 0 66 14" fill="#fff"><rect x="0" y="9" width="3" height="4" rx="1"/><rect x="4.6" y="6.5" width="3" height="6.5" rx="1"/><rect x="9.2" y="3.8" width="3" height="9.2" rx="1"/><rect x="13.8" y="1" width="3" height="12" rx="1"/>
<path d="M29 3.2c2.5 0 4.8 1 6.5 2.6l1.2-1.3A11 11 0 0 0 29 1.4a11 11 0 0 0-7.7 3.1l1.2 1.3A9.3 9.3 0 0 1 29 3.2Zm0 4c1.4 0 2.7.5 3.7 1.5l1.2-1.3a7 7 0 0 0-9.8 0l1.2 1.3c1-1 2.3-1.5 3.7-1.5Zm-2 3.1 2 2.2 2-2.2a2.9 2.9 0 0 0-4 0Z"/>
<rect x="42" y="1.5" width="20" height="11" rx="3.4" fill="none" stroke="#fff" stroke-opacity=".45"/><rect x="43.6" y="3.1" width="16.8" height="7.8" rx="2"/><path d="M63.4 5v4c.8-.3 1.3-1.1 1.3-2s-.5-1.7-1.3-2Z" fill-opacity=".5"/></svg>`;

export function poster({ device, i, n, inks, head, copy, ink, screen, view, pop }) {
  const s = SHAPE[device], k = (s.device - s.edge * 2) / view.width, [hi, mid, lo] = INK[ink], x0 = (s.w - s.device) / 2 + s.edge, y0 = s.y + s.edge;
  // the sky: a glow in each picture's own colour behind its device, and faceoff circles that cross into the next picture
  const glow = inks.map((c, j) => `radial-gradient(${s.w * 0.86}px ${s.h * 0.5}px at ${(j + 0.5) * s.w}px ${s.h * 0.34}px, rgba(${INK[c][1]},.36), rgba(${INK[c][2]},.14) 45%, transparent 72%)`);
  const rings = inks.map((_, j) => [0.56, 0.92].map((r) => `<circle cx="${(j + 0.5) * s.w}" cy="${s.y + s.w * 0.16}" r="${s.w * r}"/>`).join('')).join('');
  // what stands out: the piece itself, and one that goes with it, grown from the same middle
  const w = pop.w * pop.scale, left = Math.min(Math.max(x0 + (pop.x + pop.w / 2) * k + (pop.dx ?? 0) * s.w - w / 2, s.w * 0.018), s.w * 0.982 - w), top = y0 + (pop.y + pop.h / 2) * k + (pop.dy ?? 0) * s.w - (pop.h * pop.scale) / 2;
  const piece = (p, name) => `<div class="${name}" style="left:${left + (p.x - pop.x) * pop.scale}px;top:${top + (p.y - pop.y) * pop.scale}px;width:${p.w * pop.scale}px;height:${p.h * pop.scale}px;border-radius:${p.r.map((r) => `${r * pop.scale}px`).join(' ')}"><img src="${p.src}"></div>`;
  return `<!doctype html><meta charset="utf8"><style>${FONTS}
*{margin:0;box-sizing:border-box}body{position:relative;width:${s.w}px;height:${s.h}px;overflow:hidden;background:#060a14;font-family:Body;-webkit-font-smoothing:antialiased}
.sky{position:absolute;top:0;left:${-i * s.w}px;width:${n * s.w}px;height:${s.h}px;background:${glow.join(',')}}
.sky svg{position:absolute;inset:0;width:100%;height:100%;fill:none;stroke:#fff;stroke-width:${device === 'ipad' ? 2 : 1.3};opacity:.085}
.floor{position:absolute;inset:0;background:linear-gradient(180deg,rgba(6,10,20,.15),transparent 30%,rgba(6,10,20,.55) 88%)}
.text{position:absolute;left:0;right:0;top:${s.top}px;height:${s.y - s.top - s.w * 0.035}px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.line{font-family:Head;font-weight:900;text-transform:uppercase;white-space:nowrap;line-height:.86;letter-spacing:-.005em;font-size:100px;padding:.03em .06em 0;color:transparent;-webkit-background-clip:text;background-clip:text}
.a{background-image:linear-gradient(180deg,#fff 30%,#d5deef)}
.b{font-style:italic;background-image:linear-gradient(180deg,rgb(${hi}) 8%,rgb(${mid}) 52%,rgb(${lo}));filter:drop-shadow(0 .04em .16em rgba(${mid},.38))}
.copy{margin-top:${s.copy * 0.72}px;max-width:${s.wide}px;font-size:${s.copy}px;line-height:1.36;font-weight:500;color:#c3cee2;text-wrap:balance;letter-spacing:-.006em}
.dev{position:absolute;left:${(s.w - s.device) / 2}px;top:${s.y}px;width:${s.device}px;height:${view.height * k + s.edge * 2}px;border-radius:${s.round}px;padding:${s.edge}px;background:linear-gradient(155deg,#7788a6 0,#2a3650 7%,#0d1424 22%,#0a101d 70%,#25304a);box-shadow:0 0 0 ${s.w * 0.0018}px rgba(255,255,255,.14),0 ${s.w * 0.06}px ${s.w * 0.2}px rgba(0,0,0,.72),0 0 ${s.w * 0.28}px rgba(${mid},.32)}
.scr{position:relative;width:100%;height:100%;overflow:hidden;border-radius:${s.round - s.edge}px;background:#05080f;box-shadow:0 0 0 ${s.w * 0.0015}px #000}
.scr img{display:block;width:100%}
.bar{position:absolute;left:0;right:0;top:${(device === 'ipad' ? 5 : 21) * k}px;height:${(device === 'ipad' ? 16 : 20) * k}px;display:flex;align-items:center;justify-content:space-between;padding:0 ${(device === 'ipad' ? 22 : 34) * k}px 0 ${(device === 'ipad' ? 24 : 46) * k}px;color:#fff;font-weight:650;font-size:${(device === 'ipad' ? 13 : 17) * k}px;letter-spacing:-.02em}
.bar svg{height:${(device === 'ipad' ? 11 : 14) * k}px}
.pop{position:absolute;overflow:hidden;box-shadow:0 0 0 ${s.w * 0.0028}px rgba(${hi},.5),0 ${s.w * 0.04}px ${s.w * 0.12}px rgba(0,0,0,.75),0 0 ${s.w * 0.14}px rgba(${mid},.4)}
.also{box-shadow:none}.pop img{display:block;width:100%;height:100%}
</style><div class="sky"><svg viewBox="0 0 ${n * s.w} ${s.h}">${rings}</svg></div><div class="floor"></div>
<div class="text"><div class="line a" data-fit="1">${head[0]}</div><div class="line b" data-fit="1">${head[1]}</div><p class="copy">${copy}</p></div>
<div class="dev"><div class="scr"><img src="${screen}"><div class="bar"><span>9:41</span>${bars}</div></div></div>${piece(pop, 'pop')}${pop.also ? piece(pop.also, 'pop also') : ''}
<script>window.ready=document.fonts.load('900 20px Head').then(()=>document.fonts.load('italic 900 20px Head')).then(()=>document.fonts.load('500 20px Body')).then(()=>{for(const e of document.querySelectorAll('[data-fit]')){const w=e.getBoundingClientRect().width;e.style.fontSize=Math.min(${s.max},100*${s.text}/w)+'px'}return Promise.all([...document.images].map((m)=>m.decode()))})</script>`;
}
export const SIZE = (device) => ({ width: SHAPE[device].w, height: SHAPE[device].h });
