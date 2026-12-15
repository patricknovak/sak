// The marketing site at the edge (superpoolsai.com, 26 November 2026). The Worker serves landing/ as static assets, as
// before, and runs first for one folder only:
//   /media/*   the films (the Super Hockey League's concept film). A film has to be served in byte ranges: Safari on a
//              phone asks for bytes 0-1 before it plays anything and gives up on a 200, and static assets answer a Range
//              request with the whole file. So the Worker reads the file from the assets and sends the bytes asked for
//              as a 206. A request with no Range header gets the file as the assets serve it, marked Accept-Ranges.
//   /nfl-playoff-bracket  the NFL playoff picture and bracket (15 December 2026): the page's files, with the live seeds
//              or the real bracket drawn into it here (worker/picture.ts), so search reads the picture without a script
// Every other path is the files, untouched: a page, a picture, a redirect or the 404 never reaches this code unless no
// file matches, and then it is handed straight back to the assets.
import { rangeOf } from './range';
import { bracketHtml, pictureHtml, type BracketClub, type BracketSeries, type PictureClub } from './picture';

interface Env {
  ASSETS: Fetcher;
  SUPABASE_URL?: string;
  SUPABASE_ANON?: string;
}

async function media(request: Request, env: Env): Promise<Response> {
  const range = request.headers.get('Range');
  if (!range) {
    const res = await env.ASSETS.fetch(request);
    const headers = new Headers(res.headers);
    if (res.status === 200) headers.set('Accept-Ranges', 'bytes');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }
  // the whole file, asked for plainly: no Range and no validators, so the assets answer 200 with every byte
  const whole = await env.ASSETS.fetch(new Request(request.url, { method: 'GET' }));
  const type = whole.headers.get('Content-Type') || '';
  // a missing film is the assets' own 404: hand it back as it is
  if (whole.status !== 200 || !whole.body || type.startsWith('text/html')) return whole;
  // the assets do not always say how long the file is, so its length is read off the bytes themselves
  const bytes = await whole.arrayBuffer();
  const size = bytes.byteLength;
  const head = request.method === 'HEAD';
  const headers = new Headers(whole.headers);
  headers.set('Accept-Ranges', 'bytes');
  // If-Range: the range only stands while the file is the one the player already has a part of
  const ifRange = request.headers.get('If-Range');
  const want = ifRange && ifRange !== whole.headers.get('ETag') ? null : rangeOf(range, size);
  if (want === null) {
    headers.set('Content-Length', String(size));
    return new Response(head ? null : bytes, { status: 200, headers });
  }
  if (want === 'unsatisfiable') {
    headers.set('Content-Range', `bytes */${size}`);
    headers.delete('Content-Length');
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Range', `bytes ${want.start}-${want.end}/${size}`);
  headers.set('Content-Length', String(want.end - want.start + 1));
  return new Response(head ? null : bytes.slice(want.start, want.end + 1), { status: 206, headers });
}

// the playoffs this page draws: the competition the feed files on the night the field is set
const POSTSEASON = 'nfl-post-2026';
const PICTURE_FRESH = 900; // seconds a drawn picture is kept at the edge

async function getJson<T>(url: string, env: Env): Promise<T | null> {
  const key = env.SUPABASE_ANON ?? '';
  const r = await fetch(url, { headers: { apikey: key, authorization: `Bearer ${key}` } }).catch(() => null);
  if (!r?.ok) return null;
  return (await r.json().catch(() => null)) as T | null;
}

// the picture's HTML: the real bracket once its games have teams, else the seeds as they stand; null when neither reads
async function pictureFragment(env: Env): Promise<string | null> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON) return null;
  const base = env.SUPABASE_URL;
  const table = await getJson<{ clubs?: PictureClub[] }>(`${base}/functions/v1/nhl-hub?task=fan-sport-league&league=nfl`, env);
  const clubs = Array.isArray(table?.clubs) ? table!.clubs : [];
  const series = await getJson<BracketSeries[]>(`${base}/rest/v1/series?competition=eq.${POSTSEASON}&select=round,label,short,sort,high_club,low_club,winner,state,starts_at&order=round,sort`, env);
  if (Array.isArray(series) && series.some((x) => x.high_club && x.low_club)) {
    const ids = [...new Set(series.flatMap((x) => [x.high_club, x.low_club]).filter((x): x is number => typeof x === 'number'))];
    const named = ids.length ? await getJson<BracketClub[]>(`${base}/rest/v1/clubs?id=in.(${ids.join(',')})&select=id,name,short,logo`, env) : [];
    const seeds = new Map(clubs.filter((c) => c.seed && c.seed <= 7).map((c) => [c.name, c.seed as number]));
    const b = bracketHtml(series, Array.isArray(named) ? named : [], seeds);
    if (b) return b;
  }
  const asOf = new Date().toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric' });
  return clubs.length ? pictureHtml(clubs, asOf) : null;
}

async function picturePage(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const page = await env.ASSETS.fetch(request);
  if (page.status !== 200 || !(page.headers.get('Content-Type') ?? '').startsWith('text/html')) return page;
  const key = new Request(`${new URL(request.url).origin}/__picture/${POSTSEASON}`, { method: 'GET' });
  let frag: string | null = null;
  const hit = await caches.default.match(key);
  if (hit) frag = await hit.text();
  else {
    frag = await pictureFragment(env).catch(() => null);
    if (frag) ctx.waitUntil(caches.default.put(key, new Response(frag, { headers: { 'content-type': 'text/html', 'cache-control': `public, max-age=${PICTURE_FRESH}` } })));
  }
  // nothing read: the page's own words stand (it says where the picture will be)
  if (!frag) return page;
  const html = frag;
  return new HTMLRewriter().on('#nfl-picture', { element(el) { el.setInnerContent(html, { html: true }); el.setAttribute('data-live', '1'); } }).transform(page);
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/media/') && (request.method === 'GET' || request.method === 'HEAD')) return media(request, env);
    if (path === '/nfl-playoff-bracket' && request.method === 'GET') return picturePage(request, env, ctx);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
