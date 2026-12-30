// Sends push notifications: web push to browsers, and to the store app through Apple and Google (_shared/nativePush.ts,
// switched on by its secrets; migration 397's push_devices).
//   POST {notification: id}  from the notifications trigger (with the platform's admin key): pushes that row to its
//                            team's devices
//   POST {test: true}        from a signed-in GM: sends a test push to their own devices
//   POST {status: true}      from a signed-in platform admin: whether Apple and Google take the keys in the function
//                            secrets (the Platform page's launch switches); nothing is sent to anyone
// Each push is titled with its league's name and opens that league's site.
// The VAPID private key comes from Supabase Vault through _vapid_private() (service role only).
import { createClient } from 'jsr:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { checkAdminKey } from '../_shared/adminKey.ts';
import { apnsCheck, broadcastCheck, fcmCheck, sendNative, type NativeAlert } from '../_shared/nativePush.ts';
import { plainLine } from '../_shared/plainWords.ts';
import { alertCategory } from '../_shared/alertActions.ts';
import { alertGroup, alertRings, TIME_SENSITIVE } from '../_shared/alertGroups.ts';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const db = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const VAPID_PUBLIC = 'BEz86QWfjI0MlV7iV33KCnUSAahyR9UGXZ3O4MbbVil9vzmYXkoG6i_DhhWP8SYhjdwMcjVxCvGeU50IWMW2P20';
const SITE = 'https://patricknovak.github.io/sak/';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-league' };

// the league a team plays in, as a push names it: "SAK Superleague" from SaK's wordmark, the league's name
// otherwise; and where a tap lands: the league's own domain when it has one, SaK's site for SaK (its GMs installed it
// there), and for every other pool the one app with the pool in the link (migration 151), so the tap opens that pool
// and not whichever one the phone had open last
const APP = 'https://app.superpoolsai.com/';
async function leagueOf(teamId: number) {
  const { data: t } = await db.from('teams').select('league_id').eq('id', teamId).single();
  const { data: l } = await db.from('leagues').select('id,slug,name,domain,brand').eq('id', t?.league_id ?? 1).single();
  const w = (l?.brand as { wordmark?: { a?: string; b?: string } } | null)?.wordmark;
  const word = (x: string) => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase();
  const name = w?.a ? [w.a, w.b ? word(w.b) : ''].filter(Boolean).join(' ') : (l?.name ?? 'Super Pools');
  const site = l?.domain ? `https://${l.domain}/` : (l?.id ?? 1) === 1 || !l?.slug ? SITE : APP;
  const open = (link: string | null) => {
    const path = link && link.startsWith('/') ? link : '/';
    return site === APP ? `${APP}#/p/${l!.slug}${path === '/' ? '' : path}` : `${site}#${path}`;
  };
  // inside the store app a tap opens the league's page through its web name, whichever league the app had open
  const route = (link: string | null) => {
    const path = link && link.startsWith('/') ? link : '/';
    return l?.slug ? `/p/${l.slug}${path === '/' ? '' : path}` : path;
  };
  // the picture on a browser's alert: the Super Pools mark (public/sw.js), or the founding league's own crest
  // (the same rule as src/lib/homeIcon.ts)
  const mark = l?.id === 1 ? { icon: './icon-192.png' } : {};
  return { name, site, open, route, mark, base: l?.slug ? `/p/${l.slug}` : '' };
}

// the notifications trigger sends the platform's admin key; the public key alone can't replay a notification

let ready = false;
async function init() {
  if (ready) return;
  const { data, error } = await db.rpc('_vapid_private');
  if (error || !data) throw new Error('VAPID key missing from Vault');
  webpush.setVapidDetails('mailto:commish@sakleague.app', VAPID_PUBLIC, data as string);
  ready = true;
}

// kinds whose line quotes what a member wrote
const WRITTEN = new Set(['mention', 'idea', 'trade']);

const ICONS: Record<string, string> = { draft: '⏰', trade: '🔄', bet: '🎲', mention: '💬', injury: '🚑', big_night: '🔥', weekly: '🏆', health: '🩺', idea: '💡', matchup: '⚔️', watch: '⭐' };

// the number on the app's icon: unread alerts across every team this phone is signed up for (one phone, every league
// and pool); left off when the count can't be read, so the icon keeps what it showed
// (`web`: a browser's subscription, for the installed web app's icon, docs/DEVELOPMENT.md §9.109)
async function unreadOn(token: string, web = false): Promise<number | undefined> {
  const { data: seats } = web ? await db.from('push_subscriptions').select('team_id').eq('endpoint', token) : await db.from('push_devices').select('team_id').eq('token', token);
  const teams = (seats ?? []).map((s) => s.team_id);
  if (!teams.length) return undefined;
  const { count, error } = await db.from('notifications').select('id', { count: 'exact', head: true }).in('team_id', teams).eq('read', false);
  return error || count == null ? undefined : Math.min(count, 99);
}

