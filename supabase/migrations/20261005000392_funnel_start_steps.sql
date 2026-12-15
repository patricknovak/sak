-- The start page, step by step (15 December 2026). The front door's count (migration 361) said the start page was opened
-- 229 times in three weeks and Start pressed once, but not where the other 228 stopped: on what they were starting, the
-- event, the games, or the name and account. The site now counts each step it reaches as 'start_step', its page the
-- kind of start and the step ('sports-follow', 'sports-kinds', 'sports-details', 'questions-details', 'fantasy-details'),
-- the same day totals with nothing that names or follows anyone. Only the list of steps changes. Safe to run twice.

create or replace function public.funnel_hit(p_step text, p_page text default '', p_src text default '') returns void
language plpgsql security definer set search_path = public, private as $$
declare pg text := lower(coalesce(p_page, '')); s text := lower(coalesce(p_src, ''));
begin
  if p_step is null or p_step not in ('view', 'start_open', 'start_step', 'start_go') then return; end if;
  if pg !~ '^[a-z0-9_-]{0,32}$' then pg := 'other'; end if;
  if s !~ '^[a-z0-9_.-]{0,32}$' then s := 'other'; end if;
  insert into private.funnel_daily (day, step, page, src, n) values (today_et(), p_step, pg, s, 1)
  on conflict (day, step, page, src) do update set n = private.funnel_daily.n + 1
    where private.funnel_daily.n < 1000000;
end $$;
revoke execute on function public.funnel_hit(text, text, text) from public;
grant execute on function public.funnel_hit(text, text, text) to anon, authenticated;
