// What the site's server says about the made-up world (scripts/store/world.mjs), in the shapes the real one sends: every
// read, every function, the sports data and the sockets. The App Store's pictures ask it from a browser
// (scripts/store-screenshots.mjs), and the app in a simulator from inside its own pages (scripts/app-demo.mjs), so it
// touches no file and no page.
import { NOW, USER } from './world.mjs';

// a function that answers a list answers an empty one when the world has nothing for it
const LISTS = /list|rows|leaders|competitions|rounds|my_|days|efficiency|players|standings|readiness|suggestions|chances|candidates/;
export function answer(pool, { method, url, body }) {
  const u = new URL(url), path = u.pathname;
  if (path.endsWith('/auth/v1/user')) return USER;
  if (path.includes('/auth/v1/')) return {};
  // the sports data, whether it is asked of the app's own address or straight of the function
  if (path.startsWith('/api/') || path.endsWith('/functions/v1/nhl-hub')) return pool.hub?.[u.searchParams.get('task')] ?? {};
  if (path.includes('/functions/v1/')) return pool.fn?.[path.split('/').pop()] ?? {};
  const what = path.split('/rest/v1/')[1] ?? '';
  if (what.startsWith('rpc/')) { const name = what.slice(4), f = pool.rpc?.[name]; return typeof f === 'function' ? f(body) : f ?? (LISTS.test(name) ? [] : null); }
  if (method !== 'GET' && method !== 'HEAD') return [];
  if (what === 'teams') return pool.seats;
  if (what === 'leagues') return pool.row;
  if (what === 'league') return pool.league;
  if (what === 'draft_state') return { status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null };
  if (what === 'coin_balances') return u.searchParams.has('team_id') ? { balance: 980, escrow: 0, team_id: 1 } : pool.seats.map((t, i) => ({ team_id: t.id, balance: 1010 - i * 30, escrow: 0 }));
  // one team's adds, or every team's: whichever was asked for
  if (what === 'pickup_status' && !u.searchParams.has('team_id')) return pool.seats.map((t, i) => ({ team_id: t.id, used: 6 + i, allowed: 30, remaining: 24 - i }));
  const rows = pool.tables?.[what] ?? [];
  return what === 'messages' && /desc/.test(u.searchParams.get('order') ?? '') ? [...rows].reverse() : rows;
}
// how many rows that was, as the database says it
export const range = (data) => { const n = Array.isArray(data) ? data.length : 1; return `0-${Math.max(n - 1, 0)}/${n}`; };

// a socket's answers to one message: realtime says yes to everything and sends nothing; a pool's live room sends its night
export function heard(pool, url, message) {
  const say = JSON.parse(String(message));
  if (!/api\/live/.test(url)) return [Array.isArray(say) ? [say[0], say[1], say[2], 'phx_reply', { status: 'ok', response: {} }] : { ...say, event: 'phx_reply', payload: { status: 'ok', response: {} } }];
  return say.t === 'hello' && pool.room ? [{ t: 'pool', me: 1, at: NOW.getTime(), ...pool.room }, { t: 'who', teams: pool.watching }] : [];
}

// what a phone has kept once somebody is signed in and past the first day's questions
export const kept = (pool) => ({
  'sak-remember': '1', 'sak-auth': JSON.stringify({ access_token: 'a', refresh_token: 'r', expires_in: 36000, expires_at: Math.floor(NOW.getTime() / 1000) + 36000, token_type: 'bearer', user: USER }),
  sp_analytics_consent: 'denied', sp_ads_consent: 'denied', 'sp-install-seen': '1', [`pool-howto-${pool.id}`]: '1',
});
