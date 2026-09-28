# B-readiness — Registro actual y prerrequisitos de staging (tanda 2)

**Agente:** B-readiness (lectura + documentación, paralelo con A-stabilisation)
**Fecha (UTC):** 2026-09-28
**Alcance autorizado:** sólo `docs/validation/closure/B-readiness.md` + artefactos bajo `docs/validation/closure/B-readiness/`. Sin cambios a código de producto ni tests compartidos. Sin actualizar IMPLEMENTATION-STATUS ni declarar fases completas.
**Modo:** no se ejecutaron suites, builds, migraciones remotas, despliegues, envíos reales ni escrituras en BD externa. Todo lo afirmado como "implementado / probado localmente" es revisión estática + historial git + documentos; lo marcado como staging es NOT_RUN salvo que el documento citado aporte evidencia con SHA/entorno/artefacto.

## 1. SHA y entorno exactos

**App repo (único repo git con historial):**

- Path: `/Users/gustavoa/Downloads/CFO restaurant AI/Code/kitchen-cfo`
- Rama: `codex/g2-consolidation`
- HEAD: `524621586fd5fbeae308207c71802054781a1300` ("ui test", 2026-09-23 +1000)
- Estado coincide con el contexto inicial: 7 archivos sin commit, preservados intactos (B no hizo reset/clean/stash, no los añadió a ningún commit):
  - `docs/ux-ui-profitlens-2026-09/evidence/responsive-accessibility/Reports-List-320px.png`
  - `docs/ux-ui-profitlens-2026-09/evidence/responsive-accessibility/Reports-List-375px.png`
  - `docs/ux-ui-profitlens-2026-09/evidence/responsive-accessibility/Reports-List-820px.png`
  - `docs/ux-ui-profitlens-2026-09/evidence/responsive-accessibility/reflow-400-percent.png`
  - `docs/ux-ui-profitlens-2026-09/evidence/responsive-accessibility/zoom-200-percent.png`
  - `src/__tests__/components/brand/responsive-shell.accessibility.test.tsx`
  - `src/__tests__/setup-components.ts`
- `git diff --stat HEAD`: 7 ficheros, +31/−18 (sólo los anteriores; binarios PNG + ajustes de mocks/jsdom en tests).
- Worktrees activos (`git worktree list`):
  - `/Users/gustavoa/Downloads/CFO restaurant AI/Code/kitchen-cfo` → `5246215 [codex/g2-consolidation]` (trabajo actual)
  - `/private/tmp/profitlens-price-e03` → `a3695e6 [codex/price-attribution]` prunable
  - `/private/var/folders/_8/22rl72qn5m19bj2kh6dnw4xc0000gn/T/opencode/kitchen-cfo-g2` → `a16885a` (detached) prunable
- Remoto: `origin https://github.com/gagonzalezro/kitchen-cfo.git`

**Workspace padre (NO es repo git con commits):**

- Path: `/Users/gustavoa/Downloads/CFO restaurant AI`, rama `main` sin commits (`No commits yet`), todo untracked. No usarlo como fuente de SHA.
- Contiene documentos fuera del historial de la app que SÍ entran en el contraste:
  - `Docs/ux-ui-profitlens-2026-09/IMPLEMENTATION-STATUS.md` (491 líneas, v1.0 2026-09-22)
  - `G2_STAGING_REPORT.md` (285 líneas, 2026-09-22, candidato `0fb01a7`)
  - `specs/003-ui-standardisation/plan.md` (367 líneas, 2026-06-17) — plan de gobernanza UI, sin migraciones, sin cálculos en React, verificado por B sólo como contexto.

**Plan consultado (specs/003-ui-standardisation/plan.md):** standardización brownfield, reutilizar shadcn/ui, sin mover cálculos a React, sin tocar pipeline/guards/schema/migraciones; verificación `npm run lint / npm test / npm run build / npm run check:tables` + checks manuales 375px. B no ejecutó ninguno (tarea de C/D con SHA congelado).

## 2. Qué comprobé / qué cambié

**Comprobé (sólo lectura + `git`/`rg`/`ls`/`wc`, sin escribir en BD ni desplegar):**

1. AGENTS.md (48 líneas), plan 003, rama/HEAD/status/worktrees.
2. Los tres pilares + posteriores:
   - `Docs/ux-ui-profitlens-2026-09/IMPLEMENTATION-STATUS.md` (outer)
   - `docs/validation/2026-09-21-staging-readiness.md` (81 líneas) + su copia en `completion-pack/reference/previous-validation.md` (idénticas)
   - `docs/validation/completion-pack/{README,01-engineering,02-staging,03-e2e,04-providers,05-pilot,06-agent-handoff}` + `reference/{package-validation,schema-drift,sources}` + `fixtures/README` + `expected.json` + `templates/{staging.env.example,test-matrix.csv (62 casos),verification.sql,environment-inventory.md,grant-plan.csv}` + `MANIFEST.sha256`
   - `G2_STAGING_REPORT.md` (outer)
   - `docs/ux-ui-profitlens-2026-09/evidence/responsive-accessibility/responsive-accessibility-fix-run.md` + `git log --since 2026-09-21 --all` + `git show --stat` de `0fb01a7, c801838, 51534f4, a16885a, 16753de, 4f25bd3, 5246215, de1f4db` + `prisma/migrations` (15 entradas) + `middleware.ts` + `src/lib/dev-bypass.ts` + `playwright.{staging,g2smoke,validation}.config.ts` + `e2e/g2-smoke.staging.spec.ts` + `vercel.json` + claves (no valores) de `.env.vercel*` + `package.json` scripts + `prisma/schema.prisma` modelos + greps acotados (`FOUNDER_ADMIN|OWNER` en restaurants route, `{data,error}|idempotency` en email, `canWrite|pause` en bookings, `CRON_SECRET` en cron, `RESEND_WEBHOOK_SECRET|401|503` en inbound).
3. Recursos staging sólo por lectura documental (sin asumir independencia por nombre, sin consultas live a Neon/Vercel, sin abrir sesiones).
4. Backup/restore, migraciones, drift, bypass sólo por lectura de código/docs/historial.

**Cambié:** únicamente crear `docs/validation/closure/B-readiness.md` (este informe) y el directorio `docs/validation/closure/B-readiness/` (vacío, para artefactos propios si C/D lo requieren). Cero modificaciones a producto, tests, migraciones, config o documentos ajenos.

**Commits propios:** ninguno (trabajo de lectura/documentación; no hay nada que commitear salvo este informe cuando el integrador lo pida).

## 3. Comandos ejecutados y resultados (todos read-only)

Desde `/Users/gustavoa/Downloads/CFO restaurant AI/Code/kitchen-cfo` salvo indicación:

