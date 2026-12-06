-- A no with a reason (6 December 2026, the SaK review, docs/DEVELOPMENT.md §9.54). SaK's season had 106 trade offers
-- and one approved trade: 66 declined, and not one of them said why, so the GM who made the offer learned nothing and
-- offered again blind (one GM made the same partner eight offers). decline_trade turns an offer down like
-- respond_trade(id, false) and carries a short reason: it is kept on the trade (shown on the offer and its chat card)
-- and is in the bell the offering GM gets. respond_trade stays as it is for older copies of the site.
-- Safe to run twice.

alter table public.trades add column if not exists decline_reason text;

create or replace function public.decline_trade(p_trade bigint, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare me int := _team(); tr trades; t int; why text := nullif(btrim(left(coalesce(p_reason, ''), 140)), '');
begin
  perform public._in_league('trades', p_trade); perform _gm_only();
  select * into tr from trades where id = p_trade for update;
  if not found or tr.status <> 'proposed' then raise exception 'You can''t respond to that trade'; end if;
  if tr.parties is null then
    if tr.to_team <> me then raise exception 'You can''t respond to that trade'; end if;
  elsif not (me = any (tr.parties)) or me = tr.from_team or me = any (coalesce(tr.accepted_by, '{}')) then
    raise exception 'You can''t respond to that trade';
  end if;
  update trades set status = 'declined', responded_at = now(), decline_reason = why where id = p_trade;
  for t in select x from unnest(coalesce(tr.parties, array[tr.from_team, tr.to_team])) x where x <> me loop
    perform _notify(t, 'trade', _tname(me) || ' declined the trade offer' || coalesce(': ' || why, ''), '/trades');
  end loop;
end $$;
revoke execute on function public.decline_trade(bigint, text) from public, anon;
grant execute on function public.decline_trade(bigint, text) to authenticated;
