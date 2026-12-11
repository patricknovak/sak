-- Two changes to trades, asked for by the commissioner on 10 December 2026.
--
-- 1. Draft picks two years out. Every team has always owned this draft's picks and next year's (migration 10,
--    ensure_future_picks); now it owns the draft after that too, so a GM can deal a pick two drafts ahead. The
--    trigger on league_rules (season or rounds changed) keeps the three drafts topped up as the seasons roll, and the
--    leagues that already have picks get the new draft's now. Nothing else changes: a pick is still tradable until it
--    is used, the draft order is still set for one draft at a time.
--
-- 2. Future considerations. A trade can carry a line of free text, "Future Considerations", for terms nobody can
--    pin down on the day (a pick that depends on where a team finishes, a player to be named, a favour owed). It is a
--    note on the record, never something the site enforces or settles: it is written when the offer is made (or
--    countered), shown on the offer, the trade card in chat and the Trades page, and stays on the trade after the
--    commish approves it. propose_trade and propose_multi_trade gain p_future; their old signatures are renamed out of
--    the way (two would make the site's calls ambiguous) and closed to callers, as migration 101 did.

set client_min_messages = warning;

-- ───────────── picks for this draft and the next two ─────────────
create or replace function public.ensure_future_picks() returns void
language plpgsql security definer set search_path = public as $$
declare s text := (select season from league);
begin
  perform _ensure_picks(s);
  perform _ensure_picks(_next_season(s));
  perform _ensure_picks(_next_season(_next_season(s)));
end $$;
revoke all on function public.ensure_future_picks() from public, anon, authenticated;

-- the leagues that already deal picks get the extra draft now (a league that hasn't drafted gets its picks when it does)
do $$
declare lid int;
begin
  for lid in select distinct league_id from public.draft_picks order by 1 loop
    perform set_config('app.league_id', lid::text, true);
    perform public.ensure_future_picks();
  end loop;
  perform set_config('app.league_id', '', true);
end $$;

-- ───────────── future considerations ─────────────
alter table public.trades add column if not exists future_considerations text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'trades_future_considerations_len' and conrelid = 'public.trades'::regclass) then
    alter table public.trades add constraint trades_future_considerations_len check (char_length(future_considerations) <= 500);
  end if;
end $$;

-- blank means none; long text is a mistake, not a contract
create or replace function public._future_text(p text) returns text
language plpgsql immutable set search_path = public as $$
begin
  p := nullif(btrim(coalesce(p, '')), '');
  if char_length(p) > 500 then raise exception 'Keep future considerations to 500 characters'; end if;
  return p;
end $$;
revoke all on function public._future_text(text) from public, anon;

do $$
begin
  if to_regprocedure('public.propose_trade(int, int[], int[], int[], int[], text, int, int, int, int, int[], bigint)') is not null then
    alter function public.propose_trade(int, int[], int[], int[], int[], text, int, int, int, int, int[], bigint) rename to propose_trade_before_future;
    revoke execute on function public.propose_trade_before_future(int, int[], int[], int[], int[], text, int, int, int, int, int[], bigint) from public, anon, authenticated;
  end if;
  if to_regprocedure('public.propose_multi_trade(jsonb, text, int[])') is not null then
    alter function public.propose_multi_trade(jsonb, text, int[]) rename to propose_multi_trade_before_future;
    revoke execute on function public.propose_multi_trade_before_future(jsonb, text, int[]) from public, anon, authenticated;
  end if;
end $$;

create or replace function public.propose_trade(p_to int, p_give int[], p_get int[], p_give_picks int[] default '{}', p_get_picks int[] default '{}', p_note text default null,
  p_give_pickups int default 0, p_get_pickups int default 0, p_give_coins int default 0, p_get_coins int default 0, p_drops int[] default '{}',
  p_counter bigint default null, p_future text default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare me int := _team(); l league; tid bigint; o trades;
begin
  perform public._in_league('teams', p_to); perform _gm_only(); perform _not_cut();
  select * into l from league;
  if l.trade_deadline is not null and now() > l.trade_deadline then raise exception 'The trade deadline has passed'; end if;
  if l.phase = 'draft' then raise exception 'No trades during the live draft'; end if;
  if p_to = me then raise exception 'You can''t trade with yourself'; end if;
  if not exists (select 1 from teams where id = p_to and role = 'gm') then raise exception 'Only GMs can be in a trade'; end if;
  p_give := coalesce(p_give, '{}'); p_get := coalesce(p_get, '{}'); p_give_picks := coalesce(p_give_picks, '{}'); p_get_picks := coalesce(p_get_picks, '{}');
  p_give_pickups := greatest(coalesce(p_give_pickups, 0), 0); p_get_pickups := greatest(coalesce(p_get_pickups, 0), 0);
  p_give_coins := greatest(coalesce(p_give_coins, 0), 0); p_get_coins := greatest(coalesce(p_get_coins, 0), 0);
  if cardinality(p_give) + cardinality(p_get) + cardinality(p_give_picks) + cardinality(p_get_picks) + p_give_pickups + p_get_pickups + p_give_coins + p_get_coins = 0 then
    raise exception 'Add something to the trade';
  end if;
  if exists (select 1 from unnest(p_give) x where not exists (select 1 from rosters where player_id = x and team_id = me))
    or exists (select 1 from unnest(p_get) x where not exists (select 1 from rosters where player_id = x and team_id = p_to))
    or exists (select 1 from unnest(p_give_picks) x where not exists (select 1 from draft_picks where id = x and team_id = me and player_id is null))
    or exists (select 1 from unnest(p_get_picks) x where not exists (select 1 from draft_picks where id = x and team_id = p_to and player_id is null)) then
    raise exception 'Some of those assets aren''t owned by the right team';
  end if;
  -- a counter answers an offer made to you, by the GM who made it; that offer closes as countered
  if p_counter is not null then
    perform public._in_league('trades', p_counter);
    select * into o from trades where id = p_counter for update;
    if o.status is distinct from 'proposed' or o.parties is not null or o.to_team <> me or o.from_team <> p_to then
      raise exception 'You can only counter an open offer made to you';
    end if;
  end if;
  perform _check_trade_extras(me, p_give_pickups, p_give_coins);
  perform _check_trade_extras(p_to, p_get_pickups, p_get_coins);
  insert into trades (season, from_team, to_team, note, counter_of, future_considerations)
    values (l.season, me, p_to, p_note, p_counter, _future_text(p_future)) returning id into tid;
  insert into trade_items (trade_id, from_team, player_id) select tid, me, x from unnest(p_give) x;
  insert into trade_items (trade_id, from_team, player_id) select tid, p_to, x from unnest(p_get) x;
  insert into trade_items (trade_id, from_team, pick_id) select tid, me, x from unnest(p_give_picks) x;
  insert into trade_items (trade_id, from_team, pick_id) select tid, p_to, x from unnest(p_get_picks) x;
  if p_give_pickups > 0 then insert into trade_items (trade_id, from_team, pickups) values (tid, me, p_give_pickups); end if;
  if p_get_pickups > 0 then insert into trade_items (trade_id, from_team, pickups) values (tid, p_to, p_get_pickups); end if;
  if p_give_coins > 0 then insert into trade_items (trade_id, from_team, coins) values (tid, me, p_give_coins); end if;
  if p_get_coins > 0 then insert into trade_items (trade_id, from_team, coins) values (tid, p_to, p_get_coins); end if;
  -- your own roster has to fit: name your drops now (the other GM names theirs when accepting)
  perform _trade_add_drops(tid, me, p_drops);
  perform _trade_check_room(tid, me, true);
  if p_counter is not null then
    update trades set status = 'countered', responded_at = now() where id = p_counter;
    perform _notify(p_to, 'trade', format('%s countered your trade offer', _tname(me)), '/trades');
  else
    perform _notify(p_to, 'trade', format('%s sent you a trade offer', _tname(me)), '/trades');
  end if;
  return tid;
end $$;
revoke execute on function public.propose_trade(int, int[], int[], int[], int[], text, int, int, int, int, int[], bigint, text) from public, anon;
grant execute on function public.propose_trade(int, int[], int[], int[], int[], text, int, int, int, int, int[], bigint, text) to authenticated;

create or replace function public.propose_multi_trade(p_items jsonb, p_note text default null, p_drops int[] default '{}', p_future text default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare me int := _team(); l league; tid bigint; it jsonb; parts int[]; f int; t int; pid int; kid int; pk int; cn int; other int;
begin
  perform _gm_only(); perform _not_cut();
  select * into l from league;
  if l.trade_deadline is not null and now() > l.trade_deadline then raise exception 'The trade deadline has passed'; end if;
  if l.phase = 'draft' then raise exception 'No trades during the live draft'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Add something to the trade'; end if;
  select array_agg(distinct x order by x) into parts
    from (select (i->>'from')::int as x from jsonb_array_elements(p_items) i union select (i->>'to')::int from jsonb_array_elements(p_items) i) s;
  if not (me = any (parts)) then raise exception 'You have to be part of your own trade'; end if;
  if array_length(parts, 1) < 2 then raise exception 'A trade needs at least two teams'; end if;
  if exists (select 1 from unnest(parts) x where not exists (select 1 from teams where id = x and role = 'gm')) then raise exception 'Only GMs can be in a trade'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    f := (it->>'from')::int; t := (it->>'to')::int; pid := (it->>'player_id')::int; kid := (it->>'pick_id')::int;
    pk := nullif((it->>'pickups')::int, 0); cn := nullif((it->>'coins')::int, 0);
    if f = t then raise exception 'An asset can''t go to the team that already has it'; end if;
    if (pid is not null)::int + (kid is not null)::int + (pk is not null)::int + (cn is not null)::int <> 1 then raise exception 'Each item is one player, one pick, pickups or coins'; end if;
    if pid is not null and not exists (select 1 from rosters where player_id = pid and team_id = f) then raise exception 'Some of those assets aren''t owned by the right team'; end if;
    if kid is not null and not exists (select 1 from draft_picks where id = kid and team_id = f and player_id is null) then raise exception 'Some of those assets aren''t owned by the right team'; end if;
  end loop;
  for f in select x from unnest(parts) x loop
    perform _check_trade_extras(f,
      (select coalesce(sum((i->>'pickups')::int), 0) from jsonb_array_elements(p_items) i where (i->>'from')::int = f)::int,
      (select coalesce(sum((i->>'coins')::int), 0) from jsonb_array_elements(p_items) i where (i->>'from')::int = f)::int);
  end loop;
  select x into other from unnest(parts) x where x <> me order by x limit 1;
  insert into trades (season, from_team, to_team, note, parties, accepted_by, future_considerations)
    values (l.season, me, other, p_note, parts, array[me], _future_text(p_future)) returning id into tid;
  insert into trade_items (trade_id, from_team, to_team, player_id, pick_id, pickups, coins)
    select tid, (i->>'from')::int, (i->>'to')::int, (i->>'player_id')::int, (i->>'pick_id')::int, nullif((i->>'pickups')::int, 0), nullif((i->>'coins')::int, 0) from jsonb_array_elements(p_items) i;
  perform _trade_add_drops(tid, me, p_drops);
  perform _trade_check_room(tid, me, true);
  for t in select x from unnest(parts) x where x <> me loop
    perform _notify(t, 'trade', format('%s proposed a %s-team trade with you', _tname(me), array_length(parts, 1)), '/trades');
  end loop;
  return tid;
end $$;
revoke execute on function public.propose_multi_trade(jsonb, text, int[], text) from public, anon;
grant execute on function public.propose_multi_trade(jsonb, text, int[], text) to authenticated;

-- the offer's line in league chat says when there's more to the deal than its items (the card under it shows the words)
create or replace function public._trade_offer_line() returns trigger
language plpgsql security definer set search_path = public as $$
declare tr trades; parts int[]; summary text;
begin
  select * into tr from trades where id = new.id;
  if not found or tr.status <> 'proposed' then return null; end if;
  if exists (select 1 from messages where league_id = tr.league_id and kind = 'system' and channel = 'general' and (meta->>'trade')::bigint = tr.id) then return null; end if;
  if tr.parties is null then
    summary := format('%s offer %s to %s for %s', _tname(tr.from_team),
      coalesce((select string_agg(_item_label(i), ', ') from trade_items i where trade_id = tr.id and from_team = tr.from_team and not release), 'nothing'),
      _tname(tr.to_team),
      coalesce((select string_agg(_item_label(i), ', ') from trade_items i where trade_id = tr.id and from_team = tr.to_team and not release), 'nothing'));
  else
    parts := tr.parties;
    summary := format('%s put a %s-team deal to %s', _tname(tr.from_team), cardinality(parts),
      (select string_agg(_tname(x), ', ') from unnest(parts) x where x <> tr.from_team));
  end if;
  if tr.future_considerations is not null then summary := summary || ', plus future considerations'; end if;
  insert into messages (channel, kind, body, meta, league_id)
    values ('general', 'system', case when tr.counter_of is null then '📨 Trade offer: ' else '📨 Counter-offer: ' end || summary,
      jsonb_build_object('trade', tr.id, 'offer', true), tr.league_id);
  return null;
-- a line that can't be written never costs the GM their offer
exception when others then
  raise warning 'trade offer line for trade %: %', new.id, sqlerrm;
  return null;
end $$;
revoke execute on function public._trade_offer_line() from public, anon, authenticated;
