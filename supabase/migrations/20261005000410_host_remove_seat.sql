-- A host takes a stranger or a duplicate out of the pool (23 December 2026, docs/DEVELOPMENT.md §9.134).
--
-- A pool's link goes round an office, so sooner or later someone who shouldn't be in it is, or one person is in twice.
-- The host had no way to undo that. Now they can, and put it right if it was a slip:
-- * the seat leaves every table (they all count seats with the role 'gm'); its picks, calls and coins stay with it, so
--   no market moves, no other score changes, and letting the person back in brings everything back;
-- * someone who has played in a game that is over stays: a finished result is never rewritten;
-- * the person is told, on the page they land on, rather than left with an empty one;
-- * if they later delete their account, the name and the posts left on the seat go too.
-- Host only, never their own seat or a co-host's. Until it is run the Host page shows no button. Safe to run twice.

create table if not exists private.pool_removed (
  team_id int primary key references public.teams (id) on delete cascade,
  league_id int not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  login_email text,
  at timestamptz not null default now()
);
create index if not exists pool_removed_user on private.pool_removed (user_id);
create index if not exists pool_removed_league on private.pool_removed (league_id);
revoke all on private.pool_removed from public, anon, authenticated;

create or replace function public.pool_remove_seat(p_team int) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare me int := _commish(); lid int := current_league_id(); t teams;
begin
  perform _in_league('teams', p_team);
  if (select kind from leagues where id = lid) <> 'predict' then raise exception 'Only a pool''s host can do this'; end if;
  select * into t from teams where id = p_team for update;
  if p_team = me then raise exception 'You can''t take yourself out of your own pool'; end if;
  if t.is_commish then raise exception 'They run the pool with you'; end if;
  if t.role <> 'gm' or t.user_id is null then raise exception 'That seat is already empty'; end if;
  if exists (select 1 from pool_games g where g.league_id = lid and g.status = 'done'
               and (p_team = any (coalesce(g.winners, '{}')) or exists (select 1 from pool_picks p where p.game_id = g.id and p.team_id = p_team)))
     or exists (select 1 from pool_survivors g where g.league_id = lid and g.status = 'done' and exists (select 1 from pool_survivor_picks p where p.survivor_id = g.id and p.team_id = p_team))
     or exists (select 1 from pool_predictors g where g.league_id = lid and g.status = 'done' and exists (select 1 from pool_predictor_picks p where p.predictor_id = g.id and p.team_id = p_team))
     or (exists (select 1 from pool_positions p where p.league_id = lid and p.team_id = p_team)
         and not exists (select 1 from pool_markets m where m.league_id = lid and m.status = 'open')) then
    raise exception '% has played in a game that is over, so their seat stays and the result stands', t.gm_name;
  end if;
  insert into private.pool_removed (team_id, league_id, user_id, login_email) values (p_team, lid, t.user_id, t.login_email)
  on conflict (team_id) do update set user_id = excluded.user_id, login_email = excluded.login_email, at = now();
  -- off the tables, and the account off the seat (teams_sync_member drops the membership, teams_forget_devices the phones)
  update teams set role = 'spectator', user_id = null, login_email = null where id = p_team;
  delete from push_subscriptions where team_id = p_team;
  return jsonb_build_object('team_id', p_team, 'name', t.gm_name);
end $$;
revoke execute on function public.pool_remove_seat(int) from public, anon;
grant execute on function public.pool_remove_seat(int) to authenticated;

create or replace function public.pool_restore_seat(p_team int) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare lid int := current_league_id(); r private.pool_removed; nm text;
begin
  perform _commish();
  perform _in_league('teams', p_team);
  select * into r from private.pool_removed where team_id = p_team and league_id = lid for update;
  if r.team_id is null then raise exception 'That seat wasn''t taken out'; end if;
  if exists (select 1 from league_members where user_id = r.user_id and league_id = lid) then
    raise exception 'They have joined again on a new seat. Take that one out first';
  end if;
  update teams set role = 'gm', user_id = r.user_id, login_email = r.login_email where id = p_team returning gm_name into nm;
  delete from private.pool_removed where team_id = p_team;
  return jsonb_build_object('team_id', p_team, 'name', nm);
end $$;
revoke execute on function public.pool_restore_seat(int) from public, anon;
grant execute on function public.pool_restore_seat(int) to authenticated;

-- who the host has taken out of this pool, for the Host page (empty for anyone else)
create or replace function public.pool_removed_seats() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select coalesce(jsonb_agg(jsonb_build_object('team_id', r.team_id, 'name', t.gm_name, 'at', r.at) order by r.at desc), '[]'::jsonb)
  from private.pool_removed r join teams t on t.id = r.team_id
  where r.league_id = current_league_id() and is_commish()
$$;
revoke execute on function public.pool_removed_seats() from public, anon;
grant execute on function public.pool_removed_seats() to authenticated;

-- the pools the signed-in person was taken out of and isn't back in: only ever about the caller
create or replace function public.my_removed_pools() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select coalesce(jsonb_agg(l.name order by r.at desc), '[]'::jsonb)
  from private.pool_removed r join leagues l on l.id = r.league_id
  where r.user_id = auth.uid() and not exists (select 1 from league_members m where m.user_id = r.user_id and m.league_id = r.league_id)
$$;
revoke execute on function public.my_removed_pools() from public, anon;
grant execute on function public.my_removed_pools() to authenticated;

-- a removed person's account closes: the seat they left keeps its calls and loses their name and their posts
create or replace function public._pool_removed_gone() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from teams where id = old.team_id and user_id is null) then
    delete from messages where team_id = old.team_id and kind = 'user';
    update teams set name = 'Former member', gm_name = 'Former member', abbrev = 'FMR', emoji = '👤', motto = null where id = old.team_id;
  end if;
  return old;
end $$;
revoke execute on function public._pool_removed_gone() from public, anon, authenticated;
create or replace trigger pool_removed_gone after delete on private.pool_removed for each row execute function public._pool_removed_gone();

-- on the host's log with the rest
create or replace function public._commish_logged(p_fn text) returns boolean
language sql immutable set search_path = public as $$
  select p_fn = any (array[
    'commish_add_spectator', 'commish_bill_entries', 'commish_coins', 'commish_delete_line', 'commish_fund_entry',
    'commish_fund_price', 'commish_fund_settings', 'commish_market', 'commish_money_line', 'commish_move_player',
    'commish_post_payouts', 'commish_reset_password', 'commish_rule_bet', 'commish_set_brand', 'commish_set_cocommish',
    'commish_set_keeper', 'commish_set_keepers', 'commish_set_login_email', 'commish_set_pick_owner', 'commish_set_spectator',
    'commish_settle_bet', 'commish_settle_market', 'commish_settle_team', 'commish_update_league', 'commish_update_scoring',
    'commish_vacate_seat', 'draft_pause', 'draft_randomize_order', 'draft_reset', 'draft_resume', 'draft_set_order',
    'draft_start', 'draft_undo', 'finalize_keepers', 'rescore_all', 'review_trade', 'close_proposal', 'set_idea_status',
    'commish_set_rules', 'commish_set_season', 'commish_delete_season', 'commish_set_roster', 'commish_set_categories', 'commish_set_format', 'commish_make_schedule',
    'pool_game_start', 'pool_set_crown', 'pool_game_set_rules', 'pool_host_pick', 'pool_result_set', 'survivor_start', 'survivor_host_pick',
    'pool_fixture_result_set', 'commish_import_rosters',
    'pool_remove_seat', 'pool_restore_seat'])
$$;
