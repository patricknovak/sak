-- Where a pool came from, whichever door it was started through (attribution convention v1, planetterrian.com's
-- docs/attribution-convention.md).
--
-- A pool started by someone new goes through the join function, which has recorded its first-touch UTM and referrer
-- on private.pool_signups since migration 241. A pool started by someone already signed in (every SaK GM, every host
-- who comes back for the NFL playoffs or March Madness) goes through pool_start, which recorded nothing, so a host
-- recruited with a tracked link (`src=hosts`, `utm_campaign=sp_hosts_winter`) left no trace once they were signed in.
--
-- Now the site sends, right after pool_start (or fantasy_start) returns, where the pool came from:
--   * `link`: the tagged link of the visit that started it (the last one in seven days that carried a `utm_*` or a
--     `src`, kept in the browser as `sp_last_touch`), so the host program's links are counted on the pool they started;
--   * `first_touch`: the browser's first visit ever (`sp_first_touch`), in the convention's seven columns.
-- pool_start_source() keeps one row per pool in private.pool_sources, written once, only by the account that owns
-- the pool, within an hour of its start, and only for a pool the new-account door hasn't recorded already. It holds no
-- person: no account id, no address, the referrer as a host only and the landing as a path only, so deleting an account
-- (migration 371) has nothing here to remove. It never blocks a start: the site ignores its errors.
--
-- Two readers: platform_pool_sources() for the Platform page (platform admins), and mission_control_channels() for the
-- portfolio's Mission Control (passcode-gated, the convention's contract: counts by first-touch source and campaign),
-- over pools started (both doors) and waitlist sign-ups, test accounts left out as in mission_control_counts.
-- Safe to run twice.

