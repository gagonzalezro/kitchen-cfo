# Staging validation evidence — 21 September 2026

**Decision: not approved for a live pilot.** Local validation has found and corrected release blockers. Deployed staging, real authentication, provider delivery and the complete restaurant workflow remain unverified. No customer email was sent and no pilot was started.

Reviewed checkout: `Code/kitchen-cfo`, starting HEAD `7002a95`. Review range `bf4f654..7002a95`; fixes are working-tree changes. The earlier service scenarios use mocked persistence and do not demonstrate browser E2E or a deployed installation.

## Completed evidence

| Check | Result | Scope and limit |
| --- | --- | --- |
| Original test baseline | 490 tests passed | Existing Vitest suite, including mocked service integration |
| Updated test suite | 506 tests passed across 53 files | Regression coverage for canonical null, historic values, invalid numeric evidence, PREP generation and grant authorisation |
| ESLint | Passed | Repository lint |
| Production build | Passed | Compilation, TypeScript and page generation; not a deployed runtime test |
| Original assessment migration | Reproduced failure | PostgreSQL rejected UUID default on a timestamp identifier |
| Corrected two-migration rehearsal | Passed | Disposable PostgreSQL, schema from `bf4f654`, synthetic representative prior rows |
| Preservation and schema drift | Passed | Existing report JSON, all four action statuses, restaurant configuration, feature override and entitlement grace preserved; no implicit grant; Prisma diff empty |
| Browser: module lifecycle | Passed | PREP uncontracted → explicit audited PILOT grant → active → paused → active → suspended; two authorised branches retain independent entitlements |
| Browser: legacy report | Passed | V2.0 report renders unavailable values and purchase-excess labels |
| Real database concurrency | Passed | Two simultaneous evaluations of one report/action produced one assessment; attributed benefit remains null |

The three Playwright runner cases comprise **two browser tests and one database integration test**. The local browser server deliberately uses `DEV_AUTH_BYPASS=true`; it grants founder privileges. It does **not** validate Neon authentication, owner/chef RBAC, hostile cross-tenant access or deployed staging. The grant route's additional Vitest tests exercise the real permission matrix with mocked identity/membership and bypass disabled.

## Corrections made

1. Assessment migration: text identifier, missing methodology enum members, attribution JSON column, execution fields and backfill. Both migrations now use timestamps matching Prisma. Removed unused commercial-tier schema remnants, consistent with commit `fab440f`; no commercial tiers were introduced. The resulting schema matches Prisma exactly.
2. PREP: automatic task creation now consults module automation access in the service. Paused, suspended and uncontracted venues retain read access without new generated tasks.
3. Intelligence and HQ summary routes: require automation access before invoking generation, instead of the permissive history-read guard.
4. Historical reports: canonical `null` takes precedence over obsolete numeric aliases; chef cards show unavailable values. Normalisation preserves historical amounts/rates and legacy methodology. V1 no longer fabricates a new breakdown for an old total.
5. Price-change domain validation: rejects missing product/baseline/unit and non-finite prices or quantities. This does not establish invoice evidence or integrate price attribution.
6. Outcome persistence: deterministic identity per restaurant/action/evaluation report/methodology, `createMany(skipDuplicates)`, and a shared transaction with action updates. Counts reflect inserted rows. Service persistence failures propagate rather than being discarded. The surrounding report pipeline still treats control-loop failures as non-fatal and logs them; operations must inspect this failure state.

## Critical entry-point review

| Entry | Finding |
| --- | --- |
| Report generation and weekly cron | Both converge on `runReportPipeline`, which rechecks FINANCIAL_CORE automation access before work. A real queued pause/retry scenario remains outstanding. |
| Public reservations | Resolve public venue context and check write access; creation/transitions also guard at service level. Browser/public-link abuse tests remain outstanding. |
| PREP daily tasks | Read-triggered generation bypass corrected in service; browser exercised paused/suspended/uncontracted states. |
| Intelligence/HQ narrative generation | History-read guard bypass corrected in routes. |
| `POST .../grant` | `admin:all`, tenant and actor from authenticated context; OWNER/CHEF and missing membership rejected in route tests; browser dev-founder grant persisted an audit event. |
| Shared purchase/sales imports | Intentionally remain available under current module policy. Inbound OCR/notifications use this shared intake path; no real-provider validation occurred. |
| What-if simulation | Commercial module ownership/gating is not explicit. Decide policy and add a focused access test before declaring all entries covered. |

