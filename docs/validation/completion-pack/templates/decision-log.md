# Decisiones pendientes — propuestas, no acuerdos previos

Registrar fecha, responsable, decisión final y cambio de código/test para cada fila.

| ID | Decisión | Recomendación de este paquete | Estado |
| --- | --- | --- | --- |
| D01 | Quién puede conceder contratos | Administrador interno provisionado fuera del onboarding; ownership no concede esa capacidad | DECIDED 2026-09-21 |
| D02 | Bookings pausado y reservas existentes | Bloquear nuevas/automatizadas; permitir gestión humana de existentes con permiso; suspensión conserva solo lectura | DECIDED 2026-09-21 |
| D03 | Propiedad modular de What-if | FINANCIAL_CORE incorporado en cca0189; comprobar rutas e historial en staging | DECIDED 2026-09-21 (no duplicar guards; staging pendiente) |
| D04 | Quién aprueba price attribution | Owner/admin revisor; actor, fecha y evidencia; chef registra ejecución | PENDING |
| D05 | Unidad mínima de reserva de evidencia | Línea completa exclusiva inicialmente; parcial solo con ledger transaccional | PENDING |
| D06 | Precio ponderado y aumentos dentro del periodo | Baseline ponderado; netear cambios del mismo producto/periodo para evitar cherry-picking | PENDING |
| D07 | GST, flete, descuentos, créditos y packs | Base comparable documentada; excluir casos sin conciliación | PENDING |
| D08 | Fallo parcial de entrega y significado SENT | Seguimiento por destinatario; accepted no es delivered; retry no regenera reporte | PENDING |
| D09 | Intake compartido | No exigir FINANCIAL_CORE para importar; separar límites de intake y efectos de módulo | PENDING |
| D10 | Acciones en pausa/suspensión | Decisión explícita de operación/permiso, conservando historial y sin activar automatización | DECIDED 2026-09-21 |
| D11 | Corrección de una atribución ya aceptada | Append-only/sustitución auditable, total vigente no suma original y corrección | PENDING |
| D12 | Fechas de expiración/gracia/cron | Semántica por timezone del local y tests de borde | DECIDED 2026-09-21 |
| D13 | Criterio de expansión | Dos ciclos conciliados y cero P0/P1; revisar esfuerzo y utilidad real | PENDING |

## Registro de decisión

- ID: D01 — 2026-09-21 / Gus (vía agente, fase E01)
- Alternativas consideradas: (a) primer restaurante otorga FOUNDER_ADMIN, sucursales OWNER; (b) alta siempre OWNER.
- Decisión y motivo: (b). Owning a chain confiere cero capacidad comercial; evita self-grant por composición con `admin:all`. FOUNDER_ADMIN se provisiona fuera del onboarding (seed de operador) y se audita por IDs en staging.
- Impacto en datos/usuarios: filas FOUNDER_ADMIN existentes (incluido seed) se conservan; ninguna degradación automática.
- Implementación y test que la demuestra: `src/app/api/restaurants/route.ts:119`; `restaurant-signup-role.test.ts` (2); grant denegado a OWNER ya cubierto en `module-grant-route.test.ts`.
- Revisión de provisión 2026-09-21: únicos otorgantes de FOUNDER_ADMIN en el repo: (1) `POST /api/restaurants` — corregido a OWNER; (2) `prisma/seed.ts:42-50` — solo CLI (`npx prisma db seed`), nunca accesible al cliente; no ejecutar contra staging salvo identidad de operador auditada; (3) `src/lib/route-guards.ts:38` + `e2e/validation/modules.spec.ts:15` — harness local con `DEV_AUTH_BYPASS`, prohibido contra staging (ver 02-staging §6). Revisar membresías con `verification.sql` (auditoría FOUNDER_ADMIN + grants sin evento) antes de G2.

- ID: D02 — 2026-09-21 / Gus (vía agente, fase E02)
- Alternativas consideradas: (a) pausa bloquea toda transición; (b) staff gestiona, huésped/agente bloqueados.
- Decisión y motivo: (b). No dejar huéspedes sin atención; bloquear nuevas reservas y automatizaciones conforme a `module-policy.ts` (BOOKINGS.blockedWhilePaused).
- Impacto: `createReservation`/`publicCreateReservation` exigen `canCreateReservation`; `transitionReservation` con actor GUEST/AGENT exige automatización permitida; STAFF conserva gestión; ledger legible siempre.
- Implementación y test: `module-access.ts` (`canCreateReservation`), `module-access-service.ts` (`assertReservationCreateAllowed`), `reservation-service.ts`; `bookings-pause.test.ts` (4). Nota: la pantalla pública de disponibilidad sigue visible en pausa (sin mutación); follow-up UX, no hueco de corrección.

- ID: D03 — 2026-09-21 / Gus (vía agente, fase E05)
- Decisión: What-if queda en FINANCIAL_CORE según `cca0189` (GET read, POST/PUT/DELETE write, simulate automation). No duplicar guards; verificación de rutas/estados queda para staging (G3, MOD-11).
- Test: `module-enforcement.test.ts` (what-if lab, source-grep + decisión en pausa).

- ID: D10 — 2026-09-21 / Gus (vía agente, fase E05)
- Decisión y motivo: cualquier miembro puede completar/reasignar (`PATCH chef-actions`), pero exige `requireModuleWrite(FINANCIAL_CORE)`: pausado permite completar trabajo planificado, suspendido/sin contrato deniega. Coherente con D02 (ejecución humana de lo planificado).
- Implementación: `src/app/api/chef-actions/[id]/route.ts:24-30`. Sin test de ruta nuevo (harness pesado); cubierto por matriz MOD en staging.

- ID: D12 — 2026-09-21 / Gus (vía agente, fase E05)
- Decisión y motivo: `validUntil` inclusivo hasta fin del día venue-local (defecto Australia/Sydney, parametrizable por restaurante); cron calcula la semana completada por restaurante con helper común DST-safe (`getPriorWeekDates(timeZone, now)`), cada resultado informa su semana aplicada.
- Implementación y test: `restaurant-week.ts` + `module-access.ts` (`isPastValidUntil`); `restaurant-week.test.ts` (5, incluye borde AEDT 2026-10-04 y medianoche UTC/Sydney); `module-access.test.ts` (inclusividad + expiración).
