# Kitchen CFO

[![CI](https://github.com/gagonzalezro/kitchen-cfo/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/gagonzalezro/kitchen-cfo/actions/workflows/ci.yml)

Tests: 770 passing, 22 skipped (Vitest).

Kitchen CFO is a multi-restaurant operating system for restaurant owners and operators. It brings financial reporting, reservations, kitchen prep and intelligence into a restaurant-scoped workspace.

[Live demo](https://kitchen-cfo.vercel.app)

## Product

- **Financial core** — import purchases and sales, maintain recipes and review weekly financial reports and actionable chef checklists.
- **Bookings** — manage guests, reservations and capacity slots per restaurant.
- **Prep** — organise kitchen preparation workflows.
- **Intelligence** — review ingredient trends, supplier scorecards and action history.
- **Chains and access** — group restaurants under a chain and resolve module access from plans, entitlements and overrides. Bookings is opt-in.

Invoice intake supports manual and bulk scanning and restaurant-specific forwarding addresses. Weekly reports can include owner and chef briefings.

## Stack

Next.js 16, React 19, TypeScript, Tailwind CSS, shadcn/ui, Prisma 6, Neon Postgres/Auth, Zod and Decimal.js. Vitest covers unit and component tests. Resend and optional AI and messaging providers support delivery and narrative workflows.

## Local setup

Use Node.js 22 and the checked-in npm lockfile.

```sh
npm ci
cp .env.example .env.local
# Replace the placeholders needed for your environment.
npx prisma generate
# For a local or disposable database, apply migrations.
npx prisma migrate deploy
npm run dev
```

Open http://localhost:3000. Configure database and authentication before using protected routes. Provider-dependent features require their corresponding credentials. See [STATUS.md](STATUS.md) for validation limits.

## Checks

```sh
npm run lint
npm test -- --run
```

## Environment variables

The names below are referenced in `src/` or `prisma/`. Some are managed by the runtime or tooling and are commented out in `.env.example`. Configure only the integrations you use.

| Variable |
| --- |
| `ANTHROPIC_API_KEY` |
| `CRON_SECRET` |
| `DATABASE_URL` |
| `DB_MODE` |
| `DEBUG` |
| `DEV_AUTH_BYPASS` |
| `DOTENV_CONFIG_DEBUG` |
| `DOTENV_KEY` |
| `INBOUND_EMAIL_DOMAIN` |
| `NARRATIVE_MODE` |
| `NEON_AUTH_BASE_URL` |
| `NEON_AUTH_COOKIE_SECRET` |
| `NEXT_PHASE` |
| `NEXT_PUBLIC_APP_URL` |
| `NEXT_PUBLIC_DEV_AUTH_BYPASS` |
| `NODE_ENV` |
| `NO_COLOR` |
| `OLLAMA_BASE_URL` |
| `OLLAMA_DEBUG_LOGS` |
| `OLLAMA_MODEL` |
| `OLLAMA_TIMEOUT_MS` |
| `OLLAMA_VISION_MODEL` |
| `PERF_TEST_DATABASE_URL` |
| `PRISMA_CLIENT_DATA_PROXY_CLIENT_VERSION` |
| `PRISMA_CLIENT_ENGINE_TYPE` |
| `PRISMA_CLIENT_GET_TIME` |
| `PRISMA_DISABLE_WARNINGS` |
| `PRISMA_QUERY_ENGINE_BINARY` |
| `PRISMA_QUERY_ENGINE_LIBRARY` |
| `PURCHASE_SCAN_PROVIDER` |
| `RESEND_API_KEY` |
| `RESEND_FROM_EMAIL` |
| `RESEND_WEBHOOK_SECRET` |
| `TEST_CLIENT_ENGINE_REMOTE_EXECUTOR` |
| `TWILIO_ACCOUNT_SID` |
| `TWILIO_AUTH_TOKEN` |
| `TWILIO_WHATSAPP_FROM` |
| `VALIDATION_PG_RUN` |
| `VERCEL` |

## Licence

Proprietary. See [LICENSE](LICENSE).
