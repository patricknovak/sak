-- A saved plan that leaves a starting spot empty no longer locks the day's lineup (10 December 2026).
--
-- A plan for a later day may leave a spot empty and the bench long (set_lineup_plans holds only the starting spots to
-- their caps: the roster can change before the day comes). apply_lineup_plans put such a plan in as saved, so the
-- night began with 13 on a 12-man bench, and _apply_lineup checks the whole roster after every change: every save that
-- day was refused with "Too many players at BN", a straight goalie swap included, and so was the night's guard's swap.
-- Craig's Dec 10 plan (two D in three D spots) cost him Greaves for Dobes, the confirmed backup, after four refused
-- saves and a refused guard swap; Jason's Dec 6 and Dec 8 plans had the same shape.
--
-- Two changes:
--   1. apply_lineup_plans: for a GM with the auto-pilot on, once the plan is in, while the bench is over its cap and a
--      starting spot is open, the best bench player who fits the spot takes it (one who plays today first, then by
--      projection). Locked players stay put. With the auto-pilot off nothing moves but the plan (Patrick, 10 December:
--      no lineup changes happen on their own unless auto is on); change 2 keeps that lineup saveable.
--   2. _apply_lineup: a spot already over its cap before the change doesn't refuse a change that leaves it no fuller.
--      A change that makes any spot fuller than its cap is still refused, as before.

CREATE OR REPLACE FUNCTION public.apply_lineup_plans()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare t int; d date := today_et(); moved int; total int := 0; s text; over int; lg int; pick int;
begin
  for t in select distinct lp.team_id from lineup_plans lp
    where lp.date = d and not exists (select 1 from lineup_plan_applied a where a.team_id = lp.team_id and a.date = d) loop
    lg := _league_of(t);
    with target as (
      select r.player_id, r.slot as cur,
        case
          when player_locked(r.player_id) or r.slot = 'IR' then r.slot
          when lp.slot is null or lp.slot = 'IR' then 'BN'
          when not slot_ok(pl.elig, pl.pos, lp.slot) then 'BN'
          else lp.slot end as slot
      from rosters r join league_players pl on pl.id = r.player_id
      left join lineup_plans lp on lp.team_id = r.team_id and lp.date = d and lp.player_id = r.player_id
      where r.team_id = t
    )
    update rosters r set slot = target.slot from target
    where r.player_id = target.player_id and r.team_id = t and r.slot is distinct from target.slot;
    get diagnostics moved = row_count;
    for s in select unnest(array['C','LW','RW','D','Util','G']) loop
      select count(*) - _cap(s, lg) into over from rosters where team_id = t and slot = s;
      if over > 0 then
        update rosters set slot = 'BN' where team_id = t and player_id in (
          select r.player_id from rosters r join league_players pl on pl.id = r.player_id
          where r.team_id = t and r.slot = s and not player_locked(r.player_id) order by pl.proj asc limit over);
      end if;
    end loop;
    -- a bench over its cap with a starting spot open: the plan left the spot empty, so the best bench player who fits
    -- it starts there (goalies first, then defence, then the forwards, Util last so it takes whoever is left). Only for a
    -- GM with the auto-pilot on: with it off, the lineup is his own, as he saved it
    for s in select unnest(array['G','D','C','LW','RW','Util']) where coalesce((select auto_mode from teams where id = t), 'off') <> 'off' loop
      loop
        exit when (select count(*) from rosters where team_id = t and slot = 'BN') <= _cap('BN', lg);
        exit when (select count(*) from rosters where team_id = t and slot = s) >= _cap(s, lg);
        select r.player_id into pick from rosters r join league_players pl on pl.id = r.player_id
          where r.team_id = t and r.slot = 'BN' and not player_locked(r.player_id) and slot_ok(pl.elig, pl.pos, s)
          order by exists (select 1 from games g where g.date = d and pl.nhl_team in (g.home, g.away)
                             and g.state not in ('PPD', 'CNCL')) desc,
                   pl.proj desc nulls last, r.player_id
          limit 1;
        exit when pick is null;
        update rosters set slot = s where team_id = t and player_id = pick;
        moved := moved + 1;
      end loop;
    end loop;
    insert into lineup_plan_applied (team_id, date, moves) values (t, d, moved) on conflict do nothing;
    update teams set lineup_touched = d where id = t;
    total := total + 1;
  end loop;
  delete from lineup_plans where date < d - 7;
  delete from lineup_plan_applied where date < d - 30;
  return total;
end $function$;

CREATE OR REPLACE FUNCTION public._apply_lineup(p_team integer, p_slots jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  k text; v text; r rosters; p players; n int := 0; s text; before jsonb; cnt int;
begin
  perform take_snapshots();
  -- how full each spot was before the change: a spot already over its cap (a bench left long by a saved plan) mustn't
  -- refuse a change that leaves it no fuller, or one long bench locks the whole day's lineup
  select coalesce(jsonb_object_agg(slot, c), '{}') into before
    from (select slot, count(*) c from rosters where team_id = p_team group by slot) x;
  for k, v in select * from jsonb_each_text(p_slots) loop
    select * into r from rosters where player_id = k::int and team_id = p_team for update;
    if not found then raise exception 'Player % is not on this roster', k; end if;
    if r.slot = v or r.slot = 'IR' or v = 'IR' then continue; end if;
    select * into p from players where id = r.player_id;
    if player_locked(r.player_id) then raise exception '% is locked: his game has started', p.name; end if;
    if not slot_ok(p.elig, p.pos, v) then raise exception '% can''t play %', p.name, v; end if;
    update rosters set slot = v where player_id = r.player_id and team_id = p_team;
    n := n + 1;
  end loop;
  for s in select unnest(array['C','LW','RW','D','Util','G','BN','IR']) loop
    select count(*) into cnt from rosters where team_id = p_team and slot = s;
    if cnt > _cap(s, _league_of(p_team)) and cnt > coalesce((before ->> s)::int, 0) then
      raise exception 'Too many players at %', s;
    end if;
  end loop;
  return n;
end $function$;
