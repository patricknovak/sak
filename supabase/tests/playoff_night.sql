-- The night the NFL's playoff field is set, rehearsed on a clock (22 December 2026): what espnPlayoffPayload makes of
-- ESPN's own slots (fixtures/playoff-night.json, kept true by playoff-night.test.mjs), fed to the rules as the jobs of
-- migrations 149, 323 and 407 would, from the last Sunday of the season to the divisional round. winter_pools.sql has
-- the rest of the postseason's scoring and squares. Everything here is rolled back. Run from the repository's root.
\set QUIET on
\set ON_ERROR_STOP on
\set night `cat supabase/tests/fixtures/playoff-night.json`
begin;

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

-- a clean postseason and season, and the pages
delete from pool_games where competition in ('nfl', 'nfl-post-2026');
delete from fixtures where competition in ('nfl', 'nfl-post-2026');
delete from series where competition = 'nfl-post-2026';
update competitions set detail = detail - 'seeds' where id = 'nfl-post-2026';
create temp table steps as select key as step, value->'payload' as payload, value->'seeds' as seeds from jsonb_each(:'night'::jsonb);
create temp table last_game (kickoff timestamptz);
insert into last_game values ('2027-01-11T01:20Z');
grant select on steps, last_game to public;

-- the clock says `at`: every time in the pages moves with it, and the feed runs with the step's pages, if one is named
create or replace function pg_temp.shift(at timestamptz, x text) returns timestamptz language sql stable as $$ select x::timestamptz - at + now() $$;
create or replace function pg_temp.pull(p_at timestamptz, p_step text) returns void language plpgsql as $$
declare p jsonb; sd jsonb;
begin
  perform set_config('night.at', p_at::text, false);
  update fixtures f set kickoff = pg_temp.shift(p_at, l.kickoff::text) from last_game l where f.competition = 'nfl';
  select payload, seeds into p, sd from steps where step = p_step;
  p := jsonb_set(p, '{series}', coalesce((select jsonb_agg(x || jsonb_build_object('starts_at', pg_temp.shift(p_at, x->>'starts_at'))) from jsonb_array_elements(p->'series') x), '[]'));
  p := jsonb_set(p, '{fixtures}', coalesce((select jsonb_agg(x || jsonb_build_object('kickoff', pg_temp.shift(p_at, x->>'kickoff'))) from jsonb_array_elements(p->'fixtures') x), '[]'));
  perform sport_ingest('nfl-post-2026', p);
  if jsonb_array_length(sd) > 0 then perform nfl_seeds_set('nfl-post-2026', sd); end if;
end $$;
create or replace function pg_temp.ev() returns jsonb language sql stable as
$$ select e from jsonb_array_elements(pool_event_list()) e where e->>'competition' = 'nfl-post-2026' $$;
create or replace function pg_temp.club(ext text) returns bigint language sql stable as
$$ select id from clubs where sport = 'nfl' and provider = 'espn' and ext_id = ext $$;
create or replace function pg_temp.ser(x text) returns bigint language sql stable as
$$ select id from series where competition = 'nfl-post-2026' and ext_id = x $$;
insert into auth.users (id, email) select ('00000000-0000-0000-0000-0000000bb0' || x)::uuid, 'night-' || x || '@example.com' from unnest(array['a1', '02', '03']) x;
create or replace function pg_temp.as_(x text, lg int) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000bb0' || x, false), set_config('app.league_id', coalesce(lg::text, ''), false)
$$;

-- ───────────── the last Sunday ─────────────
insert into clubs (sport, provider, ext_id, name, short) values ('nfl', 'espn', '9190', 'Night Home', 'NHM'), ('nfl', 'espn', '9191', 'Night Away', 'NAW');
insert into fixtures (sport, competition, provider, ext_id, season, round, gameweek, kickoff, date, home_club, away_club)
select 'nfl', 'nfl', 'espn', 'night-last', season, 'Week 18', 18, now(), current_date, pg_temp.club('9190'), pg_temp.club('9191') from competitions where id = 'nfl-post-2026';

-- a pool opened weeks earlier, a friend already in
select pg_temp.as_('a1', null);
set role authenticated;
select (pool_start('Night Pool', '#38bdf8')->>'id')::int as pn \gset
select pg_temp.as_('a1', :pn);
select pool_share_link() as ncode \gset
reset role;
select pg_temp.as_('02', null);
set role authenticated;
select accept_invite(:'ncode');
reset role;

select pg_temp.pull('2027-01-11T03:15Z', 'sunday');
select pg_temp.expect('the last game under way: nothing to fetch yet', _playoff_field_due() is null);
select pg_temp.pull('2027-01-11T03:25Z', 'sunday');
select pg_temp.expect('two hours after its kickoff the field is watched for', _playoff_field_due() = 'nfl-post-2026');
select pg_temp.pull('2027-01-11T04:35Z', 'partial');
select pg_temp.expect('five of the six games named: no playoffs to start yet, and still watching', pg_temp.ev() is null and _playoff_field_due() = 'nfl-post-2026');
select pg_temp.pull('2027-01-11T04:45Z', 'stale');
select pg_temp.expect('last week''s seeds still in the standings: the playoffs are open without a bracket, and still watching',
  pg_temp.ev() is not null and not (pg_temp.ev()->'kinds' ? 'bracket') and _playoff_field_due() = 'nfl-post-2026');
