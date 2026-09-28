# D-financial-e2e — Recorrido financiero completo (navegador real: BLOCKED; conciliación + PG real: PASS)

**Agente:** D-financial-e2e · **Fecha (UTC):** 2026-09-28
**Alcance autorizado:** recorrido import W1 → verificación → Weekly Brief → acción → import W2 → evaluación; conciliación de cifras; estados honestos; pantallas del recorrido; correcciones mínimas de UI/flujo financiero. Sin Auth, sin migraciones, sin proveedores.
**Modo:** revisión estática + unit tests con mocks + PostgreSQL real desechable + aritmética Decimal ejecutada. **Navegador con Auth real en staging: NOT_RUN / BLOCKED** (sin URL canónica, sin credenciales por mecanismo seguro, sin restaurantes exclusivos creados, operaciones de esquema/restauración de C en curso — ver §2 y §8). Ningún PASS de este informe se presenta como flujo completo en staging.

## 1. SHA y entorno exactos

**App repo (único repo git con historial):** `/Users/gustavoa/Downloads/CFO restaurant AI/Code/kitchen-cfo`
**Workspace padre:** `/Users/gustavoa/Downloads/CFO restaurant AI` (rama `main` sin commits; no es fuente de SHA).

| Pieza | Valor |
|---|---|
| Rama del checkout principal | `codex/g2-consolidation` |
| HEAD checkout principal (intacto, preservado) | `524621586fd5fbeae308207c71802054781a1300` ("ui test") |
| Estado checkout principal | 7 modificados ajenos intactos (5 PNG + 2 tests), más `docs/validation/closure/` untracked (informes A/B/FINAL + este informe). Sin reset/clean/stash. |
| SHA candidato ("SHA DE A") | `5632c78299ccf00c8d3ed6a9d1273d74e1f4b79a` (`test(stabilisation): converge responsive-shell jsdom harness`, padre `5246215`; 2 tests, +31/−18, cero producto). Fuente: `docs/validation/closure/A-stabilisation.md` §1. El placeholder `[PEGAR SHA DE A]` de mi brief se resuelve a este SHA. |
| Worktree propio D | `/var/folders/_8/22rl72qn5m19bj2kh6dnw4xc0000gn/T/opencode/kitchen-cfo-d-e2e`, creado `git worktree add <path> 5632c78` (detached) → rama `d-financial-e2e/fix`. `node_modules` por symlink del checkout principal (solo lectura efectiva). |
| Commit propio D | `db8ec7620b8cbd79f1dbd4c28685b9febe76ee99` — `fix(ui): revoke dialog dialog semantics, Escape close, focus management` (padre `5632c78`; 1 archivo, +29/−3). |
| Otros worktrees observados (no tocados) | `kitchen-cfo-stabilisation` → `80d0b71 [a-stabilisation/candidate]`; `kitchen-cfo-integration` → `8f7ef7f [closure/final]`; **`kitchen-cfo-c-auth` → `5632c78 [c-staging-auth/fix]` (apareció durante esta sesión: el agente C está activo; no interferí ni toqué staging).** |
| Toolchain D | node v25.9.0, npm 11.10.1, Prisma 6.19.3 (regenerado en worktree por `migrate deploy` del script PG), PostgreSQL desechable vía `initdb` local (destruido al salir). |
| Documentos leídos | `AGENTS.md` (48 líneas), `specs/003-ui-standardisation/plan.md` (367 líneas, solo contexto), `docs/validation/closure/B-readiness.md` (inventario y prerrequisitos), `docs/validation/closure/A-stabilisation.md` (SHA candidato), `docs/validation/closure/FINAL-STATUS.md` (decisión BLOQUEADO, desbloqueo finito §8). |

**Qué cambié:** únicamente (a) el fix de diálogo en el worktree propio (commit `db8ec76`, para el integrador) y (b) este informe en el checkout principal. Cero cambios a producto/tests ajenos, migraciones, Auth, proveedores, `IMPLEMENTATION-STATUS.md`, o staging.

## 2. Tarea 1 — SHA del deployment y ausencia de bypass

**Veredicto: NOT_RUN en vivo; PASS estático con un P0 heredado sin tocar.**

