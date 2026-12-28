import type { Page } from './fixtures';

// A member's world with Supabase stood in for, for the journeys about what a page says to one: a pool or a fantasy
// league, its seats, and whatever tables and calls the test hands over (a function is asked each time, with what was
// sent, for an answer that changes as the test goes). Anything else answers empty.

export const USER = { id: 'e2e-first-user', aud: 'authenticated', role: 'authenticated', email: 'new@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };
export const json = (data: unknown, status = 200) => { const n = Array.isArray(data) ? data.length : 1; return { status, contentType: 'application/json', headers: { 'content-range': `0-${Math.max(n - 1, 0)}/${n}` }, body: JSON.stringify(data) }; };
export const seat = (id: number, name: string, gm: string, how: 'mine' | 'taken' | 'open', more: Record<string, unknown> = {}) => ({ id, name, abbrev: name.slice(0, 3).toUpperCase(), gm_name: how === 'open' ? 'Open seat' : gm, login_email: how === 'mine' ? USER.email : null,
  user_id: how === 'mine' ? USER.id : how === 'taken' ? `other-${id}` : null, color: '#4cc3ff', emoji: '✨', role: 'gm', is_commish: false, auto_lineup: false, autodraft: false, keepers_submitted: false, auto_mode: 'off', auto_basis: 'proj', perms: {}, tv: {}, league_id: 5, last_seen: null, fav_nhl: null, motto: null, joined_season: '2026', ...more });
export const IN_DAYS = (d: number) => new Date(Date.now() + d * 864e5).toISOString();
const LISTS = /list|leaders|competitions|chances|candidates|rounds|days|efficiency|players|standings|blocks|invites|leagues|lounges|my_pools|readiness|suggestions/;

const say = (v: unknown, sent: unknown = null) => (typeof v === 'function' ? v(sent) : v);

export async function open(page: Page, tables: Record<string, unknown>, calls: Record<string, unknown> = {}, inApp = true) {
  if (inApp) await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.CapacitorCustomPlatform = { name: 'ios', plugins: {} };
    w.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' };
  });
  await page.setViewportSize({ width: 402, height: 874 });
  const session = { access_token: 'a', refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: 'bearer', user: USER };
  await page.addInitScript((s) => {
    localStorage.setItem('sak-remember', '1');
    localStorage.setItem('sak-auth', JSON.stringify(s));
    localStorage.setItem('sp_analytics_consent', 'denied');
    localStorage.setItem('sp_ads_consent', 'denied');
  }, session);
  await page.routeWebSocket(/realtime/, () => {});
  await page.route('https://app.superpoolsai.com/api/**', (route) => route.fulfill(json({ error: 'not found' }, 404)));
  await page.route('**/quakdkzdafzlhgjvmypg.supabase.co/**', (route) => {
    const u = route.request().url(), table = (u.split('/rest/v1/')[1] ?? '').split('?')[0];
    if (u.includes('/auth/v1/user')) return route.fulfill(json(USER));
    if (u.includes('/auth/v1/') || u.includes('/functions/v1/')) return route.fulfill(json({}));
    if (table.startsWith('rpc/')) { const f = table.slice(4); return route.fulfill(json(f in calls ? say(calls[f], route.request().postDataJSON()) : LISTS.test(f) ? [] : null)); }
    if (table === 'draft_state' && !(table in tables)) return route.fulfill(json({ id: 5, league_id: 5, season: '2026-27', status: 'scheduled', current_overall: null, deadline: null, paused_remaining: null, order_set: false, started_at: null }));
    return route.fulfill(json(say(tables[table]) ?? []));
  });
}

// ---- a prediction pool
export const poolRow = { brand: { name: 'Sunday Club', short: 'SC', colors: { gold: '#38bdf8' } }, short_name: 'SC', sport: 'nfl', kind: 'predict', slug: 'sunday-club' };
export const poolRules = { league_id: 5, id: 5, name: 'Sunday Club', season: '2026', phase: 'season', format: 'season', features: {}, roster: {} };
export const pool = (teams: unknown[]) => ({ teams, leagues: poolRow, league: poolRules });

// ---- a fantasy league opened a minute ago
export const PLAYERS = Array.from({ length: 60 }, (_, i) => ({ id: 100 + i, name: `Casey Winger${String.fromCharCode(65 + (i % 26))}${i}`, first: 'Casey', last_name: `Winger${i}`, pos: 'C', elig: ['C'], nhl_team: 'EDM', num: i, headshot: null, last_fp: 3, proj: 300 - i, proj_gp: 82, rank: i + 1, status: 'active', last_stats: null, injury_note: null, injury_status: null }));
export const rules = (more: Record<string, unknown> = {}) => ({ league_id: 5, id: 5, name: 'Backyard League', season: '2026-27', phase: 'predraft', format: 'season', features: {}, keepers: 0, draft_rounds: 18, pick_seconds: 90, snake: true, draft_at: null, keeper_deadline: null, scoring: { skater: { g: 3, a: 2 }, goalie: { w: 4 } }, roster: { C: 2, LW: 2, RW: 2, D: 4, G: 2, UTIL: 1, BN: 5, IR: 2 }, ...more });
export const SEATS = [seat(1, 'Theo’s Team', 'Theo', 'mine', { is_commish: true }), seat(2, 'Blue Liners', 'Sam', 'taken'), seat(3, 'Net Minders', '', 'open'), seat(4, 'Top Shelf', '', 'open')];
export const fantasy = (more: Record<string, unknown> = {}, slug = 'backyard', gold = '#4cc3ff') => ({ teams: SEATS, leagues: { id: 5, name: 'Backyard League', owner_user: USER.id, brand: { name: 'Backyard League', short: 'BL', colors: { gold } }, short_name: 'BL', sport: 'nhl', kind: 'fantasy', slug, status: 'setup' }, league: rules(more), league_players: PLAYERS });