select pg_temp.pull('2027-01-11T04:55Z', 'night');
select pg_temp.expect('the field set: the bracket is open from wild card weekend, on ESPN''s own slots, with the first game''s lock',
  pg_temp.ev()->'kinds' ? 'bracket' and (pg_temp.ev()->>'open_round')::int = 1 and pg_temp.ev()->'kinds' ? 'sweep'
  and (pg_temp.ev()->>'next_lock')::timestamptz = pg_temp.shift('2027-01-11T04:55Z', '2027-01-16T21:30Z'));
select pg_temp.expect('and nothing more to watch for', _playoff_field_due() is null);
select pg_temp.expect('thirteen series, four of them divisional with each conference''s 1 seed waiting', (select count(*) = 13 from series where competition = 'nfl-post-2026')
  and (select array_agg(high_club order by sort) = array[pg_temp.club('9101'), null, pg_temp.club('9201'), null] from series where competition = 'nfl-post-2026' and round = 2));

-- the pool follows the NFL's weeks and has nothing on its playoffs: the host is told, once, by day, and the friend isn't yet
-- (migration 413)
insert into pool_games (league_id, kind, competition, title, rules) values (:pn, 'pickem', 'nfl', 'NFL pick''em', '{"from_round": 18, "to_round": 18}');
create or replace function pg_temp.bells(who text, like_ text) returns int language sql stable as $$
  select count(*)::int from notifications n join teams t on t.id = n.team_id where t.user_id = ('00000000-0000-0000-0000-0000000bb0' || who)::uuid and n.body like like_ $$;
select pg_temp.as_('a1', :pn);
select pg_temp.expect('nobody is rung at night', _pool_bracket_night(:pn, false) = 0);
select pg_temp.expect('the host hears the bracket is open', _pool_bracket_night(:pn, true) = 1);
select pg_temp.expect('in words, and only the host', pg_temp.bells('a1', '%NFL Playoffs bracket is open%The first game is % ET.') = 1 and pg_temp.bells('02', '%bracket%') = 0);
select pg_temp.expect('once', _pool_bracket_night(:pn, true) = 0);
select pg_temp.pull('2027-01-14T22:00Z', 'night');
select pg_temp.expect('and once more two days out, still without one', _pool_bracket_night(:pn, true) = 1);
select pg_temp.expect('and no more', _pool_bracket_night(:pn, true) = 0);
select pg_temp.pull('2027-01-11T04:55Z', 'night');

-- the host adds it in one go; both fill one in
select pg_temp.as_('a1', :pn);
set role authenticated;
select (pool_start_games(:pn, '[{"kind":"bracket","competition":"nfl-post-2026","rules":{}}]')->>0)::bigint as bk \gset
reset role;
select pg_temp.expect('the friend hears it is on and when it locks, the host who added it doesn''t', _pool_bracket_night(:pn, true) = 1);
select pg_temp.expect('in words', pg_temp.bells('02', '%The bracket is open in your pool%It locks %ET.') = 1 and pg_temp.bells('a1', '%is open in your pool%') = 0);
select pg_temp.expect('once too', _pool_bracket_night(:pn, true) = 0);
select pg_temp.expect('and it goes out with the hourly job', (select prosrc like '%_pool_bracket_night(current_league_id())%' from pg_proc where oid = 'run_pool_drops()'::regprocedure));
delete from pool_games where league_id = :pn and competition = 'nfl';
create or replace function pg_temp.picks(l3 text) returns jsonb language sql stable as $$
  -- the AFC's 2, 3 or 6 and 4 through, the NFC's 4, 2 and 3; the AFC's 2 over the NFC's 1 in the Super Bowl
  select jsonb_build_object('winners', jsonb_build_object(
    pg_temp.ser('P910'), pg_temp.club('9204'), pg_temp.ser('P911'), pg_temp.club('9102'), pg_temp.ser('P912'), pg_temp.club(l3), pg_temp.ser('P913'), pg_temp.club('9202'),
    pg_temp.ser('P914'), pg_temp.club('9203'), pg_temp.ser('P915'), pg_temp.club('9105'),
    pg_temp.ser('P2026-AFC-DIV-1'), pg_temp.club('9101'), pg_temp.ser('P2026-AFC-DIV-2'), pg_temp.club('9102'),
    pg_temp.ser('P2026-NFC-DIV-1'), pg_temp.club('9201'), pg_temp.ser('P2026-NFC-DIV-2'), pg_temp.club('9202'),
    pg_temp.ser('P2026-AFC-CC'), pg_temp.club('9102'), pg_temp.ser('P2026-NFC-CC'), pg_temp.club('9201'), pg_temp.ser('P2026-SB'), pg_temp.club('9102')))
