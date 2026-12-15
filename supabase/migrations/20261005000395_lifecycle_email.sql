-- Lifecycle email (15 December 2026; the studio's pattern: planetterrian.com docs/lifecycle-email.md). A pool that
-- nobody joined, a member who joined and never made a call, picks that lock tomorrow with nothing in: the moments a
-- person stops one step short, and a short factual email brings them back. Before this the product sent email only to
-- sign people in.
--
-- How it works: lifecycle_plan() decides, from the product's own tables, who is due which step, and writes a row for
-- each in private.lifecycle_sends BEFORE anything is sent (unique per person, pool, step and lock, so a second run,
-- a retry or a second server can never send twice). The lifecycle edge function renders the copy, sends through
-- Resend and marks each row with lifecycle_mark(). The cron job (the _cron migration beside this one) calls the
-- function hourly.
--
-- The switch: private.lifecycle_settings 'mode' is 'off' (the default: nothing is computed or written), 'dry' (rows are
-- written as 'dry' so the volumes can be read, nothing is sent), or 'on' (rows for the steps listed in 'enabled' are
-- 'queued' and sent). Patrick moves it, with lifecycle_set(), once he has approved the copy step by step.
--
-- Every step here is an account step (factual information about a pool the person is in, CASL s. 6(6)(c)); there is
-- no promotional step. Who never gets one: test accounts, guests on a placeholder address, unconfirmed addresses, an
-- address that unsubscribed (kept as a hash, so deleting an account still honours it), anyone already emailed in the
-- last 20 hours or three times in seven days. A fixed 10% of each sequence's people (hash of the person and the
-- sequence) is held out: a 'holdout' row and no email, so the readout can say whether the emails beat doing nothing.
-- Safe to run twice.

create table if not exists private.lifecycle_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
revoke all on private.lifecycle_settings from public, anon, authenticated;
insert into private.lifecycle_settings (key, value) values ('mode', 'off'), ('enabled', ''), ('holdout_pct', '10')
  on conflict (key) do nothing;

create table if not exists private.lifecycle_sends (
  id bigserial primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  league_id int not null default 0,
  sequence text not null,
  step text not null,
  ref text not null default '',
  status text not null check (status in ('queued', 'sent', 'failed', 'dry', 'holdout')),
  detail text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (user_id, league_id, sequence, step, ref)
);
create index if not exists lifecycle_sends_user_recent on private.lifecycle_sends (user_id, created_at desc);
create index if not exists lifecycle_sends_step on private.lifecycle_sends (sequence, step, created_at);
revoke all on private.lifecycle_sends from public, anon, authenticated;

-- addresses that said stop: a sha256 of the lowercased address, never the address itself
create table if not exists private.lifecycle_suppressed (
  email_hash text primary key,
  reason text not null default 'unsubscribed',
  created_at timestamptz not null default now()
);
revoke all on private.lifecycle_suppressed from public, anon, authenticated;

