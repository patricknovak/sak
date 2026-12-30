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

// the address with the part to show, or the address as it came
export function cutClose(url: string): string {
  const mark = MARKS[NHL_LOGO.exec(url)?.[1] ?? ''];
  if (!mark) return url;
  const [left, top, right, bottom] = mark, wide = right - left + 1, tall = bottom - top + 1, air = Math.round(Math.max(wide, tall) / 20);
  return `${url}#svgView(viewBox(${left - air},${top - air},${wide + 2 * air},${tall + 2 * air}))`;
}

// A picture cut close fills the box it is given: an iPhone goes on believing the drawing has its sheet's shape, and told
// to keep that shape (object-contain) it draws the mark as small as before. The drawing keeps its own shape either way.
export const cutFit = { objectFit: 'fill' } as const;