- **SHA del deployment: no confirmable por D.** Durante la sesión no existe inventario G0 firmado, hay al menos 4 URLs candidatas rancias (`playwright.staging.config.ts:3` → `kitchen-9mjlztvj1-…`; `playwright.g2smoke.config.ts:11` → `kitchen-dr0xvry7x-…` + `storageState` absoluto máquina-local no portable; G2 → `kitchen-cfo.vercel.app` alias `kitchen-wy2h6jgiq-…` ID `dpl_DjrqRkS6sSb4NZXMy7NfsL44acYK` SHA `0fb01a7` + `kitchen-cfo-staging-…` + `kitchen-cfo-staging.vercel.app` con `MIDDLEWARE_INVOCATION_FAILED`), y el SHA G2 (`0fb01a7`) es anterior a la consolidación `a16885a` + UI `5246215` + harness `5632c78`. Desplegar o citar `0fb01a7` como "actual" sería falso (B §4-D, FINAL I2). Prerrequisito concreto: C fija una sola `E2E_BASE_URL` + deployment ID + SHA (FINAL §8.3).
- **Ausencia de bypass, estático (código actual `5632c78`/`db8ec76`):**
  - `src/lib/dev-bypass.ts:13-30` — `isDevAuthBypass()` exige `DEV_AUTH_BYPASS=true` **y** bloquea si `process.env.VERCEL` o si `NODE_ENV=production` sin `NEXT_PHASE=phase-production-build`. Defensa correcta.
  - `middleware.ts:57-90` — páginas `/admin|/reports|/chef|/prep` pasan por `auth.middleware`; `/api/*` privado devuelve 401 JSON (no redirect) sin sesión.
  - `src/app/api/admin/purchases/batches/[id]/verify/route.ts:21-23` — verify exige `requireTenantRestaurantId()` + `requirePermission("settings:write")` + `requireModuleWrite(restaurantId, "FINANCIAL_CORE")`.
- **P0 heredado NO corregido por D (requiere coordinación):** `.auth/staging.json` sigue versionado desde `5246215` (`git ls-files | grep -E '^\.auth'` → 1 fichero; contenido nunca abierto ni impreso). `.gitignore:49-50` cubre `/playwright/.auth/` y `/e2e/.auth/` pero no `/.auth/`. Remediación preparada por A (§7.3): rotar sesión + `git rm --cached` + `/.auth/` en gitignore. D no la ejecuta sin el dueño de la sesión.

## 3. Tarea 2 — Recorrido semana 1 → verificación → Brief → acción → semana 2 → evaluación

**Veredicto: recorrido staging con Auth real NOT_RUN / BLOCKED. Recorrido equivalente demostrado en PostgreSQL real desechable + unit mocks (ver §4).**

- **No ejecutado en staging (ni en local con bypass) y por qué:** no hay restaurantes exclusivos de este agente creados, no hay catálogo `Validation Chicken`/`VAL-CHICKEN` sembrado en ningún entorno autorizado, no hay credenciales de prueba por mecanismo seguro, no hay `E2E_BASE_URL` canónica, y el worktree `c-staging-auth/fix` muestra a C operando sobre esquema/auth durante mi ventana (mi brief ordena esperar a C y no cambiar staging durante sus pruebas). Crear restaurantes/fixtures o importar CSV/JSON contra cualquier BD externa sin inventario G0 firmado violaría mis reglas. **No se escribió ninguna BD externa; no se abrió ninguna sesión; no se desplegó nada.**
- **Lo que sí demuestra el recorrido a nivel de datos y reglas (trazabilidad estática + ejecución local):**
  - Import ventas W1: `docs/validation/completion-pack/fixtures/sales-week-1.csv` (7 días, 150 u, 3000 AUD) → `POST /api/sales/upload` multipart `file` (ruta existente; specs `e2e/api-sales-upload.spec.ts`, bypass local).
  - Import compras W1: `fixtures/invoice-week-1.json` (15 kg @ 22 AUD/kg = 330 AUD, `VALIDATION-W1`) → `POST /api/purchases/upload` multipart JSON (CSV no soportado; ver `fixtures/README.md:3-4`).
  - Verificación: UI `src/components/admin/purchases/invoice-verification-panel.tsx` cableada en `src/app/admin/purchases/[id]/page.tsx:37,299,464` (A §6); API verify/revoke con snapshot de evidencia y guarda concurrente 409 (`verify/route.ts:42-80` + transacción `updateMany` condicional).
  - Weekly Brief: `GET /reports/{id}` (server component, `requireTenantRestaurantId`, 404 sin fuga) + `report-decision-brief.ts` + `report-context.ts`; generación con `sendEmail:false` en fixtures `generate-week-*.json`.
  - Acción: `PATCH` chef-action a `DONE` + `price-change-assessment-service.ts` (idempotencia + claims exclusivos en una transacción).
  - Semana 2: `invoice-week-2.json` (15 kg @ 20 = 300) sin mutar W1 (inmutabilidad §5).
  - Evaluación: legacy `attributableBenefit null`; replay/concurrente sin duplicados (PG §4).

