#!/usr/bin/env bash
# Checks the library's database rules on a plain PostgreSQL (16 or newer).
# Uses the usual PG* settings, for example: PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres ./run.sh
# It makes and then drops a database called pianomg_library_check.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
db=pianomg_library_check
psql -q -v ON_ERROR_STOP=1 -d postgres -c "set client_min_messages = warning" -c "drop database if exists $db" -c "create database $db"
run() { psql -q -v ON_ERROR_STOP=1 -d "$db" -f "$1" 2>&1 | { grep -E "ERROR|FATAL" || true; }; }
run "$here/supabase-stub.sql"
run "$here/../setup.sql"
run "$here/../setup.sql" # a second run must work too: it's how the rules get updated
psql -q -v ON_ERROR_STOP=1 -d "$db" -f "$here/check.sql" 2>&1 | grep -E '^psql:.*(ok|FAILED)|PASSED|ERROR' | sed -E 's/^psql:[^ ]+ NOTICE:  //'
psql -q -d postgres -c "drop database $db"
