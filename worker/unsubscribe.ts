// The unsubscribe link in every lifecycle email (migration 395): /u?e=<address>&s=<signature>. The signature is made
// in the database from the address and a key only the database holds, so a link stops email only to its own inbox.
//   GET   a small page with one button. Opening the link alone changes nothing, because mail scanners and link
//         previews open every link in an email, and one of those must never unsubscribe a person.
//   POST  does it: the page's button, and the mail app's own "Unsubscribe" button (RFC 8058 one-click, which posts
//         to the same address with no page at all).
// It stops lifecycle email only. Sign-in codes and password resets are not lifecycle email and keep working.
import type { Env } from './index';
import { esc, rpc, PRODUCT } from './preview';

const shell = (title: string, inner: string) => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)} · ${PRODUCT.name}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#05080f;color:#e2e8f0;font:16px/1.5 -apple-system,system-ui,sans-serif}
main{max-width:420px;padding:28px 22px;text-align:center}h1{font-size:22px;margin:0 0 10px;color:#fff}p{margin:0 0 16px;color:#cbd5e1}
button{font:700 16px/1 inherit;background:${PRODUCT.gold};color:#05080f;border:0;border-radius:12px;padding:14px 22px;cursor:pointer}
a{color:${PRODUCT.gold}}small{color:#94a3b8}</style></head><body><main>${inner}</main></body></html>`,
  { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });

export async function unsubscribe(req: Request, url: URL, env: Env): Promise<Response> {
  const e = (url.searchParams.get('e') ?? '').trim().toLowerCase().slice(0, 320);
  const s = (url.searchParams.get('s') ?? '').trim().slice(0, 64);
  const shaped = /^[^\s@]+@[^\s@]+$/.test(e) && /^[0-9a-f]{32}$/.test(s);
  if (req.method === 'POST') {
    const ok = shaped && (await rpc<boolean>(env, 'lifecycle_unsubscribe', { p_email: e, p_sig: s })) === true;
    if (!ok) return shell('That link didn\'t work', `<h1>That link didn't work</h1><p>Write to <a href="mailto:hello@superpoolsai.com">hello@superpoolsai.com</a> from the address you want removed and we'll do it by hand.</p>`);
    return shell('You\'re unsubscribed', `<h1>Done. No more reminders.</h1><p>${esc(e)} won't get reminder emails from ${PRODUCT.name} again.</p><p><small>Sign-in codes and password resets still arrive when you ask for one. Your pools and picks are untouched.</small></p>`);
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
  if (!shaped) return shell('That link didn\'t work', `<h1>That link didn't work</h1><p>It may have been cut off by your mail app. Write to <a href="mailto:hello@superpoolsai.com">hello@superpoolsai.com</a> and we'll remove you by hand.</p>`);
  return shell('Stop reminder emails', `<h1>Stop reminder emails?</h1><p>${esc(e)} will get no more reminders from ${PRODUCT.name} about pools, picks or invites.</p>
<form method="post" action="/u?${esc(new URLSearchParams({ e, s }).toString())}"><button type="submit">Unsubscribe</button></form>
<p style="margin-top:16px"><small>Sign-in codes and password resets are not affected.</small></p>`);
}