## 4. Tarea 3 — Conciliación financiera (origen → métricas → atribuible)

Oráculo independiente: `docs/validation/completion-pack/fixtures/expected.json` (sintético, no resultado capturado).

| Magnitud | Origen | Cálculo (Decimal) | Esperado | Observado por D |
|---|---|---|---|---|
| Ventas W1/W2 | `sales-week-1/2.csv` (20×400×6 + 30×600) | suma | 7 días, 150 u, `3000.00` AUD | CSV leído; aritmética re-ejecutada en node: OK |
| Compras W1 | `invoice-week-1.json` 15 kg @ 22 | 15×22 | `330.00` AUD, ratio 330/3000 = `11.00`% | JSON leído; `Decimal(330).div(3000).mul(100).toFixed(2)` = `11.00`: OK |
| Compras W2 | `invoice-week-2.json` 15 kg @ 20 | 15×20 | `300.00` AUD, ratio `10.00`% | id. = `10.00`: OK |
| Caso precio | baseline 22 → current 20, eligible 15 kg | `(22−20)×15`, 2dp final, sin redondeos intermedios (`outcomeAssessment.ts:206-227,261-322`) | `30.00` AUD, 1 claim exclusivo | node `Decimal(22).minus(20).mul(15).toDecimalPlaces(2).toFixed(2)` = `30.00`: OK; unit `price-change-assessment.test.ts:117` 30 con 1 claim: PASS; **PG real `price-attribution.pg.test.ts:203` 30.00 con claim exclusivo: PASS (10/10, §6)** |
| Legacy | evaluación sin E03 | — | `attributableBenefitAud: null` | `expected.json:legacy`, `outcomeAssessment.ts:55,80,175`, PG `unverified batch yields null`: OK |

Límites honestos del oráculo (no fijan DCI, recoverable, varianza teórica ni nº de acciones — dependen de catálogo/mappings/cobertura/motor). Los ratios 11%/10% son compras/ventas, no COGS consumido ni ahorro neto (`fixtures/README.md:19`).

## 5. Tarea 4 — Estados y reglas (estático + tests ejecutados)

