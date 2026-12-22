#!/usr/bin/env bash
# Runs the database rules test against a throwaway local Postgres database.
#   PGHOST=/tmp PGPORT=5433 PGUSER=postgres bash supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
PSQL="psql -v ON_ERROR_STOP=1 -q"
$PSQL -d postgres -c "drop database if exists sak_test" -c "create database sak_test"
$PSQL -d sak_test -f supabase/tests/supabase-stubs.sql 2>/dev/null
for f in $(ls supabase/migrations/*.sql | grep -v _cron) supabase/seed/players-*.sql supabase/seed/rosters-2025-26.sql; do
  $PSQL -d sak_test -f "$f"
done
$PSQL -d sak_test -f supabase/tests/flow.sql > /tmp/sak-flow.out
# the winter's pools on a fake NFL postseason: the bracket from the divisional round and Super Bowl squares
$PSQL -d sak_test -f supabase/tests/winter_pools.sql >> /tmp/sak-flow.out
# the night the NFL's field is set: when the bracket opens and locks, on ESPN's own slots (migration 406)
$PSQL -d sak_test -f supabase/tests/playoff_night.sql >> /tmp/sak-flow.out
# the tenancy guardrails: every table, view and callable function keeps to its league
$PSQL -d sak_test -f supabase/tests/tenancy.sql >> /tmp/sak-flow.out
# anon grants, team_directory and the public key's surface (migration 240)
$PSQL -d sak_test -f supabase/tests/security.sql >> /tmp/sak-flow.out
# lifecycle email: who is due which step, the switch, the quiet rule, the holdout, unsubscribing (migration 395)
$PSQL -d sak_test -f supabase/tests/lifecycle.sql >> /tmp/sak-flow.out
echo "database flow test passed"
