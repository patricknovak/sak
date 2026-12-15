-- The winter's first two pools, end to end on test data (1 December 2026): the NFL playoff bracket (migrations 185 and
-- 187: the NFL's playoffs as best-of-1 series through sport_ingest, the bracket from the divisional round) and Super Bowl
-- squares (migrations 167, 200, 216 to 219: drawn and paid by sport_ingest, the quarters from fixture_periods).
--
-- A fake 14-team postseason, shaped as espnPlayoffPayload (supabase/functions/_shared/soccer.ts) shapes ESPN's pages,
-- is fed round by round on a clock: every kickoff is t0 + its offset - the clock, so moving the clock forward and feeding
-- again is time passing. Pools are opened, joined and played the way the site does it (pool_start, pool_start_games,
-- pool_share_link and accept_invite, pool_game_pick, pool_squares_claim, pool_scoreboard, pool_delete). Run after flow.sql
-- on the database run.sh builds; every section ends signed out.
\set QUIET on
\set ON_ERROR_STOP on

create or replace function pg_temp.expect(label text, ok boolean) returns void language plpgsql as
$$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', label; end if; end $$;
create or replace function pg_temp.raises(label text, sql text, msg text) returns void language plpgsql as
$$ begin
  begin execute sql; exception when others then
    if sqlerrm ilike '%' || msg || '%' then return; end if;
    raise exception 'FAILED: % (raised "%" instead)', label, sqlerrm;
  end;
  raise exception 'FAILED: % (no error)', label;
end $$;

