// An NHL club's logo at its size (30 December 2026, docs/DEVELOPMENT.md §9.177). The NHL draws every club's mark in the
// middle of a sheet half again as wide as it is tall, with room all round it, where ESPN cuts its pictures close: in the
// same square the Oilers came out at six tenths of the Chiefs. The sheet is a drawing, and a drawing's address can say
// which part of it to show (`#svgView(viewBox(...))`), so the address is given the part the mark stands in, with a
// twentieth of its longer side clear all round. Nothing else about the picture changes: it is the same file, asked for
// once, and a browser that doesn't know the words draws the whole sheet as before.
//
// Where each mark stands on its sheet of 960 by 640: left, top, right, bottom, measured from the NHL's own files for a
// white ground and a dark one (they agree to a few points; the wider is kept). A club that isn't here, a new one or
// one whose drawing hasn't been measured, keeps its whole sheet, which is never wrong, only small. When a club changes
// its logo its line is measured again: a mark drawn outside the part named here would be cut. scripts/nhl-marks.mjs
// measures every file against this table, and the `NHL logos` workflow runs it daily.
const MARKS: Record<string, [number, number, number, number]> = {
  ANA: [197, 67, 762, 572], BOS: [202, 42, 757, 597], BUF: [201, 41, 758, 598], CGY: [207, 82, 752, 557],
  CAR: [146, 119, 813, 520], CHI: [197, 74, 762, 565], COL: [196, 86, 763, 553], CBJ: [181, 61, 778, 577],
  DAL: [146, 46, 813, 593], DET: [141, 69, 818, 570], EDM: [198, 38, 761, 601], FLA: [241, 52, 718, 587],
  LAK: [119, 90, 840, 549], MIN: [145, 104, 813, 535], MTL: [151, 95, 808, 544], NSH: [170, 136, 789, 503],
  NJD: [221, 55, 738, 584], NYI: [216, 65, 743, 574], NYR: [232, 81, 727, 558], OTT: [150, 57, 809, 582],
  PHI: [196, 121, 763, 518], PIT: [201, 55, 758, 584], SJS: [162, 53, 798, 586], SEA: [268, 54, 691, 585],
  STL: [204, 102, 754, 537], TBL: [195, 54, 764, 584], TOR: [223, 33, 736, 606], UTA: [135, 66, 824, 573],
  VAN: [193, 48, 766, 591], VGK: [276, 44, 683, 595], WSH: [123, 92, 836, 547], WPG: [193, 33, 766, 606],
  // the league's own shield, as tall as its sheet: its room is above and below the sheet
  NHL: [198, 0, 762, 639],
};

// only a club's logo of today, by its letters: an old season's or a second mark is another drawing on another sheet
const NHL_LOGO = /^https:\/\/assets\.nhle\.com\/logos\/nhl\/svg\/([A-Z]{2,4})_(?:light|dark)\.svg(?:\?[^#]*)?$/;

// the part of its sheet a measured mark stands in, with its air: left, top, width, height
function partOf(url: string): [number, number, number, number] | null {
  const mark = MARKS[NHL_LOGO.exec(url)?.[1] ?? ''];
  if (!mark) return null;
  const [left, top, right, bottom] = mark, wide = right - left + 1, tall = bottom - top + 1, air = Math.round(Math.max(wide, tall) / 20);
  return [left - air, top - air, wide + 2 * air, tall + 2 * air];
}

// the address with the part to show, or the address as it came
export function cutClose(url: string): string {
  const part = partOf(url);
  return part ? `${url}#svgView(viewBox(${part.join(',')}))` : url;
}

// A picture cut close fills the box it is given: an iPhone goes on believing the drawing has its sheet's shape, and told
// to keep that shape (object-contain) it draws the mark as small as before. The drawing keeps its own shape either way.
export const cutFit = { objectFit: 'fill' } as const;

// What draws a logo itself is handed the drawing and not an address: a canvas on the phone (the pictures a fan shares,
// src/lib/fanCards.ts) and the Worker (the pictures a link unfolds with, worker/fans.ts). Neither has a shape to go by,
// since the NHL's drawings say no size, and both stretched every club's mark to the square they were given: half again
// as tall as it is, in every shared picture since the first. So here the drawing itself is told the part its mark
// stands in and a size of that shape, and whoever draws it keeps the shape (`contain` below on a canvas, `objectFit:
// 'contain'` in the Worker's cards). A drawing that hasn't been measured, or stands on another sheet, keeps its whole
// view and is told that view's size; one with no view to read comes back as it came.
const ROOT = /<svg\b[^>]*>/i;
const VIEW = /\sviewBox\s*=\s*(["'])\s*(-?[\d.]+)[\s,]+(-?[\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*\1/i;
const SAID = /\s(?:width|height|preserveAspectRatio)\s*=\s*(?:"[^"]*"|'[^']*')/gi;
export function cutSheet(svg: string, url: string): string {
  const root = ROOT.exec(svg), view = root && VIEW.exec(root[0]);
  if (!root || !view) return svg;
  const whole = view.slice(2, 6).map(Number);
  if (!(whole[2] > 0 && whole[3] > 0)) return svg;
  // the table was measured on the NHL's sheet of 960 by 640: on any other its numbers mean nothing
  const [x, y, w, h] = (whole.join(' ') === '0 0 960 640' && partOf(url)) || whole;
  const open = root[0].replace(VIEW, '').replace(SAID, '').replace(/\s*(\/?)>$/, ` viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}"$1>`);
  return svg.slice(0, root.index) + open + svg.slice(root.index + root[0].length);
}

// A picture in a box at its own shape, in the middle: where to draw it, and how large (left, top, width, height). A
// picture whose shape isn't known takes the whole box, as it always did.
export function contain(wide: number, tall: number, x: number, y: number, w: number, h: number): [number, number, number, number] {
  if (!(wide > 0 && tall > 0)) return [x, y, w, h];
  // the side that reaches the box is the box's own, to the point
  const [dw, dh] = wide * h >= tall * w ? [w, (tall * w) / wide] : [(wide * h) / tall, h];
  return [x + (w - dw) / 2, y + (h - dh) / 2, dw, dh];
}
