// Share cards for prediction pools (docs/POOLS.md section 6: "share cards after every drop"): a picture a member posts
// to the group chat (my call, the call that came in, the standings), drawn on the phone in the pool's own colours, so
// it costs nothing to make and nothing leaves the device until the member shares it. 1080 x 1350, the shape every chat
// and story shows whole.
import qrcode from 'qrcode-generator';
import type { ShareJob } from './share';
import { rpc } from './supabase';
import { percent } from './format';
import { inviteLinkWithSrc } from './inviteShare';

export interface CardBrand { wordmark: { a: string; b: string }; color: string; coin: { name: string; emoji: string }; pool: string }
export type ShareCard =
  | { kind: 'call'; brand: CardBrand; who: string; question: string; answer: string; answerColor: string; chance: number; pays: number; staked: number }
  | { kind: 'won'; brand: CardBrand; who: string; question: string; answer: string; answerColor: string; won: number; staked: number }
  | { kind: 'leaders'; brand: CardBrand; title: string; rows: { name: string; worth: number; color: string; me?: boolean; rank?: number; label?: string }[] }
  // a prop sheet: the game, each call with the answer given and whether it came in (null while it's still to play)
  | { kind: 'sheet'; brand: CardBrand; who: string; title: string; score: string; rows: { q: string; answer: string; right: boolean | null }[]; eyebrow?: string }
  // a squares grid with the digits drawn: the whole grid, my squares lit, and what each checkpoint of the game gave
  | { kind: 'grid'; brand: CardBrand; eyebrow: string; title: string; score: string; size: 5 | 10; top: { name: string; color: string | null; digits: number[] }; side: { name: string; color: string | null; digits: number[] };
      taken: string[]; mine: string[]; hits: string[]; points: { label: string; score: string | null; coins: number }[] }
  // the pool's week (src/lib/poolWeek.ts): up to five lines, each a member and what they did
  | { kind: 'week'; brand: CardBrand; range: string; rows: { icon: string; label: string; name: string; color: string; text: string }[] };

const W = 1080, H = 1350;
const DISPLAY = "'Barlow Condensed', 'Inter', system-ui, sans-serif", SANS = "'Inter', system-ui, sans-serif";

export function wrap(ctx: CanvasRenderingContext2D, text: string, max: number) {
  const out: string[] = []; let line = '';
  for (const w of text.split(/\s+/)) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width > max && line) { out.push(line); line = w; } else line = t;
  }
  if (line) out.push(line);
  return out;
}
// the biggest size at which the text fits in the lines it is allowed
export function fit(ctx: CanvasRenderingContext2D, text: string, max: number, lines: number, from: number, to: number, font: (px: number) => string) {
  for (let px = from; px >= to; px -= 4) { ctx.font = font(px); const l = wrap(ctx, text, max); if (l.length <= lines) return { px, lines: l }; }
  ctx.font = font(to); const l = wrap(ctx, text, max);
  return { px: to, lines: l.length > lines ? [...l.slice(0, lines - 1), `${l.slice(lines - 1).join(' ').slice(0, 40)}…`] : l };
}
const n = (x: number) => Math.round(x).toLocaleString();

// the pool's join link on the card (15 December 2026): a card posted in a group chat or a story is the pool's best
// advert, and until now it led nowhere. In a prediction pool every card carries the pool's open link (pool_share_link,
// migration 311): printed under the pool's name, as a QR code a friend can scan off a screenshot, and as the link the
// share sheet sends with the picture. The link's src names the card, so a join it brings is counted against it.
type Joinable = ShareCard & { join?: string };
const qrOn = (ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number) => {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), pad = 10, cell = (size - pad * 2) / n;
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.roundRect(x, y, size, size, 16); ctx.fill();
  ctx.fillStyle = '#070c18';
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) ctx.fillRect(x + pad + k * cell, y + pad + r * cell, Math.ceil(cell), Math.ceil(cell));
};
export const cardSrc = (c: ShareCard) => `card_${('eyebrow' in c && c.eyebrow ? c.eyebrow : c.kind).toLowerCase().replace(/^my\s+/, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24)}`;
async function joinLinkFor(c: ShareCard): Promise<string | null> {
  try { const code = await rpc<string>('pool_share_link'); return code ? inviteLinkWithSrc(code, { src: cardSrc(c) }) : null; }
  catch { return null; }   // a fantasy league, a spectator's seat: no open link, and the card is drawn as before
}

