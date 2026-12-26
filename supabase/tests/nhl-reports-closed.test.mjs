// The NHL closed its statistics reports in December 2026: every one now answers 400 with a message like the ones below.
// These run the real functions against that answer and check that each job still does what it can, that no figure without
// a source is written or shown as a zero, and that a good number is never replaced by a poorer one.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { json, load } from './lib/edge.mjs';

console.error = () => {};   // the functions report every source that fails; the checks below read their answers instead

// ── a small league with the shape of the real one
const CLUBS = ['ANA','BOS','BUF','CAR','CBJ','CGY','CHI','COL','DAL','DET','EDM','FLA','LAK','MIN','MTL','NJD','NSH','NYI','NYR','OTT','PHI','PIT','SEA','SJS','STL','TBL','TOR','UTA','VAN','VGK','WPG','WSH'];
const NOW = 20262027, LAST = 20252026, GAMES = 30, SK = 20;
const idOf = (club, i) => 8470000 + club * 100 + i;
const names = (id) => ({ firstName: { default: 'Player' }, lastName: { default: `No${id}` } });
const posOf = (i) => (i >= SK ? 'G' : i % 3 === 0 ? 'D' : i % 3 === 1 ? 'C' : 'L');
const DB_POS = { C: 'C', L: 'LW', D: 'D', G: 'G' };
const OUT = idOf(0, 5);   // the first club's sixth man: off the roster in one test, back on it in another
const roster = (c, without = []) => { const all = Array.from({ length: SK + 2 }, (_, i) => ({ id: idOf(c, i), ...names(idOf(c, i)), positionCode: posOf(i), birthDate: '1998-05-05', shootsCatches: 'L', headshot: 'h', sweaterNumber: i + 1 })).filter((p) => !without.includes(p.id));
  return { forwards: all.filter((p) => 'CL'.includes(p.positionCode)), defensemen: all.filter((p) => p.positionCode === 'D'), goalies: all.filter((p) => p.positionCode === 'G') }; };
const clubPage = (c, season) => { const gp = season === NOW ? GAMES : 78;
  return { season: String(season), gameType: 2,
    skaters: Array.from({ length: SK }, (_, i) => ({ playerId: idOf(c, i), ...names(idOf(c, i)), headshot: 'h', positionCode: posOf(i), gamesPlayed: gp, goals: 5 + i, assists: 10, points: 15 + i, plusMinus: 1, penaltyMinutes: 10, powerPlayGoals: 2, shorthandedGoals: 0, gameWinningGoals: 1, shots: gp * 2, shootingPctg: 0.1, avgTimeOnIcePerGame: 1000, faceoffWinPctg: 0.5 })),
    goalies: [0, 1].map((i) => ({ playerId: idOf(c, SK + i), ...names(idOf(c, SK + i)), headshot: 'h', gamesPlayed: gp / 2, gamesStarted: gp / 2, wins: 8, losses: 6, overtimeLosses: 1, goalsAgainst: gp + c, shotsAgainst: gp * 14, saves: gp * 13 - c, savePercentage: 0.9, goalsAgainstAverage: 2.5, shutouts: 1, timeOnIce: gp * 1800 })) }; };
const table = (season) => ({ standings: CLUBS.map((a, i) => ({ teamAbbrev: { default: a }, teamName: { default: `Club ${a}` }, teamCommonName: { default: a }, placeName: { default: 'The' }, conferenceAbbrev: i < 16 ? 'E' : 'W', divisionAbbrev: 'P', divisionName: 'Pacific', seasonId: season,
  gamesPlayed: season === NOW ? GAMES : 82, wins: 16, losses: 10, otLosses: 4, points: 36 + i, pointPctg: 0.5 + i / 100, goalFor: 90 + i, goalAgainst: 90, regulationWins: 12, shootoutWins: 1, goalDifferential: i, divisionSequence: 1, conferenceSequence: 1, leagueSequence: 32 - i, wildcardSequence: 0, l10Wins: 5, l10Losses: 4, l10OtLosses: 1, homeWins: 8, homeLosses: 5, homeOtLosses: 2, roadWins: 8, roadLosses: 5, roadOtLosses: 2, streakCode: 'W', streakCount: 1 })) });
