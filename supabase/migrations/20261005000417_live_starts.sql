-- The Lock Screen's game night starts by itself (docs/DEVELOPMENT.md §9.175).
--
-- The card (migration 399) only came up when the app was open during a game, so a GM who put the phone away before puck
-- drop never saw it. Apple can start a card on a phone whose app is closed, on a push to a token the phone has for that
-- alone, and lets the card listen to a channel from then on, so the server moves it whatever state the app is in.
--
-- * live_starts: the phones a card may be started on, each with the seat it is for and what the card says that never
--   changes. One row per phone and kind, a fantasy league's and a pool's: the one last opened there.
-- * live_activities: a member can have a card on each phone, where the second used to take the first one's place. `via`
--   says how a card is reached: by a token of its own (one the app started), or by the seat's channel, which is made once
--   and kept from night to night.
-- * A seat that changes hands lets go of these too; so does signing out, or switching the card off.
--
-- Safe to run twice.

set client_min_messages = warning;

create table if not exists public.live_starts (
  token text not null,                          -- Apple's token for starting a card on this phone; nobody reads it back
  kind text not null check (kind in ('fantasy', 'predict')),
  team_id int not null references public.teams on delete cascade,
  league_id int not null default current_league_id() references public.leagues (id),
  card jsonb not null,                          -- the league, the team, the colour, the page a tap opens and the card's few words
  tz text,                                      -- where the phone is: no card comes up there in the small hours
  day date,                                     -- the last night a card was on this phone, so none is started twice
  seen_at timestamptz not null default now(),   -- the last time the app was open there
  primary key (token, kind)
);
create index if not exists live_starts_team on public.live_starts (team_id);
create index if not exists live_starts_league on public.live_starts (league_id);
alter table public.live_starts enable row level security;
revoke all on public.live_starts from anon, authenticated;
drop trigger if exists live_starts_stamp_league on public.live_starts;
create trigger live_starts_stamp_league before insert on public.live_starts
  for each row execute function public._stamp_league();
-- only the functions below and the scores run touch it; the rule is there so the table is bound to a league like every other
drop policy if exists live_starts_own on public.live_starts;
create policy live_starts_own on public.live_starts for select to authenticated
  using (league_id = (select current_league_id()) and team_id in (select id from teams where user_id = (select auth.uid())));

alter table public.live_activities add column if not exists via text not null default 'token';
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.live_activities'::regclass and conname = 'live_activities_via') then
    alter table public.live_activities add constraint live_activities_via check (via in ('token', 'channel'));
  end if;
  -- a card for each phone: the token is part of what names a card now
  if (select array_length(conkey, 1) from pg_constraint where conrelid = 'public.live_activities'::regclass and contype = 'p') = 1 then
    alter table public.live_activities drop constraint live_activities_pkey;
    alter table public.live_activities add primary key (team_id, token);
  end if;
end $$;
-- and one channel for each seat, however many runs come by at once
create unique index if not exists live_activities_channel on public.live_activities (team_id) where via = 'channel';

-- the app hands over the token of the card it just started, for the league it has open
create or replace function public.live_activity_register(p_token text, p_day date) returns boolean
language plpgsql security definer set search_path = public as $$
declare tid int; today date := today_et();
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_token is null or length(p_token) not between 32 and 400 or p_token !~ '^[0-9a-f]+$' then raise exception 'That isn''t a card''s token'; end if;
  if p_day is null or p_day not between today - 1 and today + 1 then raise exception 'That night isn''t on'; end if;
  select id into tid from teams
   where user_id = auth.uid() and league_id = current_league_id() and role is distinct from 'spectator'
   order by id limit 1;
  if tid is null then return false; end if;
  -- cards of nights gone by, each with a token no phone answers to any more
  delete from live_activities where team_id = tid and via = 'token' and day < today - 1;
  insert into live_activities (team_id, league_id, token, day)
    values (tid, current_league_id(), p_token, p_day)
  on conflict (team_id, token) do update
    set day = excluded.day, created_at = now(), last = null, sent_at = null, ended_at = null;
  return true;
