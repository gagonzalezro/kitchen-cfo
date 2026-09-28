# C-staging-auth — Migraciones, Auth, permisos, aislamiento y enforcement de módulos

**Agente:** C-staging-auth · **Fecha (UTC):** 2026-09-28
**Responsabilidad:** migraciones, Auth, permisos, aislamiento y enforcement de módulos. Sin cambios a presentación ni lógica financiera.
**Modo de evidencia:** revisión estática + ensayo en PostgreSQL desechable local + unit tests dirigidos. **Nada en este informe certifica staging con Auth real**: todo lo staging-live es `NOT_RUN`/`BLOCKED` salvo indicación con deployment ID + SHA.

## 1. SHA y entorno exactos

- Repo de app: `/Users/gustavoa/Downloads/CFO restaurant AI/Code/kitchen-cfo`
- Checkout principal (intacto, sin reset/clean/stash): rama `codex/g2-consolidation`, HEAD `524621586fd5fbeae308207c71802054781a1300`, 7 archivos modificados sin commit (5 PNG + 2 tests, ajenos, preservados).
- **SHA candidato (código): `5632c78299ccf00c8d3ed6a9d1273d74e1f4b79a`** (rama `a-stabilisation/candidate`, padre `5246215`; sólo los 2 tests). Verificado presente y contenido en `a-stabilisation/candidate` y `closure/final`.
- Worktree propio aislado: `/var/folders/_8/22rl72qn5m19bj2kh6dnw4xc0000gn/T/opencode/kitchen-cfo-c-auth` → base `5632c78` (detached), luego rama `c-staging-auth/fix`. `node_modules` por symlink desde el checkout principal (sólo lectura efectiva); `prisma generate` regeneró el cliente v6.19.3 en esa copia.
- Toolchain: node v25.9.0, npm 11.10.1, PostgreSQL 17.9 local (Homebrew, desechable), `npx prisma` v6.19.3.
- Plan consultado: `specs/003-ui-standardisation/plan.md` (gobernanza UI; sin migraciones ni guards; sólo contexto — esta tarea no toca UI).
- Prerrequisito recibido: `docs/validation/closure/B-readiness.md` (inventario y comandos §8–§9).

## 2. Qué comprobé / qué cambié

**Comprobé (sólo lectura en checkout principal + ejecución en worktree propio/BD desechable):**

1. Rama/HEAD/status/worktrees, existencia y diff del candidato `5632c78` vs `5246215`.
2. Historial de migraciones (16 dirs + lock), `prisma/schema.prisma` (43 modelos), SQL de `20260923/20260924/20260925`, `scripts/validation/rehearse-migrations.sh` (obsoleto, ver D-MIG02).
3. `middleware.ts`, `src/lib/dev-bypass.ts`, `src/lib/tenant.ts` (184 líneas), `src/lib/route-guards.ts` (78), `src/lib/permissions.ts` (82), `src/domain/modules/module-access.ts` (187), `src/services/modules/module-access-service.ts` (160), `module-management-service.ts` (grant/suspend), `src/app/api/restaurants/route.ts` (E01), `grant/route.ts` (admin:all), `user/restaurants/active/route.ts` (switch), `cron/weekly-reports/route.ts` (secreto), `delivery-service.ts` (revalidación + idempotencia), `reservation-service.ts` (pausa/D02), `webhooks/resend/inbound/route.ts` (firma fail-closed), `.gitignore`, `vercel.json`, `playwright.{staging,g2smoke}.config.ts`, claves (nunca valores) de `.env.vercel.*`/`.env.local`, `G2_STAGING_REPORT.md` (outer, SHA `0fb01a7`).
4. Ensayo completo en PG desechable: `migrate deploy` desde vacío + `migrate status` + invariantes SQL + `migrate diff --exit-code` + `pg_dump custom` + `pg_restore` en segunda base + conteos comparados.
5. Ninguna consulta live a Neon/Vercel, ningún login real, ningún envío, ningún despliegue. Cero escrituras en BD externa.

**Cambié:** una línea en `src/lib/route-guards.ts` (sólo en worktree propio, commit `6d7da5c`, ver §5). Ningún cambio en el checkout principal salvo este informe. No toqué `IMPLEMENTATION-STATUS.md` ni declaro fases completas.