$$;
select pg_temp.as_('a1', :pn);
set role authenticated;
select pool_game_pick(:bk, 'bracket', pg_temp.picks('9103'));
select pool_game_pick(:bk, 'tiebreak', '{"runs": 45}');
reset role;
select pg_temp.as_('02', :pn);
set role authenticated;
select pool_game_pick(:bk, 'bracket', pg_temp.picks('9106'));
select pg_temp.expect('nobody''s champion shows before the lock, and the picks can''t be read', pool_game_board(:bk)->'bracket'->>'champions' is null);
select pg_temp.raises('not from the table either', 'select count(*) from pool_picks', 'permission denied');
reset role;

-- ───────────── to the lock ─────────────
select pg_temp.pull('2027-01-16T16:17Z', 'postponed');
select pg_temp.expect('the first game put off to Monday: the lock moves to the next one', _rank_lock(:bk) = pg_temp.shift('2027-01-16T16:17Z', '2027-01-17T01:15Z'));
select pg_temp.pull('2027-01-16T21:29Z', 'night');
select pg_temp.as_('02', :pn);
set role authenticated;
select pool_game_pick(:bk, 'bracket', pg_temp.picks('9106'));
reset role;
select pg_temp.pull('2027-01-16T21:30Z', 'night');
select pg_temp.as_('02', :pn);
set role authenticated;
select pg_temp.raises('at 21:30 UTC it locks', format('select pool_game_pick(%s, %L, %L)', :bk, 'bracket', pg_temp.picks('9103')), 'locked at the first game');
select pg_temp.expect('and every champion shows', jsonb_array_length(pool_game_board(:bk)->'bracket'->'champions') = 2);
reset role;
select pg_temp.as_('03', null);
set role authenticated;
select accept_invite(:'ncode');
select pg_temp.as_('03', :pn);
select pg_temp.expect('someone who comes in after it reads a locked bracket with nothing to pick',
  (select (g->>'locked')::boolean and (g->>'to_pick')::int = 0 from jsonb_array_elements(pool_games_list()) g where (g->>'id')::bigint = :bk));
reset role;
select set_config('request.jwt.claim.sub', '', false), set_config('app.league_id', '', false);
select pg_temp.expect('and the playoffs still have games to start for them: series picks, last one standing, the streak',
  pg_temp.ev()->'kinds' ?& array['series', 'survivor', 'streak'] and not (pg_temp.ev()->'kinds' ? 'bracket'));

-- ───────────── after wild card weekend ─────────────
-- 02 has the AFC's 6 right, and the host its 3 wrong: 4 and 3 points, whichever of ESPN's ids the next games come under
select pg_temp.pull('2027-01-19T05:17Z', 'first');
select pg_temp.expect('a divisional game under a new id takes the place kept for it: still thirteen series',
  (select count(*) = 13 from series where competition = 'nfl-post-2026') and (select low_club = pg_temp.club('9105') from series where id = pg_temp.ser('P2026-AFC-DIV-2')));
create or replace function pg_temp.pts(b bigint, who text) returns int language sql stable as $$
  select points from _bracket_table(b) t join teams m on m.id = t.team_id where m.user_id = ('00000000-0000-0000-0000-0000000bb0' || who)::uuid $$;
select pg_temp.expect('the wild card round is scored', pg_temp.pts(:bk, 'a1') = 3 and pg_temp.pts(:bk, '02') = 4);
select pg_temp.pull('2027-01-19T16:17Z', 'divisional');
select pg_temp.expect('the divisional round is whole, each 1 seed against the lowest seed left', (select array_agg(array[high_club, low_club] order by sort)
  = array[array[pg_temp.club('9101'), pg_temp.club('9106')], array[pg_temp.club('9102'), pg_temp.club('9105')], array[pg_temp.club('9201'), pg_temp.club('9206')], array[pg_temp.club('9202'), pg_temp.club('9205')]]
  from series where competition = 'nfl-post-2026' and round = 2));
select pg_temp.expect('the points stand', pg_temp.pts(:bk, 'a1') = 3 and pg_temp.pts(:bk, '02') = 4);

-- ───────────── a long game ─────────────
update fixtures set state = 'cancelled' where state in ('scheduled', 'live');
insert into fixtures (sport, competition, provider, ext_id, season, kickoff, date, home_club, away_club, state)
values ('nfl', 'nfl', 'espn', 'night-long', '2026', now() - interval '4 hours 16 minutes', current_date, pg_temp.club('9190'), pg_temp.club('9191'), 'live');
select pg_temp.expect('a game still under way after four hours is followed to its end', _soccer_due());
update fixtures set state = 'scheduled' where ext_id = 'night-long';
select pg_temp.expect('one that never went live is not', not _soccer_due());
update fixtures set state = 'live', kickoff = now() - interval '13 hours' where ext_id = 'night-long';
select pg_temp.expect('nor anything for more than twelve hours', not _soccer_due());

rollback;
select 'playoff night', true;
