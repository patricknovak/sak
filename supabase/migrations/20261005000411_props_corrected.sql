-- A prop sheet whose game was corrected after it was done (docs/POOL-TYPES.md §2.10).
--
-- Found rehearsing the Super Bowl on a local database: the sheet is settled once, the moment its game is final. When the
-- feed then corrects the score, or the overtime quarter lands a run after the final, the table is worked out again on
-- every read but the winner kept on the game was not: the page crowned a member the table had second, and the chat never
-- said otherwise. `_props_recheck` reads the winner again on each feed run for a week after kickoff, and says so in the
-- chat when it changes. Safe to run again; deletes nothing.

create or replace function public._props_recheck(p_competition text) returns int
language plpgsql security definer set search_path = public as $$
declare g record; w int[]; n int := 0;
begin
  for g in select pg.id, pg.league_id, pg.winners, jsonb_array_length(pg.rules->'questions') nq, fx.home_club, fx.away_club
           from pool_games pg join fixtures fx on fx.id = (pg.rules->>'fixture')::bigint
           where pg.kind = 'props' and pg.status = 'done' and pg.competition = p_competition and fx.state = 'final'
             and fx.kickoff > now() - interval '7 days'
           order by pg.id loop
    -- the most right, then the closest total: the rule _props_tick settles by
    w := array(
      select x.team_id from _props_table(g.id) x where x.picked = 1 and x.points > 0
      and (x.points, -coalesce(x.tiebreak, 999)) = (select y.points, -coalesce(y.tiebreak, 999) from _props_table(g.id) y
        where y.picked = 1 order by y.points desc, coalesce(y.tiebreak, 999) limit 1)
      order by x.team_id);
    if w = array(select u from unnest(coalesce(g.winners, '{}')) u order by u) then continue; end if;
    update pool_games set winners = w where id = g.id;
    insert into messages (channel, kind, body, meta, league_id) values ('general', 'system',
      format('📋 The score of %s at %s was corrected, so the prop sheet was read again: %s.',
        (select coalesce(short, name) from clubs where id = g.away_club), (select coalesce(short, name) from clubs where id = g.home_club),
        case when cardinality(w) = 0 then 'nobody called one right'
          else format('%s won it, with %s of %s right', (select string_agg(tm.gm_name, ' and ' order by tm.gm_name) from teams tm where tm.id = any (w)),
            (select max(points) from _props_table(g.id) where picked = 1), g.nq) end),
      jsonb_build_object('pool_game', g.id), g.league_id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public._props_recheck(text) from public, anon, authenticated;

-- _props_tick as migration 214 left it, with the check at its end
create or replace function public._props_tick(p_competition text) returns int
language plpgsql security definer set search_path = public as $$
declare g pool_games; f fixtures; top record; t record; n int := 0; nq int; match text; w int[];
begin
  -- a sheet under way: the pool's split on each call goes in the log, once (made at the start)
  for g in select pg.* from pool_games pg join fixtures fx on fx.id = (pg.rules->>'fixture')::bigint
           where pg.kind = 'props' and pg.status = 'open' and pg.competition = p_competition and (fx.state <> 'scheduled' or fx.kickoff <= now()) loop
    perform _props_split_write(g.id);
  end loop;
  for g in select pg.* from pool_games pg join fixtures fx on fx.id = (pg.rules->>'fixture')::bigint
           where pg.kind = 'props' and pg.status = 'open' and pg.competition = p_competition
             and (fx.state in ('final', 'cancelled') or (fx.state = 'scheduled' and exists (select 1 from series s where s.id = fx.series_id and s.state = 'final'))) loop
    select * into f from fixtures where id = (g.rules->>'fixture')::bigint;
    match := format('%s at %s', (select coalesce(short, name) from clubs where id = f.away_club), (select coalesce(short, name) from clubs where id = f.home_club));
    if f.state <> 'final' then
      update predictions set status = 'void', scored_at = now() where kind = 'pool_split' and (subject->>'game')::bigint = g.id and status = 'open';
      update pool_games set status = 'done', winners = '{}' where id = g.id;
      insert into messages (channel, kind, body, meta, league_id) values ('general', 'system',
        format(case when f.state = 'cancelled' then '📋 %s was called off, so its prop sheet counts for nobody.'
                    else '📋 The series ended before %s, so its prop sheet counts for nobody.' end, match), jsonb_build_object('pool_game', g.id), g.league_id);
      n := n + 1;
      continue;
    end if;
    nq := jsonb_array_length(g.rules->'questions');
    -- each call's split is scored on its answer; one the score couldn't settle is void
    update predictions p set status = case when a.v is null then 'void' else 'scored' end,
      outcome = case when a.v is not null then (a.v = p.detail->>'fav')::int end,
      error = case when a.v is not null then (a.v = p.detail->>'fav')::int - p.predicted end, scored_at = now()
    from (select key, value v from jsonb_each_text(_props_answers(g.id))) a
    where p.kind = 'pool_split' and (p.subject->>'game')::bigint = g.id and p.subject->>'call' = a.key and p.status = 'open';
    select max(points) pts into top from _props_table(g.id) where picked = 1;
    update pool_games set status = 'done', winners = coalesce(array(
        select x.team_id from _props_table(g.id) x where x.picked = 1 and x.points = top.pts
          and coalesce(x.tiebreak, 999) = (select min(coalesce(y.tiebreak, 999)) from _props_table(g.id) y where y.picked = 1 and y.points = top.pts)
          and top.pts > 0), '{}')
    where id = g.id;
    insert into messages (channel, kind, body, meta, league_id) values ('general', 'system',
      case when top.pts > 0 then format('📋 The prop sheet on %s is done: %s, with %s of %s right.', match,
        (select string_agg(tm.gm_name, ' and ' order by tm.gm_name) from pool_games x join teams tm on tm.id = any (x.winners) where x.id = g.id), top.pts, nq)
      when exists (select 1 from pool_picks where game_id = g.id and thing = 'props') then format('📋 The prop sheet on %s is done, and nobody called one right.', match)
      else format('📋 The prop sheet on %s is done; nobody filled one in.', match) end,
      jsonb_build_object('pool_game', g.id), g.league_id);
    w := (select winners from pool_games where id = g.id);
    for t in select x.team_id, x.points from _props_table(g.id) x where x.picked = 1 loop
      perform _pool_alert(t.team_id, 'pool_game', format('📋 %s: you called %s of %s.%s', match, t.points, nq,
        case when t.team_id = any (w) then ' You won the sheet.' else '' end), '/picks?g=' || g.id);
    end loop;
    n := n + 1;
  end loop;
  -- and the sheets already done, against the score as it stands now (411)
  perform _props_recheck(p_competition);
  return n;
end $$;
revoke execute on function public._props_tick(text) from public, anon, authenticated;