| Regla | Implementación (rango citado) | Evidencia D |
|---|---|---|
| Cero ≠ no disponible | `calculateWeeklyMetrics.ts:342-349` (baseline indisponible → `null`, nunca 0); `financial-semantics.ts:9-46` (null = unavailable); `report-kpi-grid.tsx:37-38` (`null/NaN` → `"n/a"`); `getTotalPurchaseExcessAud` fallback legacy | unit `report-honesty` 4/4 + `reportDecisionBrief` 2/2 PASS |
| DCI y degraded | `computeDCI.ts:28-73` (pesos 40/35/25; HIGH ≥85, MEDIUM ≥60); `buildConfidenceMap:78-121`; `calculateWeeklyMetrics.ts:280-285` (`degradedMode = INGREDIENT_INTELLIGENCE`); banner en `reports/[id]/page.tsx:141-153` + `ConfidenceBadge` | estático PASS; render staging NOT_RUN |
| Supresión WoW <3 días previos | `rules.ts:46` (`WOW_MIN_PRIOR_SALES_DAYS: 3`); `calculateWeeklyMetrics.ts:756-782` (sin baseline suficiente → `undefined` en las 3 WoW); UI `reports/[id]/page.tsx:126-135` + `report-kpi-grid.tsx:170-227` (copia "not available … fewer than 3 sales days") | estático PASS; staging NOT_RUN. Observación menor D-D02 §7 (la guarda UI mira 2 de las 3 WoW) |
| Fallo narrativa sin pérdida de métricas | `pipeline.ts:367-430` (narrativas non-fatal: `FAILED` + `narrativeError`, métricas ya persistidas intactas; `narrativeStatus` separado de `status`) | estático PASS; `report-honesty` PASS (emails/narrativa etiquetan estimate, nunca cash confirmado) |
| Inmutabilidad snapshots | `pipeline.ts:277-282` (snapshot solo en primera generación; en re-gen se preserva el original); `report-snapshot.ts:43-51` (versión 2, contrato 2.1, `capturedAt`, precios + engineInput serializado); re-gen usa precios del snapshot (`pipeline.ts:209-216`) | unit `reportSnapshot` 2/2 PASS (round-trip íntegro) |
| Replay y exclusión de evidencia usada | `price-change-assessment-service.ts:79-93` (hash), `:149-194` (idempotencia: mismo key+mismo hash → `deduped:true` sin filas; distinto hash → 409), `:364-379` (assessment + claims en 1 tx; `purchaseLineId @unique` → 409 cross-action/metodología); `schema.prisma:783,797` (`idempotencyKey` e `purchaseLineId` únicos) | **PG real 10/10**: replay idéntico sin filas nuevas, conflicto misma-key-distinta-evidencia 409, doble evaluación concurrente atribuye una vez, race de replays idénticos una vez, insuficiente concurrente una fila (§6). Nota: el test unitario de replay idéntico está comentado (`price-change-assessment.test.ts:141-144`, cubierto en PG) — laguna de mocks, no defecto de producto |
| Invalidación tras cambios en verificadas | `verification-service.ts:129-228` (no verificada / `INVALIDATED_AUTO` / `fileHash` cambiado / líneas añadidas-eliminadas-modificadas por snapshot `baseQuantity/baseUnitCost`); `autoInvalidateVerification:235-249`; revoke con claims conservados + re-verify nunca revalida | **PG real**: `revoke withdraws validity … no double attribution` + `SELECT FOR UPDATE serializa escritor concurrente` PASS; unit `purchase-verification-routes` 5/5 PASS |

## 6. Comandos ejecutados y resultados

Todos en worktrees aislados (principal intacto). Ninguno escribe en BD externa ni despliega.

1. `git branch --show-current / rev-parse HEAD / status / worktree list` (principal) → `codex/g2-consolidation`, `5246215`, 7 modificados ajenos, 4 worktrees (incl. `c-staging-auth` activo). `git log --oneline -3 5632c78` → candidato A confirmado.
2. `node -e Decimal…` (principal) → `savingPerUnit=2 benefit=30.00`, `w1pct=11.00 w2pct=10.00`. PASS.
3. `npx vitest run` 6 ficheros (worktree D, con fix `db8ec76`): `price-change-assessment` 11 + `report-honesty` 4 + `reportSnapshot` 2 + `purchase-verification-routes` 5 + `price-assessment-route` 5 + `price-evidence-route` 5 = **32/32 PASS** (~250 ms). Alcance: mocks, no PG, no navegador, no staging.
4. `bash scripts/validation/price-attribution-pg.sh` (worktree D; cluster desechable `initdb` puerto 55453, `prisma migrate deploy` completo incl. reconciliación + price attribution, destruido al salir) → **`price-attribution.pg.test.ts` 10/10 PASS** (2.27 s; incl. `SELECT FOR UPDATE serializa…` 1504 ms). Cubre §5 fila replay + 30.00 + cross-tenant 404 + null no verificado + revoke lifecycle. Log efímero en `/tmp/profitlens-price-pg.*` (no retenido en repo; `VALIDATION_EVIDENCE_DIR` queda para C/D-staging).
5. `npx eslint src/components/admin/purchases/invoice-verification-panel.tsx` (worktree D) → **0 errores, 0 warnings** tras el fix (antes: 1 warning `exhaustive-deps`, corregido).
6. `git diff --stat / add / commit` (worktree D) → `db8ec76` (1 fichero UI, +29/−3). No se commiteó nada en el checkout principal.
7. **No ejecutados (BLOCKED, con prerrequisito en §8):** `npm run lint/test/build` completos sobre `db8ec76` (A ya dio 617/18 + build PASS sobre `5632c78`; el fix es UI-only y el lint del fichero + 32 targeted están verdes, pero la suite completa sobre el SHA final la re-ejecuta el integrador), Playwright staging/g2smoke/validación, `migrate status/deploy/diff` en staging, `pg_dump/restore`, cron `curl`, consultas Neon/Vercel.

## 7. Tarea 5–6 — Pantallas del recorrido y defectos

### Cobertura real por pantalla (automatizado vs visual)

Base previa: `responsive-accessibility-fix-run.md` (base `16753de`): **23/23 casos Chromium automatizados** (overflow documento/body, un solo restaurant-switcher, contraste AA del skip-link 4.5:1, focus-trap + Escape + restauración en nav móvil/Quick switch) en 5 rutas × 4 viewports (320/375/820/1440). **Límites declarados por el propio fix-run:** emulación CSS, no dispositivo físico; **ningún Weekly Brief con snapshot válido ejercitado**; revisión manual pedida.

| Pantalla del recorrido D | Automatizado | Inspección visual D | Estado |
|---|---|---|---|
| `/admin/import` + `/admin/intake` (W1/W2) | 23/23 fix-run (overflow/switcher/foco nav) | capturas 5 rutas×4 viewports existen; `reflow-400-percent.png` **inválida** (duplica blob de 320px — A D2) | parcial; reflow pendiente regenerar |
| `/admin/purchases` + `/admin/purchases/[id]` (revisión + verificación) | lista cubierta por fix-run; **detalle `[id]` + panel verificación NO cubiertos** | estático D: tabla shadcn-only (`check:tables` A PASS); diálogo revoke con defecto D-D01 (corregido) | D-D01 fix `db8ec76` |
| `/reports/[id]` (Weekly Brief + DCI + WoW + Q&A + price review) | **no cubierta** por fix-run | estático D: `ConfidenceBadge` + `DegradedModeBanner` + `DataQualityPanel` + `ReportQaPanel(confidenceLevel)` + `price-attribution-review` (fieldset/legend/labels OK, `benefitCurrent` gatea render §37-43) | pendiente navegador real |
| Jefe/chef (`/chef/[id]`), PDF, emails | honesty unit PASS (nunca "waste confirmed"/"could recover up to") | staging NOT_RUN | pendiente |
| 200% zoom / 400% reflow, teclado completo, foco en diálogos, errores de red/formulario | solo nav/Quick switch automatizados | **NOT_RUN visual** | VoiceOver y dispositivo físico: **NOT_RUN** (sin hardware/sesión) |

### Defectos (reproducción, impacto, archivos)

- **D-D01. Diálogo revoke sin semántica ni teclado (corregido en `db8ec76`).** Reproducción: abrir `/admin/purchases/[id]` verificado → Revoke → el contenedor era `<div>` sin `role/aria-modal/labelledby`, sin Escape, foco no entraba al `textarea`, al cerrar no volvía al trigger (`invoice-verification-panel.tsx:447-476` pre-fix). Impacto: teclado/lector no perciben el diálogo; foco perdido. Fix mínimo (+29/−3): `role="dialog" aria-modal="true" aria-labelledby`, `aria-label` al textarea, `ref` al trigger, `useEffect` (foco al abrir, Escape cierra, restaura foco con copia de ref). Archivos: solo ese componente. Fuera de alcance tocado: nada (sin Auth/migraciones/proveedores). Verificación: eslint 0/0 + 32 targeted verdes. **Para el integrador: cherry-pick/merge de `db8ec76` (^`5632c78`).**
- **D-D02 (menor, no corregido — necesita dueño de dominio).** `reports/[id]/page.tsx:126` declara "WoW no disponible" si `wowSalesChangePct == null || wowFoodCostPtChange == null`, pero el motor produce **tres** WoW (`calculateWeeklyMetrics.ts:751-782`): falta `wowVarianceAudChange` (nulo también en degraded o sin varianzas). Caso: semana degraded con ventas previas suficientes mostraría ventas/food-cost WoW y ocultaría que la varianza WoW no existe, sin que el banner lo diga. Impacto: copia honesta pero incompleta. Propuesta (no aplicada): incluir `metrics.wowVarianceAudChange == null` en la condición o separar el mensaje por métrica. Dejo la decisión al integrador/dueño del brief.
- **Herederos confirmados sin tocar (para §8):** S1 `.auth/staging.json` versionado (P0 seguridad); reflow PNG inválida; URLs múltiples sin canónica; `CRON_SECRET` ausente en Prod (cron 500); G2 `0fb01a7` obsoleto como descripción del candidato; test unitario replay comentado (cubierto en PG).