async function sendToTeam(teamId: number, payload: Record<string, unknown>, route = '/', native: { ours?: boolean;  category?: string; base?: string; urgent?: boolean } = {}) {
  const { data: subs } = await db.from('push_subscriptions').select('endpoint,p256dh,auth').eq('team_id', teamId);
  // the store app's phones (migration 397); before it is applied the read fails and only browsers are rung
  const { data: phones } = await db.from('push_devices').select('token,platform').eq('team_id', teamId);
  let sent = 0, gone = 0;
  // the store app has its own words for a league's coin games (plainWords.ts), so its alerts do too; `ours` is false for a
  // line that carries what a member wrote
  const { ours = false, ...more } = native, words = ours ? plainLine : (t: string) => t;
  const alert: NativeAlert = { title: String(payload.title ?? ''), body: words(String(payload.body ?? '')), route, tag: String(payload.tag ?? 'alert'), urgent: !!payload.urgent, ...more };
  await Promise.all((phones ?? []).map(async (d) => {
    const r = await sendNative(d.platform, d.token, d.platform === 'ios' ? { ...alert, badge: await unreadOn(d.token) } : alert);
    if (r === 'sent') { sent++; await db.from('push_devices').update({ last_ok: new Date().toISOString() }).eq('token', d.token).eq('team_id', teamId); }
    if (r === 'gone') { gone++; await db.from('push_devices').delete().eq('token', d.token); }
  }));
  await Promise.all((subs ?? []).map(async (s) => {
    try {
      // the count for the icon rides along; undefined is left out of the message and the icon keeps what it showed
      const badge = await unreadOn(s.endpoint, true).catch(() => undefined);
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ ...payload, badge }), { TTL: 600, urgency: 'high' });
      sent++;
      await db.from('push_subscriptions').update({ last_ok: new Date().toISOString() }).eq('endpoint', s.endpoint);
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) { gone++; await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint); }
      else console.error('push failed', code, (e as Error).message);
    }
  }));
  return { devices: (subs?.length ?? 0) + (phones?.length ?? 0), sent, gone };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    await init();
    const body = await req.json().catch(() => ({}));

    if (body.status) {
      const jwt = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
      const { data: u } = jwt ? await db.auth.getUser(jwt) : { data: null };
      if (!u?.user) return new Response(JSON.stringify({ error: 'Sign in first' }), { status: 401, headers: cors });
      const asUser = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } });
      const { data: admin } = await asUser.rpc('is_platform_admin');
      if (admin !== true) return new Response(JSON.stringify({ error: 'Platform admins only' }), { status: 403, headers: cors });
      const [apple, google, cards] = await Promise.all([apnsCheck(), fcmCheck(), broadcastCheck()]);
      return new Response(JSON.stringify({ apple, google, cards }), { headers: { ...cors, 'Content-Type': 'application/json' } });
    }

    if (body.test) {
      // who is asking? their sign-in names their team in the league they're in (a GM can be in more than one)
      const jwt = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
      const { data: u } = await db.auth.getUser(jwt);
      if (!u?.user) return new Response(JSON.stringify({ error: 'Sign in first' }), { status: 401, headers: cors });
      const asUser = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}`, ...(req.headers.get('x-league') ? { 'x-league': req.headers.get('x-league')! } : {}) } } });
      const { data: mine } = await asUser.rpc('my_team');
      const { data: t } = mine ? await db.from('teams').select('id,gm_name').eq('id', mine).single() : { data: null };
      if (!t) return new Response(JSON.stringify({ error: 'No team' }), { status: 404, headers: cors });
      const lg = await leagueOf(t.id);
      const r = await sendToTeam(t.id, { ...lg.mark, title: `🔔 ${lg.name}`, body: `Alerts are on, ${t.gm_name}. This is how they look.`, url: lg.site, tag: 'test' });
      return new Response(JSON.stringify(r), { headers: { ...cors, 'Content-Type': 'application/json' } });
    }

    const id = Number(body.notification);
    if (!id) return new Response('bad request', { status: 400, headers: cors });
    const admin = await checkAdminKey(db, req);
    if (admin !== 'yes') return new Response(admin === 'unsure' ? 'try again' : 'forbidden', { status: admin === 'unsure' ? 503 : 403, headers: cors });
    const { data: n } = await db.from('notifications').select('id,team_id,kind,body,link').eq('id', id).single();
    if (!n) return new Response('not found', { status: 404, headers: cors });
    // a kind of alert the member switched off (Profile, migration 400): the bell in the app has it, the phone stays quiet
    const prefs = await db.from('push_prefs').select('muted').eq('team_id', n.team_id).maybeSingle();
    if (!alertRings(n.kind, prefs.data?.muted as string[] | undefined)) {
      return new Response(JSON.stringify({ sent: 0, muted: alertGroup(n.kind) }), { headers: { ...cors, 'Content-Type': 'application/json' } });
    }
    const lg = await leagueOf(n.team_id);
    const cat = alertCategory(n.kind);
    // a line that opens with its own emoji ("⚔️ Week 2 starts today…") lends it to the title instead of showing it twice
    const lead = String(n.body ?? '').match(/^(\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*)\s+/u);
    const r = await sendToTeam(n.team_id, {
      ...lg.mark,
      title: `${lead?.[1] ?? ICONS[n.kind] ?? '🔔'} ${lg.name}`,
      body: lead ? String(n.body).slice(lead[0].length) : n.body,
      url: lg.open(n.link),
      tag: n.kind === 'draft' ? 'draft-clock' : `n${n.id}`,
      urgent: n.kind === 'draft',
      // the buttons under the alert (alertActions.ts): a browser is sent them whole, the app knows them by category
      ...(cat ? { actions: cat.actions.map((x) => ({ action: x.id, title: x.title, url: lg.open(x.path) })) } : {}),
    }, lg.route(n.link), { ours: !WRITTEN.has(n.kind), ...(cat ? { category: cat.id, base: lg.base } : {}), ...(TIME_SENSITIVE.has(n.kind) ? { urgent: true } : {}) });
    return new Response(JSON.stringify(r), { headers: { ...cors, 'Content-Type': 'application/json' } });
  } catch (e) {
    console.error(e);
    return new Response(JSON.stringify({ error: (e as Error).message }), { status: 500, headers: cors });
  }
});
