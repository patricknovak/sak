-- A whole office or bar joins one pool from one Wi-Fi, and the link in the group chat lasts until the games
-- (22 December 2026, docs/DEVELOPMENT.md §9.133).
--
-- Two limits stopped exactly the groups the playoffs are for. A name-only join was counted by connection alone, ten a
-- day (migration 332), so the eleventh person at the party was asked for an email. And a pool's open link lasted thirty
-- days or fifty people (migration 162), so one shared in mid-December was dead before the first playoff game.
--
-- Now a join is counted against its pool as well as its connection: a connection may bring 75 people a day into ONE
-- pool whose open link is good, 100 across all pools, and a pool takes 200 name-only people a day from anywhere. A join
-- with no such link behind it keeps the old ten. The day's total for everyone goes from 300 to 2,000, or four full
-- offices would have shut the door on the rest.
--
-- A pool's open link lasts 120 days and 200 people, and sharing it again renews the same link (never past a year)
-- instead of minting another, so the one already in the chat works again. A cancelled link stays cancelled, and so does
-- every link older than it: they are neither renewed nor extended.
--
-- The join function asks the old check until this is run. Adds one column, one function; replaces pool_share_link;
-- extends the open links that are out there now. Safe to run twice.

alter table private.guest_joins add column if not exists league_id int;   -- no foreign key: a deleted pool gives nobody their joins back
create index if not exists guest_joins_league_at on private.guest_joins (league_id, at);

-- null when a name-only join on this invite may go ahead (and counts it), else the reason in the newcomer's words.
-- The one-argument check stays for the join function that is live until the new one is.
create or replace function public._guest_join_check(p_ip text, p_code text) returns text
language plpgsql security definer set search_path = public, private as $$
declare
  lid int; group_link boolean; here int; here_pool int;
  day constant timestamptz := now() - interval '1 day';
begin
  if coalesce(length(p_ip), 0) < 8 then return 'Add an email to join.'; end if;
  -- one at a time, so sixty phones in the same minute are counted, not guessed at
  perform pg_advisory_xact_lock(hashtext('guest_join_check'));
  delete from private.guest_joins where at < now() - interval '2 days';

  select i.league_id, i.team_id is null and i.invitee is null and i.role = 'gm' and l.kind = 'predict'
         and not i.revoked and i.expires_at >= now() and i.uses < i.max_uses
    into lid, group_link
  from league_invites i join leagues l on l.id = i.league_id where i.code = lower(trim(p_code));
  group_link := coalesce(group_link, false);

  select count(*), count(*) filter (where league_id = lid) into here, here_pool
  from private.guest_joins where ip = p_ip and at > day;
  if here >= (case when group_link then 100 else 10 end) or here_pool >= 75 then
    return 'A lot of people have joined from this connection today. Add an email and you''re in, or switch your phone off this Wi-Fi and join with just your name.';
  end if;
  if lid is not null and (select count(*) from private.guest_joins where league_id = lid and at > day) >= 200 then
    return 'This pool has filled up fast today. Add an email and you''re in, or join with just your name tomorrow.';
  end if;
  if (select count(*) from private.guest_joins where at > day) >= 2000 then
    return 'Joining without an email is busy right now. Add an email to join.';
  end if;
  insert into private.guest_joins (ip, league_id) values (p_ip, lid);
  return null;
end $$;
revoke execute on function public._guest_join_check(text, text) from public, anon, authenticated;
grant execute on function public._guest_join_check(text, text) to service_role;

-- the pool's one open link, for any member who shares it: the good one if there is one, else the newest that ran out,
-- renewed, else a fresh one. Only a link newer than the last one cancelled is ever renewed.
create or replace function public.pool_share_link() returns text
language plpgsql security definer set search_path = public as $$
declare me int := _team(); lid int := current_league_id(); inv league_invites; cut timestamptz; code text;
begin
  if me is null or (select role from teams where id = me) <> 'gm' then raise exception 'Only members share the pool'; end if;
  if (select kind from leagues where id = lid) <> 'predict' then raise exception 'Open links are for prediction pools'; end if;
  -- two people sharing a link that ran out get the same one back
  perform pg_advisory_xact_lock(hashtext('pool_share_link:' || lid));
  select max(created_at) into cut from league_invites
  where league_id = lid and team_id is null and invitee is null and role = 'gm' and revoked;
  select i.* into inv from league_invites i
  where i.league_id = lid and i.team_id is null and i.invitee is null and i.role = 'gm' and not i.revoked
    and ((i.expires_at > now() + interval '1 day' and i.uses < i.max_uses)
      or ((cut is null or i.created_at > cut) and i.created_at > now() - interval '300 days' and i.uses < 1000))
  order by (i.expires_at > now() + interval '1 day' and i.uses < i.max_uses) desc, i.expires_at desc, i.created_at desc limit 1;
  if inv.code is not null then
    -- under sixty days or fifty places left: another 120 days and room for 200 more, a year and a thousand people at most
    if (cut is null or inv.created_at > cut) and (inv.expires_at < now() + interval '60 days' or inv.uses > inv.max_uses - 50) then
      update league_invites i set
        expires_at = greatest(i.expires_at, least(now() + interval '120 days', i.created_at + interval '365 days')),
        max_uses = greatest(i.max_uses, least(i.uses + 200, 1000))
      where i.code = inv.code;
    end if;
    return inv.code;
  end if;
  code := lower(substr(encode(extensions.gen_random_bytes(8), 'hex'), 1, 12));
  insert into league_invites (code, league_id, team_id, role, created_by, expires_at, max_uses)
  values (code, lid, null, 'gm', auth.uid(), now() + interval '120 days', 200);
  return code;
end $$;
revoke execute on function public.pool_share_link() from public, anon;
grant execute on function public.pool_share_link() to authenticated;

-- the links already in the group chats get the same life, counted from the day they were made
update league_invites i set
  expires_at = greatest(i.expires_at, i.created_at + interval '120 days'),
  max_uses = greatest(i.max_uses, 200)
from leagues l
where l.id = i.league_id and l.kind = 'predict'
  and i.team_id is null and i.invitee is null and i.role = 'gm' and not i.revoked
  and i.max_uses >= 50 and i.created_at > now() - interval '120 days'
  and (i.expires_at < i.created_at + interval '120 days' or i.max_uses < 200)
  and not exists (select 1 from league_invites r where r.league_id = i.league_id and r.team_id is null and r.invitee is null
    and r.role = 'gm' and r.revoked and r.created_at >= i.created_at);
