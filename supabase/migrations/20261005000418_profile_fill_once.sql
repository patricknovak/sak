-- Starting a pool no longer scores the whole hockey season again.
--
-- Since migration 83 a league's rules row points at the profile for its weights, and a trigger scored the season under
-- that profile every time a rules row was made: "a profile nobody else uses may be stale, so it is always brought up to
-- date". A new league or pool copies the founding league's weights, and every one on the live site still scores with
-- them. So every start, a questions pool about an awards night too, scored each stat line of the season again (24,238
-- on 30 December 2026: half a second of arithmetic and a lock on every kept line), wrote nothing new, and moved the
-- counter that tells every phone open in a fantasy league that the box scores changed (stats_gen, migrations 244 and
-- 248), so each of them read tonight's points and the standings again.
--
-- A profile another league already scores with is not stale: every new or corrected stat line is scored under every
-- profile a rules row points at (_player_game_points), and the players' values under each of them
-- (recompute_player_values). So the season is scored on the spot only when nobody else scores with these weights:
-- new weights, or weights whose last league moved off them. Read on the live site before this went in: the points kept
-- for the one profile in use matched a fresh count on all 24,238 lines, and the values kept on all 1,338 players.

set client_min_messages = warning;

create or replace function public._league_rules_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.profile_id := _profile_for(new.scoring);
  if new.profile_id is not null and (tg_op = 'INSERT' or new.profile_id is distinct from old.profile_id)
     -- another league's row keeps these weights' points current; this league's own row doesn't count, it is the one changing
     and not exists (select 1 from league_rules lr where lr.profile_id = new.profile_id and lr.league_id is distinct from new.league_id) then
    perform _fill_profile(new.profile_id);
  end if;
  return new;
end $$;
revoke execute on function public._league_rules_profile() from public, anon, authenticated;
