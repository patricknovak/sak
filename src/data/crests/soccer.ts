// Soccer has too many clubs for an emblem each, and everyone knows a club by its shirt, so its crest is the shirt: the
// colours, how they are worn, and the feed's letters for the club across the chest (28 December 2026, docs/DEVELOPMENT.md
// §9.144). No club's badge, sponsor or maker's mark is ever on one.
import { contrast, INK, type Emblem, type Part } from '../../lib/crestKit.ts';
import { set } from './letters.ts';

export type Way = 'stripes' | 'broad' | 'hoops' | 'chest' | 'centre' | 'pair' | 'halves' | 'sash' | 'diagonal';
// `body` is the shirt and `trim` its collar and cuffs, white unless it says (`collar` or `cuff` where one is another
// colour). `worn` is how the `second` colour is worn, with a `third` where there is one; `sleeve` is for sleeves unlike the
// body, and `ink` the letters', white unless it says
export interface Shirt { body: string; trim?: string; collar?: string; cuff?: string; sleeve?: string; worn?: Way; second?: string; third?: string; ink?: string }

const W = '#FFFFFF', K = '#15171C';
// By the club's name without its FC (plainName in src/lib/clubOf.ts), since two leagues share letters
export const SOCCER: Record<string, Shirt> = {
  // England
  'arsenal': { body: '#DB0007', sleeve: W, cuff: '#DB0007' },
  'aston villa': { body: '#670E36', sleeve: '#95BFE5', trim: '#95BFE5', cuff: '#670E36', ink: '#95BFE5' },
  'birmingham city': { body: '#1A3FBF' },
  'bournemouth': { body: '#DA291C', worn: 'stripes', second: K, trim: K },
  'brentford': { body: '#D20000', worn: 'stripes', second: W, trim: K },
  'brighton hove albion': { body: '#0057B8', worn: 'stripes', second: W },
  'burnley': { body: '#6C1D45', sleeve: '#99D6EA', trim: '#99D6EA', cuff: '#6C1D45' },
  'charlton athletic': { body: '#D4021D', collar: K },
  'chelsea': { body: '#034694' },
  'coventry city': { body: '#4FA3DC', cuff: '#12355B' },
  'crystal palace': { body: '#1B458F', worn: 'broad', second: '#C4122E' },
  'everton': { body: '#003399' },
  'fulham': { body: W, trim: K, ink: K },
  'hull city': { body: '#F5A12D', worn: 'stripes', second: K, trim: K },
  'ipswich town': { body: '#0044A9', cuff: '#DE2C37' },
  'leeds united': { body: W, trim: '#1D428A', cuff: '#FFCD00', ink: '#1D428A' },
  'leicester city': { body: '#003090', trim: '#FDBE11' },
  'liverpool': { body: '#C8102E' },
  'london city lionesses': { body: '#0B1F3F', trim: '#35C0D0', ink: '#35C0D0' },
  'manchester city': { body: '#6CABDD' },
  'manchester united': { body: '#DA291C', trim: K, ink: '#FBE122' },
  'newcastle united': { body: K, worn: 'stripes', second: W },
  'nottingham forest': { body: '#DD0000' },
  'southampton': { body: '#D71920', worn: 'stripes', second: W, trim: K },
  'sunderland': { body: '#EB172B', worn: 'broad', second: W, trim: K },
  'tottenham hotspur': { body: W, trim: '#132257', ink: '#132257' },
  'west ham united': { body: '#7A263A', sleeve: '#1BB1E7', trim: '#1BB1E7', cuff: '#7A263A', ink: '#F3D459' },
  'wolverhampton wanderers': { body: '#FDB913', trim: '#231F20', ink: '#231F20' },
  // the MLS and the NWSL
  'angel city': { body: '#202121', trim: '#F5B9AE', ink: '#F5B9AE' },
  'atlanta united': { body: '#221F1F', worn: 'broad', second: '#9A0A1C', trim: '#C2B184', ink: '#C2B184' },
  'austin': { body: '#00B140', worn: 'stripes', second: K, trim: K },
  'bay': { body: '#051C2C', trim: '#E5554F', ink: '#E5554F' },
  'charlotte': { body: '#1A85C8', trim: K },
  'chicago fire': { body: '#B81137', worn: 'chest', second: W, trim: '#141B4D', ink: '#141B4D' },
  'chicago stars': { body: '#41B6E6', trim: '#C8102E' },
  'cincinnati': { body: '#003087', trim: '#FE5000', ink: '#FE5000' },
  'colorado rapids': { body: '#862633', trim: '#8BB8E8', ink: '#8BB8E8' },
  'columbus crew': { body: '#FEDD00', trim: K, ink: K },
  'd c united': { body: K, trim: '#EF3E42' },
  'dallas': { body: '#C8102E', worn: 'hoops', second: W, trim: '#1B365D' },
  'gotham': { body: K, trim: '#9ADBE8', ink: '#9ADBE8' },
  'houston dash': { body: '#FF6B00', trim: '#101820' },
  'houston dynamo': { body: '#FF6B00', trim: '#101820', ink: '#101820' },
  'inter miami': { body: '#F7B5CD', trim: '#231F20', ink: '#231F20' },
  'kansas city current': { body: '#62CBC9', trim: '#CF3339' },
  'la galaxy': { body: W, worn: 'sash', second: '#00245D', trim: '#FFD200', cuff: '#00245D', ink: '#FFD200' },
  'lafc': { body: K, trim: '#C39E6D', ink: '#C39E6D' },
  'minnesota united': { body: '#2A2E33', worn: 'sash', second: '#8CD2F4', trim: '#8CD2F4' },
  'montreal': { body: '#0033A0', worn: 'stripes', second: K, trim: '#C1C5C8' },
  'nashville': { body: '#ECE83A', trim: '#1F1646', ink: '#1F1646' },
  'new england revolution': { body: '#0A2240', trim: '#CE0E2D' },
  'new york city': { body: '#6CACE4', trim: '#041E42', ink: '#041E42' },
  'north carolina courage': { body: '#01426A', trim: '#CE0E2D' },
  'orlando city': { body: '#633492', trim: '#FDE192', ink: '#FDE192' },
  'orlando pride': { body: '#5F259F', trim: '#9ADBE8', ink: '#9ADBE8' },
  'philadelphia union': { body: '#0B2338', worn: 'centre', second: '#B19B69', trim: '#B19B69' },
  'portland thorns': { body: '#971D1F', trim: K },
  'portland timbers': { body: '#00482B', worn: 'halves', second: '#2F7A3B', trim: '#D69A00', ink: '#F0C04A' },
  'racing louisville': { body: '#C5B5F2', trim: '#1E1A34', ink: '#1E1A34' },
  'real salt lake': { body: '#B30838', sleeve: '#013A81', trim: '#F1AA00', ink: '#F1AA00' },
  'red bull new york': { body: W, trim: '#BA0C2F', ink: '#BA0C2F' },
  'san diego': { body: '#12213F', trim: '#6FC7EA', ink: '#6FC7EA' },
  'san diego wave': { body: '#032E62', trim: '#21C6D9', ink: '#21C6D9' },
  'san jose earthquakes': { body: '#0067B1', trim: K },
  'seattle reign': { body: '#0C2340', trim: '#6CA6DE' },
  'seattle sounders': { body: '#5D9741', trim: '#005695' },
  'sporting kansas city': { body: '#91B0D5', worn: 'hoops', second: '#002F65', trim: '#002F65' },
  'st louis city': { body: '#DD004A', trim: '#0A1E2C' },
  'toronto': { body: '#B81137', trim: '#455560' },
  'utah royals': { body: '#FDB71A', trim: '#0E1735', ink: '#0E1735' },
  'vancouver whitecaps': { body: W, worn: 'chest', second: '#00245E', trim: '#9DC2EA', cuff: '#00245E' },
  'washington spirit': { body: K, trim: '#EDE939', ink: '#EDE939' },
  // Mexico
  'america': { body: '#F7D94C', trim: '#00205B', cuff: '#C8102E', ink: '#00205B' },
  'atlas': { body: '#C8102E', worn: 'halves', second: K, trim: K },
  'atletico de san luis': { body: '#C8102E', worn: 'stripes', second: W, trim: '#14296B' },
  'cruz azul': { body: '#1D4FA1', cuff: '#D8232A' },
  'guadalajara': { body: W, worn: 'broad', second: '#CD1F2D', trim: '#0E2A5C', sleeve: '#CD1F2D' },
  'juarez': { body: '#7AC143', trim: K },
  'leon': { body: '#007A3D', trim: '#F7D117' },
  'mazatlan': { body: '#4B2E83', trim: K },
  'monterrey': { body: '#0B2A5B', worn: 'stripes', second: W },
  'necaxa': { body: '#D71920', worn: 'stripes', second: W },
  'pachuca': { body: '#0A2A66', worn: 'broad', second: W },
  'puebla': { body: W, worn: 'sash', second: '#1D4FA1', trim: '#1D4FA1' },
  'pumas unam': { body: '#0B1F41', trim: '#C5A052', ink: '#C5A052' },
  'santos laguna': { body: '#00833E', worn: 'hoops', second: W },
  'tigres uanl': { body: '#FDB515', trim: '#0057A4', ink: '#0057A4' },
  'tijuana': { body: '#C8102E', sleeve: K, trim: K, cuff: '#C8102E' },
  'toluca': { body: '#C8102E', cuff: '#C8102E' },
  // the rest of Europe, the clubs the Champions League keeps bringing back
  'ajax amsterdam': { body: W, worn: 'centre', second: '#D2122E', trim: '#D2122E' },
  'atalanta': { body: '#1E71B8', worn: 'stripes', second: K, trim: K },
  'athletic club': { body: '#EE2523', worn: 'stripes', second: W, trim: K },
  'atletico madrid': { body: '#CB3524', worn: 'broad', second: W, trim: '#272E61' },
  'barcelona': { body: '#004D98', worn: 'broad', second: '#A50044', trim: '#EDBB00', ink: '#EDBB00' },
  'bayer leverkusen': { body: K, worn: 'halves', second: '#E32221', trim: '#E32221' },
  'bayern munich': { body: '#DC052D', cuff: '#0066B2' },
  'benfica': { body: '#D0021B', collar: '#D0021B' },
  'bodo glimt': { body: '#FFE600', trim: K, ink: K },
  'bologna': { body: '#A21C26', worn: 'stripes', second: '#1A2F48' },
  'borussia dortmund': { body: '#FDE100', sleeve: K, trim: K, cuff: '#FDE100', ink: K },
  'celtic': { body: W, worn: 'hoops', second: '#16973B', trim: '#16973B' },
  'club brugge': { body: '#0078BF', worn: 'broad', second: K, trim: K },
  'copenhagen': { body: W, trim: '#0F3F8F', ink: '#0F3F8F' },
  'eintracht frankfurt': { body: K, worn: 'stripes', second: '#E1000F' },
  'fenerbahce': { body: '#163962', worn: 'stripes', second: '#FFED00', trim: '#FFED00' },
  'feyenoord rotterdam': { body: '#D8232A', worn: 'halves', second: W, trim: K },
  'galatasaray': { body: '#A90432', worn: 'halves', second: '#FDB912', trim: '#FDB912' },
  'internazionale': { body: '#0068A8', worn: 'stripes', second: K, trim: K },
  'juventus': { body: K, worn: 'broad', second: W },
  'lille': { body: '#E01E13', trim: '#20325F' },
  'lyon': { body: W, worn: 'pair', second: '#DA0812', third: '#14387F', trim: '#14387F' },
  'marseille': { body: W, trim: '#2FAEE0', ink: '#2FAEE0' },
  'milan': { body: '#FB090B', worn: 'stripes', second: K, trim: K },
  'monaco': { body: '#E51B22', worn: 'diagonal', second: W },
  'napoli': { body: '#12A0D7' },
  'olympiacos': { body: '#CC0E22', worn: 'broad', second: W },
  'paris saint germain': { body: '#0A2D59', worn: 'centre', second: '#DA291C', third: W },
  'porto': { body: '#00428C', worn: 'broad', second: W, sleeve: W, trim: '#00428C' },
  'psv eindhoven': { body: '#ED1C24', worn: 'broad', second: W, trim: '#1B1B3A' },
  'rangers': { body: '#1B458F', cuff: '#D71920' },
  'leipzig': { body: W, trim: '#DD0741', ink: '#DD0741' },
  'real betis': { body: '#0BB363', worn: 'stripes', second: W },
  'real madrid': { body: W, trim: '#FEBE10', ink: '#2B2F7D' },
  'real sociedad': { body: '#0067B1', worn: 'broad', second: W },
  'roma': { body: '#8E1F2F', trim: '#F0BC42', ink: '#F0BC42' },
  'shakhtar donetsk': { body: '#F26522', trim: K, ink: K },
  'slavia prague': { body: W, worn: 'halves', second: '#D4011D', trim: '#D4011D' },
  'sporting': { body: '#008057', worn: 'hoops', second: W, trim: K },
  'stuttgart': { body: W, worn: 'chest', second: '#E32219', trim: '#E32219' },
  'union st gilloise': { body: '#FFDD00', trim: '#0055A4', ink: '#0055A4' },
  'villarreal': { body: '#FFE667', trim: '#005187', ink: '#005187' },
};

