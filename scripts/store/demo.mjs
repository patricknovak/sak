// The app on the made-up world, inside a simulator: scripts/app-demo.mjs puts this ahead of the app's own code. Nobody signs
// in and nothing goes out: the app's requests and sockets are answered here, its clock runs on from 9:41 on the world's
// Sunday night, and it goes through the pages it was given, one after another, so each can be looked at and photographed.
import { answer, heard, kept, range } from './answers.mjs';
import * as WORLD from './world.mjs';

const { pool: name, pages, every } = window.DEMO, pool = WORLD[name];

const Real = Date, ahead = WORLD.NOW.getTime() - Real.now();
window.Date = class Date extends Real {
  constructor(...a) { if (a.length) super(...a); else super(Real.now() + ahead); }
  static now() { return Real.now() + ahead; }
};

// What the app sends about itself stands down for a browser that says a script is driving it: error reports
// (src/lib/errors.ts), the counts (funnel.ts, analytics.ts). This one is, and says so before the app's code runs. The
// fetch below can't stop a report by itself, since the reports' sender keeps the browser's own fetch: a page that came
// down here on 30 December 2026 was reported to the live project as if a member had met it (docs/DEVELOPMENT.md §9.178).
Object.defineProperty(navigator, 'webdriver', { configurable: true, get: () => true });

localStorage.clear();
for (const [k, v] of Object.entries(kept(pool))) localStorage.setItem(k, v);

const net = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input.url ?? String(input);
  if (!/^https?:/.test(url) || url.startsWith(location.origin)) return net(input, init);
  if (!/\.supabase\.co\/|app\.superpoolsai\.com\/api\//.test(url)) throw new TypeError('the made-up world has no network');
  const method = (init?.method ?? input.method ?? 'GET').toUpperCase();
  let body; try { body = JSON.parse(init?.body ?? await input.clone().text()); } catch { /* a read */ }
  const data = answer(pool, { method, url, body });
  return new Response(method === 'HEAD' ? null : JSON.stringify(data ?? null), { headers: { 'content-type': 'application/json', 'content-range': range(data) } });
};

window.WebSocket = class WebSocket extends EventTarget {
  static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
  CONNECTING = 0; OPEN = 1; CLOSING = 2; CLOSED = 3;
  readyState = 0; bufferedAmount = 0; binaryType = 'blob'; protocol = ''; extensions = '';
  onopen = null; onmessage = null; onerror = null; onclose = null;
  constructor(url) { super(); this.url = String(url); setTimeout(() => { if (this.readyState) return; this.readyState = 1; this.tell(new Event('open')); }); }
  tell(e) { this[`on${e.type}`]?.(e); this.dispatchEvent(e); }
  send(message) { for (const a of heard(pool, this.url, message)) setTimeout(() => { if (this.readyState === 1) this.tell(new MessageEvent('message', { data: JSON.stringify(a) })); }); }
  close(code = 1000) { if (this.readyState === 3) return; this.readyState = 3; setTimeout(() => this.tell(new CloseEvent('close', { code, wasClean: true }))); }
};

// "/team" is a page, "/team>Tools" the page and then a tap on the first thing that says Tools, "/players@900" the page and
// then 900 points down it, for what stays under the top bar ("/team@600>Tools": the tap first, then down)
const show = (step) => {
  const [, path, down, words] = /^([^@>]*)(?:@(\d+))?(?:>(.*))?$/.exec(step);
  location.hash = `#${path}`;
  scrollTo(0, 0);
  if (words) setTimeout(() => [...document.querySelectorAll('button, a, [role="button"]')].find((e) => e.offsetParent && e.textContent.includes(words))?.click(), 1800);
  if (down) setTimeout(() => scrollTo(0, Number(down)), words ? 3000 : 1800);
};
let at = 0;
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => show(pages[0])); else show(pages[0]);
if (pages.length > 1) setInterval(() => { document.querySelector('[data-sheet] [aria-label="Close"]')?.click(); show(pages[++at % pages.length]); }, every * 1000);
