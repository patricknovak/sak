-- The NFL bracket from wild card weekend, with the league's reseeding (1 December 2026, for 10 January 2027).
--
-- The bracket (migration 185) follows a fixed tree: the winners of a round's first two series meet in the next round's
-- first. The NFL doesn't play that way. Seven teams a conference go in; the 1 seed sits out wild card weekend (2 v 7,
-- 3 v 6, 4 v 5), and the divisional round is RESEEDED: the 1 seed plays the lowest seed left, the other two play each
-- other. So the bracket could start only from the divisional round, after wild card weekend, while every NFL page
-- promised all 13 games picked before the first kickoff. Now it can start from the wild card round:
--
-- * The seeds: soccer-sync reads ESPN's NFL standings (`playoffSeed`) and sends them through nfl_seeds_set, which keeps
--   them on the competition (`competitions.detail.seeds`, {club id: {conf, seed}}) once all fourteen are known, and
--   stops changing them once the postseason is under way.
-- * The shape (`_bracket_reseeds`): rounds of 6, 4, 2 and 1 games, three wild card games and two divisional games in
--   each conference (the conference is the first word of the series' short name, 'AFC WC'), one championship each and
--   the Super Bowl. `_bracket_ok` says yes from the wild card round once that round's teams are set, every one of them
--   has its seed, the seeds pair 2 v 7, 3 v 6, 4 v 5, and each conference has a 1 seed: so the start page, the host's
--   desk and the rules offer and take it like any bracket, Classic scoring 1, 2, 4 and 8.
-- * The tree (`_bracket_tree` from the wild card round): each conference's games together, the AFC's first; a wild card
--   game goes on to its conference's divisional round, a divisional game to its championship, a championship to the
--   Super Bowl.
-- * A bracket is still {winners: {series id: club}}: a wild card winner for each wild card game; then, in each
--   conference, the 1 seed against the lowest seed the member sent through, in the conference's first divisional game,
--   and the other two in its second; the championship from those two winners and the Super Bowl from the champions
--   (`_bracket_reseed_pick`). The real divisional games may come out in the other order, so a pick in the divisional round
--   or later is RIGHT when its team won a game of that round, whichever game, and still possible while the team is in.
-- * The chances (`_bracket_runs`) play the conference out the same way: the real matchups once both are set, else
--   reseeded from the run's own wild card winners.
-- * A bracket from the divisional round, and every other event, run exactly as before.
-- * The pick itself is migration 376 (it replaces _pool_game_pick_as, whose body has deletes, so it goes in on its own);
--   `_bracket_reseed_ok` says no until 376 is live, so this one can go in first and change nothing anyone sees.
-- Safe to run twice.

-- ───────────── the seeds ─────────────

-- the conference of a series, from its short name ('AFC WC', 'NFC DIV'); none for the Super Bowl
create or replace function public._series_conf(p_short text) returns text
language sql immutable set search_path = public as $$
  select case when split_part(coalesce(p_short, ''), ' ', 1) in ('AFC', 'NFC') then split_part(p_short, ' ', 1) end
$$;
revoke execute on function public._series_conf(text) from public, anon, authenticated;

-- the seeds kept on the competition: each team's conference and seed
create or replace function public._bracket_seeds(p_competition text) returns table (club bigint, conf text, seed int)
language sql stable security definer set search_path = public as $$
  select e.key::bigint, e.value->>'conf', (e.value->>'seed')::int
  from competitions c
  cross join lateral jsonb_each(case when jsonb_typeof(c.detail->'seeds') = 'object' then c.detail->'seeds' else '{}'::jsonb end) e
  where c.id = p_competition and e.key ~ '^\d+$' and jsonb_typeof(e.value) = 'object'
$$;
revoke execute on function public._bracket_seeds(text) from public, anon, authenticated;

-- the feed's seeds, [{club: ESPN id, conf: 'AFC'|'NFC', seed: 1-7}]: kept only as a whole field (seven a conference,
-- each seed once, every team known), and never changed once the postseason is under way. Service role only (soccer-sync).
create or replace function public.nfl_seeds_set(p_competition text, p_seeds jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c competitions; m jsonb := '{}'; x jsonb; cid bigint; cf text; sd int;
begin
  select * into c from competitions where id = p_competition;
  if c.id is null then raise exception 'No such competition %', p_competition; end if;
  if jsonb_typeof(c.detail->'seeds') = 'object'
     and _round_under_way(p_competition, (select min(round) from series where competition = p_competition)) then
    return c.detail->'seeds';
  end if;
  for x in select * from jsonb_array_elements(case when jsonb_typeof(p_seeds) = 'array' then p_seeds else '[]'::jsonb end) loop
    cid := (select id from clubs where sport = c.sport and provider = c.provider and ext_id = x->>'club');
    cf := upper(x->>'conf');
    sd := case when x->>'seed' ~ '^\d+$' then (x->>'seed')::int end;
    if cid is null or cf not in ('AFC', 'NFC') or sd not between 1 and 7 then return null; end if;
    m := m || jsonb_build_object(cid::text, jsonb_build_object('conf', cf, 'seed', sd));
  end loop;
  if (select count(*) from jsonb_each(m)) <> 14
     or (select count(distinct (v.value->>'conf', v.value->>'seed')) from jsonb_each(m) v) <> 14 then
    return null;
  end if;
  update competitions set detail = coalesce(detail, '{}'::jsonb) || jsonb_build_object('seeds', m)
  where id = p_competition and detail->'seeds' is distinct from m;
  return m;
end $$;
revoke execute on function public.nfl_seeds_set(text, jsonb) from public, anon, authenticated;
grant execute on function public.nfl_seeds_set(text, jsonb) to service_role;

-- ───────────── the shape ─────────────

-- does a bracket from this round reseed: the NFL's 13 games from its wild card round (three wild card games and two
-- divisional games a conference, a championship each and the Super Bowl). Its teams needn't be known yet.
create or replace function public._bracket_reseeds(p_competition text, p_from int) returns boolean
language sql stable security definer set search_path = public as $$
  with s as (select round, _series_conf(short) conf from series where competition = p_competition)
  select coalesce(p_from = 1, false)
    and (select count(*) from s) = 13 and (select count(*) from s where round = 4) = 1
    and (select count(*) from s where round = 1 and conf = 'AFC') = 3 and (select count(*) from s where round = 1 and conf = 'NFC') = 3
    and (select count(*) from s where round = 2 and conf = 'AFC') = 2 and (select count(*) from s where round = 2 and conf = 'NFC') = 2
    and (select count(*) from s where round = 3 and conf = 'AFC') = 1 and (select count(*) from s where round = 3 and conf = 'NFC') = 1
