// The Super Pools app at the edge (Cloudflare Workers Paid, 11 October 2026). The Worker serves the built site (dist/)
// as static assets, as before, and runs first only for the paths it owns:
//   /api/hub?task=…   the sports data the centres read (nhl-hub), cached at Cloudflare's edge: a room full of people on
//                     game night costs one call to the function per refresh window per location, not one each
//   /api/img?u=…      a league's logo with the header a canvas needs, for the share cards the phone draws (worker/hub.ts)
//   /j/<code>         an invite link that unfurls in iMessage, WhatsApp and Slack with the pool's own name, colour and
//                     host, then opens the join page (#/join/<code>)
//   /p/<web name>/…   a pool's link, the same way, then the pool (#/p/<web name>/…)
//   /og/j/<code>.png, /og/p/<web name>.png   the preview pictures those pages point at
//   /api/live/<league>/<day>   the league's live room for that game night (a WebSocket; worker/live.ts)
//   /api/live/<league>/draft   the league's draft room: the pick clock and every pick, live (a WebSocket; worker/draft.ts)
//   /api/live/<league>/pool/<day>   a prediction pool's room for the day: its games and its table, live (worker/pool.ts)
//   /fans, /fans/<club>, /fans/<club>/<page>   the NHL fan zones' links (a page is the analysis, the outlook, the history
//                     or the pulse), each unfurling with a picture drawn from its own numbers (/og/fans/<club>(-<page>).png),
//                     then the app (#/fans/…); /api/fans/<club> the fans' open data (worker/fans.ts); every other
//                     league's at /fans/<league>(/<CLUB>)(/<page>), /og/fans/<league>(/<CLUB>)(-<page>).png, /api/fans/<league>(/<CLUB>)
//   /.well-known/apple-app-site-association, /.well-known/assetlinks.json   the files that let invite, pool and fan
//                     zone links open the store app (worker/appLinks.ts)
//   /cal/<token>.ics  a pool's deadlines as a calendar a phone subscribes to (worker/calendar.ts);
//                     /cal/coming/<event>(/<code>).ics the reminder a pool waiting for its playoffs offers
//   /api/glance/<token>  a seat's place and next deadline for the phone's widget and Siri (worker/glance.ts)
//   /api/seat         a name-only seat's way back in when a phone's browser has cleared its storage (worker/seat.ts)
//   /u?e=…&s=…       the unsubscribe link in a lifecycle email (worker/unsubscribe.ts): a page with one button, and
//                     the mail app's own one-click unsubscribe (a POST)
// Everything else is the app: its files, which Cloudflare serves without asking the Worker, and for a path with no file the
// one page, or a 404 for a build file that isn't there. Postgres stays the source of truth: the Worker reads only what the public key
// may (invite_preview, league_by_host) and the public sports feeds.
import { hub, img } from './hub';
import { live, LiveRoom } from './live';
import { draftRoom, DraftRoom } from './draft';
import { poolRoom, PoolRoom } from './pool';
import { inviteImage, invitePage, poolImage, poolPage } from './preview';
import { fansApi, fansImage, fansPage, robots, sitemap } from './fans';
import { unsubscribe } from './unsubscribe';
import { withSecurity } from './headers';
import { calendar } from './calendar';
import { glance } from './glance';
import { seat } from './seat';
import { androidAssetLinks, appleAssociation, type AppLinkEnv } from './appLinks';

