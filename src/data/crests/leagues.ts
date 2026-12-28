// The leagues' own marks, for a page about the whole of one, and the stone a club gets when nobody has drawn it (28
// December 2026, docs/DEVELOPMENT.md §9.144). A league's is its game's gear in the product's night and ice, never the
// league's shield or its letters.
import { disc, taper, type Emblem, type Part } from '../../lib/crestKit.ts';
import { set } from './letters.ts';
import { ball as baseball } from './mlb.ts';

const pal = { n: '#1B2C57', i: '#4CC3FF', w: '#FFFFFF', k: '#141B2E', g: '#F7C548', b: '#8C4A25', o: '#E8702A', t: '#D9A05B' };
const look = { pal, rim: '#4CC3FF', edge: '#070D1C', join: 'round' } as const;

// a soccer ball: the panel in the middle, five round its edge, and the seams between them
function football(x: number, y: number, r: number): Part[] {
  const at = (a: number, d: number) => [+(x + r * d * Math.cos((a * Math.PI) / 180)).toFixed(2), +(y + r * d * Math.sin((a * Math.PI) / 180)).toFixed(2)];
  const ways = [0, 1, 2, 3, 4].map((i) => -90 + i * 72), p = (a: number, d: number) => at(a, d).join(' ');
  return [
    ['w', 0, disc(x, y, r), { m: 0, h: 1.6 }],
    ['w', 1.9, `M${x} ${y + r}C${x + r * 0.55} ${y + r} ${x + r} ${y + r * 0.55} ${x + r} ${y} ${x + r} ${y - r * 0.55} ${x + r * 0.7} ${y - r * 0.9} ${x + r * 0.35} ${y - r * 0.94} ${x + r * 0.8} ${y - r * 0.4} ${x + r * 0.7} ${y + r * 0.7} ${x - r * 0.5} ${y + r * 0.86}Z`, { m: 0, in: 1 }],
    ['n', 0, ways.map((a) => `M${p(a, 0.42)}L${p(a, 0.74)}M${p(a + 25, 0.8)}L${p(a, 0.72)}L${p(a - 25, 0.8)}`).join(''), { m: 0, in: 1, w: r * 0.075 }],
    ['n', 0, ways.flatMap((a) => at(a, 0.4)), { m: 0, in: 1 }], ['n', -1.4, [...at(-90, 0.4), ...at(-18, 0.4), x, y], { m: 0, in: 1 }],
    ...ways.map((a): Part => ['n', 0.4, [...at(a - 21, 0.97), ...at(a - 13, 0.76), ...at(a + 13, 0.76), ...at(a + 21, 0.97), ...at(a + 10, 1), ...at(a - 10, 1)], { m: 0, in: 1 }]),
  ];
}

