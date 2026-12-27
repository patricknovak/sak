// The marketing site at the edge (superpoolsai.com, 26 November 2026). The Worker serves landing/ as static assets, as
// before, and runs first for one folder only:
//   /media/*   the films (the Super Hockey League's concept film). A film has to be served in byte ranges: Safari on a
//              phone asks for bytes 0-1 before it plays anything and gives up on a 200, and static assets answer a Range
//              request with the whole file. So the Worker reads the file from the assets and sends the bytes asked for
//              as a 206. A request with no Range header gets the file as the assets serve it, marked Accept-Ranges.
//   /nfl-playoff-bracket  the NFL playoff picture and bracket (15 December 2026): the page's files, with the live seeds
//              or the real bracket drawn into it here (worker/picture.ts), so search reads the picture without a script
//   /printable-nfl-playoff-bracket  the same seeds beside the lines of the sheet people print (27 December 2026), or the
//              blank sheet whenever they can't be vouched for (sheetField in worker/picture.ts)
// Every other path is the files, untouched: a page, a picture, a redirect or the 404 never reaches this code unless no
// file matches, and then it is handed straight back to the assets.
import { rangeOf } from './range';
import { bracketHtml, pictureHtml, sheetField, sheetWords, type BracketClub, type BracketSeries, type PictureClub, type SheetField } from './picture';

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

// what both pages are drawn from: the standings (when they were read, and whether a newer read is on its way) and the
// postseason's games once the feed has filed them
interface Table { clubs?: PictureClub[]; at?: string; refreshing?: boolean }
const readTable = (env: Env) => getJson<Table>(`${env.SUPABASE_URL}/functions/v1/nhl-hub?task=fan-sport-league&league=nfl`, env);
const readSeries = (env: Env) => getJson<BracketSeries[]>(`${env.SUPABASE_URL}/rest/v1/series?competition=eq.${POSTSEASON}&select=round,label,short,sort,high_club,low_club,winner,state,starts_at&order=round,sort`, env);
async function readNames(series: BracketSeries[], env: Env): Promise<BracketClub[] | null> {
  const ids = [...new Set(series.flatMap((x) => [x.high_club, x.low_club]).filter((x): x is number => typeof x === 'number'))];
  return ids.length ? getJson<BracketClub[]>(`${env.SUPABASE_URL}/rest/v1/clubs?id=in.(${ids.join(',')})&select=id,name,short`, env) : [];
}

// the picture's HTML: the real bracket once its games have teams, else the seeds as they stand; null when neither reads
async function pictureFragment(env: Env): Promise<string | null> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON) return null;
  const table = await readTable(env);
  const clubs = Array.isArray(table?.clubs) ? table!.clubs : [];
  const series = await readSeries(env);
  if (Array.isArray(series) && series.some((x) => x.high_club && x.low_club)) {
    const named = await readNames(series, env);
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

// the teams for the printable sheet. The standings are kept for an hour and a visit after that is handed the old copy
// while a new one is read, so when the copy is hours old this waits a moment and asks once more. The games have to be
// read too: not knowing whether the field is set is no reason to print a guess.
const RECENT = 3 * 3_600_000;
async function sheetTeams(env: Env): Promise<SheetField | null> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON) return null;
  const [first, series] = await Promise.all([readTable(env), readSeries(env)]);
  if (!Array.isArray(series)) return null;
  let table = first;
  if (table?.refreshing && !(Date.now() - Date.parse(table.at ?? '') < RECENT)) {
    await new Promise((r) => setTimeout(r, 2500));
    table = (await readTable(env)) ?? table;
  }
  const named = await readNames(series, env);
  return sheetField(Array.isArray(table?.clubs) ? table!.clubs : [], table?.at, series, Array.isArray(named) ? named : []);
}

async function sheetPage(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  // asked for whole: a browser holding yesterday's sheet is never told "not modified" about the file underneath it
  const page = await env.ASSETS.fetch(new Request(request.url, { method: 'GET' }));
  if (page.status !== 200 || !(page.headers.get('Content-Type') ?? '').startsWith('text/html')) return page;
  const key = new Request(`${new URL(request.url).origin}/__sheet/${POSTSEASON}`, { method: 'GET' });
  // read only when the page reaches the sheet, so the top of it never waits for the standings
  let asked: Promise<SheetField | null> | null = null;
  const field = () => (asked ??= (async () => {
    const hit = await caches.default.match(key);
    if (hit) return (await hit.json()) as SheetField | null;
    const f = await sheetTeams(env);
    ctx.waitUntil(caches.default.put(key, new Response(JSON.stringify(f), { headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${f ? PICTURE_FRESH : 60}` } })));
    return f;
  })().catch(() => null));
  const res = new HTMLRewriter()
    .on('#bracket-pick', { async element(el) { if (await field()) el.removeAttribute('hidden'); } })
    // the field set, the sheet opens with the teams on it; until then it opens blank
    .on('#bracket-pick [data-sheet]', { async element(el) {
      const f = await field(); if (!f) return;
      el.setAttribute('aria-pressed', String((el.getAttribute('data-sheet') === 'teams') === (f.state === 'set')));
      if (el.getAttribute('data-sheet') === 'teams') el.setInnerContent(sheetWords(f).teams);
    } })
    .on('#bracket-say', { async element(el) { const f = await field(); if (f) el.setInnerContent(sheetWords(f).page); } })
    .on('#bracket-sheet', { async element(el) { const f = await field(); if (f) el.setAttribute('class', `pb printable${f.state === 'set' ? ' teams' : ''}`); } })
    .on('#bracket-note', { async element(el) { const f = await field(); if (f) el.setInnerContent(sheetWords(f).note, { html: true }); } })
    .on('#bracket-sheet [data-seed]', { async element(el) {
      const f = await field(); if (!f) return;
      const [conf, seed] = (el.getAttribute('data-seed') ?? '').split('-');
      el.setInnerContent(f.teams[conf as 'AFC' | 'NFC']?.[Number(seed) - 1] ?? '');
    } })
    .transform(page);
  const headers = new Headers(res.headers);
  headers.delete('ETag'); headers.delete('Last-Modified');
  return new Response(res.body, { status: res.status, headers });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/media/') && (request.method === 'GET' || request.method === 'HEAD')) return media(request, env);
    if (path === '/nfl-playoff-bracket' && request.method === 'GET') return picturePage(request, env, ctx);
    if (path === '/printable-nfl-playoff-bracket' && request.method === 'GET') return sheetPage(request, env, ctx);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
