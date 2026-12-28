-- Blocking someone from a fan board (docs/DEVELOPMENT.md §9.154). The chats and lounges had it (migration 398); a fan
-- board, open to everyone, had only Report, and Apple's rule 1.2 asks for both wherever people write to each other.
--
-- * fan_block(post): blocks whoever wrote a fan post, by account, in the same list as the chats and lounges, so they are
--   gone from those too, and chat_unblock_all() lets them go.
-- * fan_board() and fan_index() and the top posts of fan_pulse() leave out what a blocked person wrote. fan_board() says
--   `block` on a post whose writer the reader may block; the site shows the button only then, so nothing depends on
--   which of the two goes live first.
-- Nothing is deleted or changed in what anyone wrote.

create or replace function public._fan_blocked(p_id bigint) returns boolean
language sql stable security definer set search_path = public, private as $$
  select auth.uid() is not null and exists (select 1 from fan_authors a join chat_blocks b on b.blocked = a.user_id
                 where a.id = p_id and b.blocker = auth.uid())
$$;
revoke execute on function public._fan_blocked(bigint) from public, anon, authenticated;

create or replace function public.fan_block(p_post bigint) returns boolean
language plpgsql security definer set search_path = public, private as $$
declare who uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select user_id into who from fan_authors where id = p_post;
  if who is null then return false; end if;
  if who = auth.uid() then raise exception 'That''s your own post'; end if;
  insert into chat_blocks (blocker, blocked) values (auth.uid(), who) on conflict do nothing;
  return true;
end $$;
revoke execute on function public.fan_block(bigint) from public, anon;
grant execute on function public.fan_block(bigint) to authenticated;

create or replace function public.fan_board(p_club text, p_kind text default null, p_sort text default 'hot',
  p_limit int default 30, p_offset int default 0, p_league text default 'nhl') returns jsonb
language sql stable security definer set search_path = public, private as $$
  with me as (select auth.uid() uid, is_platform_admin() admin),
  ranked as (
    select p.*, row_number() over (order by
      case when p_sort = 'new' then p.id end desc nulls last,
      case when p_sort = 'top' then p.ups - p.downs end desc nulls last,
      case when coalesce(p_sort, 'hot') not in ('new', 'top')
        then (p.ups - p.downs + 1) / power(extract(epoch from now() - p.created_at) / 3600 + 2, 1.5) end desc nulls last,
      p.id desc) n
    from fan_posts p where p.league = p_league and p.club = p_club and (p_kind is null or p.kind = p_kind) and not _fan_blocked(p.id))
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'league', r.league, 'club', r.club, 'kind', r.kind, 'topic', r.topic,
      'title', r.title, 'body', r.body, 'source', r.source, 'author', r.author, 'season', r.season, 'ups', r.ups, 'downs', r.downs,
      'status', r.status, 'note', r.note, 'at', r.created_at,
      'mine', (select v.value from fan_votes v where v.post_id = r.id and v.user_id = me.uid),
      'own', exists (select 1 from fan_authors a where a.id = r.id and a.user_id = me.uid),
      'block', me.uid is not null and exists (select 1 from fan_authors a where a.id = r.id and a.user_id <> me.uid),
      'reports', case when me.admin then (select count(*) from fan_reports x where x.post_id = r.id) end) order by r.n), '[]'::jsonb)
  from ranked r cross join me
  where r.n > greatest(coalesce(p_offset, 0), 0) and r.n <= greatest(coalesce(p_offset, 0), 0) + least(greatest(coalesce(p_limit, 30), 1), 100)
$$;
revoke execute on function public.fan_board(text, text, text, int, int, text) from public;
grant execute on function public.fan_board(text, text, text, int, int, text) to anon, authenticated;

