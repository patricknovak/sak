-- Every ten minutes while the NFL's field is being set (`_playoff_field_due()`, migration 406), the postseason's
-- fixtures, so its bracket opens within minutes of ESPN naming the teams. Any other time the job asks one question of
-- the database and sends nothing. Needs 406 first. Safe to run twice.
select cron.unschedule('playoff-field') where exists (select 1 from cron.job where jobname = 'playoff-field');
select cron.schedule('playoff-field', '3-59/10 * * * *', $$
  select net.http_post(url := 'https://quakdkzdafzlhgjvmypg.supabase.co/functions/v1/soccer-sync?task=fixtures&competition=' || d.id,
    headers := public._edge_headers(true), timeout_milliseconds := 120000)
  from (select public._playoff_field_due() id) d where d.id is not null $$);
