// The App Store's pictures, drawn from the built site with made-up pools and a made-up hockey league (docs/APP-STORE.md §5).
// It signs in to nothing and reads nothing live: the site is opened at its own address with dist/ behind it, every answer
// comes from scripts/store/world.mjs, and any other address is refused. Each screen is then set in its picture
// (scripts/store/poster.mjs), at the sizes App Store Connect takes: 1206 by 2622 for the iPhone, 2064 by 2752 for the iPad.
//   npm run build && node scripts/store-screenshots.mjs <folder> [home,bracket,...]
// DEVICE=iphone or DEVICE=ipad draws one of the two; RAW=1 keeps the bare screens beside the pictures.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { poster, SIZE } from './store/poster.mjs';
import { AWARDS, clubArt, NOW, POND, SUNDAY, SUNDAY_OPEN, USER } from './store/world.mjs';

const OUT = process.argv[2] ?? '/tmp/store', ONLY = process.argv[3]?.split(',');
const write = async (page) => {
  await page.getByText(/Have questions written for you/).first().click();
  await page.locator('textarea').first().fill('Awards night with my family, six of us');
  await page.getByRole('button', { name: /Write my questions/ }).click();
  await page.getByText('Who falls asleep on the couch first?').or(page.getByLabel('The question').first()).first().waitFor();
};
// In the store's order. `head` is two lines, six words at most. `top` is what the page is scrolled to, and `under` how far
// down it then sits. `pop` is the part of the screen that stands out of it, found by its words: the first box around them at
// least `min` wide (a share of the screen under 1), with corners of its own unless `r` gives it some; `also` is a second piece
// that goes with it. `ipad` is what the bigger screen does differently.
const SCENES = [
  { key: 'home', pool: SUNDAY, path: '/', ink: 'gold', head: ['Pools for your', 'group chat'], copy: 'Live scores, real banter, never money.', pop: { text: 'HAR', min: 130, scale: 1.08, dx: -0.04, dy: 0.004 }, ipad: { pool: SUNDAY_OPEN } },
  { key: 'bracket', pool: SUNDAY, path: '/picks?g=61', ink: 'ice', head: ['Every winner', 'to the final'], copy: 'Everyone fills in a bracket. The table takes it from there.', top: 'Your champion', pop: { text: 'Your champion', min: 300 } },
  { key: 'squares', pool: SUNDAY, path: '/picks?g=62', ink: 'gold', head: ['Squares that', 'come alive'], copy: 'See whose square the very next score lands on.', top: 'One score away', pop: { text: 'One score away', min: 300 } },
  { key: 'question', pool: AWARDS, path: '/q/11', ink: 'rose', head: ['Call it before', 'your friends do'], copy: 'Every answer has a chance, and it moves with every call.', pop: { text: 'you: 96 shares', min: 300 } },
  { key: 'table', pool: SUNDAY, path: '/leaders', ink: 'ice', head: ['Who’s on top', 'right now'], copy: 'Every game in the pool, ranked while it’s still on.', top: 'Sunday squares', pop: { text: 'Alex', min: 0.9, r: 18 }, ipad: { under: 88 } },
  { key: 'chat', pool: SUNDAY, path: '/chat', ink: 'gold', head: ['One chat for', 'everyone'], copy: 'The calls, the scores and Uncle Rob, all in one place.', pop: { text: 'My square just hit', min: 200, scale: 1.02, dy: 0.008, also: '🔥' } },
  { key: 'written', pool: AWARDS, path: '/host', ink: 'rose', head: ['Questions', 'written for you'], copy: 'Say what’s coming up. The pool’s AI voice drafts, you choose.', step: write, pop: { text: 'Uncle Rob', min: 300 } },
  { key: 'lineup', pool: POND, path: '/team', ink: 'ice', head: ['A full fantasy', 'hockey league'], copy: 'Drafts, trades, and lineups set weeks ahead.', pop: { text: 'Best lineup', min: 150, scale: 1.08, dx: -0.06 } },
  { key: 'night', pool: POND, path: '/scoreboard', ink: 'gold', head: ['The season race', 'as it happens'], copy: 'Points land from the box scores while the games are on.', pop: { text: 'Alex', min: 0.9, r: 16, dy: -0.01 }, ipad: { pop: { dy: 0.004 } } },
];
// the screens as they are taken: an iPhone 17 Pro's, and the smaller iPad's width, which fills the picture better than the big one's
const DEVICES = {
  iphone: { view: { width: 402, height: 874 }, scale: 4, out: 3, under: 128, grow: 1, insets: { top: 59, bottom: 34, left: 0, right: 0 } },
  ipad: { view: { width: 834, height: 1080 }, scale: 3, out: 2, under: 100, grow: 1.1, insets: { top: 24, bottom: 20, left: 0, right: 0 } },
};

