-- A pool's deadlines as a calendar that keeps itself up to date (docs/DEVELOPMENT.md §9.89). "Add the deadlines to my
-- calendar" hands over a file: right today, stale the day a new round opens. A calendar app can instead subscribe to
-- an address and read it again every few hours, so next week's lock is there without the member doing anything.
--
-- A calendar app can't sign in, so the address carries a long random token: one per seat, made when the member asks,
-- gone when the seat changes hands. The token opens only what the calendar shows (when the pool's picks lock and its
-- questions close, with their titles), never names, picks, coins or chat.
--
-- * calendar_feeds: one row per seat. Read by its owner.
-- * calendar_link(p_peek): the member's token, made on first ask (p_peek: only if there is one already).
-- * calendar_link_reset(): a new token, so an address that got out stops working.
-- * calendar_feed(p_token): what the app's Worker reads to write the calendar (worker/calendar.ts); anyone holding
--   the token may call it, which is the point.

set client_min_messages = warning;

create table if not exists public.calendar_feeds (
  team_id int primary key references public.teams on delete cascade,
  league_id int not null default current_league_id() references public.leagues (id),
  token text not null unique,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists calendar_feeds_league on public.calendar_feeds (league_id);
alter table public.calendar_feeds enable row level security;
revoke all on public.calendar_feeds from anon, authenticated;

drop trigger if exists calendar_feeds_stamp_league on public.calendar_feeds;
create trigger calendar_feeds_stamp_league before insert on public.calendar_feeds
  for each row execute function public._stamp_league();

drop policy if exists calendar_feeds_own on public.calendar_feeds;
create policy calendar_feeds_own on public.calendar_feeds for select to authenticated
  using (league_id = current_league_id() and team_id in (select id from teams where user_id = auth.uid()));
grant select on public.calendar_feeds to authenticated;

-- 64 characters nobody can guess
create or replace function public._calendar_token() returns text
language sql volatile as $$
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
$$;

create or replace function public.calendar_link(p_peek boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare tid int; tok text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select id into tid from teams where user_id = auth.uid() and league_id = current_league_id() order by id limit 1;
  if tid is null then raise exception 'You have no seat here'; end if;
  select token into tok from calendar_feeds where team_id = tid;
  if tok is not null or coalesce(p_peek, false) then return tok; end if;
  insert into calendar_feeds (team_id, league_id, token) values (tid, current_league_id(), _calendar_token())
  on conflict (team_id) do nothing;
  select token into tok from calendar_feeds where team_id = tid;
  return tok;
end $$;
revoke execute on function public.calendar_link(boolean) from public, anon;
grant execute on function public.calendar_link(boolean) to authenticated;

create or replace function public.calendar_link_reset() returns text
language plpgsql security definer set search_path = public as $$
declare tid int; tok text := _calendar_token();
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select id into tid from teams where user_id = auth.uid() and league_id = current_league_id() order by id limit 1;
  if tid is null then raise exception 'You have no seat here'; end if;
  insert into calendar_feeds (team_id, league_id, token) values (tid, current_league_id(), tok)
  on conflict (team_id) do update set token = excluded.token, created_at = now(), read_at = null;
  return tok;
end $$;
revoke execute on function public.calendar_link_reset() from public, anon;
grant execute on function public.calendar_link_reset() to authenticated;

-- What the calendar shows for the seat a token belongs to: the pool's name and web name, every pick that locks in
-- the next four weeks (pool_ahead's own list, without who has still to pick) and every open question closing in the
-- next eight. Null for a token that isn't one, a seat nobody holds, or a league that isn't a pool.
create or replace function public.calendar_feed(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare f record; l record; ahead jsonb; locks jsonb; qs jsonb;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  select c.team_id, c.league_id into f from calendar_feeds c join teams t on t.id = c.team_id
    where c.token = p_token and t.user_id is not null;
  if f.team_id is null then return null; end if;
  select id, name, slug, kind into l from leagues where id = f.league_id and status = 'active';
  if l.id is null or l.kind is distinct from 'predict' then return null; end if;
  -- this one call works for that pool (the setting ends with the call)
  perform set_config('app.league_id', l.id::text, true);
  ahead := pool_ahead(24 * 14);
  select coalesce(jsonb_agg(x - 'still_to_pick' - 'of' order by x->>'at'), '[]') into locks
    from jsonb_array_elements(coalesce(ahead->'locks', '[]')) x;
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'title', m.title, 'closes_at', m.closes_at) order by m.closes_at, m.id), '[]') into qs
    from (select id, title, closes_at from pool_markets where league_id = l.id and status = 'open'
            and closes_at > now() and closes_at < now() + interval '56 days' order by closes_at, id limit 200) m;
  update calendar_feeds set read_at = now() where team_id = f.team_id and (read_at is null or read_at < now() - interval '1 hour');
  return jsonb_build_object('id', l.id, 'name', l.name, 'slug', l.slug, 'locks', locks, 'questions', qs);
end $$;
revoke execute on function public.calendar_feed(text) from public;
grant execute on function public.calendar_feed(text) to anon, authenticated, service_role;

-- a seat that changes hands lets go of the last member's phones, Lock Screen card, switches and calendar address
create or replace function public._teams_forget_devices() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is distinct from old.user_id then
    delete from push_devices where team_id = new.id;
    delete from live_activities where team_id = new.id;
    delete from push_prefs where team_id = new.id;
    delete from calendar_feeds where team_id = new.id;
  end if;
  return new;
end $$;