end $$;
revoke execute on function public.live_activity_register(text, date) from public, anon;
grant execute on function public.live_activity_register(text, date) to authenticated;

-- the app says where a card may be started: this phone, for the league it has open. `p_had` is the night the app has
-- just put a card up for by itself, so the server leaves that night alone here.
create or replace function public.live_start_register(p_token text, p_card jsonb, p_tz text default null, p_had date default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare tid int; lk text; web text; c jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_token is null or length(p_token) not between 32 and 400 or p_token !~ '^[0-9a-f]+$' then raise exception 'That isn''t a phone''s token'; end if;
  select jsonb_object_agg(k, left(p_card ->> k, 80)) into c
    from unnest(array['league', 'team', 'color', 'route', 'pointsWord', 'rankWord', 'dayWord', 'liveWord', 'leftWord']) k
   where jsonb_typeof(p_card -> k) = 'string';
  if (select count(*) from jsonb_object_keys(coalesce(c, '{}'))) < 9 or c ->> 'league' = '' or c ->> 'route' !~ '^/'
     or c ->> 'color' !~ '^#[0-9a-fA-F]{6}$' then raise exception 'That isn''t a card'; end if;
  -- somebody else was signed in on this phone: theirs doesn't come up here any more
  delete from live_starts s using teams t where s.token = p_token and t.id = s.team_id and t.user_id is distinct from auth.uid();
  select t.id, coalesce(l.kind, 'fantasy'), l.slug into tid, lk, web from teams t join leagues l on l.id = t.league_id
   where t.user_id = auth.uid() and t.league_id = current_league_id() and t.role is distinct from 'spectator'
   order by t.id limit 1;
  if tid is null then return false; end if;
  -- a tap opens the card's own league, whichever one the app was left on
  if web is not null and c ->> 'route' !~ '^/p/' then
    c := c || jsonb_build_object('route', '/p/' || web || case when c ->> 'route' = '/' then '' else c ->> 'route' end);
  end if;
  -- a place the database doesn't know is no place at all
  begin perform now() at time zone p_tz; exception when others then p_tz := null; end;
  insert into live_starts (token, kind, team_id, league_id, card, tz, day)
    values (p_token, case when lk = 'predict' then 'predict' else 'fantasy' end, tid, current_league_id(), c, p_tz, p_had)
  on conflict (token, kind) do update
    set team_id = excluded.team_id, league_id = excluded.league_id, card = excluded.card, tz = coalesce(excluded.tz, live_starts.tz),
        -- another league than the one this phone was set to: its own night can come up today
        day = coalesce(excluded.day, case when live_starts.team_id = excluded.team_id then live_starts.day end),
        seen_at = now();
  return true;
end $$;
revoke execute on function public.live_start_register(text, jsonb, text, date) from public, anon;
grant execute on function public.live_start_register(text, jsonb, text, date) to authenticated;

-- The phone lets go of it: the member switched the card off there, or signed out (nobody is signed in any more by then,
-- so whoever holds the phone's own token may do it).
create or replace function public.live_start_forget(p_token text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_token is null or length(p_token) < 32 then return false; end if;
  delete from live_starts where token = p_token;
  return found;
end $$;
revoke execute on function public.live_start_forget(text) from public;
grant execute on function public.live_start_forget(text) to anon, authenticated;

-- a seat that changes hands lets go of the last person's phones, and now of where their cards may start too
create or replace function public._teams_forget_devices() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is distinct from old.user_id then
    delete from push_devices where team_id = new.id;
    delete from live_activities where team_id = new.id;
    delete from live_starts where team_id = new.id;
    delete from push_prefs where team_id = new.id;
    delete from calendar_feeds where team_id = new.id;
    delete from glance_feeds where team_id = new.id;
  end if;
  return new;
end $$;