- `git branch --show-current` → `codex/g2-consolidation`; `git rev-parse HEAD` → `5246215…`; `git status --short --branch` → 7 modificados listados arriba; `git worktree list` → 3 entradas arriba.
- `git log --oneline --since="2026-09-21" --all | head -60` → cadena completa E01/E02/E05 (`5d0620e`), E04 (`6f89a37,01a09a7`), pre-E03/E03 (`c24fc74,646c636,de1f4db,7e83571,a3695e6`), merges staging (`0fb01a7`), E03+B1 (`c801838,51534f4`), consolidación G2 (`a16885a`), preview rebuild (`16753de`), Q19 D1/D2/D3 (`4f25bd3`), UI test (`5246215`). Ver §4 para qué resuelve cada uno según su propio mensaje (no re-validado por B).
- `git log --oneline 0fb01a7..HEAD` → `5246215, 16753de, 43e545c, a16885a, da26a8c, 4239236(Merge #7), 51534f4, c801838`. El candidato G2 (`0fb01a7`) NO incluye la consolidación posterior ni el UI test: desplegar `0fb01a7` como "actual" sería falso.
- `git ls-files | grep -i ux-ui` → sólo `docs/ux-ui-profitlens-2026-09/evidence/responsive-accessibility/*` (23 PNG + `responsive-accessibility-fix-run.md`). `IMPLEMENTATION-STATUS.md` NO está en `git ls-files` ni en `git log --all -- "*IMPLEMENTATION-STATUS*"` de la app: vive sólo en el workspace padre, fuera de versionado. Contradicción §5-C1.
- `git diff HEAD -- <2 tests>` → `responsive-shell.accessibility.test.tsx`: sustituye mock lucide por `PaletteProvider` + `ResizeObserver`/`scrollIntoView` shims + `renderShell`; `setup-components.ts`: +~20 iconos shell/nav. Cambio local de harness, no de producto.
- `ls prisma/migrations` → 14 migraciones + `migration_lock.toml`: `…_init, _yield_servings_decimal, _intelligence_layer, _report_actions_narrative_status, _what_if_strategy_lab, 20260910_chef_actions, 20260912_chains_modules_bookings, 20260912_bookings_public, 20260921_action_outcome_assessment, 20260921_module_entitlement_activation, 20260922_report_delivery_inbox, 20260922132134_invoice_verification_audit, 20260922205356_price_attribution_claim_fk, 20260923_schema_reconciliation, 20260924_price_attribution, 20260925_price_attribution_claim_fk_repair`.
- `cut -d= -f1 .env.vercel*` → sólo nombres de claves (valores nunca leídos ni pegados). Producción declara `DATABASE_URL/DIRECT_URL, NEON_AUTH_*, NARRATIVE_MODE, RESEND_API_KEY, NEXT_PUBLIC_APP_URL, VERCEL_AUTOMATION_BYPASS_SECRET…`; preview declara `VERCEL_AUTOMATION_BYPASS_SECRET, VERCEL_URL…`. No demuestra independencia ni valores correctos.
- `wc -l` tríada: IMPLEMENTATION-STATUS 491, staging-readiness 81, completion-pack README 56 / 01 116 / 02 124 / 03 80 / 04 101 / 05 45 / 06 30, G2 285. Total 1409 líneas dentro del budget.
- Greps: `restaurants/route.ts` → `role: "OWNER"` + comentario "E01: onboarding NEVER grants FOUNDER_ADMIN" (implementado estático); `delivery-service.ts` → `{data,error}` + `idempotencyKey` por destinatario (E04/P01 implementado estático); `reservation-service.ts:217` → "E02: new reservations need an active module, not just generic canWrite" + D02 gestión humana en pausa (implementado estático); `inbound/route.ts` → secreto 401 + 503 transitorio + 200 sólo durable (E04/P03 implementado estático); `route.ts:cron` → `CRON_SECRET` + log "not configured" (existe guard, falta valor en Prod según G2).
- `ls scripts/validation/` → `rehearse-migrations.sh, delivery-pg.sh, grant-audit-pg.sh, price-attribution-pg.sh, assert-preservation.sql, legacy-fixture.sql`. `ls e2e/*.spec.ts` → 10 specs incl. `g2-smoke.staging.spec.ts, responsive-accessibility.spec.ts`; NO existe `e2e-staging/` (el runner de staging del completion-pack aún no está creado; sólo plantilla `templates/playwright.staging.config.ts.txt`).
- `ls src/__tests__/services/` → 30 ficheros incl. `restaurant-signup-role, module-grant-route, grant-audit.pg, bookings-pause, delivery-service, delivery.pg, price-change-assessment, price-assessment-route, price-attribution.pg, price-evidence-route, purchase-verification-routes, staging-regressions` (existencia ≠ PASS por B; B no los ejecutó).
- `grep "^model " prisma/schema.prisma` → 30+ modelos incl. `PurchaseBatchVerificationAudit, PriceAttributionClaim, ReportDelivery/InboundEvent (vía 20260922), ReportRun, ModuleEntitlement/ModuleAccessEvent` (schema declara lo que E03+B1/E04 necesitan; migración real pendiente de verificación live §7).

## 4. Contraste: qué dice cada documento y qué lo matiza después (sin arrastrar bloqueos viejos)

**A. `Docs/ux-ui-profitlens-2026-09/IMPLEMENTATION-STATUS.md` (outer, v1.0 2026-09-22). Alcance: sólo UI fase 1.**

- Afirma 16/16 tickets UX-01..UX-16 Done, `npm run lint` 0 errores, `build` OK, `npm test` 547 passed/7 skipped (skips `delivery.pg` 3 + `grant-audit.pg` 4 por requerir PG real), `/dev/fixtures` 404 en prod, responsive por emulación 320/375/820/1440, Q01–Q17 mayormente 🖥️/📦, Q18 (offline) y Q19 (expiry) ❓, Q20 🖥️ en bookings/prep, 200% zoom/400% reflow pendientes, sin dispositivos reales, sin screen reader, sin user testing 3–5.
- Límites honestos que B conserva: todo 🖥️ es emulación Chromium + fixtures dev, no staging con Auth real; "Already compliant" UX-07..UX-15 es inspección de código + navegador local con bypass implícito, no matriz por roles/tenants; restaurant-switch "no leak" es `window.location.assign` + cookie HttpOnly por code review ("DB needed for live test"); session/offline/timeout son code review ("Neon Auth needed", "network sim needed").
- Posterior que lo actualiza parcialmente (no lo invalida): commit `5246215` + `responsive-accessibility-fix-run.md` (base `16753de`) aportan 23/23 Chromium 320/375/820/1440 en 5 rutas + capturas + fix-run para zoom/reflow (los 5 PNG modificados sin commit son esa iteración). Pero el propio fix-run dice: "not a physical-device test", "No Weekly Brief detail … was exercised", "Do not treat … as completion of Phase 1", "Manual review requested". Tests posteriores citan 590 passed (51534f4), no 547. Q18 sigue sin red, Q19 ahora tiene código D1/D2/D3 (`4f25bd3`: `auth-redirect.ts` gate puro + `SessionExpiredAlert` + draft tab-scoped + 10+4+9 tests) pero sin evidencia staging. Dispositivos reales, screen reader, user testing siguen pendientes.