-- the key that signs unsubscribe links (a link works only for its own address, and never expires: CASL wants 60 days)
insert into private.app_keys (name, value) values ('lifecycle', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
  on conflict (name) do nothing;

create or replace function public._lc_hash(p_email text) returns text
language sql immutable as $$ select encode(extensions.digest(lower(btrim(coalesce(p_email, ''))), 'sha256'), 'hex') $$;

create or replace function public._lc_sig(p_email text) returns text
language sql stable security definer set search_path = public, private as $$
  select substr(encode(extensions.hmac('unsubscribe:' || lower(btrim(p_email)),
    (select value from private.app_keys where name = 'lifecycle'), 'sha256'), 'hex'), 1, 32)
$$;

create or replace function public._lc_setting(p_key text) returns text
language sql stable security definer set search_path = public, private as $$
  select value from private.lifecycle_settings where key = p_key
$$;

-- in the holdout: the same answer every run, per person and sequence
create or replace function public._lc_holdout(p_user uuid, p_sequence text) returns boolean
language sql stable security definer set search_path = public, private as $$
  select abs(hashtext(p_user::text || ':' || p_sequence)) % 100 < coalesce(nullif(_lc_setting('holdout_pct'), '')::int, 10)
$$;

-- may this person get a lifecycle email now: none (sent, queued or dry) in 20 hours and fewer than three in a week
create or replace function public._lc_quiet(p_user uuid) returns boolean
language sql stable security definer set search_path = public, private as $$
  select not exists (select 1 from private.lifecycle_sends s where s.user_id = p_user
                       and s.status in ('sent', 'queued', 'dry') and s.created_at > now() - interval '20 hours')
     and (select count(*) from private.lifecycle_sends s where s.user_id = p_user
            and s.status in ('sent', 'queued', 'dry') and s.created_at > now() - interval '7 days') < 3
$$;

-- a call by this seat in this pool between two times: a trade, a pick the member made (never one the pool made for
-- them) or a question they asked (as platform_week counts calls, migration 291)
create or replace function public._lc_called(p_league int, p_team int, p_from timestamptz, p_to timestamptz) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from pool_trades x where x.league_id = p_league and x.team_id = p_team and x.created_at between p_from and p_to)
      or exists (select 1 from pool_picks x where x.league_id = p_league and x.team_id = p_team and x.picked_at between p_from and p_to
                   and not (x.pick ? 'auto') and coalesce(x.pick->>'result', '') <> 'missed')
      or exists (select 1 from pool_markets x where x.league_id = p_league and x.created_by = p_team and x.created_at between p_from and p_to)
$$;

-- members of a pool who are people (not test accounts), joined by a time
create or replace function public._lc_members(p_league int, p_by timestamptz default now()) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from league_members m left join accounts a on a.user_id = m.user_id
  where m.league_id = p_league and m.role <> 'spectator' and m.joined_at <= p_by and not coalesce(a.is_test, false)
$$;

-- the people who can be emailed at all
create or replace function public._lc_reachable() returns table (user_id uuid, email text)
language sql stable security definer set search_path = public, private as $$
  select u.id, lower(u.email) from auth.users u left join accounts a on a.user_id = u.id
  where u.email is not null and u.email not ilike '%@guest.superpoolsai.com' and u.email_confirmed_at is not null
    and not coalesce(a.is_test, false)
    and not exists (select 1 from private.lifecycle_suppressed s where s.email_hash = _lc_hash(u.email))
$$;

