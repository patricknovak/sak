// How a club's crest is drawn (28 December 2026, docs/DEVELOPMENT.md §9.144; docs/BRAND.md says what one may show). An
// emblem is cut in flat facets, the way a stone is: its left half is drawn on a square of 100 points, and the right half is
// the same shapes mirrored and one step into the shade, since the light falls from the top left. Every colour is one of the
// club's own, moved lighter or darker. A dark line and a pale one run round the whole of it, so it stands off any page.
//
// The drawings are data, in src/data/crests. The functions that throw out a wing, a mane or a limb are at the foot of this
// file. scripts/crests.mjs lays a league out on one sheet to look at, and measures the square each emblem sits in.

// how a part is laid down
export interface Lay {
  m?: 0; // as it lies, with no mirror image
  s?: number; // how many steps darker its mirror image is (1 unless it says)
  in?: 1; // inside the emblem, no part of its outline
  x?: 1; // fine detail, left out when the crest is small
  h?: number; // a dark line this wide round it, where it lies over another part
  w?: number; // a line this wide, rather than a shape
  j?: 'round'; // round corners, on the line or on the outline here
  c?: 'round'; // round ends, on a line
}
// a path (M L H V C Q Z, never relative and never an arc) or the corners of a polygon, one number after another
export type Shape = string | readonly number[];
// the paint (its letter in the emblem's palette, or a colour) and how far from it: 0 the club's own, below it lighter,
// above it darker
export type Part = readonly [paint: string, tone: number, shape: Shape, lay?: Lay];
// letters set on an emblem: where each one stands, how big, and its outline (src/data/crests/letters.ts)
export interface Word { at: readonly (readonly [x: number, y: number, scale: number, outline: string])[]; ink: string; line: string }
export interface Emblem {
  box: readonly [x: number, y: number, size: number]; // the square it sits in, its outline and all
  pal: Readonly<Record<string, string>>;
  parts: readonly Part[]; // the lowest first
  rim?: string; // the pale line outside (white)
  edge?: string; // the dark line inside it, and round a part that lies over another
  join?: 'round'; // the outline's corners, sharp unless it says
  limit?: number; // how long a sharp corner may grow before it is rounded off
  word?: Word;
}

export const INK = '#0B1220';
const KEY = 2.7, RIM = 2.2; // how wide the two lines are

