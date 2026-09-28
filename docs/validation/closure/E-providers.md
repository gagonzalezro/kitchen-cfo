# E-providers — Fiabilidad operativa del Weekly Brief y entrada de facturas con proveedores

**Agente:** E-providers · **Fecha (UTC):** 2026-09-28
**Entrega:** `docs/validation/closure/E-providers.md` (sin seguimiento; el integrador decide su versionado)
**Alcance autorizado:** servicios de entrega, inbound, OCR y jobs. Sin Auth, sin migraciones, sin producción, sin mensajes reales.

## 0. Autorización de efectos externos

Los cuatro campos de la orden llegaron vacíos:

- SHA candidato validado: **[PEGAR SHA]** (vacío).
- Inventario staging: **[RUTA AL INVENTARIO]** (vacío; no existe `environment-inventory.md` firmado en el repo).
- Destinatarios y datos de prueba autorizados: **[COMPLETAR]** (vacío).
- Autorización de envíos reales: **[SÍ/NO Y ALCANCE]** (vacío).

**Consecuencia: cero envíos reales, cero webhooks reales, cero OCR contra proveedor real, cero invocaciones al cron de staging.** Todo lo ejecutado es revisión estática + unit tests con dobles + 1 render PDF local. La §7 deja los casos listos y una única solicitud concreta. Ningún cron recurrente fue activado.

## 1. SHA y entorno exactos