**B. `docs/validation/2026-09-21-staging-readiness.md` (= `reference/previous-validation.md`). Alcance: freno explícito al piloto.**

- Decisión: **not approved for a live pilot**. Base 490→506 tests, lint/build, 2 migraciones corregidas en PG desechable, preservación + drift vacío, 2 browser con `DEV_AUTH_BYPASS=true` (founder) + 1 concurrencia PG, 6 correcciones (migración assessment, PREP automation gate, intelligence/HQ automation guard, canonical null, validación price-change pura, persistencia determinista con `createMany(skipDuplicates)` + transacción, pipeline sigue non-fatal en control-loop).
- Bloqueos que B NO arrastra a ciegas pero tampoco da por cerrados en staging: price attribution "not an implemented production flow" (cierto el 21/09) → después implementado en código (`de1f4db,646c636,7e83571,c801838,51534f4,a16885a`); E01 self-grant, E02 pausa bookings, E04 entrega/webhook, E05 what-if/grant-matrix → después implementados en código (`5d0620e,01a09a7,cca0189`) con tests PG/rutas. Lo que sigue vigente del 21/09: sin staging URL/DB/Auth/venue/recipiente suministrados entonces; bypass deliberado en navegador local; sin email/OCR/webhook-replay/cron-retry/pausa-antes-de-job reales; sin journey import→brief→action→evaluación. Esos puntos sólo los puede cerrar la tanda 2 en staging, no los commits locales.

**C. `docs/validation/completion-pack/*` (2026-09-21, HEAD documental `04e66a2`). Alcance: manual de cierre, NO evidencia.**

- El propio README advierte: "sus plantillas y pruebas propuestas no son funcionalidades implementadas ni evidencia de staging", "Producción/staging: No inspeccionado ni desplegado por este paquete", 62 casos `NOT_RUN`, 9 issues precargados por inspección. `package-validation.md`: fixtures parseadas contra schemas actuales, markdown/enlaces OK, TS templates no ejecutados, sin migraciones/envíos/OCR/cron/piloto para producir el paquete. `sources.md`: tabla de símbolos-a-archivo + nota `cca0189` ya gatea what-if (validar, no reimplementar) y counts 506/lint/build anclados al registro previo.
- `01-engineering.md`: E01 (P0 self-grant FOUNDER_ADMIN), E02 (P1 pausa bookings `canWrite:true`), E03 (P1 price-change diseño completo con `PriceAttributionClaim` exclusiva, Decimal, idempotencia, 12 casos mínimos incl. 22→20×15kg=30.00), E04 (P0/P1 entrega `{data,error}`, idempotencia por destinatario, firma webhook, inbox, cron), E05 (P1 matriz accesos/fechas, `PATCH chef-actions` sin permiso específico, `validUntil`/gracia/DST, `cca0189`). Todo "pendiente de implementar y validar" salvo correcciones locales del registro anterior.
- Posterior en código (estático, pendiente staging): E01 → `src/app/api/restaurants/route.ts:119` crea `OWNER` + tests `restaurant-signup-role/module-grant-route/grant-audit.pg`; E02 → `reservation-service.ts:217` + `module-guard.ts` + `bookings-pause.test.ts`; E04 → `delivery-service.ts` + `ReportDelivery/InboundEvent` + `delivery.pg/invoiceInboundService` + webhook 401/503; E03 → `validators/price-change-assessment.ts` + `services/chef-actions/price-change-assessment-service.ts` + rutas `price-assessment/price-evidence` + `PriceAttributionClaim` + `price-attribution-review.tsx` + `invoice-verification-panel.tsx` + `PurchaseBatchVerificationAudit` + migraciones `20260924/20260925` + consolidación `a16885a` (locks `SELECT FOR UPDATE`, pinning `verificationEventId/evidenceRefs`, revoke/verify atómicos, `benefitCurrent`). B distingue: implementado en árbol + tests presentes ≠ PASS staging.
- `02-staging.md` + `03-e2e.md` + `04-providers.md` + `05-pilot.md` + `06-agent-handoff.md`: runbooks y prompts para C/D (ver §8). `fixtures/`: 2 CSV + 2 JSON facturas + 2 generate + `expected.json` (oráculo 3000 AUD ventas, 330/300 AUD compras, 30.00 precio, `attributableBenefit null` legacy, DCI/recoverable/no-acciones explícitamente NO fijados). `schema-drift.md`: reconciliación `20260923000000` probada en PG desechable (Target A diff residual sólo `QUEUED`, Target B diff vacío), G2 NO APROBADO entonces, apéndice QUEUED conservado a propósito (sin escritor, `ALTER TYPE ADD VALUE` fuera de tx). `verification.sql`: diagnósticos read-only + auditoría E01 (cada `FOUNDER_ADMIN` debe trazarse a provisioning, nunca bulk-demote) + grants sin evento = P0.

**D. `G2_STAGING_REPORT.md` (outer, 2026-09-22, SHA `0fb01a7`). Alcance: infraestructura + E03/B1, condicional.**

- Aprueba condicionalmente: despliegue `kitchen-cfo.vercel.app` Ready + proyecto `kitchen-cfo-staging`, rama Neon `preview/g2-staging` con 4 restaurantes/5 usuarios/grants, bypass `false`, narrativa `deterministic`, migraciones por `db push` + diff limpio, smoke (`/api/health` ok, JWKS 1 key, 401 sin auth, deliveries deshabilitados). E03/B1 "IMPLEMENTED & DEPLOYED" con ficheros/rutas/tests citados.
- Condiciones que B mantiene abiertas (no re-ejecutadas por B): (1) `CRON_SECRET` ausente en Production → cron 500 "Server misconfigured"; (2) bypass Vercel preview no funciona → Playwright no puede correr en preview; (3) `kitchen-cfo-staging.vercel.app` `MIDDLEWARE_INVOCATION_FAILED`; (4) "Run Full Playwright Suite" pendiente. Sin esa suite, G2 no es sign-off completo. Además `prisma db push` en rehearsal ≠ `migrate deploy` + `migrate status/diff --exit-code` sobre historial reconciliado; `db push` puede ocultar drift (§7).
- Posterior en código que el G2 no cubre: `a16885a` cambia semántica (locks, revoke con claims, pinning, repair migration) y `5246215` añade UI + `e2e/g2-smoke.staging.spec.ts` + `.auth/staging.json` commiteado. El SHA G2 ya no es el candidato actual.

