# Deriva de esquema — inventario exacto y reconciliación (pre-E03)

Fecha: 2026-09-21. Rama: `codex/staging-validation`. Migración: `20260923000000_schema_reconciliation`.
Evidencia bruta: `/tmp/profitlens-staging-validation/schema-drift-raw.txt` (diff pre-reconciliación
contra BD construida solo con historial).

## Origen conocido

Varias funcionalidades se desplegaron históricamente con `db push` sin migración:
`git log -S` sobre `prisma/schema.prisma` los atribuye a commits de funcionalidad
(`preplist`, `mobile invoice upload`, `files uploading`, `new rules`, `gui system polished`,
`testing`). El historial de migraciones nunca los capturó. Esto NO es deriva de staging
desconocida: es historial incompleto. Por eso la reconciliación es una migración nueva
e idempotente, nunca edición del historial.

## Inventario (diff `migrate deploy` completo → `schema.prisma`)

| # | Objeto | Origen (feature) | Consumidores en código | Tratamiento |
| --- | --- | --- | --- | --- |
| 1 | Tablas `IngredientPack`, `RecipeSubRecipe` (+ índices/FKs) | packs de proveedor, sub-recetas | purchases, recipes, engine | `CREATE TABLE IF NOT EXISTS` + índices/FKs guardadas |
| 2 | Tablas `ReportRun`, `FeatureFlag`, `RestaurantFeatureFlag` (+ enum `RunStatus`) | observabilidad de runs, flags por restaurante | pipeline, cron, feature-flags, admin UI | idem |
| 3 | Tablas `PrepItem`, `PrepTask` (+ enums `PrepItemType`, `PrepFeedback`, `PrepTaskStatus`) | `preplist` | prep-service, PREP UI | idem |
| 4 | `Restaurant.parentId` + índice + FK `SET NULL` | `testing` (sucursales) | restaurants route, tenant, recipes/_cost | `ADD COLUMN IF NOT EXISTS` + índice/FK guardadas |
| 5 | `Restaurant.scanProvider/ollamaVisionModel/ollamaBaseUrl/onboardingState` | `mobile invoice upload` | scan routes, inbound-service, admin scan-config | idem (columnas) |
| 6 | `WeeklyReport.snapshotJson` | `new rules` | pipeline, snapshots, what-if, repository | idem |
| 7 | `PurchaseBatch.fileHash/unmatchedLines` + índice única | `files uploading` | uploads, inbound-service (dedupe), reprocess | idem |
| 8 | `SalesBatch.fileHash` + índice única | ventas/import | sales upload/manual (dedupe) | idem |
| 9 | `PosItem.category/foodCostAud/foodCostPct/isActive` | `gui system polished` + `new rules` | import, pos-items, parse-file | idem |
| 10 | Índices en `DisputeLog`, `PosItemRecipe`, `PurchaseLine`, `RecipeIngredient`, `ReportFeedback`, `SalesLineRecipe` | varios | joins del motor/reportes | `CREATE INDEX IF NOT EXISTS` |
| 11 | 7 FKs `restaurantId` con `ON DELETE CASCADE` en historial vs `RESTRICT` en schema (`BookingSettings`, `CapacitySlot`, `ChefAction`, `Guest`, `ModuleEntitlement`, `Reservation`, `ReservationEvent`) | migraciones 20260910/20260912 | todas las rutas por restaurante | swap guardado a RESTRICT (D14). Comportamiento: borrar un restaurante con ledger falla en vez de borrar en cascada (ADR-0003) |
| 12 | `ReportStatus.QUEUED` | declarado en schema (`8330c7c new rules`), **cero consumidores** (grep: solo la declaración) | ninguno | EXCLUIDO a propósito: lo añade su feature-migration cuando llegue el primer escritor (ver § QUEUED) |

## Verificaciones ejecutadas (PG desechable, sin tocar la BD de la app)

- Target A (historial puro → `migrate deploy` con la reconciliación): aplica limpio; `migrate diff --exit-code` residual = SOLO `ReportStatus.QUEUED` (punto 12, explicado).
- Target B (staging-like: `db push` + `migrate resolve --applied` de las 11 históricas + `deploy`): la reconciliación es no-op; `migrate diff` = **vacío**.
- Target B con datos (Restaurant/Supplier/PurchaseBatch/WeeklyReport/ModuleEntitlement/ReportDelivery + `fileHash=abc`): conteos y valores idénticos antes/después (`1/1/1/1/1/abc`), diff vacío.

## Runbook de staging (G2, pendiente de ejecución real)

1. Snapshot/restore probado según 02-staging §3.
2. `npx prisma migrate status` + inspección de `_prisma_migrations`.
3. Si el historial está incompleto frente a una BD construida con `db push`: `migrate resolve --applied` por cada migración ya reflejada (verificar checksums, nunca editar archivos aplicados), luego `migrate deploy` (incluye la reconciliación), luego `migrate diff --exit-code` debe quedar vacío salvo decisión explícita.
4. Ejecutar `verification.sql` (auditoría FOUNDER_ADMIN + grants sin evento) antes de altas.

## Estado G2

NO APROBADO: la reconciliación está probada en clusters desechables, pero staging real
(bd independiente, Auth, restore, membresías) sigue pendiente según 02-staging. Este
documento no aprueba G2; lo desbloquea técnicamente.

## Apéndice — residuo `ReportStatus.QUEUED` (decisión conservar, no reconciliar)

- Origen: el valor `QUEUED` del enum `ReportStatus` se declaró en el schema en el commit
  `8330c7c new rules`, pero ninguna migración lo creó (`ALTER TYPE ... ADD VALUE` nunca
  se escribió) y ningún código lo produce ni lo lee — `grep QUEUED` en `src` y `prisma`
  solo devuelve la declaración del schema (verificado 2026-09-21).
- Diferencia respecto al schema canónico: una BD construida SOLO con el historial
  (`migrate deploy` desde cero) carece de este valor del enum; una BD construida con
  `db push` (staging/producción) lo tiene. Por eso el informe honesto es:
  - historial puro + reconciliación → diff residual de UNA línea (`QUEUED`), explicado aquí;
  - BD tipo staging (`db push` + baseline + reconciliación) → diff vacío real.
  Describir la instalación desde cero como "diff vacío" sería falso mientras exista
  este residuo.
- Decisión: CONSERVAR el residuo y NO reconciliarlo. Motivos: (1) `ALTER TYPE ADD VALUE`
  no puede ejecutarse dentro del bloque transaccional de una migración Prisma; (2) un
  valor de enum sin escritores no afecta a ningún comportamiento; (3) cuando llegue el
  primer escritor de `QUEUED`, su feature-migration añadirá el valor con su propio
  contexto y pruebas. La reconciliación que intentara cerrarlo con manipulación de
  catálogos (`pg_enum`) sería más riesgo que beneficio.
- Condición de cierre: este residuo desaparece del diff el día que una migración
  versionada cree el valor junto a su consumidor. Hasta entonces, G2 exige leer este
  apéndice, no un diff vacío a ciegas.