**Commits propios:** `6d7da5c1c98539d48f4ed5cab4bdad2d54bdc525` — `fix(auth): gate getAuthRole through isDevAuthBypass` (rama `c-staging-auth/fix`, padre `5632c78`; 1 archivo, +1/−1). No pusheado; entregado al integrador para un nuevo candidato. Deployment no tocado.

## 3. Comandos ejecutados y resultados

Desde el checkout principal (sólo lectura):

- `git branch --show-current` → `codex/g2-consolidation`; `git rev-parse HEAD` → `5246215…`; `git status --short` → los 7 ajenos + `?? docs/validation/closure/`; `git stash list` → un stash pre-existente ajeno (`tessl/...`), no tocado.
- `git log --oneline a-stabilisation/candidate -5` → tip `80d0b71` (docs) sobre `5632c78` (código); `git diff --stat 5246215 5632c78` → 2 tests, +31/−18.
- `grep -c "^model " prisma/schema.prisma` → 43; `ls prisma/migrations` → 16 migraciones + lock.
- `git ls-files | grep -E '^\.auth'` → `.auth/staging.json` (D-SEC01 vigente).
- `cut -d= -f1 .env.vercel.*` → sólo nombres de claves; producción declara `DATABASE_URL/DIRECT_URL`, `NEON_AUTH_*`, `NARRATIVE_MODE`, `RESEND_API_KEY`, `NEXT_PUBLIC_APP_URL`, `VERCEL_AUTOMATION_BYPASS_SECRET…`; preview declara `VERCEL_AUTOMATION_BYPASS_SECRET`, `VERCEL_URL…`. No demuestra independencia ni valores.

En worktree propio `kitchen-cfo-c-auth` (base `5632c78`):

- `npx prisma migrate deploy` (BD vacía local, puerto 55441) → **PASS**: las 16 migraciones aplicadas en orden, `All migrations have been successfully applied`, incluida la repair `20260925`.
- `npx prisma migrate status` → **PASS**: `16 migrations found`, `Database schema is up to date!`.
- `psql` invariantes → `_prisma_migrations` 16/0/0 (aplicadas/sin-terminar/sin-rollback); `ModuleEntitlement` 0 filas (sin grants implícitos en deploy limpio); 44 tablas públicas; FK `PriceAttributionClaim_purchaseLineId_fkey` presente; `PurchaseBatch.verifiedAt/verifiedBy` anulables; unique `PriceAttributionClaim_purchaseLineId_key` presente.
- `npx prisma migrate diff --from-url … --to-schema-datamodel prisma/schema.prisma --exit-code` → **exit 0, `No difference detected`**. (Historial-construido converge con el schema; no prueba staging, construido con `db push`.)
- `pg_dump --format=custom --no-owner` (126 658 bytes) + `pg_restore --no-owner --no-privileges --exit-on-error` en segunda base → **exit 0**; conteos fuente=destino (`_prisma_migrations` 16, `ModuleEntitlement`/`PriceAttributionClaim`/`PurchaseBatchVerificationAudit`/`ModuleAccessEvent` 0).
- Enum `ReportStatus` en la base rehearsal: `DRAFT, FAILED, GENERATED, QUEUED, SENT` (QUEUED existe en historial-construido; sin escritor conocido — coherente con la nota de schema-drift).
- `npx eslint src/lib/route-guards.ts` (tras el fix) → exit 0.
- `npx vitest run module-enforcement.test.ts restaurant-signup-role.test.ts bookings-pause.test.ts` → **17/17 PASS** (11+2+4). Estos son unit/mocks: no certifican staging.
- PG detenido (`pg_ctl stop -m fast`). Directorio de evidencia desechable `/tmp/profitlens-c-auth.62o8W9` (dump + logs de drift); fuera del repo.

## 4. Tarea 1 — El deployment NO ejecuta el candidato: BLOQUEO registrado

