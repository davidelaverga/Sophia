#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/../../.."
: "${SC1_PG_BIN:?local PostgreSQL 16 binaries}"
: "${SC1_KIT:?read-only SC1 kit}"
: "${SC1_CALDER:?path to the frozen v3 folder}"
: "${SC1_MODULES:?pinned external renderer modules}"
: "${SC1_OUTPUT:?private evidence directory outside git}"
unset OPENAI_API_KEY OPENAI_RESEARCH_API_KEY NODE_OPTIONS
export NODE_PATH="$SC1_MODULES"
: "${SC1_PYTHON:?local Python 3 interpreter}"
test "$(node -v)" = v24.21.0
test "$(pnpm -v)" = 11.7.0
root=$(mktemp -d /private/tmp/sophia-slides.XXXXXXXX)
pg="$SC1_PG_BIN"
mkdir "$SC1_OUTPUT"
finish_local_slides() {
  "$pg/pg_ctl" -D "$root/db" -m fast -w stop >/dev/null 2>&1 || true
  if [[ ! -e "$root/db/postmaster.pid" && "$root" == /private/tmp/sophia-slides.???????? ]]; then
    node -e "require('node:fs').rmSync(process.argv[1], {recursive:true})" "$root"
  fi
}
trap finish_local_slides EXIT
"$pg/initdb" -U sc1 --auth-local=trust --auth-host=scram-sha-256 --pwfile=<(node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))" | tee "$root/local") --no-locale -E UTF8 -D "$root/db" > "$root/init.log"
"$pg/pg_ctl" -D "$root/db" -o "-h 127.0.0.1 -k $root -p 55493" -l "$root/pg.log" -w start >/dev/null
export SOPHIA_DISPOSABLE_DATABASE_URL="postgresql://sc1:$(cat "$root/local")@127.0.0.1:55493/postgres"
node apps/api/scripts/dev-db.ts --json > "$root/world.json"
node tests/support/slide-app/served.mjs "$root/world.json" "$@"
"$SC1_PYTHON" tests/support/slide-app/check.py "$SC1_OUTPUT" "$SC1_CALDER"