## 5. Contradicciones documentales (para el integrador, no para editar ajenos)

- **C1. IMPLEMENTATION-STATUS fuera de git.** El task pide contrastar `Docs/ux-ui-profitlens-2026-09/IMPLEMENTATION-STATUS.md`; en la app no existe en disco versionado ni en `git log --all`. Sólo existe en el workspace padre sin commits. Riesgo: dos fuentes de verdad (outer vs app) y el integrador no puede citar SHA para esa doc. Acción: decidir ubicación canónica y versionarla o archivarla como referencia externa con hash/fecha.
- **C2. Conteos de tests incompatibles.** 547/7 (STATUS) vs 506/53 (21/09) vs 590 (51534f4) vs 23/23 Chromium (fix-run). Cada cifra es de distinto SHA/entorno/alcance (UI suite vs app suite vs E03+B1 vs a11y). Ninguna es "el" estado actual en `5246215` + 7 sin commit. Acción: C debe reportar un único `npm test` con SHA + entorno + log retenido.
- **C3. "Done/Already compliant" (STATUS) vs "NOT_RUN" (matriz §6) vs "CONDITIONALLY APPROVED" (G2).** STATUS habla de UI local; matriz habla de staging por rol/tenant; G2 habla de infra + E03/B1. No se contradicen si se respeta el alcance, pero leer "Done" como apto para piloto sería falso. Acción: mantener etiquetas separadas `LOCAL-PASS` vs `STAGING-NOT_RUN` (matriz §6 ya lo hace).
- **C4. Price attribution: "not implemented" (21/09) vs "IMPLEMENTED & DEPLOYED" (G2) vs diseño "propuesto, no existente" (01).** Las tres son ciertas en su fecha/SHA: 21/09 no había caller; G2 despliega `0fb01a7` con servicio/rutas/UI; `a16885a` cambia la semántica después del G2. Acción: D debe validar el árbol actual (`5246215`), no el SHA G2.
- **C5. Migraciones: "diff vacío" (G2 vía `db push`) vs "residuo QUEUED" (schema-drift) vs 3 migraciones nuevas post-G2.** `db push` + `diff` limpio no prueba `migrate deploy` desde historial. El residuo QUEUED es esperado en historial puro y vacío en DB tipo `db push`; las migraciones `20260924/20260925` + guards `a16885a` exigen re-ensayo. Acción: C ejecuta §8-MIG sin `db push` en staging con datos.
- **C6. URLs de staging múltiples y rancias.** `playwright.staging.config.ts` → `kitchen-9mjlztvj1-…`; `playwright.g2smoke.config.ts` → `kitchen-dr0xvry7x-…` + `storageState` absoluto en `/var/folders/.../staging-secrets/owner-state.json` (máquina-local, no portable); G2 → `kitchen-cfo.vercel.app` + `kitchen-cfo-staging-…` + `kitchen-cfo-staging.vercel.app` (roto). Ninguna es canónica hoy. Acción: inventario G0 debe fijar una sola `E2E_BASE_URL` + deployment ID + SHA.
- **C7. Bypass: "disabled" (G2) vs código bypass presente (correcto) vs `.auth/staging.json` commiteado (`5246215`, 4 líneas).** El código (`dev-bypass.ts`: bloquea si `VERCEL` o `NODE_ENV=production` sin `NEXT_PHASE=phase-production-build`) es defensa correcta; G2 afirma flags `false` sin log live adjunto en el repo; pero commitear `.auth/staging.json` viola "secretos fuera de Git" (02 §1, 06 formato) y expone sesión/impersonación. B no abrió el fichero (no mostrar sesiones). Acción: rotar lo expuesto, mover a `VALIDATION_EVIDENCE_DIR` fuera del repo, añadir a `.gitignore`, nunca commitear `e2e/.auth/*`.
- **C8. Restaurantes "independientes" por nombre.** G2 lista `restaurant-a/a1/a2/b` y membresías, pero 02 §4 y 03 §D exigen probar A/B como cadenas independientes + A1/A2 catálogo compartido/ledger separado + tampering + `verification.sql`. El nombre no prueba aislamiento. Acción: D ejecuta AUTH-06/PRICE-05/MOD-12 con conteos antes/después.
- **C9. Cron/proveedores "deshabilitados" vs schedule activo.** `vercel.json` mantiene `0 20 * * 0` (domingo 20:00 UTC = lunes 06:00 AEST/07:00 AEDT, no 06:00 local todo el año) y `CRON_SECRET` falta en Prod (G2) → endpoint 500. "Deshabilitado" por claves vacías no es lo mismo que schedule desactivado en proyecto staging durante setup (02 §2.4). Acción: C desactiva crons del proyecto staging hasta P05/JOB-05, luego una ejecución programada real observada.
- **C10. 200% zoom/400% reflow y Q19.** STATUS los lista pendientes; fix-run + 5 PNG sin commit + `4f25bd3` los avanzan localmente; pero fix-run pide revisión manual y excluye Weekly Brief con snapshot válido y dispositivo real. Acción: no darlos por cerrados; C/D los re-ejecutan según §8 con evidencia por ID.

## 6. Matriz única (estado a `5246215` + 7 sin commit; entorno indicado por fila)

Convención: `PASS` sólo con SHA+entorno+artefacto que demuestre el efecto (no basta skip/200/captura/build). `NOT_RUN` = pendiente tanda 2 aunque el código exista. `BLOCKED` = falta prerrequisito externo. `FAIL` = defecto reproducido. La columna SHA distingue dónde se vio cada cosa. Detalle operativo de 62 casos en `docs/validation/completion-pack/templates/test-matrix.csv` (todos `NOT_RUN` al empaquetar); aquí se consolidan por grupo para decisión G0–G6 sin ocultar que cada "all modules" exige evidencia por módulo.