## 8. Tarea 7 y pendientes externos (prerrequisito concreto, responsable)

Mi fix vive en `d-financial-e2e/fix` (`db8ec76`); **no cambié staging durante la ventana de C** (cero escrituras externas) y no toqué Auth/migraciones/proveedores.

| # | Pendiente | Prerrequisito concreto | Resp. | Gate |
|---|---|---|---|---|
| 1 | Seguridad S1 | rotar sesión expuesta + `git rm --cached .auth/staging.json` + `/.auth/` en gitignore, con el dueño de la sesión | integrador + dueño | G-seguridad |
| 2 | Integrar `db8ec76` + suite completa | `npm test/lint/build` sobre el SHA final (base `5632c78` + `db8ec76` + decisión S1) con logs retenidos | integrador | G-code/lint/build |
| 3 | G0 firmado | `environment-inventory.md` 32 campos + secretos por gestor (`STAGING_*_URL`, `E2E_BASE_URL` canónica + deployment ID + SHA, `CRON_SECRET`, credenciales prueba) | Gus/operador | G0 |
| 4 | C: esquema/restore | `migrate status` + snapshot + `pg_dump/restore` en otra base + `deploy` + `diff --exit-code` + bypass `false` + 401; crons staging desactivados durante setup | C | G-staging |
| 5 | D: restaurantes exclusivos + catálogo | restaurantes D aislados (cadenas independientes + sucursales ledger separado) + `Validation Supplier/Chicken` + receta 0.1 kg + mapping `VAL-CHICKEN`, etiquetados sintéticos | D + Gus | G-recorrido |
| 6 | D: journey navegador real | 5 `storageState` fuera de Git vía login real + matriz 62 casos (AUTH/MOD/FLOW/FIN/PRICE) + conciliación antes/después e inmutabilidad W1 | D | G-recorrido |
| 7 | Proveedores/cron reales | buzones+dominios DNS, 3–5 facturas autorizadas + verdad humana, OCR alcanzable, 1 cron programado observado | D + owner | G-proveedores |
| 8 | Evidencia UI | regenerar reflow, revisión manual fix-run, Brief con snapshot a 320/375/820/1440, VoiceOver/dispositivo o NOT_RUN declarado | D + dueño evidencia | G-evidencia |
| 9 | D-D02 | decisión del dueño del brief (condición WoW a 3 campos o mensaje por métrica) | integrador/dominio | — |

## 9. Nivel de evidencia alcanzado (sin sobrestimar)

- Revisión estática del recorrido + reglas: **sí** (rangos citados, SHA `5632c78`/`db8ec76`).
- Unit tests con mocks: **sí, 32/32** ejecutados por D sobre `db8ec76`.
- **PostgreSQL real: sí, 10/10** (`price-attribution.pg`, cluster desechable, `migrate deploy` completo) — cubre 30.00, replay, concurrencia, cross-tenant, null no verificado, revoke. `delivery.pg`/`grant-audit.pg` fuera del alcance D (C/proveedores).
- Navegador local con bypass: **no** (no aporta al recorrido con Auth real; no ejecutado).
- Staging con Auth real / proveedores reales: **no (BLOCKED)** — §2–§3, §8.
- Un skip/200/captura/build no se presenta como flujo completo en ningún PASS de este informe.

---

*Fin D-financial-e2e. Integrador: el único commit a integrar es `db8ec76` (worktree `/…/kitchen-cfo-d-e2e`, rama `d-financial-e2e/fix`, padre `5632c78`). Este informe se entrega sin seguimiento en `docs/validation/closure/D-financial-e2e.md` del checkout principal para su versionado.*
