# A-stabilisation — Candidato técnico estable

**Agente:** A-stabilisation · **Fecha (UTC):** 2026-09-28
**Responsabilidad:** código y tests necesarios para estabilizar el candidato. No ejecutar proveedores ni modificar staging.

## 1. SHA y entorno exactos

- Workspace: `/Users/gustavoa/Downloads/CFO restaurant AI`
- Repo de app: `/Users/gustavoa/Downloads/CFO restaurant AI/Code/kitchen-cfo`
- Rama verificada: `codex/g2-consolidation`
- HEAD verificado (checkout original, intacto): `524621586fd5fbeae308207c71802054781a1300`
- Worktree aislado (sin alterar el checkout original): `/var/folders/_8/22rl72qn5m19bj2kh6dnw4xc0000gn/T/opencode/kitchen-cfo-stabilisation`
  - Creado como `git worktree add <path> 5246215` (detached), luego rama `a-stabilisation/candidate`.
  - `node_modules` reutilizado por symlink desde el checkout original (solo lectura efectiva; `prisma generate` regeneró el cliente v6.19.3 en esa copia, caché sin seguimiento, misma versión).
  - Sin `.env` copiado por diseño (el checkout original conserva sus archivos; no se leyó ni trasladó ningún secreto).
- Toolchain: node v25.9.0, npm 11.10.1.
- **SHA candidato para la siguiente tanda:** `5632c78299ccf00c8d3ed6a9d1273d74e1f4b79a`
  (rama `a-stabilisation/candidate`, padre `5246215`; contiene solo los 2 archivos de tests).

## 2. Qué comprobé / qué cambié

- Leídos `AGENTS.md` y `specs/003-ui-standardisation/plan.md` (gobernanza UI; comandos de verificación coincidentes con esta tarea).
- Confirmados rama, HEAD, `git status` (7 modificados) y worktrees (2 obsoletos ya inexistentes en disco → solo `git worktree prune` de metadatos).
- Revisado el diff de los 7 archivos sin commit (ver §3). Cambios de código copiados al worktree **solo mediante parche revisado** (`git diff -- <2 tests>`, `git apply --check` + `git apply`); el checkout original sigue con sus 7 modificados intactos.
- Cambios mínimos propios: únicamente el harness de tests (§4). Ningún cambio en `src/domain/`, servicios, rutas, Prisma, migraciones, auth o UI. No reimplementé verificación de facturas, atribución ni migraciones (verificación de presencia, §6).
- No toqué `IMPLEMENTATION-STATUS.md` (además, no existe en el repo) ni declaro fases completas.

## 3. Estado de los 7 archivos sin commit (checkout original)

| Archivo | Dictamen |
|---|---|
| `src/__tests__/components/brand/responsive-shell.accessibility.test.tsx` | **Terminado.** Envuelve renders en `PaletteProvider`, sustituye el mock global de `lucide-react` por stubs `ResizeObserver`/`scrollIntoView` para cmdk/jsdom. Integrado al candidato. |
| `src/__tests__/setup-components.ts` | **Terminado.** Amplía el mock compartido de `lucide-react` con el grafo de iconos del shell (Menu, X, Building2, Receipt, …). Integrado al candidato. |
| `…/Reports-List-320px.png`, `-375px`, `-820px`, `zoom-200-percent.png` | **Evidencia recapturada, dependiente de otra sesión.** Difieren por bytes del HEAD. Excluidas del candidato (binarios de evidencia, no código). |
| `…/reflow-400-percent.png` | **Evidencia incorrecta.** La copia en trabajo (md5 `8afdf3a9…`) es idéntica al blob HEAD de `Reports-List-320px.png` y distinta del blob HEAD de `reflow` (`cbc0ddc1…`): parece una sobreescritura con la captura de 320px. Excluida del candidato; ver defecto D2. |

No se sobrescribió nada del propietario: el checkout original conserva los 7 modificados; el candidato solo porta los 2 tests.

## 4. Comandos ejecutados y resultados (worktree, HEAD + parche de tests)

- `npm test` → **PASS.** `Test Files 66 passed | 3 skipped (69)`; `Tests 617 passed | 18 skipped (635)`. Los 3 archivos saltados son PG (`delivery`, `grant-audit`, `price-attribution` + lifecycle G2), condicionados a `VALIDATION_PG_RUN=1` — su skip **no** demuestra esos flujos. `responsive-shell.accessibility.test.tsx`: 4/4 en 657 ms.
- `npm run lint` → **PASS (0 errores, 4 warnings pre-existentes):** `e2e/setup-staging.setup.ts:1` (`expect` sin uso); `network-auth.test.tsx:40` (`e` sin uso); `reprocess/route.ts:24` (`autoInvalidateVerification` sin uso); `verification-service.ts:65` (`_computeBatchContentHash` sin uso). No los toqué (cambio mínimo; no bloquean).
- `npm run check:tables` → **PASS.** “only shadcn/ui table is used in app code”.
- `npm run build` (sin env) → **FALLA ambiental, no de código:** `Missing required config: cookies.secret` al colectar page data de `/api/admin/data-health` (`src/lib/auth.ts:32` lee `NEON_AUTH_COOKIE_SECRET`; sin `.env` no hay bypass). Esperable en un worktree aislado sin secretos.
- `npm run build` (con env **desechable**, inline, sin escribir archivos: `DEV_AUTH_BYPASS=true`, `DATABASE_URL/DIRECT_URL` a localhost inexistente, `NEON_AUTH_BASE_URL=http://localhost:3000/auth`, `NEON_AUTH_COOKIE_SECRET` dummy, `NARRATIVE_MODE=deterministic`) → **PASS.** `✓ Compiled successfully`, tabla de rutas completa, sin `Build error occurred`.
- Sondeo basal sin los fixes (worktree, archivos aparcados con `stash` y restaurados con `stash pop`): `npx vitest run src/__tests__/components/brand/responsive-shell.accessibility.test.tsx` sobre HEAD limpio **no terminó en 300 s** (timeout; proceso abortado). Con los fixes, el archivo pasa en <1 s dentro de la suite. No se ejecutó la suite completa basal (habría colgado igual); no hay cambios de código más allá del harness.