| ID | Requisito | Riesgo | Estado | SHA / entorno | Evidencia (límite) | Resp. | Siguiente acción |
|---|---|---|---|---|---|---|---|
| UI-01..16 | Tickets UX-01..UX-16 fase 1 (shell, brief, listas, import, review, catálogo, intelligence, bookings, prep, modules/settings/HQ, auth/onboarding) | Medio: leer "Done" como apto piloto | PASS (local) / NOT_RUN (staging) | `5246215` + sin commit / Chromium emulación + fixtures dev | STATUS + fix-run 23/23 + capturas 5 rutas×4 viewports; sin dispositivo real, sin Weekly Brief con snapshot, revisión manual pedida | A-stab / C | C re-ejecuta `lint/test/build/check:tables` en SHA congelado y conserva logs; D repite Q01–Q17 con Auth real por rol |
| UI-Q18 | Offline explicado | Bajo | NOT_RUN | — / — | STATUS ❓; fix-run no lo cubre | D | Simulación red + matriz |
| UI-Q19 | Expiry → login + retorno + 401 con acción | Medio | NOT_RUN (código nuevo local) | `4f25bd3` / unit+component (10+4+9) citado en mensaje | `auth-redirect.ts`, `SessionExpiredAlert`, draft tab-scoped; sin evidencia staging | D | AUTH smoke + D1/D2/D3 en staging con sesiones reales |
| AUTH-01..08 | Matriz auth/tenant/grants, self-grant E01, tampering A/B, sucursal sin escalada | Alto (P0 comercial) | NOT_RUN (staging); implementado local | `5246215` incluye `5d0620e`+tests / estático | `restaurants/route.ts:119` OWNER + `module-grant-route/grant-audit.pg/restaurant-signup-role` presentes; sin sesiones reales | C (E01) / D | Cierra E01+atomicidad+idempotencia (01), luego D AUTH-01..08 con 5 sesiones reales + `verification.sql` |
| MIG-01..03 | Snapshot/restore probado, historial reconciliado, preservación sin drift ni fuga | Alto (P0 datos) | NOT_RUN (staging); PASS (desechable local doc.) | `a16885a/c24fc74` / PG desechable | `schema-drift.md` Target A/B + `rehearse-migrations.sh`; staging `_prisma_migrations`/restore nunca observados por B | C | §8-MIG: `migrate status`, snapshot+restore en otra base, `deploy`, `diff --exit-code`, conteos/hashes |
| MIG-04 | Sin grants implícitos por flags | Medio | NOT_RUN | — / staging | Sin evidencia | C/D | Verificar tras grants explícitos |
| MOD-01..12 | Estados por módulo (activo/no-contratado/pausa/susp/gracia/expiry/flag-off), PREP sin generación, bookings pausa E02, intelligence/HQ, what-if `cca0189`, A1/A2 | Alto | NOT_RUN (staging); implementado local | `5246215` incluye `5d0620e,cca0189` / estático | `decideModuleAccess`, `reservation-service:217`, `chef-actions PATCH` pendiente decisión E05; tests `bookings-pause/module-enforcement` presentes | C (E02/E05) / D | Decision-log D02 + matriz por módulo con owner/chef/público/sin-sesión |
| FLOW-01..07 | Import W1→brief→acción→W2→evaluación legacy null→replay/concurrente sin duplicados | Alto | NOT_RUN | fixtures existen / staging | `fixtures/*` + `expected.json` + specs bypass locales; journey completo con Auth real nunca visto por B | D | §8-FLOW con catálogo Validation + conteos + inmutabilidad W1 |
| FIN-01..04 | Legacy V1/V2.0/V2.1, null canónico≠0, WoW suprimido <3 días, degraded sin fabricar | Alto | NOT_RUN (staging); implementado local | `c062881,15813ef` / unit | `report-honesty/reportSnapshot` presentes; render staging pendiente | D | Matriz FIN en web/chef/PDF/email/Q&A |
| PRICE-01..11 | Atribución 22→20×15kg=30.00, replay, colisión concurrente, cross-tenant 403/404, inválidos, rollback, corrección append-only | Alto (P0 doble-beneficio) | NOT_RUN (staging); implementado+PG local doc. | `a16885a,51534f4,de1f4db` / PG desechable+unit | `price-attribution.pg 10/10`, route tests, `g2-smoke.spec` temporal; G2 SHA obsoleto | D (tras C) | §8-PRICE con evidencia verificada + `PriceAttributionClaim` + `benefitCurrent` |
| PROVIDER-01..03 | Email real por destinatario, `{data,error}`/cero-dest/429/retry sin duplicar | Alto | NOT_RUN (real); implementado local | `01a09a7` / dobles+PG | `delivery-service` idempotente + `delivery.pg`; sin buzones/IDs reales | C (P01) / D | Buzones autorizados + IDs proveedor + conciliación |
| PROVIDER-04..08 | Inbound firma cerrada, venue correcto, replay/reexport/dedupe, transitorio durable | Alto (P0 duplicados) | NOT_RUN (real); implementado local | `01a09a7` / unit | Webhook 401/503 + inbox; sin Resend real | C (P03) / D | Dominio inbound + webhook + 3 casos dedupe + caída transitoria |
| OCR-01..02 | 3–5 facturas reales + >3 páginas/mala calidad, tabla verdad humana | Alto | NOT_RUN | — / — | JSON sintéticos ≠ OCR; provider/modelo por restaurante sin verificar live | D | Facturas autorizadas + comparación campo a campo |
| JOB-01..05 | Cron secreto, semana local/DST, concurrencia, pausa-antes-de-ejecución, schedule real | Alto | BLOCKED (config) + NOT_RUN | G2 `0fb01a7` / prod 500 | `CRON_SECRET` ausente Prod, schedule UTC vs Australia abierto, sin run programado observado | C/D | Fijar secreto/schedule, invocación manual aislada, luego 1 schedule real |
| PILOT-01..03 | Un venue, 2 ciclos, G6 antes de 3–5 | Medio | NOT_RUN | `pilot-log.csv` sólo cabecera / — | Sin venue/owner/destinatarios | Gus+owner | Tras G1–G4, dry-run `sendEmail:false`, acta por ciclo |
| OPS-BACKUP | Restore probado + Auth recuperable | Alto | NOT_RUN | — / — | G2 trae rollback procedimental, no evidencia de restore | C | `pg_dump custom` + `pg_restore` en otra base + snapshot/branch proveedor |
| OPS-DRIFT | `migrate status` + `diff --exit-code` vacío (salvo QUEUED documentado) | Alto | NOT_RUN (staging) | `a16885a` / local | Rehearsals locales PASS; staging pendiente | C | Sin `db push/migrate dev/reset` en staging con datos |
| OPS-BYPASS | Ambos bypass `false` en deployment efectivo + defensa `dev-bypass.ts` | Alto | NOT_RUN (live) | G2 afirma `false` / código | `dev-bypass.ts` bloquea en `VERCEL`/prod; sin consulta live por B; `.auth/staging.json` commiteado agrava | C | Verificar env deployment + redeploy + 401 sin sesión + rotar sesión expuesta |

