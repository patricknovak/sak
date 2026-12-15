-- The lifecycle email job (migration 393): every hour at minute 20, _lifecycle_tick() calls the lifecycle edge
-- function, and only when the switch is 'dry' or 'on'. With the switch 'off' (the default) the job does nothing and
-- no request leaves the database. cron.schedule with a job's own name replaces it, so this is safe to run twice.
select cron.schedule('lifecycle-email', '20 * * * *', $$ select public._lifecycle_tick() $$);
