#!/usr/bin/env bash
# E03 proof: price attribution on disposable PostgreSQL (real rows, real races).
# Full `prisma migrate deploy` (history + reconciliation + price attribution),
# then the PG-gated attribution tests. No provider calls, no real data.
# Never reads the application's database URL. Cluster is destroyed on exit.
set -euo pipefail
cd "$(dirname "$0")/../.."
validation_dir=$(mktemp -d /tmp/profitlens-price-pg.XXXXXX)
validation_port=${VALIDATION_PG_PORT:-55453}
mkdir "$validation_dir/socket"
initdb -D "$validation_dir/data" -A trust > "$validation_dir/init.log"
pg_ctl -D "$validation_dir/data" -l "$validation_dir/postgres.log" -o "-p $validation_port -h 127.0.0.1 -k $validation_dir/socket" start
trap 'pg_ctl -D "$validation_dir/data" stop -m fast >/dev/null' EXIT
createdb -h 127.0.0.1 -p "$validation_port" profitlens_price
export DATABASE_URL="postgresql://$(whoami)@127.0.0.1:$validation_port/profitlens_price"
export DIRECT_URL
DIRECT_URL="$DATABASE_URL"
export VALIDATION_PG_RUN=1
npx prisma migrate deploy > "$validation_dir/migrate-deploy.log" 2>&1
mkdir -p /tmp/profitlens-staging-validation
npx vitest run src/__tests__/services/price-attribution.pg.test.ts 2>&1 | tee "$validation_dir/pg-price.log"
cp "$validation_dir/pg-price.log" /tmp/profitlens-staging-validation/price-attribution-pg.log
printf 'PASS evidence: %s\n' "$validation_dir"
