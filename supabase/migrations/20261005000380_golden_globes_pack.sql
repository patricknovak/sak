-- The 84th Golden Globes (Sunday 10 January 2027, live on CBS and Paramount+ at 7:30 pm ET, Nikki Glaser hosting) as a
-- questions pack, so a group can open a ballot pool from the day the nominations are out (Monday 7 December 2026, 28
-- categories) to the night. The growth review of 24 November 2026 put the Globes first in January's show calendar; the
-- landing's together page already names the night. The ballot follows the nominations as announced, nominees in the
-- order the Globes list them; the night's own questions need no nominee. Every question closes as the show goes on air
-- (12:30 am UTC on the 11th); if CBS moves the start, the host moves the time. The host settles each from the broadcast.
-- Coins drop the day the pack opens and the morning of the show. The pack's room is a new awards lounge (beside the
-- shows' rooms, migration 333), where the Grammys and the Oscars can follow. Safe to run twice.

insert into public.lounges (key, name, emoji, sort) values ('awards', 'Awards nights', '🏆', 220)
on conflict (key) do update set name = excluded.name, emoji = excluded.emoji, sort = excluded.sort;

insert into public.pool_packs (slug, name, brand, markets, drops) values ('golden-globes-2027', 'The 2027 Golden Globes',
  '{"tagline": "A Golden Globes pool", "trophy": "The Golden Ballot", "booby": "Played Off", "icon": "🏆",
    "blurb": "The whole ballot and the night itself, called with your friends before the show goes on air",
    "wordmark": {"a": "GOLDEN", "b": "BALLOT"},
    "coin": {"name": "Coins", "emoji": "🪙"}, "bot": {"name": "The Host", "emoji": "🎤"}, "colors": {"gold": "#e8b04a"}}'::jsonb,
  '[
--BALLOT--
    {"title": "How many Globes does the night''s most-awarded film win?", "category": "The night", "sort": 40,
     "rule": "The most awards won by any one film across the film categories, Cinematic and Box Office Achievement included. Awards to a TV series or a podcast do not count.",
     "outcomes": ["Two or fewer", "Three", "Four", "Five or more"], "closes_at": "2027-01-11T00:30:00Z"},
    {"title": "Does the Best Motion Picture, Drama winner also win Best Director?", "category": "The night", "sort": 41,
     "rule": "Yes if the film that wins Best Motion Picture, Drama is the film whose director wins Best Director, Motion Picture.",
     "outcomes": ["Yes", "No"], "closes_at": "2027-01-11T00:30:00Z"},
    {"title": "How many different films win the six film acting awards?", "category": "The night", "sort": 42,
     "rule": "The four lead acting awards (drama and musical or comedy) and the two supporting awards for film, counted by the film each winner was nominated for.",
     "outcomes": ["Six", "Five", "Four or fewer"], "closes_at": "2027-01-11T00:30:00Z"},
    {"title": "Does one TV show win three or more Globes?", "category": "The night", "sort": 43,
     "rule": "Yes if any one television series or limited series takes three or more awards, its acting awards included.",
     "outcomes": ["Yes", "No"], "closes_at": "2027-01-11T00:30:00Z"},
    {"title": "Does the show run past 10:30 pm Eastern?", "category": "The night", "sort": 44,
     "rule": "Yes if the live CBS broadcast, scheduled for 7:30 pm ET, is still on air at 10:30 pm ET, three hours in.",
     "outcomes": ["Yes", "No"], "closes_at": "2027-01-11T00:30:00Z"}
  ]'::jsonb,
  '[
    {"at": "2026-12-07T15:00:00Z", "amount": 300, "note": "The nominations"},
    {"at": "2027-01-10T15:00:00Z", "amount": 300, "note": "Globes night"}
  ]'::jsonb)
on conflict (slug) do update set name = excluded.name, brand = excluded.brand, markets = excluded.markets, drops = excluded.drops, updated_at = now();
update public.pool_packs set lounge = 'awards' where slug = 'golden-globes-2027' and lounge is distinct from 'awards';