create table if not exists private.pool_sources (
  league_id int primary key,
  door text not null default 'signed_in' check (door in ('signed_in')),
  -- the link that started it
  src text check (length(src) <= 80),
  link_source text check (length(link_source) <= 120),
  link_medium text check (length(link_medium) <= 120),
  link_campaign text check (length(link_campaign) <= 160),
  link_content text check (length(link_content) <= 160),
  link_landing text check (length(link_landing) <= 300),
  link_at timestamptz,
  -- the browser's first visit (convention v1)
  first_touch_source text check (length(first_touch_source) <= 120),
  first_touch_medium text check (length(first_touch_medium) <= 120),
  first_touch_campaign text check (length(first_touch_campaign) <= 160),
  first_touch_content text check (length(first_touch_content) <= 160),
  first_touch_referrer text check (length(first_touch_referrer) <= 255),
  first_touch_landing text check (length(first_touch_landing) <= 300),
  first_touch_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists pool_sources_created on private.pool_sources (created_at);
revoke all on private.pool_sources from public, anon, authenticated;
comment on table private.pool_sources is
  'Where a pool started by a signed-in account came from: the start link and the browser''s first touch (attribution convention v1). One row per pool, written once by pool_start_source.';

-- a referrer URL as its host, lowercased; none for our own addresses (a hop from the landing to the app is not a source)
create or replace function public._touch_host(p_url text) returns text
language sql immutable set search_path = public as $$
  select case when h is null or h = '' or h = 'superpoolsai.com' or h like '%.superpoolsai.com' then null else left(h, 255) end
  from (select lower(substring(btrim(coalesce(p_url, '')) from '^[a-zA-Z][a-zA-Z0-9+.-]*://(?:[^/?#@]*@)?([^/?#:]+)')) h) x
$$;
revoke execute on function public._touch_host(text) from public, anon, authenticated;

-- a short text from the browser: trimmed, cut, empty as null
create or replace function public._touch_text(p jsonb, p_key text, p_max int) returns text
language sql immutable set search_path = public as $$
  select nullif(left(btrim(coalesce(p->>p_key, '')), p_max), '')
$$;
revoke execute on function public._touch_text(jsonb, text, int) from public, anon, authenticated;

-- a time from the browser, kept only when it is a real time in the past year and not ahead of now
create or replace function public._touch_time(p text) returns timestamptz
language plpgsql immutable set search_path = public as $$
declare t timestamptz;
begin
  if p is null or p !~ '^\d{4}-\d{2}-\d{2}' then return null; end if;
  begin t := p::timestamptz; exception when others then return null; end;
  return t;
end $$;
revoke execute on function public._touch_time(text) from public, anon, authenticated;

create or replace function public.pool_start_source(p_league int, p_attr jsonb) returns boolean
language plpgsql security definer set search_path = public, private as $$
declare
  ft jsonb := case when jsonb_typeof(p_attr->'first_touch') = 'object' then p_attr->'first_touch' else '{}'::jsonb end;
  lk jsonb := case when jsonb_typeof(p_attr->'link') = 'object' then p_attr->'link' else '{}'::jsonb end;
  ref text; ft_at timestamptz; lk_at timestamptz; n int;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  -- only the pool's owner, only just after its start, and only where the new-account door recorded nothing
  if not exists (select 1 from leagues where id = p_league and owner_user = auth.uid() and created_at > now() - interval '1 hour') then
    return false;
  end if;
  if exists (select 1 from private.pool_signups where league_id = p_league) then return false; end if;
  ref := _touch_host(ft->>'referrer');
  ft_at := _touch_time(ft->>'at');
  if ft_at > now() or ft_at < now() - interval '400 days' then ft_at := null; end if;
  lk_at := _touch_time(lk->>'at');
  if lk_at > now() or lk_at < now() - interval '8 days' then lk_at := null; end if;
  insert into private.pool_sources (league_id, src, link_source, link_medium, link_campaign, link_content, link_landing, link_at,
    first_touch_source, first_touch_medium, first_touch_campaign, first_touch_content, first_touch_referrer, first_touch_landing, first_touch_at)
  values (p_league,
    lower(_touch_text(lk, 'src', 80)), lower(_touch_text(lk, 'source', 120)), lower(_touch_text(lk, 'medium', 120)),
    lower(_touch_text(lk, 'campaign', 160)), _touch_text(lk, 'content', 160),
    nullif(split_part(split_part(_touch_text(lk, 'landing', 300), '?', 1), '#', 1), ''), lk_at,
    -- the convention: utm_source, else the referring host, else (direct)
    coalesce(lower(_touch_text(ft, 'source', 120)), ref, '(direct)'),
    coalesce(lower(_touch_text(ft, 'medium', 120)), case when ref is not null then '(referral)' else '(none)' end),
    lower(_touch_text(ft, 'campaign', 160)), _touch_text(ft, 'content', 160), ref,
    nullif(split_part(split_part(_touch_text(ft, 'landing', 300), '?', 1), '#', 1), ''), ft_at)
  on conflict (league_id) do nothing;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke execute on function public.pool_start_source(int, jsonb) from public, anon;
grant execute on function public.pool_start_source(int, jsonb) to authenticated;

-- every pool started, with where it came from, whichever door: the start link first, then the first touch
create or replace function public._pool_start_channels() returns table (league_id int, at timestamptz, door text, src text,
  source text, medium text, campaign text, first_source text, first_campaign text, is_real boolean)
language sql stable security definer set search_path = public, private as $$
  select l.id, l.created_at,
    case when ps.league_id is not null then 'signed_in' when su.league_id is not null then 'new_account' else 'unrecorded' end,
    ps.src,
    -- the link that started it, else the first touch; a new account's row is its first touch (migration 241)
    case when ps.league_id is not null then coalesce(ps.link_source, ps.first_touch_source)
         when su.league_id is not null then
           case when su.utm_source is null and su.referrer is null and su.at < timestamptz '2026-11-03' then '(before capture)'
                else coalesce(lower(su.utm_source), _touch_host(su.referrer), '(direct)') end
         else '(before capture)' end,
    case when ps.league_id is not null then coalesce(ps.link_medium, ps.first_touch_medium)
         when su.league_id is not null then coalesce(lower(su.utm_medium), case when _touch_host(su.referrer) is not null then '(referral)' else '(none)' end) end,
    case when ps.league_id is not null then coalesce(ps.link_campaign, ps.first_touch_campaign)
         when su.league_id is not null then lower(su.utm_campaign) end,
    coalesce(ps.first_touch_source, case when su.league_id is not null then coalesce(lower(su.utm_source), _touch_host(su.referrer), '(direct)') end),
    coalesce(ps.first_touch_campaign, lower(su.utm_campaign)),
    not coalesce(a.is_test, false) and not coalesce(_mc_test_email(u.email), false)
  from leagues l
  left join private.pool_sources ps on ps.league_id = l.id
  left join lateral (select * from private.pool_signups s where s.league_id = l.id order by s.at limit 1) su on true
  left join accounts a on a.user_id = l.owner_user
  left join auth.users u on u.id = l.owner_user
  where l.owner_user is not null
$$;
revoke execute on function public._pool_start_channels() from public, anon, authenticated;

-- the Platform page: pools started in the last p_days by door, start link and source (platform admins only)
create or replace function public.platform_pool_sources(p_days int default 90) returns jsonb
language plpgsql stable security definer set search_path = public, private as $$
declare d int := greatest(1, least(coalesce(p_days, 90), 400));
begin
  if not is_platform_admin() then raise exception 'Platform admins only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('door', door, 'src', src, 'source', source, 'medium', medium, 'campaign', campaign, 'pools', n)
                                    order by n desc, door, source)
                   from (select door, src, source, medium, campaign, count(*)::int n from _pool_start_channels()
                         where is_real and at > now() - make_interval(days => d) group by 1, 2, 3, 4, 5) x), '[]'::jsonb);