export async function drawCard(c: Joinable): Promise<Blob> {
  // a canvas only draws with a font that has loaded, and the page may not have used these weights yet
  await Promise.all([`italic 800 76px ${DISPLAY}`, `800 40px ${DISPLAY}`, `900 96px ${DISPLAY}`, `800 34px ${SANS}`, `700 34px ${SANS}`, `600 34px ${SANS}`]
    .map((f) => document.fonts?.load(f).catch(() => null)));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d')!;
  const col = c.brand.color;
  // the night: deep navy, the pool's colour glowing in from the top corner
  ctx.fillStyle = '#070c18'; ctx.fillRect(0, 0, W, H);
  let g = ctx.createRadialGradient(W * 0.15, 0, 40, W * 0.15, 0, 900); g.addColorStop(0, `${col}66`); g.addColorStop(1, `${col}00`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  g = ctx.createRadialGradient(W, H, 40, W, H, 800); g.addColorStop(0, '#38bdf833'); g.addColorStop(1, '#38bdf800');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  // the pool's wordmark
  ctx.textBaseline = 'alphabetic';
  ctx.font = `italic 800 76px ${DISPLAY}`; ctx.fillStyle = col; ctx.fillText(c.brand.wordmark.a.toUpperCase(), 80, 150);
  const aw = ctx.measureText(c.brand.wordmark.a.toUpperCase()).width;
  ctx.font = `800 40px ${DISPLAY}`; ctx.fillStyle = '#ffffffcc'; ctx.fillText(c.brand.wordmark.b.toUpperCase(), 80 + aw + 18, 150);

  const eyebrow = (t: string, y: number, color = col) => { ctx.font = `800 34px ${SANS}`; ctx.fillStyle = color; ctx.fillText(t.toUpperCase().split('').join(String.fromCharCode(8202)), 80, y); };

  if (c.kind === 'sheet') {
    eyebrow(c.eyebrow ?? (c.who ? `${c.who}’s sheet` : 'My sheet'), 250);
    const t = fit(ctx, c.title, W - 160, 2, 64, 44, (px) => `800 ${px}px ${DISPLAY}`);
    ctx.fillStyle = '#ffffff';
    t.lines.forEach((l, i) => ctx.fillText(l, 80, 330 + i * t.px * 1.02));
    const top = 330 + (t.lines.length - 1) * t.px * 1.02 + 50;
    // a few calls get taller rows, so the card doesn't sit half empty
    const rows = c.rows.slice(0, 8), rh = Math.min(rows.length <= 3 ? 150 : rows.length <= 5 ? 120 : 96, Math.floor((H - 330 - top) / Math.max(rows.length, 1)));
    rows.forEach((r, i) => {
      const y = top + i * rh;
      const tone = r.right === true ? '#34d399' : r.right === false ? '#f87171' : '#ffffff';
      ctx.fillStyle = r.right === true ? '#34d39922' : r.right === false ? '#f8717118' : '#ffffff0d';
      ctx.beginPath(); ctx.roundRect(60, y, W - 120, rh - 14, 22); ctx.fill();
      const q = fit(ctx, r.q, 560, 1, rh >= 120 ? 36 : 30, 22, (px) => `600 ${px}px ${SANS}`);
      ctx.fillStyle = '#ffffffb3'; ctx.fillText(q.lines[0], 92, y + (rh - 14) / 2 + q.px * 0.35);
      const a = fit(ctx, `${r.right === true ? '✓ ' : r.right === false ? '✗ ' : ''}${r.answer}`, 300, 1, rh >= 120 ? 56 : 40, 26, (px) => `800 ${px}px ${DISPLAY}`);
      ctx.fillStyle = tone; ctx.textAlign = 'right'; ctx.fillText(a.lines[0], W - 92, y + (rh - 14) / 2 + a.px * 0.35); ctx.textAlign = 'left';
    });
    ctx.font = `900 96px ${DISPLAY}`; ctx.fillStyle = col; ctx.fillText(c.score, 80, H - 210);
  } else if (c.kind === 'grid') {
    eyebrow(c.eyebrow, 238);
    const t = fit(ctx, c.title, W - 160, 1, 68, 36, (px) => `800 ${px}px ${DISPLAY}`);
    ctx.fillStyle = '#ffffff'; ctx.fillText(t.lines[0], 80, 312);
    // the grid on the left with its digits on the edges, each club's in a strip of its colour
    const gx = 146, gy = 418, cell = 600 / c.size, gap = 4, k = 10 / c.size;
    const label = (s: { name: string }, x: number, y: number) => { ctx.font = `800 28px ${SANS}`; ctx.fillStyle = '#ffffffb3'; ctx.fillText(s.name.toUpperCase(), x, y); };
    label(c.top, gx, gy - 64);
    ctx.save(); ctx.translate(gx - 66, gy + 600); ctx.rotate(-Math.PI / 2); label(c.side, 0, 0); ctx.restore();
    const mine = new Set(c.mine), taken = new Set(c.taken), hit = new Set(c.hits);
    ctx.textAlign = 'center';
    for (let i = 0; i < c.size; i++) {
      for (const [s, x, y, w, h] of [[c.top, gx + i * cell, gy - 52, cell - gap, 46], [c.side, gx - 54, gy + i * cell, 48, cell - gap]] as const) {
        ctx.fillStyle = '#ffffff14'; ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
        ctx.fillStyle = s.color ? `${s.color}59` : '#ffffff14'; ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
        const d = s.digits.slice(i * k, i * k + k);
        ctx.font = `800 ${k > 1 && w < 60 ? 26 : 32}px ${DISPLAY}`; ctx.fillStyle = '#ffffff';
        if (k > 1 && w < 60) d.forEach((v, q) => ctx.fillText(String(v), x + w / 2, y + h / 2 + (q ? 30 : -8)));
        else ctx.fillText(d.join('  '), x + w / 2, y + h / 2 + 11);
      }
    }
    for (let r = 0; r < c.size; r++) for (let q = 0; q < c.size; q++) {
      const id = `sq:${r}:${q}`, x = gx + q * cell, y = gy + r * cell, s = cell - gap;
      const own = mine.has(id), paid = hit.has(id);
      ctx.save();
      if (own && paid) { ctx.shadowColor = '#f7c548'; ctx.shadowBlur = 34; }
      ctx.fillStyle = own ? (paid ? '#f7c548' : '#f7c54866') : paid ? '#ffffff52' : taken.has(id) ? '#ffffff1f' : '#ffffff0a';
      ctx.beginPath(); ctx.roundRect(x, y, s, s, c.size === 5 ? 18 : 10); ctx.fill(); ctx.restore();
      if (own) { ctx.strokeStyle = '#f7c548'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(x + 1.5, y + 1.5, s - 3, s - 3, c.size === 5 ? 17 : 9); ctx.stroke(); }
      if (paid) { ctx.font = `900 ${c.size === 5 ? 64 : 34}px ${DISPLAY}`; ctx.fillStyle = own ? '#0b1220' : '#ffffffcc'; ctx.fillText('✓', x + s / 2, y + s / 2 + (c.size === 5 ? 22 : 12)); }
    }
    ctx.textAlign = 'left';
    // the checkpoints down the right
    const px = gx + 624, ph = Math.min(150, 600 / Math.max(c.points.length, 1));
    c.points.slice(0, 4).forEach((p, i) => {
      const y = gy + i * ph, h = ph - gap * 2, won = p.coins > 0;
      ctx.fillStyle = won ? '#f7c54829' : '#ffffff0d'; ctx.beginPath(); ctx.roundRect(px, y, W - 60 - px, h, 20); ctx.fill();
      ctx.font = `800 24px ${SANS}`; ctx.fillStyle = won ? '#f7c548' : '#ffffff80'; ctx.fillText(p.label.toUpperCase(), px + 22, y + 38);
      ctx.font = `800 44px ${DISPLAY}`; ctx.fillStyle = p.score ? '#ffffff' : '#ffffff4d'; ctx.fillText(p.score ?? 'To come', px + 22, y + 84);
      if (won) { ctx.font = `800 34px ${DISPLAY}`; ctx.fillStyle = '#f7c548'; ctx.fillText(`+${n(p.coins)}`, px + 22, y + 122); }
    });
    const s = fit(ctx, c.score, W - 160, 1, 92, 48, (px) => `900 ${px}px ${DISPLAY}`);
    ctx.fillStyle = col; ctx.fillText(s.lines[0], 80, H - 208);
  } else if (c.kind === 'week') {
    eyebrow('The week', 250);
    ctx.font = `600 34px ${SANS}`; ctx.fillStyle = '#ffffff99'; ctx.textAlign = 'right'; ctx.fillText(c.range, W - 80, 250); ctx.textAlign = 'left';
    // each line a panel: the member in their colour, what the line is called on the right, what happened under it
    const rows = c.rows.slice(0, 5), top = 296, rh = Math.min(230, Math.floor((H - 190 - top) / Math.max(rows.length, 1)));
    rows.forEach((r, i) => {
      const y = top + i * rh, ph = rh - 14;
      ctx.fillStyle = i === 0 ? `${col}24` : '#ffffff0d';
      ctx.beginPath(); ctx.roundRect(60, y, W - 120, ph, 28); ctx.fill();
      ctx.fillStyle = r.color; ctx.beginPath(); ctx.roundRect(60, y + 26, 10, ph - 52, 5); ctx.fill();
      const body = fit(ctx, r.text, W - 300, 2, 32, 26, (px) => `600 ${px}px ${SANS}`);
      // the name and the lines under it, set in the middle of the panel
      const block = 46 + body.lines.length * body.px * 1.25, y0 = y + (ph - block) / 2;
      ctx.font = `400 64px ${SANS}`; ctx.fillStyle = '#ffffff'; ctx.fillText(r.icon, 96, y + ph / 2 + 22);
      ctx.font = `800 24px ${SANS}`; ctx.fillStyle = i === 0 ? col : '#ffffff80'; ctx.textAlign = 'right';
      const label = r.label.toUpperCase().split('').join(String.fromCharCode(8202));
      ctx.fillText(label, W - 96, y0 + 34); const lw = ctx.measureText(label).width; ctx.textAlign = 'left';
      const name = fit(ctx, r.name, W - 300 - lw - 24, 1, 44, 30, (px) => `800 ${px}px ${SANS}`);
      ctx.fillStyle = '#ffffff'; ctx.fillText(name.lines[0], 196, y0 + 38);
      ctx.font = `600 ${body.px}px ${SANS}`; ctx.fillStyle = '#ffffffb8';
      body.lines.forEach((l, k) => ctx.fillText(l, 196, y0 + 46 + (k + 1) * body.px * 1.25 - 6));
    });
  } else if (c.kind === 'leaders') {
    eyebrow(c.title, 270);
    const rows = c.rows.slice(0, 6);
    rows.forEach((r, i) => {
      const y = 330 + i * 140;
      ctx.fillStyle = r.me ? `${col}2e` : '#ffffff0d';
      ctx.beginPath(); ctx.roundRect(60, y, W - 120, 118, 28); ctx.fill();
      ctx.font = `900 64px ${DISPLAY}`; ctx.fillStyle = i === 0 ? col : '#ffffff99'; ctx.fillText(String(r.rank ?? i + 1), 100, y + 82);
      ctx.fillStyle = r.color; ctx.beginPath(); ctx.arc(205, y + 59, 26, 0, Math.PI * 2); ctx.fill();
      const name = fit(ctx, r.name, 470, 1, 50, 34, (px) => `700 ${px}px ${SANS}`);
      ctx.fillStyle = '#ffffff'; ctx.fillText(name.lines[0], 252, y + 76);
      ctx.font = `800 52px ${DISPLAY}`; ctx.fillStyle = i === 0 ? col : '#ffffffdd'; ctx.textAlign = 'right';
      ctx.fillText(r.label ?? `${c.brand.coin.emoji} ${n(r.worth)}`, W - 100, y + 78); ctx.textAlign = 'left';
    });
  } else {
    eyebrow(c.kind === 'call' ? (c.who ? `${c.who}’s call` : 'My call') : (c.who ? `${c.who} called it` : 'Called it'), 270, c.kind === 'won' ? '#34d399' : col);
    const q = fit(ctx, c.question, W - 160, 4, 84, 52, (px) => `800 ${px}px ${DISPLAY}`);
    ctx.fillStyle = '#ffffff';
    q.lines.forEach((l, i) => ctx.fillText(l, 80, 370 + i * q.px * 1.02));
    let y = 370 + q.lines.length * q.px * 1.02 + 50;
    // the answer, in its colour, on a lit bar
    ctx.fillStyle = `${c.answerColor}26`; ctx.beginPath(); ctx.roundRect(60, y, W - 120, 150, 34); ctx.fill();
    ctx.fillStyle = c.answerColor; ctx.beginPath(); ctx.roundRect(60, y, 16, 150, 8); ctx.fill();
    const a = fit(ctx, (c.kind === 'won' ? '✓ ' : '') + c.answer, W - 220, 1, 76, 40, (px) => `800 ${px}px ${DISPLAY}`);
    ctx.fillStyle = c.answerColor; ctx.fillText(a.lines[0], 110, y + 75 + a.px * 0.35);
    y += 210;
    const stat = (label: string, value: string, x: number, color = '#ffffff') => {
      ctx.font = `700 30px ${SANS}`; ctx.fillStyle = '#ffffff88'; ctx.fillText(label.toUpperCase(), x, y);
      ctx.font = `900 96px ${DISPLAY}`; ctx.fillStyle = color; ctx.fillText(value, x, y + 100);
    };
    if (c.kind === 'call') {
      stat('Called at', `${percent(c.chance)}%`, 80, c.answerColor);
      stat('Pays if right', `${c.brand.coin.emoji} ${n(c.pays)}`, 560);
      ctx.font = `600 34px ${SANS}`; ctx.fillStyle = '#ffffffaa';
      ctx.fillText(`${n(c.staked)} ${c.brand.coin.name.toLowerCase()} in${c.staked > 0 ? `, ${(c.pays / c.staked).toFixed(1)}× back if it hits` : ''}`, 80, y + 170);
    } else {
      stat('Won', `${c.brand.coin.emoji} ${n(c.won)}`, 80, '#34d399');
      if (c.staked > 0) stat('Return', `${(c.won / c.staked).toFixed(1)}×`, 620);
    }
  }

  // the footer: the pool and where it lives
  ctx.fillStyle = '#ffffff14'; ctx.fillRect(80, H - 170, W - 160, 2);
  if (c.join) {
    // the way in: the code to scan on the right, the pool, the ask and the link itself on the left
    const qs = 140;
    qrOn(ctx, c.join, W - 80 - qs, H - 160, qs);
    const left = W - 160 - qs - 30;
    ctx.font = `700 34px ${SANS}`; ctx.fillStyle = '#ffffffdd'; ctx.fillText(fit(ctx, c.brand.pool, left, 1, 34, 24, (px) => `700 ${px}px ${SANS}`).lines[0], 80, H - 112);
    ctx.font = `800 32px ${DISPLAY}`; ctx.fillStyle = col; ctx.fillText('SCAN TO JOIN · FREE, NEVER MONEY', 80, H - 68);
    ctx.font = `500 24px ${SANS}`; ctx.fillStyle = '#ffffff88'; ctx.fillText(fit(ctx, c.join.replace(/^https?:\/\//, '').replace(/\?.*$/, ''), left, 1, 24, 18, (px) => `500 ${px}px ${SANS}`).lines[0], 80, H - 30);
  } else {
    ctx.font = `700 34px ${SANS}`; ctx.fillStyle = '#ffffffdd'; ctx.fillText(fit(ctx, c.brand.pool, 620, 1, 34, 26, (px) => `700 ${px}px ${SANS}`).lines[0], 80, H - 100);
    ctx.font = `800 34px ${DISPLAY}`; ctx.fillStyle = '#f7c548'; ctx.textAlign = 'right'; ctx.fillText('SUPER POOLS', W - 80, H - 100); ctx.textAlign = 'left';
    ctx.font = `500 26px ${SANS}`; ctx.fillStyle = '#ffffff66'; ctx.fillText('Coins only, never money · superpoolsai.com', 80, H - 60);
  }

  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('Couldn’t draw the card'))), 'image/png'));
}

// the card as a share: the picture, the words and the link, for the share sheet (src/components/ShareSheet.tsx) to send
// wherever the member likes
export async function shareCard(card: ShareCard, text: string, url?: string, opts?: { ask?: string }): Promise<ShareJob> {
  const join = url ? null : await joinLinkFor(card);
  const blob = await drawCard(join ? { ...card, join } : card);
  // with the pool's link, the words end on the way in ("Join the pool, free:" unless the card has its own ask)
  return { blob, text: join ? `${text} ${opts?.ask ?? `Join ${card.brand.pool}, free:`}` : text, url: url ?? join ?? undefined, title: card.brand.pool, file: 'super-pools.png' };
}
