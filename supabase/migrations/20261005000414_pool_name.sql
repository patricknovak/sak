-- A pool member can change their own name (28 December 2026, docs/DEVELOPMENT.md §9.146).
--
-- A pool's seat goes by the person's name: the table, the chat, the reminders and the alerts all say teams.gm_name. The
-- one name box on Profile wrote teams.name, which no page of a pool shows, so a typo made while joining was there for
-- good: the chat announced a new name and every page kept the old one.
-- * In a prediction pool the box is the person's name now, and both columns take it.
-- * Two people in one pool can't go by one name: the rule someone joining already meets (nameTaken in the join function),
--   in the same words.
-- * A fantasy league's team name is as it was, and so is the GM's name under it.
-- Replaces one function in place, same arguments. The site shows a pool the box once this is live. Safe to run twice.

create or replace function public.update_my_team(p_name text, p_motto text, p_color text, p_emoji text,
  p_fav_nhl text, p_auto_lineup boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me int := _team(); old teams; nm text; pool boolean;
begin
  select * into old from teams where id = me;
  pool := exists (select 1 from leagues where id = old.league_id and kind = 'predict');
  -- one space between words, and no longer than the box someone joins with
  nm := coalesce(nullif(case when pool then btrim(left(regexp_replace(btrim(p_name), '\s+', ' ', 'g'), 40)) else trim(p_name) end, ''),
    case when pool then old.gm_name else old.name end);
  if pool and nm <> old.gm_name then
    if length(nm) < 2 then raise exception 'Tell us your name.'; end if;
    if exists (select 1 from teams t where t.league_id = old.league_id and t.id <> me and t.user_id is not null
        and lower(regexp_replace(btrim(t.gm_name), '\s+', ' ', 'g')) = lower(nm)) then
      raise exception '% is already in this pool. Add a last initial so friends can tell you apart.', nm;
    end if;
  end if;
  update teams set name = nm, gm_name = case when pool then nm else gm_name end, motto = p_motto,
    color = coalesce(p_color, color), emoji = coalesce(nullif(p_emoji, ''), emoji),
    fav_nhl = p_fav_nhl, auto_lineup = coalesce(p_auto_lineup, auto_lineup),
    auto_mode = case when p_auto_lineup is null then auto_mode
                     when p_auto_lineup and auto_mode = 'off' then 'day'
                     when not p_auto_lineup then 'off' else auto_mode end
  where id = me;
  if pool and nm <> old.gm_name then
    perform _sys('general', format('🪪 %s goes by %s now', old.gm_name, nm));
  elsif not pool and nm <> old.name then
    perform _sys('general', format('🪪 %s are now known as %s', old.name, nm));
  end if;
end $$;
