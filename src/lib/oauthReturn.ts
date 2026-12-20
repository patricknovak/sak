// The return from Google or Apple (src/lib/oauth.ts): the provider sends the browser back to this address with the
// session in the fragment. It is taken here, by the module that makes the Supabase client and before the client
// exists, so the tokens are out of the address before the client, the router, analytics or an error report can read
// it, and the member lands on the page they left. Only a return this tab asked for (its note in sessionStorage, ten
// minutes) is taken; any other fragment is left exactly as it was. No imports, so nothing can run ahead of it.
export const OAUTH_AFTER = 'sp-oauth-after';
export const OAUTH_FAILED = 'sp-oauth-failed';
export const OAUTH_SAYS = 'That sign-in didn’t finish. Try again, or use your email.';

export function takeOAuthFragment(): { access_token: string; refresh_token: string } | null {
  try {
    const after = JSON.parse(sessionStorage.getItem(OAUTH_AFTER) ?? 'null') as { route?: string; at?: number } | null;
    if (!after) return null;
    const h = location.hash;
    if (!/^#(access_token|error|error_code|error_description)=/.test(h)) return null;
    sessionStorage.removeItem(OAUTH_AFTER);
    const q = new URLSearchParams(h.slice(1));
    const route = typeof after.route === 'string' && after.route.startsWith('/') && Date.now() - Number(after.at ?? 0) < 10 * 60_000 ? after.route : '/';
    history.replaceState(history.state, '', `${location.pathname}${location.search}#${route}`);
    const access_token = q.get('access_token'), refresh_token = q.get('refresh_token');
    if (access_token && refresh_token) return { access_token, refresh_token };
    const why = q.get('error_description') ?? q.get('error') ?? '';
    sessionStorage.setItem(OAUTH_FAILED, /denied|cancel/i.test(why) ? 'That sign-in was cancelled. Try again, or use your email.' : OAUTH_SAYS);
    return null;
  } catch { return null; }
}
