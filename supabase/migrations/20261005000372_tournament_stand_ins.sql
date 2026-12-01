-- March Madness opens on Selection Sunday, not the night before it locks.
--
-- A bracket starts from a round only once that round's clubs are all set (`_bracket_ok`, migration 185). In a 68-team
-- field four first-round places waited for the First Four; from 2027 the field is 76 and twelve wait for the Opening
-- Round (16 and 17 March), so the bracket could open only on the night of the 17th and lock at noon on the 18th: about
-- fifteen hours, most of them overnight, for a host to fill a pool. Now soccer-sync's tournament payload
-- (`espnTournamentPayload`) fills each such place with a STAND-IN club named for both teams ("Texas or NC State",
-- `clubs.ext_id` starting `standin:`), so the whole first round is set from Selection Sunday and a member can pick the
-- Opening Round's winner to go on, as on any printed bracket. Once that game is played the feed lists the real team
-- in the place, and this trigger moves every pick that named the stand-in onto it: a bracket's winners, a series pick,
-- a ranking. A stand-in never plays a game, so nothing is ever scored against one.
--
-- The trigger only rewrites picks; any error in it is a warning, so one pool can never stop the feed (CLAUDE.md). It
-- reads no league setting: it runs as the feed's write, across every pool on the event. Safe to run twice.

create or replace function public._is_stand_in(p_club bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from clubs where id = p_club and ext_id like 'standin:%')
$$;
revoke execute on function public._is_stand_in(bigint) from public, anon, authenticated;

-- every pick on the event's pool games that names p_from, moved to p_to; the count of picks changed
create or replace function public._stand_in_swap(p_competition text, p_from bigint, p_to bigint) returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; k int;
begin
  if p_from is null or p_to is null or p_from = p_to then return 0; end if;
  -- the bracket: {winners: {series id: club id}}
  update pool_picks pk set pick = jsonb_set(pk.pick, '{winners}',
      (select jsonb_object_agg(e.key, case when e.value #>> '{}' = p_from::text then to_jsonb(p_to) else e.value end)
       from jsonb_each(pk.pick->'winners') e))
  from pool_games g
  where g.id = pk.game_id and g.competition = p_competition and g.kind = 'bracket' and pk.thing = 'bracket'
    and jsonb_typeof(pk.pick->'winners') = 'object'
    and exists (select 1 from jsonb_each(pk.pick->'winners') e where e.value #>> '{}' = p_from::text);
  get diagnostics k = row_count; n := n + k;
  -- a series: {winner: club id, games: n}
  update pool_picks pk set pick = jsonb_set(pk.pick, '{winner}', to_jsonb(p_to))
  from pool_games g
  where g.id = pk.game_id and g.competition = p_competition and g.kind = 'series' and pk.thing like 's:%'
    and pk.pick->>'winner' = p_from::text;
  get diagnostics k = row_count; n := n + k;
  -- a ranking: {order: [club id, ...]}
  update pool_picks pk set pick = jsonb_set(pk.pick, '{order}',
      (select jsonb_agg(case when x.v #>> '{}' = p_from::text then to_jsonb(p_to) else x.v end order by x.i)
       from jsonb_array_elements(pk.pick->'order') with ordinality x(v, i)))
  from pool_games g
  where g.id = pk.game_id and g.competition = p_competition and g.kind = 'rank' and pk.thing = 'rank'
    and jsonb_typeof(pk.pick->'order') = 'array'
    and exists (select 1 from jsonb_array_elements(pk.pick->'order') x where x #>> '{}' = p_from::text);
  get diagnostics k = row_count; n := n + k;
  return n;
end $$;
revoke execute on function public._stand_in_swap(text, bigint, bigint) from public, anon, authenticated;

-- a series' pair changed: a stand-in that left it is replaced by the real club that came in
create or replace function public._series_stand_in() returns trigger
language plpgsql security definer set search_path = public as $$
declare gone bigint; came bigint;
begin
  begin
    foreach gone in array array[old.high_club, old.low_club] loop
      continue when gone is null or gone in (new.high_club, new.low_club) or not _is_stand_in(gone);
      came := (select c from unnest(array[new.high_club, new.low_club]) c
               where c is not null and c not in (coalesce(old.high_club, 0), coalesce(old.low_club, 0)) and not _is_stand_in(c) limit 1);
      continue when came is null;
      perform _stand_in_swap(new.competition, gone, came);
    end loop;
  exception when others then
    raise warning 'stand-in picks on series %: %', new.id, sqlerrm;
  end;
  return null;
end $$;
revoke execute on function public._series_stand_in() from public, anon, authenticated;

drop trigger if exists series_stand_in on public.series;
create trigger series_stand_in after update of high_club, low_club on public.series
  for each row when (old.high_club is distinct from new.high_club or old.low_club is distinct from new.low_club)
  execute function public._series_stand_in();
