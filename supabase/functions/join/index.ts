// join: someone new takes a seat from an invite link (Phase 2, docs/EXPANSION.md B5), or opens a pool of their own.
//   POST {code, email, password, name}
//   POST {pool: {name, color, pack}, email, password, name}   (migration 153: start a pool with no account yet)
//   POST {fantasy: {name, color, seats, format, categories, keepers, playoffs, snake}, email, password, name}
//                                                              (migration 347: a fantasy league with no account yet)
//   POST {code, name, guest: true}                             (migrations 332 and 409: a pool's seat with just a name)
//   POST {claim: {email, password}}, signed in as a guest       (the guest adds an email and keeps the seat)
//   POST {fan: {name, club, league}}                            (migrations 337 and 338: a voice in the fan zones, no seat)
//   POST {config: true}                                         (which doors' switches are on: the bot check's public key, the email code)
//   POST {waitlist: {email, league, note, source, utm_...}}     (the landing's "notify me" form, behind the bot check)
//   POST {delete_account: {confirm: 'delete'}}, signed in        (migration 371: the account closes itself, for good)
// With the EMAIL_CODES secret on, the three email doors answer {verify: true} first and open on the second call, made
// with the session the 6-digit code signed in (below).
// Open sign-up is off, so the invite is the way in: the code has to be good, then this makes the account (email and
// password, confirmed on the invite's word) and seats it through _accept_invite in one go. If the seat can't be taken
// the new account is removed again, so a failed join leaves nothing behind. Someone who already has an account signs
// in and accepts the invite on the join page instead.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const WHY: Record<string, string> = {
  unknown: 'That invite link isn’t right. Ask the commissioner for a new one.',
  revoked: 'That invite was cancelled. Ask the commissioner for a new one.',
  expired: 'That invite has expired. Ask the commissioner for a new one.',
  used: 'That invite has already been used. Ask the commissioner for a new one.',
  taken: 'Someone has already taken that seat.',
};
// a pool's own link that ran out: anyone in the pool gets it going again by sharing it (pool_share_link)
const whyNot = (pv: { reason?: string; kind?: string } | null) =>
  pv?.kind === 'predict' && (pv.reason === 'expired' || pv.reason === 'used') ? 'This link isn’t letting new people in any more. Ask anyone in the pool to share it again, then open it once more.'
    : WHY[pv?.reason ?? 'unknown'] ?? WHY.unknown;

// the caller's address, kept only as a hash: the database limits how many pools one address opens in a day.
// Cloudflare sets cf-connecting-ip on every request (a caller can't); an IPv6 address counts by its /64, the block one
// home or phone is given, so walking through the block's addresses doesn't get around the limits (28 October 2026)
async function addressHash(req: Request) {
  let ip = (req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0] ?? '').trim();
  if (!ip) return '';
  if (ip.includes('.')) ip = ip.slice(ip.lastIndexOf(':') + 1);   // an IPv4 address, plain or written as IPv6 (::ffff:1.2.3.4)
  else if (ip.includes(':')) {
    const [head, tail = ''] = ip.split('::');
    const left = head ? head.split(':') : [], right = tail ? tail.split(':') : [];
    const full = ip.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
    ip = `${full.slice(0, 4).map((h) => h.toLowerCase().replace(/^0+(?=.)/, '')).join(':')}::/64`;
  }
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`super-pools:${ip}`));
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join('');
}