$$;
revoke execute on function public._bracket_reseeds(text, int) from public, anon, authenticated;

-- can a reseeding bracket open: the wild card teams all set, each with its seed in its own conference, paired 2 v 7,
-- 3 v 6 and 4 v 5, and a 1 seed waiting in each conference
create or replace function public._bracket_reseed_ok(p_competition text, p_from int) returns boolean
language sql stable security definer set search_path = public as $$
  select _bracket_reseeds(p_competition, p_from)
    and not exists (select 1 from series x where x.competition = p_competition and x.round = 1 and (x.high_club is null or x.low_club is null))
    and not exists (select 1 from series x
                    left join _bracket_seeds(p_competition) a on a.club = x.high_club
                    left join _bracket_seeds(p_competition) b on b.club = x.low_club
                    where x.competition = p_competition and x.round = 1
                      and (a.seed is null or b.seed is null or a.seed + b.seed <> 9 or a.seed = 1 or b.seed = 1
                           or a.conf is distinct from _series_conf(x.short) or b.conf is distinct from _series_conf(x.short)))
    and (select count(*) from _bracket_seeds(p_competition) z where z.seed = 1 and z.conf = 'AFC') = 1
    and (select count(*) from _bracket_seeds(p_competition) z where z.seed = 1 and z.conf = 'NFC') = 1
    -- and the pick takes a reseeding bracket (migration 376): until it does, nothing offers one
    and exists (select 1 from pg_proc where proname = '_pool_game_pick_as' and pronamespace = 'public'::regnamespace
                and prosrc like '%_bracket_reseed_pick%')
$$;
revoke execute on function public._bracket_reseed_ok(text, int) from public, anon, authenticated;

