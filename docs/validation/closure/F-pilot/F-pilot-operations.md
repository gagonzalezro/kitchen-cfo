# F-pilot-operations — Piloto supervisado preparado, NO realizado

**Agente:** F-pilot-operations · **Fecha (UTC):** 2026-09-28
**Entrega (alcance autorizado):** sólo documentación bajo
`Code/kitchen-cfo/docs/validation/closure/F-pilot/` (6 ficheros, §8).
Nota de ruta: el brief pedía el informe en `docs/validation/closure/<agente>.md`;
por la restricción "sólo documentación bajo `F-pilot/`" se entrega como
`F-pilot/F-pilot-operations.md` (este fichero). No se escribió nada fuera de `F-pilot/`.
**Piloto:** PREPARADO, NO INICIADO. No se contactó a ninguna persona, no se invitó a
ningún restaurante, no hay venue/fechas/datos, no se declara ningún ciclo realizado.

## 1. SHA y entornos exactos

| Pieza | Valor observado por F (2026-09-28) |
|---|---|
| Workspace padre | `/Users/gustavoa/Downloads/CFO restaurant AI`, rama `main` **sin commits** (`fatal: ambiguous argument 'HEAD'`), todo untracked. NO es fuente de SHA |
| App repo (único con historial) | `/Users/gustavoa/Downloads/CFO restaurant AI/Code/kitchen-cfo`, rama `main`, HEAD `be9eeffd5d9b8b1c04b8b5b56256e1fe833fea44` (Merge PR #14 `closure/final`) |
| Estado app repo | `git status --porcelain=v1` VACÍO (limpio). Los "7 archivos sin commit" del contexto inicial ya no existen como dirty: fueron integrados/archivados vía `closure/final` |
| Worktrees activos | principal `be9eeff [main]`; `kitchen-cfo-c-auth` → `6d7da5c [c-staging-auth/fix]`; `kitchen-cfo-d-e2e` → `db8ec76 [d-financial-e2e/fix]`; `kitchen-cfo-integration` → `e716cad [closure/final]`; `kitchen-cfo-stabilisation` → `80d0b71 [a-stabilisation/candidate]` |
| Plan 003 | `specs/003-ui-standardisation/plan.md`, 367 líneas (gobernanza UI brownfield; comandos `lint/test/build/check:tables`; sin migraciones ni cálculos en React). Sólo contexto: esta tarea no toca UI |
| Toolchain F | shell del workspace; sólo lectura + escritura docs en `F-pilot/`. Sin `node_modules`, sin PG, sin Playwright, sin staging |

**Discrepancia con el contexto inicial (verificada, no asumida):** el brief describía
`codex/g2-consolidation @ 5246215` + 7 archivos dirty + UI verificación integrada +
contradicciones STATUS vs staging. Eso fue cierto durante A/B/C/D (sus informes lo
confirman con ese HEAD), pero a fecha F el checkout principal es `main @ be9eeff`
(merge de `closure/final`: A-harness `5632c78` + fixes C `d75fc67`/`6d7da5c` y D
`a4fa3b5`/`db8ec76` + informes A/B/C/D/FINAL). El árbol incluye por tanto la UI de
verificación (`invoice-verification-panel.tsx` existe; cableado citado por D en
`src/app/admin/purchases/[id]/page.tsx:37,299,464`, no re-leído por F) y deja las
contradicciones documentadas en FINAL-STATUS §9 / B §5 (STATUS outer v1.0 2026-09-22
fuera de git, 491 líneas, UI-local 547/7; G2 `0fb01a7` condicional 2026-09-22;
candidato vigente 617/18 con decisión BLOQUEADO). F no modifica ni `IMPLEMENTATION-STATUS.md`
(no existe en git — confirmado `git ls-files | grep -i IMPLEMENTATION` vacío; sólo
existe en `Docs/` outer) ni declara fases completas.

## 2. Qué comprobé / qué cambié

**Comprobé (sólo lectura, sin código modificado, sin worktree nuevo):**
rama/HEAD/status/worktrees de ambos repos; plan 003; `FINAL-STATUS.md` (129 líneas);
`A-stabilisation.md` (85), `B-readiness.md` (233), `C-staging-auth.md` (108),
`D-financial-e2e.md` (136); completion-pack `01-engineering`, `02-staging`, `03-e2e`,
`04-providers`, `05-pilot` (45), `06-agent-handoff`; `fixtures/README` + `expected.json`;
`templates/` (`pilot-brief-en-AU.md` 16 líneas, `pilot-log.csv` cabecera,
`test-matrix.csv` cabecera 62 casos NOT_RUN, `verification.sql` read-only);
`G2_STAGING_REPORT.md` §1–§2 (deployment `0fb01a7`, `CRON_SECRET` ausente en Prod,
bypass preview roto, staging middleware roto); existencia de
`src/components/admin/purchases/invoice-verification-panel.tsx` por listado.

**Cambié:** únicamente los 6 ficheros de `F-pilot/` (§8). Cero cambios a producto,
tests, migraciones, Auth, proveedores, `IMPLEMENTATION-STATUS.md`, staging o ramas.
Sin reset/clean/stash; cambios ajenos inexistentes en el checkout actual (limpio).

## 3. Comandos ejecutados y resultados

Desde `/Users/gustavoa/Downloads/CFO restaurant AI` salvo indicación:

1. `git branch --show-current; git rev-parse HEAD; git status --porcelain=v1 | head; git log --oneline -5; git worktree list` (workspace padre) → `main`, `HEAD` desconocido (sin commits), todo `??` untracked, 1 worktree. Confirma: el padre no versiona nada.
2. `ls Code/kitchen-cfo` + `git -C Code/kitchen-cfo branch/show-current/rev-parse/status/log/worktree` → `main`, `be9eeff`, status vacío, log `be9eeff/2172d93/7e8c63c/34e7579/cbaeac0`, 5 worktrees (§1). Confirma discrepancia con contexto inicial.
3. Lecturas documentales listadas en §2 (todas PASS como lectura; ninguna usada como evidencia de ejecución).
4. `git -C Code/kitchen-cfo status --porcelain=v1` (re-confirmación) → vacío; `ls docs/validation/closure/` → A/B/C/D/FINAL + `B-readiness/` (sin `F-pilot/` previo); `git ls-files | grep -i IMPLEMENTATION` → vacío; `ls Docs/ux-ui-profitlens-2026-09/IMPLEMENTATION-STATUS.md` → existe outer (33 KB).
5. `head test-matrix.csv / verification.sql` + `ls src/components/admin/purchases/ templates/` → matriz 62 casos `NOT_RUN`, SQL read-only con `restaurant_a/b`, panel existe, plantillas presentes.
6. `read G2_STAGING_REPORT.md [1–70]` → deployment/IDs/flags citados en §4.
7. `mkdir -p docs/validation/closure/F-pilot` + 6 escrituras (§8). **No ejecutado (fuera de alcance/autorización):** `npm test/lint/build`, PG, Playwright, migraciones, `curl` cron, consultas Neon/Vercel, envíos.

## 4. Recorrido validado y sus limitaciones actuales (síntesis honesta)

**Recorrido de referencia (03-e2e §C1–C8):** import ventas W1 → import compras W1 →
verificación → generate `sendEmail:false` → brief `/reports/{id}` + `/chef/{id}` →
acción `DONE` → import W2 sin mutar W1 → evaluación legacy `null` → replay/concurrente
sin duplicados → price-review (E03) 30.00 con reservas.

**Qué está demostrado (por SHA/entorno, sin inflar):**

- Datos+reglas trazados (D §3–§5 sobre `5632c78`/`db8ec76`): rutas de upload/verify/
  generate/brief/acción, guards (`verify` exige tenant + `settings:write` +
  `FINANCIAL_CORE`), inmutabilidad snapshots, idempotencia + exclusividad
  (`purchaseLineId @unique`), `null`≠0, DCI/degraded, WoW<3d, narrativa non-fatal.
- PG desechable: C `migrate deploy` 16/16 + `status` + `diff --exit-code 0` +
  dump 126 658 bytes + restore con conteos idénticos; D `price-attribution.pg` 10/10
  (30.00, replay, concurrencia, cross-tenant 404, null no verificado, revoke) +
  32/32 unit dirigidos + Decimal re-ejecutado (30.00, 11.00%, 10.00%).
- Suite final (integrador sobre `closure/final` = A+C+D): 617 passed/18 skipped,
  lint 0 errores, `check:tables` PASS, build PASS con env desechable.
- Fix-run Chromium 23/23 (base `16753de`) con límites declarados (emulación, sin
  Weekly Brief con snapshot, revisión manual pedida).

**Qué sigue NOT_RUN/BLOCKED/FAIL (FINAL-STATUS §4 — vigente para el piloto):**
G-postgres-staging NOT_RUN; G-navegador NOT_RUN; G-staging-auth BLOCKED (sin URL
canónica, 4 candidatas rancias, bypass live sin comprobar); G-recorrido NOT_RUN
(journey con Auth real nunca observado); G-proveedores NOT_RUN (email/inbound/OCR/
cron reales no ejecutados); G-seguridad FAIL P0 (`.auth/staging.json` versionado);
G-evidencia-UI FAIL parcial (`reflow-400-percent.png` inválida; revoke corregido sin
render live; Weekly Brief sin snapshot ejercitado). G2 `0fb01a7` obsoleto como
descripción del candidato (semántica posterior `a16885a` + UI `5246215` + harness +
fixes). `delivery.pg`/`grant-audit.pg` fuera del alcance D. Consecuencia: el runbook
de F es ejecutable **sólo tras** el desbloqueo §8.1–8.7; hoy el piloto sigue BLOQUEADO.

## 5. Defectos relevantes para el piloto (reproducción, impacto, archivos)

- **S1/P0 seguridad (vigente).** `.auth/staging.json` versionado en `5246215`.
  Reproducción: `git ls-files | grep -E '^\.auth'` (C §3, D §2, A-D1). Impacto:
  posible sesión en historial; viola "secretos fuera de Git". Bloquea G-seguridad y
  con ello el piloto (§8.1 FINAL). F no lo toca (requiere rotación coordinada).
- **M1/P0 datos (acotado).** Historial-construido converge en desechable, pero falta
  demostrarlo en staging con datos (`migrate status`, baseline si hubo `db push`,
  `deploy`, `diff --exit-code`, restore probado). Archivos: `prisma/migrations/`
  (16), `prisma/schema.prisma`. Bloquea §8.3.
- **C1/P0 config.** `CRON_SECRET` ausente en Prod (cron 500); schedule UTC vs ventana
  Australia; sin run programado observado. Archivos: `src/app/api/cron/weekly-reports/route.ts`,
  `vercel.json`. Bloquea §8.3/§8.5.
- **E1/P0 despliegue.** Sin URL canónica (4 candidatas); bypass preview roto;
  `MIDDLEWARE_INVOCATION_FAILED`; `storageState` absoluto no portable. Archivos:
  `playwright.staging.config.ts:3`, `playwright.g2smoke.config.ts:11`, G2 §URLs.
  Bloquea §8.3. Prohibido probar otra versión como candidato.
- **P1 evidencia.** `reflow-400-percent.png` duplica blob de 320px (A-D2, md5
  `8afdf3a9…` vs HEAD `cbc0ddc1…`). Archivo:
  `docs/ux-ui-profitlens-2026-09/evidence/responsive-accessibility/reflow-400-percent.png`.
  Bloquea §8.6.
- **D-D02/menor.** `reports/[id]/page.tsx:126` evalúa 2 de 3 WoW (`wowVarianceAudChange`
  excluido; motor en `calculateWeeklyMetrics.ts:751-782`). Impacto: copia honesta pero
  incompleta en degraded. Requiere dueño del brief (§8.7); el runbook lo cita como
  limitación a verificar (§4 runbook).
- **D-MIG02/higiene.** `scripts/validation/rehearse-migrations.sh` obsoleto (fija
  `bf4f654`, 2 migraciones). Actualizar o archivar (§8.7).

## 6. Pendientes externos (prerrequisito concreto, responsable)

| # | Pendiente | Prerrequisito concreto | Responsable |
|---|---|---|---|
| 1 | Decisión S1 | rotar sesión + `git rm --cached .auth/staging.json` + `/.auth/` en gitignore, con dueño de sesión | integrador + dueño |
| 2 | PG restante + staging | `delivery.pg`/`grant-audit.pg` en desechable + todo el bloque PG en staging (`status`, snapshot+restore en otra base, `deploy`, `diff --exit-code`) | C + Gus (accesos) |
| 3 | Staging infra G0→G2 | 1 URL canónica + deployment ID + SHA final, bypass `false`, `CRON_SECRET`/schedule, diagnóstico middleware, crons desactivados en setup | C + Gus (consolas por gestor) |
| 4 | E2E Auth real | 5 `storageState` fuera de Git vía login real + matriz 62 casos + recorrido conciliado con inmutabilidad W1 | D |
| 5 | Proveedores reales | buzones/dominios DNS, 3–5 facturas autorizadas + verdad humana, OCR alcanzable, 1 cron programado observado | D + owner |
| 6 | Evidencia UI | regenerar reflow, revisión manual fix-run, Brief con snapshot 320/375/820/1440, VoiceOver/dispositivo o NOT_RUN declarado | D + dueño evidencia |
| 7 | D-D02 + higiene | decisión dueño del brief; actualizar/archivar `rehearse-migrations.sh` | dominio / integrador |
| 8 | Campos de Gus | `checklist-entrada-gus.md` §1–§6 firmados (restaurante, responsables, datos autorizados, destinatarios, fechas, aprobación de inicio) | **Gus** |
| 9 | Decisión continuar/corregir/detener y ampliación 3–5 | criterios en `criterios-*.md` §D (todo lo **[GUS]**); ampliación sólo tras G6 | **Gus** + integrador |

## 7. Nivel de evidencia de F (sin sobrestimar)

- Revisión estática/documental: sí (ficheros y rangos citados).
- Unit tests / PG / navegador / staging-Auth / proveedores ejecutados por F: **no**
  (no correspondían a F; se citan los de A/C/D/integrador con su SHA/entorno).
- Contacto con restaurantes o mensajes: **no** (ninguno).
- Un build/200/captura no se presenta como flujo completo en ningún punto de este informe.

## 8. Commits propios y ficheros entregados

**Commits propios:** ninguno (sólo documentación sin seguimiento en `F-pilot/`;
el integrador la versionará). **Ficheros (todos bajo `F-pilot/`):**

1. `runbook.md` — runbook ejecutable (§0–§8: entrada, alta/roles/config, importación+
   revisión, reconciliación primer brief, registro acciones, semana 2, datos
   insuficientes + fallos de entrega, acta por ciclo).
2. `registro-dos-ciclos.md` — definición de columnas e instrucciones de llenado.
3. `registro-dos-ciclos.csv` — plantilla vacía de 2 filas (cabecera extendida).
4. `criterios-continuar-corregir-detener.md` — C1–C8 / K1–K6 / S1–S6 + tabla **[GUS]**.
5. `guiones-onboarding-cierre.md` — onboarding + revisión ciclo 1 + cierre (en-AU,
   con acotaciones al operador; no enviados).
6. `F-pilot-operations.md` — este informe.

**Correspondencia con las tareas:** (1) recorrido+limitaciones §4; (2) runbook §8.1;
(3) registro §8.2–8.3; (4) criterios §8.4 incl. marcas **[GUS]**; (5) guiones §8.5,
no enviados; (6) checklist con campos de Gus §8.5/§6.8–6.9. $500/mes tratado en
registro + criterios + guiones siempre como hipótesis no validada.