// The bot check on these doors (Cloudflare Turnstile, docs/LAUNCH-READINESS-2026-10-28.md item 8): off until the
// TURNSTILE_SECRET secret is set, then every door that makes an account or a fan's voice wants the token the site got
// from the widget (src/lib/turnstile.ts). Set the site's key first and this secret second, or the doors refuse everyone
// for as long as the old site is in people's browsers. If Cloudflare itself can't be reached the door stays open: the
// daily limits per address still hold, and a failed launch-day signup costs more than one bot that slips through.
const TURNSTILE_SECRET = Deno.env.get('TURNSTILE_SECRET') ?? '';
// The widget's public key can live beside the secret (TURNSTILE_SITE_KEY, 24 November 2026): the site and the landing
// ask for it here (`{config: true}`), so switching the bot check on is two secrets pasted on one screen and no build.
// A site built with VITE_TURNSTILE_SITE_KEY keeps using its own.
const TURNSTILE_SITE_KEY = (Deno.env.get('TURNSTILE_SITE_KEY') ?? '').trim();
async function isHuman(req: Request, b: Record<string, unknown>) {
  if (!TURNSTILE_SECRET) return true;
  const token = typeof b.turnstile === 'string' ? b.turnstile : '';
  if (!token || token.length > 2048) return false;
  const form = new FormData();
  form.append('secret', TURNSTILE_SECRET);
  form.append('response', token);
  const ip = req.headers.get('cf-connecting-ip');
  if (ip) form.append('remoteip', ip);
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form, signal: AbortSignal.timeout(8000) });
    const j = await r.json() as { success?: boolean; 'error-codes'?: string[] };
    if (!j.success) console.warn('turnstile refused', j['error-codes']);
    return j.success === true;
  } catch (e) {
    console.error('turnstile unreachable', e);
    return true;
  }
}

// Confirming a new email with a code (9 November 2026, docs/LAUNCH-READINESS-2026-10-28.md item 4), on when the
// EMAIL_CODES secret is `on`. The three doors that take an email (a pool, a league, an invite) then go in two steps:
// the first makes the account unconfirmed, with the password it was given, and has Auth email it a 6-digit code (the
// Confirm signup and Magic Link templates must show {{ .Token }}); the site verifies the code, which signs the phone
// in, and calls the same door again with that session. The second step opens the pool, the league or the seat for the
// account the token names, so an address nobody can read never gets a seat. Off, every door makes the account
// confirmed and opens in one call, as before.
const EMAIL_CODES = (Deno.env.get('EMAIL_CODES') ?? '').trim().toLowerCase() === 'on';
type Caller = { id: string; email: string; confirmed: boolean };
// the account behind the request's own token, if it carries one (the anon key names nobody)
async function caller(req: Request): Promise<Caller | null> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data } = await db.auth.getUser(token);
  const u = data?.user;
  return u ? { id: u.id, email: (u.email ?? '').toLowerCase(), confirmed: !!u.email_confirmed_at } : null;
}
// the code goes out through Auth's own mail: a one-time code to an address that already has its (unconfirmed) account
async function sendCode(email: string) {
  const { error } = await db.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (!error) return null;
  console.error('code', error);
  return /rate|seconds|too many/i.test(error.message) ? 'Too many codes asked for. Wait a few minutes and try again.' : 'Couldn’t send the code. Try again in a minute.';
}
// The account a door opens for: made here (confirmed at once, or waiting on its code), or the one the request's token
// names once the code is in. Answers the account to open for, or the response to send instead. `made` says the account
// was created by this request, so a door that can't open removes it again and leaves nothing behind.
async function account(req: Request, email: string, password: string, name: string, again: string): Promise<{ id: string; made: boolean } | Response> {
  const who = await caller(req);
  if (who) {
    // the second step: the code is in, the phone is signed in as the address it typed
    if (who.email !== email) return reply(403, { error: 'Sign in as the email you typed, or start again.' });
    if (!who.confirmed) return reply(403, { error: 'Confirm your email with the code first.' });
    return { id: who.id, made: false };
  }
  const { data: made, error: ue } = await db.auth.admin.createUser({ email, password, email_confirm: !EMAIL_CODES, user_metadata: { name } });
  if (ue || !made?.user) {
    if (/already|registered|exists/i.test(ue?.message ?? '')) {
      if (EMAIL_CODES) {
        // the same address a second time before its code was used (another try, another device): the account is
        // theirs again with the password just typed, and a fresh code goes out. Needs migration 355; without it the
        // address reads as taken.
        const { data: pending } = await db.rpc('_signup_pending', { p_email: email });
        if (typeof pending === 'string' && pending) {
          const { error: pe } = await db.auth.admin.updateUserById(pending, { password, user_metadata: { name } });
          if (pe) { console.error('pending', pe); return reply(500, { error: 'Couldn’t make your account. Try again in a minute.' }); }
          const why = await sendCode(email);
          return why ? reply(429, { error: why }) : reply(202, { verify: true });
        }
      }
      return reply(409, { error: `That email already has an account. ${again}`, signIn: true });
    }
    console.error('create user', ue);
    return reply(500, { error: 'Couldn’t make your account. Try again in a minute.' });
  }
  if (!EMAIL_CODES) return { id: made.user.id, made: true };
  const why = await sendCode(email);
  if (why) { await db.auth.admin.deleteUser(made.user.id); return reply(429, { error: why }); }
  return reply(202, { verify: true });
}