const lum = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// a colour as light, green to red and blue to yellow (OKLab), where a step looks as big on a navy as on a gold
const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = (v: number) => { const c = Math.min(1, Math.max(0, v)); return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055; };
function lab(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function hexOf(L: number, a: number, b: number): string {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return '#' + [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map((v) => Math.round(gam(v) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}
// white has no darker self of its own: it goes the way snow does in shade, to blue
const SNOW = [[1, 0, 0], [0.945, -0.002, -0.012], [0.865, -0.004, -0.026], [0.76, -0.006, -0.042], [0.64, -0.006, -0.055], [0.52, -0.005, -0.06]];
export function tone(hex: string, steps: number): string {
  if (!steps) return hex;
  const [L, a, b] = lab(hex);
  if (L > 0.97) {
    const k = Math.max(0, Math.min(5, steps)), i = Math.min(4, Math.floor(k)), at = (j: number) => SNOW[i][j] + (SNOW[i + 1][j] - SNOW[i][j]) * (k - i);
    return hexOf(at(0), at(1), at(2));
  }
  if (steps > 0) return hexOf(Math.max(0.04, L * (1 - 0.12 * steps)), a * (1 - 0.055 * steps), b * (1 - 0.055 * steps));
  // a dark colour climbs faster, or its lit side can't be seen, and a red's lit side leans to orange, never to pink
  const k = -steps, dark = L < 0.34, warm = a > 0.1 && b > -0.02 ? 0.012 * k : 0;
  return hexOf(Math.min(0.97, L + (dark ? 0.075 : 0.05) * k), a * (1 + (dark ? 0.13 : 0.01) * k), b * (dark ? 1 + 0.13 * k : 1) + warm);
}
// the same emblem in greys, for a watermark behind a card
const grey = (hex: string) => hexOf(0.46 + 0.54 * lab(hex)[0], 0, 0);

// a path as its points, so that a half which meets the middle line can be joined to its mirror
type P = readonly [x: number, y: number];
type Seg = readonly ['L', P] | readonly ['C', P, P, P];
interface Run { from: P; to: readonly Seg[]; shut: boolean }
const n2 = (v: number) => +v.toFixed(2);
const end = (s: Seg) => (s[0] === 'L' ? s[1] : s[3]);
const flip = (p: P): P => [100 - p[0], p[1]];
const flipSeg = (s: Seg): Seg => (s[0] === 'L' ? ['L', flip(s[1])] : ['C', flip(s[1]), flip(s[2]), flip(s[3])]);
const middle = (p: P) => Math.abs(p[0] - 50) < 0.01;

function read(d: Shape): Run[] {
  if (typeof d !== 'string') {
    const ps: P[] = [];
    for (let i = 0; i < d.length; i += 2) ps.push([d[i], d[i + 1]]);
    return [{ from: ps[0], to: ps.slice(1).map((p): Seg => ['L', p]), shut: true }];
  }
  const out: Run[] = [];
  let from: P = [0, 0], cur: P = from, to: Seg[] = [];
  for (const [, c, a] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const n = (a.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    if (c === 'M') { from = cur = [n[0], n[1]]; to = []; out.push({ from, to, shut: false }); for (let i = 2; i < n.length; i += 2) to.push(['L', cur = [n[i], n[i + 1]]]); }
    else if (c === 'L') for (let i = 0; i < n.length; i += 2) to.push(['L', cur = [n[i], n[i + 1]]]);
    else if (c === 'H') for (const v of n) to.push(['L', cur = [v, cur[1]]]);
    else if (c === 'V') for (const v of n) to.push(['L', cur = [cur[0], v]]);
    else if (c === 'C') for (let i = 0; i < n.length; i += 6) to.push(['C', [n[i], n[i + 1]], [n[i + 2], n[i + 3]], cur = [n[i + 4], n[i + 5]]]);
    else if (c === 'Q') for (let i = 0; i < n.length; i += 4) {
      const [px, py] = cur, e: P = [n[i + 2], n[i + 3]], by = (v: number, w: number) => v + ((w - v) * 2) / 3;
      to.push(['C', [by(px, n[i]), by(py, n[i + 1])], [by(e[0], n[i]), by(e[1], n[i + 1])], cur = e]);
    }
    else if (c === 'Z' || c === 'z') { out[out.length - 1].shut = true; cur = from; }
    else throw new Error(`a crest's path can't use ${c}`);
  }
  return out;
}
const at = (p: P) => `${n2(p[0])} ${n2(p[1])}`;
const write = (runs: readonly Run[]) => runs.map((u) => `M${at(u.from)}${u.to.map((s) => (s[0] === 'L' ? `L${at(s[1])}` : `C${at(s[1])} ${at(s[2])} ${at(s[3])}`)).join('')}${u.shut ? 'Z' : ''}`).join('');
// a half and its mirror as one closed outline when it runs from the middle line back to it, and as two shapes when not
function whole(d: Shape): Run[] {
  return read(d).flatMap((u) => {
    let half = u;
    const ps = [u.from, ...u.to.map(end)];
    if (!middle(ps[0]) || !middle(ps[ps.length - 1])) {
      // a closed shape with one side on the line is turned round until it starts there
      const i = u.shut ? ps.findIndex((p, j) => j > 0 && middle(p) && middle(ps[j - 1])) : -1;
      if (i < 0) return [u, { ...u, from: flip(u.from), to: u.to.map(flipSeg) }];
      const loop: Seg[] = [...u.to, ['L', u.from]];
      half = { from: ps[i], to: [...loop.slice(i), ...loop.slice(0, i - 1)], shut: true };
    }
    const legs = [half.from, ...half.to.map(end)];
    const back = half.to.map((s, i): Seg => (s[0] === 'L' ? ['L', flip(legs[i])] : ['C', flip(s[2]), flip(s[1]), flip(legs[i])])).reverse();
    return [{ from: half.from, to: [...half.to, ...back], shut: true }];
  });
}

const FLIP = "transform='matrix(-1 0 0 1 100 0)' ";
// the emblem as a picture. `small` (under 26 points across) leaves the fine detail out and thickens the outline; `ghost`
// is it in greys, with no outline and no letters, to lie faintly behind a card
export function emblem(e: Emblem, { small = false, ghost = false }: { small?: boolean; ghost?: boolean } = {}): string {
  const edge = e.edge ?? INK, k = small ? 1.45 : 1, corners = `stroke-linejoin='${e.join ?? 'miter'}' stroke-miterlimit='${e.limit ?? 2.4}'`;
  const own = ghost ? grey : (hex: string) => hex;
  const parts = e.parts.filter(([, , , o]) => !(small && o?.x));
  let inside = '', shape = '';
  const lines: { path: string; w: number; how: string }[] = [];
  for (const [p, t, d, o = {}] of parts) {
    const hex = e.pal[p] ?? p, path = write(read(d));
    const how = o.w ? `fill='none' stroke-width='${o.w}' stroke-linejoin='${o.j ?? 'miter'}' ${o.c ? `stroke-linecap='${o.c}' ` : ''}` : '';
    if (o.h) inside += `<path color='${ghost ? '#2A3348' : edge}' stroke-width='${n2(2 * o.h * (small ? 1.3 : 1))}' ${corners} d='${o.m === 0 ? path : write(whole(d))}'/>`;
    inside += `<path color='${own(tone(hex, t))}' ${how}d='${path}'/>`;
    if (o.m !== 0) inside += `<path ${FLIP}color='${own(tone(hex, t + (o.s ?? 1)))}' ${how}d='${path}'/>`;
    if (o.in || ghost) continue;
    if (o.w) { const cap = o.c ? `stroke-linecap='${o.c}' ` : ''; lines.push({ path, w: o.w, how: cap }); if (o.m !== 0) lines.push({ path, w: o.w, how: FLIP + cap }); }
    else shape += `<path ${o.j ? `stroke-linejoin='${o.j}' ` : ''}d='${o.m === 0 ? path : write(whole(d))}'/>`;
  }
  // sharp corners stay sharp, and one too sharp for that is rounded off rather than cut flat: the same outline laid twice
  const twice = e.join ? "<use href='#o'/>" : "<use href='#o'/><use href='#o' stroke-linejoin='round'/>";
  const outline = (hex: string, w: number) => `<g color='${hex}' stroke-width='${n2(w)}' ${corners}>${twice}${lines.map((l) => `<path fill='none' stroke='${hex}' ${l.how}stroke-width='${n2(w + l.w)}' d='${l.path}'/>`).join('')}</g>`;
  if (e.word && !ghost) {
    const { at: letters, ink, line } = e.word, set = letters.map(([x, y, z, d]) => `<path transform='translate(${n2(x)} ${n2(y)}) scale(${+z.toFixed(4)})' d='${d}'/>`).join('');
    inside += `<g color='${line}' stroke-width='${n2((5 * k) / letters[0][2])}'>${set}</g><g color='${ink}' stroke-width='0'>${set}</g>`;
  }
  const [x, y, size] = e.box, grow = small ? 2.2 : 0, px = ghost ? 512 : 256;
  return `<svg xmlns='http://www.w3.org/2000/svg' width='${px}' height='${px}' viewBox='${n2(x - grow)} ${n2(y - grow)} ${n2(size + 2 * grow)} ${n2(size + 2 * grow)}'>`
    + (ghost ? '' : `<defs><g id='o' fill='currentColor' stroke='currentColor'>${shape}</g></defs>${outline(e.rim ?? '#FFFFFF', 2 * (KEY + RIM) * k)}${outline(edge, 2 * KEY * k)}`)
    // a hair of each facet's own colour round it, or the line beneath shows wherever two of them meet
    + `<g fill='currentColor' stroke='currentColor' stroke-width='.4' stroke-linejoin='round'>${inside}</g></svg>`;
}

// ---- what a drawing is made with ----
const K = 0.5523; // a quarter of a circle as one curve
const deg = Math.PI / 180;
const mix = (a: P, b: P, f: number): P => [n2(a[0] + (b[0] - a[0]) * f), n2(a[1] + (b[1] - a[1]) * f)];
const run = (ps: readonly P[]) => ps.flat();
// a disc, and the left half of one centred on the middle line
export const disc = (x: number, y: number, r: number, ry = r) => write([{ from: [x, y - ry], shut: true, to: [
  ['C', [x - K * r, y - ry], [x - r, y - K * ry], [x - r, y]], ['C', [x - r, y + K * ry], [x - K * r, y + ry], [x, y + ry]],
  ['C', [x + K * r, y + ry], [x + r, y + K * ry], [x + r, y]], ['C', [x + r, y - K * ry], [x + K * r, y - ry], [x, y - ry]]] }]);
export const half = (r: number, y = 50, ry = r) => write([{ from: [50, y - ry], shut: true, to: [
  ['C', [50 - K * r, y - ry], [50 - r, y - K * ry], [50 - r, y]], ['C', [50 - r, y + K * ry], [50 - K * r, y + ry], [50, y + ry]]] }]);
export const star = (x: number, y: number, r: number, inner = 0.42) => Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5, d = i % 2 ? r * inner : r;
  return [+(x + d * Math.cos(a)).toFixed(1), +(y + d * Math.sin(a)).toFixed(1)];
}).flat();

// points drawn on a small grid of their own, then turned (in degrees), sized and put down: a leaf, a tree, a flower
export const place = (x: number, y: number, z: number | P = 1, a = 0) => {
  const c = Math.cos(a * deg), s = Math.sin(a * deg), [zx, zy] = typeof z === 'number' ? [z, z] : z;
  return (...ps: readonly number[]): number[] => ps.map((v, i) => (i % 2 ? n2(y + ps[i - 1] * zx * s + v * zy * c) : n2(x + v * zx * c - ps[i + 1] * zy * s)));
};
// places set evenly round a centre, the first straight up: each one's angle, and the point `r` out from the centre and `d`
// past it
export const around = (x: number, y: number, n: number, off = 0) => Array.from({ length: n }, (_, i) => {
  const a = (((i + off) / n) * 2 - 0.5) * Math.PI;
  return { a, at: (r: number, d = 0): P => [n2(x + r * Math.cos(a + d)), n2(y + r * Math.sin(a + d))] };
});
// how far into the shade a face is that is turned to the angle `a`, the light being up and to the left
export const turned = (a: number, hi: number) => (Math.cos(a) * 0.55 + Math.sin(a) * 0.84) * hi;
// a sun or a moon: a disc cut in wedges, the way a stone is
export function sun({ x, y, r, n = 18, paint, t = 0, hi = 1.5 }: { x: number; y: number; r: number; n?: number; paint: string; t?: number; hi?: number }): Part[] {
  const w = Math.PI / n;
  return [[paint, t, disc(x, y, r), { m: 0 }],
    ...around(x, y, n, 0.5).map(({ a, at: to }, i): Part => [paint, t + turned(a, hi) + (i % 2 ? -0.5 : 0.4), [x, y, ...to(r, -w), ...to(r * 1.006), ...to(r, w)], { m: 0, in: 1 }])];
}

// a bird's wing: the feathers' tips T, the notches N between them, where the feathers start C, the leading edge S. Bands of
// colour run between C and S, each [paint, tone, from, to]
export function wingOf({ T, N, C, S, blade, t = -1.6, bands = [], o = {} }: { T: P[]; N: P[]; C: P[]; S: P[]; blade: string; t?: number; bands?: (readonly [string, number, number, number, Lay?])[]; o?: Lay }): Part[] {
  return [[blade, t, run([N[0], ...T.flatMap((p, i) => [p, N[i + 1]]), ...[...S].reverse()]), { ...o }],
    ...T.map((p, i): Part => [blade, t + 1.5, run([mix(C[i], C[i + 1], 0.5), p, N[i + 1], C[i + 1]]), { ...o, in: 1 }]),
    ...bands.map(([p, tt, f0, f1, more]): Part => [p, tt, run([...C.map((c, i) => mix(c, S[i], f0)), ...C.map((c, i) => mix(c, S[i], f1)).reverse()]), { ...o, in: 1, ...more }])];
}
// the wing two clubs raise the same way: feathers, a band of coverts with a stripe in it, the arm along the top
export function raised({ blade, band, stripe, arm, t = -1.6 }: { blade: string; band: string; stripe: string; arm: string; t?: number }): Part[] {
  const N: P[] = [[22, 2], [8, 6], [0, 17], [-3, 30], [-1, 43], [6, 55], [16, 64], [29, 70]], T: P[] = [[5, -7], [-6, 4], [-12, 19], [-13, 36], [-8, 53], [3, 67], [18, 77]];
  const C: P[] = [[23, 5], [17, 13], [14, 22], [14, 31], [17, 40], [23, 48], [31, 55], [44, 64]];
  return [[blade, t, run([N[0], ...T.flatMap((p, i) => [p, N[i + 1]]), [46, 70], [46, 44], [36, 22]])],
    ...T.map((p, i): Part => [blade, t + 1.5, run([mix(C[i], C[i + 1], 0.5), p, N[i + 1], C[i + 1]]), { in: 1 }]),
    [band, 0, 'M23 3C9 15 9 34 24 48 30 54 37 60 46 66L46 44 36 22z', { in: 1, s: 0.7 }],
    [stripe, -0.6, 'M25 6C14.6 17 15 33 28 44.6 34 50 40 55 46 59.6L46 44 36 22z', { in: 1 }],
    [arm, t - 1, 'M22 0C19 10 22 26 32 37.6 37 43 42 47.6 46 51L46 44C42 32 34 14 22 0z', { in: 1, h: 1.2 }]];
}
// points thrown out from a centre between two angles (0 to the right, 90 down): a mane, a crown of rays
export function burst({ cx = 50, cy = 50, n, r0, r1, a0, a1, paint, t = 0, o = {}, base = 0 }: { cx?: number; cy?: number; n: number; r0: number; r1: number | ((k: number) => number); a0: number; a1: number; paint: string; t?: number; o?: Lay; base?: number }): Part[] {
  const put = (r: number, a: number): P => [n2(cx + r * Math.cos(a * deg)), n2(cy + r * Math.sin(a * deg))], step = (a1 - a0) / n;
  return Array.from({ length: n }, (_, i) => a0 + step * i).flatMap((a, i): Part[] => {
    const m = a + step / 2, tip = put(typeof r1 === 'number' ? r1 : r1(n === 1 ? 0 : i / (n - 1)), m), root = put(base, m);
    return [[paint, t, run([root, put(r0, a), tip]), { ...o }], [paint, t + 1.2, run([root, tip, put(r0, a + step)]), { ...o }]];
  });
}
// a limb that narrows along a curve (`through` is its curve, three points a stretch after the first): a lit side, a shaded one
export function taper({ through, w0, w1 = 0, n = 14, paint, t = 0, o = {}, split = 0 }: { through: P[]; w0: number; w1?: number; n?: number; paint: string; t?: number; o?: Lay; split?: number }): Part[] {
  const count = (through.length - 1) / 3;
  const put = (u: number): P => {
    const k = Math.min(count - 1, Math.floor(u * count)), f = u * count - k;
    let q: P[] = through.slice(k * 3, k * 3 + 4);
    while (q.length > 1) q = q.slice(1).map((b, i): P => [q[i][0] + (b[0] - q[i][0]) * f, q[i][1] + (b[1] - q[i][1]) * f]);
    return q[0];
  };
  const L: P[] = [], M: P[] = [], R: P[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, a = put(Math.max(0, u - 0.004)), b = put(Math.min(1, u + 0.004)), p = put(u), d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const across: P = [-(b[1] - a[1]) / d, (b[0] - a[0]) / d], w = (w0 + (w1 - w0) * u ** 1.15) / 2, side = (z: number): P => [n2(p[0] + across[0] * z), n2(p[1] + across[1] * z)];
    L.push(side(w)); M.push(side(w * split)); R.push(side(-w));
  }
  const shaded = [...R].reverse();
  return [[paint, t, run([...L, ...shaded]), { ...o }], [paint, t + 1.5, run([...M, ...shaded]), { ...o, h: 0, in: 1 }]];
}
