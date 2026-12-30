import { createServer, type ServerResponse } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import type { AddressInfo, Socket } from 'node:net';

// The built site from a server the test holds in its hand: it can be out of reach, slow with some of its files, or moved
// on to a new version. What a service worker asks for goes round Playwright's own routing, so this is how a test says
// what a phone's browser gets (e2e/app-no-connection.spec.ts). It answers as Cloudflare does: the build's files are the
// browser's for a year, the page is asked for every time.

const TYPE: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
const DIST = new URL('../dist/', import.meta.url);

export async function ownSite() {
  const now = readdirSync(new URL('assets/', DIST));
  // a new version changes the name of every file it changes, and of every file that names one: here, of them all
  const next = new Map(now.map((f) => [f, f.replace(/..(?=\.\w+$)/, 'v2')])), before = new Map([...next].map(([a, b]) => [b, a]));
  const moved = (text: string) => text.replace(/[\w.-]+-[\w-]{8}\.(?:js|css|woff2)/g, (f) => next.get(f) ?? f);
  const it = {
    url: '', version: 1, down: false,
    slow: null as null | { files: RegExp; ms: number }, // these come only after so long
    gone: null as null | RegExp, // these aren't there: an update is on its way out
    cut: null as null | RegExp, // the line drops at these
    page: null as null | RegExp, // the page under these names, to keep for a year: what Cloudflare gave for a file it hadn't, until this was put right
    asked: [] as string[],
    close: () => {},
  };
  const lines = new Set<Socket>();
  const say = (a: ServerResponse, status: number, type: string, keep: string, body: string | Buffer) => { a.writeHead(status, { 'content-type': type, 'cache-control': keep }); a.end(body); };
  const server = createServer(async (q, a) => {
    if (it.down) { q.socket.destroy(); return; }
    const path = (q.url ?? '/').split('?')[0].slice(1) || 'index.html', asset = path.startsWith('assets/');
    it.asked.push(`${q.method} /${path === 'index.html' ? '' : path}`);
    if (it.slow?.files.test(path)) await new Promise((ok) => setTimeout(ok, it.slow!.ms));
    if (it.down || it.cut?.test(path)) { q.socket.destroy(); return; }
    if (it.page?.test(path)) return say(a, 200, TYPE.html, 'public, max-age=31536000, immutable', readFileSync(new URL('index.html', DIST)));
    const ext = path.split('.').pop()!, text = /^(html|js|css)$/.test(ext);
    // each version has its own files and not the other's
    const name = !asset ? path : it.version === 1 ? path : `assets/${before.get(path.slice(7))}`;
    const there = !it.gone?.test(path) && (!asset || (it.version === 1 ? next : before).has(path.slice(7)));
    if (!there) return say(a, 404, 'text/plain', 'no-store', 'Not found');
    try {
      const body = readFileSync(new URL(name, DIST));
      say(a, 200, TYPE[ext] ?? 'application/octet-stream', asset ? 'public, max-age=31536000, immutable' : 'no-cache', text && it.version === 2 ? moved(body.toString('utf8')) : body);
    } catch { say(a, 404, 'text/plain', 'no-store', 'Not found'); }
  });
  server.on('connection', (s) => { lines.add(s); s.on('close', () => lines.delete(s)); });
  await new Promise<void>((ok) => { server.listen(0, '127.0.0.1', () => ok()); });
  it.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  it.close = () => { for (const s of lines) s.destroy(); server.close(); };
  return it;
}
