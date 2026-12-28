-- What a new league and a new pool start with, and one place for a member in each pool (docs/DEVELOPMENT.md §9.148).
--
-- * A new league took the founding league's 18 rounds, which are 24 places less its six keepers, whatever it keeps
--   itself: a league that keeps nobody drafted six short. A draft now has a round for every place on the roster (IR
--   aside), less the keepers once a team has anybody to keep: `_draft_rounds`, which the roster editor saves by too.
-- * A pool opened on a pack whose first coins have already gone out left its host without them for up to an hour,
--   while everyone who joined in that hour had them at the door: a host at 1,000 behind friends at 1,300.
-- * My pools placed a member by coins in every pool, in the order they joined while everyone was level: a host was
--   "1st of 4" in a pick'em nobody had picked. The place is the one in the pool's main game, the crown its table opens on
--   (`_pool_place`, which the widget's address reads too), shared by everyone level on it, and there is none while
--   nobody is ahead of anybody. The address names the game too, so the widget says weeks survived, not points.

set client_min_messages = warning;

-- `p_roster`: a roster about to be saved, in place of the league's own
create or replace function public._draft_rounds(p_league int, p_roster jsonb default null) returns int
language sql stable security definer set search_path = public as $$
  select (select sum(value::int) from jsonb_each_text(coalesce(p_roster, r.roster)) where key <> 'IR')::int
    - case when exists (select 1 from rosters x where x.league_id = p_league) then r.keepers else 0 end
  from league_rules r where r.league_id = p_league
$$;
revoke all on function public._draft_rounds(int, jsonb) from public, anon, authenticated;

create or replace function public._pool_place(p_team int)
returns table (game text, kind text, title text, rank int, score numeric, members int)
language sql stable security definer set search_path = public as $$
  -- level: one place between them all, in coins, or in points with no points in it
  select q.game, q.kind, q.title, case when q.last > 1 or (q.kind not in ('questions', 'squares') and q.score > 0) then q.rank end, q.score, q.members
  from (select x.*, max(x.rank) over () as last from _pool_ranked() x where x.game = (select _pool_crown())) q
  where q.team_id = p_team
$$;
revoke all on function public._pool_place(int) from public, anon, authenticated;

create or replace function public.commish_set_roster(p_roster jsonb, p_set_rounds boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
declare lid int := current_league_id(); r league_rules; st draft_state; k text; v int; total int; starters int; out jsonb := '{}';
        lim jsonb := '{"C": [0, 6], "LW": [0, 6], "RW": [0, 6], "D": [0, 8], "G": [1, 4], "Util": [0, 6], "BN": [0, 20], "IR": [0, 6]}';
begin
  perform _commish();
  select * into r from league_rules where league_id = lid;
  select * into st from draft_state where league_id = lid;
  if r.phase not in ('keepers', 'predraft', 'offseason') then raise exception 'The roster is set before the draft: it changes in the off-season'; end if;
  if st.status in ('live', 'paused') or st.order_set then raise exception 'Set the roster before the draft order is drawn'; end if;
  if jsonb_typeof(p_roster) <> 'object' then raise exception 'The roster is a count for every slot'; end if;
  for k in select jsonb_object_keys(lim) loop
    if not (p_roster ? k) or jsonb_typeof(p_roster->k) <> 'number' then raise exception 'The roster needs a count for %', k; end if;
    v := (p_roster->>k)::numeric;
    if v <> (p_roster->>k)::numeric or v < (lim->k->>0)::int or v > (lim->k->>1)::int then
      raise exception '% takes % to %', k, lim->k->>0, lim->k->>1;
    end if;
    out := out || jsonb_build_object(k, v);
  end loop;
  starters := (select sum(value::int) from jsonb_each_text(out) where key not in ('BN', 'IR'));
  total := starters + (out->>'BN')::int;
  if starters not between 5 and 25 then raise exception 'A lineup takes 5 to 25 starters'; end if;
  if total <= r.keepers then raise exception 'The roster has to be bigger than the % keepers', r.keepers; end if;
  update league_rules set roster = out,
    draft_rounds = case when p_set_rounds then _draft_rounds(lid, out) else draft_rounds end, updated_at = now()
  where league_id = lid returning * into r;
  return out || jsonb_build_object('rounds', r.draft_rounds);
end $$;

create or replace function public._fantasy_open(p_user uuid, p_host text, p_name text, p_color text default null, p_seats int default 8, p_format text default 'season',
  p_categories text[] default null, p_keepers int default 0, p_playoffs int default 0, p_snake boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := p_user; nm text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 40);
  col text := lower(coalesce(nullif(btrim(p_color), ''), '#f7c548')); ws text; short text; words text[]; br jsonb;
  nid int; tid int; who text; em text; season text; coin text; k int; cats text[];
begin
  if me is null then raise exception 'Sign in first'; end if;
  if length(nm) < 3 then raise exception 'Give the league a name (3 to 40 characters)'; end if;
  if col !~ '^#[0-9a-f]{6}$' then raise exception 'Pick one of the colours'; end if;
  if coalesce(p_seats, 0) not between 4 and 20 then raise exception 'A league takes 4 to 20 teams'; end if;
  if p_format not in ('season', 'h2h') then raise exception 'A league plays the season total or head-to-head'; end if;
  if coalesce(p_keepers, 0) not between 0 and 15 then raise exception 'Keep 0 to 15 players a team'; end if;
  if p_format = 'h2h' and coalesce(p_playoffs, 0) <> 0 and (p_playoffs not between 2 and 16 or p_playoffs > p_seats) then
    raise exception 'The playoffs take 2 to 16 teams (no more than the league has), or none';
  end if;
  if p_categories is not null and cardinality(p_categories) > 0 then
    cats := (select array_agg(c->>'key' order by o) from jsonb_array_elements(_category_catalogue()) with ordinality x(c, o) where c->>'key' = any (p_categories));
    if coalesce(cardinality(cats), 0) <> (select count(distinct k2) from unnest(p_categories) k2) then raise exception 'Pick categories from the list'; end if;
    if cardinality(cats) not between 3 and 12 then raise exception 'A category league plays 3 to 12 categories'; end if;
  end if;
  if (select count(*) from leagues where owner_user = me and kind is distinct from 'predict' and created_at > now() - interval '1 day') >= 2 and not is_platform_admin() then
    raise exception 'That''s two leagues today. Try again tomorrow';
  end if;
  if (select count(*) from leagues where owner_user = me and kind is distinct from 'predict' and status = 'setup') >= 5 and not is_platform_admin() then
    raise exception 'You have five leagues being set up: take one live or remove one first';
  end if;

  ws := _pool_slug(nm);
  words := regexp_split_to_array(upper(nm), '\s+');
  short := left(coalesce(nullif(regexp_replace(array_to_string(array(select left(w, 1) from unnest(words) w), ''), '[^A-Z0-9]', '', 'g'), ''), 'FL'), 4);
  if length(short) < 2 then short := left(regexp_replace(upper(nm), '[^A-Z0-9]', '', 'g'), 3); end if;
  br := jsonb_build_object(
    'wordmark', jsonb_build_object('a', left(words[1], 14), 'b', coalesce(nullif(left(array_to_string(words[2:], ' '), 18), ''), 'LEAGUE')),
    'colors', jsonb_build_object('gold', col), 'coin', jsonb_build_object('name', 'Coins', 'emoji', '🪙'),
    'tagline', 'A Super Pools league', 'trophy', 'The Cup', 'booby', 'The Wooden Spoon');
  insert into leagues (slug, name, short_name, brand, status, sport, owner_user)
  values (ws, nm, short, br, 'setup', 'nhl', me) returning id into nid;
  -- SaK's rules, roster, scoring and calendar, then the choices made at the start
  insert into league_rules (id, league_id, name, short_name, season, phase, keepers, top_scorer_rule, pick_seconds, draft_rounds, snake, roster,
    scoring, trade_review_hours, max_acquisitions, prize_split, playoff_share, cup_share, playoff_bonus_acq,
    season_start, season_end, trade_deadline, playoffs_end)
  select nid, nid, nm, short, r.season, 'predraft', coalesce(p_keepers, 0), coalesce(p_keepers, 0) > 0 and r.top_scorer_rule, r.pick_seconds, r.draft_rounds,
    coalesce(p_snake, true), r.roster, r.scoring, r.trade_review_hours, r.max_acquisitions, r.prize_split, r.playoff_share, r.cup_share, r.playoff_bonus_acq,
    r.season_start, r.season_end, r.trade_deadline, r.playoffs_end
  from league_rules r where r.league_id = 1;
  update league_rules set format = p_format, categories = cats, h2h_playoffs = case when p_format = 'h2h' then coalesce(p_playoffs, 0) else 0 end,
    features = coalesce(features, '{}'::jsonb) - 'money' - 'fund', draft_rounds = _draft_rounds(nid), updated_at = now()
  where league_id = nid;
  insert into garry_state (league_id) values (nid) on conflict (league_id) do nothing;
  perform _draft_row(nid);

  -- seat 1 is the starter's, as commissioner, under the name they gave (or the one their first seat carries); the rest
  -- wait for invites
  select coalesce(nullif(t.gm_name, 'Open seat'), split_part(u.email, '@', 1)), u.email into who, em
  from auth.users u left join league_members m on m.user_id = u.id left join teams t on t.id = m.team_id
  where u.id = me order by m.joined_at nulls last limit 1;
  who := coalesce(nullif(left(btrim(p_host), 40), ''), who);
  season := (select r.season from league_rules r where r.league_id = nid);
  coin := _brand_word('{coin,name}', 'coins', nid);
  for k in 1..p_seats loop
    if k = 1 then
      insert into teams (name, abbrev, gm_name, login_email, user_id, league_id, color, emoji, role, is_commish, joined_season, auto_lineup, perms)
      values (left(coalesce(who, 'Team 1'), 40), coalesce(nullif(upper(left(regexp_replace(coalesce(who, ''), '[^A-Za-z]', '', 'g'), 3)), ''), 'T01'),
              left(coalesce(who, 'Commissioner'), 40), em, me, nid, col, '👑', 'gm', true, season, false, '{}')
      returning id into tid;
    else
      insert into teams (name, abbrev, gm_name, league_id, role, is_commish, joined_season, auto_lineup, perms)
      values ('Team ' || k, 'T' || lpad(k::text, 2, '0'), 'Open seat', nid, 'gm', false, season, false, '{}')
      returning id into tid;
    end if;
    insert into coin_ledger (team_id, amount, reason) values (tid, 1000, 'Opening balance: 1,000 ' || coin);
  end loop;
  -- head-to-head: the weeks' matchups from the start (the commissioner can make them again on the Commish page)
  if p_format = 'h2h' then
    perform set_config('app.league_id', nid::text, true);
    begin perform commish_make_schedule(coalesce(p_playoffs, 0)); exception when others then null; end;
  end if;
  insert into messages (channel, kind, body, meta, league_id) values ('general', 'system',
    format('👑 %s started %s. Invite the GMs from the Commish page, set the draft, and take it live once the checklist is ticked.', coalesce(who, 'The commissioner'), nm),
    jsonb_build_object('fantasy_start', nid), nid);
  insert into accounts (user_id, active_league_id) values (me, nid)
  on conflict (user_id) do update set active_league_id = excluded.active_league_id, updated_at = now();
  return jsonb_build_object('id', nid, 'slug', ws);
end $$;

create or replace function public._pool_open(p_user uuid, p_name text, p_color text, p_pack text, p_host text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := p_user; nm text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 40);
  col text := lower(coalesce(nullif(btrim(p_color), ''), '#38bdf8')); ws text; short text; words text[]; br jsonb; pk jsonb;
  nid int; tid int; who text; em text; season text; sport_id text;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if length(nm) < 3 then raise exception 'Give the pool a name (3 to 40 characters)'; end if;
  if col !~ '^#[0-9a-f]{6}$' then raise exception 'Pick one of the colours'; end if;
  if (select count(*) from leagues where owner_user = me and created_at > now() - interval '1 day') >= 5 then
    raise exception 'That''s five pools today. Try again tomorrow';
  end if;
  if (select count(*) from leagues where owner_user = me) >= 25 then raise exception 'That''s 25 pools; write to hello@superpoolsai.com for more'; end if;
  if p_pack is not null and not exists (select 1 from pool_packs where slug = p_pack) then raise exception 'No such pack'; end if;

  ws := _pool_slug(nm);
  words := regexp_split_to_array(upper(nm), '\s+');
  short := left(coalesce(nullif(regexp_replace(array_to_string(array(select left(w, 1) from unnest(words) w), ''), '[^A-Z0-9]', '', 'g'), ''), 'SP'), 4);
  if length(short) < 2 then short := left(regexp_replace(upper(nm), '[^A-Z0-9]', '', 'g'), 3); end if;
  -- the pool's look: its own name and colour, a pack's coins and words if one was chosen
  pk := coalesce((select brand from pool_packs where slug = p_pack), '{}'::jsonb) - 'wordmark' - 'colors';
  br := jsonb_build_object(
          'wordmark', jsonb_build_object('a', left(words[1], 14), 'b', coalesce(nullif(left(array_to_string(words[2:], ' '), 18), ''), 'POOL')),
          'colors', jsonb_build_object('gold', col),
          'coin', jsonb_build_object('name', 'Coins', 'emoji', '🪙'),
          'tagline', 'A Super Pools pool', 'trophy', 'The Crown', 'booby', 'The Wooden Spoon',
          'bot', jsonb_build_object('name', 'Super Pools', 'emoji', '✨')) || pk;

  -- pack → competition → sport; show packs with no competition keep the default
  sport_id := coalesce(
    (select c.sport from competitions c where p_pack is not null and c.pack = p_pack order by c.id limit 1),
    'nhl');

  insert into leagues (slug, name, short_name, brand, status, sport, owner_user, kind)
  values (ws, nm, short, br, 'active', sport_id, me, 'predict') returning id into nid;
  -- the model league's rules (nothing a pool reads but the season), no money and no fund
  insert into league_rules (id, league_id, name, short_name, season, phase, keepers, top_scorer_rule, pick_seconds, draft_rounds, snake, roster,
    scoring, trade_review_hours, max_acquisitions, prize_split, playoff_share, cup_share, playoff_bonus_acq,
    season_start, season_end, trade_deadline, playoffs_end)
  select nid, nid, nm, short, r.season, 'season', r.keepers, r.top_scorer_rule, r.pick_seconds, r.draft_rounds, r.snake, r.roster,
    r.scoring, r.trade_review_hours, r.max_acquisitions, r.prize_split, r.playoff_share, r.cup_share, r.playoff_bonus_acq,
    r.season_start, r.season_end, r.trade_deadline, r.playoffs_end
  from league_rules r where r.league_id = 1;
  update league_rules set features = coalesce(features, '{}'::jsonb) - 'money' - 'fund' where league_id = nid;
  insert into garry_state (league_id) values (nid) on conflict (league_id) do nothing;
  perform _draft_row(nid);

  -- the starter hosts it, under the name they go by elsewhere
  select coalesce(nullif(t.gm_name, 'Open seat'), split_part(u.email, '@', 1)), u.email into who, em
  from auth.users u left join league_members m on m.user_id = u.id left join teams t on t.id = m.team_id
  where u.id = me order by m.joined_at nulls last limit 1;
  who := coalesce(nullif(left(btrim(p_host), 40), ''), who);
  season := (select r.season from league_rules r where r.league_id = nid);
  insert into teams (name, abbrev, gm_name, login_email, user_id, league_id, color, emoji, role, is_commish, joined_season, auto_lineup, perms)
  values (left(coalesce(who, 'Host'), 40), coalesce(nullif(upper(left(regexp_replace(coalesce(who, ''), '[^A-Za-z]', '', 'g'), 3)), ''), 'HST'),
          left(coalesce(who, 'Host'), 40), em, me, nid, col, '👑', 'gm', true, season, false, '{}')
  returning id into tid;
  insert into coin_ledger (team_id, amount, reason) values (tid, 1000, 'Opening balance: 1,000 ' || _brand_word('{coin,name}', 'coins', nid));
  if p_pack is not null then
    perform _pool_load_pack(nid, p_pack, tid);
    -- what the pack has already given out, as everyone who joins is given it at the door
    perform _pool_pay_drops(nid, tid);
  end if;
  insert into messages (channel, kind, body, meta, league_id) values ('general', 'system',
    format('👑 %s opened %s. Ask the questions on the Host page and send the invite link to bring friends in.', coalesce(who, 'The host'), nm),
    jsonb_build_object('pool_start', nid), nid);
  insert into accounts (user_id, active_league_id) values (me, nid)
  on conflict (user_id) do update set active_league_id = excluded.active_league_id, updated_at = now();
  return jsonb_build_object('id', nid, 'slug', ws);
end $$;

create or replace function public.my_pools() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid(); prev text := current_setting('app.league_id', true); here int := current_league_id();
  r record; out jsonb := '[]'; item jsonb; s jsonb; fmt text; cats boolean; n int; tid int; ds draft_state;
begin
  if me is null then return '[]'; end if;
  for r in
    select l.id, l.slug, l.name, l.short_name, l.kind, l.status, l.sport, l.brand, m.role, m.team_id, m.joined_at,
           t.name team_name, t.color team_color, t.emoji team_emoji
    from league_members m join leagues l on l.id = m.league_id left join teams t on t.id = m.team_id
    where m.user_id = me and l.status <> 'archived'
    order by m.joined_at, l.id
  loop
    item := jsonb_build_object('league_id', r.id, 'slug', r.slug, 'name', r.name, 'short', r.short_name, 'kind', r.kind,
      'status', r.status, 'sport', r.sport, 'role', r.role, 'team_id', r.team_id, 'team', r.team_name, 'team_color', r.team_color,
      'team_emoji', r.team_emoji, 'here', r.id = here,
      'brand', jsonb_build_object('colors', r.brand->'colors', 'wordmark', r.brand->'wordmark', 'coin', r.brand->'coin', 'tagline', r.brand->'tagline'));
    tid := r.team_id;
    begin
      perform set_config('app.league_id', r.id::text, true);
      s := '{}';
      if r.kind = 'predict' then
        select jsonb_build_object('rank', w.rank, 'of', w.members, 'score', w.score, 'game', w.kind, 'title', w.title) into s from _pool_place(tid) w;
        s := coalesce(s, '{}') || coalesce((select jsonb_build_object('worth', lb.worth, 'coins', lb.coins) from pool_leaders() lb where lb.team_id = tid), '{}')
          || jsonb_build_object(
          -- open questions closing within two days that this member hasn't called yet
          'closing', (select count(*) from pool_markets pm where pm.league_id = r.id and pm.status = 'open'
                       and pm.closes_at > now() and pm.closes_at < now() + interval '48 hours'
                       and not exists (select 1 from pool_positions pp where pp.market_id = pm.id and pp.team_id = tid and pp.shares > 0)),
          'open', (select count(*) from pool_markets pm where pm.league_id = r.id and pm.status = 'open' and pm.closes_at > now()),
          'next_drop', (select min(at) from pool_drops d where d.league_id = r.id and d.at > now()));
      elsif r.role <> 'spectator' and tid is not null then
        select format, categories is not null into fmt, cats from league_rules where league_id = r.id;
        select count(*) into n from teams where league_id = r.id and role <> 'spectator';
        if fmt = 'h2h' then
          select jsonb_build_object('rank', h.rank, 'of', n, 'record', h.w || '-' || h.l || case when h.t > 0 then '-' || h.t else '' end)
            into s from h2h_standings() h where h.team_id = tid;
        elsif cats then
          select jsonb_build_object('rank', c.rank, 'of', n, 'points', c.total) into s from category_standings() c where c.team_id = tid;
        else
          select jsonb_build_object('rank', st.rank, 'of', n, 'points', st.points, 'today', st.today,
                   'back', (select max(points) from standings) - st.points)
            into s from standings st where st.team_id = tid;
        end if;
        select * into ds from draft_state where league_id = r.id;
        s := coalesce(s, '{}') || jsonb_build_object(
          'trade_offers', (select count(*) from trades tr where tr.league_id = r.id and tr.status = 'proposed' and tr.to_team = tid),
          'draft', case when ds.status in ('live', 'paused') then ds.status end,
          'on_clock', ds.status = 'live' and exists (select 1 from draft_picks p where p.league_id = r.id and p.season = ds.season
                        and p.overall = ds.current_overall and p.team_id = tid),
          'deadline', case when ds.status = 'live' then ds.deadline end);
      end if;
      if tid is not null then
        s := s || jsonb_build_object(
          'unread_chat', (select least(count(*), 99) from messages msg where msg.league_id = r.id and msg.channel = 'general'
                           and msg.team_id is distinct from tid
                           and msg.id > coalesce((select last_read_id from chat_reads cr where cr.team_id = tid and cr.channel = 'general'), 0)),
          'alerts', (select count(*) from notifications nt where nt.team_id = tid and not nt.read));
      end if;
      item := item || jsonb_build_object('summary', s);
    exception when others then
      raise warning 'my_pools league %: %', r.id, sqlerrm;
    end;
    out := out || jsonb_build_array(item);
  end loop;
  perform set_config('app.league_id', coalesce(prev, ''), true);
  return out;
end $$;

create or replace function public.glance_feed(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f record; l record; d date; r jsonb; st record; pr record; ahead jsonb; lk jsonb; cl record;
  sched text[]; nxt timestamptz; outs int; outs_until timestamptz; n int;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  select c.team_id, c.league_id, t.gm_name into f from glance_feeds c join teams t on t.id = c.team_id
    where c.token = p_token and t.user_id is not null;
  if f.team_id is null then return null; end if;
  select id, name, slug, short_name, kind, sport, brand into l from leagues where id = f.league_id and status = 'active';
  if l.id is null then return null; end if;
  -- this one call works for that league (the setting ends with the call)
  perform set_config('app.league_id', l.id::text, true);
  update glance_feeds set read_at = now() where team_id = f.team_id and (read_at is null or read_at < now() - interval '1 hour');
  r := jsonb_build_object('kind', l.kind, 'color', coalesce(l.brand -> 'colors' ->> 'gold', '#f7c548'));

  if l.kind = 'predict' then
    select w.kind, w.rank, w.score, w.members into pr from _pool_place(f.team_id) w;
    ahead := pool_ahead(30);
    select x into lk from jsonb_array_elements(coalesce(ahead -> 'locks', '[]')) x
      where (x ->> 'at')::timestamptz > now() order by (x ->> 'at')::timestamptz limit 1;
    select m.closes_at as at, count(*)::int as n into cl from pool_markets m
      where m.league_id = l.id and m.status = 'open' and m.closes_at > now()
      group by m.closes_at order by m.closes_at limit 1;
    return r || jsonb_build_object('league', l.name, 'slug', l.slug, 'rank', pr.rank, 'members', pr.members, 'score', pr.score,
      'unit', case when pr.kind in ('questions', 'squares') then lower(coalesce(l.brand -> 'coin' ->> 'name', 'Supercoins')) else 'pts' end, 'game', pr.kind,
      'lock', case when lk is null then null else lk - 'still_to_pick' - 'of' end,
      'lock_missing', lk is not null and coalesce(lk -> 'still_to_pick', '[]') ? f.gm_name,
      'closing', case when cl.at is null then null else jsonb_build_object('at', cl.at, 'n', cl.n) end);
  end if;

  d := (select today_et());
  select array(select jsonb_array_elements_text(s.config -> 'states' -> 'scheduled')) into sched from sports s where s.id = coalesce(l.sport, 'nhl');
  if sched is null or cardinality(sched) = 0 then sched := array['FUT', 'PRE']; end if;
  select s.rank, s.points into st from standings s where s.team_id = f.team_id;
  select count(*) into n from teams t where t.league_id = l.id and t.role = 'gm';
  select min(g.start_utc) into nxt from games g where g.start_utc > now() and g.state = any(sched);
  -- tonight's starters who won't dress, with their game still to start; `out_until` is when the last of those games
  -- starts, after which there is nothing left to fix
  select count(*), max(gm.start_utc) into outs, outs_until
  from rosters ro
  join players p on p.id = ro.player_id
  join player_status ps on ps.player_id = ro.player_id and ps.date = d
  join lateral (select g.start_utc from games g
                where g.date = d and (g.home = p.nhl_team or g.away = p.nhl_team) and g.state = any(sched)
                order by g.start_utc limit 1) gm on true
  where ro.team_id = f.team_id and ro.slot not in ('BN', 'IR')
    and (ps.status in ('out', 'scratched') or (ps.status = 'backup' and ro.slot = 'G'));
  return r || jsonb_build_object('league', coalesce(nullif(l.short_name, ''), l.name),
    'table', (select coalesce(lg.format, 'season') = 'season' and lg.categories is null from league lg),
    'rank', st.rank, 'points', st.points, 'teams', n, 'next_game', nxt, 'out', outs, 'out_until', outs_until);
end $$;
