#!/usr/bin/env bash
# Kitchen CFO AI-v2 — Local PostgreSQL Setup
# Creates the dev database, pushes the schema, and seeds data.
# Requires: PostgreSQL installed and running (brew install postgresql@17)

set -euo pipefail

DB_NAME="kitchencfo_dev"
DB_USER="${PGUSER:-postgres}"

echo "=== Kitchen CFO — Local DB Setup ==="

# 1. Create database if it doesn't exist
if psql -U "$DB_USER" -lqt | cut -d \| -f 1 | grep -qw "$DB_NAME"; then
  echo "Database '$DB_NAME' already exists."
else
  echo "Creating database '$DB_NAME'..."
  createdb -U "$DB_USER" "$DB_NAME"
  echo "Database created."
fi

# 2. Push schema (no migrations, just sync)
echo "Pushing Prisma schema..."
npx prisma db push --skip-generate

# 3. Generate Prisma client
echo "Generating Prisma client..."
npx prisma generate

# 4. Seed data
echo "Seeding database..."
npx prisma db seed

echo ""
echo "=== Done! ==="
echo "Local DB ready: postgresql://$DB_USER@localhost:5432/$DB_NAME"
echo "Start dev server: npm run dev"