// ---- the answers ----
const TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', json: 'application/json', webmanifest: 'application/manifest+json', jpg: 'image/jpeg' };
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range' };
const json = (data) => { const n = Array.isArray(data) ? data.length : 1; return { status: 200, contentType: 'application/json', headers: { ...CORS, 'content-range': `0-${Math.max(n - 1, 0)}/${n}` }, body: JSON.stringify(data ?? null) }; };
const svg = (code) => { const body = clubArt(code); return body ? { status: 200, contentType: TYPE.svg, headers: CORS, body } : { status: 404 }; };
// a function that answers a list answers an empty one when the world has nothing for it
const LISTS = /list|rows|leaders|competitions|rounds|my_|days|efficiency|players|standings|readiness|suggestions|chances|candidates/;
function answer(pool, req) {
  const u = new URL(req.url());
  if (req.method() === 'OPTIONS') return { status: 200, headers: CORS };
  if (u.pathname.endsWith('/auth/v1/user')) return json(USER);
  if (u.pathname.includes('/auth/v1/')) return json({});
  if (u.pathname.includes('/functions/v1/')) return json(pool.fn?.[u.pathname.split('/').pop()] ?? {});
  const what = u.pathname.split('/rest/v1/')[1] ?? '';
  let body; try { body = req.postDataJSON(); } catch { /* a read */ }
  if (what.startsWith('rpc/')) { const name = what.slice(4), f = pool.rpc?.[name]; return json(typeof f === 'function' ? f(body) : f ?? (LISTS.test(name) ? [] : null)); }
  if (req.method() !== 'GET' && req.method() !== 'HEAD') return json([]);
  if (what === 'teams') return json(pool.seats);
  if (what === 'leagues') return json(pool.row);
  if (what === 'league') return json(pool.league);
  if (what === 'draft_state') return json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null });
  if (what === 'coin_balances') return json(u.searchParams.has('team_id') ? { balance: 980, escrow: 0, team_id: 1 } : pool.seats.map((t, i) => ({ team_id: t.id, balance: 1010 - i * 30, escrow: 0 })));
  const rows = pool.tables?.[what] ?? [];
  return json(what === 'messages' && /desc/.test(u.searchParams.get('order') ?? '') ? [...rows].reverse() : rows);
}
const serve = (pool) => (route) => {
  const req = route.request(), u = new URL(req.url());
  if (u.hostname.endsWith('.supabase.co')) return route.fulfill(answer(pool, req));
  if (u.hostname === 'assets.nhle.com') return route.fulfill(svg(u.pathname.split('/').pop().split('_')[0]));
  if (u.hostname !== 'app.superpoolsai.com') return u.protocol.startsWith('http') ? route.abort() : route.continue();
  if (u.pathname.startsWith('/made-up/')) return route.fulfill(svg(u.pathname.slice(9, -4)));
  if (u.pathname.startsWith('/api/')) return route.fulfill(json(pool.hub?.[u.searchParams.get('task')] ?? {}));
  const file = `dist${u.pathname === '/' ? '/index.html' : u.pathname}`;
  return existsSync(file) ? route.fulfill({ status: 200, contentType: TYPE[file.split('.').pop()] ?? 'application/octet-stream', body: readFileSync(file) }) : route.fulfill({ status: 404 });
};
// realtime says yes to everything and sends nothing; a pool's live room sends its night
const socket = (pool) => (ws) => ws.onMessage((m) => {
  const say = JSON.parse(String(m));
  if (!/api\/live/.test(ws.url())) return ws.send(JSON.stringify(Array.isArray(say) ? [say[0], say[1], say[2], 'phx_reply', { status: 'ok', response: {} }] : { ...say, event: 'phx_reply', payload: { status: 'ok', response: {} } }));
  if (say.t !== 'hello' || !pool.room) return;
  ws.send(JSON.stringify({ t: 'pool', me: 1, at: NOW.getTime(), ...pool.room }));
  ws.send(JSON.stringify({ t: 'who', teams: pool.watching }));
});

