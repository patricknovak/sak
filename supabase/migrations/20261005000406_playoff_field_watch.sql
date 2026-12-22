-- The night the NFL's field is set, and a game that runs long (the playoff rehearsal, 22 December 2026).
--
-- 1. The fixtures come in at 05:17 and 16:17 UTC. The season's last game kicks off at 8:20 pm Eastern on Sunday 10
--    January 2027 and ends around 11:30 pm, so the bracket every page promises for that night could open at 12:17 am at
--    best, and at 11:17 am on Monday if ESPN was a few minutes late with a team, a seed or a kickoff time.
--    `_playoff_field_due()` names the postseason to fetch while its field is being set: from two hours after the last
--    regular-season kickoff until the bracket can open and every wild card game has its time (a correction that breaks
--    the bracket starts it again), never once a wild card game has started, and for a week at most. The job that asks it
--    every ten minutes is migration 407.
-- 2. The live scores stopped four hours after kickoff whatever the state of the game. A Super Bowl with overtime runs
--    longer than that (the 2024 one took four and a quarter), so its last score, the grid's final and the bracket's
--    winner would have waited for the 05:17 pull. A game under way is now followed to its end, twelve hours at most; one
--    that never went live still gets four. soccer-sync keeps the same rule.
-- Safe to run twice.

create or replace function public._playoff_field_due() returns text
language sql stable security definer set search_path = public as $$
  select c.id from competitions c
  cross join lateral (select max(f.kickoff) at from fixtures f join competitions s on s.id = f.competition
                      where s.sport = c.sport and s.format = 'rounds' and s.provider = c.provider and f.season = c.season
                        and f.round like 'Week %' and f.state <> 'cancelled') last
  where c.active and c.sport = 'nfl' and c.format = 'series' and c.provider = 'espn'
    and now() between last.at + interval '2 hours' and last.at + interval '7 days'
    and not _round_under_way(c.id, 1)
    and (not _bracket_ok(c.id, 1) or exists (select 1 from series x where x.competition = c.id and x.round = 1 and x.tbd))
  order by c.id limit 1
$$;
revoke execute on function public._playoff_field_due() from public, anon, authenticated;

create or replace function public._soccer_due() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from fixtures where state in ('scheduled', 'live')
                 and kickoff between now() - case when state = 'live' then interval '12 hours' else interval '4 hours' end and now() + interval '5 minutes')
$$;
revoke execute on function public._soccer_due() from public, anon, authenticated;
