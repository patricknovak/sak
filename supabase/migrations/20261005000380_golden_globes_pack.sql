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
    {"title": "Best Motion Picture, Drama", "category": "The film ballot", "sort": 1, "rule": "The film that wins Best Motion Picture, Drama at the 84th Golden Globes.", "outcomes": ["All of a Sudden", "Club Kid", "Fjord", "La Bola Negra", "The Odyssey", "Possible Love"], "closes_at": "2027-01-11T00:30:00Z"},
    {"title": "Best Motion Picture, Musical or Comedy", "category": "The film ballot", "sort": 2, "rule": "The film that wins Best Motion Picture, Musical or Comedy.", "outcomes": ["The Debut", "I Play Rocky", "The Invite", "Obsession", "Project Hail Mary", "Wild Horse Nine"], "closes_at": "2027-01-11T00:30:00Z"},
    {"title": "Best Director, Motion Picture", "category": "The film ballot", "sort": 3, "rule": "The director (or directors) who win Best Director, Motion Picture.", "outcomes": ["Javier Calvo and Javier Ambrossi, La Bola Negra", "Jesse Eisenberg, The Debut", "Alejandro G. Iñárritu, Digger", "Martin McDonagh, Wild Horse Nine", "Christopher Nolan, The Odyssey", "Olivia Wilde, The Invite"], "closes_at": "2027-01-11T00:30:00Z"},
    {"title": "Best Female Actor, Motion Picture Drama", "category": "The film ballot", "sort": 4, "rule": "The winner of Best Performance by a Female Actor in a Motion Picture, Drama.", "outcomes": ["Emily Blunt, Disclosure Day", "Jeon Do-yeon, Possible Love", "Virginie Efira, All of a Sudden", "Sandra Hüller, Rose", "Renate Reinsve, Fjord", "Léa Seydoux, Gentle Monster"], "closes_at": "2027-01-11T00:30:00Z"},
    {"title": "Best Male Actor, Motion Picture Drama", "category": "The film ballot", "sort": 5, "rule": "The winner of Best Performance by a Male Actor in a Motion Picture, Drama.", "outcomes": ["Matt Damon, The Odyssey", "Pedro Pascal, Behemoth!", "Robert Pattinson, Primetime", "Andrew Scott, Elsinore", "Sebastian Stan, Fjord", "John Turturro, The Only Living Pickpocket in New York"], "closes_at": "2027-01-11T00:30:00Z"},
    {"title": "Best Female Actor, Musical or Comedy", "category": "The film ballot", "sort": 6, "rule": "The winner of Best Performance by a Female Actor in a Motion Picture, Musical or Comedy.", "outcomes": ["Olivia Colman, Wicker", "Hannah Einbinder, Teenage Sex and Death at Camp Miasma", "Julianne Moore, The Debut", "Inde Navarrette, Obsession", "Olivia Wilde, The Invite", "Zendaya, The Drama"], "closes_at": "2027-01-11T00:30:00Z"},
    {"title": "Best Male Actor, Musical or Comedy", "category": "The film ballot", "sort": 7, "rule": "The winner of Best Performance by a Male Actor in a Motion Picture, Musical or Comedy.", "outcomes": ["Yura Borisov, Artificial", "Tom Cruise, Digger", "Ryan Gosling, Project Hail Mary", "Anthony Ippolito, I Play Rocky", "John Malkovich, Wild Horse Nine", "Seth Rogen, The Invite"], "closes_at": "2027-01-11T00:30:00Z"},
    {"title": "Best Motion Picture, Animated", "category": "The film ballot", "sort": 8, "rule": "The film that wins Best Motion Picture, Animated.", "outcomes": ["Coyote vs. Acme", "Iron Boy", "Ray Gunn", "Tangles", "Toy Story 5", "Wildwood"], "closes_at": "2027-01-11T00:30:00Z"},
    {"title": "Cinematic and Box Office Achievement", "category": "The film ballot", "sort": 9, "rule": "The film that wins the award for Cinematic and Box Office Achievement.", "outcomes": ["Backrooms", "Godzilla Minus Zero", "Michael", "Obsession", "The Odyssey", "Spider-Man: Brand New Day", "Toy Story 5", "You Can See Everything"], "closes_at": "2027-01-11T00:30:00Z"},
    {"title": "Best Television Series, Drama", "category": "The TV ballot", "sort": 20, "rule": "The series that wins Best Television Series, Drama.", "outcomes": ["Carrie", "The Diplomat", "Furious", "A Knight of the Seven Kingdoms", "The Pitt", "Slow Horses"], "closes_at": "2027-01-11T00:30:00Z"},
    {"title": "Best Television Series, Musical or Comedy", "category": "The TV ballot", "sort": 21, "rule": "The series that wins Best Television Series, Musical or Comedy.", "outcomes": ["The Bear", "Hacks", "Margo''s Got Money Troubles", "Only Murders in the Building", "Spider-Noir", "Widow''s Bay"], "closes_at": "2027-01-11T00:30:00Z"},
    {"title": "Best Limited Series, Anthology or TV Movie", "category": "The TV ballot", "sort": 22, "rule": "The winner of Best Television Limited Series, Anthology Series or Motion Picture Made for Television.", "outcomes": ["Bait", "Beef", "DTF St. Louis", "East of Eden", "Half Man", "Love Story: John F. Kennedy Jr. & Carolyn Bessette"], "closes_at": "2027-01-11T00:30:00Z"},
    {"title": "Best Podcast", "category": "The TV ballot", "sort": 23, "rule": "The podcast that wins Best Podcast.", "outcomes": ["Conan O''Brien Needs a Friend", "Good Hang with Amy Poehler", "Las Culturistas with Matt Rogers and Bowen Yang", "The Mel Robbins Podcast", "SmartLess", "This American Life"], "closes_at": "2027-01-11T00:30:00Z"},
    {"title": "How many Globes does The Odyssey win?", "category": "The night", "sort": 39, "rule": "The Odyssey leads the nominations with nine. The awards it takes on the night, its people''s included.", "outcomes": ["None", "One or two", "Three or four", "Five or more"], "closes_at": "2027-01-11T00:30:00Z"},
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