Notas de lectura: "implementado local" = símbolo/ruta/test existe en `5246215` (B lo vio por `rg/ls/grep`), no que B lo ejecutara. "probado localmente" = el mensaje de commit o doc cita tests/PG/bypass con logs en `/tmp/...` (no durables, no retenidos en repo). "validado en staging" = sólo G2 smoke parcial en `0fb01a7` (health/JWKS/401) + condiciones pendientes; todo lo demás es NOT_RUN para tanda 2.

## 7. Recursos staging disponibles (identificadores no secretos; independencia NO asumida)

Todo lo siguiente es **documentado en G2 o en ficheros**, no verificado live por B (B no consulta Neon/Vercel, no abre sesiones, no muestra secretos). C debe re-verificar cada identificador contra consola + `environment-inventory.md` antes de G2.

- **Deployments (múltiples, sin canónico):** `kitchen-cfo.vercel.app` (alias `kitchen-wy2h6jgiq-…`, ID `dpl_DjrqRkS6sSb4NZXMy7NfsL44acYK`, SHA `0fb01a7`, Vercel Auth deshabilitado según G2); proyecto `kitchen-cfo-staging` (`prj_THJoEBs9ApWVYFtLcd3qGIPFgMJK`), preview `kitchen-cfo-staging-57ochz9bw-…`, prod `kitchen-cfo-staging.vercel.app` (G2: `MIDDLEWARE_INVOCATION_FAILED`); `playwright.staging.config.ts:3` apunta a `kitchen-9mjlztvj1-…`; `playwright.g2smoke.config.ts:11` apunta a `kitchen-dr0xvry7x-…` (no portable por `storageState` absoluto). Fijar uno solo en G0 con deployment ID + SHA.
- **Base de datos:** Neon proyecto `lingering-salad-17856880`, rama `preview/g2-staging` (`br-proud-feather-a7mogipy`), compute `ep-fragrant-boat-a7f8phb8.ap-southeast-2.aws.neon.tech`, DB `neondb` (G2: sólo sintética). Comparar IDs con producción (quién/cómo), inspeccionar `_prisma_migrations` (`migration_name,checksum,finished_at,rolled_back_at`), confirmar región/endpoint. Nombre distinto ≠ aislamiento.
- **Auth:** Neon Auth habilitado, base URL `https://ep-fragrant-boat-a7f8phb8.neonauth.ap-southeast-2.aws.neon.tech/neondb/auth` (G2), JWKS 1 key Ed25519 (smoke). 5 identidades documentadas con User IDs (founder `035885db-…`, owner-a `723ae5cd-…`, chef-a `879d458c-…`, owner-b `258b3393-…`, nomember `687ef17b-…`) + `User` puente + `UserRestaurant` (Founder `FOUNDER_ADMIN`×4, Owner A `OWNER`×3, Chef A `CHEF`×4 incl. B, Owner B `OWNER`×B). Re-crear por Auth real, no insertar en schema `neon_auth`; auditar cada `FOUNDER_ADMIN` con `verification.sql` (INTERNAL vs ONBOARDING).
- **Restaurantes:** `restaurant-a` (Brand, chain `Restaurant A Chain`), `restaurant-a1` (Surry Hills), `restaurant-a2` (Bondi) bajo mismo chain, `restaurant-b` independiente. Grants `MANUAL_GRANT` 4 módulos×4 restaurantes + `ModuleAccessEvent` + `RestaurantModuleSetting enabled:true` + 18 flags (G2). Para aislamiento real: A/B cadenas independientes + A1/A2 ledger separado + tampering (03 §D).
- **Proveedores/cron:** `NARRATIVE_MODE=deterministic`, `ANTHROPIC/RESEND/TWILIO` vacíos (G2); `CRON_SECRET` sólo en Preview, falta en Prod (G2) → cron 500; `vercel.json` schedule `0 20 * * 0`; `VERCEL_AUTOMATION_BYPASS_SECRET` configurado pero "not working for preview" (G2). Nada de esto prueba envío/OCR/cron reales.
- **Evidencia de bypass deshabilitado:** G2 afirma `DEV_AUTH_BYPASS=false` + `NEXT_PUBLIC_DEV_AUTH_BYPASS=false`; código `src/lib/dev-bypass.ts` bloquea en `VERCEL`/`NODE_ENV=production`; `src/lib/route-guards.ts:70` y `tenant.ts:91` honran bypass sólo local. Pendiente: confirmar en deployment efectivo + redeploy + 401 sin sesión (02 §6).
- **Evidencia backup/restore:** inexistente en repo (sólo procedimiento rollback en G2 + runbook 02 §3C). Pendiente `pg_dump custom` + `pg_restore --no-owner --no-privileges --exit-on-error` en otra base + conteos/hashes + snapshot/branch proveedor (Auth administra su schema; `public` solo no basta).
- **Evidencia migraciones/drift:** local PASS (schema-drift Target A/B, `a16885a` empty-DB deploy + E03 upgrade rehearsals, `51534f4` rehearsal PASS) pero staging pendiente: `migrate status`, reconciliación baseline si hubo `db push`, `migrate deploy`, `migrate diff --from-url … --to-schema-datamodel prisma/schema.prisma --exit-code` (Prisma 6), `verification.sql` antes/después. Prohibido `db push/migrate dev/migrate reset` en staging con datos.
- **Cron:** habilitado pero sin secreto Prod; sin ejecución programada observada; semana/DST y pausa-antes-de-job pendientes (04 P05, JOB-04/05).

## 8. Comandos y casos para C y D (qué escribe datos y qué fixtures necesita)

**Reglas transversales:** trabajar en worktree aislado desde SHA acordado (no `reset/clean/stash` del checkout ajeno); `VALIDATION_EVIDENCE_DIR` privado fuera del repo (`umask 077`); secretos sólo desde gestor (`STAGING_DATABASE_URL/DIRECT_URL, E2E_BASE_URL, CRON_SECRET…`), nunca en logs/docs/chat; cada PASS con SHA+entorno+fecha+procedimiento+esperado/observado+artefacto (`evidence-register.csv/issues.csv/decision-log.md`); skip/mock/200 sin efecto ≠ PASS; no usar `e2e/setup/auth.setup.ts` ni `.auth/staging.json` commiteado; no `db push/dev/reset` en staging con datos.

**C — staging e infra (02 + parte 01/04). Escribe: snapshot/restore, migraciones, grants/settings, invocación cron manual aislada.**

