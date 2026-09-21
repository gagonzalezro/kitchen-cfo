# Referencias verificadas y límites

Consulta de documentación externa: 21 septiembre 2026. Los servicios pueden cambiar; verifica estos enlaces al configurar. Prevalece el código instalado para payloads y comportamiento de la app. Las reglas de producto nuevas en el manual están etiquetadas como propuestas.

| Fuente primaria | Uso |
| --- | --- |
| [Playwright Authentication](https://playwright.dev/docs/auth) | Sesiones por contexto y tratamiento privado de storageState |
| [Neon Auth en staging](https://neon.com/blog/handling-auth-in-a-staging-environment) | Auth/identidades también pueden acompañar una rama; validar aislamiento |
| [Neon Auth overview](https://github.com/neondatabase/website/blob/main/content/docs/auth/overview.md) | Contexto oficial de Auth por branch; no asumir configuración del proyecto |
| [Vercel Cron](https://vercel.com/docs/cron-jobs) | Invocación en deployment de producción del proyecto |
| [Vercel gestión cron](https://vercel.com/docs/cron-jobs/manage-cron-jobs) | Duplicados/solapamiento, secreto y control operacional |
| [Resend Send Email](https://resend.com/docs/api-reference/emails/send-email) | Retorno data/error e idempotencia del proveedor |
| [Resend verificar webhook](https://resend.com/docs/webhooks/verify-webhooks-requests) | Raw body, firma y signing secret |
| [Resend retries/replays](https://resend.com/docs/webhooks/retries-and-replays) | Repetición controlada de eventos y agenda de intentos |

## Código consultado

Rutas relativas a la raíz de app. Usa `rg -n '<símbolo>' <archivo>` para localizar después de cambios.

| Archivo/símbolo | Qué fundamenta |
| --- | --- |
| src/app/api/restaurants/route.ts — POST | Alta con membresía FOUNDER_ADMIN; recorrido de self-grant pendiente |
| src/lib/permissions.ts / route-guards.ts | Matriz OWNER/CHEF y permiso admin:all |
| src/app/api/admin/modules/[moduleId]/grant/route.ts | Payload, actor/tenant de sesión |
| src/services/modules/module-management-service.ts — logEvent | Auditoría best-effort pendiente de atomicidad |
| src/domain/modules/module-access.ts — decideModuleAccess | canWrite en pausa y estados comerciales |
| src/services/bookings/module-guard.ts / reservation-service.ts | Pausa vs reserva nueva, pública y privada |
| src/domain/chef-actions/outcomeAssessment.ts | Price-change puro; no factura persistida verificada |
| src/services/chef-actions/chef-action-service.ts | Evaluación legacy idempotente por reporte/acción/metodología |
| prisma/schema.prisma | PurchaseLine normalizado; assessments; roles y ledger |
| src/validators/purchaseInvoiceJson.ts | JSON MarketMan-style exacto |
| src/application/usecases/purchases/prepare-purchase-upload.ts | Archivo de compras se parsea como JSON; hash por bytes |
| src/validators/salesCsv.ts | Cabeceras/validación CSV ventas |
| src/app/api/recipes/[id]/route.ts | Mapping POS mediante PATCH |
| src/app/api/chef-actions/[id]/route.ts | PATCH de ejecución y comprobación de tenant |
| src/app/api/user/restaurants/active/route.ts | Selección de restaurante con membresía |
| src/app/api/reports/generate/route.ts | Readiness y payload de generación |
| src/services/email/sendReport.ts | Error devuelto ignorado, retry actual y ausencia de clave |
| src/services/reports/pipeline.ts | Envío, estado SENT/GENERATED, catch no fatal de evaluación |
| src/app/api/webhooks/resend/inbound/route.ts | Firma opcional si falta secreto; catch 200 |
| src/services/inbound/invoice-inbound-service.ts | Hash/dedupe de factura, descarga/procesamiento de adjuntos |
| src/lib/inbound-address.ts | Formato de dirección por restaurante |
| src/services/llm/purchase-invoice-scan.ts / local-model.ts | Selección OCR/modelo y límite PDF |
| src/app/api/cron/weekly-reports/route.ts / vercel.json | Semana, elegibilidad, auth y schedule |
| playwright.config.ts / playwright.validation.config.ts | Restricciones del runner local y bypass |

Actualización concurrente observada: `04e66a2` incorpora activos de validación; `cca0189` añade guards de What-if. Los counts 506/lint/build corresponden al registro previo: no se repitió toda la suite de aplicación para producir solo esta documentación. Revalida el release que realmente desplegarás.