## 5. Defectos (reproducción, impacto, archivos)

- **D1. `.auth/staging.json` versionado.** Reproducción: `git ls-files | grep -E '^\.auth'` → `.auth/staging.json`; `git log --oneline -- .auth/staging.json` → `5246215 ui test`; tamaño 36 bytes / 3 líneas (contenido **no inspeccionado ni impreso**). `.gitignore:33-50` cubre `.env*`, `/playwright/.auth/` y `/e2e/.auth/` pero **no** `/.auth/`. Impacto: posible material de sesión/autenticación en historial Git. **No corregido**: sin reescritura de historial ni rotación sin coordinación. Remediación preparada para el integrador (ver §7).
- **D2. `reflow-400-percent.png` en trabajo duplica otra captura.** Reproducción: md5 copia-en-trabajo `8afdf3a9…` == blob HEAD de `Reports-List-320px.png` ≠ blob HEAD de `reflow` (`cbc0ddc1…`). Impacto: esa evidencia concreta es inválida; ningún impacto en código. Archivo: `docs/ux-ui-profitlens-2026-09/evidence/responsive-accessibility/reflow-400-percent.png`.
- **D3. Build exige secreto de cookies fuera de bypass.** Reproducción: build sin env → error citado en §4. Impacto: CI/entornos sin `NEON_AUTH_COOKIE_SECRET` (y sin bypass) no compilan. No es defecto de código; el build con env desechable pasa.
- **D4. Docs de cierre desactualizados respecto al HEAD.** `IMPLEMENTATION-STATUS.md` **no existe** en el repo (`git ls-files` vacío para ese nombre; tampoco en la raíz del workspace). `docs/validation/completion-pack/02-staging.md:15,36` cita SHAs antiguos (`04e66a2`, `bf4f654`, `7002a95`), distintos del HEAD actual `5246215`. Impacto: esos registros no describen el candidato actual; no se usaron como evidencia.

## 6. Presencia de verificación de facturas, atribución y migraciones (revisión estática, sin reimplementar)

- UI verificación: `src/components/admin/purchases/invoice-verification-panel.tsx` existe y está cableada en `src/app/admin/purchases/[id]/page.tsx:37,299,464`.
- API: `src/app/api/admin/purchases/batches/[id]/verify/route.ts` y `…/revoke/route.ts` presentes; `src/services/purchases/verification-service.ts` presente.
- Atribución: `src/services/chef-actions/price-change-assessment-service.ts` (claims `PriceAttributionClaim`), `src/components/reports/price-attribution-review.tsx`, tests unitarios + `price-attribution.pg.test.ts` (saltado en local).
- Migraciones: `prisma/migrations/` contiene `20260922132134_invoice_verification_audit`, `20260924000000_price_attribution`, `20260922205356_price_attribution_claim_fk` y `20260925000000_price_attribution_claim_fk_repair`; `prisma/schema.prisma:232,468,474,484` declara `PurchaseBatchVerificationAudit` y `verifiedAt/verifiedBy`.
- Cálculos con Decimal/Prisma/Zod: sin cambios propios en dominio; nada que re-auditar en este candidato.

## 7. Pendientes externos (bloqueos, no fallos de código)

1. **Tests PG reales** (`VALIDATION_PG_RUN=1`, scripts `scripts/validation/*-pg.sh`). Prerrequisito: clúster PostgreSQL desechable local. Yo ejecuté solo unit/jsdom (los PG quedaron en skip).
2. **Staging con Auth real y proveedores reales.** Prerrequisito: proyecto Neon/Vercel de staging autorizado con identidades de prueba. Fuera de mi responsabilidad; no desplegué ni envié mensajes.
3. **Decisión sobre `.auth/staging.json`.** Prerrequisito: coordinación con el integrador y el dueño de la sesión. Remediación preparada (**no ejecutada**):
   - `git rm --cached .auth/staging.json` (+ borrar copia local si contiene secreto real, tras confirmar),
   - añadir `/.auth/` a `.gitignore`,
   - evaluar rotación de la credencial expuesta con el dueño.
4. **Decisión sobre los 5 PNGs.** Prerrequisito: el dueño de la evidencia confirma qué recapturas conservar y regenera `reflow-400-percent.png` correctamente.
5. **E2E/navegador y smoke de staging.** Prerrequisito: entorno autorizado (Playwright `staging`/`g2smoke`). No ejecutados: un build/HTTP 200/captura no demuestra el flujo completo.

## 8. Commits propios

- `5632c78` — `test(stabilisation): converge responsive-shell jsdom harness` (rama `a-stabilisation/candidate`, padre `5246215`; 2 archivos, +31/−18). **Este es el commit candidato de código.**
- El presente informe se entrega como `docs/validation/closure/A-stabilisation.md` (commit docs separado en el worktree + copia sin seguimiento en el checkout original para el integrador).

## 9. Nivel de evidencia alcanzado (sin sobrestimar)

- Revisión estática: sí (diff de los 7, presencia E03/atribución/migraciones, `.gitignore`, metadatos de `.auth/staging.json` sin leer contenido).
- Unit tests + jsdom con mocks: sí, 617 passed.
- PostgreSQL real: **no** (18 tests en skip tras `VALIDATION_PG_RUN` ausente).
- Navegador local con bypass: **no**.
- Staging con Auth real / proveedores reales: **no**.