-- ───────────── the postseason ─────────────
-- seven seeds a conference: AFC 1001-1007, NFC 2001-2007 (ESPN's ids are numbers; these are made up)
create temp table w_teams (ext text primary key, conf text, seed int, name text, short text);
insert into w_teams select (case c when 'AFC' then 1000 else 2000 end + s)::text, c, s,
  format('%s Seed %s Test', c, s), left(c, 1) || 'S' || s
from unnest(array['AFC', 'NFC']) c, generate_series(1, 7) s;

-- the 13 slots, each with its days after t0; a side is null until "ESPN" names it. Wild card 2v7, 3v6, 4v5 a conference
-- (the NFC's first game before the AFC's, as ESPN lists a Saturday), the divisional round a week on, the conference
-- championships (the NFC's first in the day), the Super Bowl two weeks after them.
create temp table w_games (id int primary key, round int, conf text, off interval, home text, away text,
  state text not null default 'scheduled', hs int, aws int, periods jsonb not null default '[]');
insert into w_games (id, round, conf, off, home, away) values
  (102, 1, 'NFC', '10 days 18 hours', '2002', '2007'),
  (101, 1, 'AFC', '10 days 22 hours', '1002', '1007'),
  (103, 1, 'AFC', '11 days 13 hours', '1003', '1006'),
  (104, 1, 'NFC', '11 days 16 hours', '2003', '2006'),
  (105, 1, 'NFC', '11 days 20 hours', '2004', '2005'),
  (106, 1, 'AFC', '12 days 20 hours', '1004', '1005'),
  (201, 2, 'AFC', '17 days 16 hours', null, null),
  (202, 2, 'AFC', '17 days 20 hours', null, null),
  (203, 2, 'NFC', '18 days 13 hours', null, null),
  (204, 2, 'NFC', '18 days 16 hours', null, null),
  (301, 3, 'NFC', '25 days 15 hours', null, null),
  (302, 3, 'AFC', '25 days 18 hours', null, null),
  (401, 4, null, '39 days 23 hours', null, null);
select set_config('w.t0', now()::text, false), set_config('w.clock', '0 days', false);

create or replace function pg_temp.ko(o interval) returns timestamptz language sql stable as
$$ select current_setting('w.t0')::timestamptz + o - current_setting('w.clock')::interval $$;

-- what espnPlayoffPayload sends for the slots as they stand: every slot a best-of-1 series ('P' + ESPN's id), each
-- round's AFC games before its NFC games, a game (with its quarters) once both teams are named
create or replace function pg_temp.w_payload() returns jsonb language sql stable as $$
  select jsonb_build_object(
    'clubs', (select jsonb_agg(jsonb_build_object('ext_id', t.ext, 'name', t.name, 'short', t.short, 'logo', null) order by t.ext)
              from w_teams t where t.ext in (select home from w_games union select away from w_games)),
    'series', (select jsonb_agg(jsonb_build_object('ext_id', 'P' || g.id, 'round', g.round,
                 'label', case g.round when 1 then g.conf || ' Wild Card' when 2 then g.conf || ' Divisional' when 3 then g.conf || ' Championship' else 'Super Bowl LXI' end,
                 'short', case when g.round = 4 then 'SB' else g.conf || ' ' || (array['WC', 'DIV', 'CC'])[g.round] end,
                 'best_of', 1, 'high', g.home, 'low', g.away, 'starts_at', pg_temp.ko(g.off),
                 'tbd', g.home is null or g.away is null,
                 'sort', g.sort) order by g.round, g.id)
               from (select w.*, row_number() over (partition by w.round order by w.conf = 'NFC', pg_temp.ko(w.off)) sort from w_games w) g),
    'fixtures', coalesce((select jsonb_agg(jsonb_build_object('ext_id', 'P' || g.id, 'series', 'P' || g.id, 'game_no', 1, 'kickoff', pg_temp.ko(g.off),
                   'state', g.state, 'status', case g.state when 'final' then 'FT' when 'live' then 'LIVE' else 'NS' end,
                   'home', g.home, 'away', g.away, 'home_score', g.hs, 'away_score', g.aws, 'venue', null, 'periods', g.periods) order by g.id)
                 from w_games g where g.home is not null and g.away is not null), '[]'))
$$;
create or replace function pg_temp.w_feed() returns jsonb language sql as $$ select sport_ingest('nfl-post-2026', pg_temp.w_payload()) $$;
-- the clock moves to t0 + d days and the feed runs
create or replace function pg_temp.w_at(d numeric) returns jsonb language sql as
$$ select set_config('w.clock', (d || ' days')::text, false); select pg_temp.w_feed() $$;
-- a game final (home, away), its quarters the score in four even-ish pieces
create or replace function pg_temp.w_final(p_id int, h int, a int) returns void language sql as $$
  update w_games set state = 'final', hs = h, aws = a,
    periods = jsonb_build_array(jsonb_build_object('n', 1, 'home', h / 4, 'away', a / 4), jsonb_build_object('n', 2, 'home', h / 4, 'away', a / 4),
      jsonb_build_object('n', 3, 'home', h / 4, 'away', a / 4), jsonb_build_object('n', 4, 'home', h - 3 * (h / 4), 'away', a - 3 * (a / 4)))
  where id = p_id
$$;
create or replace function pg_temp.club(ext text) returns bigint language sql stable as
$$ select id from clubs where sport = 'nfl' and provider = 'espn' and ext_id = ext $$;
create or replace function pg_temp.ser(p_id int) returns bigint language sql stable as
$$ select id from series where provider = 'espn' and ext_id = 'P' || p_id $$;
create or replace function pg_temp.ev() returns jsonb language sql stable as
$$ select e from jsonb_array_elements(pool_event_list()) e where e->>'competition' = 'nfl-post-2026' $$;

-- accounts for the hosts and the members
insert into auth.users (id, email) select ('00000000-0000-0000-0000-0000000aa0' || x)::uuid, 'winter-' || x || '@example.com'
from unnest(array['a1', 'b1', 'c1', '02', '03', '04', '05', '06']) x;
create or replace function pg_temp.uid(x text) returns text language sql immutable as $$ select '00000000-0000-0000-0000-0000000aa0' || x $$;
-- signed in as one of them, in one pool (app.league_id, as the site's x-league header and the active pool do)
create or replace function pg_temp.as_(x text, lg int) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.uid(x), false), set_config('app.league_id', coalesce(lg::text, ''), false)
$$;
create or replace function pg_temp.seat(x text, lg int) returns int language sql stable as
$$ select id from teams where league_id = lg and user_id = pg_temp.uid(x)::uuid $$;
-- the scoreboard's row for a member in one game
create or replace function pg_temp.row_of(board jsonb, game bigint, team int) returns jsonb language sql immutable as $$
  select r from jsonb_array_elements(board->'games') g, jsonb_array_elements(g->'rows') r
  where g->>'key' = 'game:' || game and (r->>'team_id')::int = team
$$;

-- ───────────── the field is set (t0): wild card weekend named, the later slots empty ─────────────
reset role;
select pg_temp.w_feed();
select pg_temp.expect('all 13 slots are series, the empty ones too', (select count(*) from series where competition = 'nfl-post-2026') = 13
  and (select count(*) from series where competition = 'nfl-post-2026' and high_club is null and low_club is null) = 7
  and (select count(*) from fixtures where competition = 'nfl-post-2026') = 6);
select pg_temp.expect('the rounds halve from the divisional round to the Super Bowl',
  (select array_agg(n order by round) from (select round, count(*) n from series where competition = 'nfl-post-2026' group by round) x) = array[6, 4, 2, 1]::bigint[]);
select pg_temp.expect('the tree sends each conference''s divisional winners to its own championship, and both to the Super Bowl',
  (select bool_and(t.next_id = pg_temp.ser(302)) from _bracket_tree('nfl-post-2026', 2) t where t.series_id in (pg_temp.ser(201), pg_temp.ser(202)))
  and (select bool_and(t.next_id = pg_temp.ser(301)) from _bracket_tree('nfl-post-2026', 2) t where t.series_id in (pg_temp.ser(203), pg_temp.ser(204)))
  and (select bool_and(t.next_id = pg_temp.ser(401)) from _bracket_tree('nfl-post-2026', 2) t where t.round = 3)
  and (select next_id is null from _bracket_tree('nfl-post-2026', 2) t where t.series_id = pg_temp.ser(401)));
select pg_temp.expect('the wild card round can''t start a bracket (the NFL reseeds after it), nor can the divisional round with its teams unknown',
  not _bracket_ok('nfl-post-2026', 1) and not _bracket_ok('nfl-post-2026', 2));
select pg_temp.expect('the start page offers the playoffs from the wild card round, Pick the series and Rank the teams, no bracket yet',
  (select (e->>'open_round')::int = 1 and e->'kinds' ? 'series' and e->'kinds' ? 'rank' and not e->'kinds' ? 'bracket' from pg_temp.ev() e));
select pg_temp.expect('and a grid on the Super Bowl before its matchup is known, the event''s last slot first',
  (select (e->'grids'->0->>'id')::bigint = pg_temp.ser(401) and e->'grids'->0->>'high' is null and (e->'grids'->0->>'tbd')::boolean from pg_temp.ev() e)
  and (select jsonb_array_length(e->'grids') = 13 from pg_temp.ev() e));

-- Pool A ("Barn Winter") opens now, the way the start page does: the pool, then its games. Its host ticks Super Bowl
-- squares; the bracket isn't on offer, and asking for it says why.
select pg_temp.as_('a1', null);
set role authenticated;
select (pool_start('Barn Winter', '#38bdf8')->>'id')::int as pa \gset
select pg_temp.as_('a1', :pa);
select pg_temp.raises('a bracket from the wild card round is refused', format('select pool_start_games(%s, %L)', :pa,
  jsonb_build_array(jsonb_build_object('kind', 'bracket', 'competition', 'nfl-post-2026', 'rules', '{}'::jsonb))), 'don''t make a bracket');
select pg_temp.raises('a football grid never pays by the inning (the site''s default for baseball)', format('select pool_start_games(%s, %L)', :pa,
  jsonb_build_array(jsonb_build_object('kind', 'squares', 'competition', 'nfl-post-2026', 'rules',
    jsonb_build_object('size', 10, 'cost', 10, 'cap', 0, 'pays', 'innings', 'digits', 'once', 'series', pg_temp.ser(401))))), 'every quarter');
select (pool_start_games(:pa, jsonb_build_array(jsonb_build_object('kind', 'squares', 'competition', 'nfl-post-2026', 'rules',
  jsonb_build_object('size', 10, 'cost', 10, 'cap', 0, 'pays', 'quarters', 'digits', 'once', 'series', pg_temp.ser(401)))))->>0)::bigint as sqa \gset
select pg_temp.expect('the grid is on the Super Bowl, paid by the quarter: 20, 20, 20 and 40 on the final',
  (select rules->'points' = '[1, 2, 3, 0]'::jsonb and rules->'weights' = '[20, 20, 20, 40]'::jsonb and status = 'open' and draw is null
   from pool_games where id = :sqa));
select pool_share_link() as acode \gset
reset role;

-- the members come in on the pool's link
select pg_temp.as_('02', null);
set role authenticated;
select pg_temp.expect('a friend joins Barn Winter on its link', accept_invite(:'acode') = :pa);
reset role;
select pg_temp.as_('05', null);
set role authenticated;
select accept_invite(:'acode');
reset role;
-- seven squares of a hundred, so the grid is drawn at kickoff, not when it's full
select pg_temp.as_('a1', :pa);
set role authenticated;
select pool_squares_claim(:sqa, array['sq:0:0', 'sq:0:1']);
reset role;
select pg_temp.as_('02', :pa);
set role authenticated;
select pool_squares_claim(:sqa, array['sq:5:5', 'sq:5:6', 'sq:7:7']);
select pg_temp.raises('a square has one owner', format('select pool_squares_claim(%s, array[%L])', :sqa, 'sq:0:0'), 'already');
reset role;
select pg_temp.as_('05', :pa);
set role authenticated;
select pool_squares_claim(:sqa, array['sq:9:0', 'sq:2:8']);
reset role;
select pg_temp.expect('seventy coins in the grid, each member charged for theirs',
  (select count(*) from pool_picks where game_id = :sqa and thing like 'sq:%') = 7
  and (select balance from coin_balances where team_id = pg_temp.seat('02', :pa)) = 970
  and (select balance from coin_balances where team_id = pg_temp.seat('a1', :pa)) = 980);
select set_config('request.jwt.claim.sub', '', false), set_config('app.league_id', '', false);

-- ───────────── Pool D ("Wild Card Club"): the bracket from wild card weekend, reseeded (migration 375) ─────────────
-- soccer-sync sends the fourteen seeded teams with the standings' seeds; until all fourteen are known, nothing is kept
insert into auth.users (id, email) select ('00000000-0000-0000-0000-0000000aa0' || x)::uuid, 'winter-' || x || '@example.com'
from unnest(array['d1', '07', '08']) x;
-- flow.sql seats a few teams by id; a fourth pool's seats start past them
select setval(pg_get_serial_sequence('public.teams', 'id'), (select max(id) from teams));
select sport_ingest('nfl-post-2026', jsonb_build_object('clubs', (select jsonb_agg(jsonb_build_object('ext_id', t.ext, 'name', t.name, 'short', t.short)) from w_teams t)));
create or replace function pg_temp.w_seeds(swap boolean default false) returns jsonb language sql as $$
  select nfl_seeds_set('nfl-post-2026', (select jsonb_agg(jsonb_build_object('club', t.ext, 'conf', t.conf,
    'seed', case when swap and t.ext = '2001' then 2 when swap and t.ext = '2002' then 1 else t.seed end)) from w_teams t))
$$;
select pg_temp.expect('the seeds aren''t kept until the whole field is in',
  nfl_seeds_set('nfl-post-2026', (select jsonb_agg(jsonb_build_object('club', t.ext, 'conf', t.conf, 'seed', t.seed)) from w_teams t where t.seed < 7)) is null
  and (select not coalesce(detail ? 'seeds', false) from competitions where id = 'nfl-post-2026'));
select pg_temp.expect('nor a field with a seed twice', nfl_seeds_set('nfl-post-2026', (select jsonb_agg(jsonb_build_object('club', t.ext, 'conf', t.conf,
  'seed', least(t.seed, 6))) from w_teams t)) is null);
-- standings that don't match the games (the NFC's 1 and 2 the wrong way round): kept, but no bracket from them
select pg_temp.w_seeds(true);
select pg_temp.expect('seeds that don''t pair 2 v 7, 3 v 6 and 4 v 5 don''t open the bracket',
  _bracket_reseeds('nfl-post-2026', 1) and not _bracket_ok('nfl-post-2026', 1) and not _bracket_reseeds('nfl-post-2026', 2));
select pg_temp.w_seeds();
select pg_temp.expect('with the right seeds the wild card round makes a bracket', _bracket_ok('nfl-post-2026', 1) and _bracket_reseed_ok('nfl-post-2026', 1)
  and (select count(*) = 14 from _bracket_seeds('nfl-post-2026')));
select pg_temp.expect('and the start page offers it from the wild card round', (select (e->>'open_round')::int = 1 and e->'kinds' ? 'bracket' from pg_temp.ev() e));
select pg_temp.expect('the tree: each conference''s wild card games together, the AFC''s first, on to their own divisional round, championship and Super Bowl',
  (select array_agg(t.series_id order by t.pos) from _bracket_tree('nfl-post-2026', 1) t where t.round = 1)
    = array[pg_temp.ser(101), pg_temp.ser(103), pg_temp.ser(106), pg_temp.ser(102), pg_temp.ser(104), pg_temp.ser(105)]
  and (select bool_and(t.next_id = pg_temp.ser(201)) from _bracket_tree('nfl-post-2026', 1) t where t.series_id in (pg_temp.ser(101), pg_temp.ser(103), pg_temp.ser(106)))
  and (select bool_and(t.next_id = pg_temp.ser(203)) from _bracket_tree('nfl-post-2026', 1) t where t.series_id in (pg_temp.ser(102), pg_temp.ser(104), pg_temp.ser(105)))
  and (select bool_and(t.next_id = pg_temp.ser(302)) from _bracket_tree('nfl-post-2026', 1) t where t.series_id in (pg_temp.ser(201), pg_temp.ser(202)))
  and (select bool_and(t.next_id = pg_temp.ser(301)) from _bracket_tree('nfl-post-2026', 1) t where t.series_id in (pg_temp.ser(203), pg_temp.ser(204)))
  and (select bool_and(t.next_id = pg_temp.ser(401)) from _bracket_tree('nfl-post-2026', 1) t where t.round = 3)
  and (select count(*) = 1 from _bracket_tree('nfl-post-2026', 1) t where t.next_id is null));
select pg_temp.expect('the divisional round''s tree is as it was', (select bool_and(t.next_id = pg_temp.ser(302)) from _bracket_tree('nfl-post-2026', 2) t where t.series_id in (pg_temp.ser(201), pg_temp.ser(202))));

select pg_temp.as_('d1', null);
set role authenticated;
select (pool_start('Wild Card Club', '#34d399')->>'id')::int as pd \gset
select pg_temp.as_('d1', :pd);
select (pool_start_games(:pd, jsonb_build_array(jsonb_build_object('kind', 'bracket', 'competition', 'nfl-post-2026', 'rules', '{}'::jsonb)))->>0)::bigint as bkd \gset
select pool_share_link() as dcode \gset
reset role;
select pg_temp.expect('the bracket starts from the wild card round, Classic 1, 2, 4 and 8, locked at the first wild card kickoff',
  (select rules->>'from_round' = '1' and rules->'points' = '{"1": 1, "2": 2, "3": 4, "4": 8}'::jsonb from pool_games where id = :bkd)
  and _rank_lock(:bkd) = (select starts_at from series where id = pg_temp.ser(102)));
select pg_temp.as_('07', null);
set role authenticated;
select accept_invite(:'dcode');
reset role;
select pg_temp.as_('08', null);
set role authenticated;
select accept_invite(:'dcode');
reset role;

-- a reseeded bracket by seeds: the AFC's three wild card winners (games 101, 103, 106), its two divisional winners (the
-- 1 seed's game first) and champion, the same for the NFC (102, 104, 105), the Super Bowl
create or replace function pg_temp.rb(a1 text, a2 text, a3 text, ad1 text, ad2 text, ac text, n1 text, n2 text, n3 text, nd1 text, nd2 text, nc text, sb text)
returns jsonb language sql stable as $$
  select jsonb_build_object('winners', jsonb_build_object(
    pg_temp.ser(101), pg_temp.club(a1), pg_temp.ser(103), pg_temp.club(a2), pg_temp.ser(106), pg_temp.club(a3),
    pg_temp.ser(201), pg_temp.club(ad1), pg_temp.ser(202), pg_temp.club(ad2), pg_temp.ser(302), pg_temp.club(ac),
    pg_temp.ser(102), pg_temp.club(n1), pg_temp.ser(104), pg_temp.club(n2), pg_temp.ser(105), pg_temp.club(n3),
    pg_temp.ser(203), pg_temp.club(nd1), pg_temp.ser(204), pg_temp.club(nd2), pg_temp.ser(301), pg_temp.club(nc), pg_temp.ser(401), pg_temp.club(sb)))
$$;
-- d1, the host: every favourite. The AFC's 4 is the lowest seed left, so the 1 meets the 4 and the 2 the 3.
select pg_temp.as_('d1', :pd);
set role authenticated;
select pg_temp.expect('the board carries the seeds, each conference''s 1 seed and each game''s conference',
  (select b->'reseed'->'seeds'->>pg_temp.club('1007')::text = '7' and jsonb_array_length(b->'reseed'->'byes') = 2
     and b->'reseed'->'byes'->0->>'conf' = 'AFC' and (b->'reseed'->'byes'->0->'club'->>'id')::bigint = pg_temp.club('1001')
     and b->'series'->0->>'conf' = 'AFC' and (b->'series'->0->>'id')::bigint = pg_temp.ser(101) and jsonb_array_length(b->'series') = 13
   from (select pool_game_board(:bkd)->'bracket' b) x));
select pool_game_pick(:bkd, 'bracket', pg_temp.rb('1002', '1003', '1004', '1001', '1002', '1001', '2002', '2003', '2004', '2001', '2002', '2001', '1001'));
select pool_game_pick(:bkd, 'tiebreak', '{"runs": 47}');
select pg_temp.raises('the 1 seed meets the lowest seed left, not the 2', format('select pool_game_pick(%s, %L, %L)', :bkd, 'bracket',
  pg_temp.rb('1002', '1003', '1004', '1002', '1001', '1001', '2002', '2003', '2004', '2001', '2002', '2001', '1001')), 'picked to win');
select pg_temp.raises('a wild card winner is one of its two teams', format('select pool_game_pick(%s, %L, %L)', :bkd, 'bracket',
  pg_temp.rb('1005', '1003', '1004', '1001', '1002', '1001', '2002', '2003', '2004', '2001', '2002', '2001', '1001')), 'one of the two teams');
select pg_temp.raises('a champion comes from the divisional round', format('select pool_game_pick(%s, %L, %L)', :bkd, 'bracket',
  pg_temp.rb('1002', '1003', '1004', '1001', '1002', '1004', '2002', '2003', '2004', '2001', '2002', '2001', '1001')), 'picked to win');
select pg_temp.raises('every game is picked', format('select pool_game_pick(%s, %L, %L)', :bkd, 'bracket',
  pg_temp.rb('1002', '1003', '1004', '1001', '1002', '1001', '2002', '2003', '2004', '2001', '2002', '2001', '1001') #- array['winners', pg_temp.ser(401)::text]),
  'every game');
reset role;
-- the pool fills itself (migration 394): the host heard each friend take a seat, hears that the pool is thin three days
-- from the lock and again the day before, and the two with no bracket hear the evening before. Each once.
select pg_temp.expect('the host heard both friends join, with the count', (select count(*) = 2 and bool_or(body like '%3 in now%')
  from notifications where team_id = pg_temp.seat('d1', :pd) and body like '🎉 %joined the pool%'));
select pg_temp.expect('a friend hears nothing of another joining', not exists (select 1 from notifications where team_id = pg_temp.seat('07', :pd) and body like '🎉%'));
select pg_temp.w_at(8.0);
select set_config('app.league_id', :'pd', false);
select pg_temp.expect('three days out: nobody is told about the lock yet, the host of a pool of three is told to invite',
  _pool_lock_eve(:pd) = 0 and _pool_fill_nudge(:pd) = 1 and _pool_fill_nudge(:pd) = 0);
select pg_temp.expect('and the bell says when it locks, how many are in, and opens the invite card',
  (select body like '📣 The bracket locks % ET and only three of you are in.%' and link = '/?invite=1'
       from notifications where team_id = pg_temp.seat('d1', :pd) and body like '📣%' order by id desc limit 1));
select pg_temp.w_at(9.9);
select pg_temp.expect('the day before: the two with no bracket hear once, the host who has one doesn''t; the host hears about the room once more',
  _pool_lock_eve(:pd) = 2 and _pool_lock_eve(:pd) = 0 and _pool_fill_nudge(:pd) = 1 and _pool_fill_nudge(:pd) = 0);
select pg_temp.expect('each of those bells rang once, for the right member',
  (select count(*) = 1 from notifications where team_id = pg_temp.seat('07', :pd) and body like '📅 The bracket locks % ET.%' and link = '/picks?g=' || :bkd)
  and not exists (select 1 from notifications where team_id = pg_temp.seat('d1', :pd) and body like '📅%')
  and (select count(*) = 2 from notifications where team_id = pg_temp.seat('d1', :pd) and body like '📣%'));
select pg_temp.expect('another pool''s job doesn''t ring this one', _pool_lock_eve(:pa) = 0 and _pool_fill_nudge(:pa) = 0);
select set_config('app.league_id', '', false);
-- 07 calls it all: the AFC's 6 upsets the 3, so the 1 meets the 6 and the 2 the 4; the NFC's 5 upsets the 4, so the 1
-- meets the 5 and the 2 the 3
select pg_temp.as_('07', :pd);
set role authenticated;
select pool_game_pick(:bkd, 'bracket', pg_temp.rb('1002', '1006', '1004', '1006', '1002', '1002', '2002', '2003', '2005', '2001', '2003', '2001', '1002'));
reset role;
-- 08 sends the AFC's 7 through, so the 1 meets the 7 and the 6 the 4: she has the 6 winning a divisional game, which it
-- will, in the other game
select pg_temp.as_('08', :pd);
set role authenticated;
select pool_game_pick(:bkd, 'bracket', pg_temp.rb('1007', '1006', '1004', '1001', '1006', '1006', '2002', '2003', '2005', '2005', '2002', '2002', '1006'));
reset role;
select pg_temp.expect('a reseeded bracket is kept as the member made it', (select pick->'winners' from pool_picks where game_id = :bkd and thing = 'bracket'
  and team_id = pg_temp.seat('08', :pd)) = pg_temp.rb('1007', '1006', '1004', '1001', '1006', '1006', '2002', '2003', '2005', '2005', '2002', '2002', '1006')->'winners');
select set_config('request.jwt.claim.sub', '', false), set_config('app.league_id', '', false);

-- ───────────── wild card weekend ─────────────
-- Saturday and Sunday's five games are played (one upset a conference: the 6th seed in the AFC, the 5th in the NFC)
select pg_temp.w_final(102, 27, 17), pg_temp.w_final(101, 31, 13), pg_temp.w_final(103, 20, 23), pg_temp.w_final(104, 24, 21), pg_temp.w_final(105, 17, 20);
-- ESPN names what it knows: the top seeds after their bye, and every divisional game whose teams are set (the AFC's 1 v 6
-- and the NFC's two; the AFC's 2 seed waits on Monday's game)
update w_games set home = '1001', away = '1006' where id = 201;
update w_games set home = '1002' where id = 202;
update w_games set home = '2001', away = '2005' where id = 203;
update w_games set home = '2002', away = '2003' where id = 204;
select pg_temp.w_at(11.5);
select pg_temp.expect('a slot named on one side keeps it', (select high_club = pg_temp.club('1002') and low_club is null and state = 'scheduled' from series where id = pg_temp.ser(202)));
select pg_temp.expect('wild card winners from their games', (select winner = pg_temp.club('1006') and state = 'final' from series where id = pg_temp.ser(103))
  and (select winner = pg_temp.club('2005') from series where id = pg_temp.ser(105)) and (select state = 'scheduled' from series where id = pg_temp.ser(106)));
select pg_temp.expect('mid-weekend the start page offers no bracket and no ranking: the wild card round is under way and the divisional round isn''t set',
  (select (e->>'open_round')::int = 1 and e->'kinds' ? 'series' and not e->'kinds' ? 'bracket' and not e->'kinds' ? 'rank' from pg_temp.ev() e));

select pg_temp.as_('d1', :pd);
set role authenticated;
select pool_scoreboard() as sd1 \gset
reset role;
select pg_temp.expect('Wild Card Club after five wild card games: 07 five right, 08 four, d1 three, and what each can still make',
  (pg_temp.row_of(:'sd1', :bkd, pg_temp.seat('07', :pd))->>'score')::int = 5 and (pg_temp.row_of(:'sd1', :bkd, pg_temp.seat('07', :pd))->>'possible')::int = 30 and (pg_temp.row_of(:'sd1', :bkd, pg_temp.seat('08', :pd))->>'score')::int = 4 and (pg_temp.row_of(:'sd1', :bkd, pg_temp.seat('08', :pd))->>'possible')::int = 29 and (pg_temp.row_of(:'sd1', :bkd, pg_temp.seat('d1', :pd))->>'score')::int = 3 and (pg_temp.row_of(:'sd1', :bkd, pg_temp.seat('d1', :pd))->>'possible')::int = 28);
select pg_temp.expect('the chances play the AFC''s divisional round as the wild card winners reseed it (the 1 seed against the 6), and add up to one',
  (select bool_and(winner in (pg_temp.club('1001'), pg_temp.club('1006'))) and count(*) = 40 from _bracket_reseed_runs(:bkd, 40) where sid = pg_temp.ser(201))
  and (select count(*) = 13 * 40 from _bracket_reseed_runs(:bkd, 40))
  and (select abs(sum(chance) - 1) < 0.01 from _bracket_chances(:bkd, 200)));
select pg_temp.as_('08', :pd);
set role authenticated;
select pg_temp.raises('the reseeded bracket locked at the first wild card kickoff', format('select pool_game_pick(%s, %L, %L)', :bkd, 'bracket',
  pg_temp.rb('1002', '1006', '1004', '1006', '1002', '1002', '2002', '2003', '2005', '2001', '2003', '2001', '1002')), 'locked at the first game');
reset role;
select set_config('request.jwt.claim.sub', '', false), set_config('app.league_id', '', false);

-- Pool C ("Couch Crew") opens mid-weekend with a grid; its host tries the bracket from the divisional round and is told
-- to wait
select pg_temp.as_('c1', null);
set role authenticated;
select (pool_start('Couch Crew', '#fb7185')->>'id')::int as pc \gset
select pg_temp.as_('c1', :pc);
select pg_temp.raises('a bracket can''t start before the divisional round is set', $$select pool_game_start('bracket', 'nfl-post-2026', '{"from_round": 2}')$$, 'don''t make a bracket');
select (pool_start_games(:pc, jsonb_build_array(jsonb_build_object('kind', 'squares', 'competition', 'nfl-post-2026', 'rules',
  jsonb_build_object('size', 5, 'cost', 10, 'cap', 0, 'pays', 'quarters', 'digits', 'once', 'series', pg_temp.ser(401)))))->>0)::bigint as sqc \gset
select pool_squares_claim(:sqc, null, 3);
select pool_share_link() as ccode \gset
reset role;
select pg_temp.as_('05', null);
set role authenticated;
select accept_invite(:'ccode');
select pg_temp.as_('05', :pc);
select pool_squares_claim(:sqc, null, 4);
reset role;
select set_config('request.jwt.claim.sub', '', false), set_config('app.league_id', '', false);

-- Monday: the 4 seed beats the 5, and ESPN completes the AFC's other divisional game
select pg_temp.w_final(106, 28, 10);
update w_games set away = '1004' where id = 202;
select pg_temp.w_at(12.6);
select pg_temp.expect('the divisional round is set: four games, all named, none started',
  (select count(*) = 4 and bool_and(high_club is not null and low_club is not null and state = 'scheduled') from series where competition = 'nfl-post-2026' and round = 2)
  and _bracket_ok('nfl-post-2026', 2));
select pg_temp.expect('now the start page offers the bracket from the divisional round, and Rank the teams again',
  (select (e->>'open_round')::int = 2 and e->'kinds' ? 'bracket' and e->'kinds' ? 'rank' and e->'kinds' ? 'series' from pg_temp.ev() e));
select pg_temp.expect('and the wild card games are no longer grids to start', (select not exists (select 1 from jsonb_array_elements(e->'grids') x where (x->>'round')::int = 1) from pg_temp.ev() e));

-- ───────────── Pool B ("Office Winter"), started after the wild card round: bracket and a full 5 by 5 grid ─────────────
select pg_temp.as_('b1', null);
set role authenticated;
select (pool_start('Office Winter', '#f7c548')->>'id')::int as pb \gset
select pg_temp.as_('b1', :pb);
-- what NewPool sends: the bracket (no games bonus: the NFL isn't played in best-of-sevens) and the grid on the Super Bowl
select set_config('w.ids', pool_start_games(:pb, jsonb_build_array(
  jsonb_build_object('kind', 'bracket', 'competition', 'nfl-post-2026', 'rules', '{}'::jsonb),
  jsonb_build_object('kind', 'squares', 'competition', 'nfl-post-2026', 'rules',
    jsonb_build_object('size', 5, 'cost', 20, 'cap', 0, 'pays', 'quarters', 'digits', 'once', 'series', pg_temp.ser(401)))))::text, false);
reset role;
select (current_setting('w.ids')::jsonb->>0)::bigint as bk, (current_setting('w.ids')::jsonb->>1)::bigint as sqb \gset
select pg_temp.expect('the bracket starts from the divisional round, Classic: 1, 2 and 4 points, locked at the first divisional kickoff',
  (select rules->>'from_round' = '2' and rules->'points' = '{"2": 1, "3": 2, "4": 4}'::jsonb and kind = 'bracket' from pool_games where id = :bk)
  and _rank_lock(:bk) = (select starts_at from series where id = pg_temp.ser(201))
  and _rank_lock(:bk) = current_setting('w.t0')::timestamptz + interval '17 days 16 hours' - interval '12.6 days');
select pg_temp.expect('the bracket''s news says it''s open', exists (select 1 from messages where league_id = :pb and body like '🏆 The bracket is open, from the %'));
select pg_temp.as_('b1', :pb);
set role authenticated;
select pool_share_link() as bcode \gset
reset role;
select pg_temp.as_('02', null);
set role authenticated;
select pg_temp.expect('a member of one pool joins another on its link', accept_invite(:'bcode') = :pb);
reset role;
select pg_temp.as_('03', null);
set role authenticated;
select accept_invite(:'bcode');
reset role;
select pg_temp.as_('06', null);
set role authenticated;
select accept_invite(:'bcode');
reset role;

-- the brackets. Ids for the picks: the clubs by seed, the slots by game.
select pg_temp.club('1001') a1, pg_temp.club('1002') a2, pg_temp.club('1004') a4, pg_temp.club('1006') a6,
  pg_temp.club('2001') n1, pg_temp.club('2002') n2, pg_temp.club('2003') n3, pg_temp.club('2005') n5,
  pg_temp.ser(201) d1, pg_temp.ser(202) d2, pg_temp.ser(203) d3, pg_temp.ser(204) d4, pg_temp.ser(302) ca, pg_temp.ser(301) cn, pg_temp.ser(401) sb \gset
create or replace function pg_temp.bracket(d1 bigint, d2 bigint, d3 bigint, d4 bigint, ca bigint, cn bigint, sb bigint) returns jsonb language sql stable as $$
  select jsonb_build_object('winners', jsonb_build_object(pg_temp.ser(201), d1, pg_temp.ser(202), d2, pg_temp.ser(203), d3, pg_temp.ser(204), d4,
    pg_temp.ser(302), ca, pg_temp.ser(301), cn, pg_temp.ser(401), sb))
$$;
-- the host (b1): the favourites, the AFC's 2 seed to win it all
select pg_temp.as_('b1', :pb);
set role authenticated;
select pool_game_pick(:bk, 'bracket', pg_temp.bracket(:a1, :a2, :n1, :n2, :a2, :n1, :a2));
select pool_game_pick(:bk, 'tiebreak', '{"runs": 60}');
select pg_temp.raises('a later round''s winner must come through the bracket', format('select pool_game_pick(%s, %L, %L)', :bk, 'bracket',
  pg_temp.bracket(:a1, :a2, :n1, :n2, :a4, :n1, :a4)), 'only from a series before it');
select pg_temp.raises('a divisional winner is one of its two teams', format('select pool_game_pick(%s, %L, %L)', :bk, 'bracket',
  pg_temp.bracket(:a2, :a2, :n1, :n2, :a2, :n1, :a2)), 'one of the two clubs');
select pg_temp.raises('every game is picked', format('select pool_game_pick(%s, %L, %L)', :bk, 'bracket',
  pg_temp.bracket(:a1, :a2, :n1, :n2, :a2, :n1, :a2) #- array['winners', (:sb)::text]), 'every series');
-- the host's grid squares: ten of twenty-five
select pool_squares_claim(:sqb, null, 10);
reset role;
-- 02: the underdogs, the NFC's 3 seed to win it all; she changes her mind before the lock
select pg_temp.as_('02', :pb);
set role authenticated;
select pool_game_pick(:bk, 'bracket', pg_temp.bracket(:a1, :a4, :n5, :n3, :a1, :n5, :n5));
select pool_game_pick(:bk, 'bracket', pg_temp.bracket(:a6, :a4, :n1, :n3, :a6, :n3, :n3));
select pool_game_pick(:bk, 'tiebreak', '{"runs": 41}');
select pool_squares_claim(:sqb, null, 10);
reset role;
-- 03: every pick wrong
select pg_temp.as_('03', :pb);
set role authenticated;
select pool_game_pick(:bk, 'bracket', pg_temp.bracket(:a1, :a4, :n5, :n2, :a1, :n5, :a1));
reset role;
-- 06: the host's bracket to the letter, a worse tiebreak
select pg_temp.as_('06', :pb);
set role authenticated;
select pool_game_pick(:bk, 'bracket', pg_temp.bracket(:a1, :a2, :n1, :n2, :a2, :n1, :a2));
select pool_game_pick(:bk, 'tiebreak', '{"runs": 150}');
select pg_temp.expect('the last five squares fill the grid and draw its digits before kickoff', (pool_squares_claim(:sqb, null, 5)->>'full')::boolean);
select pg_temp.raises('then it''s closed', format('select pool_squares_claim(%s, null, 1)', :sqb), 'digits are drawn');
reset role;
select pg_temp.expect('the full grid''s draw: a recorded seed, a pot of 500, the AFC side across the top once the matchup is known',
  (select draw->>'why' = 'full' and (draw->>'pot')::int = 500 and (draw->>'squares')::int = 25 and length(draw->>'seed') = 32
     and jsonb_array_length(draw->'sets') = 1 and draw->>'top' is null from pool_games where id = :sqb));

-- before the lock: the scoreboard as the host sees it
select pg_temp.as_('b1', :pb);
set role authenticated;
select pool_scoreboard() as sb0 \gset
reset role;
select pg_temp.expect('before the lock every bracket can still win it all, 12 points', (pg_temp.row_of(:'sb0', :bk, pg_temp.seat('b1', :pb))->>'possible')::int = 12
  and (pg_temp.row_of(:'sb0', :bk, pg_temp.seat('03', :pb))->>'possible')::int = 12 and (pg_temp.row_of(:'sb0', :bk, pg_temp.seat('b1', :pb))->>'score')::int = 0);
select pg_temp.expect('a bracket in shows so, and the grid is on the board beside it', pg_temp.row_of(:'sb0', :bk, pg_temp.seat('03', :pb))->>'line' = 'Bracket in'
  and exists (select 1 from jsonb_array_elements(:'sb0'::jsonb->'games') g where g->>'key' = 'game:' || :sqb));

-- Couch Crew gets its bracket from the host's desk now, and its host fills one in
select pg_temp.as_('c1', :pc);
set role authenticated;
select pool_game_start('bracket', 'nfl-post-2026') as bkc \gset
select pool_game_pick(:bkc, 'bracket', pg_temp.bracket(:a1, :a2, :n1, :n2, :a2, :n1, :a2));
reset role;
select set_config('request.jwt.claim.sub', '', false), set_config('app.league_id', '', false);

-- ───────────── the lock ─────────────
select pg_temp.w_at(17.6);
select pg_temp.as_('02', :pb);
set role authenticated;
select pool_game_pick(:bk, 'bracket', pg_temp.bracket(:a6, :a4, :n1, :n3, :a6, :n3, :n3));
reset role;
update w_games set state = 'live', hs = 7, aws = 3 where id = 201;
select pg_temp.w_at(17.68);
select pg_temp.expect('the first divisional game is under way', (select state = 'live' from series where id = :d1));
select pg_temp.as_('02', :pb);
set role authenticated;
select pg_temp.raises('the bracket locked at the first divisional kickoff', format('select pool_game_pick(%s, %L, %L)', :bk, 'bracket',
  pg_temp.bracket(:a1, :a2, :n1, :n2, :a2, :n1, :a2)), 'locked at the first game');
select pg_temp.raises('and its tiebreaker', format('select pool_game_pick(%s, %L, %L)', :bk, 'tiebreak', '{"runs": 45}'), 'locked with the bracket');
reset role;
-- a member who joins late (04) is on the table, with nothing to fill in
select pg_temp.as_('04', null);
set role authenticated;
select accept_invite(:'bcode');
select pg_temp.as_('04', :pb);
select pg_temp.raises('a late joiner can''t fill in a locked bracket', format('select pool_game_pick(%s, %L, %L)', :bk, 'bracket',
  pg_temp.bracket(:a1, :a2, :n1, :n2, :a2, :n1, :a2)), 'locked at the first game');
select pg_temp.raises('nor claim a square on a full grid', format('select pool_squares_claim(%s, null, 1)', :sqb), 'digits are drawn');
select pool_scoreboard() as sb1 \gset
select pg_temp.expect('the late joiner is on the bracket''s table with nothing to play for',
  pg_temp.row_of(:'sb1', :bk, pg_temp.seat('04', :pb))->>'line' = 'No bracket yet' and (pg_temp.row_of(:'sb1', :bk, pg_temp.seat('04', :pb))->>'possible')::int = 0);
reset role;
select pg_temp.expect('once locked, everyone''s champion shows', (select jsonb_array_length(_bracket_board(:bk, pg_temp.seat('04', :pb))->'champions') = 4));
select set_config('request.jwt.claim.sub', '', false), set_config('app.league_id', '', false);

-- ───────────── the divisional round ─────────────
-- the AFC's 6 seed upsets the 1, the 2 beats the 4, the NFC's 1 beats the 5, and the 3 beats the 2 in overtime
-- (20-20 after four quarters, a field goal and a touchdown in the fifth)
select pg_temp.w_final(201, 17, 24), pg_temp.w_final(202, 30, 20), pg_temp.w_final(203, 35, 14);
update w_games set state = 'final', hs = 20, aws = 26, periods = '[{"n":1,"home":7,"away":3},{"n":2,"home":3,"away":7},{"n":3,"home":7,"away":0},{"n":4,"home":3,"away":10},{"n":5,"home":0,"away":6}]'
where id = 204;
-- ESPN names the championship games, the better seed at home
update w_games set home = '1002', away = '1006' where id = 302;
update w_games set home = '2001', away = '2003' where id = 301;
select pg_temp.w_at(18.9);
select pg_temp.expect('the overtime game goes to the team that won it, with its fifth period kept',
  (select winner = :n3 and state = 'final' from series where id = :d4) and (select count(*) = 5 from fixture_periods p join fixtures f on f.id = p.fixture_id where f.series_id = :d4));
select pg_temp.as_('b1', :pb);
set role authenticated;
select pool_scoreboard() as sb2 \gset
reset role;
-- b1 has the 2 and the NFC's 1 right (1 each), and the AFC's 2, the NFC's 1 and the AFC's 2 still alive (2 + 2 + 4)
select pg_temp.expect('after the divisional round: b1 2 points, 10 still possible',
  (pg_temp.row_of(:'sb2', :bk, pg_temp.seat('b1', :pb))->>'score')::int = 2 and (pg_temp.row_of(:'sb2', :bk, pg_temp.seat('b1', :pb))->>'possible')::int = 10);
-- 02 has three of four, and her AFC 6, NFC 3 and NFC 3 still alive
select pg_temp.expect('02 leads with three right and 11 possible', (pg_temp.row_of(:'sb2', :bk, pg_temp.seat('02', :pb))->>'score')::int = 3
  and (pg_temp.row_of(:'sb2', :bk, pg_temp.seat('02', :pb))->>'possible')::int = 11 and (pg_temp.row_of(:'sb2', :bk, pg_temp.seat('02', :pb))->>'rank')::int = 1);
select pg_temp.expect('03''s bracket is dead: no points, nothing possible', (pg_temp.row_of(:'sb2', :bk, pg_temp.seat('03', :pb))->>'score')::int = 0
  and (pg_temp.row_of(:'sb2', :bk, pg_temp.seat('03', :pb))->>'possible')::int = 0);
select pg_temp.expect('the bracket is still open while games are left', (select status = 'open' from pool_games where id = :bk));

select pg_temp.as_('d1', :pd);
set role authenticated;
select pool_scoreboard() as sd2 \gset
reset role;
-- 08's AFC 6 won a divisional game: not the one she had it in (she had it against the 4), but it counts, 2 points
select pg_temp.expect('Wild Card Club after the divisional round: a reseeded pick is right whichever game its team won',
  (pg_temp.row_of(:'sd2', :bkd, pg_temp.seat('07', :pd))->>'score')::int = 14 and (pg_temp.row_of(:'sd2', :bkd, pg_temp.seat('07', :pd))->>'possible')::int = 30 and (pg_temp.row_of(:'sd2', :bkd, pg_temp.seat('08', :pd))->>'score')::int = 7 and (pg_temp.row_of(:'sd2', :bkd, pg_temp.seat('08', :pd))->>'possible')::int = 19 and (pg_temp.row_of(:'sd2', :bkd, pg_temp.seat('d1', :pd))->>'score')::int = 8 and (pg_temp.row_of(:'sd2', :bkd, pg_temp.seat('d1', :pd))->>'possible')::int = 12);

-- ───────────── the conference championships ─────────────
select pg_temp.w_final(302, 27, 24), pg_temp.w_final(301, 31, 28);
update w_games set home = '1002', away = '2001' where id = 401;
select pg_temp.w_at(26);
select pg_temp.as_('b1', :pb);
set role authenticated;
select pool_scoreboard() as sb3 \gset
reset role;
select pg_temp.expect('after the championships: b1 6 points and 10 possible, 02 3 and nothing more',
  (pg_temp.row_of(:'sb3', :bk, pg_temp.seat('b1', :pb))->>'score')::int = 6 and (pg_temp.row_of(:'sb3', :bk, pg_temp.seat('b1', :pb))->>'possible')::int = 10
  and (pg_temp.row_of(:'sb3', :bk, pg_temp.seat('02', :pb))->>'score')::int = 3 and (pg_temp.row_of(:'sb3', :bk, pg_temp.seat('02', :pb))->>'possible')::int = 3);
select pg_temp.expect('the Super Bowl is named, the AFC''s champion the home side (the top of the grids)',
  (select high_club = :a2 and low_club = :n1 and state = 'scheduled' from series where id = :sb)
  and (select count(*) from fixtures where series_id = :sb) = 1);

select pg_temp.as_('d1', :pd);
set role authenticated;
select pool_scoreboard() as sd3 \gset
reset role;
select pg_temp.expect('Wild Card Club after the championships: only 07 can still win it',
  (pg_temp.row_of(:'sd3', :bkd, pg_temp.seat('07', :pd))->>'score')::int = 22 and (pg_temp.row_of(:'sd3', :bkd, pg_temp.seat('07', :pd))->>'possible')::int = 30 and (pg_temp.row_of(:'sd3', :bkd, pg_temp.seat('08', :pd))->>'score')::int = 7 and (pg_temp.row_of(:'sd3', :bkd, pg_temp.seat('08', :pd))->>'possible')::int = 7 and (pg_temp.row_of(:'sd3', :bkd, pg_temp.seat('d1', :pd))->>'score')::int = 12 and (pg_temp.row_of(:'sd3', :bkd, pg_temp.seat('d1', :pd))->>'possible')::int = 12
  and (select chance = 1 from _bracket_chances(:bkd, 50) where team_id = pg_temp.seat('07', :pd))
  and (select chance = 0 from _bracket_chances(:bkd, 50) where team_id = pg_temp.seat('d1', :pd)));

-- Couch Crew's host deletes the pool before the Super Bowl: its games, picks, squares and coins go with it
select pg_temp.as_('c1', :pc);
set role authenticated;
select pg_temp.raises('the name has to be typed', format('select pool_delete(%s, %L)', :pc, 'couch'), 'exactly');
reset role;
select pg_temp.as_('05', :pc);
set role authenticated;
select pg_temp.raises('only the host deletes it', format('select pool_delete(%s, %L)', :pc, 'Couch Crew'), 'Only the pool''s host');
reset role;
select pg_temp.as_('c1', :pc);
set role authenticated;
select pg_temp.expect('the host deletes Couch Crew', (pool_delete(:pc, 'Couch Crew')->>'deleted')::int = :pc);
reset role;
select pg_temp.expect('nothing of it is left: the pool, its seats, its games, its picks, its coins',
  not exists (select 1 from leagues where id = :pc) and not exists (select 1 from teams where league_id = :pc)
  and not exists (select 1 from pool_games where id in (:sqc, :bkc)) and not exists (select 1 from pool_picks where game_id in (:sqc, :bkc))
  and not exists (select 1 from coin_ledger where league_id = :pc) and not exists (select 1 from league_invites where league_id = :pc));
select pg_temp.expect('a member of the deleted pool lands in another of theirs', (select active_league_id = :pa from accounts where user_id = pg_temp.uid('05')::uuid));
select set_config('request.jwt.claim.sub', '', false), set_config('app.league_id', '', false);

-- ───────────── the Super Bowl ─────────────
-- kickoff: the feed sees it live, and Barn Winter's half-empty grid is drawn
update w_games set state = 'live', hs = 0, aws = 0, periods = '[]' where id = 401;
select pg_temp.w_at(39.97);
select pg_temp.expect('the open grid is drawn at kickoff, the AFC champion across the top',
  (select draw->>'why' = 'kickoff' and (draw->>'pot')::int = 70 and (draw->>'top')::bigint = :a2 and (draw->>'side')::bigint = :n1 from pool_games where id = :sqa)
  and (select (draw->>'top')::bigint = :a2 and (draw->>'side')::bigint = :n1 from pool_games where id = :sqb));
select pg_temp.as_('a1', :pa);
set role authenticated;
select pg_temp.raises('no squares once the digits are drawn', format('select pool_squares_claim(%s, array[%L])', :sqa, 'sq:4:4'), 'digits are drawn');
reset role;

-- the score is written to land where the test wants, from the digits drawn: a quarter on an empty square (it goes to
-- the next square taken, sq:5:5), the half on sq:7:7, the 3rd on the empty sq:9:5 (the next taken wraps round to
-- sq:0:0), and a game level after four quarters whose overtime ends on sq:9:0. Cumulative scores: the smallest number
-- from where the score stands that ends in the digit wanted.
create temp table w_sb as
with d as (select draw->'sets'->0->'top' t, draw->'sets'->0->'side' s from pool_games where id = :sqa),
dig as (select (t->>3)::int t1, (s->>3)::int s1, (t->>7)::int t2, (s->>7)::int s2, (t->>5)::int t3, (s->>9)::int s3, (t->>0)::int tf, (s->>9)::int sf from d)
select * from dig;
create or replace function pg_temp.up(p int, dgt int) returns int language sql immutable as $$ select p + ((dgt - p % 10 + 10) % 10) $$;
alter table w_sb add column q1t int, add column q1s int, add column q2t int, add column q2s int, add column q3t int, add column q3s int, add column reg int, add column fin int;
update w_sb set q1t = t1, q1s = s1;
update w_sb set q2t = pg_temp.up(q1t, t2), q2s = pg_temp.up(q1s, s2);
update w_sb set q3t = pg_temp.up(q2t, t3), q3s = pg_temp.up(q2s, s3);
update w_sb set reg = pg_temp.up(greatest(q3t, q3s), sf);
update w_sb set fin = reg + coalesce(nullif((tf - reg % 10 + 10) % 10, 0), 10);
-- the quarters as ESPN's linescores send them, 1 to 4 and the fifth for overtime
create or replace function pg_temp.sb_periods(n int) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(p order by (p->>'n')::int), '[]') from w_sb, lateral (values
    (jsonb_build_object('n', 1, 'home', q1t, 'away', q1s)), (jsonb_build_object('n', 2, 'home', q2t - q1t, 'away', q2s - q1s)),
    (jsonb_build_object('n', 3, 'home', q3t - q2t, 'away', q3s - q2s)), (jsonb_build_object('n', 4, 'home', reg - q3t, 'away', reg - q3s)),
    (jsonb_build_object('n', 5, 'home', fin - reg, 'away', 0))) v(p) where (p->>'n')::int <= n
$$;
create or replace function pg_temp.sb_live(n int) returns void language sql as $$
  update w_games set state = 'live', periods = pg_temp.sb_periods(n),
    hs = (select sum((p->>'home')::int) from jsonb_array_elements(pg_temp.sb_periods(n)) p),
    aws = (select sum((p->>'away')::int) from jsonb_array_elements(pg_temp.sb_periods(n)) p) where id = 401
$$;
-- a pool's paid squares in order, and a member's coins
create or replace function pg_temp.pays(g bigint) returns table (point int, cell text, paid_cell text, team_id int, coins int, top_runs int, side_runs int)
language sql stable as $$ select point, cell, paid_cell, team_id, coins, top_runs, side_runs from pool_square_pays where game_id = g order by id $$;

-- the 1st quarter in: nothing pays until the 2nd has begun
select pg_temp.sb_live(1);
select pg_temp.w_at(40.0);
select pg_temp.expect('a quarter pays only once the next one has begun', not exists (select 1 from pool_square_pays where game_id in (:sqa, :sqb)));
select pg_temp.sb_live(2);
select pg_temp.w_at(40.02);
select pg_temp.expect('the 1st quarter lands on an empty square: the next square taken (sq:5:5, 02''s) takes 20% of 70',
  (select count(*) = 1 from pool_square_pays where game_id = :sqa)
  and (select cell = 'sq:3:3' and paid_cell = 'sq:5:5' and team_id = pg_temp.seat('02', :pa) and coins = 14 and point = 1 from pg_temp.pays(:sqa)));
select pg_temp.sb_live(3);
select pg_temp.w_at(40.04);
select pg_temp.expect('at the half, 02''s own sq:7:7', (select cell = 'sq:7:7' and paid_cell = 'sq:7:7' and team_id = pg_temp.seat('02', :pa) and coins = 14
  from pg_temp.pays(:sqa) where point = 2));
-- level after four quarters, overtime under way
select pg_temp.sb_live(5);
update w_games set periods = periods #- '{4}', hs = (select reg from w_sb), aws = (select reg from w_sb) where id = 401;
select pg_temp.w_at(40.06);
select pg_temp.expect('the 3rd quarter''s empty sq:9:5 wraps round to the first square taken, a1''s sq:0:0',
  (select cell = 'sq:9:5' and paid_cell = 'sq:0:0' and team_id = pg_temp.seat('a1', :pa) and coins = 14 from pg_temp.pays(:sqa) where point = 3));
select pg_temp.expect('a level game in overtime pays no final and no 4th quarter: there is none', (select count(*) = 3 from pool_square_pays where game_id = :sqa)
  and (select status = 'open' from pool_games where id = :sqa));

-- the final, after overtime
select pg_temp.sb_live(5);
update w_games set state = 'final' where id = 401;
select pg_temp.w_at(40.1);
select pg_temp.expect('the final pays on the score after overtime, not the four quarters: sq:9:0, the rest of the pot',
  (select cell = 'sq:9:0' and paid_cell = 'sq:9:0' and team_id = pg_temp.seat('05', :pa) and coins = 28
     and top_runs = (select fin from w_sb) and side_runs = (select reg from w_sb) from pg_temp.pays(:sqa) where point = 0));
select pg_temp.expect('the series is the AFC champion''s, the bracket''s Super Bowl', (select winner = :a2 and state = 'final' from series where id = :sb));
select pg_temp.expect('Barn Winter''s grid paid all 70 coins, four times, and is done with its winners',
  (select sum(coins) = 70 and count(*) = 4 from pool_square_pays where game_id = :sqa)
  and (select status = 'done' and winners @> array[pg_temp.seat('02', :pa), pg_temp.seat('05', :pa)] and cardinality(winners) = 2 from pool_games where id = :sqa));
select pg_temp.expect('the coins are in the members'' accounts, stamped to their pool',
  (select balance from coin_balances where team_id = pg_temp.seat('02', :pa)) = 970 + 28
  and (select balance from coin_balances where team_id = pg_temp.seat('05', :pa)) = 980 + 28
  and (select balance from coin_balances where team_id = pg_temp.seat('a1', :pa)) = 980 + 14
  and not exists (select 1 from coin_ledger c join teams t on t.id = c.team_id where c.reason like 'Squares:%' and c.league_id <> t.league_id));
select pg_temp.expect('the chat says what hit, in football''s words', exists (select 1 from messages where league_id = :pa and body like '🔲 At the half:%')
  and exists (select 1 from messages where league_id = :pa and body like '🔲 After the 1st quarter:%' and body like '%''s next square takes 14 coins.')
  and exists (select 1 from messages where league_id = :pa and body like '🔲 The final:%'));
-- Office Winter's full grid, checked against the digits independently: the row is where the away side's last digit
-- sits in the side digits, the column the home side's in the top ones, two digits a square on a 5 by 5
create temp table w_expect as
select x.point, format('sq:%s:%s', (array_position(array(select jsonb_array_elements_text(d.draw->'sets'->0->'side'))::int[], x.sr % 10) - 1) / 2,
                                   (array_position(array(select jsonb_array_elements_text(d.draw->'sets'->0->'top'))::int[], x.tr % 10) - 1) / 2) cell,
  x.coins
from pool_games d, w_sb s, lateral (values (1, s.q1t, s.q1s, 100), (2, s.q2t, s.q2s, 100), (3, s.q3t, s.q3s, 100), (0, s.fin, s.reg, 200)) x(point, tr, sr, coins)
where d.id = :sqb;
select pg_temp.expect('Office Winter''s full grid pays 100, 100, 100 and 200 to the owners of the squares the digits name',
  (select count(*) = 4 from pg_temp.pays(:sqb) p join w_expect e on e.point = p.point and e.cell = p.cell and p.paid_cell = p.cell and e.coins = p.coins
     join pool_picks k on k.game_id = :sqb and k.thing = p.cell and k.team_id = p.team_id));

-- the bracket is decided
select pg_temp.as_('b1', :pb);
set role authenticated;
select pool_scoreboard() as sb4 \gset
reset role;
select pg_temp.expect('the bracket''s final table: b1 and 06 10 points, 02 3, 03 and the late joiner 0, nothing more possible',
  (pg_temp.row_of(:'sb4', :bk, pg_temp.seat('b1', :pb))->>'score')::int = 10 and (pg_temp.row_of(:'sb4', :bk, pg_temp.seat('06', :pb))->>'score')::int = 10
  and (pg_temp.row_of(:'sb4', :bk, pg_temp.seat('02', :pb))->>'score')::int = 3 and (pg_temp.row_of(:'sb4', :bk, pg_temp.seat('03', :pb))->>'score')::int = 0
  and (pg_temp.row_of(:'sb4', :bk, pg_temp.seat('04', :pb))->>'score')::int = 0
  and (pg_temp.row_of(:'sb4', :bk, pg_temp.seat('b1', :pb))->>'possible')::int = 10 and (pg_temp.row_of(:'sb4', :bk, pg_temp.seat('02', :pb))->>'possible')::int = 3
  and pg_temp.row_of(:'sb4', :bk, pg_temp.seat('b1', :pb))->>'line' = '5 right');
select pg_temp.expect('the Super Bowl''s total breaks the tie on the table: b1 (60) first, 06 (150) second',
  (pg_temp.row_of(:'sb4', :bk, pg_temp.seat('b1', :pb))->>'rank')::int = 1 and (pg_temp.row_of(:'sb4', :bk, pg_temp.seat('06', :pb))->>'rank')::int = 2);
select pg_temp.expect('and the game is done with the tiebreak''s winner alone, as the table has it',
  (select status = 'done' and winners = array[pg_temp.seat('b1', :pb)] from pool_games where id = :bk)
  and exists (select 1 from messages where league_id = :pb and body like '🏆 The bracket is done: % with 10 points.' and body not like '% and %'));

select pg_temp.as_('d1', :pd);
set role authenticated;
select pool_scoreboard() as sd4 \gset
reset role;
select pg_temp.expect('Wild Card Club is done: 07 called all thirteen games for 30 points',
  (pg_temp.row_of(:'sd4', :bkd, pg_temp.seat('07', :pd))->>'score')::int = 30 and (pg_temp.row_of(:'sd4', :bkd, pg_temp.seat('07', :pd))->>'possible')::int = 30 and pg_temp.row_of(:'sd4', :bkd, pg_temp.seat('07', :pd))->>'line' = '13 right' and (pg_temp.row_of(:'sd4', :bkd, pg_temp.seat('07', :pd))->>'rank')::int = 1
  and (pg_temp.row_of(:'sd4', :bkd, pg_temp.seat('d1', :pd))->>'score')::int = 12 and (pg_temp.row_of(:'sd4', :bkd, pg_temp.seat('d1', :pd))->>'possible')::int = 12 and (pg_temp.row_of(:'sd4', :bkd, pg_temp.seat('08', :pd))->>'score')::int = 7 and (pg_temp.row_of(:'sd4', :bkd, pg_temp.seat('08', :pd))->>'possible')::int = 7
  and (select status = 'done' and winners = array[pg_temp.seat('07', :pd)] from pool_games where id = :bkd)
  and exists (select 1 from messages where league_id = :pd and body like '🏆 The bracket is done: % with 30 points.'));

-- the feed runs again on the same page (as it does every few minutes): nothing pays twice, nothing moves
select (select count(*) from pool_square_pays) n_pays, (select count(*) from coin_ledger) n_coins, (select count(*) from messages) n_msgs,
  (select sum(balance) from coin_balances where team_id in (select id from teams where league_id in (:pa, :pb))) coins_now \gset
select pg_temp.w_feed();
select pg_temp.w_feed();
select pg_temp.expect('feeding the same final again pays nothing twice and posts nothing',
  (select count(*) from pool_square_pays) = :n_pays and (select count(*) from coin_ledger) = :n_coins and (select count(*) from messages) = :n_msgs
  and (select sum(balance) from coin_balances where team_id in (select id from teams where league_id in (:pa, :pb))) = :coins_now);
select pg_temp.as_('b1', :pb);
set role authenticated;
select pg_temp.expect('and the bracket''s table is as it was', pool_scoreboard()->'games' = :'sb4'::jsonb->'games');
reset role;
select pg_temp.as_('d1', :pd);
set role authenticated;
select pg_temp.expect('and the reseeded one''s', pool_scoreboard()->'games' = :'sd4'::jsonb->'games');
reset role;

-- the playoffs are over: off the start page, and the test's competition left as migration 187 made it
select pg_temp.expect('a finished postseason is no longer offered', pg_temp.ev() is null);
select set_config('request.jwt.claim.sub', '', false), set_config('app.league_id', '', false);
select 'winter pools', true;
