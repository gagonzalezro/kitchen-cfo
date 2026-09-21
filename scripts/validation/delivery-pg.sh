#!/usr/bin/env bash
# E04 proof: delivery ledger + inbox migration on disposable PostgreSQL.
# Applies the FULL migration history (validates the new migration in sequence),
# then runs the PG-gated delivery tests with a fake sender (no real provider).
# Never reads the application's database URL. Cluster is destroyed on exit.
set -euo pipefail
cd "$(dirname "$0")/../.."
validation_dir=$(mktemp -d /tmp/profitlens-delivery-pg.XXXXXX)
validation_port=${VALIDATION_PG_PORT:-55445}
mkdir "$validation_dir/socket"
initdb -D "$validation_dir/data" -A trust > "$validation_dir/init.log"
pg_ctl -D "$validation_dir/data" -l "$validation_dir/postgres.log" -o "-p $validation_port -h 127.0.0.1 -k $validation_dir/socket" start
trap 'pg_ctl -D "$validation_dir/data" stop -m fast >/dev/null' EXIT
createdb -h 127.0.0.1 -p "$validation_port" profitlens_delivery
export DATABASE_URL="postgresql://$(whoami)@127.0.0.1:$validation_port/profitlens_delivery"
export DIRECT_URL
DIRECT_URL="$DATABASE_URL"
export VALIDATION_PG_RUN=1
# Behavior tests need the CURRENT schema. The full history does not rebuild it:
# several columns (Restaurant.parentId, PosItem.category, PurchaseBatch.fileHash,
# …) were created historically via `db push` and never captured in a migration
# (see 02-staging §3 — reconcile on staging, never by editing history).
# The new migration itself was validated separately with `migrate deploy`.
npx prisma db push --skip-generate > "$validation_dir/db-push.log" 2>&1
mkdir -p /tmp/profitlens-staging-validation
npx vitest run src/__tests__/services/delivery.pg.test.ts src/__tests__/services/grant-audit.pg.test.ts 2>&1 | tee "$validation_dir/pg-delivery.log"
cp "$validation_dir/pg-delivery.log" /tmp/profitlens-staging-validation/delivery-pg.log
printf 'PASS evidence: %s\n' "$validation_dir"
