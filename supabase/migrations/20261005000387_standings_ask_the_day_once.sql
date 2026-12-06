-- The standings ask for the league day once (December 2026, docs/DEVELOPMENT.md §9.59). The home page reads
-- `standings` and `sak_cup_standings` on every open, the most-opened page in the product, and each took a quarter of
-- a second and more on SaK's season (0.57 s on average through the API, up to 2 s): the three standings views called
-- today_et() inside their aggregates, five times for every team-day and bench-day they add up, and today_et() reads
-- the night's games each time it's called (the rule from migration 364: `(select today_et())` in anything that reads
-- many rows). Nothing else changes: the same rows, the same sums, the same ranks, so every reader (the home page, the
-- payouts, the voice, the guillotine) gets the numbers it got, sooner. A cached table isn't needed after this.

set client_min_messages = warning;

create or replace view public.standings with (security_invoker = true) as
  with d as (
    select team_daily.team_id, team_daily.date, team_daily.points, team_daily.games from team_daily
  ), b as (
    select team_bench_daily.team_id, team_bench_daily.date, team_bench_daily.points from team_bench_daily
    where team_bench_daily.game_type = 2
  ), agg as (
    select t.id as team_id,
      coalesce(sum(d.points), 0::numeric) as points,
      coalesce(sum(d.points) filter (where d.date = (select today_et())), 0::numeric) as today,
      coalesce(sum(d.points) filter (where d.date = (select today_et()) - 1), 0::numeric) as yesterday,
      coalesce(sum(d.points) filter (where d.date > (select today_et()) - 7), 0::numeric) as last7,
      coalesce(sum(d.games), 0::numeric) as games
    from teams t left join d on d.team_id = t.id
    where t.role = 'gm' and t.league_id = current_league_id()
    group by t.id
  ), bench as (
    select t.id as team_id,
      coalesce(sum(b.points), 0::numeric) as bench,
      coalesce(sum(b.points) filter (where b.date = (select today_et())), 0::numeric) as bench_today
    from teams t left join b on b.team_id = t.id
    where t.role = 'gm' and t.league_id = current_league_id()
    group by t.id
  )
  select agg.team_id, agg.points, agg.today, agg.yesterday, agg.last7, agg.games,
    -- the guillotine (migration 278): the teams still in rank first, then the cut, the later cut higher; a league
    -- with no cuts ranks by points alone, as it always has
    rank() over (order by (select c.week_start from guillotine_cuts c where c.league_id = current_league_id() and c.team_id = agg.team_id) desc nulls first,
                          agg.points desc) as rank,
    (select count(*) from transactions x, league l where x.team_id = agg.team_id and x.type = 'add' and x.season = l.season) as moves,
    bench.bench, bench.bench_today
  from agg join bench on bench.team_id = agg.team_id;

create or replace view public.sak_cup_standings with (security_invoker = true) as
  with agg as (
    select t.id as team_id,
      coalesce(sum(d.points), 0::numeric) as points,
      coalesce(sum(d.points) filter (where d.date = (select today_et())), 0::numeric) as today,
      coalesce(sum(d.points) filter (where d.date = (select today_et()) - 1), 0::numeric) as yesterday,
      coalesce(sum(d.points) filter (where d.date > (select today_et()) - 7), 0::numeric) as last7,
      coalesce(sum(d.games), 0::numeric) as games
    from teams t left join sak_cup_daily d on d.team_id = t.id
    where t.role = 'gm' and t.league_id = current_league_id()
    group by t.id
  ), bench as (
    select t.id as team_id,
      coalesce(sum(b.points), 0::numeric) as bench,
      coalesce(sum(b.points) filter (where b.date = (select today_et())), 0::numeric) as bench_today
    from teams t left join team_bench_daily b on b.team_id = t.id
    where t.role = 'gm' and t.league_id = current_league_id()
    group by t.id
  )
  select agg.team_id, agg.points, agg.today, agg.yesterday, agg.last7, agg.games,
    rank() over (order by agg.points desc) as rank,
    bench.bench, bench.bench_today
  from agg join bench on bench.team_id = agg.team_id;

create or replace view public.playoff_standings with (security_invoker = true) as
  with agg as (
    select t.id as team_id,
      coalesce(sum(d.points), 0::numeric) as points,
      coalesce(sum(d.points) filter (where d.date = (select today_et())), 0::numeric) as today,
      coalesce(sum(d.points) filter (where d.date = (select today_et()) - 1), 0::numeric) as yesterday,
      coalesce(sum(d.points) filter (where d.date > (select today_et()) - 7), 0::numeric) as last7,
      coalesce(sum(d.games), 0::numeric) as games
    from teams t left join playoff_daily d on d.team_id = t.id
    where t.role = 'gm' and t.league_id = current_league_id()
    group by t.id
  ), bench as (
    select t.id as team_id,
      coalesce(sum(b.points), 0::numeric) as bench,
      coalesce(sum(b.points) filter (where b.date = (select today_et())), 0::numeric) as bench_today
    from teams t left join team_bench_daily b on b.team_id = t.id and b.game_type = 3
    where t.role = 'gm' and t.league_id = current_league_id()
    group by t.id
  )
  select agg.team_id, agg.points, agg.today, agg.yesterday, agg.last7, agg.games,
    rank() over (order by agg.points desc) as rank,
    bench.bench, bench.bench_today
  from agg join bench on bench.team_id = agg.team_id;