end $$;
revoke execute on function public.platform_pool_sources(int) from public, anon;
grant execute on function public.platform_pool_sources(int) to authenticated;

-- Mission Control (convention v1, sql/supabase/_template_first_touch.sql): capture rows by first-touch source and
-- campaign. For Super Pools a capture is a pool started (either door) or a waitlist sign-up; a pool counts under the
-- link that started it, else its first touch.
create or replace function public.mission_control_channels(
  p_last7_start timestamptz,
  p_last7_end timestamptz,
  p_last30_start timestamptz,
  p_passcode text
) returns table (dimension text, key text, last_7d bigint, last_30d bigint)
language plpgsql stable security definer
set search_path to 'public', 'private', 'mission_control', 'extensions', 'auth'
as $function$
begin
  if p_passcode is null or not exists (
       select 1 from mission_control.counts_passcode
       where sha256_hex = encode(extensions.digest(p_passcode, 'sha256'), 'hex')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query
  with real_rows as (
    select c.at as created_at, coalesce(c.source, '(before capture)') as src, c.campaign as camp
    from public._pool_start_channels() c
    where c.is_real and c.at >= p_last30_start and c.at < p_last7_end
    union all
    select w.created_at,
           case when w.utm_source is null and w.referrer is null and w.created_at < timestamptz '2026-11-03' then '(before capture)'
                else coalesce(lower(w.utm_source), public._touch_host(w.referrer), '(direct)') end,
           lower(w.utm_campaign)
    from public.waitlist w
    where w.created_at >= p_last30_start and w.created_at < p_last7_end and not public._mc_test_email(w.email)
  )
  select 'source'::text, r.src,
         count(*) filter (where r.created_at >= p_last7_start)::bigint,
         count(*)::bigint
  from real_rows r group by r.src
  union all
  select 'campaign'::text, r.camp,
         count(*) filter (where r.created_at >= p_last7_start)::bigint,
         count(*)::bigint
  from real_rows r where r.camp is not null group by r.camp;
end;
$function$;
revoke all on function public.mission_control_channels(timestamptz, timestamptz, timestamptz, text) from public;
grant execute on function public.mission_control_channels(timestamptz, timestamptz, timestamptz, text) to anon, service_role;