-- Who is due which step now, before the quiet rule, the holdout and the switch. One row per person, pool, step and
-- lock; priority 1 goes first (a deadline wins the day's one email). Each step re-checks its condition here, every run,
-- so a member who joins, calls or picks in the meantime simply stops being due.
create or replace function public._lc_candidates() returns table (
  priority int, user_id uuid, email text, league_id int, team_id int, sequence text, step text, ref text, ctx jsonb)
language plpgsql stable security definer set search_path = public, private as $$
#variable_conflict use_column
declare r record; lk jsonb; nm text; prev text := current_setting('app.league_id', true);
begin
  -- picks that lock in the next 4 to 30 hours with nothing in yet (pool_ahead, the voice's own read)
  for r in select l.id, l.slug, l.name from leagues l
           where l.kind = 'predict' and l.status = 'active'
             and exists (select 1 from pool_games g where g.league_id = l.id and g.status = 'open') loop
    perform set_config('app.league_id', r.id::text, true);
    for lk in select x from jsonb_array_elements(coalesce(pool_ahead(30)->'locks', '[]')) x loop
      continue when (lk->>'at')::timestamptz < now() + interval '4 hours';
      for nm in select jsonb_array_elements_text(coalesce(lk->'still_to_pick', '[]')) loop
        -- the member by their name in this pool; a name two seats share is skipped rather than guessed
        return query
          select 1, p.user_id, p.email, r.id, t.id, 'picks_lock'::text, 'picks_lock'::text,
                 (lk->>'game') || ':' || coalesce(lk->>'round', lk->>'series', ''),
                 jsonb_build_object('pool', r.name, 'slug', r.slug, 'name', t.gm_name, 'game', lk->>'title',
                   'round', lk->>'round', 'locks_at', lk->>'at')
          from teams t join _lc_reachable() p on p.user_id = t.user_id
          where t.league_id = r.id and t.gm_name = nm
            and (select count(*) from teams t2 where t2.league_id = r.id and t2.gm_name = nm and t2.user_id is not null) = 1;
      end loop;
    end loop;
  end loop;
  perform set_config('app.league_id', coalesce(prev, ''), true);

  -- a host whose pool is still under three people: a day after starting it, and once more around day five
  return query
    select 2, p.user_id, p.email, l.id, m.team_id, 'host_activation'::text,
           case when m.joined_at <= now() - interval '96 hours' then 'invite_last_call' else 'invite_reminder' end, ''::text,
           -- the pool's open invite link, if it has one (the email never makes one: pool_share_link does, in the app)
           jsonb_build_object('pool', l.name, 'slug', l.slug, 'name', t.gm_name, 'members', _lc_members(l.id),
             'invite', (select i.code from league_invites i where i.league_id = l.id and i.team_id is null and i.invitee is null
                          and i.role = 'gm' and not i.revoked and i.expires_at > now() + interval '1 day' and i.uses < i.max_uses
                        order by i.expires_at desc limit 1))
    from league_members m join leagues l on l.id = m.league_id join _lc_reachable() p on p.user_id = m.user_id
    left join teams t on t.id = m.team_id
    where m.role = 'commish' and l.kind = 'predict' and l.status = 'active'
      and ((m.joined_at between now() - interval '72 hours' and now() - interval '20 hours')
        or (m.joined_at between now() - interval '168 hours' and now() - interval '96 hours'))
      and _lc_members(l.id) < 3;

  -- a member who joined a pool and hasn't made a call in it, a day later
  return query
    select 3, p.user_id, p.email, l.id, m.team_id, 'first_call'::text, 'first_call'::text, ''::text,
           jsonb_build_object('pool', l.name, 'slug', l.slug, 'name', t.gm_name, 'members', _lc_members(l.id))
    from league_members m join leagues l on l.id = m.league_id join _lc_reachable() p on p.user_id = m.user_id
    join teams t on t.id = m.team_id
    where m.role = 'gm' and l.kind = 'predict' and l.status = 'active'
      and m.joined_at between now() - interval '96 hours' and now() - interval '20 hours'
      and not _lc_called(l.id, m.team_id, m.joined_at, now());
end $$;

-- Decide and claim what is due. Returns the rows to send now (status 'queued'); in dry mode, the rows it would have
-- sent (status 'dry'). Service role only (the lifecycle edge function).
create or replace function public.lifecycle_plan(p_limit int default 200) returns jsonb
language plpgsql security definer set search_path = public, private as $$
declare
  mode text := coalesce(_lc_setting('mode'), 'off');
  enabled text[] := string_to_array(replace(coalesce(_lc_setting('enabled'), ''), ' ', ''), ',');
  lim int := greatest(1, least(coalesce(p_limit, 200), 500));
  out jsonb := '[]'; n int := 0; c record; new_id bigint;
begin
  if mode not in ('dry', 'on') then return out; end if;
  for c in select * from _lc_candidates() order by priority, league_id, user_id loop
    exit when n >= lim;
    -- in 'on', only the steps Patrick approved; in 'dry', every step, so the volumes can be read before approving
    continue when mode = 'on' and not (c.step = any (enabled));
    continue when exists (select 1 from private.lifecycle_sends s where s.user_id = c.user_id and s.league_id = c.league_id
                            and s.sequence = c.sequence and s.step = c.step and s.ref = c.ref);
    if _lc_holdout(c.user_id, c.sequence) then
      insert into private.lifecycle_sends (user_id, league_id, sequence, step, ref, status)
        values (c.user_id, c.league_id, c.sequence, c.step, c.ref, 'holdout') on conflict do nothing;
      continue;
    end if;
    continue when not _lc_quiet(c.user_id);
    insert into private.lifecycle_sends (user_id, league_id, sequence, step, ref, status)
      values (c.user_id, c.league_id, c.sequence, c.step, c.ref, case when mode = 'on' then 'queued' else 'dry' end)
      on conflict do nothing returning id into new_id;
    continue when new_id is null;
    n := n + 1;
    out := out || jsonb_build_array(jsonb_build_object('id', new_id, 'status', case when mode = 'on' then 'queued' else 'dry' end,
      'email', c.email, 'unsub', _lc_sig(c.email), 'sequence', c.sequence, 'step', c.step, 'league', c.league_id) || c.ctx);
    new_id := null;
  end loop;
  return out;
end $$;

-- the edge function's answer for each queued row
create or replace function public.lifecycle_mark(p_id bigint, p_status text, p_detail text default null) returns void
language sql security definer set search_path = public, private as $$
  update private.lifecycle_sends set status = p_status, detail = left(p_detail, 300),
    sent_at = case when p_status = 'sent' then now() else sent_at end
  where id = p_id and status = 'queued' and p_status in ('sent', 'failed')
$$;

-- The preview: one of every step with made-up names, for the edge function's ?preview=1 (Patrick reads the real
-- emails in his own inbox before approving them). Nothing is written and nobody real is in it.
create or replace function public.lifecycle_sample(p_email text) returns jsonb
language sql stable security definer set search_path = public, private as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', 0, 'status', 'preview', 'email', lower(btrim(p_email)), 'unsub', _lc_sig(p_email),
      'sequence', x.sequence, 'step', x.step, 'league', 0, 'pool', 'Friday Night Pool', 'slug', 'friday-night-pool',
      'name', 'Alex', 'members', x.members, 'invite', 'sample-invite', 'game', 'Weekly pick''em', 'round', 'Week 16',
      'locks_at', (now() + interval '22 hours')::text)), '[]')
  from (values ('picks_lock', 'picks_lock', 6), ('host_activation', 'invite_reminder', 1),
               ('host_activation', 'invite_last_call', 2), ('first_call', 'first_call', 6)) x (sequence, step, members)
