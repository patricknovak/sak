-- An invite link tapped again by someone already in the pool (22 December 2026, docs/DEVELOPMENT.md §9.131).
--
-- The link in the group chat is how friends come back, and "Remind the group" sends it again. It opened the pitch for a
-- stranger ("Joining adds this pool to your account") every time, and once the link had expired or let in its fifty it
-- said the invite didn't open, to people who were in. The page couldn't tell: invite_preview says nothing about which
-- league an invite is for, on purpose, since anyone holding the code may read it. This answers one signed-in person
-- about themselves: the league the invite is for if they have a seat in it, whatever became of the link, else null.
-- Until it is run the page works as before. Safe to run twice.
create or replace function public.invite_seat(p_code text) returns integer
language sql stable security definer set search_path = public as $$
  select m.league_id from league_invites i join league_members m on m.league_id = i.league_id
  where i.code = lower(trim(p_code)) and m.user_id = auth.uid()
$$;
revoke execute on function public.invite_seat(text) from public, anon;
grant execute on function public.invite_seat(text) to authenticated;