// first-touch UTM/referrer from the site (optional; ignored when the SQL columns are not live yet)
function attribution(b: Record<string, unknown>) {
  const clip = (v: unknown, n: number) => {
    const s = String(v ?? '').trim();
    return s ? s.slice(0, n) : null;
  };
  return {
    p_utm_source: clip(b.utm_source, 120),
    p_utm_medium: clip(b.utm_medium, 120),
    p_utm_campaign: clip(b.utm_campaign, 160),
    p_utm_content: clip(b.utm_content, 160),
    p_utm_term: clip(b.utm_term, 160),
    p_referrer: clip(b.referrer, 500),
  };
}

// someone new opens a pool: the door's limits first, then the account, then the pool with them as its host. If the pool
// can't be opened the account is removed again, so a failed start leaves nothing behind.
async function startPool(req: Request, b: { pool?: { name?: string; color?: string; pack?: string }; email?: string; password?: string; name?: string } & Record<string, unknown>) {
  const pool = String(b.pool?.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
  const color = /^#[0-9a-f]{6}$/i.test(String(b.pool?.color ?? '')) ? String(b.pool!.color).toLowerCase() : null;
  const pack = /^[a-z0-9-]{3,60}$/.test(String(b.pool?.pack ?? '')) ? String(b.pool!.pack) : null;
  if (b.guest === true) return startPoolAsGuest(req, b, pool, color, pack);
  const email = String(b.email ?? '').trim().toLowerCase();
  const password = String(b.password ?? '');
  const name = String(b.name ?? '').trim().slice(0, 40);
  if (pool.length < 3) return reply(400, { error: 'Give the pool a name (3 to 40 characters).' });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return reply(400, { error: 'That doesn’t look like an email address.' });
  if (password.length < 8) return reply(400, { error: 'Pick a password of at least 8 characters.' });
  if (name.length < 2) return reply(400, { error: 'Tell us your name.' });

  const ip = await addressHash(req);
  const { data: why, error: we } = await db.rpc('_pool_signup_check', { p_ip: ip });
  if (we) { console.error('check', we); return reply(500, { error: 'Couldn’t start the pool. Try again in a minute.' }); }
  if (why) return reply(429, { error: why });

  const acct = await account(req, email, password, name, 'Sign in with it and start the pool from My pools.');
  if (acct instanceof Response) return acct;
  const base = { p_user: acct.id, p_name: pool, p_color: color, p_pack: pack, p_host: name, p_ip: ip };
  // try with attribution first; fall back if the migration is not live yet (safe to merge before SQL)
  let started = await db.rpc('_pool_start_new', { ...base, ...attribution(b) });
  if (started.error && /utm_|referrer|could not find|PGRST202|42883/i.test(started.error.message)) {
    started = await db.rpc('_pool_start_new', base);
  }
  if (started.error) {
    if (acct.made) await db.auth.admin.deleteUser(acct.id);
    return reply(400, { error: started.error.message.replace(/^.*?ERROR:\s*/, '') });
  }
  return reply(200, { ok: true, pool: started.data });
}

// someone new opens a pool with just their name (15 December 2026): the start page asked for a name, an email and a
// password before the host had seen their own pool, and 229 openings of it in three weeks led to one press of Start.
// The host now gets what a joining friend gets (migration 332): an account on a placeholder address with a long random
// password, both handed back once so the phone signs in and keeps the session, and an email added on the pool's home
// keeps it everywhere (KeepSeat, the claim door). The same limits as an email start (_pool_signup_check: three a day
// from one connection, sixty a day in all), and no address to count against means an email after all (fails closed).
async function startPoolAsGuest(req: Request, b: Record<string, unknown>, pool: string, color: string | null, pack: string | null) {
  const name = String(b.name ?? '').trim().slice(0, 40);
  if (pool.length < 3) return reply(400, { error: 'Give the pool a name (3 to 40 characters).' });
  if (name.length < 2) return reply(400, { error: 'Tell us your name.' });
  const ip = await addressHash(req);
  if (!ip) return reply(429, { error: 'Add an email to start the pool.', needEmail: true });
  const { data: why, error: we } = await db.rpc('_pool_signup_check', { p_ip: ip });
  if (we) { console.error('check', we); return reply(500, { error: 'Couldn’t start the pool. Try again in a minute.' }); }
  if (why) return reply(429, { error: why, needEmail: true });

  const email = `host-${crypto.randomUUID()}@${GUEST_DOMAIN}`;
  const password = secret();
  const { data: made, error: ue } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name, guest: true, host: true } });
  if (ue || !made?.user) { console.error('create guest host', ue); return reply(500, { error: 'Couldn’t start the pool. Try again in a minute.' }); }
  const base = { p_user: made.user.id, p_name: pool, p_color: color, p_pack: pack, p_host: name, p_ip: ip };
  let started = await db.rpc('_pool_start_new', { ...base, ...attribution(b) });
  if (started.error && /utm_|referrer|could not find|PGRST202|42883/i.test(started.error.message)) {
    started = await db.rpc('_pool_start_new', base);
  }
  if (started.error) {
    await db.auth.admin.deleteUser(made.user.id);
    return reply(400, { error: started.error.message.replace(/^.*?ERROR:\s*/, '') });
  }
  return reply(200, { ok: true, pool: started.data, email, password });
}