$$;

-- The hourly job (the _cron migration beside this one): with the switch off it does nothing at all, so no request
-- leaves the database until Patrick turns the switch; otherwise it calls the lifecycle edge function.
create or replace function public._lifecycle_tick() returns void
language plpgsql security definer set search_path = public, private as $$
begin
  if coalesce(_lc_setting('mode'), 'off') not in ('dry', 'on') then return; end if;
  perform net.http_post(url := 'https://quakdkzdafzlhgjvmypg.supabase.co/functions/v1/lifecycle',
    headers := public._edge_headers(true), body := '{}'::jsonb, timeout_milliseconds := 60000);
end $$;
revoke execute on function public._lifecycle_tick(), public.lifecycle_sample(text) from public, anon, authenticated;
grant execute on function public.lifecycle_sample(text) to service_role;

-- The unsubscribe link (the app's Worker, /u, calls this with the public key): signed per address, one click,
-- no sign-in. Stops every lifecycle email to the address at once; sign-in codes and resets are untouched.
create or replace function public.lifecycle_unsubscribe(p_email text, p_sig text) returns boolean
language plpgsql security definer set search_path = public, private as $$
begin
  if coalesce(p_email, '') = '' or coalesce(p_sig, '') = '' or length(p_sig) <> 32 or p_sig <> _lc_sig(p_email) then
    return false;
  end if;
  insert into private.lifecycle_suppressed (email_hash) values (_lc_hash(p_email)) on conflict do nothing;
  return true;
end $$;

-- The switch, for the platform admins: mode off | dry | on, and the steps approved to send in 'on'.
create or replace function public.lifecycle_set(p_mode text, p_enabled text default null) returns jsonb
language plpgsql security definer set search_path = public, private as $$
begin
  if not is_platform_admin() then raise exception 'Only the platform can do that'; end if;
  if p_mode not in ('off', 'dry', 'on') then raise exception 'Mode is off, dry or on'; end if;
  update private.lifecycle_settings set value = p_mode, updated_at = now() where key = 'mode';
  if p_enabled is not null then
    update private.lifecycle_settings set value = p_enabled, updated_at = now() where key = 'enabled';
  end if;
  return (select jsonb_object_agg(key, value) from private.lifecycle_settings);
end $$;

-- where the switch stands, for the platform admins (and the edge function)
create or replace function public.lifecycle_status() returns jsonb
language sql stable security definer set search_path = public, private as $$
  select case when is_platform_admin() or auth.role() = 'service_role' then
    (select jsonb_object_agg(key, value) from private.lifecycle_settings)
    || jsonb_build_object('suppressed', (select count(*) from private.lifecycle_suppressed)) end
$$;
revoke execute on function public.lifecycle_status() from public, anon;
grant execute on function public.lifecycle_status() to authenticated, service_role;

-- The readout (docs/lifecycle-email.md section 6), for the platform admins and the Monday campaign review: per step,
-- how many were sent, dry, held out or failed in the window, and how many of each reached the step's goal (the host's
-- pool at three people within 7 days, a first call within 7 days, a call before the lock within 2 days). Counts only.
create or replace function public.lifecycle_readout(p_days int default 28) returns jsonb
language sql stable security definer set search_path = public, private as $$
  with s as (
    select x.*, t.id team_id from private.lifecycle_sends x
    left join teams t on t.league_id = x.league_id and t.user_id = x.user_id
    where x.created_at > now() - make_interval(days => greatest(1, least(coalesce(p_days, 28), 365)))
  ), g as (
    select s.sequence, s.step, s.status,
      case s.sequence
        when 'host_activation' then _lc_members(s.league_id, s.created_at + interval '7 days') >= 3
        when 'first_call' then _lc_called(s.league_id, s.team_id, s.created_at, s.created_at + interval '7 days')
        when 'picks_lock' then _lc_called(s.league_id, s.team_id, s.created_at, s.created_at + interval '2 days')
      end as goal
    from s
  )
  select case when is_platform_admin() or auth.role() = 'service_role' then coalesce(jsonb_agg(jsonb_build_object(
      'sequence', sequence, 'step', step, 'status', status, 'n', n, 'goal', goal_n) order by sequence, step, status), '[]') end
  from (select sequence, step, status, count(*) n, count(*) filter (where goal) goal_n from g group by 1, 2, 3) z
$$;

revoke execute on function public._lc_hash(text), public._lc_sig(text), public._lc_setting(text), public._lc_holdout(uuid, text),
  public._lc_quiet(uuid), public._lc_called(int, int, timestamptz, timestamptz), public._lc_members(int, timestamptz),
  public._lc_reachable(), public._lc_candidates(), public.lifecycle_plan(int), public.lifecycle_mark(bigint, text, text)
  from public, anon, authenticated;
grant execute on function public.lifecycle_plan(int), public.lifecycle_mark(bigint, text, text) to service_role;
revoke execute on function public.lifecycle_unsubscribe(text, text), public.lifecycle_set(text, text), public.lifecycle_readout(int)
  from public;
grant execute on function public.lifecycle_unsubscribe(text, text) to anon, authenticated;
grant execute on function public.lifecycle_set(text, text), public.lifecycle_readout(int) to authenticated, service_role;
