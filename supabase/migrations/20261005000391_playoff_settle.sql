-- The playoffs, settled on time (docs/DEVELOPMENT.md §9.64).
--
-- 1. The Book's playoff futures (the Playoff Cup and the full-year trophy) waited for `playoffs_end`, the last
--    possible day of the Stanley Cup final (SaK: 30 June), so a final won in mid-June left those tickets open for two
--    weeks. They now settle the morning after the final, once one club has four wins in the final's games and every one
--    of those games has its box score in (`_cup_final_over()`). `playoffs_end` stays the backstop.
-- 2. A regular-season prop on a player (over or under on his season total) read `player_season`, which counts every
--    game a player has played, playoff games too. The market settles the day after the regular season, before the
--    playoffs start, so it never mattered; a settle that ran late would have counted playoff points into a regular
--    season line. It now counts regular-season games only.
--
-- NHL game ids carry the season, the game type, the round, the series and the game: 2026030411 is 2026-27, the
-- playoffs (03), round 4 (the final), series 1, game 1.

create or replace function public._cup_final_over() returns boolean
language sql stable security definer set search_path = public as $$
  with po as (select max(id / 1000000) as season from games where game_type = 3),
  fin as (
    select g.date, g.final_synced, case when g.home_score > g.away_score then g.home else g.away end as winner
    from games g, po
    where g.game_type = 3 and g.id / 1000000 = po.season and (g.id / 100) % 10 = 4
      and g.state in ('OFF', 'FINAL') and g.home_score is not null and g.away_score is not null
  )
  select coalesce((select count(*) >= 4 from fin group by winner order by count(*) desc limit 1), false)
     and (select bool_and(coalesce(final_synced, false)) and max(date) < (select today_et()) from fin)
$$;
revoke all on function public._cup_final_over() from public, anon, authenticated;
grant execute on function public._cup_final_over() to service_role;

CREATE OR REPLACE FUNCTION public.settle_season_markets()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare l league; m markets; w text; v numeric; n int := 0; done_reg boolean; done_po boolean; mine int[];
begin
  select * into l from league;
  if l.id is null then return 0; end if;
  done_reg := l.season_end is not null and today_et() > l.season_end;
  -- the playoffs are over the morning after the Cup is won, or at the latest the day after playoffs_end
  done_po := (l.playoffs_end is not null and today_et() > l.playoffs_end) or (done_reg and _cup_final_over());
  if not done_reg and not done_po then return 0; end if;
  select array_agg(id) into mine from teams where role = 'gm' and league_id = current_league_id();
  for m in select * from markets where status = 'open' and kind in ('future', 'season_prop') and league_id = current_league_id() loop
    w := null;
    if m.kind = 'future' then
      if m.subject->>'what' = 'johnson' and done_reg then select 't' || team_id into w from standings where team_id = any(mine) order by rank, team_id limit 1;
      elsif m.subject->>'what' = 'peter' and done_reg then select 't' || team_id into w from standings where team_id = any(mine) order by rank desc, team_id limit 1;
      elsif m.subject->>'what' = 'playoffs' and done_po then select 't' || team_id into w from playoff_standings where team_id = any(mine) order by rank, team_id limit 1;
      elsif m.subject->>'what' = 'cup' and done_po then select 't' || team_id into w from sak_cup_standings where team_id = any(mine) order by rank, team_id limit 1;
      end if;
      if w is not null and _market_option_odds(m, w) is null then w := null; end if;
    elsif done_reg then
      if m.subject->>'scope' = 'team' then
        select points into v from standings where team_id = (m.subject->>'team_id')::int;
      else
        -- a regular-season line: regular-season games only, however late this runs
        select case when m.subject->>'stat' = 'fpts' then round(sum(pg.fpts), 2) else sum((pg.stats->>(m.subject->>'stat'))::numeric) end into v
        from league_games pg join games g on g.id = pg.game_id and g.game_type = 2
        where pg.player_id = (m.subject->>'player_id')::int;
      end if;
      if v is null then perform _payout_market(m.id, null); continue; end if;   -- nothing to settle on: refund
      update markets set result = jsonb_build_object('value', v) where id = m.id;
      if v = (m.subject->>'line')::numeric then perform _payout_market(m.id, null); continue; end if;   -- dead on the line: a push, stakes back
      w := case when v > (m.subject->>'line')::numeric then 'over' else 'under' end;
    end if;
    if w is not null then perform _payout_market(m.id, w); n := n + 1; end if;
  end loop;
  if n > 0 then perform _sys('general', format('🔮 The Book settled %s season market%s. 👉 #/bets?t=book', n, case when n = 1 then '' else 's' end), jsonb_build_object('book', 'season-settle')); end if;
  return n;
end $function$
;