// someone new opens a fantasy league from the landing's door (migration 347): the same door as a pool's, then the
// league with them in the commissioner's seat, opened in setup. A failed start removes the account again.
type FantasyBody = { name?: string; color?: string; seats?: number; format?: string; categories?: string[] | null; keepers?: number; playoffs?: number; snake?: boolean };
async function startFantasy(req: Request, b: { fantasy?: FantasyBody; email?: string; password?: string; name?: string } & Record<string, unknown>) {
  const f = b.fantasy ?? {};
  const league = String(f.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
  const color = /^#[0-9a-f]{6}$/i.test(String(f.color ?? '')) ? String(f.color).toLowerCase() : null;
  const seats = Number.isInteger(f.seats) ? Number(f.seats) : 8;
  const format = f.format === 'h2h' ? 'h2h' : 'season';
  const categories = Array.isArray(f.categories) && f.categories.length ? f.categories.filter((c) => typeof c === 'string' && /^[a-z0-9_]{1,12}$/.test(c)).slice(0, 12) : null;
  const keepers = Number.isInteger(f.keepers) ? Number(f.keepers) : 0;
  const playoffs = Number.isInteger(f.playoffs) ? Number(f.playoffs) : 0;
  const snake = f.snake !== false;
  const email = String(b.email ?? '').trim().toLowerCase();
  const password = String(b.password ?? '');
  const name = String(b.name ?? '').trim().slice(0, 40);
  if (league.length < 3) return reply(400, { error: 'Give the league a name (3 to 40 characters).' });
  if (seats < 4 || seats > 20) return reply(400, { error: 'A league takes 4 to 20 teams.' });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return reply(400, { error: 'That doesn’t look like an email address.' });
  if (password.length < 8) return reply(400, { error: 'Pick a password of at least 8 characters.' });
  if (name.length < 2) return reply(400, { error: 'Tell us your name.' });

  const ip = await addressHash(req);
  const { data: why, error: we } = await db.rpc('_pool_signup_check', { p_ip: ip });
  if (we) { console.error('check', we); return reply(500, { error: 'Couldn’t start the league. Try again in a minute.' }); }
  if (why) return reply(429, { error: why });

  const acct = await account(req, email, password, name, 'Sign in with it and start the league from My pools.');
  if (acct instanceof Response) return acct;
  const started = await db.rpc('_fantasy_start_new', { p_user: acct.id, p_host: name, p_ip: ip, p_name: league, p_color: color, p_seats: seats,
    p_format: format, p_categories: categories, p_keepers: keepers, p_playoffs: playoffs, p_snake: snake });
  if (started.error) {
    if (acct.made) await db.auth.admin.deleteUser(acct.id);
    // the door before its SQL is live (the site deploys from main ahead of a migration): say so rather than a stack trace
    if (/could not find|PGRST202|42883/i.test(started.error.message)) return reply(503, { error: 'This door isn’t open yet. Ask us to set your league up and we open it with you.', notYet: true });
    return reply(400, { error: started.error.message.replace(/^.*?ERROR:\s*/, '') });
  }
  return reply(200, { ok: true, league: started.data });
}

// a guest's account sits on a placeholder address nobody reads; the site spots one by this domain and asks for an email
const GUEST_DOMAIN = 'guest.superpoolsai.com';
const isGuest = (email?: string | null) => (email ?? '').toLowerCase().endsWith(`@${GUEST_DOMAIN}`);
const secret = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (x) => x.toString(16).padStart(2, '0')).join('');

