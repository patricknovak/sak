-- A member leaves a pool on their own (25 December 2026, docs/DEVELOPMENT.md §9.135).
--
-- Until now the only ways out were the host (migration 410) or deleting the whole account. This is 410's removal, asked
-- for by the person on the seat:
-- * the seat leaves the tables and keeps its picks, calls and coins, so no market moves and no other score changes;
-- * someone who has played in a game that is over leaves their seat in the table, so a finished result is never
--   rewritten: only their account comes off it;
-- * whoever runs the pool can't leave it: a co-host steps down first, the owner deletes the pool or passes it on by
--   closing their account. So a pool is never left without a host, and the host is always the last one in it;
-- * the pool's link brings them back to the seat they left, picks and coins as they were. Leaving is no way to start
--   again with 1,000 coins;
-- * the host gets a line under the bell, and doesn't see them among the people the host took out.
-- Only changes the join for someone with a seat they left themselves. Needs 410. Until it is run the profile shows no
-- button. Safe to run twice.

alter table private.pool_removed add column if not exists by_self boolean not null default false;

-- may the caller leave the pool they are in? Null outside a pool; why not, in the words the page shows
create or replace function public.pool_leave_check() returns jsonb
language sql stable security definer set search_path = public as $$
  select case
    when t.user_id = l.owner_user or (t.is_commish and not exists (select 1 from teams o where o.league_id = l.id and o.is_commish and o.role = 'gm' and o.id <> t.id)) then jsonb_build_object('can', false, 'why', 'host')
    when t.is_commish then jsonb_build_object('can', false, 'why', 'cohost')
    else jsonb_build_object('can', true) end
  from teams t join leagues l on l.id = t.league_id
  where t.league_id = current_league_id() and t.user_id = auth.uid() and l.kind = 'predict' and t.role = 'gm'
  limit 1
$$;
revoke execute on function public.pool_leave_check() from public, anon;
grant execute on function public.pool_leave_check() to authenticated;

-- which pool is named, so a second tap can never leave the next one: once out, the caller's current pool is another
create or replace function public.pool_leave(p_league int) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare me uuid := auth.uid(); lid int := current_league_id(); t teams; l leagues; played boolean;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if p_league is distinct from lid then raise exception 'You aren''t playing in this pool'; end if;
  select * into l from leagues where id = lid;
  if l.kind is distinct from 'predict' then raise exception 'Only a pool can be left this way'; end if;
  select * into t from teams where league_id = lid and user_id = me and role = 'gm' for update;
  if t.id is null then raise exception 'You aren''t playing in this pool'; end if;
  if l.owner_user = me or (t.is_commish and not exists (select 1 from teams o where o.league_id = lid and o.is_commish and o.role = 'gm' and o.id <> t.id)) then
    raise exception 'You run this pool, so it can''t go on without you. You can delete it on the Host page';
  end if;
  if t.is_commish then raise exception 'You help run this pool. Step down as co-host first, then leave'; end if;
  played := exists (select 1 from pool_games g where g.league_id = lid and g.status = 'done'
               and (t.id = any (coalesce(g.winners, '{}')) or exists (select 1 from pool_picks p where p.game_id = g.id and p.team_id = t.id)))
     or exists (select 1 from pool_survivors g where g.league_id = lid and g.status = 'done' and exists (select 1 from pool_survivor_picks p where p.survivor_id = g.id and p.team_id = t.id))
     or exists (select 1 from pool_predictors g where g.league_id = lid and g.status = 'done' and exists (select 1 from pool_predictor_picks p where p.predictor_id = g.id and p.team_id = t.id))
     or (exists (select 1 from pool_positions p where p.league_id = lid and p.team_id = t.id)
         and not exists (select 1 from pool_markets m where m.league_id = lid and m.status = 'open'));
  insert into private.pool_removed (team_id, league_id, user_id, login_email, by_self) values (t.id, lid, me, t.login_email, true)
  on conflict (team_id) do update set user_id = excluded.user_id, login_email = excluded.login_email, by_self = true, at = now();
  -- the account off the seat (teams_sync_member drops the membership, teams_forget_devices the phones)
  update teams set role = case when played then 'gm' else 'spectator' end, user_id = null, login_email = null where id = t.id;
  delete from push_subscriptions where team_id = t.id;
  insert into notifications (league_id, team_id, kind, body, link)
  select lid, c.id, 'commish', format('👋 %s left %s.', coalesce(t.gm_name, t.name), l.name), '#/host'
  from teams c where c.league_id = lid and c.is_commish and c.user_id is not null;
  return jsonb_build_object('name', l.name, 'in_table', played);
end $$;
revoke execute on function public.pool_leave(int) from public, anon;
grant execute on function public.pool_leave(int) to authenticated;

-- ───────────── 410's functions, telling the two apart ─────────────
create or replace function public.pool_restore_seat(p_team int) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare lid int := current_league_id(); r private.pool_removed; nm text;
begin
  perform _commish();
  perform _in_league('teams', p_team);
  select * into r from private.pool_removed where team_id = p_team and league_id = lid for update;
  if r.team_id is null then raise exception 'That seat wasn''t taken out'; end if;
  if r.by_self then raise exception 'They left on their own. Send them the pool''s link if they want to come back'; end if;
  if exists (select 1 from league_members where user_id = r.user_id and league_id = lid) then
    raise exception 'They have joined again on a new seat. Take that one out first';
  end if;
  update teams set role = 'gm', user_id = r.user_id, login_email = r.login_email where id = p_team returning gm_name into nm;
  delete from private.pool_removed where team_id = p_team;
  return jsonb_build_object('team_id', p_team, 'name', nm);