- El único deployment documentado con SHA verificado es el del `G2_STAGING_REPORT.md` (2026-09-22): `kitchen-cfo.vercel.app` (alias `kitchen-wy2h6jgiq-…`, ID `dpl_DjrqRkS6sSb4NZXMy7NfsL44acYK`), **SHA `0fb01a7085c695ff0e6ed1ddc7ecc46a27cd8daf`**.
- `git log --oneline 0fb01a7..5632c78` incluye E03+B1 (`c801838,51534f4`), consolidación G2 (`a16885a`, locks + pinning + revoke atómico + repair), preview rebuild (`16753de`), Q19 D1/D2/D3 (`4f25bd3`), UI test (`5246215`) y harness (`5632c78`). La semántica de atribución/verificación cambió después del G2.
- **Conclusión: ningún flujo probado contra `0fb01a7` (o sus previews `kitchen-9mjlztvj1-…` / `kitchen-dr0xvry7x-…`) puede presentarse como validación del candidato `5632c78` (+`6d7da5c` si el integrador lo adopta).**
- Despliegue de staging concreto preparado para revisión (sin ejecutar — fuera de mi autorización desplegar): fijar UNA `E2E_BASE_URL` + deployment ID + SHA `5632c78`/`6d7da5c` desde `kitchen-cfo-staging` (`prj_THJoEBs9ApWVYFtLcd3qGIPFgMJK`), con `DEV_AUTH_BYPASS=false` + `NEXT_PUBLIC_DEV_AUTH_BYPASS=false` comprobados en el deployment efectivo, `CRON_SECRET` presente o schedule desactivado documentado, y diagnóstico del `MIDDLEWARE_INVOCATION_FAILED` de `kitchen-cfo-staging.vercel.app`. Prerrequisito: consolas Vercel/Neon por gestor (nunca en chat), inventario G0 firmado. Responsable: Gus/operador + integrador.

## 5. Defectos (reproducción, impacto, archivos)

- **D-SEC01 (P0, seguridad; heredado, vigente).** `.auth/staging.json` versionado en `5246215` (4 líneas añadidas; contenido no abierto). `.gitignore:43-50` cubre `/playwright/.auth/` y `/e2e/.auth/` pero no `/.auth/`. Reproducción: `git ls-files | grep -E '^\.auth'`; `git log --oneline -- .auth/staging.json`. Impacto: posible sesión en historial; viola "secretos fuera de Git". **No corregido** (requiere rotación coordinada con el dueño). Remediación: rotar, `git rm --cached .auth/staging.json`, añadir `/.auth/` a `.gitignore`.
- **D-AUTH01 (P1, auth; corregido en worktree, pendiente de integrador).** `src/lib/route-guards.ts:70` comprobaba `process.env.DEV_AUTH_BYPASS === "true"` en `getAuthRole()`, saltándose los hard-blocks de `isDevAuthBypass()` (`VERCEL`, `NODE_ENV=production` sin `NEXT_PHASE=phase-production-build`). Cualquier futuro llamante heredaría `FOUNDER_ADMIN` en despliegue con el flag mal seteado. Hoy sin llamantes (grep en repo: sólo la definición), por eso P1 y no P0. Fix `6d7da5c`: `if (isDevAuthBypass())` (import ya existente). **Adoptarlo crea un nuevo candidato** (re-quiere lint/tests/build sobre el nuevo SHA antes de staging).
- **D-MIG02 (P1, datos/higiene).** `scripts/validation/rehearse-migrations.sh` obsoleto: fija `git show bf4f654:prisma/schema.prisma` y sólo aplica `2026092100000{0,1}`, ignorando 11 migraciones posteriores (incluidas reconciliación, verificación, atribución y repair) y la consolidación `a16885a`. Ejecutarlo como está daría falsa confianza. Mi ensayo §3 (historial completo) lo sustituye puntualmente; el script debe actualizarse o archivarse. Sin cambios aplicados al script (fuera de mi prioridad mínima).
- **D-G201/D-G202/D-MIG01 heredados (abiertos, para staging):** `CRON_SECRET` ausente en Prod (cron 500); bypass preview roto + `MIDDLEWARE_INVOCATION_FAILED` en staging-prod; `db push` G2 ≠ `migrate deploy` sobre historial (mi ensayo cubre historial-construido, no la rama Neon `preview/g2-staging`). Se reproducen sólo en staging autorizado.

## 6. Matriz por caso (SHA + entorno + resultado)

Convención: `STATIC-PASS` = código presente y coherente en el SHA citado (no es prueba de ejecución). `LOCAL-PASS` = ejecutado por C en PG desechable/unit. Todo staging-live con sesiones reales es `BLOCKED` (falta §7).

