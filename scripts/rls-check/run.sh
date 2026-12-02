#!/usr/bin/env bash
# Apply every migration to a throwaway local Postgres and check RLS exploits and app flows.
#
#   scripts/rls-check/run.sh                      # all migrations; exits 1 if any case fails
#   scripts/rls-check/run.sh --before 20261202    # stop before the named migration
#
# Needs Postgres 17 binaries (initdb, pg_ctl, psql) on PATH, e.g. `brew install postgresql@17`
# and PATH=/opt/homebrew/opt/postgresql@17/bin:$PATH. No Docker, nothing remote: shim.sql
# stands in for the Supabase roles, auth and storage schemas, and extension stubs.
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$HERE/../.." && pwd)
STOP=""
[[ ${1:-} == --before ]] && STOP=${2:?--before needs a migration prefix}

TMP=$(mktemp -d)
export PGHOST=$TMP PGPORT=54329 PGUSER=postgres
trap 'pg_ctl -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT
initdb -D "$TMP/data" -U postgres --auth=trust -E UTF8 --locale=C >/dev/null
pg_ctl -D "$TMP/data" -o "-p $PGPORT -k $TMP -c listen_addresses=''" -l "$TMP/pg.log" -w start >/dev/null

PSQL=(psql -d postgres -v ON_ERROR_STOP=1 -q -X)
"${PSQL[@]}" -f "$HERE/shim.sql" >/dev/null 2>&1
for f in "$REPO"/supabase/migrations/*.sql; do
  name=$(basename "$f")
  if [[ -n $STOP && $name == "$STOP"* ]]; then break; fi
  # Extensions the shim stubs or does not need.
  sed -E '/create extension if not exists "?(pg_net|pg_cron|pg_graphql|supabase_vault|pg_stat_statements)"?/Id;
          /drop extension if exists "?pg_net"?/Id' "$f" |
    "${PSQL[@]}" -f - >/dev/null 2>"$TMP/err.log" || {
      echo "migration failed: $name"; cat "$TMP/err.log"; exit 2; }
done
echo "applied migrations${STOP:+ before $STOP}"

"${PSQL[@]}" -f "$HERE/cases.sql"