A count of 17 guards is not evidence of complete enforcement. Roles, public links, jobs, exports and every intended module state require the remaining staging matrix.

## Release blockers and unavailable external evidence

- **Price attribution is not an implemented production flow.** `assessPriceChange` has no application/service caller. The persisted flow records only `legacy_spend_delta_v1` with null benefit. Before claiming attributable price savings, resolve invoice lines within the restaurant and period, verify baseline/current product and normalised units, bound eligible quantities by those lines, and atomically reserve evidence against duplicate attribution across actions. Boolean assertions and optional JSON metadata are not that control.
- Full browser journey **import → brief → action completion → following-period evaluation** has not run. Local lifecycle tests do not replace it.
- Real owner versus limited user and adversarial isolation need staging accounts with development bypass disabled. Branch switching by an authorised dev-founder is narrower evidence.
- Inbound/outbound email, invoice OCR, webhook replay, cron retry and a pause before a queued execution need a configured staging deployment and authorised provider fixtures/recipients.
- No staging URL, independently identified staging database, test identities or pilot venue/recipient were supplied during this run. Existing local environment variable names were inspected without exposing values; they were not assumed to identify staging.

## Reproduce local evidence

Requires local PostgreSQL CLI binaries, project dependencies and Playwright Chromium. Run from the app directory:

```bash
npm test
npm run lint
npm run build
scripts/validation/rehearse-migrations.sh
VALIDATION_PG_PORT=55439 RUN_BROWSER_VALIDATION=1 scripts/validation/rehearse-migrations.sh
```

The rehearsal creates a fresh cluster under `/tmp/profitlens-migrations.*`, overrides database URLs to that cluster, and stops it on exit. It never uses the application's database URL. The browser config refuses a database outside the dedicated local validation endpoint and uses a separate port 3109. Validation browser specs are excluded from the normal Playwright config.

Evidence logs for this run: `/tmp/profitlens-staging-validation/` (`original-migration.log`, `browser-rehearsal.log`, `playwright.json`, `tests.log`, `lint.log`, `build.log`). Temporary logs are not a durable staging record; retain the CI/staging run artefacts when that run occurs.

The migration rehearsal starts with the **prior Prisma schema**, not a replay of every historical migration. Actual staging must reconcile its migration history first. Do not apply edited migration files to a database where those migrations are already recorded as applied; reconcile checksums and use a reviewed corrective migration instead.

## Staging and supervised pilot handoff

1. Identify deployment and independent database; record their non-secret identifiers and release SHA. Confirm database isolation and staging-only Auth/provider credentials; disable both development bypass flags.
2. Inspect `_prisma_migrations`, take a restorable snapshot, load approved anonymised prior-schema data, rehearse migration application and compare action/report/configuration rows. Retain SQL, results and before/after counts. Register each intended module grant explicitly through an authorised founder account and retain `ModuleAccessEvent` evidence.
3. Run every module in contracted/uncontracted/paused/suspended states. Use owner and limited accounts, two independent restaurants and tampered identifiers/cookies. Assert 401/403 without side effects; retain historical read access where policy permits.
4. Run the complete browser workflow with known financial fixtures. Assert invoice totals, deterministic brief numbers, null/unavailable display, action execution, later assessment and unchanged historical snapshots. Repeat events and invoke evaluations concurrently.
5. Use an authorised test mailbox and real invoice fixtures. Capture provider message IDs and receipt evidence for inbound and outbound email; reconcile OCR output against invoice lines. Replay webhook IDs and invoice files, test cron failures/retries, then pause a module before a pending job starts. Count database rows and messages before/after; require no duplicate effects.
6. Start one named pilot only after the above gates pass. Review the first briefs and evaluations manually before relying on recommendations. Record onboarding minutes, corrections, missing-data explanations, action usefulness and delivery failures in `pilot-log.csv`.
7. Expand to 3–5 venues only after the complete journey repeats successfully and price-benefit claims have supported, non-duplicated evidence. No Labour or additional connector is included in this work.
