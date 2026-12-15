-- Lifecycle email (migration 393): who is due which step, the switch, the quiet rule, the holdout, unsubscribing.
\set QUIET on
\set ON_ERROR_STOP on

create or replace function pg_temp.expect(label text, ok boolean) returns void language plpgsql as
$$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', label; end if; end $$;
create or replace function pg_temp.uid(x text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000cc0' || x)::uuid $$;
create or replace function pg_temp.as_(x text, lg int) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.uid(x)::text, false), set_config('app.league_id', coalesce(lg::text, ''), false)
$$;
-- the rows planned for these test people only (other test files leave pools of their own behind)
create or replace function pg_temp.mine(plan jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(e), '[]') from jsonb_array_elements(plan) e where e->>'email' like 'life-%@example.com'
$$;

reset role;
insert into auth.users (id, email, email_confirmed_at) select pg_temp.uid(x), 'life-' || x || '@example.com', now()
from unnest(array['01', '02', '03', '04']) x;
-- a guest on a placeholder address, and an address never confirmed
insert into auth.users (id, email, email_confirmed_at) values
  (pg_temp.uid('05'), 'guest-life05@guest.superpoolsai.com', now()), (pg_temp.uid('06'), 'life-06@example.com', null);

select pg_temp.expect('the switch starts off: nothing planned, nothing written',
  lifecycle_plan() = '[]'::jsonb and not exists (select 1 from private.lifecycle_sends));

-- a host opens a pool and shares its link and one friend joins; a second pool takes a guest and an unconfirmed address
select pg_temp.as_('01', null);
set role authenticated;
select (pool_start('Lifecycle Pool', '#38bdf8')->>'id')::int as lp \gset
select pool_share_link() as lcode \gset
reset role;
select pg_temp.as_('02', null); set role authenticated; select accept_invite(:'lcode'); reset role;
select pg_temp.as_('03', null);
set role authenticated;
select (pool_start('Lifecycle Two', '#34d399')->>'id')::int as lp2 \gset
select pool_share_link() as lcode2 \gset
reset role;
select pg_temp.as_('05', null); set role authenticated; select accept_invite(:'lcode2'); reset role;
select pg_temp.as_('06', null); set role authenticated; select accept_invite(:'lcode2'); reset role;
select set_config('request.jwt.claim.sub', '', false), set_config('app.league_id', '', false);
-- everyone is a day in
update league_members set joined_at = now() - interval '26 hours' where league_id in (:lp, :lp2);

update private.lifecycle_settings set value = '0' where key = 'holdout_pct';
update private.lifecycle_settings set value = 'dry' where key = 'mode';
select pg_temp.mine(lifecycle_plan()) as p1 \gset
select pg_temp.expect('dry: the host is due the invite reminder and the member their first call, as dry rows',
  jsonb_array_length(:'p1'::jsonb) = 2
  and exists (select 1 from jsonb_array_elements(:'p1'::jsonb) e where e->>'email' = 'life-01@example.com'
                and e->>'step' = 'invite_reminder' and e->>'status' = 'dry' and (e->>'members')::int = 2 and e->>'pool' = 'Lifecycle Pool'
                and e->>'invite' = :'lcode')
  and exists (select 1 from jsonb_array_elements(:'p1'::jsonb) e where e->>'email' = 'life-02@example.com'
                and e->>'step' = 'first_call' and length(e->>'unsub') = 32)
  and (select count(*) from private.lifecycle_sends where user_id in (pg_temp.uid('01'), pg_temp.uid('02')) and status = 'dry') = 2);
select pg_temp.expect('a guest is a person: the second pool is at three, so its host isn''t due',
  not exists (select 1 from jsonb_array_elements(:'p1'::jsonb) e where e->>'email' = 'life-03@example.com'));
select pg_temp.expect('nobody on a placeholder or unconfirmed address is ever planned',
  not exists (select 1 from private.lifecycle_sends where user_id in (pg_temp.uid('05'), pg_temp.uid('06'))));
select pg_temp.expect('a second run the same hour sends nothing twice',
  pg_temp.mine(lifecycle_plan()) = '[]'::jsonb);

