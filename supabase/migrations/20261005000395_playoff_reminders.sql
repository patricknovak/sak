-- A pool that fills itself before the lock (15 December 2026). Three bells, all from the hourly pool job or a seat
-- being taken, none of them needing the host to remember anything:
--
-- 1. The day before a lock. The only reminder was six hours out (_pool_game_nudge), which on a Saturday 4:30 pm ET
--    wild card lands mid-morning of game day. A bracket takes a few minutes of thought, so a member with nothing in
--    hears the evening before as well: once per member per game, between 30 and 6 hours from the lock, for the games
--    that lock once (the bracket, rank the teams, a prop sheet, a grid of squares).
-- 2. The host of a thin pool. A pool of one to three with a game that locks inside three days: its host hears once
--    around three days out and once the day before, with how many are in and the link to the invite card.
-- 3. Someone joined. The host hears each of the first eleven friends take a seat, with the count, so the invite that
--    worked is felt the moment it does (and the next one gets sent).
--
-- All three write to notifications through _pool_alert (the bell, and a push where the phone has alerts on) and keep
-- their once-only marks in private.soccer_nudged with keys no other reminder uses. Safe to run twice.

-- when a game that locks once locks: null for the kinds that run round by round
create or replace function public._pool_lock_once(p_game bigint) returns timestamptz
language sql stable security definer set search_path = public, private as $$
  select case g.kind
    when 'bracket' then _rank_lock(g.id)
    when 'rank' then _rank_lock(g.id)
    when 'props' then (select f.kickoff from fixtures f where f.id = (g.rules->>'fixture')::bigint and f.state = 'scheduled')
    when 'squares' then case when g.draw is null then (select min(x.starts_at) from _squares_series(g.id) x where x.state = 'scheduled') end
  end
  from pool_games g where g.id = p_game and g.status = 'open'
$$;
revoke execute on function public._pool_lock_once(bigint) from public, anon, authenticated;

-- "Saturday at 4:30 pm ET"
create or replace function public._when_et(p_at timestamptz) returns text
language sql immutable as $$
  select to_char(p_at at time zone 'America/New_York', 'FMDay') || ' at '
      || replace(to_char(p_at at time zone 'America/New_York', 'FMHH12:MI am'), ':00', '') || ' ET'
$$;

create or replace function public._pool_lock_eve(p_league int) returns int
language plpgsql security definer set search_path = public, private as $$
declare g pool_games; lk timestamptz; t record; n int := 0;
begin
  if p_league is distinct from current_league_id() then return 0; end if;
  for g in select * from pool_games where league_id = p_league and status = 'open' and kind in ('bracket', 'rank', 'props', 'squares') loop
    lk := _pool_lock_once(g.id);
    continue when lk is null or lk <= now() + interval '6 hours' or lk > now() + interval '30 hours';
    for t in select tm.id from teams tm where tm.league_id = p_league and tm.role = 'gm' and tm.user_id is not null
               and not exists (select 1 from pool_picks pk where pk.game_id = g.id and pk.team_id = tm.id
                     and (case g.kind when 'squares' then pk.thing like 'sq:%' when 'props' then pk.thing = 'props'
                                      when 'bracket' then pk.thing = 'bracket' else pk.thing = 'rank' end))
               and not exists (select 1 from private.soccer_nudged x where x.game = 'lock_eve' and x.game_id = g.id and x.team_id = tm.id and x.gameweek = 0) loop
      perform _pool_alert(t.id, 'pool_game', case g.kind
        when 'bracket' then format('📅 The bracket locks %s. Yours is still empty: fill it in tonight, all the way to the final.', _when_et(lk))
        when 'rank' then format('📅 Rank the teams locks %s. Put the clubs in order before then.', _when_et(lk))
        when 'props' then format('📅 %s locks %s. Make your calls on the game before kickoff.', g.title, _when_et(lk))
        else format('📅 %s close %s. Claim a square before the digits are drawn.', g.title, _when_et(lk)) end, '/picks?g=' || g.id);
      insert into private.soccer_nudged (game, game_id, team_id, gameweek) values ('lock_eve', g.id, t.id, 0) on conflict do nothing;
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke execute on function public._pool_lock_eve(int) from public, anon, authenticated;