-- can a bracket start from this round: every later round half the one before, down to a final of one, and the
-- starting round's clubs all set (migration 185); or the NFL from its wild card round, reseeded
create or replace function public._bracket_ok(p_competition text, p_from int) returns boolean
language sql stable security definer set search_path = public as $$
  with r as (select round, count(*) n from series where competition = p_competition and round >= p_from group by round)
  select coalesce(p_from is not null and exists (select 1 from r where round = p_from)
    and (select n from r where round = (select max(round) from r)) = 1
    and not exists (select 1 from r a where a.round > p_from and (select n from r b where b.round = a.round - 1) is distinct from a.n * 2)
    and (select count(distinct round) from r) = (select max(round) - p_from + 1 from r)
    and not exists (select 1 from series where competition = p_competition and round = p_from and (high_club is null or low_club is null)), false)
    or coalesce(_bracket_reseed_ok(p_competition, p_from), false)
$$;
revoke execute on function public._bracket_ok(text, int) from public, anon, authenticated;

-- the tree from a round: each series' position in its round and the series its winner goes on to. Reseeding, each
-- conference's games sit together (the AFC's first), a wild card game goes on to its conference's divisional round (its
-- first game: who meets whom there is the member's own reseeding), a divisional game to its championship, a
-- championship to the Super Bowl.
create or replace function public._bracket_tree(p_competition text, p_from int)
returns table (series_id bigint, round int, pos int, next_id bigint)
language sql stable security definer set search_path = public as $$
  with rs as (select coalesce(_bracket_reseeds(p_competition, p_from), false) on_),
  s as (select x.id, x.round, _series_conf(x.short) conf,
          (row_number() over (partition by x.round order by (select on_ from rs) and _series_conf(x.short) = 'NFC', x.sort, x.id) - 1)::int pos,
          (row_number() over (partition by x.round, _series_conf(x.short) order by x.sort, x.id) - 1)::int cpos
        from series x where x.competition = p_competition and x.round >= p_from)
  select a.id, a.round, a.pos,
    case when (select on_ from rs)
      then (select b.id from s b where b.round = a.round + 1 and (a.round = 3 or b.conf = a.conf) and (a.round <> 1 or b.cpos = 0))
      else (select b.id from s b where b.round = a.round + 1 and b.pos = a.pos / 2) end
  from s a
$$;
revoke execute on function public._bracket_tree(text, int) from public, anon, authenticated;

-- ───────────── the pick ─────────────

-- a reseeding bracket checked and put in order: a winner for each wild card game, then in each conference the 1 seed
-- against the lowest seed the member sent through (the conference's first divisional game) and the other two (its
-- second), the championship from those two winners, the Super Bowl from the champions
create or replace function public._bracket_reseed_pick(p_competition text, p_winners jsonb) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cf text; ord jsonb := '{}'; t record; w bigint; wc bigint[]; bye bigint; low_c bigint; rest bigint[]; d bigint[];
  dw bigint[]; champ bigint[] := '{}'; cc bigint; sb bigint;
