# 06 — Prompts para que un agente ejecute el trabajo

Entrega uno por fase junto al repositorio y este paquete. Estos prompts autorizan trabajo técnico local dentro de la fase, no mensajes a personas ni uso de producción. Sustituye placeholders y proporciona accesos por mecanismos seguros. El agente debe consultar AGENTS.md y verificar el código actual; este manual no es una descripción inmutable del repo.

## Prompt 1 — Autorización y política

> Trabaja en `/Users/gustavoa/Downloads/CFO restaurant AI/Code/kitchen-cfo`. Lee `docs/validation/completion-pack/README.md` y `01-engineering.md`. Implementa E01, E02 y E05 sin añadir funcionalidades ajenas. Preserva las correcciones locales existentes y la independencia de módulos. Reproduce antes de corregir: onboarding concede FOUNDER_ADMIN y habilita self-grant; Bookings pausado permite nuevas reservas por canWrite; auditoría comercial puede fallar sin rollback. Define las decisiones aún abiertas en decision-log, indicando recomendación y sus efectos. No inventes requisitos comerciales ni hagas Financial Core obligatorio. Añade pruebas de rutas/servicios con identidades y PostgreSQL/concurrencia donde corresponda. Ejecuta lint, tests y build. Entrega diff, evidencia y casos que siguen pendientes; no declares permisos de staging comprobados por mocks.

## Prompt 2 — Evidencia y atribución

> Implementa E03 de `01-engineering.md` en el mismo repo. Primero confirma schemas/callers actuales. Propón y documenta contrato de entrada, decisión de permisos, persistencia append-only y exclusión de líneas; después implementa dominio Decimal, Zod, Prisma/migración, servicio, ruta y UI de revisión. Usa IDs y evidencia verificada; el cliente no decide precios ni cantidades. La misma factura no puede atribuir beneficio a dos acciones ni por carreras concurrentes. Mantén null cuando falta evidencia y no sumes automáticamente beneficio atribuido al recoverable histórico. Prueba el caso 22→20 AUD/kg ×15 kg =30.00, replay, colisión concurrente, datos cruzados entre tenants, fechas/unidades inválidas y rollback. Termina solo con evidencia de BD y navegador, o enumera exactamente el bloqueo externo que lo impide. No presentes los booleanos actuales como verificación de factura.

## Prompt 3 — Entrega y reintentos

> Implementa las correcciones de `04-providers.md` sin enviar mensajes reales. Cubre retorno `{data,error}` del SDK, éxito parcial por destinatario, idempotency key persistida, cero destinatarios, 429/timeout/5xx y reintento de entrega separado de regeneración. Webhook requiere firma en deployment, inbox/idempotencia por evento y factura, y clasificación de fallos que no pierda transitorios detrás de HTTP 200. Mantén intake compartido y revalida módulo antes de efectos de jobs. Comprueba semana local/cambio horario del cron. Usa dobles de proveedor y PostgreSQL real donde sea necesario. Actualiza contratos y pruebas; proveedores reales quedan para Prompt 5.

## Prompt 4 — Staging/E2E

> Ejecuta `02-staging.md` y `03-e2e.md` con el inventario de entorno completado. Verifica que proyecto, base y Auth son independientes de producción; confirma el release incluye cambios locales revisados. Si una migración está aplicada con otro checksum o falta baseline, investiga y prepara corrección revisable sin ocultar drift ni resetear datos. Configura runner de staging sin webServer ni bypass, sesiones reales por rol, dos cadenas independientes y matriz completa. Recorre importación→brief→acción→evaluación. Guarda evidencia por ID y distingue synthetic fixtures, servicios y navegador. No marques casos críticos skip como PASS. No uses credenciales hardcoded del setup local.

## Prompt 5 — Proveedores/piloto

> Usa `04-providers.md` y `05-pilot.md`. Solo después de confirmar que el inventario registra los destinatarios/datos autorizados y la autorización para esos envíos, prueba email entrante/saliente, OCR, cron, replay y pausa. Captura IDs de proveedor, conciliación y ausencia de duplicados, no solo HTTP 200. Si no hay autorización explícita para mensajes, prepara todo y deja ese gate pendiente. Tras G1–G4, configura el piloto de un único restaurante identificado y prepara la revisión manual; no amplíes ni contactes otros locales. Entrega acta con PASS/FAIL/BLOCKED y límites.

## Formato de entrega exigido para cada prompt

- Qué comportamiento cambió y por qué; archivos/migraciones/contratos afectados.
- Qué se ejecutó realmente, contra qué entorno/SHA y dónde está la evidencia.
- Casos esperados/observados; deficiencias P0/P1, sin equiparar code review, mock, BD, navegador, proveedor y piloto.
- Acción siguiente concreta con prerrequisitos; los secretos no aparecen en la respuesta.
