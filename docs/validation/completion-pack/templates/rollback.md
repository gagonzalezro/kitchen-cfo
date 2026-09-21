# Runbook de recuperación — completar antes del ensayo

- Release estable anterior / deployment ID:
- Snapshot/branch y hora de recuperación:
- Restore destino vacío, verificado independiente:
- Operador / contacto de incidente:
- Cómo detener cron, workers y webhook intake:
- Dónde revisar trabajos en curso y eventos pendientes:

## Procedimiento

1. Congelar nuevos efectos: deshabilitar schedule y workers que envían/procesan; si deshabilitas webhook, registrar eventos pendientes que deberá recuperar el proveedor. Pausar módulos no detiene necesariamente trabajo ya en ejecución.
2. Preservar logs, event IDs, filas y snapshots afectados; identificar alcance/tenants. No borrar duplicados o claims como primer paso.
3. Si es código compatible con schema actual, volver al deployment conocido; verificar configuración y schedule por separado. Un rollback de Vercel no revierte la base ni garantiza cambiar el cron.
4. Si es migración/datos, restaurar a una base nueva de recuperación o aplicar reparación forward revisada. Comprobar schema/migration history y conteos antes de apuntar una app al destino recuperado. No usar `migrate reset` sobre datos del ensayo/piloto.
5. Conciliar efectos externos ya ocurridos: un email no desaparece al restaurar DB. Conservar IDs/idempotency ledger para no reenviarlo al recuperar.
6. Reprocesar eventos por identidad con pruebas de dedupe, primero un caso controlado. Revisar reportes/claims afectados y registrar correcciones append-only.
7. Reabrir operaciones solo cuando el caso de fallo y regresiones críticas pasen; informar al owner si recibió una cifra o mensaje incorrecto mediante el canal acordado.

## Evidencia de restauración

Fecha; origen y destino; backup ID; comandos redactados; conteos/hash antes/después; identidad/Auth comprobada; mensajes/eventos reconciliados; decisión y firmante.
