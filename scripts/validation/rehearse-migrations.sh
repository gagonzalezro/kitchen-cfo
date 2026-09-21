#!/usr/bin/env bash
# Isolated, disposable PostgreSQL. Never reads the application's database URL.
set -euo pipefail
cd "$(dirname "$0")/../.."
validation_dir=$(mktemp -d /tmp/profitlens-migrations.XXXXXX)
validation_port=${VALIDATION_PG_PORT:-55440}
mkdir "$validation_dir/socket"
initdb -D "$validation_dir/data" -A trust > "$validation_dir/init.log"
pg_ctl -D "$validation_dir/data" -l "$validation_dir/postgres.log" -o "-p $validation_port -h 127.0.0.1 -k $validation_dir/socket" start
trap 'pg_ctl -D "$validation_dir/data" stop -m fast >/dev/null' EXIT
createdb -h 127.0.0.1 -p "$validation_port" profitlens_validation
export DATABASE_URL="postgresql://$(whoami)@127.0.0.1:$validation_port/profitlens_validation"
export DIRECT_URL="$DATABASE_URL"
git show bf4f654:prisma/schema.prisma > "$validation_dir/prior.prisma"
npx prisma db push --schema "$validation_dir/prior.prisma" --skip-generate
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f scripts/validation/legacy-fixture.sql
for validation_migration in prisma/migrations/2026092100000{0_action_outcome_assessment,1_module_entitlement_activation}/migration.sql; do
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f "$validation_migration"
done
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f scripts/validation/assert-preservation.sql
npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code
printf 'PASS: old rows preserved; no implicit grants; current schema matches. Evidence: %s\n' "$validation_dir"

if [[ "${RUN_BROWSER_VALIDATION:-0}" == "1" ]]; then
  mkdir -p /tmp/profitlens-staging-validation
  npx playwright test --config playwright.validation.config.ts
fi
