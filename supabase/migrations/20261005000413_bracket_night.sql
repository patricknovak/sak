-- The night the bracket opens, told to the people waiting on it (26 December 2026). A pool started in December for the
-- playoffs is promised its bracket "the night the field is set", and that night nobody heard. The host's only bell about
-- it (_pool_host_nudge) comes two days before the first game and only in a pool with that event's question pack, which
-- the NFL's playoffs don't have. Once the host adds the bracket, the friends hear nothing until the eve of the lock.
-- Two alerts from the hourly pool job, between 9 in the morning and 9 at night Eastern (the field is set near midnight):
--   * the host of a pool that follows the sport and has no game on its postseason: the bracket is open, one tap adds it.
--     Said once, and once more in the two days before the first game if it still isn't on.
--   * each member with nothing in, when a bracket has gone up in the last three days: it is open, and when it locks. Said
--     once. Not to the member who added it, and not once the lock is 30 hours off (_pool_lock_eve says it then).
-- The pages don't read this: the app and the site work the same without it. Safe to run twice.

create or replace function public._pool_bracket_night(p_league int, p_day boolean default null) returns int
language plpgsql security definer set search_path = public, private as $$
declare e record; g record; h record; n int := 0;
begin
  if p_league is distinct from current_league_id() then return 0; end if;
  if (select kind from leagues where id = p_league) is distinct from 'predict' then return 0; end if;
  -- nobody's phone goes off at midnight (p_day is the tests' own clock)
  if not coalesce(p_day, extract(hour from now() at time zone 'America/New_York') between 9 and 20) then return 0; end if;

  -- the postseason of a sport the pool follows (the same rule as playoffOf in src/lib/poolOwn.ts), its field just set
  for e in select c.id, c.name, x.starts_at, case when x.starts_at <= now() + interval '2 days' then 1 else 0 end key
           from competitions c
           cross join lateral (select min(s.starts_at) starts_at, min(s.round) round from series s where s.competition = c.id
                               and s.round = (select min(s1.round) from series s1 where s1.competition = c.id)) x
           where c.active and c.format = 'series' and x.starts_at > now() + interval '6 hours' and _bracket_ok(c.id, x.round)
             and exists (select 1 from pool_competitions() p where p.sport = case c.sport when 'ncaab' then 'nba' else c.sport end or p.sport = c.sport)
             and not exists (select 1 from pool_competitions() p where p.id = c.id)
             and not exists (select 1 from pool_games pg where pg.league_id = p_league and pg.competition = c.id) loop
    for h in select t.id from teams t where t.league_id = p_league and t.is_commish and t.user_id is not null
               and not exists (select 1 from private.soccer_nudged z where z.game = 'bracket_open:' || e.id and z.game_id = p_league and z.team_id = t.id and z.gameweek = e.key) loop
      perform _pool_alert(h.id, 'pool_game', format('🏆 The %s bracket is open. Your pool''s home has the button: one tap adds it, and the next sends the group the link. The first game is %s.',
        regexp_replace(regexp_replace(e.name, '\s+\d{4}(-\d{2})?$', ''), '^The ', ''), _when_et(e.starts_at)), '/');
      insert into private.soccer_nudged (game, game_id, team_id, gameweek) values ('bracket_open:' || e.id, p_league, h.id, e.key) on conflict do nothing;
      n := n + 1;
    end loop;
  end loop;

  -- a bracket the pool has just been given, to each member still to fill one in
  for g in select pg.id, pg.title, pg.created_by, _pool_lock_once(pg.id) lk from pool_games pg
           where pg.league_id = p_league and pg.kind = 'bracket' and pg.status = 'open' and pg.created_at > now() - interval '3 days' loop
    continue when g.lk is null or g.lk <= now() + interval '30 hours';
    for h in select t.id from teams t where t.league_id = p_league and t.role = 'gm' and t.user_id is not null and t.id is distinct from g.created_by
               and not exists (select 1 from pool_picks pk where pk.game_id = g.id and pk.team_id = t.id and pk.thing = 'bracket')
               and not exists (select 1 from private.soccer_nudged z where z.game = 'bracket_up' and z.game_id = g.id and z.team_id = t.id and z.gameweek = 0) loop
      perform _pool_alert(h.id, 'pool_game', format('🏆 %s is open in your pool. Fill yours in, all the way to the final. It locks %s.', g.title, _when_et(g.lk)), '/picks?g=' || g.id);
      insert into private.soccer_nudged (game, game_id, team_id, gameweek) values ('bracket_up', g.id, h.id, 0) on conflict do nothing;
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;
revoke execute on function public._pool_bracket_night(int, boolean) from public, anon, authenticated;

-- the hourly pool job (migration 394's list) sends them too
create or replace function public.run_pool_drops() returns int
language sql security definer set search_path = public as $$
  select _pool_pack_refresh(current_league_id()) + _pool_pay_drops(current_league_id()) + _pool_nudge_closing(current_league_id()) + _soccer_nudge(current_league_id())
    + _pool_game_nudge(current_league_id()) + _squares_tick(null, current_league_id()) + _players_log(current_league_id()) + _players_recap(current_league_id()) + _players_settle(current_league_id()) + _props_auto(current_league_id()) + _pool_host_nudge(current_league_id()) + _pool_settle_nudge(current_league_id()) + _pool_feed_nudge(current_league_id()) + _streak_close(current_league_id()) + _sweep_tick(current_league_id()) + _wins_tick(current_league_id())
    + _pool_lock_eve(current_league_id()) + _pool_fill_nudge(current_league_id()) + _pool_bracket_night(current_league_id()) + _pool_mark()
$$;
revoke execute on function public.run_pool_drops() from public, anon, authenticated;