create or replace function public.fan_pulse(p_club text, p_season int default null, p_league text default 'nhl') returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
declare s int := coalesce(p_season, _fan_season(p_league)); out jsonb;
begin
  if not _fan_club_ok(p_league, p_club) then raise exception 'Pick a club'; end if;
  select jsonb_build_object(
    'league', p_league, 'club', p_club, 'season', s, 'at', now(),
    'people', (select count(distinct u) from (
        select a.user_id u from fan_authors a join fan_posts p on p.id = a.id where p.league = p_league and p.club = p_club and p.season = s
        union all select c.user_id from fan_calls c where c.league = p_league and c.club = p_club and c.season = s
        union all select v.user_id from fan_votes v join fan_posts p on p.id = v.post_id
          where p.league = p_league and p.club = p_club and p.season = s) x),
    'calls', coalesce((select jsonb_object_agg(t.topic, jsonb_build_object('total', t.total, 'choices', t.choices)) from (
        select c.topic, sum(c.n)::int total, jsonb_agg(jsonb_build_object('choice', c.choice, 'n', c.n,
          'name', coalesce(pl.name, fa.name, fc.name), 'team', coalesce(pl.nhl_team, fa.club), 'pos', coalesce(pl.pos, fa.pos)) order by c.n desc, c.choice) choices
        from (select topic, choice, count(*)::int n from fan_calls where league = p_league and club = p_club and season = s group by topic, choice) c
        left join players pl on p_league = 'nhl' and pl.id::text = c.choice
        left join fan_athletes fa on p_league <> 'nhl' and fa.league = p_league and fa.id = c.choice
        left join fan_clubs fc on fc.league = p_league and fc.code = c.choice
        group by c.topic) t), '{}'::jsonb),
    'counts', coalesce((select jsonb_object_agg(k.kind, k.n) from (
        select kind, count(*)::int n from fan_posts where league = p_league and club = p_club group by kind) k), '{}'::jsonb),
    'week', (select count(*) from fan_posts where league = p_league and club = p_club and created_at > now() - interval '7 days'),
    'top', coalesce((select jsonb_object_agg(t.kind, t.posts) from (
        select x.kind, jsonb_agg(jsonb_build_object('id', x.id, 'league', x.league, 'club', x.club, 'kind', x.kind, 'topic', x.topic,
          'title', x.title, 'body', left(x.body, 400), 'source', x.source, 'author', x.author, 'ups', x.ups, 'downs', x.downs,
          'status', x.status, 'note', x.note, 'at', x.created_at) order by x.r) posts
        from (select p.*, row_number() over (partition by p.kind order by p.ups - p.downs desc, p.id desc) r from fan_posts p
              where p.league = p_league and p.club = p_club and (p.kind = 'fact' or p.season = s) and not _fan_blocked(p.id)) x
        where x.r <= 5 group by x.kind) t), '{}'::jsonb),
    'contributors', coalesce((select jsonb_agg(jsonb_build_object('author', c.author, 'posts', c.posts, 'score', c.score)
        order by c.score desc, c.posts desc) from (
        select (array_agg(p.author order by p.id desc))[1] author, count(*)::int posts, sum(p.ups - p.downs)::int score
        from fan_posts p join fan_authors a on a.id = p.id where p.league = p_league and p.club = p_club and p.season = s
        group by a.user_id order by sum(p.ups - p.downs) desc, count(*) desc limit 10) c), '[]'::jsonb),
    'mine', case when auth.uid() is null then null else coalesce((select jsonb_object_agg(topic, choice) from fan_calls
        where league = p_league and club = p_club and season = s and user_id = auth.uid()), '{}'::jsonb) end
  ) into out;
  return out;
end $$;
revoke execute on function public.fan_pulse(text, int, text) from public;
grant execute on function public.fan_pulse(text, int, text) to anon, authenticated;

create or replace function public.fan_index(p_league text default 'nhl') returns jsonb
language sql stable security definer set search_path = public, private as $$
  with s as (select _fan_season(p_league) season),
  people as (
    select x.club, count(distinct x.u)::int n from (
      select p.club, a.user_id u from fan_posts p join fan_authors a on a.id = p.id cross join s where p.league = p_league and p.season = s.season
      union all select c.club, c.user_id from fan_calls c cross join s where c.league = p_league and c.season = s.season) x group by x.club),
  posts as (
    select club, count(*)::int n, (count(*) filter (where created_at > now() - interval '7 days'))::int week, max(created_at) last
    from fan_posts where league = p_league group by club),
  tops as (
    select distinct on (p.club) p.club, jsonb_build_object('id', p.id, 'kind', p.kind, 'title', p.title, 'score', p.ups - p.downs) top
    from fan_posts p cross join s where p.league = p_league and p.kind in ('idea', 'ask', 'insight') and p.season = s.season
      and not _fan_blocked(p.id)
    order by p.club, p.ups - p.downs desc, p.id desc)
  select coalesce(jsonb_object_agg(k.club, jsonb_build_object('people', coalesce(pe.n, 0), 'posts', coalesce(po.n, 0),
    'week', coalesce(po.week, 0), 'last', po.last, 'top', t.top)), '{}'::jsonb)
  from (select club from people union select club from posts) k
  left join people pe on pe.club = k.club left join posts po on po.club = k.club left join tops t on t.club = k.club
$$;
revoke execute on function public.fan_index(text) from public;
grant execute on function public.fan_index(text) to anon, authenticated;