const REFUSED = { report: 'Unsupported request (SEASON)', team: 'Unsupported request (TEAM)', player: 'Unsupported request (GAME_OR_PLAYER_ID)' };
const asked = [];
// the feeds as they answer today: the reports refused, the rest as before. `down` names what else is failing.
const feed = (o = {}) => (url) => {
  const u = new URL(url), p = decodeURIComponent(u.pathname + u.search);
  asked.push(url);
  if (o.down?.some((d) => p.includes(d))) return json({ error: 'down' }, 503);
  if (u.host === 'api.nhle.com') {
    const path = u.pathname.replace('/stats/rest/en/', '');
    if (path === 'team') return json({ data: CLUBS.map((a, i) => ({ id: i + 1, franchiseId: i + 1, triCode: a, fullName: `Club ${a}` })), total: 32 });
    if (/^(skater|goalie|team)\//.test(path)) return json({ message: /playerId/.test(p) ? REFUSED.player : path.startsWith('team/') ? REFUSED.team : REFUSED.report }, 400);
    return json({ data: [], total: 0 });
  }
  if (u.host === 'records.nhl.com') return json({ data: /\/draft/.test(p) ? [{ playerId: 1, playerName: 'A Pick', draftYear: 2015, roundNumber: 1, overallPickNumber: 1, draftedByTeamId: 11, position: 'C' }]
    : /season-results/.test(p) ? [{ seasonId: LAST, gameTypeId: 2, gamesPlayed: 82, wins: 40, losses: 30, points: 92 }] : [] });
  if (u.host !== 'api-web.nhle.com') return json({}, 404);
  const [, , kind, a, b] = u.pathname.split('/');
  const c = CLUBS.indexOf(a);
  if (kind === 'roster') return json(roster(c, o.offRoster));
  if (kind === 'club-stats') return json(clubPage(c, b === 'now' ? NOW : Number(b)));
  if (kind === 'standings') return json(table(a === 'now' ? NOW : LAST));
  if (kind === 'standings-season') return json({ seasons: [20222023, 20232024, 20242025, LAST].map((id) => ({ id, standingsEnd: `${id % 10000}-04-17` })) });
  if (kind === 'player' && u.pathname.endsWith('landing')) return json({ birthDate: '1998-05-05', seasonTotals: [20232024, 20242025, LAST, NOW].map((season) => ({ season, leagueAbbrev: 'NHL', gameTypeId: 2, teamCommonName: { default: 'Oilers' }, gamesPlayed: season === NOW ? GAMES : 78, goals: 10, assists: 10, points: 20, plusMinus: 1, pim: 4, powerPlayGoals: 2, powerPlayPoints: 5, shorthandedGoals: 0, shorthandedPoints: 0, gameWinningGoals: 1, shots: 150 })) });
  return json({ error: 'no such page' }, 404);
};
const line = (i, goalie) => (goalie ? { gs: 1, w: 1, l: 0, otl: 0, ga: 2, sa: 28, sv: 26, sho: 0 } : { g: i % 4 === 0 ? 1 : 0, a: 1, pts: 1, pm: 0, pim: 0, ppg: 0, ppa: 1, ppp: 1, shg: 0, sha: 0, shp: 0, gwg: 0, sog: 2, hit: 2, blk: 1 });
const lastStats = (goalie) => (goalie ? { gp: 40, gs: 39, w: 20, l: 15, otl: 4, ga: 100, sa: 1100, sv: 1000, sho: 2, fp: 90 } : { gp: 78, g: 20, a: 30, pts: 50, pm: 2, pim: 20, ppg: 5, ppa: 8, ppp: 13, shg: 0, sha: 0, shp: 0, gwg: 3, sog: 180, fow: 300, fol: 310, hit: 120, blk: 50, fp: 100 });
const OFF = 'Not on an NHL roster, so no games are projected until he is.';
function tables() {
  const players = [], player_games = [];
  CLUBS.forEach((club, c) => { for (let i = 0; i < SK + 2; i++) players.push({ id: idOf(c, i), name: `Player No${idOf(c, i)}`, first: 'Player', last_name: `No${idOf(c, i)}`, num: i + 1, shoots: 'L', headshot: 'h', pos: DB_POS[posOf(i)], elig: [DB_POS[posOf(i)]], birth: '1998-05-05', nhl_team: club, status: 'active',
    injury_status: null, injury_list: null, last_stats: lastStats(i >= SK), proj_stats: { g: 1 }, proj_gp: 60, proj_meta: { model: 'sak-2', factors: [], hist: [{ s: '2025-26', gp: 78, fp: 100 }] } }); });
  for (let g = 0; g < 16 * GAMES; g++) for (const c of [(g % 16) * 2, (g % 16) * 2 + 1]) for (let i = 0; i < SK + 1; i++) player_games.push({ game_id: 2026020001 + g, player_id: idOf(c, i), nhl_team: CLUBS[c], date: '2026-12-01', stats: line(i, i >= SK) });
  return { players, player_games, player_history: [], hub_cache: [], league: [{ season: '2026-27', scoring: { skater: { g: 1.5, a: 1, ppp: 0.5, sog: 0.2, hit: 0.1, blk: 0.2 }, goalie: { w: 3, sv: 0.05, ga: -0.5 } } }], league_rules: [] };
}
const saves = [];
const rpc = { admin_key_ok: () => true, today_et: () => '2026-12-26',
  set_projections: ({ p }, t) => { saves.push(p); for (const x of p) { const r = t.players.find((y) => y.id === x.id); Object.assign(r, { proj_stats: x.stats, proj_gp: x.gp, proj_meta: x.meta }); } return p.length; } };
const run = async (name, t, o, query) => { saves.length = 0; asked.length = 0; const f = await load(name, { tables: t, rpc, feed: feed(o), broken: o?.broken }); return { f, ...(await f.call(query, { 'x-admin-key': 'k' })) }; };
const reportsAsked = () => asked.filter((u) => /stats\/rest\/en\/(skater|goalie|team)\//.test(u)).length;

// ── the projections
{
  const t = tables();
  const { status, body } = await run('nhl-sync', t, {}, 'task=projections');
  assert.equal(status, 200, `the projections run with the reports closed (${body.error})`);
  assert.equal(body.projected, CLUBS.length * (SK + 2), 'every player is projected');
  assert.equal(reportsAsked(), 0, 'and the closed reports are not asked for');
  const one = t.players.find((p) => p.id === idOf(3, 1));
  assert.match(one.proj_meta.factors[0].text, new RegExp(`in ${GAMES} games`), 'from all of this season\'s games');
  assert.ok(one.proj_stats.hit > 100 && one.proj_stats.blk > 50, 'hits and blocks come from the seasons that have them, not dragged down by the ones that don\'t');
  assert.ok(one.proj_stats.fow > 100, 'faceoffs from last season, this season\'s being unknown rather than none');
  assert.deepEqual(one.proj_meta.hist.map((h) => h.s), ['2025-26'], 'a season whose points can\'t be totalled any more is left out, not shown too low');
  assert.equal(t.hub_cache.filter((r) => r.key.startsWith('nhl-season:')).length, 3, 'the seasons that are over are kept');
  asked.length = 0;
  await (await load('nhl-sync', { tables: t, rpc, feed: feed() })).call('task=projections', { 'x-admin-key': 'k' });
  assert.equal(asked.length, 0, 'so the next run asks the NHL for nothing');
}
{ // two older seasons can't be read: a projection that knew them stands, one that didn't is brought up to date
  const t = tables();
  const good = t.players.find((p) => p.id === idOf(1, 1)), cut = t.players.find((p) => p.id === idOf(1, 2));
  good.proj_meta.hist = [{ s: '2025-26', gp: 78, fp: 100 }, { s: '2024-25', gp: 80, fp: 120 }];
  cut.proj_meta.hist = [];                      // what a cut-off list left behind: no past, no hits, no blocks
  cut.proj_stats = { g: 9, hit: 0, blk: 0 };
  const before = structuredClone(good);
  const { status, body } = await run('nhl-sync', t, { down: ['standings-season'] }, 'task=projections');
  assert.equal(status, 200);
  assert.deepEqual(good, before, 'a good projection is not replaced by one that has lost a season');
  assert.equal(body.kept, 1);
  assert.equal(body.unread.length, 3, 'and the seasons that couldn\'t be read are named');
  assert.ok(cut.proj_stats.hit > 0 && cut.proj_meta.hist.length === 1, 'a projection made from a cut-off list is put right');
}
{ // our own box scores can't be read: nothing is written over what is there
  const t = tables(), before = structuredClone(t.players);
  const { status } = await run('nhl-sync', t, { broken: new Set(['player_games']) }, 'task=projections');
  assert.equal(status, 500);
  assert.deepEqual(t.players, before);
}

// ── the rosters
{ // a man back on a roster was left projected for nothing, because the projections after the rosters failed
  const t = tables();
  const back = t.players.find((p) => p.id === OUT);
  Object.assign(back, { status: 'active', proj_stats: {}, proj_gp: 0, proj_meta: { model: 'sak-2', factors: [{ tone: 'bad', text: OFF }], hist: [{ s: '2025-26', gp: 78, fp: 100 }] } });
  const { status } = await run('nhl-sync', t, {}, 'task=players');
  assert.equal(status, 200);
  assert.ok(back.proj_gp > 40, `a man already back is projected again on the next run (${back.proj_gp} games)`);
  assert.ok(!back.proj_meta.factors.some((f) => f.text === OFF), 'and no longer said to be off the rosters');
}
{ // the projections fail: the roster change is saved and the run says so rather than failing
  const t = tables();
  const back = t.players.find((p) => p.id === OUT);
  back.status = 'unrostered';
  // the box scores answer for the roster's own check and fail for the projections: last season's lines are what is missing
  for (const p of t.players) p.last_stats = null;
  const { status, body } = await run('nhl-sync', t, { down: ['standings-season'] }, 'task=players');
  assert.equal(status, 200, `trouble with the projections doesn't fail the rosters (${body.error})`);
  assert.equal(back.status, 'active');
  assert.match(String(body.reprojected), /leaving the projections as they are/);
  assert.equal(saves.length, 0);
}

// ── the player card
{
  const t = tables(), id = idOf(10, 1);
  t.player_history = [{ player_id: id, bio: { number: 9 }, fetched_at: '2026-12-10T00:00:00Z', seasons: [{ season: 20242025, team: 'EDM', gp: 78, g: 10, a: 10, pts: 20, pm: 1, pim: 4, ppg: 2, ppa: 3, ppp: 5, shg: 0, sha: 0, shp: 0, gwg: 1, sog: 150, fow: 4, fol: 5, hit: 77, blk: 33 }] }];
  const { status, body } = await run('player-info', t, {}, `id=${id}`);
  assert.equal(status, 200, 'the card has its seasons with the reports closed');
  assert.deepEqual(body.seasons.map((s) => s.season), [NOW, LAST, 20242025], 'every season with all its figures');
  assert.deepEqual([body.seasons[0].gp, body.seasons[0].hit, body.seasons[0].blk], [GAMES, GAMES * 2, GAMES], 'this season from our own box scores');
  assert.equal(body.seasons[0].fow, '–', 'faceoffs we don\'t keep are a dash, not a zero');
  assert.equal(body.seasons[2].hit, 77, 'a season saved in full keeps its hits');
  assert.deepEqual(body.partial.map((s) => [s.season, s.hit, s.ppp]), [[20232024, null, 5]], 'a season with no hits to be had is answered apart, without them');
  assert.ok(body.bio, 'and the biography');
}
{ // the NHL not answering at all: what we have, and the good copy kept
  const t = tables(), id = idOf(10, 1);
  t.player_history = [{ player_id: id, bio: { number: 9 }, fetched_at: '2026-12-10T00:00:00Z', seasons: [{ season: 20242025, gp: 78, hit: 77, blk: 33 }] }];
  const kept = structuredClone(t.player_history);
  const { status, body } = await run('player-info', t, { down: ['/player/'] }, `id=${id}`);
  assert.equal(status, 200);
  assert.deepEqual([body.seasons.length, body.bio.number], [3, 9]);
  assert.deepEqual(t.player_history, kept);
}

// ── the fan zones
const noZeros = (rows, keys, what) => { for (const r of rows) for (const k of keys) assert.ok(r[k] == null, `${what}: ${k} has no source, and is ${r[k]}`); };
{
  const t = tables();
  const { status, body } = await run('nhl-hub', t, {}, 'task=fan&abbrev=EDM');
  assert.equal(status, 200, `a club's fan zone is built with the reports closed (${body.error})`);
  assert.equal(body.reports, false);
  assert.equal(body.league.length, 32);
  const me = body.league.find((x) => x.abbrev === 'EDM');
  assert.deepEqual([me.gp, me.gf, me.ga, me.sf, me.sa], [GAMES, 100 / GAMES, 90 / GAMES, 40, 40], 'the table\'s goals and our box scores\' shots');
  noZeros(body.league, ['pp', 'pk', 'fo', 'sat', 'pdo', 'give60', 'hits60', 'p1gf', 'g5v5f'], 'every club');
  assert.equal(body.leaguePrev.length, 32);
  assert.equal(body.usage[0].hits, GAMES * 2);
  noZeros(body.usage, ['ev', 'pp', 'sat', 'p60', 'career'], 'usage');
  assert.ok(reportsAsked() <= 40, 'one round of asking at most');
  const n = reportsAsked();
  // another club, a moment later: the refusal is remembered
  asked.length = 0;
  const again = await (async () => { const f = await load('nhl-hub', { tables: t, rpc, feed: feed() }); await f.call('task=fan&abbrev=EDM'); await f.call('task=fan&abbrev=TOR'); asked.length = 0; return f.call('task=fan&abbrev=BOS'); })();
  assert.equal(again.status, 200);
  assert.equal(reportsAsked(), 0, `the reports are not asked for again within the hour (${n} the first time)`);
  const moves = body.moves.clubs.EDM;
  assert.equal(moves.goalies.length, 2);
  assert.ok(moves.goalies[0].season.sa > 0 && moves.goalies[0].prior.sa > 0, 'the crease knows this season and the three before');
  assert.ok(body.moves.lgSvp > 0.8 && body.moves.lgSvp !== 0.9, 'the league\'s save percentage is worked out, not the fallback');
}
{
  const t = tables();
  const { body } = await run('nhl-hub', t, {}, 'task=fan-league');
  assert.deepEqual([body.skaters.length, body.defence.length, body.goalies.length], [20, 15, 20], 'the names for the award calls');
}
{
  const t = tables();
  const { status, body } = await run('nhl-hub', t, {}, 'task=fan-office&abbrev=EDM');
  assert.equal(status, 200);
  assert.equal(body.leagueGoalies.length, 64);
  assert.equal(body.club.length, SK);
  assert.ok(body.seasons.length > 64 && Object.keys(body.lgSvp).length === 5);
  noZeros(body.club, ['p60', 'pkAdj', 'ppAdj', 'pkHours', 'fo', 'satRel'], 'the club\'s skaters');
}
{ // the clubs' pages down as well: the last copy stands, marked as old
  const t = tables(), at = new Date(Date.now() - 5 * 86_400_000).toISOString();
  t.hub_cache = [{ key: 'fan-office:EDM', at, body: { abbrev: 'EDM', club: [1], at } }];
  const { status, body } = await run('nhl-hub', t, { down: ['/club-stats/BOS/'] }, 'task=fan-office&abbrev=EDM');
  assert.equal(status, 200);
  assert.deepEqual([body.club, body.at, body.stale], [[1], at, true]);
  assert.equal(t.hub_cache.find((r) => r.key === 'fan-office:EDM').at, at, 'and is not overwritten by an empty one');
}
{
  const t = tables();
  const { body } = await run('nhl-hub', t, {}, 'task=fan-history&abbrev=EDM');
  assert.equal(body.seasons.length, 1, 'the record books still answer');
  assert.deepEqual(body.firsts, [], 'a pick whose career can\'t be read is left out, not shown as a man with no NHL games');
}
// ── the list of players a season starts from
{
  const root = new URL('../../', import.meta.url), files = () => execFileSync('git', ['status', '--porcelain', 'data', 'supabase/seed'], { cwd: root, encoding: 'utf8' });
  const before = files();
  const stub = `globalThis.fetch = async (u) => (String(u).includes('/roster/') ? Response.json({ forwards: [], defensemen: [], goalies: [] }) : Response.json({ message: '${REFUSED.report}' }, { status: 400 }));`;
  const r = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(stub)}`, 'scripts/build-players.mjs'], { cwd: root, encoding: 'utf8', timeout: 10_000 });
  assert.equal(r.status, 1, 'the script stops at the refusal instead of trying again');
  assert.match(r.stderr, /The NHL has closed its statistics reports/);
  assert.equal(files(), before, 'and writes nothing');
}
// ── a season on the card, as the site draws it
{
  const { careerCell, careerGaps, careerPoints, careerRows } = await import('../../src/lib/career.ts');
  const w = { g: 2, hit: 0.5, blk: 0 }, rows = careerRows({ seasons: [{ season: 20252026, g: 10, hit: 4, fow: '–' }], partial: [{ season: 20262027, g: 5, hit: null, blk: null }] });
  assert.deepEqual(rows.map((r) => r.season), [20262027, 20252026]);
  assert.deepEqual(rows.map((r) => careerPoints(r, w)), [null, 22], 'no total for a season missing a figure the league scores');
  assert.equal(careerPoints(rows[0], { g: 2, blk: 0 }), 10, 'a league that doesn\'t score hits has one');
  assert.deepEqual([careerCell(null), careerCell('–'), careerCell(0), careerCell(undefined)], ['–', '–', '0', '0']);
  assert.ok(careerGaps(rows, ['hit']));
}
console.log('nhl reports closed: every job does what it can ok');