end $$;
revoke execute on function public.pool_restore_seat(int) from public, anon;
grant execute on function public.pool_restore_seat(int) to authenticated;

create or replace function public.pool_removed_seats() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select coalesce(jsonb_agg(jsonb_build_object('team_id', r.team_id, 'name', t.gm_name, 'at', r.at) order by r.at desc), '[]'::jsonb)
  from private.pool_removed r join teams t on t.id = r.team_id
  where r.league_id = current_league_id() and is_commish() and not r.by_self
$$;
revoke execute on function public.pool_removed_seats() from public, anon;
grant execute on function public.pool_removed_seats() to authenticated;

create or replace function public.my_removed_pools() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select coalesce(jsonb_agg(l.name order by r.at desc), '[]'::jsonb)
  from private.pool_removed r join leagues l on l.id = r.league_id
  where r.user_id = auth.uid() and not r.by_self and not exists (select 1 from league_members m where m.user_id = r.user_id and m.league_id = r.league_id)
$$;
revoke execute on function public.my_removed_pools() from public, anon;
grant execute on function public.my_removed_pools() to authenticated;

-- ───────────── the way back in: _accept_invite as in migration 345, with one branch more ─────────────
create or replace function public._accept_invite(p_user uuid, p_code text, p_name text default null) returns int
language plpgsql security definer set search_path = public, private as $$
declare inv league_invites; em text; ab text; tid int; nm text; colors text[] := array['#fb7185', '#f472b6', '#c084fc', '#38bdf8', '#34d399', '#fbbf24', '#f97316', '#a78bfa'];
begin
  if p_user is null then raise exception 'Sign in first'; end if;
  select * into inv from league_invites where code = lower(trim(p_code)) for update;
  if inv.code is null or inv.revoked or inv.expires_at < now() or inv.uses >= inv.max_uses then
    raise exception 'That invite is no longer good';
  end if;
  if exists (select 1 from league_members where user_id = p_user and league_id = inv.league_id) then
    raise exception 'You are already in this league';
  end if;
  select email into em from auth.users where id = p_user;
  nm := nullif(left(btrim(coalesce(p_name, '')), 40), '');
  if inv.team_id is not null then
    if exists (select 1 from teams where id = inv.team_id and user_id is not null) then
      raise exception 'That seat has been taken';
    end if;
    update teams set user_id = p_user, login_email = coalesce(login_email, em),
      gm_name = case when lower(gm_name) = 'open seat' then coalesce(nm, split_part(em, '@', 1), gm_name) else gm_name end
    where id = inv.team_id;
    tid := inv.team_id;
  elsif exists (select 1 from private.pool_removed r join teams t on t.id = r.team_id
                where r.user_id = p_user and r.league_id = inv.league_id and r.by_self and t.user_id is null) then
    -- they left this pool on their own: back on the seat they left, picks and coins as they were, never a fresh start
    select r.team_id into tid from private.pool_removed r join teams t on t.id = r.team_id
      where r.user_id = p_user and r.league_id = inv.league_id and r.by_self and t.user_id is null order by r.at desc limit 1;
    update teams set role = 'gm', user_id = p_user, login_email = em where id = tid;
    delete from private.pool_removed where team_id = tid;
    perform _pool_pay_drops(inv.league_id, tid);
  elsif inv.role = 'gm' and (select kind from leagues where id = inv.league_id) = 'predict' then
    -- an open link into a prediction pool: a seat of their own
    nm := coalesce(nm, split_part(em, '@', 1), 'Player');
    ab := coalesce(nullif(upper(left(regexp_replace(nm, '[^A-Za-z]', '', 'g'), 3)), ''), 'PLR');
    insert into teams (name, abbrev, gm_name, login_email, user_id, league_id, color, emoji, role, joined_season, auto_lineup, perms)
    values (nm, ab, nm, em, p_user, inv.league_id, colors[1 + floor(random() * array_length(colors, 1))::int], '✨', 'gm',
            (select season from league_rules where league_id = inv.league_id), false, '{}')
    returning id into tid;
    insert into coin_ledger (team_id, amount, reason) values (tid, 1000, 'Opening balance: 1,000 ' || _brand_word('{coin,name}', 'coins', inv.league_id));
    perform _pool_pay_drops(inv.league_id, tid);
  else
    -- a spectator place: a team row with no roster, the way commish_add_spectator makes one
    nm := coalesce(nm, split_part(em, '@', 1), 'Spectator');
    ab := coalesce(nullif(upper(left(regexp_replace(nm, '[^A-Za-z]', '', 'g'), 3)), ''), 'SPC');
    insert into teams (name, abbrev, gm_name, login_email, user_id, league_id, color, emoji, role, joined_season, auto_lineup, perms)
    values (nm, ab, nm, em, p_user, inv.league_id,
            '#64748b', '🍿', 'spectator', (select season from league_rules where league_id = inv.league_id), false, '{}')
    returning id into tid;
  end if;
  update public.league_members set invited_via_hash = md5(inv.code)
   where user_id = p_user and league_id = inv.league_id;
  update league_invites set uses = uses + 1 where code = inv.code;
  insert into accounts (user_id, active_league_id) values (p_user, inv.league_id)
  on conflict (user_id) do update set active_league_id = excluded.active_league_id, updated_at = now();
  return inv.league_id;
end $$;
revoke execute on function public._accept_invite(uuid, text, text) from public, anon, authenticated;
grant execute on function public._accept_invite(uuid, text, text) to service_role;