-- the host of a pool of one to three, with a lock inside three days: once around three days out (key 72), once the day
-- before (key 24). The earliest lock speaks for the pool, so a host with two games hears once, not twice.
create or replace function public._pool_fill_nudge(p_league int) returns int
language plpgsql security definer set search_path = public, private as $$
declare g record; h record; people int; key int; n int := 0;
begin
  if p_league is distinct from current_league_id() then return 0; end if;
  if (select kind from leagues where id = p_league) is distinct from 'predict' then return 0; end if;
  people := (select count(*) from teams where league_id = p_league and role = 'gm' and user_id is not null);
  if people >= 4 then return 0; end if;
  select x.id, x.kind, x.title, x.lk into g
  from (select pg.id, pg.kind, pg.title, _pool_lock_once(pg.id) lk from pool_games pg
        where pg.league_id = p_league and pg.status = 'open' and pg.kind in ('bracket', 'rank', 'props', 'squares')) x
  where x.lk > now() + interval '2 hours' and x.lk <= now() + interval '72 hours'
  order by x.lk limit 1;
  if g.id is null then return 0; end if;
  key := case when g.lk <= now() + interval '30 hours' then 24 else 72 end;
  for h in select t.id from teams t where t.league_id = p_league and t.is_commish and t.user_id is not null
             and not exists (select 1 from private.soccer_nudged z where z.game = 'host_fill' and z.game_id = g.id and z.team_id = t.id and z.gameweek = key) loop
    perform _pool_alert(h.id, 'pool_game', format('📣 %s %s %s and %s. Send the invite to the group chat now: a friend is in with just a name.',
      case g.kind when 'bracket' then 'The bracket' when 'rank' then 'Rank the teams' else g.title end,
      case g.kind when 'squares' then 'close' else 'locks' end, _when_et(g.lk),
      case people when 1 then 'you''re the only one in' when 2 then 'only two of you are in' else 'only three of you are in' end), '/?invite=1');
    insert into private.soccer_nudged (game, game_id, team_id, gameweek) values ('host_fill', g.id, h.id, key) on conflict do nothing;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public._pool_fill_nudge(int) from public, anon, authenticated;

-- a seat taken in a prediction pool: the host hears it, for the first eleven friends. An alert only, so its own errors
-- become warnings and never stop someone joining.
create or replace function public._pool_joined_alert() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare people int; h record;
begin
  begin
    if new.user_id is null or new.role <> 'gm' or new.is_commish then return new; end if;
    if tg_op = 'UPDATE' and old.user_id is not null then return new; end if;
    if (select kind from leagues where id = new.league_id) is distinct from 'predict' then return new; end if;
    people := (select count(*) from teams where league_id = new.league_id and role = 'gm' and user_id is not null);
    if people > 12 then return new; end if;
    for h in select t.id from teams t where t.league_id = new.league_id and t.is_commish and t.user_id is not null and t.id <> new.id loop
      perform _pool_alert(h.id, 'pool_game', format('🎉 %s joined the pool. %s in now%s', coalesce(nullif(btrim(new.gm_name), ''), 'A friend'), people,
        case when people < 4 then ': one more share in the group chat fills the room.' else '.' end), '/?invite=1');
    end loop;
  exception when others then
    raise warning '_pool_joined_alert: %', sqlerrm;
  end;
  return new;
end $$;
revoke execute on function public._pool_joined_alert() from public, anon, authenticated;
drop trigger if exists teams_pool_joined on public.teams;
create trigger teams_pool_joined after insert or update of user_id on public.teams
  for each row execute function public._pool_joined_alert();

-- the hourly pool job sends the two reminders too
create or replace function public.run_pool_drops() returns int
language sql security definer set search_path = public as $$
  select _pool_pack_refresh(current_league_id()) + _pool_pay_drops(current_league_id()) + _pool_nudge_closing(current_league_id()) + _soccer_nudge(current_league_id())
    + _pool_game_nudge(current_league_id()) + _squares_tick(null, current_league_id()) + _players_log(current_league_id()) + _players_recap(current_league_id()) + _players_settle(current_league_id()) + _props_auto(current_league_id()) + _pool_host_nudge(current_league_id()) + _pool_settle_nudge(current_league_id()) + _pool_feed_nudge(current_league_id()) + _streak_close(current_league_id()) + _sweep_tick(current_league_id()) + _wins_tick(current_league_id())
    + _pool_lock_eve(current_league_id()) + _pool_fill_nudge(current_league_id()) + _pool_mark()
$$;
revoke execute on function public.run_pool_drops() from public, anon, authenticated;