-- on, with only the first call approved: the host's reminder waits
update private.lifecycle_settings set value = 'on' where key = 'mode';
update private.lifecycle_settings set value = 'first_call' where key = 'enabled';
delete from private.lifecycle_sends where user_id in (pg_temp.uid('01'), pg_temp.uid('02'), pg_temp.uid('03'));
select pg_temp.mine(lifecycle_plan()) as p2 \gset
select pg_temp.expect('on: only the approved step is queued',
  jsonb_array_length(:'p2'::jsonb) = 1 and :'p2'::jsonb->0->>'step' = 'first_call' and :'p2'::jsonb->0->>'status' = 'queued');
select (:'p2'::jsonb->0->>'id')::bigint as sid \gset
select lifecycle_mark(:sid, 'sent');
select pg_temp.expect('the edge function marks it sent',
  (select status = 'sent' and sent_at is not null from private.lifecycle_sends where id = :sid));

-- the quiet rule: nothing else to the same person the same day, whatever else is due
update private.lifecycle_settings set value = 'first_call,invite_reminder' where key = 'enabled';
update league_members set role = 'commish' where league_id = :lp and user_id = pg_temp.uid('02');
select pg_temp.expect('one lifecycle email a day per person',
  not exists (select 1 from jsonb_array_elements(pg_temp.mine(lifecycle_plan())) e where e->>'email' = 'life-02@example.com'));
update league_members set role = 'gm' where league_id = :lp and user_id = pg_temp.uid('02');

-- a third member makes three: the host is no longer due; a member who made a call is no longer due either
insert into auth.users (id, email, email_confirmed_at) values (pg_temp.uid('07'), 'life-07@example.com', now());
select pg_temp.as_('07', null); set role authenticated; select accept_invite(:'lcode'); reset role;
select set_config('request.jwt.claim.sub', '', false), set_config('app.league_id', '', false);
delete from private.lifecycle_sends where user_id = pg_temp.uid('01');
select pg_temp.expect('a pool at three people sends its host nothing',
  not exists (select 1 from jsonb_array_elements(pg_temp.mine(lifecycle_plan())) e where e->>'email' = 'life-01@example.com'));

-- the holdout: everyone at 100%, held out with a row and no email
select pg_temp.as_('04', null);
set role authenticated;
select (pool_start('Lifecycle Three', '#fb7185')->>'id')::int as lp3 \gset
reset role;
select set_config('request.jwt.claim.sub', '', false), set_config('app.league_id', '', false);
update league_members set joined_at = now() - interval '30 hours' where league_id = :lp3;
update private.lifecycle_settings set value = '100' where key = 'holdout_pct';
select pg_temp.mine(lifecycle_plan()) as p3 \gset
select pg_temp.expect('held out: a holdout row, nothing returned to send',
  :'p3'::jsonb = '[]'::jsonb
  and exists (select 1 from private.lifecycle_sends where user_id = pg_temp.uid('04') and status = 'holdout' and step = 'invite_reminder'));
update private.lifecycle_settings set value = '10' where key = 'holdout_pct';

-- unsubscribing: a wrong signature does nothing, the right one stops every step for the address
delete from private.lifecycle_sends where user_id = pg_temp.uid('04');
set role anon;
select pg_temp.expect('a forged link is refused', not lifecycle_unsubscribe('life-01@example.com', repeat('0', 32)));
reset role;
select _lc_sig('LIFE-04@example.com ') as good \gset
set role anon;
select pg_temp.expect('the address''s own link unsubscribes, whatever its case', lifecycle_unsubscribe('life-04@example.com', :'good'));
reset role;
select pg_temp.expect('and the address is kept only as a hash',
  exists (select 1 from private.lifecycle_suppressed where email_hash = _lc_hash('life-04@example.com'))
  and not exists (select 1 from private.lifecycle_suppressed where email_hash like '%life%'));
update private.lifecycle_settings set value = '0' where key = 'holdout_pct';
select pg_temp.expect('an unsubscribed address is never planned again',
  not exists (select 1 from jsonb_array_elements(pg_temp.mine(lifecycle_plan())) e where e->>'email' = 'life-04@example.com'));