// a pool's seat with just a name (migration 332): only a prediction pool, never a fantasy league, and only so many a day
// from one connection and into one pool. The account is made on a placeholder address with a long random password, both handed back once
// so the phone signs in with them and keeps the session; the seat is kept everywhere once an email is added (claim).
// Two people under one name can't be told apart on the table or in the chat, and most often the second one is the first,
// back on another phone or in another app's browser, about to start again from nothing (22 December 2026). A pool's
// newcomer is told so and asked for a name of their own. Null when the name is free, or when it couldn't be checked:
// a full pool is worth more than a tidy one.
// One exception: the same page asking again. On a bad connection the seat is made and the answer never arrives, and the
// next tap would find its own name taken. The page's own random key, kept with the account it made, says it is the same
// person, and `mine` is that account.
async function nameTaken(code: string, name: string, key = ''): Promise<{ why: string; mine?: { id: string; email: string }; league?: number } | null> {
  const { data: inv } = await db.from('league_invites').select('league_id').eq('code', code).maybeSingle();
  if (!inv) return null;
  const { data: seats } = await db.from('teams').select('gm_name, user_id').eq('league_id', inv.league_id).not('user_id', 'is', null);
  const plain = (s: unknown) => String(s ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  const twins = (seats ?? []).filter((t: { gm_name: string }) => plain(t.gm_name) === plain(name)) as { gm_name: string; user_id: string }[];
  if (!twins.length) return null;
  if (key) for (const t of twins) {
    const { data } = await db.auth.admin.getUserById(t.user_id);
    const u = data?.user;
    if (u?.email?.endsWith(`@${GUEST_DOMAIN}`) && u.app_metadata?.join_key === key) return { why: '', mine: { id: u.id, email: u.email }, league: inv.league_id };
  }
  return { why: `${twins[0].gm_name} is already in this pool. If that’s you, open it in the app or browser you joined from, or sign in with your email. If not, add a last initial so friends can tell you apart.` };
}

async function guestJoin(req: Request, code: string, name: string, key: string) {
  if (name.length < 2) return reply(400, { error: 'Tell us your name.' });
  const { data: pv, error: pe } = await db.rpc('invite_preview', { p_code: code });
  if (pe) { console.error('preview', pe); return reply(500, { error: 'Couldn’t check the invite. Try again in a minute.' }); }
  if (!pv?.ok) return reply(400, { error: whyNot(pv) });
  if (pv.kind !== 'predict') return reply(400, { error: 'A fantasy league needs an email to join.', needEmail: true });
  const twin = await nameTaken(code, name, key);
  if (twin?.mine) {
    // the seat this page made a moment ago, handed over again with a fresh password in place of the one that was lost
    const password = secret();
    const { error } = await db.auth.admin.updateUserById(twin.mine.id, { password });
    if (!error) return reply(200, { ok: true, league: twin.league, email: twin.mine.email, password });
    console.error('join again', error);
    return reply(500, { error: 'Couldn’t open your seat just now. Try again in a minute.' });
  }
  if (twin) return reply(409, { error: twin.why, nameTaken: true });
  // no address, no limit to count it against: a seat without an email needs one (fails closed)
  const gip = await addressHash(req);
  if (!gip) return reply(429, { error: 'Add an email to join.', needEmail: true });
  // counted against the pool the link is for as well as the connection, so an office on one Wi-Fi gets in (migration 409)
  let checked = await db.rpc('_guest_join_check', { p_ip: gip, p_code: code });
  if (checked.error && /could not find|PGRST202|42883/i.test(`${checked.error.code} ${checked.error.message}`)) checked = await db.rpc('_guest_join_check', { p_ip: gip });
  const { data: why, error: we } = checked;
  if (we) { console.error('guest check', we); return reply(500, { error: 'Couldn’t join just now. Try again in a minute.' }); }
  if (why) return reply(429, { error: why, needEmail: true });

  const email = `guest-${crypto.randomUUID()}@${GUEST_DOMAIN}`;
  const password = secret();
  const { data: made, error: ue } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name, guest: true }, ...(key ? { app_metadata: { join_key: key } } : {}) });
  if (ue || !made?.user) { console.error('create guest', ue); return reply(500, { error: 'Couldn’t save your seat. Try again in a minute.' }); }
  const { data: league, error: ae } = await db.rpc('_accept_invite', { p_user: made.user.id, p_code: code, p_name: name });
  if (ae) {
    await db.auth.admin.deleteUser(made.user.id);
    return reply(400, { error: ae.message.replace(/^.*?ERROR:\s*/, '') });
  }
  return reply(200, { ok: true, league, email, password });
}