// ---- one screen, then its picture ----
const url = (png) => `data:image/png;base64,${png.toString('base64')}`;
async function screen(browser, name, s) {
  const d = DEVICES[name];
  const ctx = await browser.newContext({ viewport: d.view, deviceScaleFactor: d.scale, isMobile: true, hasTouch: true, timezoneId: 'America/New_York', locale: 'en-CA', reducedMotion: 'reduce' }), page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: d.insets });
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(([user, now, id]) => {
    const put = { 'sak-remember': '1', 'sak-auth': JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_in: 36000, expires_at: Math.floor(now / 1000) + 36000, token_type: 'bearer', user }), sp_analytics_consent: 'denied', sp_ads_consent: 'denied', 'sp-install-seen': '1', [`pool-howto-${id}`]: '1' };
    for (const [k, v] of Object.entries(put)) localStorage.setItem(k, v);
  }, [USER, NOW.getTime(), s.pool.id]);
  await ctx.routeWebSocket(/./, socket(s.pool));
  await page.route('**/*', serve(s.pool));
  page.on('pageerror', (e) => console.log(name, s.key, 'error on the page:', e.message.slice(0, 200)));
  await page.goto(`https://app.superpoolsai.com/#${s.path}`);
  await page.waitForTimeout(2400);
  if (s.step) await s.step(page);
  // the dock would be cut in half by the picture's edge, and what a phone blurs away under the top bar is left sharp here
  await page.addStyleTag({ content: '[data-dock],.dock-shade{display:none!important}header.sticky{background:#05080f!important}' });
  // the first box around some words that is wide enough and has corners of its own, in points
  const find = ({ text, min = 0, r }, up) => page.evaluate(([words, wide, square, to]) => {
    const all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), round = (e) => getComputedStyle(e);
    while (all.nextNode()) {
      let e = all.currentNode.parentElement;
      if (!all.currentNode.data.includes(words) || !e.getBoundingClientRect().width) continue;
      while (e.parentElement && (e.getBoundingClientRect().width < wide || (!square && !(parseFloat(round(e).borderTopLeftRadius) >= 8)))) e = e.parentElement;
      if (to != null) scrollBy(0, e.getBoundingClientRect().top - to); else e.dataset.out = '1';
      const b = e.getBoundingClientRect(), c = round(e), k = Math.min(b.width, b.height) / 2;
      return { x: b.x, y: b.y, w: b.width, h: b.height, r: ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((v) => Math.min(k, square ?? (parseFloat(c[`border${v}Radius`]) || 0))) };
    }
    return null;
  }, [text, min < 1 ? min * d.view.width : min, r, up]);
  const cut = async (what) => {
    const b = await find(what);
    if (!b) throw new Error(`${name} ${s.key}: nothing on the page says "${what.text}"`);
    return { ...b, src: url(await page.screenshot({ clip: { x: b.x, y: b.y, width: b.w, height: b.h } })) };
  };
  if (s.top) { await find({ text: s.top }, s.under ?? d.under); await page.waitForTimeout(250); }
  const main = await cut(s.pop), also = s.pop.also && await cut({ text: s.pop.also });
  // what stands out of the screen isn't left in it as well
  if (process.env.RAW) await page.screenshot({ path: `${OUT}/raw-${name}-${s.key}.png` });
  await page.addStyleTag({ content: '[data-out]{visibility:hidden!important}' });
  const shot = await page.screenshot();
  await ctx.close();
  return { shot, pop: { ...main, also, scale: (s.pop.scale ?? 1) * d.grow, dx: s.pop.dx, dy: s.pop.dy } };
}
async function picture(browser, name, s) {
  const d = DEVICES[name], i = SCENES.findIndex((x) => x.key === s.key), { shot, pop } = await screen(browser, name, s);
  const page = await browser.newPage({ viewport: SIZE(name), deviceScaleFactor: d.out });
  await page.setContent(poster({ device: name, i, n: SCENES.length, inks: SCENES.map((x) => x.ink), head: s.head, copy: s.copy, ink: s.ink, screen: url(shot), view: d.view, pop }));
  await page.evaluate(() => window.ready);
  await page.screenshot({ path: `${OUT}/${name}-${i + 1}-${s.key}.png` });
  await page.close();
  console.log(name, i + 1, s.key);
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const todo = Object.keys(DEVICES).filter((d) => !process.env.DEVICE || process.env.DEVICE === d).flatMap((d) => SCENES.filter((s) => !ONLY || ONLY.includes(s.key)).map((s) => [d, { ...s, ...s[d], pop: { ...s.pop, ...s[d]?.pop } }]));
// three at a time: each is a page of its own
await Promise.all([0, 1, 2].map(async () => { for (let t = todo.shift(); t; t = todo.shift()) await picture(browser, ...t); }));
await browser.close();
