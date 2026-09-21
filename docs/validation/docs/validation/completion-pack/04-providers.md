# 04 — Proveedores reales, reintentos e incidentes

Entrada: G1/G2 y destinatarios autorizados. Cuentas/pagos/proyectos son tuyos; este paquete no los configura. Empieza con recepción/envío controlados; mantén cron desactivado hasta terminar pruebas manuales. Usa el [registro de evidencia](templates/evidence-register.csv).

## P01 — Reparar entrega antes de probarla

**Código observado:** `src/services/email/sendReport.ts` espera `resend.emails.send()` pero no comprueba el objeto de error devuelto. Su retry solo captura excepciones y excluye todos los 4xx. `pipeline.ts` puede marcar SENT sin destinatarios, o dejar GENERATED cuando envío falla. El cron omite GENERATED. No existe en lo revisado un flujo separado comprobado de resend seguro.

**Implementación requerida:**

1. Inspeccionar `{data,error}`; error o falta de ID esperado no es entrega aceptada. El SDK oficial documenta ese retorno. [Resend Send Email](https://resend.com/docs/api-reference/emails/send-email).
2. Persistir intento/resultado por **reporte y destinatario/canal**, no un único booleano global. Registrar ID del proveedor, timestamp, clave de idempotencia, error clasificado y próximo intento.
3. Owner enviado + chef fallido: reintentar solo chef; no regenerar el reporte ni reenviar owner. Reporte sin destinatarios queda sin entrega, nunca SENT.
4. Clave estable por reporte/destinatario/contenido-versionado; guardarla antes del efecto. Usar la opción de idempotencia admitida por la versión instalada de Resend, además del control persistente local. No depender exclusivamente de la retención temporal del proveedor. La API admite `Idempotency-Key`. [Resend API](https://resend.com/docs/api-reference/emails/send-email).
5. Clasificar 429 como transitorio con espera indicada por proveedor; tratar 4xx de validación/auth como permanentes hasta corrección. Manejar timeout incierto consultando resultado/idempotencia antes de repetir.
6. Separar reintento de entrega del pipeline que genera métricas. Mantener snapshot inmutable. Un job de entrega pendiente revalida pausa/contrato antes de enviar; no usa decisión comercial de cuando fue creado.
7. Definir `SENT` como aceptación del proveedor, si conservas ese estado; entrega al buzón exige evidencia adicional. Recomendación: estado por destinatario ACCEPTED/DELIVERED/FAILED/RETRY_PENDING, sujeto a diseño/migración. Estos estados **son propuestos**, no existen por documentarlos.
8. Crear prueba automatizada de error devuelto sin throw, timeout, 429, 5xx, fallo parcial, cero destinatarios y replay concurrente. Agregar prueba real controlada con el mismo mensaje lógico.

## P02 — Configurar y comprobar email saliente

1. En Resend crea credencial exclusiva de staging y verifica dominio/subdominio de envío siguiendo los registros DNS que muestre tu cuenta. No copies valores DNS de otro proyecto.
2. Configura `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `NEXT_PUBLIC_APP_URL`. El enlace del brief debe apuntar a staging, no localhost ni producción.
3. Configura ownerEmail y chefEmail de los restaurantes de prueba a dos buzones que controlas. Registra autorización y receptor esperado. Deja Twilio/phones vacíos en este ensayo.
4. Genera primero con `sendEmail:false`; revisa cifras. Después de P01, activa entrega por el mecanismo implementado y documentado. La ruta actual de generación acepta `sendEmail:true`; puede tener efectos de generación, por lo que no sirve como resend ciego de un reporte SENT.
5. Captura ID de proveedor, respuesta, estado persistido, recepción en ambos buzones, asunto, fechas, HTML, enlaces/PDF y cifras. Revisa desktop y móvil; no confundas accepted con delivered.
6. Repite el mismo evento/orden de envío y comprueba **un** mensaje lógico por destinatario. Simula fallo parcial y comprueba que el destinatario exitoso no recibe duplicado.

Cierre: PROVIDER-01/02/03 de matriz PASS con IDs y conciliación, no solo logs “sending emails”.

## P03 — Reparar y configurar recepción

**Código observado:** `/api/webhooks/resend/inbound` valida firma solo cuando `RESEND_WEBHOOK_SECRET` existe. Su catch devuelve 200 incluso ante error transitorio. Deduplica factura por hash de bytes + restaurante, no por número de factura ni necesariamente por evento.

**Correcciones antes de exponerlo:**

- En deployment, secreto ausente debe fallar cerrado antes de procesar payload. Mantén validación de firma sobre raw body y headers Svix; JSON parse/stringify antes de verificar rompe firmas. [Resend firma](https://resend.com/docs/webhooks/verify-webhooks-requests).
- Validar tipo/payload con Zod; eventos no relevantes pueden reconocerse sin efectos. Distinguir error permanente de fallo de red/DB/OCR transitorio.
- Persistir inbox/evento con identidad de proveedor y estado antes de reconocer recepción, o responder error reintentable si no hay aceptación durable. Un 200 con `{status:'error'}` no obliga a Resend a reintentar.
- Procesamiento idempotente por evento y por factura. Reenvío del mismo PDF, replay del mismo evento y PDF reexportado con mismos datos son tres casos distintos. Una clave de negocio candidata es restaurante/proveedor/invoiceRef/fecha; faltantes o colisiones deben ir a revisión, no descartarse ni importarse dos veces silenciosamente.
- Verificar que el destinatario pertenece al dominio inbound configurado y al restaurante correcto; no confiar en un ID extraído del texto sin corroboración. Probar remitente desconocido y recipient manipulado.
- Notificación de importación también requiere dedupe/estado. Factura duplicada no justifica infinitas notificaciones.
- **Política:** compras/ventas son entrada compartida. No bloquear inbound por FINANCIAL_CORE ausente como atajo. Definir capacidad de intake/abuso y efectos posteriores por separado; cada módulo revalida su automatización.

**Configuración:**

1. Habilitar recepción en dominio/subdominio controlado en Resend, con los DNS que te indique la consola.
2. `INBOUND_EMAIL_DOMAIN` debe coincidir. Dirección actual: `invoices+<restaurantId>@<dominio>`.
3. Registrar webhook HTTPS `https://<staging>/api/webhooks/resend/inbound` para `email.received`; copiar su signing secret a staging. Asegurar acceso a descarga de adjuntos con la credencial adecuada.
4. Enviar tú desde un buzón autorizado una factura real revisada a la dirección de A. Capturar event/email ID y hash de archivo. Comparar fecha, proveedor, referencia, totales, normalización, PurchaseBatch/PurchaseLine y notificación.
5. Reenviar el archivo y usar Replay del mismo evento desde la consola. Resend admite replays de eventos exitosos o fallidos; consulta sus intentos y agenda de reintentos, sin asumir una latencia fija. [Retries and Replays](https://resend.com/docs/webhooks/retries-and-replays).
6. Probar firma ausente/incorrecta: denegado y ninguna fila. Probar caída transitoria: evento vuelve a procesarse o queda en estado durable pendiente; no desaparece con un 200 engañoso.

## P04 — OCR con originales reales

Ruta actual `POST /api/purchases/scan`, multipart `file`. Proveedor configurable por restaurante puede prevalecer sobre variables: inspecciona `Restaurant.scanProvider`, `ollamaBaseUrl`, `ollamaVisionModel`. Variables: `PURCHASE_SCAN_PROVIDER`, `ANTHROPIC_API_KEY`, `OLLAMA_BASE_URL`, `OLLAMA_VISION_MODEL`, timeout/debug. No añadas un modelo ficticio: usa un modelo disponible para la cuenta y verifica el hardcoded actual en `purchase-invoice-scan.ts` antes del ensayo.

- Ollama debe ser accesible desde el servidor de staging con protección adecuada. La UI/model availability local no demuestra conectividad desde Vercel.
- El scanner revisado limita PDF a tres páginas; incluye una factura de más de tres páginas y comprueba rechazo/aviso explícito. Si puede omitir líneas sin advertirlo, es fallo bloqueante.
- Selecciona 3–5 facturas autorizadas: limpia, baja calidad, varias páginas, pack/case y unidades distintas, GST/descuentos o crédito. Redacta datos personales sin modificar importes necesarios para comparar.
- Para cada una, un humano completa proveedor, fecha, referencia, cada línea, cantidad recibida, unidad, factor de pack, precio, descuentos, impuestos y total. Define base GST coherente; no infieras el tratamiento contable desde un único total.
- Escanea, compara campo por campo y guarda correcciones. Cualquier diferencia que afecte cantidades/precios/totales requiere revisión antes de ingestión y antes de price-change. Éxito del endpoint no es exactitud OCR.
- Comprueba que el scan no se confunde con commit de importación. Repetir scan no debe duplicar compras. Verifica recuperación tras timeout/proveedor indisponible.

Cierre: originales + tabla de verdad humana + JSON OCR + correcciones + import final conciliado. Las facturas sintéticas JSON incluidas solo validan parser/import; no son evidencia de OCR.

## P05 — Cron, pausa y replay

Actual: `GET /api/cron/weekly-reports`, header `Authorization: Bearer $CRON_SECRET`; `vercel.json` contiene `0 20 * * 0`. Es domingo 20:00 UTC, lunes 06:00 AEST o 07:00 AEDT en Canberra, no las 06:00 locales todo el año. Verificar semana calculada en runtime: helper usa `Date` y no el timezone del restaurante.

1. Antes de habilitar schedule, arreglar P01: GENERATED fallido no entra en cron actual. Determinar política durable de retry/delivery y probar semana local/cambio horario.
2. Sin secreto o con secreto incorrecto debe fallar sin iniciar ReportRun ni enviar. Con secreto válido probar primero en staging aislado con solo venues controlados: el cron actual recorre todos los restaurantes y **envía email** a elegibles; no acepta un restaurantId de prueba en query.
3. Invocación manual autorizada, después de verificar destino y destinatarios:

```bash
curl --fail-with-body --silent --show-error \
  -H "Authorization: Bearer $CRON_SECRET" \
  "$E2E_BASE_URL/api/cron/weekly-reports"
```

Inspecciona `results[]`: HTTP 200 puede contener filas `status:error`. Conserva weekStart/weekEnd devueltos. Las fixtures históricas no coinciden automáticamente con la semana que selecciona el cron; prepara datos de su semana objetivo.

4. Dos invocaciones concurrentes: verifica ReportRun, reporte único por semana, entregas por destinatario y evaluaciones sin duplicación. Un lock de generación no prueba idempotencia de email.
5. Prepara trabajo pendiente sin ejecutarlo; pausa módulo; libera worker/ejecuta pendiente. Debe omitirse el efecto y registrar el motivo. Reanuda y ejecuta una sola vez. Un job ya corriendo no se cancela por cambiar un flag; define dónde revalidar antes de cada efecto externo.
6. Fallo transitorio → intento posterior exitoso; comprobar delay/contador. Fallo permanente → intervención visible sin bucle infinito. Nunca reescribir snapshots SENT para reintentar un email.
7. Habilita cron del proyecto de staging y observa **una ejecución programada real**. Vercel puede invocar más de una vez y admite solapamientos; la app debe soportarlos. Desplegar o hacer rollback no es una forma fiable de detener trabajos ya activos. [Gestión de cron](https://vercel.com/docs/cron-jobs/manage-cron-jobs).

## P06 — Qué hacer cuando falle

| Síntoma | Primera comprobación | Recuperación |
| --- | --- | --- |
| 401 en webhook | secreto correcto de ese endpoint, raw body/headers | corregir config; replay desde proveedor; revisar que no haya efectos previos |
| 200 pero sin factura | status JSON, logs y inbox/event ID | resolver error; replay idempotente; el 200 anterior puede haber cortado retry |
| GENERATED sin email | error por destinatario, destinatarios vacíos, `{error}` SDK | usar retry de entrega implementado, no regenerar a ciegas |
| SENT sin recepción | ID/estado en proveedor y buzón | investigar bounced/delayed; no cambiar métricas |
| Compras duplicadas | hash de archivo vs invoiceRef; concurrente | congelar atribución; conciliación auditable; no borrar evidencia para taparlo |
| OCR distinto de factura | unidad/pack/GST/páginas | revisión humana y corrección antes de importar |
| Reporte de semana equivocada | UTC/Australia y helper cron | detener schedule; corregir fecha; preservar reporte incidente y su referencia |
| Evaluación ausente | log “chef control loop failed”, transacción | reparar causa y reevaluar con misma identidad; verificar idempotencia |

Ante fuga de tenant, grant no autorizado, duplicación de beneficio o envío incorrecto: detener automatizaciones y piloto, preservar evidencia, registrar issue P0/P1 y corregir antes de reanudar. Utiliza [rollback](templates/rollback.md); no restaures producción ni borres datos como parte de un experimento de staging.