// a fan's account with just a name (migration 337): no seat anywhere, only a voice in the fan zones (posts, votes and
// calls). Made like a guest's, on a placeholder address with a long random password handed back once for the phone to
// sign in with, five a day from one connection and a thousand a day in all (_fan_join_check, apart from the pools'
// guest seats), and kept everywhere once an email is added (claim).
async function fanJoin(req: Request, b: { fan?: { name?: string; club?: string; league?: string } }) {
  const name = String(b.fan?.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
  // the club the fan follows, in its league (the NHL's when none is named); the database keeps it only if it's real
  const club = /^[A-Z0-9]{2,5}$/.test(String(b.fan?.club ?? '')) ? String(b.fan!.club) : null;
  const league = /^[a-z][a-z0-9-]{1,11}$/.test(String(b.fan?.league ?? '')) ? String(b.fan!.league) : 'nhl';
  if (name.length < 2) return reply(400, { error: 'Tell us your name.' });
  const fip = await addressHash(req);
  if (!fip) return reply(429, { error: 'Sign in with an email instead.' });
  const { data: why, error: we } = await db.rpc('_fan_join_check', { p_ip: fip });
  if (we) { console.error('fan check', we); return reply(500, { error: 'Couldn’t sign you up just now. Try again in a minute.' }); }
  if (why) return reply(429, { error: why, needEmail: true });

  const email = `fan-${crypto.randomUUID()}@${GUEST_DOMAIN}`;
  const password = secret();
  const { data: made, error: ue } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name, guest: true, fan: true } });
  if (ue || !made?.user) { console.error('create fan', ue); return reply(500, { error: 'Couldn’t sign you up just now. Try again in a minute.' }); }
  const { error: fe } = await db.rpc('_fan_person', { p_user: made.user.id, p_name: name, p_club: club, p_league: league });
  if (fe) {
    await db.auth.admin.deleteUser(made.user.id);
    console.error('fan person', fe);
    return reply(500, { error: 'Couldn’t sign you up just now. Try again in a minute.' });
  }
  return reply(200, { ok: true, email, password });
}

