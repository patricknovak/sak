-- The store app's alerts (docs/DEVELOPMENT.md §9.67): an iPhone or Android phone running the Super Pools app gets every
-- bell through Apple (APNs) and Google (FCM), beside the web push the site already sends. The app hands its token over
-- once it's allowed to ring; the token is registered for every team the member has, in every league and pool, so one
-- phone hears all of them (the web registers one league at a time, because a browser opens one league at a time).
--
-- * push_devices: one row per phone per team, kept like push_subscriptions: nobody reads or writes it directly, only
--   through the two functions below and the push function (service role).
-- * _push_on_notify: a notification now also calls the push function when the team has a phone in the app.
-- * A seat that changes hands (a GM leaves, the account is deleted, the commissioner hands the team to someone else)
--   drops the old phones, so the new GM's alerts never reach the last one's pocket.

set client_min_messages = warning;

create table if not exists public.push_devices (
  token text not null,
  team_id int not null references public.teams on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  app_version text,
  league_id int not null default current_league_id() references public.leagues (id),
  created_at timestamptz not null default now(),
  last_ok timestamptz,
  primary key (token, team_id)
);
create index if not exists push_devices_team on public.push_devices (team_id);
create index if not exists push_devices_league on public.push_devices (league_id);
alter table public.push_devices enable row level security;
revoke all on public.push_devices from anon, authenticated;

drop trigger if exists push_devices_stamp_league on public.push_devices;
create trigger push_devices_stamp_league before insert on public.push_devices
  for each row execute function public._stamp_league();

-- a member's own phones, in the league they're looking at (the app's alerts card reads whether this phone is on)
drop policy if exists push_devices_own on public.push_devices;
create policy push_devices_own on public.push_devices for select to authenticated
  using (league_id = current_league_id() and team_id in (select id from teams where user_id = auth.uid()));
grant select on public.push_devices to authenticated;

-- the app registers (or refreshes) this phone for every team the signed-in member has; in each league the phone
-- belongs to one team, so a phone handed to another GM of the same league moves over
create or replace function public.push_device_register(p_platform text, p_token text, p_version text default null) returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; t record;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_platform not in ('ios', 'android') then raise exception 'Unknown phone'; end if;
  if coalesce(length(p_token), 0) not between 16 and 4096 then raise exception 'That isn''t a phone''s token'; end if;
  for t in select id, league_id from teams where user_id = auth.uid() loop
    delete from push_devices d using teams o
     where d.token = p_token and o.id = d.team_id and d.team_id <> t.id and o.league_id = t.league_id;
    insert into push_devices (token, team_id, platform, app_version, league_id)
      values (p_token, t.id, p_platform, left(p_version, 40), t.league_id)
    on conflict (token, team_id) do update set platform = excluded.platform, app_version = excluded.app_version;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.push_device_register(text, text, text) from public, anon;
grant execute on function public.push_device_register(text, text, text) to authenticated;

-- alerts off on this phone (or signing out of it): the phone lets go of every team the member has
create or replace function public.push_device_forget(p_token text) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  delete from push_devices where token = p_token and team_id in (select id from teams where user_id = auth.uid());
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.push_device_forget(text) from public, anon;
grant execute on function public.push_device_forget(text) to authenticated;

-- every notification also goes out as a push when the team has a browser or a phone signed up (the edge function
-- drops it if nobody is); the admin key says it came from here
create or replace function public._push_on_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from push_subscriptions where team_id = new.team_id)
     or exists (select 1 from push_devices where team_id = new.team_id) then
    perform net.http_post(
      url := 'https://quakdkzdafzlhgjvmypg.supabase.co/functions/v1/push',
      body := jsonb_build_object('notification', new.id),
      headers := _edge_headers(true),
      timeout_milliseconds := 5000);
  end if;
  return new;
end $$;

-- a seat that changes hands lets go of the last GM's phones (account_delete leaves the seat nameless; the commissioner
-- can hand a team to someone new)
create or replace function public._teams_forget_devices() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is distinct from old.user_id then
    delete from push_devices where team_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists teams_forget_devices on public.teams;
create trigger teams_forget_devices after update of user_id on public.teams
  for each row execute function public._teams_forget_devices();