```bash
cd '/Users/gustavoa/Downloads/CFO restaurant AI/Code/kitchen-cfo'
git status --short; git diff --check; git diff --stat; git rev-parse HEAD
npm run lint; npm test; npm run build  # en SHA congelado, retener logs fuera del repo
scripts/validation/rehearse-migrations.sh
VALIDATION_PG_PORT=55439 RUN_BROWSER_VALIDATION=1 scripts/validation/rehearse-migrations.sh
DATABASE_URL="$STAGING_DATABASE_URL" DIRECT_URL="$STAGING_DIRECT_URL" npx prisma migrate status
# psql staging (sólo lectura): SELECT current_database(), current_user; + _prisma_migrations + templates/verification.sql con -v restaurant_a=… -v restaurant_b=…
umask 077; mkdir -p "$VALIDATION_EVIDENCE_DIR"
pg_dump --dbname="$STAGING_DIRECT_URL" --format=custom --no-owner --file="$VALIDATION_EVIDENCE_DIR/staging-before.dump"
pg_restore --no-owner --no-privileges --exit-on-error --dbname="$RECOVERY_DIRECT_URL" "$VALIDATION_EVIDENCE_DIR/staging-before.dump"
DATABASE_URL="$STAGING_DATABASE_URL" DIRECT_URL="$STAGING_DIRECT_URL" npx prisma migrate deploy
DATABASE_URL="$STAGING_DATABASE_URL" DIRECT_URL="$STAGING_DIRECT_URL" npx prisma migrate status
DATABASE_URL="$STAGING_DATABASE_URL" DIRECT_URL="$STAGING_DIRECT_URL" npx prisma migrate diff --from-url "$STAGING_DIRECT_URL" --to-schema-datamodel prisma/schema.prisma --exit-code
```

Casos C: MIG-01..04, OPS-BACKUP/DRIFT/BYPASS, AUTH-05/grant-plan (un grant `PILOT` por módulo según `grant-plan.csv`, comprobar `ModuleAccessEvent` aunque HTTP 201), E01/E02/E05 restantes + E04/P01/P03 en código (sin proveedores reales), JOB-01/02 manual aislado (con secreto válido, venues controlados, inspeccionar `results[]`, conservar `weekStart/weekEnd`). Fixtures: ninguno con datos cliente; para conteos usar `verification.sql` + `assert-preservation.sql`.

**D — E2E y proveedores/piloto (03+04+05). Escribe: catálogo, imports, reportes, acciones, evaluaciones, emails/inbound/OCR/cron, pilot-log.**

Setup sesiones (5 `storageState` fuera de Git, vía `codegen` real, no fundador para probar owner/chef):

```bash
umask 077; mkdir -p "$VALIDATION_EVIDENCE_DIR/auth"
npx playwright codegen "$E2E_BASE_URL/auth/sign-in" --save-storage="$VALIDATION_EVIDENCE_DIR/auth/owner-a.json"
# repetir owner-b, chef-a, nomember, operador interno
npx playwright test --config playwright.staging.config.ts  # config copiada de templates/playwright.staging.config.ts.txt a playwright.staging.config.ts + specs en e2e-staging/ (no existe aún), sin webServer, sin tests que escriben directo a PG
curl --fail-with-body --silent --show-error -H "Authorization: Bearer $CRON_SECRET" "$E2E_BASE_URL/api/cron/weekly-reports"
```

Recorrido D (03 §B–F, usa `fixtures/` + `expected.json` + `test-matrix.csv`): crear `Validation Supplier` + `Validation Chicken` (KG, yield 100, 20 AUD/kg) + receta `Validation Chicken Plate` (0.1 kg, yieldServings 1, POS `VAL-CHICKEN` factor 1); importar `sales-week-1.csv` (`POST /api/sales/upload` multipart `file`); importar `invoice-week-1.json` (`POST /api/purchases/upload` multipart `file` JSON — CSV no soportado); verificar matching/normalización/coverage + `SalesLineRecipe`; C1–C8 (W1 7d/150u/3000 AUD/15kg/330 AUD → generate `sendEmail:false` → `/reports/{id}`+`/chef/{id}` DCI/null → PATCH `DONE` → W2 3000/15kg/300 AUD sin mutar W1 → evaluación legacy null → replay/concurrente → PRICE-01..11 tras E03 con 30.00 + reservas); MOD por estado (activo/no-contratado/pausa/susp/gracia/expiry/flag-off) incl. MOD-08/09 bookings, MOD-07 PREP, MOD-10/11 intelligence/what-if, MOD-12 A1/A2; FIN-01..04 (V1/V2.0/V2.1, null≠0, WoW, degraded); PROVIDER/OCR/JOB (buzón+facturas autorizadas, IDs proveedor, replay, >3 páginas, cron DST, pausa-antes-de-job); PILOT dry-run + `pilot-log.csv` + actas G3–G6. Qué escribe: cada import/generate/PATCH/grant/email/inbound/cron/OCR-scan. Etiquetar seeds sintéticos como tales; no alterar detectores para pasar; no llamar E2E puro a casos con inyección.

## 9. Información o accesos que faltan (lista única, sin pedir secretos en chat)

1. Inventario G0 completo (`environment-inventory.md` 32 campos): Run ID, operador/revisor, SHA/rama final + diff archivado, proyecto/deployment ID/hostname staging + proyecto prod (sólo IDs), Neon proyecto/branch/endpoint/región + comparación aislamiento (quién/cómo), Auth endpoint/callbacks, bypass `false` comprobado, cadenas A/B + A1/A2, 5 identidades + provisioning E01, Resend proyecto/referencia + dominios envío/recepción + webhook ID/evento + secreto (sí/no), buzones + autorización (quién/fecha/alcance), facturas reales (IDs/ubicación privada/titular/autorización), OCR provider/model/endpoint + base GST/créditos, cron secreto/schedule/ventana, `VALIDATION_EVIDENCE_DIR`, backup/recovery destino, contacto incidentes, retención/borrado, venue piloto. Responsable: Gus/operador. Gate: G0.
2. Accesos por mecanismo seguro (gestor, nunca chat): Neon/Vercel/DNS/Resend consoles, `STAGING_*_URL`, `E2E_BASE_URL`, `CRON_SECRET`, Auth test passwords/magic-links, `VERCEL_AUTOMATION_BYPASS` operativo. Prerrequisito: G0 firmado, secretos fuera de Git.
3. SHA candidato congelado que incluya `a16885a+4f25bd3+5246215` + 7 sin commit revisados e integrados en rama validación (no desplegar `0fb01a7` ni `7002a95` como actuales). Responsable: integrador + A-stab. Gate: G1/G2.
4. URL canónica + deployment ID + release SHA (una sola `E2E_BASE_URL`), Vercel Auth/bypass resueltos, `MIDDLEWARE_INVOCATION_FAILED` diagnosticado, `CRON_SECRET` en Prod o schedule desactivado documentado. Gate: G2.
5. `_prisma_migrations` + checksums + baseline decision (si `db push` histórico → `resolve --applied` + `deploy`), destino recovery vacío, `verification.sql` adaptado. Gate: G2.
6. Decisiones abiertas en `decision-log.md`: permiso price-review (OWNER vs admin, CHEF no auto-aprueba), neteo encarecimientos, créditos/descuentos/GST, corrección append-only, gestión reservas existentes en pausa (D02), what-if `cca0189` scope, `validUntil` fin-de-día Australia + timezone cron, intake compartido sin `FINANCIAL_CORE`. Gate: G1.
7. Buzones/dominio envío+recepción verificados DNS, 3–5 facturas reales autorizadas + tabla verdad humana, endpoint OCR alcanzable desde Vercel (no `127.0.0.1:11434`), modelo hardcoded verificado en `purchase-invoice-scan.ts`. Gate: G4.
8. Venue piloto + owner/chef + destinatarios/horario + baseline operativo + política retención/permisos. Gate: G5.
9. Limpieza `.auth/staging.json` commiteado: rotar sesión, ignorar `e2e/.auth/*`, mover a evidencia privada. Gate: inmediato (seguridad).

