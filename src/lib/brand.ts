// How the site looks and talks for the league it is showing. Every name the SaK site hard-codes today
// (the wordmark, the trophy, the Peter, Garry, the coins) comes through here, so a second league on
// Super Pools is a row in `leagues`, not a fork of the code. A league that hasn't named a prize or its coins gets the
// product's plain words (`PLAIN`), never SaK's own; SaK's row names every one of them.
import { useLeague } from './store';

export interface Brand {
  wordmark: { a: string; b: string };   // "SAK" + "SUPERLEAGUE"
  tagline: string;
  short: string;                        // the league's short name ("SaK"): "SaK points", "SaK pick #12"
  trophy: string;                       // the season-long prize (the whole year)
  regular: string;                      // the regular-season prize
  playoff: string;                      // the playoff prize
  booby: string;                        // the last-place "prize"
  fund: string;                         // where the fund share of the entry goes
  bot: { name: string; emoji: string }; // the league's AI voice
  coin: { name: string; emoji: string };
  bank: string;                         // where the coins are kept ("St. Patrick’s Bank")
  colors: { gold: string };
}

// the product behind the league (docs/BRAND.md): the name, the line under it, and where it lives.
// Supercoins is the product currency (landing/index.html, BRAND.md); a pool may still nickname its coins
// (Goblets for Love Is Blind on together.html, St. Patrick coins for SaK).
export const PRODUCT = {
  name: 'Super Pools',
  tagline: 'Fantasy pools from the future',
  domain: 'superpoolsai.com',
  url: 'https://superpoolsai.com',
  wordmark: { a: 'SUPER', b: 'POOLS' },
  coin: { name: 'Supercoins', emoji: '🪙' },
} as const;

// the product's front door for a share that leaves the league (a night, a table): tagged so the landing's first-touch
// record (landing/site.js) says which card brought someone in. Never the league's own address: its pages are private.
export const PRODUCT_SHARE_URL = (card: string) => `${PRODUCT.url}/?utm_source=share&utm_medium=card&utm_campaign=${encodeURIComponent(card)}`;

export const SAK_BRAND: Brand = {
  wordmark: { a: 'SAK', b: 'SUPERLEAGUE' }, tagline: 'She’s A Keeper', short: 'SaK', trophy: 'The SAK Cup', regular: 'The Johnson',
  playoff: 'The Playoff Cup', booby: 'The Peter', fund: 'SaK Fund', bot: { name: 'Garry', emoji: '🎙️' }, coin: { name: 'St. Patrick coins', emoji: '☘️' },
  bank: 'St. Patrick’s Bank', colors: { gold: '#f7c548' },
};

// What a league that hasn't named them is given (22 December 2026, docs/DEVELOPMENT.md §9.121). Until then a new
// fantasy league, whose start names only its cup and its wooden spoon, read "The Johnson" for its regular-season
// prize: SaK's own trophy, in a stranger's league. The cup and the spoon are the words `fantasy_start` seeds, the coin
// is the product's.
const PLAIN = { trophy: 'The Cup', regular: 'The Regular Season Title', playoff: 'The Playoff Cup', booby: 'The Wooden Spoon' };

// the league's brand; the short name comes from the league row, and the fund is named after it unless the brand names
// it (the database does the same in _fund_name). With no brand row at all (the page before a league has loaded, and
// SaK's own address) it is SaK's; the voice keeps SaK's name where a league hasn't named its own, because that is the
// name the database and the voice itself answer to
export function brandOf(raw: Partial<Brand> | null | undefined, short?: string | null): Brand {
  const s = short || raw?.short || SAK_BRAND.short;
  if (!raw) return { ...SAK_BRAND, short: s, fund: `${s} Fund` };
  const coin = { ...PRODUCT.coin, ...raw.coin };
  return {
    ...SAK_BRAND, ...PLAIN, ...raw, short: s, fund: raw.fund || `${s} Fund`, coin, tagline: raw.tagline ?? '', bank: raw.bank || (/ coins$/i.test(coin.name) ? `${coin.name.replace(/ coins$/i, '')}’s Bank` : 'The Bank'),
    wordmark: { ...PRODUCT.wordmark, ...raw.wordmark }, bot: { ...SAK_BRAND.bot, ...raw.bot }, colors: { ...SAK_BRAND.colors, ...raw.colors },
  };
}

// what a pool is called in a sentence: its tagline when the host wrote one, otherwise its name. pool_start seeds every
// pack-less pool with the tagline 'A Super Pools pool' (migration 153), which is a placeholder, not a title.
export const SEEDED_TAGLINE = 'A Super Pools pool';
export function poolTitle(brand: Pick<Brand, 'tagline'> | null | undefined, name: string | null | undefined): string {
  const t = brand?.tagline?.trim();
  return t && t !== SEEDED_TAGLINE ? t : (name?.trim() || PRODUCT.name);
}

// a prize's name without its article, for "Peter Punishment" and "SAK Cup race"
export const bare = (name: string) => name.replace(/^The /, '');

export function useBrand(): Brand {
  const { brand } = useLeague();
  return brand;
}

// The league's colour on the page. SaK's gold is what index.css already draws with, so SaK sets nothing; another league's
// colour replaces the accent and the shades made from it (the shine on the wordmark, the lit tab, the gold buttons).
const GOLD_VARS = ['--color-gold', '--gold-rgb', '--gold-hi', '--gold-soft', '--gold-lo', '--gold-btn-hi', '--gold-btn-lo'];
const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hexOf = (c: number[]) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const toward = (c: number[], to: number, t: number) => c.map((v) => v + (to - v) * t);

export function brandShades(gold: string) {
  const c = rgbOf(gold);
  return {
    '--color-gold': gold, '--gold-rgb': c.join(' '),
    '--gold-hi': hexOf(toward(c, 255, 0.68)), '--gold-soft': hexOf(toward(c, 255, 0.72)), '--gold-lo': hexOf(toward(c, 0, 0.3)),
    '--gold-btn-hi': hexOf(toward(c, 255, 0.4)), '--gold-btn-lo': hexOf(toward(c, 0, 0.1)),
  } as Record<string, string>;
}

export function applyBrandColors(gold: string | undefined) {
  const root = document.documentElement.style;
  if (!gold || !/^#[0-9a-f]{6}$/i.test(gold) || gold.toLowerCase() === SAK_BRAND.colors.gold) { GOLD_VARS.forEach((v) => root.removeProperty(v)); return; }
  Object.entries(brandShades(gold.toLowerCase())).forEach(([k, v]) => root.setProperty(k, v));
}