| ID | Caso | Resultado | SHA / entorno | Fundamento |
|---|---|---|---|---|
| DEP-01 | Deployment ejecuta el candidato | **BLOCKED** | G2 `0fb01a7` vs candidato `5632c78` / documental | §4: SHA distinto + semántica posterior; no probar otra versión como candidato |
| ISO-01 | Independencia de producción | **BLOCKED** | IDs G2 (`lingering-salad-17856880`, `br-proud-feather-a7mogipy`, `ep-fragrant-boat-a7f8phb8`) / documental | Nombre distinto ≠ aislamiento; sin comparación live prod-vs-staging por consola |
| BYP-01 | Bypass deshabilitado en efectivo | **BLOCKED (live)** / STATIC-PASS (código) | `5632c78` / código + G2 afirma `false` | `dev-bypass.ts:13-30` bloquea en `VERCEL`/prod-runtime; `route-guards.ts:37`, `tenant.ts:50,93` lo honran; falta 401-sin-sesión live + redeploy |
| MIG-01 | Historial aplica en orden desde vacío | **LOCAL-PASS** | `5632c78` / PG17 desechable puerto 55441 | §3: deploy 16/16, status up-to-date, repair incluida |
| MIG-02 | Drift vacío contra schema | **LOCAL-PASS** (sólo historial-construido) | `5632c78` / desechable | `migrate diff --exit-code` = 0; staging con `db push` sigue pendiente (`migrate status` + `diff` live) |
| MIG-03 | Snapshot/restore conserva invariantes | **LOCAL-PASS** (desechable) | `5632c78` / dump custom + 2ª base | restore exit 0, conteos idénticos (16 migraciones, 0 grants/claims/audits/events); restore de staging real pendiente |
| MIG-04 | Sin grants implícitos por flags/deploy | **LOCAL-PASS** (vacío) / NOT_RUN (staging) | `5632c78` / desechable | `ModuleEntitlement` 0 filas tras deploy; en staging verificar tras grants explícitos con `verification.sql` |
| AUTH-01 | No autenticado → 401/redirect | STATIC-PASS / **BLOCKED** (live) | `5632c78` / código | `middleware.ts:57-90`: páginas protegidas vía guard, APIs privadas → 401 JSON; falta prueba live sin sesión en URL canónica |
| AUTH-02 | Rol insuficiente → 403 | STATIC-PASS / **BLOCKED** (live) | `5632c78` / código + unit 17/17 | `requirePermission` (membership + `hasPermission`); matriz `permissions.ts:28-73` (CHEF sin `reports:generate/send`, sin `admin:all`…); falta matriz live OWNER/CHEF/nomember |
| AUTH-03 | IDs de otro tenant → 403/no-leak | STATIC-PASS / **BLOCKED** (live) | `5632c78` / código | `tenant.ts:140-151` re-verifica cookie contra `UserRestaurant`; `delivery-service.ts:207` liga report↔restaurant; `reservation-service` filtra por `{id, restaurantId}`; falta tampering A/B live con conteos |
| AUTH-04 | Cambio de restaurante sin escalada | STATIC-PASS / **BLOCKED** (live) | `5632c78` / código | `active/route.ts:32-47` exige membership (403 si no); cookie HttpOnly + `sameSite:lax`; `tenant.ts` revalida; falta switch live A→B denegado + A→A1 permitido |
| AUTH-05 | E01: onboarding nunca auto-otorga `FOUNDER_ADMIN`; grants sólo `admin:all` + auditoría atómica | STATIC-PASS / **BLOCKED** (live) | `5632c78` / código + unit | `restaurants/route.ts:119` crea `OWNER` en transacción; `grant/route.ts:28` exige `admin:all`; `grantModuleEntitlement:122-191` tx + advisory lock + dedupe + evento; falta grant `PILOT` live + `ModuleAccessEvent` + `verification.sql` (cada `FOUNDER_ADMIN` trazado a provisioning) |
| MOD-01..12 | Sin-contrato / activo / pausado / suspendido / gracia / expiry D12 / flag-off; PREP sin generación; bookings pausa E02/D02; what-if | STATIC-PASS / **BLOCKED** (live) | `5632c78` / código + unit 11/11 enforcement | `decideModuleAccess` (flag≠contrato, pausa vs suspensión, `validUntil` inclusivo Sydney, gracia); `requireModuleWrite` 403; `assertReservationCreateAllowed`/`assertAutomationAllowed`/`assertExportAllowed`; falta matriz live por módulo×estado×rol |
| JOB-01..05 | Cron secreto + semana local/DST + concurrencia + pausa-antes-de-ejecución + schedule real | STATIC-PASS parcial / **BLOCKED** | `5632c78` / código | secreto `timingSafeEqual` + 500 sin secreto (`route.ts:41-51`); semana por restaurante (`getPriorWeekDates` tz); `retryPendingReportDeliveries`; schedule `0 20 * * 0` UTC≠06:00 local todo el año + secreto Prod ausente → sin invocación manual aislada ni run programado observado |
| PROV-IN | Inbound firma cerrada + dedupe | STATIC-PASS / **BLOCKED** (live real) | `5632c78` / código | fail-closed en prod (500 sin secreto), 401 sin firmas, identidad `svix:`/`email:`/hash + 503 transitorio; falta dominio + webhook + 3 dedupes + caída transitoria reales |
| PROV-OUT | Email por destinatario, `{data,error}`, cero-dest, retry sin duplicar | STATIC-PASS / **BLOCKED** (live real) | `5632c78` / código | revalidación pre-efecto (automation vs resend), idempotencia por canal+hash, cero-dest nunca SENT; falta buzón + IDs proveedor + conciliación |

