-- A bracket's (or Pick the series') winner is the table's first place, the tiebreak included (1 December 2026).
-- `_pool_game_series_done` crowned every member level on points when the last series ended, while the scoreboard
-- (`_pool_ranked`) and the bracket's own page break that tie on the miss against the final's total: the table said one
-- name and the "done" line and `winners` said two. Now the winners are the members level on points who are also level
-- on the best tiebreak (a member with no tiebreak in loses it to one with), and only when everyone level on points has
-- no tiebreak at all are they all winners, as before. Safe to run twice.
create or replace function public._pool_game_series_done() returns trigger
language plpgsql security definer set search_path = public as $$
declare g pool_games; p record; firsts int[]; n int; total int; exact_n int; wname text; games int; last_r int; top record;
begin
  if new.state <> 'final' or new.winner is null then return new; end if;
  if old.state = 'final' and old.winner is not distinct from new.winner and old.high_wins = new.high_wins and old.low_wins = new.low_wins then return new; end if;
  wname := (select name from clubs where id = new.winner);
  games := new.high_wins + new.low_wins;
  select max(round) into last_r from series where competition = new.competition;
  -- the sweepstake is crowned by who holds the champion, not by points (`_sweep_tick`)
  for g in select * from pool_games where competition = new.competition and status = 'open' and new.round >= (rules->>'from_round')::int and kind <> 'sweep' loop
    if g.kind = 'series' and not (new.id = any (g.posted)) then
      select count(*), count(*) filter (where (pick->>'winner')::bigint = new.winner), count(*) filter (where (pick->>'winner')::bigint = new.winner and (pick->>'games')::int = games)
      into total, n, exact_n from pool_picks where game_id = g.id and thing = 's:' || new.id;
      if total > 0 then
        insert into messages (channel, kind, body, meta, league_id) values ('general', 'system',
          format('🏁 %s win the %s in %s. %s of %s called it%s.', wname, coalesce(new.short, new.label), games, n, total,
                 case when exact_n > 0 then format(', %s with the length', exact_n) else '' end),
          jsonb_build_object('pool_game', g.id, 'series', new.id), g.league_id);
        for p in select team_id, (pick->>'winner')::bigint w, (pick->>'games')::int k from pool_picks where game_id = g.id and thing = 's:' || new.id loop
          perform _pool_alert(p.team_id, 'pool_game', case when p.w = new.winner
            then format('✅ You called it: %s in %s%s. +%s', wname, games, case when p.k = games then ', length and all' else '' end,
                        _series_pick_points(g.rules, new.round, p.w, p.k, new.winner, games))
            else format('❌ %s win the %s in %s.', wname, coalesce(new.short, new.label), games) end, '/picks?g=' || g.id);
        end loop;
      end if;
      update pool_games set posted = posted || new.id where id = g.id;
    end if;
    -- the last round is done: the game's winners
    if new.round = last_r and not exists (select 1 from series where competition = new.competition and round = last_r and state <> 'final') then
      -- first place as the table ranks it: most points, then the smallest tiebreak miss (none counts last)
      firsts := array(select x.team_id from (select t.team_id, t.points, rank() over (order by t.points desc, t.tiebreak asc nulls last) r
                                             from _pool_game_table(g.id) t) x
                      where x.r = 1 and x.points > 0 order by x.team_id);
      select string_agg(tm.gm_name, ' and ' order by tm.gm_name) names, max(t.points) pts into top
      from _pool_game_table(g.id) t join teams tm on tm.id = t.team_id
      where t.team_id = any (firsts);
      update pool_games set status = 'done', winners = firsts
      where id = g.id;
      if top.names is not null then
        insert into messages (channel, kind, body, meta, league_id) values ('general', 'system',
          format('🏆 %s is done: %s, with %s points.', g.title, top.names, top.pts), jsonb_build_object('pool_game', g.id), g.league_id);
      end if;
    end if;
  end loop;
  return new;
end $$;
revoke execute on function public._pool_game_series_done() from public, anon, authenticated;
