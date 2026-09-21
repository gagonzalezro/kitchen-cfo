# Decisiones pendientes — propuestas, no acuerdos previos

Registrar fecha, responsable, decisión final y cambio de código/test para cada fila.

| ID | Decisión | Recomendación de este paquete | Estado |
| --- | --- | --- | --- |
| D01 | Quién puede conceder contratos | Administrador interno provisionado fuera del onboarding; ownership no concede esa capacidad | PENDING |
| D02 | Bookings pausado y reservas existentes | Bloquear nuevas/automatizadas; permitir gestión humana de existentes con permiso; suspensión conserva solo lectura | PENDING |
| D03 | Propiedad modular de What-if | FINANCIAL_CORE incorporado en cca0189; comprobar rutas e historial en staging | IMPLEMENTED_NOT_STAGING_VERIFIED |
| D04 | Quién aprueba price attribution | Owner/admin revisor; actor, fecha y evidencia; chef registra ejecución | PENDING |
| D05 | Unidad mínima de reserva de evidencia | Línea completa exclusiva inicialmente; parcial solo con ledger transaccional | PENDING |
| D06 | Precio ponderado y aumentos dentro del periodo | Baseline ponderado; netear cambios del mismo producto/periodo para evitar cherry-picking | PENDING |
| D07 | GST, flete, descuentos, créditos y packs | Base comparable documentada; excluir casos sin conciliación | PENDING |
| D08 | Fallo parcial de entrega y significado SENT | Seguimiento por destinatario; accepted no es delivered; retry no regenera reporte | PENDING |
| D09 | Intake compartido | No exigir FINANCIAL_CORE para importar; separar límites de intake y efectos de módulo | PENDING |
| D10 | Acciones en pausa/suspensión | Decisión explícita de operación/permiso, conservando historial y sin activar automatización | PENDING |
| D11 | Corrección de una atribución ya aceptada | Append-only/sustitución auditable, total vigente no suma original y corrección | PENDING |
| D12 | Fechas de expiración/gracia/cron | Semántica por timezone del local y tests de borde | PENDING |
| D13 | Criterio de expansión | Dos ciclos conciliados y cero P0/P1; revisar esfuerzo y utilidad real | PENDING |

## Registro de decisión

- ID:
- Fecha / responsable:
- Alternativas consideradas:
- Decisión y motivo:
- Impacto en datos/usuarios:
- Implementación y test que la demuestra:
