-- The pool's week (docs/DEVELOPMENT.md §9.95, the ranked list's "pool recap cards"): who climbed, the call of the
-- week, the miss of the week, who made the most calls and the chirp everyone reacted to, as one read the pool's home
-- shows and a member shares as a picture.
--
-- The table only remembered where everyone stood when today began (`pool_standing.day_rank`), so "up three this week"
-- could not be said. `pool_standing_days` keeps each member's place as each day begins, for sixty days; the hourly
-- pool job (`_pool_mark`) writes the row when the day turns. `pool_week()` reads the last seven days from it.

-- ───────────── where everyone stood as each day began ─────────────
create table if not exists public.pool_standing_days (
  league_id int not null default current_league_id() references public.leagues (id),
  game text not null,                             -- as pool_standing: 'questions', 'game:<id>', 'survivor:<id>'...
  team_id int not null references public.teams (id) on delete cascade,
  day date not null,                              -- the league day (Eastern) this was the standing at the start of
  rank int not null,
  score numeric not null default 0,
  primary key (league_id, game, team_id, day)
);

do $$ begin
  alter table public.pool_standing_days enable row level security;
  if not exists (select 1 from pg_policy where polrelid = 'public.pool_standing_days'::regclass and polname = 'league_read') then
    create policy league_read on public.pool_standing_days for select to authenticated using (league_id = (select current_league_id()));
  end if;
  -- read through pool_week() only
  revoke all on public.pool_standing_days from anon, authenticated;
  grant all on public.pool_standing_days to service_role;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.pool_standing_days'::regclass and tgname = 'pool_standing_days_stamp_league') then
    create trigger pool_standing_days_stamp_league before insert on public.pool_standing_days for each row execute function public._stamp_league();
  end if;
end $$;

-- ───────────── the hourly look keeps the day's first standing ─────────────
-- As migration 169's, plus: the first look at a member in a game, and the first look of each new day, write where they
-- stood into pool_standing_days (the place the day began with), and days older than sixty are let go.
create or replace function public._pool_mark() returns int
language plpgsql security definer set search_path = public as $$
declare lid int := current_league_id(); d date := today_et(); r record; s pool_standing; n int := 0; turned boolean := false;
begin
  if lid is null or (select kind from leagues where id = lid) is distinct from 'predict' then return 0; end if;
  for r in select * from _pool_ranked() loop
    select * into s from pool_standing ps where ps.league_id = lid and ps.game = r.game and ps.team_id = r.team_id;
    if s.game is null then
      insert into pool_standing (league_id, game, team_id, rank, score, day_rank, day) values (lid, r.game, r.team_id, r.rank, r.score, r.rank, d);
      insert into pool_standing_days (league_id, game, team_id, day, rank, score) values (lid, r.game, r.team_id, d, r.rank, r.score)
        on conflict do nothing;
      continue;
    end if;
    if s.day <> d then
      s.day_rank := s.rank; s.day := d; turned := true;
      insert into pool_standing_days (league_id, game, team_id, day, rank, score) values (lid, r.game, r.team_id, d, s.rank, s.score)
        on conflict do nothing;
    end if;
    if r.status = 'open' and r.members >= 3 and r.score > 0 and r.rank < s.rank and (r.rank = 1 or s.rank - r.rank >= 3)
       and s.alerted is distinct from d then
      perform _pool_alert(r.team_id, 'pool_rank',
        case when r.rank = 1 then format('👑 You''re top of %s.', r.title)
             else format('📈 Up %s places to %s in %s.', s.rank - r.rank, _ordinal(r.rank), r.title) end, r.link);
      s.alerted := d;
      n := n + 1;
    end if;
    update pool_standing ps set rank = r.rank, score = r.score, day_rank = s.day_rank, day = s.day, alerted = s.alerted, updated_at = now()
    where ps.league_id = lid and ps.game = r.game and ps.team_id = r.team_id;
  end loop;
  if turned then
    delete from pool_standing_days x where x.league_id = lid and x.day < d - 60;
  end if;
  return n;
end $$;
revoke execute on function public._pool_mark() from public, anon, authenticated;

-- ───────────── the week, read ─────────────
-- The caller's pool over the last seven days: the main game's table with where each member stood as the week began
-- (null until the pool has a day on file), the call that paid most on a question settled in the week, the call that
-- cost most, who made the most calls, and the main room's most-reacted post (two reactions at least, as the chat's
-- chirp of the week). Names are left to the reader, which has the pool's members already.
create or replace function public.pool_week() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare lid int := current_league_id(); me int := my_team(); d date := (select today_et()); top text; since timestamptz := now() - interval '7 days';
  g jsonb; best jsonb; miss jsonb; busy jsonb; chirp jsonb; settled int; calls int;
begin
  if lid is null or me is null or (select kind from leagues where id = lid) is distinct from 'predict' then return null; end if;
  top := _pool_crown();

  select jsonb_build_object('key', top, 'kind', max(q.kind), 'title', max(q.title), 'members', max(q.members),
           'from', (select min(x.day) from pool_standing_days x where x.league_id = lid and x.game = top and x.day >= d - 6),
           'rows', jsonb_agg(jsonb_build_object('team_id', q.team_id, 'rank', q.rank, 'score', q.score,
                     'then_rank', w.rank, 'then_score', w.score) order by q.rank, q.team_id))
    into g
  from _pool_ranked() q
  left join lateral (select x.rank, x.score from pool_standing_days x
                     where x.league_id = lid and x.game = q.game and x.team_id = q.team_id and x.day >= d - 6
                     order by x.day limit 1) w on true
  where q.game = top;

  -- the call of the week: the most coins a right answer made on a question settled in the week
  select jsonb_build_object('team_id', p.team_id, 'market_id', m.id, 'title', m.title,
           'answer', (select o ->> 'label' from jsonb_array_elements(m.outcomes) o where o ->> 'key' = p.outcome),
           'won', p.paid, 'staked', greatest(p.cost, 0))
    into best
  from pool_positions p join pool_markets m on m.id = p.market_id
  where m.league_id = lid and m.status = 'resolved' and m.resolved_at > since and p.outcome = m.winner_key and p.paid > 0
    and p.paid - p.cost > 0
  order by p.paid - p.cost desc, p.team_id limit 1;

  -- the miss of the week: the most coins left on an answer that didn't happen
  select jsonb_build_object('team_id', p.team_id, 'market_id', m.id, 'title', m.title,
           'answer', (select o ->> 'label' from jsonb_array_elements(m.outcomes) o where o ->> 'key' = p.outcome),
           'lost', p.cost)
    into miss
  from pool_positions p join pool_markets m on m.id = p.market_id
  where m.league_id = lid and m.status = 'resolved' and m.resolved_at > since and p.outcome is distinct from m.winner_key
    and p.shares > 0 and p.cost > 0
  order by p.cost desc, p.team_id limit 1;

  select count(*) into settled from pool_markets m where m.league_id = lid and m.status = 'resolved' and m.resolved_at > since;
  select count(*) into calls from pool_trades t where t.league_id = lid and t.created_at > since;
  select jsonb_build_object('team_id', x.team_id, 'calls', x.n) into busy
  from (select t.team_id, count(*)::int n from pool_trades t where t.league_id = lid and t.created_at > since
        group by t.team_id order by count(*) desc, t.team_id limit 1) x
  where x.n >= 2;

  select jsonb_build_object('id', x.id, 'team_id', x.team_id, 'body', left(x.body, 240), 'reactions', x.n) into chirp
  from (select ms.id, ms.team_id, ms.body, count(*)::int n
        from messages ms join reactions r on r.message_id = ms.id
        where ms.league_id = lid and ms.channel = 'general' and ms.kind = 'user' and not ms.deleted and ms.created_at > since
          and ms.meta -> 'image' is null and ms.meta -> 'pool_card' is null
        group by ms.id, ms.team_id, ms.body order by count(*) desc, ms.id desc limit 1) x
  where x.n >= 2;

  return jsonb_build_object('to', d, 'game', g, 'best', best, 'miss', miss, 'busiest', busy, 'chirp', chirp,
                            'settled', settled, 'calls', calls);
end $$;
revoke execute on function public.pool_week() from public, anon;
grant execute on function public.pool_week() to authenticated;