type P = readonly [x: number, y: number];
// the left half of the body from the collar down to the hem, and the folds that catch the light or lose it, each with its tone
const BODY: readonly P[] = [[50, 17], [43, 14], [37, 5], [26, 9], [25, 36], [23, 60], [24.4, 100], [50, 102]];
const FOLDS: readonly (readonly [tone: number, shape: readonly P[]])[] = [
  [-0.4, BODY], [-1.6, [[43, 14], [37, 5], [26, 9], [25, 36], [37, 25]]],
  [1.1, [[25, 36], [35, 46], [28.6, 63], [33, 85], [24.4, 100], [23, 60]]], [2.1, [[24.4, 100], [33, 85], [50, 92], [50, 102]]],
];
const over = (shape: readonly P[]) => shape.map(([x, y]): P => [100 - x, y]).reverse();
// what of a shape lies inside another whose corners all point out, given clockwise
function cut(shape: readonly P[], by: readonly P[]): number[] {
  let out = shape;
  by.forEach((a, i) => {
    const b = by[(i + 1) % by.length], was = out, kept: P[] = [];
    const side = (p: P) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    was.forEach((p, j) => {
      const q = was[(j + 1) % was.length], s = side(p), t = side(q);
      if (s >= 0) kept.push(p);
      if (s * t < 0) { const k = s / (s - t); kept.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); }
    });
    out = kept;
  });
  return out.flat().map((v) => +v.toFixed(2));
}
const down = (x0: number, x1: number): P[] => [[x0, 0], [x1, 0], [x1, 110], [x0, 110]];
const along = (y0: number, y1: number): P[] => [[0, y0], [50, y0 + 2], [50, y1 + 2], [0, y1]]; // it dips to the crease down the middle
// each way of wearing the other colours, as the shapes they fill: 2 the second, 3 the third; drawn on the left and mirrored,
// or `once` where the two sides differ
const WAYS: Record<Way, readonly (readonly [colour: 2 | 3, shape: readonly P[], once?: 1])[]> = {
  stripes: [[2, down(30.4, 37)], [2, down(43.6, 50)]],
  broad: [[2, down(20, 30.6)], [2, down(41, 50)]],
  hoops: [[2, along(31, 43)], [2, along(55, 67)], [2, along(79, 91)]],
  chest: [[2, along(33, 63)]],
  centre: [[3, down(36.4, 50)], [2, down(39.6, 50)]],
  pair: [[2, down(39.6, 50), 1], [3, down(50, 60.4), 1]],
  halves: [[2, down(50, 100), 1]],
  sash: [[2, [[20, 4], [40, 4], [84, 84], [84, 112], [78, 112]], 1]],
  diagonal: [[2, [[14, 106], [86, 2], [110, 2], [110, 110], [14, 110]], 1]],
};