begin
  if jsonb_typeof(p_winners) is distinct from 'object' then raise exception 'Pick a winner for every game'; end if;
  foreach cf in array array['AFC', 'NFC'] loop
    wc := '{}';
    for t in select x.id, x.high_club, x.low_club from series x
             where x.competition = p_competition and x.round = 1 and _series_conf(x.short) = cf order by x.sort, x.id loop
      w := case when p_winners->>t.id::text ~ '^\d+$' then (p_winners->>t.id::text)::bigint end;
      if w is null then raise exception 'Pick a winner for every game'; end if;
      if w not in (t.high_club, t.low_club) then raise exception 'Pick one of the two teams'; end if;
      ord := ord || jsonb_build_object(t.id::text, w);
      wc := wc || w;
    end loop;
    -- the 1 seed plays the lowest seed left; the other two play each other
    bye := (select z.club from _bracket_seeds(p_competition) z where z.conf = cf and z.seed = 1);
    low_c := (select z.club from _bracket_seeds(p_competition) z where z.club = any (wc) order by z.seed desc limit 1);
    rest := array(select z.club from _bracket_seeds(p_competition) z where z.club = any (wc) and z.club <> low_c order by z.seed);
    if bye is null or low_c is null or cardinality(rest) <> 2 then raise exception 'The seeds aren''t in yet'; end if;
    d := array(select x.id from series x where x.competition = p_competition and x.round = 2 and _series_conf(x.short) = cf order by x.sort, x.id);
    dw := array[case when p_winners->>d[1]::text ~ '^\d+$' then (p_winners->>d[1]::text)::bigint end,
                case when p_winners->>d[2]::text ~ '^\d+$' then (p_winners->>d[2]::text)::bigint end];
    if dw[1] is null or dw[2] is null then raise exception 'Pick a winner for every game'; end if;
    if dw[1] not in (bye, low_c) or dw[2] not in (rest[1], rest[2]) then raise exception 'A team goes on only from a game it was picked to win'; end if;
    ord := ord || jsonb_build_object(d[1]::text, dw[1], d[2]::text, dw[2]);
    cc := (select x.id from series x where x.competition = p_competition and x.round = 3 and _series_conf(x.short) = cf);
    w := case when p_winners->>cc::text ~ '^\d+$' then (p_winners->>cc::text)::bigint end;
    if w is null then raise exception 'Pick a winner for every game'; end if;
    if w not in (dw[1], dw[2]) then raise exception 'A team goes on only from a game it was picked to win'; end if;
    ord := ord || jsonb_build_object(cc::text, w);
    champ := champ || w;
  end loop;
  sb := (select x.id from series x where x.competition = p_competition and x.round = 4);
  w := case when p_winners->>sb::text ~ '^\d+$' then (p_winners->>sb::text)::bigint end;
  if w is null then raise exception 'Pick a winner for every game'; end if;
  if w not in (champ[1], champ[2]) then raise exception 'A team goes on only from a game it was picked to win'; end if;
  return ord || jsonb_build_object(sb::text, w);
end $$;
revoke execute on function public._bracket_reseed_pick(text, jsonb) from public, anon, authenticated;


-- ───────────── the table, the board and the chances ─────────────

-- the table (migration 228): points for each right winner, the most still possible, right winners, whether a bracket is
-- in, and the tiebreaker's miss. Reseeding, a pick is right once its team won a game of that round, whichever game, and
-- still possible while the team hasn't been knocked out.
create or replace function public._bracket_table(p_game bigint)
returns table (team_id int, points int, possible int, right_calls int, exact int, picked int, tiebreak int)
language sql stable security definer set search_path = public as $$
  with g as (select * from pool_games where id = p_game and kind = 'bracket'),
  rs as (select coalesce(_bracket_reseeds(g.competition, (g.rules->>'from_round')::int), false) on_ from g),
  tree as (select t.* from g cross join lateral _bracket_tree(g.competition, (g.rules->>'from_round')::int) t),
  ser as (select s.*, coalesce((g.rules->'points'->>s.round::text)::int, 1) pts from g join tree t on true join series s on s.id = t.series_id),
  -- the bonus for the games (migration 228)
  gb as (select coalesce((g.rules->>'games_bonus')::int, 0) b from g),
  locked as (select coalesce(_rank_lock(g.id) <= now(), false) l from g),
  picks as (select pk.team_id, e.key::bigint sid, (e.value #>> '{}')::bigint club, (pk.pick->'lengths'->>e.key)::int len
            from g join pool_picks pk on pk.game_id = g.id and pk.thing = 'bracket' cross join lateral jsonb_each(pk.pick->'winners') e),
  -- a club is out once it has lost a series of the event
  gone as (select case when s.winner = s.high_club then s.low_club else s.high_club end club
           from g join series s on s.competition = g.competition where s.state = 'final' and s.winner is not null),
  -- each round's winners, for a reseeding bracket
  wonr as (select s.round, s.winner club from g join series s on s.competition = g.competition where s.state = 'final' and s.winner is not null),
  scored as (select p.team_id, s.pts,
               case when (select on_ from rs) then exists (select 1 from wonr w where w.round = s.round and w.club = p.club)
                    else s.state = 'final' and s.winner = p.club end rt,
               case when (select on_ from rs)
                    then not exists (select 1 from wonr w where w.round = s.round and w.club = p.club) and p.club not in (select club from gone)
                    else s.state <> 'final' and p.club not in (select club from gone)
                      and (s.high_club is null or s.low_club is null or p.club in (s.high_club, s.low_club)) end live,
               -- the games called: right once the series went exactly that long; still possible while the other side
               -- hasn't won more games than that length leaves it
               (select b from gb) > 0 and s.best_of > 1 and p.len is not null and s.state = 'final' and s.winner = p.club
                 and p.len = s.high_wins + s.low_wins len_rt,
               (select b from gb) > 0 and s.best_of > 1 and p.len is not null and s.state <> 'final' and p.club not in (select club from gone)
                 and (s.high_club is null or s.low_club is null
                      or (p.club in (s.high_club, s.low_club) and p.len - (s.best_of / 2 + 1) >= case when p.club = s.high_club then s.low_wins else s.high_wins end)) len_live
             from picks p join ser s on s.id = p.sid),
  ws as (select f.home_score + f.away_score runs from g join series s on s.competition = g.competition join fixtures f on f.series_id = s.id
         where s.round = (select max(round) from ser) and s.state = 'final' and f.state = 'final' order by f.kickoff desc limit 1)
  select tm.id::int,
    (coalesce((select sum(sc.pts) from scored sc where sc.team_id = tm.id and sc.rt), 0)
      + (select b from gb) * (select count(*) from scored sc where sc.team_id = tm.id and sc.len_rt))::int,
    (coalesce((select sum(sc.pts) from scored sc where sc.team_id = tm.id and (sc.rt or sc.live)), 0)
      + (select b from gb) * (select count(*) from scored sc where sc.team_id = tm.id and (sc.len_rt or sc.len_live))
      -- no bracket in yet: all of it, until the lock
      + case when not exists (select 1 from picks p where p.team_id = tm.id) and not (select l from locked)
             then (select coalesce(sum(pts), 0) + (select b from gb) * count(*) filter (where best_of > 1) from ser) else 0 end)::int,
    (select count(*) from scored sc where sc.team_id = tm.id and sc.rt)::int,
    -- the series called to the game
    (select count(*) from scored sc where sc.team_id = tm.id and sc.len_rt)::int,
    (exists (select 1 from g join pool_picks pk on pk.game_id = g.id and pk.team_id = tm.id and pk.thing = 'bracket'))::int,
    (select abs((pk.pick->>'runs')::int - (select runs from ws)) from g join pool_picks pk on pk.game_id = g.id
     where pk.team_id = tm.id and pk.thing = 'tiebreak' and (select runs from ws) is not null)::int
  from g join teams tm on tm.league_id = g.league_id and tm.role = 'gm'
$$;
revoke execute on function public._bracket_table(bigint) from public, anon, authenticated;

-- the board (migration 228), with each series' conference and, reseeding, the seeds and each conference's 1 seed
-- (who sits out the wild card round), so the site can pair the divisional round as the member's picks reseed it
create or replace function public._bracket_board(p_game bigint, p_me int) returns jsonb
language sql stable security definer set search_path = public as $$
  with g as (select * from pool_games where id = p_game and kind = 'bracket'),
  lk as (select _rank_lock(g.id) l from g),
  rs as (select coalesce(_bracket_reseeds(g.competition, (g.rules->>'from_round')::int), false) on_ from g),
  tree as (select t.* from g cross join lateral _bracket_tree(g.competition, (g.rules->>'from_round')::int) t),
  fin as (select series_id from tree where next_id is null)
  select jsonb_build_object(
    'locks_at', (select l from lk), 'locked', coalesce((select l from lk) <= now(), false),
    'series', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'round', s.round, 'label', regexp_replace(s.label, '^(AL|NL|AFC|NFC) ', ''),
        'short', s.short, 'conf', _series_conf(s.short), 'best_of', s.best_of, 'pos', t.pos, 'next', t.next_id,
        'high', _club_json(s.high_club), 'low', _club_json(s.low_club), 'high_wins', s.high_wins, 'low_wins', s.low_wins,
        'winner', s.winner, 'state', s.state, 'starts_at', s.starts_at, 'points', coalesce((g.rules->'points'->>s.round::text)::int, 1))
        order by s.round, t.pos) from tree t join series s on s.id = t.series_id, g), '[]'),
    'mine', (select pk.pick->'winners' from g join pool_picks pk on pk.game_id = g.id and pk.team_id = p_me and pk.thing = 'bracket'),
    -- the games called, and what calling them is worth (migration 228)
    'lengths', (select pk.pick->'lengths' from g join pool_picks pk on pk.game_id = g.id and pk.team_id = p_me and pk.thing = 'bracket'),
    'games_bonus', (select coalesce((g.rules->>'games_bonus')::int, 0) from g),
    'picked', (select count(*) from g join pool_picks pk on pk.game_id = g.id and pk.thing = 'bracket'),
    -- everyone's champion, once the bracket locks
    'champions', case when coalesce((select l from lk) <= now(), false) then
      coalesce((select jsonb_agg(jsonb_build_object('team_id', pk.team_id, 'club', (pk.pick->'winners'->>(select series_id from fin)::text)::bigint) order by pk.team_id)
                from g join pool_picks pk on pk.game_id = g.id and pk.thing = 'bracket'), '[]') end,
    'tiebreak', jsonb_build_object('locks_at', (select l from lk), 'locked', coalesce((select l from lk) <= now(), false),
      'mine', (select (pk.pick->>'runs')::int from g join pool_picks pk on pk.game_id = g.id and pk.team_id = p_me and pk.thing = 'tiebreak'),
      'label', (select regexp_replace(s.label, '^(AL|NL) ', '') from fin join series s on s.id = fin.series_id)),
    -- reseeding (migration 375): every seed, and the 1 seeds with their conference
    'reseed', case when (select on_ from rs) then jsonb_build_object(
      'seeds', coalesce((select jsonb_object_agg(z.club::text, z.seed) from g, _bracket_seeds(g.competition) z), '{}'),
      'byes', coalesce((select jsonb_agg(jsonb_build_object('conf', z.conf, 'club', _club_json(z.club)) order by z.conf)
                        from g, _bracket_seeds(g.competition) z where z.seed = 1), '[]')) end)
$$;
revoke execute on function public._bracket_board(bigint, int) from public, anon, authenticated;

-- a reseeding bracket's runs, for the chances: each run plays the wild card round, then each conference's divisional
-- round as the run's own wild card winners reseed it (the real games once both are set), the championships and the
-- Super Bowl the same way, a game not yet played at even odds
create or replace function public._bracket_reseed_runs(p_game bigint, p_runs int default 1000)
returns table (s int, sid bigint, winner bigint)
language plpgsql volatile security definer set search_path = public as $$
declare g pool_games; cf text; x record; r int; ci int; i int; k int; a bigint; b bigint; lo_c bigint; hi2 bigint; lo2 bigint;
  -- three wild card games a conference (1 to 3 the AFC, 4 to 6 the NFC), two divisional games (1, 2 and 3, 4), one
  -- championship (1, 2), the Super Bowl
  wid bigint[] := '{}'; whi bigint[] := '{}'; wlo bigint[] := '{}'; wwin bigint[] := '{}';
  did bigint[] := '{}'; dhi bigint[] := '{}'; dlo bigint[] := '{}'; dwin bigint[] := '{}';
  cid bigint[] := '{}'; chi bigint[] := '{}'; clo bigint[] := '{}'; cwin bigint[] := '{}';
  bye bigint[] := '{}'; sc bigint[] := '{}'; sv int[] := '{}'; sbx series;
  ww bigint[]; dw bigint[]; cw bigint[]; real_d boolean; sa int; sb int;
