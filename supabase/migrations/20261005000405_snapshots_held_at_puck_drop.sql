-- A league started in mid-season was graded on the night before it existed (22 December 2026, docs/DEVELOPMENT.md §9.125).
--
-- take_snapshots catches up on the day before the league day, for a game whose puck drop the sync missed. A league
-- drafted this afternoon has nobody snapshotted for last night, so the catch-up wrote every drafted player onto last
-- night's bench, and the lineup check on the new league's home opened on "0.0 of a possible 13.9" for a night nobody
-- could have set. Seen on the reviewer's sample league an hour after it was made.
--
-- Two halves:
--   1. the catch-up only writes a player his team already had when that game began. Today's games are as before: a
--      player picked up mid-game still gets his bench row, which the rest of the night reads.
--   2. a late row for a player who came by the draft, an import or the commissioner after the puck dropped was never a
--      lineup choice, the same as one added or traded for (migration 282). This also quiets the rows already written.
--
-- SaK's numbers are unchanged: checked on live before applying, none of its late rows is newly called late.

create or replace function public.take_snapshots() returns int
language plpgsql security definer set search_path = public as $$
declare n int; d date := today_et();
begin
  if exists (select 1 from lineup_plans lp where lp.date = d
             and not exists (select 1 from lineup_plan_applied a where a.team_id = lp.team_id and a.date = lp.date)) then
    perform apply_lineup_plans();
  end if;
  insert into lineup_snapshots (game_id, date, team_id, player_id, slot)
  select g.id, g.date, r.team_id, r.player_id, r.slot
  from games g
  join players p on p.nhl_team in (g.home, g.away)
  join rosters r on r.player_id = p.id
  where g.start_utc <= now() and g.date >= d - 1 and g.state not in ('PPD','CNCL')
    -- yesterday's catch-up is for a puck drop the sync missed, never for a player the team didn't have yet
    and (g.date >= d or r.acquired_at <= g.start_utc)
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.take_snapshots() from public, anon, authenticated;

create or replace function public._snapshot_late(p_team int, p_player int, p_taken timestamptz, p_start timestamptz) returns boolean
language sql stable security invoker set search_path = public as $$
  select p_taken > p_start + interval '10 minutes' and (
    exists (select 1 from transactions t where t.team_id = p_team and t.player_id = p_player and t.type = 'add' and t.created_at >= p_start)
    or exists (select 1 from trade_items ti join trades tr on tr.id = ti.trade_id
               where ti.to_team = p_team and ti.player_id = p_player and tr.status in ('accepted', 'approved')
                 and coalesce(tr.decided_at, tr.responded_at, tr.created_at) >= p_start)
    -- drafted, imported or placed by the commissioner after the puck dropped: a league that starts in mid-season
    or exists (select 1 from rosters r where r.team_id = p_team and r.player_id = p_player
               and r.acquired in ('draft', 'import', 'commish') and r.acquired_at >= p_start))
$$;
revoke execute on function public._snapshot_late(int, int, timestamptz, timestamptz) from public, anon;
grant execute on function public._snapshot_late(int, int, timestamptz, timestamptz) to authenticated, service_role;
