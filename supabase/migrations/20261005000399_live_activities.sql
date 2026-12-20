-- The game night on an iPhone's Lock Screen, kept moving while the app is closed (docs/DEVELOPMENT.md §9.74).
--
-- The store app puts a member's night on the Lock Screen (a Live Activity) and keeps it fresh while it is open. Once
-- the phone is put away only Apple can change the card, on a push addressed to that one card's token. This is where
-- the app leaves the token, and where nhl-sync's scores run finds the cards to update.
--
-- * live_activities: one card per team (a member has one night per league), kept like push_devices: nobody reads or
--   writes it directly, only through the two functions below and the scores run (service role).
-- * A seat that changes hands lets go of its card with its phones.

set client_min_messages = warning;

create table if not exists public.live_activities (
  team_id int primary key references public.teams on delete cascade,
  league_id int not null default current_league_id() references public.leagues (id),
  token text not null,
  day date not null,                       -- the league day the card is for
  created_at timestamptz not null default now(),
  last jsonb,                              -- what the card was last sent, so an unchanged night sends nothing
  sent_at timestamptz,
  ended_at timestamptz                     -- the night was final, the member switched it off, or Apple says it's gone
);
create index if not exists live_activities_open on public.live_activities (day) where ended_at is null;
create index if not exists live_activities_league on public.live_activities (league_id);
alter table public.live_activities enable row level security;
revoke all on public.live_activities from anon, authenticated;

drop trigger if exists live_activities_stamp_league on public.live_activities;
create trigger live_activities_stamp_league before insert on public.live_activities
  for each row execute function public._stamp_league();

-- a member's own card, in the league they're looking at; the token itself stays out of reach
drop policy if exists live_activities_own on public.live_activities;
create policy live_activities_own on public.live_activities for select to authenticated
  using (league_id = current_league_id() and team_id in (select id from teams where user_id = auth.uid()));
grant select (team_id, league_id, day, ended_at) on public.live_activities to authenticated;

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
  insert into live_activities (team_id, league_id, token, day)
    values (tid, current_league_id(), p_token, p_day)
  on conflict (team_id) do update
    set token = excluded.token, day = excluded.day, created_at = now(), last = null, sent_at = null, ended_at = null;
  return true;
end $$;
revoke execute on function public.live_activity_register(text, date) from public, anon;
grant execute on function public.live_activity_register(text, date) to authenticated;

-- the member switches the Lock Screen night off: the server stops sending to it
create or replace function public.live_activity_stop() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  update live_activities set ended_at = now()
   where ended_at is null and league_id = current_league_id()
     and team_id in (select id from teams where user_id = auth.uid());
  return found;
end $$;
revoke execute on function public.live_activity_stop() from public, anon;
grant execute on function public.live_activity_stop() to authenticated;

-- a seat that changes hands lets go of the last GM's phones, and now their Lock Screen card too
create or replace function public._teams_forget_devices() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is distinct from old.user_id then
    delete from push_devices where team_id = new.id;
    delete from live_activities where team_id = new.id;
  end if;
  return new;
end $$;
