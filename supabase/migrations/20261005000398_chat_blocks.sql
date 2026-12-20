-- Blocking a member, and reporting a message (docs/DEVELOPMENT.md §9.71). Apple's rule 1.2 for an app where members
-- write to each other: a way to report what someone wrote, and a way to stop seeing someone. The lounges had the
-- report (migration 333); a league's own chat had neither.
--
-- * A block is one person not wanting to see another, in every league, pool and lounge they share: kept by account in
--   private.chat_blocks (nobody reads it directly). It goes with either account (the foreign keys cascade).
-- * chat_block(team, on): a member blocks, or unblocks, the person in a seat of their own league.
--   my_blocks(): the seats in the league open now whose person the caller has blocked; the site leaves their messages,
--   photos and "is typing" out. lounge_block(post): blocks whoever wrote a lounge post, whose name the reader never had.
-- * A lounge is read straight from lounge_messages, where the writer isn't on the row, so the reading rule itself
--   leaves out a blocked writer's posts (_lounge_blocked).
-- * chat_report(message): a member reports a message in their league's chat. The first report of a message bells the
--   league's commissioner and the platform admins with the line; one report per person per message.
-- Nothing here deletes or changes what anyone wrote.

create table if not exists private.chat_blocks (
  blocker uuid not null references auth.users(id) on delete cascade,
  blocked uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);
create index if not exists chat_blocks_blocked on private.chat_blocks (blocked);
revoke all on private.chat_blocks from public, anon, authenticated;

create table if not exists private.chat_reports (
  message_id bigint not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now(),
  primary key (message_id, user_id)
);
revoke all on private.chat_reports from public, anon, authenticated;

create or replace function public.chat_block(p_team int, p_on boolean default true) returns boolean
language plpgsql security definer set search_path = public, private as $$
declare who uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  perform _in_league('teams', p_team);
  select user_id into who from teams where id = p_team and league_id = current_league_id();
  if who is null then raise exception 'Nobody is in that seat'; end if;
  if who = auth.uid() then raise exception 'That''s you'; end if;
  if p_on then
    insert into chat_blocks (blocker, blocked) values (auth.uid(), who) on conflict do nothing;
  else
    delete from chat_blocks where blocker = auth.uid() and blocked = who;
  end if;
  return p_on;
end $$;
revoke execute on function public.chat_block(int, boolean) from public, anon;
grant execute on function public.chat_block(int, boolean) to authenticated;

create or replace function public.my_blocks() returns setof int
language sql stable security definer set search_path = public, private as $$
  select t.id from teams t join chat_blocks b on b.blocked = t.user_id
  where b.blocker = auth.uid() and t.league_id = current_league_id()
$$;
revoke execute on function public.my_blocks() from public, anon;
grant execute on function public.my_blocks() to authenticated;

-- how many people the caller has blocked anywhere, for Profile's "Unblock everyone"
create or replace function public.my_block_count() returns int
language sql stable security definer set search_path = public, private as $$
  select count(*)::int from chat_blocks where blocker = auth.uid()
$$;
revoke execute on function public.my_block_count() from public, anon;
grant execute on function public.my_block_count() to authenticated;

create or replace function public.chat_unblock_all() returns int
language plpgsql security definer set search_path = public, private as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  delete from chat_blocks where blocker = auth.uid();
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.chat_unblock_all() from public, anon;
grant execute on function public.chat_unblock_all() to authenticated;

-- a lounge post's writer, blocked by the reader? (the reading rule asks, so it must stay cheap: two key lookups)
create or replace function public._lounge_blocked(p_id bigint) returns boolean
language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from lounge_posts p join chat_blocks b on b.blocked = p.user_id
                 where p.id = p_id and b.blocker = auth.uid())
$$;
revoke execute on function public._lounge_blocked(bigint) from public, anon;
grant execute on function public._lounge_blocked(bigint) to authenticated;

drop policy if exists lounge_messages_read on public.lounge_messages;
create policy lounge_messages_read on public.lounge_messages for select to authenticated
  using (lounge in (select public._my_lounge_keys()) and not public._lounge_blocked(id));

create or replace function public.lounge_block(p_id bigint) returns boolean
language plpgsql security definer set search_path = public, private as $$
declare m record; who uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into m from lounge_messages where id = p_id;
  if m.id is null then return false; end if;
  if m.lounge not in (select _my_lounge_keys()) then raise exception 'You can''t see that lounge'; end if;
  select user_id into who from lounge_posts where id = p_id;
  if who is null then return false; end if;
  if who = auth.uid() then raise exception 'That''s your own post'; end if;
  insert into chat_blocks (blocker, blocked) values (auth.uid(), who) on conflict do nothing;
  return true;
end $$;
revoke execute on function public.lounge_block(bigint) from public, anon;
grant execute on function public.lounge_block(bigint) to authenticated;

create or replace function public.chat_report(p_message bigint) returns text
language plpgsql security definer set search_path = public, private as $$
declare m record; mine int; a record; t record; line text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  perform _in_league('messages', p_message);
  select * into m from messages where id = p_message and league_id = current_league_id();
  if m.id is null then return 'gone'; end if;
  select id into mine from teams where user_id = auth.uid() and league_id = m.league_id limit 1;
  if mine is null then raise exception 'You''re not in that league'; end if;
  if m.team_id = mine then raise exception 'That''s your own message'; end if;
  -- a private line is reported only by someone on it
  if m.channel like 'dm:%' and not (mine::text = any (string_to_array(substr(m.channel, 4), '-'))) then
    raise exception 'You can''t see that message'; end if;
  insert into chat_reports (message_id, user_id) values (p_message, auth.uid()) on conflict do nothing;
  if not found then return 'reported'; end if;
  if (select count(*) from chat_reports where message_id = p_message) > 1 then return 'reported'; end if;
  line := format('🚩 A message in the chat was reported: "%s" (%s)', left(coalesce(m.body, ''), 120), coalesce(_tname(m.team_id), 'the league'));
  -- the league's commissioner, unless it is theirs
  for t in select tm.id, tm.league_id from teams tm
           where tm.league_id = m.league_id and tm.is_commish and tm.user_id is not null and tm.id is distinct from m.team_id and tm.id <> mine loop
    insert into notifications (league_id, team_id, kind, body, link) values (t.league_id, t.id, 'chat_report', line, '/chat?m=' || p_message);
  end loop;
  -- and the platform's admins, on a seat of their own (the message itself stays inside its league)
  for a in select user_id from ops.platform_admins loop
    select tm.id, tm.league_id into t from teams tm join leagues l on l.id = tm.league_id
      where tm.user_id = a.user_id and l.status = 'active' order by (tm.league_id = m.league_id) desc, l.id limit 1;
    continue when t.id is null or t.league_id = m.league_id;
    insert into notifications (league_id, team_id, kind, body, link)
    values (t.league_id, t.id, 'chat_report', format('🚩 A message was reported in %s (league %s, message %s).', (select name from leagues where id = m.league_id), m.league_id, p_message), '/platform');
  end loop;
  return 'reported';
end $$;
revoke execute on function public.chat_report(bigint) from public, anon;
grant execute on function public.chat_report(bigint) to authenticated;