-- picks about to lock: a pick'em round kicks off tomorrow; the member with nothing in is due, the one who picked isn't
insert into competitions (id, sport, name, short, season, provider, ext_id, ext_season, active)
values ('lc-cup', 'soccer', 'Reminder Cup', 'RC', '2026', 'espn', 'lccup', '2026', true) on conflict (id) do nothing;
select soccer_ingest('lc-cup', jsonb_build_object(
  'clubs', jsonb_build_array(jsonb_build_object('ext_id', 'rc1', 'name', 'Alder', 'short', 'ALD'), jsonb_build_object('ext_id', 'rc2', 'name', 'Birch', 'short', 'BIR')),
  'fixtures', jsonb_build_array(jsonb_build_object('ext_id', 'rc-1', 'gameweek', 1, 'kickoff', now() + interval '1 day', 'status', 'NS', 'home', 'rc1', 'away', 'rc2'))));
select id as rc1 from fixtures where ext_id = 'rc-1' \gset
select pg_temp.as_('01', :lp);
set role authenticated;
select pool_game_start('pickem', 'lc-cup') as rcg \gset
select pool_pickem_save(:rcg, 1, jsonb_build_array(jsonb_build_object('fixture', :rc1, 'pick', 'H')));
reset role;
select set_config('request.jwt.claim.sub', '', false), set_config('app.league_id', '', false);
delete from private.lifecycle_sends where user_id in (pg_temp.uid('01'), pg_temp.uid('02'), pg_temp.uid('07'));
update private.lifecycle_settings set value = 'dry' where key = 'mode';
select pg_temp.mine(lifecycle_plan()) as p4 \gset
select pg_temp.expect('picks lock tomorrow: the members with nothing in are due, once, with the game and the time',
  (select count(*) from jsonb_array_elements(:'p4'::jsonb) e where e->>'step' = 'picks_lock') = 2
  and exists (select 1 from jsonb_array_elements(:'p4'::jsonb) e where e->>'step' = 'picks_lock' and e->>'email' = 'life-02@example.com'
                and e->>'locks_at' is not null and e->>'game' is not null and e->>'pool' = 'Lifecycle Pool'));
select pg_temp.expect('the host already picked, so no reminder for them',
  not exists (select 1 from jsonb_array_elements(:'p4'::jsonb) e where e->>'step' = 'picks_lock' and e->>'email' = 'life-01@example.com'));
select pg_temp.expect('the deadline went first: no other step to the same person that day',
  (select count(*) from jsonb_array_elements(:'p4'::jsonb) e where e->>'email' = 'life-02@example.com') = 1);
select pg_temp.expect('and the same lock is never planned twice', pg_temp.mine(lifecycle_plan()) = '[]'::jsonb);
update pool_games set status = 'done' where id = :rcg;

-- the preview is one of every step, to one inbox, with nobody real in it and nothing written
select pg_temp.expect('the preview has all four steps and writes nothing',
  jsonb_array_length(lifecycle_sample('Someone@Example.com')) = 4
  and (lifecycle_sample('Someone@Example.com')->0->>'email') = 'someone@example.com'
  and not exists (select 1 from private.lifecycle_sends where league_id = 0));

-- the readout counts; the public key can't plan, mark, read it or flip the switch
insert into private.lifecycle_sends (user_id, league_id, sequence, step, status, sent_at)
  values (pg_temp.uid('07'), :lp, 'first_call', 'first_call', 'sent', now());
select set_config('request.jwt.claim.role', 'service_role', false);
select pg_temp.expect('the status names the switch', lifecycle_status()->>'mode' = 'dry' and (lifecycle_status()->>'suppressed')::int >= 1);
select pg_temp.expect('the readout counts the sent first call and its goal not yet reached',
  exists (select 1 from jsonb_array_elements(lifecycle_readout(28)) r where r->>'step' = 'first_call' and r->>'status' = 'sent' and (r->>'goal')::int = 0));
select set_config('request.jwt.claim.role', '', false);
set role anon;
select pg_temp.expect('the public key can''t plan or mark',
  not has_function_privilege('anon', 'public.lifecycle_plan(int)', 'execute')
  and not has_function_privilege('anon', 'public.lifecycle_mark(bigint, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.lifecycle_set(text, text)', 'execute'));
reset role;
select pg_temp.as_('02', null);
set role authenticated;
select pg_temp.expect('a member reads no readout', lifecycle_readout(28) is null);
reset role;

update private.lifecycle_settings set value = 'off' where key = 'mode';
update private.lifecycle_settings set value = '' where key = 'enabled';
update private.lifecycle_settings set value = '10' where key = 'holdout_pct';
select set_config('request.jwt.claim.sub', '', false), set_config('app.league_id', '', false);
select 'lifecycle', true;
