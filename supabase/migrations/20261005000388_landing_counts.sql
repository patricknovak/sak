-- Cross-brand landings, counted (8 December 2026, Planetterrian attribution convention v1 section 4). The weekly
-- campaign review could read the front door's counts (funnel_daily, migration 361) but not which campaign brought a
-- visit: funnel_daily keeps utm_source per page, so the Nerra house ad (sp_x_nerra_nfl_playoffs on Prediction Markets
-- and MAG 7) and any other sibling's link could not be told apart, and GA4 is out of the agents' reach. This keeps the
-- whole tag: one row per UTC day, source, medium, campaign, content and page, a number and nothing else, written by
-- landing/site.js only when the address carries a utm_campaign. Copied unchanged from planetterrian.com
-- sql/supabase/_template_landing_daily.sql, so every brand's table reads the same way. Safe to run twice.
--
create schema if not exists private;

create table if not exists private.landing_daily (
  day date not null,
  source text not null default '',
  medium text not null default '',
  campaign text not null,
  content text not null default '',
  page text not null default '',
  n int not null default 0,
  primary key (day, campaign, source, medium, content, page)
);
alter table private.landing_daily enable row level security;
revoke all on private.landing_daily from public, anon, authenticated;

create or replace function public.landing_hit(
  p_source text default '', p_medium text default '', p_campaign text default '',
  p_content text default '', p_page text default ''
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d  date := (now() at time zone 'utc')::date;
  s  text := lower(btrim(coalesce(p_source, '')));
  m  text := lower(btrim(coalesce(p_medium, '')));
  c  text := lower(btrim(coalesce(p_campaign, '')));
  ct text := lower(btrim(coalesce(p_content, '')));
  pg text := lower(btrim(coalesce(p_page, '')));
begin
  -- only a tagged landing is counted; a campaign outside the shape is dropped, not renamed
  if c !~ '^[a-z0-9][a-z0-9_.-]{0,63}$' then return; end if;
  if s !~ '^[a-z0-9_.-]{0,40}$' then s := 'other'; end if;
  if m !~ '^[a-z0-9_.-]{0,24}$' then m := 'other'; end if;
  if ct !~ '^[a-z0-9_.-]{0,64}$' then ct := 'other'; end if;
  if pg !~ '^[a-z0-9/_.-]{0,80}$' then pg := 'other'; end if;
  -- a day holds at most 2,000 distinct rows, so made-up tags can inflate a count but never grow the table
  if not exists (select 1 from private.landing_daily l
                 where l.day = d and l.campaign = c and l.source = s and l.medium = m and l.content = ct and l.page = pg)
     and (select count(*) from private.landing_daily l where l.day = d) >= 2000 then
    return;
  end if;
  insert into private.landing_daily as l (day, source, medium, campaign, content, page, n)
  values (d, s, m, c, ct, pg, 1)
  on conflict (day, campaign, source, medium, content, page)
  do update set n = l.n + 1 where l.n < 1000000;
end $$;
revoke execute on function public.landing_hit(text, text, text, text, text) from public;
grant execute on function public.landing_hit(text, text, text, text, text) to anon, authenticated;