begin
  select * into g from pool_games where id = p_game and kind = 'bracket';
  if g.id is null then return; end if;
  foreach cf in array array['AFC', 'NFC'] loop
    for x in select * from series z where z.competition = g.competition and z.round = 1 and _series_conf(z.short) = cf order by z.sort, z.id loop
      wid := wid || x.id; whi := whi || x.high_club; wlo := wlo || x.low_club; wwin := wwin || case when x.state = 'final' then x.winner end;
    end loop;
    for x in select * from series z where z.competition = g.competition and z.round = 2 and _series_conf(z.short) = cf order by z.sort, z.id loop
      did := did || x.id; dhi := dhi || x.high_club; dlo := dlo || x.low_club; dwin := dwin || case when x.state = 'final' then x.winner end;
    end loop;
    for x in select * from series z where z.competition = g.competition and z.round = 3 and _series_conf(z.short) = cf loop
      cid := cid || x.id; chi := chi || x.high_club; clo := clo || x.low_club; cwin := cwin || case when x.state = 'final' then x.winner end;
    end loop;
    bye := bye || (select z.club from _bracket_seeds(g.competition) z where z.conf = cf and z.seed = 1);
  end loop;
  for x in select * from _bracket_seeds(g.competition) loop sc := sc || x.club; sv := sv || x.seed; end loop;
  select * into sbx from series z where z.competition = g.competition and z.round = 4;
  if cardinality(wid) <> 6 or cardinality(did) <> 4 or cardinality(cid) <> 2 or sbx.id is null then return; end if;
  for r in 1 .. greatest(p_runs, 1) loop
    cw := '{}';
    for ci in 1 .. 2 loop
      ww := '{}';
      for i in 1 .. 3 loop
        k := (ci - 1) * 3 + i;
        ww := ww || coalesce(wwin[k], case when random() < 0.5 then whi[k] else wlo[k] end);
        s := r; sid := wid[k]; winner := ww[i]; return next;
      end loop;
      -- the lowest seed through, and the other two in seed order
      lo_c := null; hi2 := null; lo2 := null; sa := -1;
      for i in 1 .. 3 loop
        sb := coalesce(sv[array_position(sc, ww[i])], 0);
        if sb > sa then sa := sb; lo_c := ww[i]; end if;
      end loop;
      for i in 1 .. 3 loop
        continue when ww[i] = lo_c;
        if hi2 is null then hi2 := ww[i];
        elsif coalesce(sv[array_position(sc, ww[i])], 0) < coalesce(sv[array_position(sc, hi2)], 0) then lo2 := hi2; hi2 := ww[i];
        else lo2 := ww[i]; end if;
      end loop;
      real_d := dhi[(ci - 1) * 2 + 1] is not null and dlo[(ci - 1) * 2 + 1] is not null and dhi[(ci - 1) * 2 + 2] is not null and dlo[(ci - 1) * 2 + 2] is not null;
      dw := '{}';
      for i in 1 .. 2 loop
        k := (ci - 1) * 2 + i;
        if real_d then a := dhi[k]; b := dlo[k];
        elsif i = 1 then a := bye[ci]; b := lo_c;
        else a := hi2; b := lo2; end if;
        dw := dw || case when real_d and dwin[k] is not null then dwin[k] when random() < 0.5 then a else b end;
        s := r; sid := did[k]; winner := dw[i]; return next;
      end loop;
      if chi[ci] is not null and clo[ci] is not null then a := chi[ci]; b := clo[ci]; else a := dw[1]; b := dw[2]; end if;
      cw := cw || case when chi[ci] is not null and clo[ci] is not null and cwin[ci] is not null then cwin[ci] when random() < 0.5 then a else b end;
      s := r; sid := cid[ci]; winner := cw[ci]; return next;
    end loop;
    if sbx.high_club is not null and sbx.low_club is not null then a := sbx.high_club; b := sbx.low_club; else a := cw[1]; b := cw[2]; end if;
    s := r; sid := sbx.id;
    winner := case when sbx.high_club is not null and sbx.low_club is not null and sbx.state = 'final' then sbx.winner when random() < 0.5 then a else b end;
    return next;
  end loop;
end $$;
revoke execute on function public._bracket_reseed_runs(bigint, int) from public, anon, authenticated;

-- the chances (migration 186): a reseeding bracket's runs
create or replace function public._bracket_runs(p_game bigint, p_runs int default 1000)
returns table (s int, sid bigint, winner bigint)
language plpgsql volatile security definer set search_path = public as $$
declare g pool_games; ids bigint[] := '{}'; nexts bigint[] := '{}'; hi bigint[] := '{}'; lo bigint[] := '{}'; win bigint[] := '{}';
  ph numeric[] := '{}'; f1 int[] := '{}'; f2 int[] := '{}'; wv bigint[]; n int; i int; j int; r int; k int; a int; b int; p numeric; x record;
begin
  select * into g from pool_games where id = p_game and kind = 'bracket';
  if g.id is null then return; end if;
  -- the NFL reseeds after its wild card round (migration 375)
  if _bracket_reseeds(g.competition, (g.rules->>'from_round')::int) then
    return query select q.s, q.sid, q.winner from _bracket_reseed_runs(p_game, p_runs) q;
    return;
  end if;
  for x in select t.series_id, t.next_id, se.high_club, se.low_club, se.winner, se.state, se.best_of / 2 + 1 need, se.high_wins, se.low_wins
           from _bracket_tree(g.competition, (g.rules->>'from_round')::int) t join series se on se.id = t.series_id order by t.round, t.pos loop
    ids := ids || x.series_id; nexts := nexts || x.next_id; hi := hi || x.high_club; lo := lo || x.low_club;
    win := win || case when x.state = 'final' then x.winner end;
    -- the higher seed's chance to take a set series from where it stands, at even odds a game
    p := 0.5;
    if x.high_club is not null and x.low_club is not null and x.state <> 'final' then
      a := x.need - x.high_wins; b := x.need - x.low_wins; p := 0;
      if a <= 0 then p := 1; elsif b <= 0 then p := 0;
      else for k in a .. a + b - 1 loop p := p + (factorial(k - 1) / (factorial(a - 1) * factorial(k - a)))::numeric / power(2, k); end loop; end if;
    end if;
    ph := ph || p;
  end loop;
  n := coalesce(array_length(ids, 1), 0);
  -- each series' two feeders, once (the tree's order puts them before it)
  for i in 1 .. n loop
    f1 := f1 || null::int; f2 := f2 || null::int;
    for j in 1 .. n loop
      if nexts[j] = ids[i] then
        if f1[i] is null then f1[i] := j; else f2[i] := j; end if;
      end if;
    end loop;
  end loop;
  for r in 1 .. greatest(p_runs, 1) loop
    wv := win;
    for i in 1 .. n loop
      if wv[i] is null then
        -- its own clubs once set, else the winners drawn below it
        wv[i] := case when random() < ph[i] then coalesce(hi[i], wv[f1[i]]) else coalesce(lo[i], wv[f2[i]]) end;
      end if;
      s := r; sid := ids[i]; winner := wv[i];
      return next;
    end loop;
  end loop;
end $$;
revoke execute on function public._bracket_runs(bigint, int) from public, anon, authenticated;

create or replace function public._bracket_chances(p_game bigint, p_runs int default 1000)
returns table (team_id int, chance numeric)
language sql volatile security definer set search_path = public as $$
  with g as (select * from pool_games where id = p_game and kind = 'bracket'),
  members as (select tm.id from teams tm, g where tm.league_id = g.league_id and tm.role = 'gm'),
  pts as (select m.id, coalesce(t.points, 0) points from members m left join _bracket_table(p_game) t on t.team_id = m.id),
  rs as (select coalesce(_bracket_reseeds(g.competition, (g.rules->>'from_round')::int), false) on_ from g),
  open_s as (select se.id, se.round, coalesce((g.rules->'points'->>se.round::text)::int, 1) v from g
             cross join lateral _bracket_tree(g.competition, (g.rules->>'from_round')::int) t join series se on se.id = t.series_id
             where se.state <> 'final'),
  picks as (select pk.team_id, e.key::bigint sid, (e.value #>> '{}')::bigint club, (select x.round from series x where x.id = e.key::bigint) round
            from g join pool_picks pk on pk.game_id = g.id and pk.thing = 'bracket' cross join lateral jsonb_each(pk.pick->'winners') e),
  runs as (select * from _bracket_runs(p_game, p_runs)),
  -- reseeding, a pick scores in its round whichever game its team wins there (migration 375)
  gain as (select r.s, p.team_id, sum(o.v) w from runs r join open_s o on o.id = r.sid
           join picks p on p.club = r.winner and case when (select on_ from rs) then p.round = o.round else p.sid = r.sid end group by 1, 2),
  total as (select r.s, p.id team_id, p.points + coalesce(ga.w, 0) t
            from (select distinct s from runs) r cross join pts p left join gain ga on ga.s = r.s and ga.team_id = p.id),
  top as (select s, max(t) t from total group by s),
  won as (select tt.s, tt.team_id, 1.0 / count(*) over (partition by tt.s) credit from total tt join top on top.s = tt.s and top.t = tt.t)
  select p.id, round(coalesce(sum(w.credit), 0) / greatest(p_runs, 1), 3)
  from pts p left join won w on w.team_id = p.id group by p.id
$$;
revoke execute on function public._bracket_chances(bigint, int) from public, anon, authenticated;