// one club's shirt laid flat, with letters across the chest or none
export function shirt({ body, trim = W, collar = trim, cuff = trim, sleeve = body, worn, second = trim, third = second, ink = W }: Shirt, letters: string): Emblem {
  const laid = (worn ? WAYS[worn] : []).flatMap(([c, by, once]) => FOLDS.flatMap(([t, f]): Part[] => (once
    ? [[`${c}`, t, cut(f, by), { m: 0, in: 1 }], [`${c}`, t + 1, cut(over(f), by), { m: 0, in: 1 }]]
    : [[`${c}`, t, cut(f, by), { in: 1 }]]))).filter(([, , d]) => d.length > 4);
  // letters in a light colour have the crest's dark line round them, letters in a dark one the colour they lie on
  const under = !worn ? body : worn === 'chest' ? second : W;
  return {
    box: [-7.6, -4.6, 115.2], pal: { b: body, s: sleeve, c: collar, u: cuff, 2: second, 3: third }, join: 'round',
    word: set(letters, { y: 61, cap: 24, wide: 46, ink, line: contrast(ink, INK) >= 4.4 ? INK : under }),
    parts: [
      ['c', 2.4, [50, 5, 42, 4, 39, 7, 44, 14, 50, 17], { s: 0.4 }],
      ...FOLDS.map(([t, f], i): Part => ['b', t, f.flat(), i ? { in: 1 } : {}]), ...laid,
      ['s', -0.8, [28, 8, 18, 12, 8, 24, -2, 42, 17, 53, 25, 38]], ['s', 0.6, [25, 38, 28, 8, 22, 26, 10, 48.8, 17, 53], { in: 1 }],
      ['u', 0, [-2, 42, 0.9, 36.9, 20, 47.9, 17, 53], { in: 1 }], ['c', 0, [50, 13, 45, 11.4, 41, 4.6, 36.6, 5.4, 42.4, 15, 50, 18.6], { in: 1 }],
    ],
  };
}