## 7. Pendientes externos (prerrequisito concreto, responsable)

1. **URL canónica + deployment del candidato** (deployment ID + SHA `5632c78` o `6d7da5c` si se adopta el fix; bypass `false` comprobado; `MIDDLEWARE_INVOCATION_FAILED` diagnosticado). Responsable: Gus/operador. Gate: G0/G2. Sin esto, D no debe empezar (prohibido probar otra versión como candidato y cambiar el deployment con D en curso).
2. **Accesos por gestor** (Neon/Vercel, `STAGING_*_URL`, `E2E_BASE_URL`, `CRON_SECRET`, 5 credenciales de prueba OWNER/limitado/operador × 2 tenants; nunca en chat). Gate: G0.
3. **`_prisma_migrations` + checksums de staging + decisión baseline** (si hubo `db push` histórico → `resolve --applied` + `deploy`), destino recovery vacío, `verification.sql` adaptado. Gate: G2.
4. **5 `storageState` fuera de Git vía login real** (sin reutilizar `.auth/staging.json`), crons del proyecto staging desactivados durante setup. Gate: G2.
5. **Decisión `.auth/staging.json`** (rotación + untrack + `/.auth/` en `.gitignore`). Inmediato, con el dueño de la sesión.
6. **Decisión sobre `6d7da5c`** (adoptar → nuevo SHA candidato + re-correr lint/tests/build; o diferir → `getAuthRole` sigue con el check directo pero sin llamantes). Responsable: integrador. Coordinar cualquier cambio de esquema/código antes de que D empiece.
7. **`rehearse-migrations.sh`** (actualizar a historial completo o archivar). Responsable: integrador/C.

## 8. Límites de lo afirmado

- Revisión estática: sí (archivos y líneas citados). Unit/mocks: sí, 17/17 dirigidos (no certifican Auth real). PG real desechable: sí, sólo historial-vacío + restore (no es staging, no tenía datos de negocio). Navegador local con bypass: no. Staging con Auth real / proveedores reales: no. Un skip, HTTP 200, captura o build no se presenta como flujo completo en ningún PASS.
- Sin secretos ni sesiones en este informe (sólo nombres de claves e IDs ya documentados en G2 como identificadores). Sin despliegues a producción ni mensajes reales. Sin cambios a presentación, dominio financiero, Prisma schema o migraciones aplicadas.
- No se actualiza `IMPLEMENTATION-STATUS.md` ni se declaran fases completas.

---

*Fin C-staging-auth. Checkout principal intacto (7 ajenos + informes sin seguimiento). Fix mínimo entregado como `6d7da5c` en worktree `kitchen-cfo-c-auth` (rama `c-staging-auth/fix`) para decisión del integrador.*
