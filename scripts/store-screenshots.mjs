// App Store / Google Play screenshots from the built site with a made-up pool (docs/APP-STORE.md §5): Supabase is
// answered here, nothing reaches a real league. Serve dist/ on 4174 first; node scripts/store-screenshots.mjs <folder>.
// iPhone 6.3": 402x874 at 3x = 1206x2622, the size App Store Connect's iPhone slot takes. Made-up films, no real event's name. iPad 13": 1032x1376 at 2x = 2064x2752.
import { chromium } from 'playwright';
const OUT = process.argv[2] || '/tmp/store';
const U = { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'alex@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00.000Z' };
const json = (d) => ({ status: 200, contentType: 'application/json', headers: { 'content-range': Array.isArray(d) ? `0-${Math.max(d.length - 1, 0)}/${d.length}` : '0-0/1', 'access-control-allow-origin': '*' }, body: JSON.stringify(d) });
const now = Date.now(), H = 36e5, D = 864e5;
const iso = (ms) => new Date(now + ms).toISOString();
const T = (id, name, color, emoji, extra = {}) => ({ id, name, abbrev: name.slice(0, 3).toUpperCase(), gm_name: name, login_email: null, user_id: id === 1 ? U.id : 'u' + id, color, emoji, is_commish: id === 1, auto_lineup: false, autodraft: false, keepers_submitted: false, auto_mode: 'off', auto_basis: 'proj', role: 'gm', perms: {}, tv: {}, league_id: 5, ...extra });
const teams = [T(1, 'Alex', '#fb7185', '🎬'), T(2, 'Dana', '#38bdf8', '🍿'), T(3, 'Maya', '#fbbf24', '🎭'), T(4, 'Sam', '#34d399', '🍷'), T(5, 'Priya', '#a78bfa', '🌟'), T(6, 'Leo', '#f97316', '🎟️')];
const mk = (id, title, category, outs, q, closes, rule) => ({ id, league_id: 5, title, rule, category, outcomes: outs.map((l, i) => ({ key: 'abcdef'[i], label: l })), q: Object.fromEntries(q.map((x, i) => ['abcdef'[i], x])), b: 50, max_stake: 100, status: 'open', closes_at: iso(closes), winner_key: null, note: null, created_by: 1, pack: null, sort: id, created_at: iso(-5 * D), resolved_at: null });
const markets = [
  mk(1, 'Which film wins Best Picture?', 'The big one', ['The Long Winter', 'Paper Lanterns', 'Northbound', 'Salt and Sky'], [62, 48, 30, 5], 26 * H, 'Settled by the winner announced on the night.'),
  mk(2, 'Will the ceremony run longer than 3 hours 30 minutes?', 'The night', ['Yes', 'No'], [55, 20], 26 * H, 'Timed from the opening to the end of the Best Picture speech.'),
  mk(3, 'Who falls asleep on the couch first?', 'The family', ['Dad', 'Uncle Rob', 'Grandma', 'Nobody'], [20, 58, 35, 10], 30 * H, 'The host calls it. Eyes closed for a full minute counts.'),
  mk(4, 'How many awards does the Best Picture winner take home?', 'The big one', ['1 or 2', '3 or 4', '5 or 6', '7 or more'], [10, 45, 40, 12], 26 * H, 'Counted from the official list of winners.'),
  mk(5, 'Does the host mention the group chat in the monologue?', 'The night', ['Yes', 'No'], [12, 44], 26 * H, 'Any mention of a group chat counts.'),
];
const positions = [
  { market_id: 1, team_id: 1, outcome: 'b', shares: 96, cost: 40, paid: 0 }, { market_id: 2, team_id: 1, outcome: 'a', shares: 70, cost: 45, paid: 0 }, { market_id: 3, team_id: 1, outcome: 'b', shares: 80, cost: 35, paid: 0 },
  { market_id: 1, team_id: 2, outcome: 'a', shares: 120, cost: 60, paid: 0 }, { market_id: 1, team_id: 3, outcome: 'c', shares: 60, cost: 20, paid: 0 }, { market_id: 4, team_id: 4, outcome: 'b', shares: 80, cost: 40, paid: 0 },
];
const px = (m) => { const ks = Object.keys(m.q), w = ks.map((k) => Math.exp(m.q[k] / m.b)), t = w.reduce((a, x) => a + x, 0); return Object.fromEntries(ks.map((k, i) => [k, w[i] / t])); };
const tr = (id, market, team, outcome, coins, min) => ({ id, league_id: 5, market_id: market, team_id: team, outcome, shares: coins * 1.9, coins, prices: px(markets[market - 1]), created_at: iso(-min * 60e3) });
const trades = [tr(9, 1, 2, 'a', 60, 4), tr(8, 3, 6, 'b', 30, 11), tr(7, 2, 5, 'a', 45, 25), tr(6, 1, 1, 'b', 40, 48), tr(5, 4, 4, 'b', 40, 70), tr(4, 3, 1, 'b', 35, 95), tr(3, 5, 3, 'b', 25, 130), tr(2, 1, 3, 'c', 20, 180)];
const rows = [[2, 1284, 2], [1, 1231, 1], [5, 1167, -1], [4, 1090, 0], [3, 1012, -2], [6, 955, 0]].map(([team_id, score, move], i) => ({ team_id, rank: i + 1, score, possible: null, alive: null, line: null, move }));
const board = { crown: 'questions', games: [{ key: 'questions', kind: 'questions', title: 'Awards Night questions', status: 'open', link: '/questions', members: 6, crown: true, mine: { rank: 2, score: 1231, possible: null, alive: null, line: null, move: 1, behind: 53 }, rows }] };
const leaders = rows.map((r, i) => ({ team_id: r.team_id, coins: r.score - 300 + i * 20, holdings: 300 - i * 20, worth: r.score, calls: 9 - i, hits: 0, trades: 9 - i }));
const M = (id, team, body, min, extra = {}) => ({ id, league_id: 5, channel: 'general', team_id: team, body, kind: 'user', meta: null, reply_to: null, deleted: false, created_at: iso(-min * 60e3), ...extra });
const msgs = [
  M(1, 2, 'Paper Lanterns got eleven nominations. Eleven!', 190), M(2, 3, 'And it still loses Best Picture. Calling it now.', 186), M(3, 1, 'Bold from someone sitting fifth 😄', 180),
  M(4, 5, 'I put 45 on the ceremony running long. Easiest coins of the year.', 120), M(5, 4, 'Who is bringing the snacks Sunday?', 64), M(6, 6, 'Uncle Rob is asleep by the second award. Book it.', 40),
  M(7, 2, 'Watch party is at my place, doors at 4.', 22), M(8, 1, 'Moved up to second. Coming for you, Dana.', 6),
];
const reactions = [{ message_id: 6, team_id: 1, emoji: '😂' }, { message_id: 6, team_id: 2, emoji: '😂' }, { message_id: 8, team_id: 3, emoji: '🔥' }, { message_id: 1, team_id: 4, emoji: '👏' }];
const draft = { ok: true, result: { name: 'Awards Night', note: null, questions: [
  { title: 'Which film wins Best Picture?', outcomes: ['The Long Winter', 'Paper Lanterns', 'Northbound', 'Salt and Sky', 'Another film'], rule: 'Settled by the winner announced on the night.', category: 'The big one', closes_at: iso(80 * D) },
  { title: 'Will the ceremony run longer than 3 hours 30 minutes?', outcomes: ['Yes', 'No'], rule: 'Timed from the opening to the end of the Best Picture speech.', category: 'The night', closes_at: iso(80 * D) },
  { title: 'Who falls asleep on the couch first?', outcomes: ['Dad', 'Uncle Rob', 'Grandma', 'Nobody'], rule: 'The host calls it. Eyes closed for a full minute counts.', category: 'The family', closes_at: null },
  { title: 'How many awards does the Best Picture winner take home?', outcomes: ['1 or 2', '3 or 4', '5 or 6', '7 or more'], rule: 'Counted from the official list of winners.', category: 'The big one', closes_at: iso(80 * D) }] } };