// The landing's "notify me" form (the waitlist, migration 61) came straight into its table with the public key, the one
// open door the bot check didn't cover. It comes through here now, after the check like every other door; the table
// stops taking the public key once migration 369 is live. One row per address: a second ask is answered as already on.
async function waitlist(b: { waitlist?: Record<string, unknown> }) {
  const w = b.waitlist ?? {};
  const clip = (v: unknown, n: number) => {
    const s = String(v ?? '').trim();
    return s ? s.slice(0, n) : null;
  };
  const email = String(w.email ?? '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email) || email.length > 254) return reply(400, { error: 'That address does not look right.' });
  const a = attribution(w);
  const { error } = await db.from('waitlist').insert({
    email, name: clip(w.name, 80), league: clip(w.league, 160), note: clip(w.note, 500), source: clip(w.source, 120),
    utm_source: a.p_utm_source, utm_medium: a.p_utm_medium, utm_campaign: a.p_utm_campaign, utm_content: a.p_utm_content,
    utm_term: a.p_utm_term, referrer: a.p_referrer,
  });
  if (error) {
    if (error.code === '23505') return reply(200, { ok: true, already: true });
    console.error('waitlist', error);
    return reply(500, { error: 'Couldn’t add you just now. Try again in a minute.' });
  }
  return reply(200, { ok: true });
}

// a guest adds an email and a password: the same account, so every seat and pick stays; only a guest's own session
// can do it, and only once (a real address is no longer a guest's)
async function claim(req: Request, b: { claim?: { email?: string; password?: string } }) {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: who } = await db.auth.getUser(token);
  if (!who?.user || !isGuest(who.user.email)) return reply(403, { error: 'Only a seat joined without an email can be kept this way.' });
  const email = String(b.claim?.email ?? '').trim().toLowerCase();
  const password = String(b.claim?.password ?? '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || isGuest(email)) return reply(400, { error: 'That doesn’t look like an email address.' });
  if (password.length < 8) return reply(400, { error: 'Pick a password of at least 8 characters.' });
  const { error } = await db.auth.admin.updateUserById(who.user.id, {
    email, password, email_confirm: true, user_metadata: { ...(who.user.user_metadata ?? {}), guest: false },
  });
  if (error) {
    if (/already|registered|exists/i.test(error.message)) return reply(409, { error: 'That email already has an account. Use another, or sign in with it and open the invite link again.' });
    console.error('claim', error);
    return reply(500, { error: 'Couldn’t save your email. Try again in a minute.' });
  }
  return reply(200, { ok: true, email });
}

// the account closes itself (migration 371): account_delete runs as the person, with their own session, so it can
// only ever touch the caller; it empties their seats, hands on what they host and answers the chat photo folders,
// which only the Storage API can clear; the sign-in goes last, so a failure part way is finished by trying again
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
async function deleteAccount(req: Request, b: { delete_account?: { confirm?: string } }) {
  const who = await caller(req);
  if (!who) return reply(401, { error: 'Sign in first.' });
  if (String(b.delete_account?.confirm ?? '').trim().toLowerCase() !== 'delete') return reply(400, { error: 'Type DELETE to confirm.' });
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const as = createClient(Deno.env.get('SUPABASE_URL')!, ANON_KEY, {
    auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await as.rpc('account_delete', { p_confirm: 'delete' });
  if (error) return reply(400, { error: error.message.replace(/^.*?ERROR:\s*/, '') });
  const folders = ((data as { folders?: string[] } | null)?.folders ?? []).filter((f) => /^\d+(\/\d+)?$/.test(f));
  for (const folder of folders) {
    try {
      // a league's folder holds a folder per team; a team's folder holds the photos
      const { data: items } = await db.storage.from('chat').list(folder, { limit: 1000 });
      const files: string[] = [];
      for (const it of items ?? []) {
        if (it.id) { files.push(`${folder}/${it.name}`); continue; }
        const { data: inner } = await db.storage.from('chat').list(`${folder}/${it.name}`, { limit: 1000 });
        for (const f of inner ?? []) if (f.id) files.push(`${folder}/${it.name}/${f.name}`);
      }
      for (let i = 0; i < files.length; i += 100) await db.storage.from('chat').remove(files.slice(i, i + 100));
    } catch (e) { console.error('delete photos', folder, e); }
  }
  const { error: de } = await db.auth.admin.deleteUser(who.id);
  if (de) {
    console.error('delete user', de);
    return reply(500, { error: 'Your seats and posts are cleared, but the sign-in couldn’t be removed just now. Try again in a minute.' });
  }
  return reply(200, { ok: true });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'POST only' });
  const b = await req.json().catch(() => ({})) as { code?: string; email?: string; password?: string; name?: string; pool?: { name?: string; color?: string; pack?: string } } & Record<string, unknown>;
  // what the site needs to know before it shows a door: the bot check's public key (empty while the check is off or
  // half set) and whether a new email is confirmed by a code. Nothing here is secret; `human` says the secret is in too.
  if (b.config === true) return reply(200, { ok: true, turnstile: TURNSTILE_SITE_KEY, human: !!TURNSTILE_SECRET, codes: EMAIL_CODES });
  // a guest keeping their seat is already signed in, as is the second step of a door whose code is in (its first step
  // passed the check); every other door makes something new and gets the bot check
  if (b.delete_account) return deleteAccount(req, b as { delete_account?: { confirm?: string } });
  // (a name-only join makes a new account whoever is asking, so it always gets the check)
  const nameOnly = b.guest === true && !b.pool && !b.fantasy && !b.fan;
  if (!b.claim && (nameOnly || !(await caller(req))) && !(await isHuman(req, b))) return reply(403, { error: 'We couldn’t check that you’re a person. Reload the page and try again.' });
  if (b.pool) return startPool(req, b);
  if (b.fantasy) return startFantasy(req, b as { fantasy?: FantasyBody; email?: string; password?: string; name?: string } & Record<string, unknown>);
  if (b.claim) return claim(req, b as { claim?: { email?: string; password?: string } });
  if (b.waitlist) return waitlist(b as { waitlist?: Record<string, unknown> });
  if (b.fan) return fanJoin(req, b as { fan?: { name?: string; club?: string; league?: string } });
  const code = String(b.code ?? '').trim().toLowerCase();
  const email = String(b.email ?? '').trim().toLowerCase();
  const password = String(b.password ?? '');
  const name = String(b.name ?? '').trim().slice(0, 40);
  if (!/^[a-z0-9-]{6,40}$/.test(code)) return reply(400, { error: WHY.unknown });
  if (b.guest === true) return guestJoin(req, code, name, /^[0-9a-f-]{36}$/.test(String(b.key ?? '')) ? String(b.key) : '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return reply(400, { error: 'That doesn’t look like an email address.' });
  if (password.length < 8) return reply(400, { error: 'Pick a password of at least 8 characters.' });
  if (name.length < 2) return reply(400, { error: 'Tell us your name.' });

  const { data: pv, error: pe } = await db.rpc('invite_preview', { p_code: code });
  if (pe) { console.error('preview', pe); return reply(500, { error: 'Couldn’t check the invite. Try again in a minute.' }); }
  if (!pv?.ok) return reply(400, { error: whyNot(pv) });
  const twin = pv.kind === 'predict' ? await nameTaken(code, name) : null;
  if (twin) return reply(409, { error: twin.why, nameTaken: true });

  const acct = await account(req, email, password, name, 'Sign in with it, then open the invite link again.');
  if (acct instanceof Response) return acct;
  const { data: league, error: ae } = await db.rpc('_accept_invite', { p_user: acct.id, p_code: code, p_name: name });
  if (ae) {
    if (acct.made) await db.auth.admin.deleteUser(acct.id);
    return reply(400, { error: ae.message.replace(/^.*?ERROR:\s*/, '') });
  }
  return reply(200, { ok: true, league });
});