## 10. Bloqueos reales priorizados (no arrastrar lo ya resuelto en código)

1. **P0 — G2 incompleto (infra + suite).** Sin URL canónica, sin restore probado, sin drift live, sin suite Playwright con Auth real, con 3 issues G2 abiertos. Nada posterior lo cierra. Desbloquea: §8-C + §9.1–5.
2. **P0 — E01/E04 atomicidad e idempotencia en staging.** Código existe, pero grant-sin-evento, replay-duplicado y `{data,error}`/cero-dest/retry sólo valen con `verification.sql` + doble-envío + firma ausente en staging. Desbloquea: C + D AUTH/PROVIDER.
3. **P0 — PRICE doble-atribución y validez versionada.** `a16885a` endurece (locks, pinning, revoke con claims), pero 30.00 + exclusividad + cross-tenant + rollback sólo valen en staging con líneas verificadas y concurrencia real. Desbloquea: D PRICE-01..11.
4. **P1 — Bookings pausa y matriz accesos/fechas.** E02/D02 + `PATCH chef-actions` + `validUntil`/DST + what-if pendientes de matriz por módulo/rol/estado. Desbloquea: C(E02/E05)+D MOD.
5. **P1 — Proveedores/cron reales.** Sin buzones/facturas/OCR/cron-schedule observados; `CRON_SECRET` Prod ausente; semana UTC vs Australia abierta. Desbloquea: §9.7 + D PROVIDER/OCR/JOB.
6. **P1 — Q18/Q19/dispositivos/Brief con snapshot.** Q19 tiene código sin staging; Q18/offline, dispositivos reales, screen reader, user testing, Weekly Brief detalle siguen NOT_RUN. Desbloquea: D + revisión manual pedida por fix-run.

## 11. Defectos / riesgos con reproducción, impacto y archivos (estáticos, para C/D reproducir en staging)

- **D-SEC01. Sesión commiteada.** `e2e/g2-smoke...` + `.auth/staging.json` en `5246215` (4 líneas añadidas). Impacto: impersonación si el token sigue válido; viola 02 §1. Archivos: `.auth/staging.json`, `playwright.g2smoke.config.ts:14` (ruta absoluta máquina-local). Reproducción: `git show HEAD --stat` + `git ls-files | grep ^.auth`. Acción §9.9.
- **D-G201. `CRON_SECRET` Prod ausente.** G2 §smoke: cron 500 "Server misconfigured". Impacto: sin retry/entrega programada; G2 condicional. Archivos: `src/app/api/cron/weekly-reports/route.ts:41-43`, `vercel.json`, `.env.vercel.production` (clave presente, valor no leído por B). Reproducción D: `curl` con/sin secreto en staging aislado (JOB-01/02).
- **D-G202. Preview bypass roto + staging prod middleware roto.** G2 §§Known Issues. Impacto: suite no ejecutable en preview; prod staging inaccesible. Reproducción: `GET` preview con `x-vercel-protection-bypass` + `GET https://kitchen-cfo-staging.vercel.app` (capturar `MIDDLEWARE_INVOCATION_FAILED`).
- **D-MIG01. Historial incompleto + QUEUED.** `schema-drift.md` + `20260923000000` + guards `a16885a`. Impacto: `deploy` desde cero ≠ `db push`; `resolve --applied` mal usado oculta drift. Reproducción C: §8-MIG en desechable + staging (nunca `db push` con datos).
- **R-UI01. Emulación ≠ dispositivo.** STATUS + fix-run lo declaran. Impacto: 320/375/820/1440 y zoom/reflow pueden diferir en Safari iOS/Chrome Android/iPad. Archivos: `responsive-accessibility-fix-run.md`, 5 PNG sin commit. Acción: dispositivos reales + revisión manual.
- **R-FIN01. Legacy/null/WoW/degraded.** Código (`c062881`) + tests presentes, staging pendiente. Impacto: mostrar 0 o alias en vez de null, o WoW con <3 días, fabrica ahorro. Acción: D FIN-01..04 en todos los consumidores (web/chef/PDF/email/Q&A).

## 12. Entrega y límites

- Informe: `docs/validation/closure/B-readiness.md` (este fichero). Directorio propio `docs/validation/closure/B-readiness/` creado vacío para futuros artefactos B (ninguno aún). Ningún otro fichero tocado; `git status` debe seguir mostrando sólo los 7 previos ajenos.
- B no ejecutó `npm test/lint/build`, Playwright, `rehearse-migrations.sh`, `prisma migrate/diff`, `pg_dump/restore`, `curl` cron, ni consultas a staging: todos quedan como comandos preparados (§8) con prerrequisitos (§9).
- Evidencia usada: revisión estática + `git log/show/ls-files/diff` + documentos citados con versión/SHA. Un skip, HTTP 200, captura o build no se presenta como flujo completo en ningún PASS de §6.
- No se muestran secretos, cookies ni sesiones (nombres de claves y User IDs documentados en G2 se citan como identificadores no secretos; `.auth/staging.json` y `.env*` valores nunca abiertos).
- No se despliega a producción ni se envían mensajes reales. Escrituras futuras sólo en staging desechable/recuperable autorizado.

---

*Fin B-readiness. Integrador: versionar este informe con el SHA final cuando los 7 sin commit se resuelvan, y entregar §8–§9 a C/D por fase (06-agent-handoff prompts 4–5) sin reabrir bloqueos ya resueltos en código salvo su validación staging pendiente.*
