-- The chat's reading rule asks who is reading once (22 December 2026, docs/DEVELOPMENT.md §9.120). Every page a
-- member opens reads the league's last 200 messages for the chat badge, and the chat reads its feed the same way. The
-- rule that decides what a member may see called my_team() bare, so Postgres worked out the reader's seat again for
-- every private line and DM in the league's history (the voice's private lines are a large part of it), and the read
-- had to walk the league's whole chat to find its newest 200. Measured on SaK with a GM's sign-in on 22 December 2026:
-- 62 ms for the badge's read, 136 ms on average through the API over 9,335 reads, growing with every message posted.
-- Written as (select my_team()) the seat is worked out once for the statement: 5.7 ms on the same rows. The same
-- habit as `(select current_league_id())` in every policy and `(select today_et())` in the views (migrations 60, 364).
--
-- Nothing a member can see changes: my_team() is stable, it answers the same for every row of a statement, so the rule
-- lets through exactly the rows it did. The bell's rule and the chat marks' rule get the same treatment (the bell is
-- read on every page too, 25 ms on average over 8,217 reads). The rules for writing are left as they are: they run
-- once per row written.

set client_min_messages = warning;

alter policy read_all on public.messages
  using (league_id = (select current_league_id())
    and ((channel not like 'dm:%' and channel not like 'garry:%')
      or (channel like 'dm:%' and (select my_team())::text = any (string_to_array(substr(channel, 4), '-')))
      or (channel like 'garry:%' and (select my_team())::text = substr(channel, 7))));

alter policy read_all on public.notifications
  using (league_id = (select current_league_id()) and team_id = (select my_team()));

alter policy read_all on public.chat_reads
  using (league_id = (select current_league_id()) and team_id = (select my_team()));

-- a league's newest messages, in order: the badge's read and the feed's first page stop after the rows they asked for
-- instead of sorting the league's whole history
create index if not exists messages_league_recent_idx on public.messages (league_id, id desc);
