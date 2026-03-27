# E2E Tests — Kitchen CFO

End-to-end tests using [Playwright](https://playwright.dev).

## Setup

```bash
npx playwright install chromium
```

## Running tests

```bash
# All tests (starts dev server automatically)
npm run test:e2e

# Only unauthenticated tests (health, auth redirects, 401s)
npm run test:e2e -- --grep "unauthenticated|Health|Auth"

# Specific file
npm run test:e2e -- e2e/health.spec.ts

# With UI mode
npx playwright test --ui
```

## Authenticated tests

Tests that need a logged-in session use `storageState: "e2e/.auth/user.json"`.
By default this file is empty, so authenticated tests will **skip** gracefully.

To run authenticated tests:

1. Start the dev server: `npm run dev`
2. Log in manually at http://localhost:3000
3. Save cookies:
   ```bash
   npx playwright codegen http://localhost:3000 --save-storage=e2e/.auth/user.json
   ```
4. Run the tests — they'll use the saved session.

## Test structure

| File | Auth needed | Tests |
|------|------------|-------|
| `health.spec.ts` | No | Health endpoint |
| `auth.spec.ts` | No | Redirect guards, sign-in page |
| `admin-nav.spec.ts` | Yes | All admin pages load, nav links |
| `api-ingredients.spec.ts` | Yes + No | CRUD + 401 checks |
| `api-suppliers.spec.ts` | Yes + No | CRUD + 401 checks |
| `api-sales-upload.spec.ts` | Yes + No | File upload + 401 checks |
| `api-purchases-upload.spec.ts` | Yes + No | File upload + 401 checks |
| `api-reports.spec.ts` | Yes + No | List, latest, generate + 401 checks |