const b = await chromium.launch();
const sizes = { iphone: { viewport: { width: 402, height: 874 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, ipad: { viewport: { width: 1032, height: 1376 }, deviceScaleFactor: 2, hasTouch: true } };
for (const [dev, opt] of Object.entries(sizes)) {
  const ctx = await b.newContext(opt);
  const page = await ctx.newPage();
  const session = { access_token: 'a', refresh_token: 'r', expires_in: 3600, expires_at: Math.floor(now / 1000) + 3600, token_type: 'bearer', user: U };
  await page.addInitScript((s) => { localStorage.setItem('sak-remember', '1'); localStorage.setItem('sak-auth', JSON.stringify(s)); localStorage.setItem('sp_analytics_consent', 'denied'); localStorage.setItem('sp_ads_consent', 'denied'); localStorage.setItem('sp-install-seen', '1'); localStorage.setItem('pool-howto-5', '1'); }, session);
  await ctx.routeWebSocket(/realtime/, (ws) => { ws.onMessage((m) => { try { const j = JSON.parse(m); if (Array.isArray(j)) ws.send(JSON.stringify([j[0], j[1], j[2], 'phx_reply', { status: 'ok', response: {} }])); else ws.send(JSON.stringify({ ...j, event: 'phx_reply', payload: { status: 'ok', response: {} } })); } catch {} }); });
  const seen = new Set();
  await page.route('**/*.supabase.co/**', async (route) => {
    const u = route.request().url();
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    const path = u.split('/v1/')[1]?.split('?')[0]; if (path && !seen.has(path)) seen.add(path);
    if (u.includes('/auth/v1/user')) return route.fulfill(json(U));
    if (u.includes('/auth/v1/')) return route.fulfill(json({}));
    if (u.includes('/functions/v1/garry')) { await new Promise((r) => setTimeout(r, 300)); return route.fulfill(json(draft)); }
    if (u.includes('/functions/v1/')) return route.fulfill(json({}));
    if (u.includes('/rpc/pool_scoreboard')) return route.fulfill(json(board));
    if (u.includes('/rpc/pool_leaders')) return route.fulfill(json(leaders));
    if (u.includes('/rpc/pool_ahead')) return route.fulfill(json({ games: [], locks: [], members: 6 }));
    if (/\/rpc\/(pool_competitions|pool_event_list|pool_games_list|soccer_rounds|my_pools|my_lounges)/.test(u)) return route.fulfill(json([]));
    if (u.includes('/rpc/my_blocks')) return route.fulfill(json([]));
    if (u.includes('/rpc/pool_share_link')) return route.fulfill(json('awards-7f3k'));
    if (u.includes('/rest/v1/rpc/')) return route.fulfill(json(null));
    if (u.includes('/rest/v1/pool_markets')) return route.fulfill(json(markets));
    if (u.includes('/rest/v1/pool_positions')) return route.fulfill(json(positions));
    if (u.includes('/rest/v1/pool_trades')) return route.fulfill(json(trades));
    if (u.includes('/rest/v1/coin_balances')) return route.fulfill(json(u.includes('team_id=eq') ? { balance: 880, escrow: 0, team_id: 1 } : teams.map((t, i) => ({ team_id: t.id, balance: 900 - i * 30, escrow: 0 }))));
    if (u.includes('/rest/v1/chat_reads')) return route.fulfill(json(route.request().method() === 'GET' ? [{ channel: 'general', last_read_id: 8 }] : []));
    if (u.includes('/rest/v1/messages')) return route.fulfill(json(u.includes('order=id.desc') ? [...msgs].reverse() : msgs));
    if (u.includes('/rest/v1/reactions')) return route.fulfill(json(reactions));
    if (u.includes('/rest/v1/teams')) return route.fulfill(json(teams));
    if (u.includes('/rest/v1/leagues')) return route.fulfill(json({ brand: { wordmark: { a: 'AWARDS', b: 'NIGHT' }, colors: { gold: '#fb7185' }, coin: { name: 'Coins', emoji: '🪙' }, tagline: 'Awards night with the family', trophy: 'The Crown', booby: 'The Wooden Spoon', bot: { name: 'Super Pools', emoji: '✨' } }, short_name: 'Awards', sport: 'nhl', kind: 'predict', slug: 'awards' }));
    if (u.includes('/rest/v1/league')) return route.fulfill(json({ league_id: 5, id: 5, name: 'Awards Night', season: '2026', phase: 'season', format: 'season', features: {} }));
    if (u.includes('/rest/v1/draft_state')) return route.fulfill(json({ status: 'idle', pick: 0, round: 0, on_clock: null, deadline: null }));
    return route.fulfill(json([]));
  });
  page.on('pageerror', (e) => console.log('ERR', e.message));
  const shot = async (name) => { await page.waitForTimeout(900); await page.screenshot({ path: `${OUT}/${dev}-${name}.png` }); console.log(dev, name); };
  const go = async (hash) => { await page.goto('http://127.0.0.1:4174/#' + hash); await page.waitForTimeout(1800); };
  await go('/'); await shot('1-home');
  await go('/q/1'); await shot('2-question');
  await go('/leaders'); await shot('3-table');
  await go('/chat'); await shot('4-chat');
  await go('/host');
  await page.getByText(/Have questions written for you/).first().click();
  await page.waitForTimeout(600);
  const ta = page.locator('textarea').first();
  await ta.fill('Awards night with my family, eight of us');
  await page.getByRole('button', { name: /Write my questions/ }).click();
  await page.waitForTimeout(1500);
  await shot('5-written');
  await ctx.close();
}
await b.close();
