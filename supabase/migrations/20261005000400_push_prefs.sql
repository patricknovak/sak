-- What a member lets ring their phone (docs/DEVELOPMENT.md §9.78). Alerts were all or nothing per device; the
-- injury wire alone rang 856 times in four months. A member now switches off the groups of alert they don't want
-- pushed (the list is supabase/functions/_shared/alertGroups.ts). The bell inside the app is unchanged: a muted
-- alert is still listed there, it just doesn't buzz.
--
-- * push_prefs: one row per team, the groups switched off. Read by its owner and by the push function.
-- * push_prefs_set(groups): the member's own seat in the league they have open.
-- * A seat that changes hands starts again with everything on.

set client_min_messages = warning;

create table if not exists public.push_prefs (
  team_id int primary key references public.teams on delete cascade,
  league_id int not null default current_league_id() references public.leagues (id),
  muted text[] not null default '{}',
  updated_at timestamptz not null default now()
);
create index if not exists push_prefs_league on public.push_prefs (league_id);
alter table public.push_prefs enable row level security;
revoke all on public.push_prefs from anon, authenticated;

drop trigger if exists push_prefs_stamp_league on public.push_prefs;
create trigger push_prefs_stamp_league before insert on public.push_prefs
  for each row execute function public._stamp_league();

drop policy if exists push_prefs_own on public.push_prefs;
create policy push_prefs_own on public.push_prefs for select to authenticated
  using (league_id = current_league_id() and team_id in (select id from teams where user_id = auth.uid()));
grant select on public.push_prefs to authenticated;

-- the groups a member can switch off (alertGroups.ts; the test keeps the two lists equal)
create or replace function public._push_groups() returns text[]
language sql immutable as $$
  select array['lineup', 'injury', 'night', 'trade', 'draft', 'calls', 'results', 'chat']
$$;

create or replace function public.push_prefs_set(p_muted text[]) returns text[]
language plpgsql security definer set search_path = public as $$
declare tid int; keep text[];
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select id into tid from teams where user_id = auth.uid() and league_id = current_league_id() order by id limit 1;
  if tid is null then raise exception 'You have no seat here'; end if;
  -- only the groups there are, each once, in the list's own order
  select coalesce(array_agg(g order by ord), '{}') into keep
    from unnest(_push_groups()) with ordinality x(g, ord) where g = any (coalesce(p_muted, '{}'));
  insert into push_prefs (team_id, league_id, muted) values (tid, current_league_id(), keep)
  on conflict (team_id) do update set muted = excluded.muted, updated_at = now();
  return keep;
end $$;
revoke execute on function public.push_prefs_set(text[]) from public, anon;
grant execute on function public.push_prefs_set(text[]) to authenticated;

-- a seat that changes hands lets go of the last GM's phones, their Lock Screen card, and what they had switched off
create or replace function public._teams_forget_devices() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is distinct from old.user_id then
    delete from push_devices where team_id = new.id;
    delete from live_activities where team_id = new.id;
    delete from push_prefs where team_id = new.id;
  end if;
  return new;
end $$;