export interface Env extends AppLinkEnv {
  ASSETS: Fetcher;
  LIVE: DurableObjectNamespace<LiveRoom>;
  DRAFT: DurableObjectNamespace<DraftRoom>;
  POOL: DurableObjectNamespace<PoolRoom>;
  SUPABASE_URL: string;
  SUPABASE_ANON: string;
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if (p === '/api/hub') return withSecurity(await hub(req, env, ctx));
      // every superpoolsai.com address points the search engines at the one app address, so a page is listed once
      if (p === '/robots.txt' || p === '/sitemap.xml') {
        const canon = /(^|\.)superpoolsai\.com$/.test(url.hostname) ? 'https://app.superpoolsai.com' : url.origin;
        return withSecurity(p === '/robots.txt' ? robots(canon) : await sitemap(canon, env, ctx));
      }
      if (p === '/.well-known/apple-app-site-association') return appleAssociation(env);
      if (p === '/.well-known/assetlinks.json') return androidAssetLinks(env);
      if (p === '/u') return withSecurity(await unsubscribe(req, url, env));
      if (p.startsWith('/cal/')) return withSecurity(await calendar(req, p, env));
      if (p.startsWith('/api/glance/')) return withSecurity(await glance(req, p, env));
      if (p === '/api/seat') return withSecurity(await seat(req));
      if (p === '/api/img') return withSecurity(await img(req, ctx));
      if (p === '/api/fans' || p.startsWith('/api/fans/')) return withSecurity(await fansApi(p.slice('/api/fans'.length), url, env, ctx));
      if (/^\/api\/live\/\d+\/draft$/.test(p)) return withSecurity(await draftRoom(req, env));
      if (/^\/api\/live\/\d+\/pool\//.test(p)) return withSecurity(await poolRoom(req, env));
      if (p.startsWith('/api/live/')) return withSecurity(await live(req, env));
      let m = /^\/og\/j\/([a-z0-9-]{4,64})\.png$/i.exec(p);
      if (m) return withSecurity(await inviteImage(m[1], req, env, ctx));
      m = /^\/og\/p\/([a-z0-9-]{1,40})\.png$/i.exec(p);
      if (m) return withSecurity(await poolImage(m[1], req, env, ctx));
      m = /^\/j\/([a-z0-9-]{4,64})\/?$/i.exec(p);
      if (m) return withSecurity(await invitePage(m[1], url, env));
      m = /^\/p\/([a-z0-9-]{1,40})(\/.*)?$/i.exec(p);
      if (m) return withSecurity(await poolPage(m[1], m[2] ?? '', url, env));
      m = /^\/og\/fans\/([a-z]{3}(?:-(?:pulse|analysis|outlook|history))?|[a-z][a-z0-9-]{1,11}(?:\/[A-Z0-9]{2,5})?(?:-(?:pulse|analysis|outlook|history))?)\.png$/i.exec(p);
      if (m) return withSecurity(await fansImage(m[1], url, req, env, ctx));
      if (p === '/fans' || p.startsWith('/fans/')) return withSecurity(await fansPage(p.slice('/fans'.length), url, env, ctx));
    } catch (e) {
      console.error(p, e);
      // a link always opens something: the app itself, if the preview couldn't be made
      if (/^\/(j|p)\//.test(p) || /^\/fans(\/|$)/.test(p)) {
        const go = `${url.origin}/#${p.replace(/^\/j\//, '/join/')}${url.search || ''}`;
        return withSecurity(Response.redirect(go, 302));
      }
      return withSecurity(new Response('Something went wrong', { status: 502 }));
    }
    // What is left has no file behind it: Cloudflare answers for the files itself and never comes here for them. A build
    // file that isn't there is an older version's, or a newer one's on its way out: said plainly, and kept by nobody
    if (p.startsWith('/assets/')) return withSecurity(new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } }));
    // a page's address typed without its hash (…/new, …/team/5) opens the page it names
    if (/^(\/[\w-]+)+\/?$/.test(p) && req.headers.get('sec-fetch-mode') === 'navigate') return withSecurity(Response.redirect(`${url.origin}/#${p}${url.search}`, 302));
    // any other path is the app, which routes in the hash (public/_headers applies to its page)
    return withSecurity(await env.ASSETS.fetch(new Request(new URL('/', url), { method: req.method === 'HEAD' ? 'HEAD' : 'GET', headers: req.headers })));
  },
} satisfies ExportedHandler<Env>;

export { LiveRoom, DraftRoom, PoolRoom };
