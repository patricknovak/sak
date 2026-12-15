// Lifecycle email (migration 395; the studio's pattern: planetterrian.com docs/lifecycle-email.md). The database
// decides who is due which step and claims a row for each before anything is sent (lifecycle_plan); this function
// writes the email (the words are in _shared/lifecycleCopy.ts), sends it through Resend and marks the row.
//
//   POST {}                         the hourly job (platform key): plan and send what is due. With the switch 'off'
//                                   the job never calls; in 'dry' the rows are written and nothing is sent.
//   POST {preview: "you@…"}         platform key: one of every step, with made-up names, to that one inbox, so the
//                                   real emails can be read before they are approved. Works in any mode.
//   POST {status: true}             platform key, or a signed-in platform admin (the Platform page; previews then go
//                                   to their own address only): the switch, what is missing before sending can start, the readout.
//
// Secrets: RESEND_API_KEY (Resend's API key; until now the key lived only in Supabase's SMTP settings, for sign-in
// email), and optionally MAILING_ADDRESS (the postal address the law asks for in every email; without it the
// published company address below is used) and LIFECYCLE_FROM.
// With the key missing, nothing is planned or sent in 'on' (no reminder is claimed and then lost).
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { adminRefusal, checkAdminKey } from '../_shared/adminKey.ts';
import { render, type LifecycleRow } from '../_shared/lifecycleCopy.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const KEY = () => Deno.env.get('RESEND_API_KEY') ?? '';
// The postal address is the one the privacy page and every landing page already publish (src/pages/Privacy.tsx);
// the MAILING_ADDRESS secret replaces it if the company moves before the pages are changed.
const PUBLISHED_ADDRESS = 'Planetterrian Ventures, 963 8th Ave W, Vancouver, BC V5Z 1E4, Canada';
const ADDRESS = () => (Deno.env.get('MAILING_ADDRESS') ?? '').trim() || PUBLISHED_ADDRESS;
const FROM = () => Deno.env.get('LIFECYCLE_FROM') ?? 'Super Pools <hello@superpoolsai.com>';

const missing = () => [!KEY() && 'RESEND_API_KEY', !ADDRESS() && 'MAILING_ADDRESS'].filter(Boolean) as string[];

async function send(r: LifecycleRow): Promise<{ ok: boolean; detail: string }> {
  const m = render(r, ADDRESS());
  if (!m) return { ok: false, detail: `no copy for step ${r.step}` };
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${KEY()}`, 'Content-Type': 'application/json',
      // the claimed row is the key: Resend drops a second request for the same row (a retry, a timeout)
      ...(r.id ? { 'Idempotency-Key': `sp-lifecycle-${r.id}` } : {}) },
    body: JSON.stringify({
      from: FROM(), to: [r.email], subject: r.id ? m.subject : `[Preview: ${r.step}] ${m.subject}`, text: m.text, html: m.html,
      // the mail app's own unsubscribe button (RFC 8058), the same link as the one in the footer
      headers: { 'List-Unsubscribe': `<${m.unsubscribe}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      tags: [{ name: 'campaign', value: m.campaign }, { name: 'step', value: r.step }],
    }),
  });
  if (res.ok) return { ok: true, detail: ((await res.json().catch(() => ({}))) as { id?: string }).id ?? '' };
  return { ok: false, detail: `resend ${res.status}: ${(await res.text()).slice(0, 200)}` };
}

// the email of the platform admin who is signed in, or null
async function platformAdmin(req: Request): Promise<string | null> {
  const jwt = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  if (!jwt) return null;
  const { data: u } = await db.auth.getUser(jwt);
  if (!u?.user?.email) return null;
  const asUser = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const { data } = await asUser.rpc('is_platform_admin');
  return data === true ? u.user.email.toLowerCase() : null;
}

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-league' };

Deno.serve(async (req0) => {
  if (req0.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const res = await handle(req0);
  for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
  return res;
});

async function handle(req: Request): Promise<Response> {
  if (req.method !== 'POST') return new Response('POST only', { status: 405 });
  const body = (await req.json().catch(() => ({}))) as { preview?: string | boolean; status?: boolean; limit?: number };
  const admin = await checkAdminKey(db, req);
  if (admin !== 'yes') {
    // the Platform page: a signed-in platform admin may read the status and send the previews to their own inbox,
    // nothing else (planning and sending stay with the hourly job's key)
    const me = req.headers.get('x-admin-key') ? null : await platformAdmin(req);
    if (!me || !(body.status || body.preview)) return adminRefusal(admin, {});
    if (body.preview) body.preview = me;
  }
  try {
    if (body.status) {
      const [{ data: status }, { data: readout }] = await Promise.all([db.rpc('lifecycle_status'), db.rpc('lifecycle_readout', { p_days: 28 })]);
      return Response.json({ ok: true, status, missing: missing(), readout });
    }
    if (body.preview) {
      const to = String(body.preview).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return Response.json({ ok: false, error: 'preview needs an email address' }, { status: 400 });
      if (missing().length) return Response.json({ ok: false, error: `Set ${missing().join(' and ')} first` }, { status: 409 });
      const { data, error } = await db.rpc('lifecycle_sample', { p_email: to });
      if (error) throw error;
      const out = [];
      for (const r of (data ?? []) as LifecycleRow[]) out.push({ step: r.step, ...(await send(r)) });
      return Response.json({ ok: true, preview: to, sent: out });
    }

    // switched on with a secret missing: plan nothing, so no one's reminder is claimed and then lost
    const { data: st } = await db.rpc('lifecycle_status');
    const mode = (st as { mode?: string } | null)?.mode ?? 'off';
    if (mode === 'off') return Response.json({ ok: true, mode, planned: 0 });
    if (mode === 'on' && missing().length) {
      console.error('lifecycle: on, but not set:', missing());
      return Response.json({ ok: false, mode, error: `Set ${missing().join(' and ')} before sending` }, { status: 409 });
    }
    const { data, error } = await db.rpc('lifecycle_plan', { p_limit: Math.min(Number(body.limit) || 200, 500) });
    if (error) throw error;
    const rows = (data ?? []) as LifecycleRow[];
    const queued = rows.filter((r) => r.status === 'queued');
    let sent = 0, failed = 0;
    for (const r of queued) {
      // one at a time: a few hundred an hour at most, well inside Resend's rate limit, and a failure stops only itself
      const res = await send(r).catch((e) => ({ ok: false, detail: String((e as Error).message ?? e) }));
      await db.rpc('lifecycle_mark', { p_id: r.id, p_status: res.ok ? 'sent' : 'failed', p_detail: res.detail });
      if (res.ok) sent++; else failed++;
    }
    if (failed) console.error('lifecycle: failed sends', failed);
    return Response.json({ ok: true, mode, planned: rows.length, dry: rows.length - queued.length, sent, failed });
  } catch (e) {
    console.error('lifecycle', e);
    return Response.json({ ok: false, error: String((e as Error).message ?? e) }, { status: 500 });
  }
}
