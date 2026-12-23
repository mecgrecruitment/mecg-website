#!/usr/bin/env bash
# The suite creates a brand new, socket-only database for each invocation.
# It cannot attach to the operator's database, mailbox or live Apollo key.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../../.."
for tool in node python3 docker psql soffice pdftotext; do
  command -v "$tool" >/dev/null || { echo "Install $tool before running the local tests." >&2; exit 1; }
done
node -e 'if (+process.versions.node.split(".")[0] < 24) throw Error("Use Node 24 or later")'
python3 -B -c 'import pptx, pypdf, defusedxml'
for var in ${!MECG_OUTREACH_@} ${!PG@}; do unset "$var"; done
unset NODE_OPTIONS
parent="$HOME/scratch/mecg-website"
mkdir -p "$parent"
root="$(mktemp -d "$parent/outreach-tests-XXXXXXXX")"
container=""
cleanup() {
  if [[ -n "$container" ]]; then docker stop -t 15 "$container" >/dev/null || true; fi
  if [[ "$root" == "$parent"/outreach-tests-???????? ]]; then rm -rf --one-file-system -- "$root"; fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM
export TMPDIR="$root/tmp" MECG_FIXTURES="$root/packets" PGHOST="$root/socket"
export MECG_TEST_SOCKET="$PGHOST" PGDATABASE=outreach_test PGUSER=postgres
mkdir "$TMPDIR" "$PGHOST"
# The owner-only parent blocks every other host user. Share only this empty
# leaf with the database UID and keep ownership for cleanup on a hard stop.
chmod 0777 "$PGHOST"
# The data is thrown away after the run, so skip waiting for the disk.
container="$(docker run -d --rm --network none --mount "type=bind,source=$PGHOST,target=/run/outreach" \
  -e POSTGRES_DB=outreach_test -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine \
  postgres -c fsync=off -c synchronous_commit=off -c full_page_writes=off -c unix_socket_directories=/var/run/postgresql,/run/outreach -c listen_addresses= -c log_statement=none -c log_min_error_statement=panic -c log_parameter_max_length_on_error=0)"
# The entrypoint runs an initialization server before the final PID 1 server.
for _ in {1..75}; do
  if docker exec "$container" sh -c 'test "$(cat /proc/1/comm)" = postgres' 2>/dev/null &&
      psql -XqtAc 'select 1' >/dev/null 2>&1; then break; fi
  sleep 1
done
psql -Xqv ON_ERROR_STOP=1 -f scripts/outreach/v2/schema.sql
psql -Xqv ON_ERROR_STOP=1 -c 'alter role mecg_outreach_web login; alter role mecg_outreach_worker login;'
python3 -B scripts/outreach/v2/packet_fixture.py "$MECG_FIXTURES"
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-test-module-mocks --import ./scripts/esm-loader.mjs --test 'src/lib/outreach/*.test.ts'
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --experimental-test-module-mocks --import ./scripts/esm-loader.mjs --test --test-concurrency=1 scripts/outreach/v2/*.integration.ts
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test scripts/outreach/v2/link/link.test.ts
printf '%s\n' 'Local simulations complete. No Apollo account, live inbox or real packet has been certified.'
