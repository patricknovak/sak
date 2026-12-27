// A stand-in for PostgREST for the live room's test (npm run test:live): u1 (team 1) and u2 (team 2) are members of any
// league but 3, u9 of league 3 only; 'forged' is a token the database refuses, 'down' a database that doesn't answer.
// A draft lives in the same state file (draft.test.mjs sets it); rpc/draft_tick makes the pick on the clock once its
// deadline has passed, as the database does.
import http from 'node:http';
import fs from 'node:fs';
const day = process.argv[2];
const S = new URL('./.live-state.json', import.meta.url).pathname;
const init = {
  games: [{ id: 1, date: day, start_utc: new Date(Date.now() - 3600e3).toISOString(), home: 'TOR', away: 'MTL', state: 'LIVE', period: '2', clock: '10:00', home_score: 1, away_score: 0 },
          { id: 2, date: day, start_utc: new Date(Date.now() - 7200e3).toISOString(), home: 'EDM', away: 'CGY', state: 'OFF', period: '3', clock: '00:00', home_score: 4, away_score: 2 }],
  snaps: [{ team_id: 1, player_id: 10, slot: 'C', game_id: 1 }, { team_id: 2, player_id: 20, slot: 'LW', game_id: 1 }, { team_id: 2, player_id: 21, slot: 'BN', game_id: 2 }, { team_id: 1, player_id: 11, slot: 'D', game_id: 2 }],
  pgs: [{ player_id: 10, game_id: 1, fpts: 3, stats: { g: 1, sog: 3 }, nhl_team: 'TOR', updated_at: new Date(Date.now() - 600e3).toISOString() },
        { player_id: 11, game_id: 2, fpts: 2.5, stats: { a: 1, blk: 2 }, nhl_team: 'EDM', updated_at: new Date(Date.now() - 1800e3).toISOString() },
        { player_id: 21, game_id: 2, fpts: 4, stats: { g: 1, a: 1 }, nhl_team: 'EDM', updated_at: null },
        { player_id: 99, game_id: 2, fpts: 1.5, stats: { a: 1 }, nhl_team: 'CGY', updated_at: null }],
};
fs.writeFileSync(S, JSON.stringify(init));
const sub = (auth) => { try { return JSON.parse(Buffer.from(auth.split('.')[1], 'base64url')).sub; } catch { return null; } };
let reads = 0, ticks = 0, autopicks = 0, lineReads = 0;
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const who = sub((req.headers.authorization ?? '').replace('Bearer ', ''));
  const lg = req.headers['x-league'];
  const st = JSON.parse(fs.readFileSync(S, 'utf8'));
  const j = (b, c = 200) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)); };
  if (u.pathname === '/count') return j({ reads, ticks, autopicks, lineReads });
  // the marketing site's playoff page (worker/landing.ts) reads public data with the anon key, which names no one
  if (!who && u.pathname === '/functions/v1/nhl-hub' && u.searchParams.get('task') === 'fan-sport-league') {
    const clubs = [];
    for (const conf of ['AFC', 'NFC']) for (let seed = 1; seed <= 16; seed++)
      clubs.push({ name: `${conf} Team ${seed}`, short: `${conf}${seed}`, conf, seed, w: 17 - seed, l: seed - 1, d: 0, logo: 'https://a.espncdn.com/i/teamlogos/nfl/500/mia.png', note: seed === 1 ? 'Clinched division' : null });
    clubs.push({ name: 'Evil <script>', conf: 'AFC', seed: 17, w: 0, l: 16 });
    return j({ clubs, at: new Date().toISOString() });
  }
  if (!who && u.pathname === '/rest/v1/series' && u.searchParams.get('competition') === 'eq.nfl-post-2026') return j(st.nflSeries ?? []);
  if (!who && u.pathname === '/rest/v1/clubs') return j([{ id: 1, name: 'AFC Team 2', short: 'AFC2' }, { id: 2, name: 'AFC Team 7', short: 'AFC7' }]);
  // a pool's calendar address (calendar.test.mjs): one token is a seat's, every other opens nothing; read
  // with the anon key, which names no one
  // an invite's own page and the reminder made from it (worker/calendar.ts)
  if (u.pathname === '/rest/v1/rpc/invite_preview' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const code = JSON.parse(body || '{}').p_code;
      j(code === 'redzone1' ? { ok: true, reason: null, league_id: 77, league: 'Third Floor; Pool', kind: 'predict', role: 'gm', host: 'Dana', members: 3 }
        : code === 'oldlink1' ? { ok: false, reason: 'revoked', league: 'Third Floor; Pool', kind: 'predict' }
          : code === 'fantasy1' ? { ok: true, reason: null, league_id: 1, league: 'SaK', kind: 'fantasy' } : { ok: false, reason: 'unknown' });
    });
    return;
  }
  if (u.pathname === '/rest/v1/rpc/calendar_feed' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const tokenOk = JSON.parse(body || '{}').p_token === 'ab'.repeat(32);
      j(tokenOk ? { id: 7, name: 'Pod Squad', slug: 'pod-squad',
        locks: [{ game: 3, kind: 'pickem', title: "NFL pick'em", round: 'week 16', at: new Date(Date.now() + 20 * 3600e3).toISOString(), matches: 16 }, { game: 4, kind: 'survivor', title: 'Last one standing', round: 'week 16', at: new Date(Date.now() + 30 * 3600e3).toISOString() }],
        questions: [{ id: 1, title: 'Who wins, Chiefs; or Bills?', closes_at: new Date(Date.now() + 72 * 3600e3).toISOString() }] } : null);
    });
    return;
  }
  // the widget's own address (glance.test.mjs): one token is a fantasy seat's, one a pool seat's, every other nothing
  if (u.pathname === '/rest/v1/rpc/glance_feed' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const tok = JSON.parse(body || '{}').p_token;
      // the database out of reach for a moment: not the same as an address that no longer works
      if (tok === 'dd'.repeat(32)) return j({ message: 'unavailable' }, 503);
      j(tok === 'fa'.repeat(32) ? { kind: 'fantasy', league: 'SaK', color: '#f7c548', table: true, rank: 3, points: 1412.46, teams: 8, next_game: new Date(Date.now() + 3 * 3600e3).toISOString(), out: 2, out_until: new Date(Date.now() + 5 * 3600e3).toISOString() }
        : tok === 'b0'.repeat(32) ? { kind: 'predict', league: 'Pod Squad', slug: 'pod-squad', color: '#fb7185', rank: 2, members: 6, score: 41, unit: 'pts', lock_missing: true,
          lock: { game: 3, kind: 'pickem', title: "NFL pick'em", round: 'week 16', at: new Date(Date.now() + 20 * 3600e3).toISOString() }, closing: { at: new Date(Date.now() + 72 * 3600e3).toISOString(), n: 2 } }
        : null);
    });
    return;
  }
  if (!who || who === 'forged') return j({ message: 'JWT invalid' }, 401);
  if (who === 'down') return j({ message: 'unavailable' }, 503);
  const t = u.pathname.replace('/rest/v1/', '');
  reads++;
  if (t === 'teams') {
    const mem = { u1: [1, lg === '3' ? 0 : Number(lg)], u2: [2, lg === '3' ? 0 : Number(lg)], u9: [90, 3] }[who];
    // x-league is honoured only for a member: anyone else reads their own league
    return j(mem && String(mem[1]) === lg ? [{ id: mem[0], league_id: mem[1] }] : []);
  }
  if (t === 'rpc/draft_tick' && req.method === 'POST') {
    ticks++;
    const d = st.draft;
    if (d && d.state.status === 'live' && Date.parse(d.state.deadline) <= Date.now()) {
      autopicks++;
      const pk = d.picks.find((p) => p.overall === d.state.current_overall);
      Object.assign(pk, { player_id: 100 + pk.overall, picked_at: new Date().toISOString(), auto: true });
      const more = d.picks.some((p) => p.player_id == null);
      Object.assign(d.state, more ? { current_overall: d.state.current_overall + 1, deadline: new Date(Date.now() + d.clock).toISOString() } : { status: 'done', current_overall: null, deadline: null });
      d.state.updated_at = new Date().toISOString();
      fs.writeFileSync(S, JSON.stringify(st));
    }
    return j(null);
  }
  // a prediction pool's table, events, games and clubs (pool.test.mjs sets them)
  if (t === 'rpc/pool_scoreboard') return j(st.pool ? { crown: null, games: [st.pool.table] } : null);
  if (t === 'rpc/pool_competitions') return j(st.pool ? [...st.pool.comps.map((id) => ({ id, format: null })), ...(st.pool.box ? [{ id: st.pool.box, format: 'players' }] : [])] : []);
  if (t === 'fixtures') return j(st.pool ? st.pool.fixtures : []);
  if (t === 'clubs') return j(st.pool ? st.pool.clubs : []);
  if (t === 'draft_state') return j(st.draft ? [st.draft.state] : []);
  if (t === 'draft_picks') return j((st.draft?.picks ?? []).filter((p) => p.player_id != null).sort((a, b) => b.overall - a.overall).slice(0, 12));
  if (t === 'games') return j(st.games);
  if (t === 'lineup_snapshots') return j(st.snaps);
  // the box scores' counter (migration 248): the test moves it with every new line
  if (t === 'stats_gen') return j([{ gen: st.gen ?? 0 }]);
  if (t === 'league_games') { lineReads++; const f = u.searchParams.get('player_id'); const ids = f ? f.slice(4, -1).split(',').map(Number) : null; return j(st.pgs.filter((p) => !ids || ids.includes(p.player_id))); }
  j([], 404);
}).listen(8799, () => console.log('mock on 8799'));
