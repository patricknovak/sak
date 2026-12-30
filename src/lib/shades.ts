// The shades the site draws from a league's one colour (brand.colors.gold): the shine on its wordmark, the lit tab, its
// buttons. On its own, with nothing from the app in it, so the rule below can be tested.
const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hexOf = (c: number[]) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const toward = (c: number[], to: number, t: number) => c.map((v) => v + (to - v) * t);

// how bright a colour looks, 0 to 1, and how far apart two of them are to a reader (WCAG's contrast ratio, 1 to 21)
const light = (c: number[]) => {
  const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string): number => {
  const [x, y] = [light(rgbOf(a)), light(rgbOf(b))].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

// A league can pick any colour at all, and its colour is words on the night background as well as the ground its buttons'
// dark words stand on. One too dark for that (a navy, a maroon) is lifted toward white until it reads; the colours the
// picker offers are all bright enough and stay as they are.
const NIGHT = '#0b1220';
export function bright(hex: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  let c = rgbOf(hex);
  while (contrast(hexOf(c), NIGHT) < 4.5) c = toward(c, 255, 0.06);
  return hexOf(c);
}

export function brandShades(gold: string): Record<string, string> {
  const own = bright(gold), c = rgbOf(own);
  return {
    '--color-gold': own, '--gold-rgb': c.join(' '),
    '--gold-hi': hexOf(toward(c, 255, 0.68)), '--gold-soft': hexOf(toward(c, 255, 0.72)), '--gold-lo': hexOf(toward(c, 0, 0.3)),
    '--gold-btn-hi': hexOf(toward(c, 255, 0.4)), '--gold-btn-lo': hexOf(toward(c, 0, 0.1)),
  };
}
