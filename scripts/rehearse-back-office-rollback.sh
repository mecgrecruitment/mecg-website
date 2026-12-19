#!/usr/bin/env bash
set -euo pipefail

release=$(git rev-parse --show-toplevel)
previous_revision=e1f1aa7acd4e151f0c96d7c45f79f81f008e2247
rehearsal_root=${1:?Pass a directory for disposable build and database files}
mkdir -p "$rehearsal_root"
scratch=$(realpath "$(mktemp -d "$rehearsal_root/mecg-rollback.XXXXXX")")
previous="$scratch/previous"
sandbox=
container=supabase_db_mecg-authenticated-release
cli=${MECG_SUPABASE_CLI:-supabase}
server_pid=

cleanup() {
  if [[ -n "$server_pid" ]]; then
    kill -- "-$server_pid" 2>/dev/null || kill "$server_pid" 2>/dev/null || true
  fi
  local actual
  actual=$(docker inspect --format '{{index .Config.Labels "com.supabase.cli.workdir"}}' "$container" 2>/dev/null || true)
  if [[ -n "$sandbox" && "$actual" == "$sandbox" ]]; then
    "$cli" --workdir "$sandbox" stop --no-backup
  fi
  if [[ -f "$previous/.git" ]]; then git -C "$release" worktree remove --force "$previous"; fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT

if docker inspect "$container" >/dev/null 2>&1; then
  echo 'The disposable rollback database name is already in use.'
  exit 1
fi

cd "$release"
git worktree add --detach "$previous" "$previous_revision"
export SUPABASE_AUTH_THIRD_PARTY_CLERK_DOMAIN=synthetic.clerk.accounts.dev
export NEXT_PUBLIC_MECG_SUPABASE_URL=https://ci.invalid NEXT_PUBLIC_MECG_SUPABASE_ANON_KEY=ci-placeholder
export NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY='' CLERK_SECRET_KEY='' CLERK_ISSUER=''
export E2E_LOCAL_HTTP=1

(
  cd "$previous"
  npm ci --prefer-offline --no-audit --no-fund
  npm run build
)
cd "$previous"
setsid ./node_modules/.bin/next start --hostname 127.0.0.1 --port 3191 &
server_pid=$!
cd "$release"
for attempt in {1..15}; do
  if curl -fs --max-time 3 http://127.0.0.1:3191/home -o /dev/null; then break; fi
  if ! kill -0 "$server_pid" 2>/dev/null || [[ "$attempt" == 15 ]]; then
    echo 'The preceding production build failed its local smoke check.'
    exit 1
  fi
  sleep 2
done
echo "The preceding production build ($previous_revision) served /home on loopback."

check_ledger() {
  local migration expected actual
  expected=$(
    for migration in "$sandbox"/supabase/migrations/*.sql; do
      migration=${migration##*/}
      printf '%s\n' "${migration%%_*}"
    done | LC_ALL=C sort
  )
  actual=$(docker exec "$container" psql -X -qAt -U postgres -v ON_ERROR_STOP=1 -c 'select version from supabase_migrations.schema_migrations order by version')
  if [[ "$expected" != "$actual" ]]; then
    diff -u --label 'Expected migration versions' --label 'Database migration versions' <(printf '%s\n' "$expected") <(printf '%s\n' "$actual")
    return 1
  fi
  printf 'Database ledger matches all %s migration files in %s.\n' "$(printf '%s\n' "$expected" | wc -l)" "$sandbox"
}

start_preceding_database() {
  mkdir "$sandbox"
  git archive "$previous_revision" supabase/migrations supabase/config.toml | tar -xf - -C "$sandbox"
  if [[ $1 == production ]]; then
    cp supabase/migrations/20261219120000_tech_chair.sql "$sandbox/supabase/migrations/"
  fi
  sed -i -e 's/^project_id = .*/project_id = "mecg-authenticated-release"/' -e '/^\[api\]$/a port = 56921' "$sandbox/supabase/config.toml"
  (cd "$sandbox" && node "$release/scripts/configure-ci-supabase.mjs")
  printf '\n[db.seed]\nenabled = false\n' >> "$sandbox/supabase/config.toml"
  if ! "$cli" --workdir "$sandbox" start -x realtime,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor > "$sandbox/start.log" 2>&1; then
    tail -40 "$sandbox/start.log"
    exit 1
  fi
  [[ $(docker inspect --format '{{index .Config.Labels "com.supabase.cli.workdir"}}' "$container") == "$sandbox" ]]
  check_ledger
}

documents() {
  local checkout="$1" phase="$2"
  (cd "$checkout" && node --experimental-test-module-mocks --import ./scripts/esm-loader.mjs "$release/scripts/verify-local-rollback-documents.mjs" "$sandbox" "$phase")
}
reads() {
  node scripts/verify-local-rollback-assessment-reads.mjs "$sandbox" "$previous" "$1"
}

rehearse_cutover() {
  local order="$1" baseline_version="$2"
  shift 2

  echo "Rehearsing the $order migration baseline through $baseline_version."
  sandbox="$scratch/$order-documents"
  start_preceding_database "$order"
  documents "$previous" baseline
  reads before
  cp supabase/migrations/*.sql "$sandbox/supabase/migrations/"
  "$cli" --workdir "$sandbox" migration up --local "$@"
  check_ledger
  SCHEMA_SNAPSHOT_CONTAINER="$container" npm run schema:snapshot -- --check
  docker exec "$container" psql -X -qAt -U postgres -c "notify pgrst, 'reload schema'" >/dev/null
  documents "$previous" rollback
  reads after
  documents "$release" release
  "$cli" --workdir "$sandbox" stop --no-backup

  # Draft fixtures need a clean baseline separate from the document fixtures.
  sandbox="$scratch/$order-assessment-drafts"
  start_preceding_database "$order"
  cp supabase/migrations/*.sql "$sandbox/supabase/migrations/"
  node scripts/verify-local-assessment-upgrade.mjs "$sandbox" "$baseline_version" "$@"
  check_ledger
  "$cli" --workdir "$sandbox" stop --no-backup
}

rehearse_cutover staging 20261217200000
rehearse_cutover production 20261219120000 --include-all
