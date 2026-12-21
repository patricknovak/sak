-- The widget keeps itself right (docs/DEVELOPMENT.md §9.99). The Home Screen and Lock Screen widget drew what the app
-- last handed it, so a member who hadn't opened the app since yesterday read yesterday's place. A widget can't sign in,
-- so, as with a pool's calendar (migration 401), the seat gets a long random address the widget reads by itself: where
-- the member stands, the next thing with a time on it, and whether tonight needs them (a starter who is out, picks not
-- in). Siri's "where do I stand" reads the same address.
--
-- The address opens only that: the league's name and colour, the seat's own place and score, a time, and a count.
-- Never another member's name, a pick, coins by name, or chat.
--
-- * glance_feeds: one row per seat. Read by its owner.
-- * glance_link(): the member's token, made on first ask.
-- * glance_feed(p_token): what the app's Worker reads (worker/glance.ts) and words with the site's own rule
--   (src/lib/glanceCalc.ts); anyone holding the token may call it, which is the point.

set client_min_messages = warning;

create table if not exists public.glance_feeds (
  team_id int primary key references public.teams on delete cascade,
  league_id int not null default current_league_id() references public.leagues (id),
  token text not null unique,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists glance_feeds_league on public.glance_feeds (league_id);
alter table public.glance_feeds enable row level security;
revoke all on public.glance_feeds from anon, authenticated;

do $$ begin
  if not exists (select 1 from pg_trigger where tgrelid = 'public.glance_feeds'::regclass and tgname = 'glance_feeds_stamp_league') then
    create trigger glance_feeds_stamp_league before insert on public.glance_feeds
      for each row execute function public._stamp_league();
  end if;
  if not exists (select 1 from pg_policy where polrelid = 'public.glance_feeds'::regclass and polname = 'glance_feeds_own') then
    create policy glance_feeds_own on public.glance_feeds for select to authenticated
      using (league_id = current_league_id() and team_id in (select id from teams where user_id = auth.uid()));
  end if;
end $$;
grant select on public.glance_feeds to authenticated;

create or replace function public.glance_link() returns text
language plpgsql security definer set search_path = public as $$
declare tid int; tok text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select id into tid from teams where user_id = auth.uid() and league_id = current_league_id() order by id limit 1;
  if tid is null then raise exception 'You have no seat here'; end if;
  select token into tok from glance_feeds where team_id = tid;
  if tok is not null then return tok; end if;
  insert into glance_feeds (team_id, league_id, token) values (tid, current_league_id(), _calendar_token())
  on conflict (team_id) do nothing;
  select token into tok from glance_feeds where team_id = tid;
  return tok;
end $$;
revoke execute on function public.glance_link() from public, anon;
grant execute on function public.glance_link() to authenticated;

-- What the widget shows for the seat a token belongs to, as numbers the Worker puts into words. Null for a token that
-- isn't one or a seat nobody holds.
--   a fantasy league: its short name and colour, whether it has one table to stand in (played for the season's
--     points), the seat's rank and points, how many teams, the next puck drop, and how many of tonight's starters are
--     out, scratched or (in goal) the backup with their game still to start
--   a pool: its name and colour, the seat's place in the main game, the soonest pick that locks in the next thirty
--     hours and whether this seat's picks are in, and the soonest question to close
create or replace function public.glance_feed(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare f record; l record; d date; r jsonb; st record; top text; pr record; ahead jsonb; lk jsonb; cl record;
  sched text[]; nxt timestamptz; outs int; outs_until timestamptz; n int;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  select c.team_id, c.league_id, t.gm_name into f from glance_feeds c join teams t on t.id = c.team_id
    where c.token = p_token and t.user_id is not null;
  if f.team_id is null then return null; end if;
  select id, name, slug, short_name, kind, sport, brand into l from leagues where id = f.league_id and status = 'active';
  if l.id is null then return null; end if;
  -- this one call works for that league (the setting ends with the call)
  perform set_config('app.league_id', l.id::text, true);
  update glance_feeds set read_at = now() where team_id = f.team_id and (read_at is null or read_at < now() - interval '1 hour');
  r := jsonb_build_object('kind', l.kind, 'color', coalesce(l.brand -> 'colors' ->> 'gold', '#f7c548'));

  if l.kind = 'predict' then
    top := _pool_crown();
    select q.kind, q.rank, q.score, q.members into pr from _pool_ranked() q where q.game = top and q.team_id = f.team_id;
    ahead := pool_ahead(30);
    select x into lk from jsonb_array_elements(coalesce(ahead -> 'locks', '[]')) x
      where (x ->> 'at')::timestamptz > now() order by (x ->> 'at')::timestamptz limit 1;
    select m.closes_at as at, count(*)::int as n into cl from pool_markets m
      where m.league_id = l.id and m.status = 'open' and m.closes_at > now()
      group by m.closes_at order by m.closes_at limit 1;
    return r || jsonb_build_object('league', l.name, 'slug', l.slug, 'rank', pr.rank, 'members', pr.members, 'score', pr.score,
      'unit', case when pr.kind = 'questions' then lower(coalesce(l.brand -> 'coin' ->> 'name', 'Supercoins')) else 'pts' end,
      'lock', case when lk is null then null else lk - 'still_to_pick' - 'of' end,
      'lock_missing', lk is not null and coalesce(lk -> 'still_to_pick', '[]') ? f.gm_name,
      'closing', case when cl.at is null then null else jsonb_build_object('at', cl.at, 'n', cl.n) end);
  end if;

  d := (select today_et());
  select array(select jsonb_array_elements_text(s.config -> 'states' -> 'scheduled')) into sched from sports s where s.id = coalesce(l.sport, 'nhl');
  if sched is null or cardinality(sched) = 0 then sched := array['FUT', 'PRE']; end if;
  select s.rank, s.points into st from standings s where s.team_id = f.team_id;
  select count(*) into n from teams t where t.league_id = l.id and t.role = 'gm';
  select min(g.start_utc) into nxt from games g where g.start_utc > now() and g.state = any(sched);
  -- tonight's starters who won't dress, with their game still to start; `out_until` is when the last of those games
  -- starts, after which there is nothing left to fix
  select count(*), max(gm.start_utc) into outs, outs_until
  from rosters ro
  join players p on p.id = ro.player_id
  join player_status ps on ps.player_id = ro.player_id and ps.date = d
  join lateral (select g.start_utc from games g
                where g.date = d and (g.home = p.nhl_team or g.away = p.nhl_team) and g.state = any(sched)
                order by g.start_utc limit 1) gm on true
  where ro.team_id = f.team_id and ro.slot not in ('BN', 'IR')
    and (ps.status in ('out', 'scratched') or (ps.status = 'backup' and ro.slot = 'G'));
  return r || jsonb_build_object('league', coalesce(nullif(l.short_name, ''), l.name),
    'table', (select coalesce(lg.format, 'season') = 'season' and lg.categories is null from league lg),
    'rank', st.rank, 'points', st.points, 'teams', n, 'next_game', nxt, 'out', outs, 'out_until', outs_until);
end $$;
revoke execute on function public.glance_feed(text) from public;
grant execute on function public.glance_feed(text) to anon, authenticated, service_role;

-- a seat that changes hands lets go of the last member's phones, Lock Screen card, switches, calendar address and
-- widget address
create or replace function public._teams_forget_devices() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is distinct from old.user_id then
    delete from push_devices where team_id = new.id;
    delete from live_activities where team_id = new.id;
    delete from push_prefs where team_id = new.id;
    delete from calendar_feeds where team_id = new.id;
    delete from glance_feeds where team_id = new.id;
  end if;
  return new;
end $$;