export const LEAGUES: Record<string, Emblem> = {
  // crossed sticks, taped, over the puck
  NHL: { ...look, box: [-21.1, -24.1, 142.2], parts: [
    ['i', -0.6, [84.4, -9.4, 88, -6.8, 26, 83.2, 21.6, 80.4], { h: 1.4 }], ['i', 1.4, [88, -6.8, 92, -4, 30.4, 86.2, 26, 83.2], { in: 1 }],
    ['w', 0, [84.4, -9.4, 92, -4, 85, 6.2, 77.4, 0.8], { in: 1 }],
    ['w', 0, 'M21.6 80.4C18 86 14 88.6 8 89.6L-12 92.6C-17 93.4 -17 103 -11 103.4L10 103.6C20 103.4 27 98 30.4 86.2z', { h: 1.4 }],
    ['w', 2, 'M-16 98C-15.4 101.6 -14 103.2 -11 103.4L10 103.6C20 103.4 27 98 30.4 86.2L26 83.2C22 93 14 97 6 97.4z', { in: 1 }],
    ['k', 0, 'M-9 92.2L-3 91.2 -2 103.4 -8.4 103.4zM2 90.4L8 89.6C9 94 9.4 99 9 103.6L3 103.5z', { in: 1, x: 1 }],
    ['k', -1.6, 'M50 64C36 64 25 68 25 73.6V90C25 95.6 36 99.6 50 99.6z', { h: 1.8 }],
    ['n', -2.4, 'M50 64C36 64 25 68 25 73.6 25 79.2 36 83.2 50 83.2z', { in: 1 }], ['n', -0.6, 'M50 67.4C38 67.4 30 70 30 73.6 30 77.2 38 79.8 50 79.8z', { in: 1 }],
    ['i', 0, 'M30 83.4V93.6M37 85.4V96.4M44 86.4V97.4', { in: 1, w: 1.6, x: 1 }],
  ] },
  // the ball through the uprights
  NFL: { ...look, box: [-18.6, -25.6, 137.2], parts: [
    ['g', -1, [46, 30, 50, 30, 50, 106, 46, 106]], ['g', 0, [6, -20, 13, -20, 13, 25, 50, 25, 50, 32, 6, 32]],
    ['g', -2, [6, -20, 9.4, -20, 9.4, 32, 6, 32], { in: 1 }], ['g', 1.6, [13, 28.6, 50, 28.6, 50, 32, 6, 32], { in: 1 }],
    ['b', 0, 'M50 38C30 38 10 48 -4 66 10 84 30 94 50 94z', { h: 2 }],
    ['b', -1.8, 'M50 38C30 38 10 48 -4 66L50 56z', { in: 1 }], ['b', 1.6, 'M-4 66C10 84 30 94 50 94L50 80C30 79 12 74 -4 66z', { in: 1 }],
    ['w', 0, 'M17 48.4C22.6 59 22.6 73 17 83.6L23.6 87C30 74 30 58 23.6 45z', { in: 1 }], ['w', 0, 'M36 55H50M39 50V60M45 50V60M50 50V60', { in: 1, w: 3, s: 0 }],
  ] },
  // the ball over the rim
  NBA: { ...look, box: [-16.6, -19.6, 133.2], parts: [
    ['n', 1, 'M15 62C22 66 34 68 50 68V108H27C25 90 21 76 15 62z', { s: 0.4 }], ['w', 0.2, 'M22 64L42 106M36 66L49 92M50 74L31 106M34 66L25 86M50 100L46 108', { in: 1, w: 2.8 }],
    ['o', 0, disc(50, 20, 34), { m: 0, h: 1.6 }], ['o', -1.6, disc(41, 11, 20), { m: 0, in: 1 }],
    ['k', 0, 'M50 -14V54M16 20H84M26 -4C38 8 38 32 26 44M74 -4C62 8 62 32 74 44', { m: 0, in: 1, w: 3 }],
    ['i', 0, 'M50 52C28 52 10 55 10 60 10 65 28 68 50 68V63C32 63 18 62 18 60 18 58 32 57 50 57z', { h: 1.6 }],
  ] },
  // crossed bats and the ball
  MLB: { ...look, box: [-17, -20.8, 133.9], parts: [
    ...taper({ through: [[84, -10], [66, 18], [36, 62], [14, 98]], w0: 19, w1: 6.4, paint: 't', t: -0.6, o: { h: 1.4 } }),
    ['t', -0.2, disc(11.6, 101.4, 6)], ['i', 0, [27.6, 69.6, 34, 73.6, 21.4, 93.6, 15.6, 90], { in: 1, x: 1 }],
    ...baseball(50, 48, 27),
  ] },
  // crossed corner flags and the ball
  EPL: { ...look, box: [-23.6, -27.6, 147.2], parts: [
    ['w', 0, [80, -14, 85, -11.6, 20, 106, 15, 103.4], { h: 1.4 }],
    ['i', 0, 'M20 -14L15 -11.4 -18 2 -4 13 -14 27 33 21z', { h: 1.4 }], ['i', 1.8, 'M-4 13L-14 27 33 21 26 9z', { in: 1 }],
    ...football(50, 58, 33),
  ] },
};

// a club nobody has drawn: its letters on a shield cut from one stone in its colour, the first of them alone when it is small
export const stone = (color: string, letters: string, small: boolean): Emblem => ({
  box: [-9.6, -7.6, 119.2], pal: { f: color }, edge: '#070C16', join: 'round',
  word: set(small ? letters.slice(0, 1) : letters, { y: small ? 76 : 66, cap: small ? 56 : 36, wide: 62, ink: '#FFFFFF', line: '#070C16' }),
  parts: [
    ['f', -2.2, [50, -2, 27, 5, 34, 17, 50, 12]], ['f', -1.6, [27, 5, 2, 3, 15, 16, 34, 17]], ['f', -0.6, [2, 3, 1, 48, 14.6, 45.6, 15, 16]],
    ['f', 0.6, [1, 48, 10, 74, 22, 66.6, 14.6, 45.6]], ['f', 1.2, [10, 74, 30, 95, 36, 83, 22, 66.6]], ['f', 1.8, [30, 95, 50, 106, 50, 92, 36, 83]],
    ['f', 0, [50, 12, 34, 17, 15, 16, 14.6, 45.6, 22, 66.6, 36, 83, 50, 92], { s: 0.7 }], ['f', -0.9, [50, 12, 34, 17, 15, 16, 14.6, 45.6, 50, 26], { in: 1, s: 0.7 }],
  ],
});