- Checkout principal: `/Users/gustavoa/Downloads/CFO restaurant AI/Code/kitchen-cfo`, rama `main`, HEAD `be9eeff` (merge #14 de `closure/final`). `git status` limpio antes y después (sólo este informe como archivo nuevo sin seguimiento).
- `be9eeff` = árbol `e716cad` (`closure/final`: `5632c78` + fixes C `d75fc67` + D `a4fa3b5` + informes) más 5 PNG de evidencia responsive (`Reports-List-*`, `reflow-400-percent`, `zoom-200-percent`). Lógica de producto idéntica a `e716cad`.
- El contexto inicial de la orden (`codex/g2-consolidation` @ `5246215` + 7 archivos sin commit) está **desactualizado**: esa rama ya fue consolidada e integrada en `main`.
- **G2:** el SHA `0fb01a7` (2026-09-22) es **obsoleto** como descripción del candidato — confirmación triple independiente (B §4, C §4, D §2, FINAL I2): la semántica posterior (`a16885a` locks/revoke/pinning, UI `5246215`, harness `5632c78`, fixes C/D) no está en `0fb01a7`. **G3: no aprobado** (FINAL-STATUS: BLOQUEADO, G-proveedores NOT_RUN).
- Worktree propio aislado: `/private/var/folders/_8/22rl72qn5m19bj2kh6dnw4xc0000gn/T/opencode/kitchen-cfo-e-providers`, rama `e-providers/fix`, base `be9eeff`. `node_modules` reutilizado por symlink desde el checkout principal (sin `prisma generate` adicional; los tests tocados no lo necesitan). Toolchain: node v25.9.0, npm 11.10.1 (heredados del entorno).
- No se usó `reset`, `clean` ni `stash`. No se tocó `IMPLEMENTATION-STATUS.md` (que además no existe en este repo). No se declaran fases completas.

## 2. Qué comprobé (sin efectos externos)

### 2.1 Revisión estática — ya correcto, sin cambios

- `src/services/email/delivery-service.ts:85-116` — P01 implementado: inspecciona `{data,error}`, falta de ID = transitorio `missing_id`, 429/cuota/5xx = transitorio, 4xx validación/auth = permanente, timeout = transitorio incierto. `:181-367` — ledger por destinatario (`ReportDelivery`, `idempotencyKey` estable `report:<id>:<canal>:<hash16>`), `SKIPPED_ACCEPTED` en reintento, cero destinatarios nunca SENT, `SENT` sólo con todos ACCEPTED, revalidación `assertAutomationAllowed`/`requireModuleWrite` antes del efecto, `retryPendingReportDeliveries` separado de regeneración (`:373-396`). El antiguo `sendReport.ts` fire-and-forget **ya no existe** (sólo `delivery-service.ts` en `src/services/email/`).
- `src/app/api/webhooks/resend/inbound/route.ts:119-157` — P03 implementado: fail-closed en producción sin secreto (500), firma Svix sobre raw body, 401 sin headers o firma inválida, Zod (400 permanente), dominio inbound verificado, inbox durable `InboundEvent` antes de procesar, replay/concurrencia por `eventId` único, transitorio → 503 durable (nunca 200 engañoso).
- `src/app/api/cron/weekly-reports/route.ts:41-51,64-111` — secreto con `timingSafeEqual`, 500 sin secreto / 401 con secreto erróneo sin crear `ReportRun`, semana **por restaurante** (`getPriorWeekDates(r.timezone…)`), GENERATED → sólo reintento de entrega, `Promise.allSettled` paralelo. `src/__tests__/domain/restaurant-week.test.ts:7-43` cubre semana local y borde DST (2026-10-05).
- `src/services/reports/pipeline.ts:448-470` — fallo parcial de entrega deja GENERATED + `FAILED_RETRYABLE`, nunca regenera ni reenvía al aceptado.
- `prisma/schema.prisma:1053-1092` — `ReportDelivery.idempotencyKey @unique`, `InboundEvent.eventId @unique`, `PurchaseBatch @@unique([restaurantId, fileHash])`.

### 2.2 Unit tests — ejecutados

- Dirigidos (worktree, tras el fix): `delivery-service` + `invoiceInboundService` + `purchaseInvoiceScan` + `sendInvoiceNotification` → **4 ficheros, 48/48 PASS**.
- Suite completa (worktree `91d55a3`): **67 ficheros passed / 3 skipped, 622 passed / 18 skipped**. Los 3 skips son los PG condicionados a `VALIDATION_PG_RUN=1` (`delivery.pg`, `grant-audit`, `price-attribution.pg`+lifecycle) — su skip **no** demuestra esos flujos. Delta exacto sobre el baseline FINAL (617/18): +5 tests nuevos, ningún test modificado a la baja.
- `npm run lint`: **0 errores**, 4 warnings pre-existentes (idénticos a FINAL §3).
- No se ejecutó PG desechable propio (la evidencia C/D de PG desechable se transfiere sin repetición: ningún fix integrado toca schema/migraciones/rutas-PG — OCR/inbound/email puros). No se tocó red externa: Resend/Anthropic/Ollama siempre con dobles o claves ausentes.

## 3. Defectos encontrados y corregidos (worktree, commit `91d55a3`)

### D-E01 (P0 dentro de OCR, bloqueante según 04 P04). Truncado silencioso de PDFs >3 páginas.
Reproducción: `createPurchaseInvoiceScanImages` pedía `getScreenshot({first: 3})` sin mirar el total — una factura de 4+ páginas ingresaba sólo las 3 primeras como si fuera completa.
Archivos: `src/services/llm/purchase-invoice-scan.ts` (constante exportada + guardia vía `getInfo().total`).
Fix: rechazo explícito con mensaje operativo ("…tiene N páginas; el escáner cubre como máximo 3. Divida la factura o ingrésela manualmente…"); si `getInfo` falla, se deja que el error del screenshot aflore. Test nuevo con `PDFParse` doblado (`total: 4`, `getScreenshot` no llamado) + el test real de 1 página sigue verde (cubre el paso de la guardia).

### D-E02 (P1). `sendInvoiceProcessedNotification` declaraba éxito sin ID y sin idempotencia.
Reproducción: `return { success: true, id: data?.id }` — `{data:{}, error:null}` devolvía `success:true` sin `id`; además no enviaba `Idempotency-Key`, así que un reintento del proveedor podía duplicar la notificación.
Archivos: `src/services/email/sendInvoiceNotification.ts`.
Fix: falta de ID = `{success:false, "no message id"}`; nuevo `opts.idempotencyKey` reenviado como opción del SDK. Fichero de tests nuevo (3 casos: accept+key, error devuelto, falta de ID).

### D-E03 (P1). Duplicado concurrente inbound creaba doble batch/notificación.
Reproducción: dos eventos con distinto `eventId` pero mismo contenido superan ambos el `findUnique(fileHash)` previo y chocan en el `create` — el `P2002` del `@@unique([restaurantId, fileHash])` subía como `error` genérico (doble actualización de precios en riesgo, notificación del perdedor posible).
Archivos: `src/services/inbound/invoice-inbound-service.ts`.
Fix: `P2002` → relectura del ganador → resultado `duplicate` con su `batchId`, **sin** notificación; notificación del éxito aislada en `try/catch` (secundaria: nunca convierte un batch persistido en error) con clave estable `inbound-invoice:<batchId>`. Tests: el caso de éxito ahora exige la clave; caso nuevo P2002 → `duplicate` + `notifySpy` no llamado.

### Observación sin cambio (para operador). Schedule del cron.
`vercel.json`: `0 20 * * 0` = domingo 20:00 UTC = lunes 06:00 AEST **pero 07:00 AEDT** (oct–abr). El comentario de `route.ts:4` ("every Monday at 6am AEST") es inexacto medio año. No se cambió el schedule ni el comentario: fijar la ventana local correcta y el/los horarios DST requiere decisión del operador con el inventario G0 (ver §7, JOB-05). Tampoco se activó ningún cron recurrente.

## 4. Casos listos para staging (pendientes sólo de autorización y accesos)

Ninguno ejecutado contra proveedor real. Precondición común: §7 firmada + deployment candidato congelado (URL canónica + deployment ID + SHA) + `CRON_SECRET` en staging + crons del proyecto desactivados durante el setup.

| ID | Caso | Estado | Prerrequisito concreto |
|---|---|---|---|
| PROVIDER-01 | Email al owner y al usuario de prueba; conciliación cifras/enlaces + desktop/móvil; ACCEPTED ≠ DELIVERED | LISTO (procedimiento 04 P02) | Buzones owner+chef autorizados; `RESEND_API_KEY/FROM/APP_URL` staging |
| PROVIDER-02 | Aceptación del proveedor y recepción en buzón por separado (IDs proveedor por destinatario) | LISTO | Proyecto Resend staging + dominios verificados |
| PROVIDER-03 | Fallo parcial (chef 4xx) y reintento sólo del fallido; owner sin duplicado; GENERATED→SENT | Cubierto en unit (parcial+retry); LISTO en real | Mismo que 01 + dirección chef inválida temporal |
| PROVIDER-04/05 | Timeout, 429 y 5xx controlados; clasificación transitorio/permanente; `nextRetryAt` | Cubierto en unit (timeout 5 ms, 429→accept 2.º intento); LISTO en real | Control de cuota/timeout del proyecto staging |
| PROVIDER-06 | Replay + concurrencia + idempotencia (mismo evento, doble worker, crash entre accept y ledger) | Cubierto en unit (replay dedupe, carrera por clave única, crash-recovery); LISTO en real | Consola Resend (replay) |
| PROVIDER-07 | Firma webhook ausente/inválida → 401/500 fail-closed, cero filas | Cubierto en unit (401 sin headers, 500 sin secreto en prod); LISTO en vivo | Secreto del endpoint en staging |
| PROVIDER-08 | Factura repetida (mismo bytes, reexport, mismo evento) y fallo transitorio (503→replay durable) | Cubierto en unit (dedupe evento, P2002 concurrente, 503 durable); LISTO en real | Buzón inbound + secreto |
| OCR-01/02 | 3–5 facturas autorizadas + 1 de >3 páginas/mala calidad; verdad humana campo a campo; scan ≠ commit; recovery tras timeout | LISTO (procedimiento 04 P04; guardia >3 págs. ya en código) | Facturas + titular + autorización + provider/modelo OCR por restaurante |
| JOB-01..05 | Cron: secreto ausente/erróneo sin efectos; semana local + DST; concurrencia; pausa-antes-de-ejecución; 1 schedule real observado | LISTO manual aislado + 1 programado (procedimiento 04 P05) | `CRON_SECRET`, venues controlados, ventana y forma de detener registradas |

## 5. Pruebas simuladas vs proveedor real y recepción efectiva

- **Simulado (evidencia en §2.2 + commit `91d55a3`):** clasificación `{data,error}`, parcial owner-OK/chef-KO, retry sólo fallido, 429→accept misma clave, timeout→`FAILED_TRANSIENT`, crash-recovery por clave, cero destinatarios nunca SENT, pausa-bloquea-auto/manual-permite, firma ausente (401) y ausente-en-prod (500), replay deduped, transitorio 503 durable, P2002→duplicate sin notificar, guardia >3 páginas, notificación missing-id→failure. Todo con dobles; **ningún `msg_*`/`evt_*` real**.
- **Proveedor real / recepción efectiva:** **0 envíos, 0 recepciones, 0 OCR reales, 0 ejecuciones de cron en staging.** IDs de proveedor capturados: ninguno. Filas escritas fuera de mocks: **0**. Contenido sensible incluido: ninguno.

## 6. Comandos ejecutados y resultados

En worktree `e-providers/fix` (symlink `node_modules`; worktree creado con `git worktree add … be9eeff`, rama nueva):

1. `npm test -- src/__tests__/services/delivery-service.test.ts src/__tests__/services/invoiceInboundService.test.ts src/__tests__/services/purchaseInvoiceScan.test.ts` (baseline pre-fix en `main`, 43/43) — referencia.
2. `npm test -- <los 4 ficheros §2.2>` → 4 passed, 48 passed.
3. `npm test` → 67 passed / 3 skipped ficheros; 622 passed / 18 skipped tests.
4. `npm run lint` → 0 errores, 4 warnings pre-existentes.
5. `npx eslint <6 ficheros tocados>` → limpio.
6. `git add <6 ficheros> && git commit` → `91d55a3` (ver §8). `git status` limpio después (el symlink `node_modules` está ignorado).

## 7. Pendientes externos — solicitud única concreta

Para ejecutar la §4 real se necesita, **en un solo paquete y por canal seguro (nunca chat/docs)**, con quién/fecha/alcance:

1. **Inventario G0 firmado** (`environment-inventory.md`, 32 campos): `E2E_BASE_URL` canónica + deployment ID + SHA del candidato, proyecto Neon/Branch/endpoint, endpoint Auth, `INBOUND_EMAIL_DOMAIN`, ventana de cron y forma de detenerlo — Responsable: Gus/operador.
2. **Proyecto Resend exclusivo de staging**: referencia de credencial, dominios de envío y de recepción verificados (registros DNS desde la consola, no copiados), webhook `email.received` + secreto del endpoint, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `NEXT_PUBLIC_APP_URL` apuntando a staging — Responsable: Gus/operador.
3. **Buzones de prueba autorizados** (owner + chef, titular + fecha + alcance de uso) y **autorización escrita para enviarles emails reales** del Weekly Brief durante la ventana acordada — Responsable: owner del venue.
4. **3–5 facturas reales autorizadas** (titular, ubicación privada fuera del repo, autorización) + **tabla de verdad humana** por factura (proveedor, fecha, referencia, líneas, cantidades, unidades, pack, precios, descuentos, GST, total, base GST) — Responsable: owner.
5. **OCR efectivo por restaurante** (`Restaurant.scanProvider`, modelo/endpoint, alcanzable desde Vercel) + **autorización de créditos/coste** — Responsable: operador.
6. **`CRON_SECRET` de staging** + confirmación de crons del proyecto **desactivados** hasta JOB-05 + ventana para **una** ejecución programada observada — Responsable: operador.
7. **5 `storageState` fuera de Git** vía login real (sin reutilizar `.auth/staging.json`, cuya rotación S1 sigue pendiente del dueño) — Responsable: D/operador.

Sin 1–7 no hay PROVIDER/OCR/JOB reales; esa es la única puerta, ya contemplada en FINAL §8.3–8.5.

## 8. Commits propios (para integración)

- `91d55a3` en rama `e-providers/fix` (worktree aislado, padre `be9eeff`): ``fix(providers): reject >3-page scans, idempotent invoice notifications, P2002 duplicate`` — 6 ficheros, +292/−59. Incluye 1 fichero nuevo de tests. **No mergeado; el checkout principal queda intacto** salvo este informe sin seguimiento. No se altera ningún test existente a la baja (sólo se refuerza una aserción con la clave de idempotencia y se añaden 5 casos).

## 9. Compromisos de la orden (verificación)

Decimal determinístico (totales inbound con `Decimal`), acceso vía Prisma, validación Zod en webhook/scan, independencia de módulos (revalidación `FINANCIAL_CORE` antes de cada efecto; intake compartido sin bloqueo por módulo — `route.ts`/`invoice-inbound-service.ts` no exigen `FINANCIAL_CORE`), sin secretos ni sesiones en el informe, sin `.env` escritos, sin despliegues, sin mensajes reales.
