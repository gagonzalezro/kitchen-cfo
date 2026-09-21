# 01 — Trabajo de ingeniería antes del piloto

Estado de todas las tareas siguientes: **pendiente de implementar y validar**, salvo las correcciones locales del registro anterior. Excepción verificada durante la preparación: `cca0189` ya añade guards de FINANCIAL_CORE a What-if; esa parte requiere validación, no reimplementación. Mantén cálculos en dominio con `decimal.js`, I/O en servicios con Prisma y validación de entrada en Zod. No agregues Labour, conectores, tiers ni un módulo base obligatorio.

## E01 — Separar administración comercial de ownership del restaurante — P0

**Hecho verificado:** `src/app/api/restaurants/route.ts` permite al usuario autenticado sin membresías crear su primer restaurante y le asigna `FOUNDER_ADMIN`. `POST /api/admin/modules/[moduleId]/grant` acepta `admin:all`; esa capacidad pertenece a `FOUNDER_ADMIN`. La composición permite que un cliente nuevo llegue a concederse módulos. El test aislado que deniega OWNER no cubre este recorrido.

**Implementación propuesta:**

1. Alta normal crea membresía `OWNER`, incluso al abrir una sucursal. Ser dueño de una cadena no concede administración de contratos.
2. Reserva `FOUNDER_ADMIN` para una identidad administrativa provisionada por operación confiable. Preferible distinguir permiso comercial global de roles por restaurante; define el alcance antes de modificar guards. No uses dominio de email o un campo enviado por el cliente como autorización.
3. Mantén comprobación de tenant y actor en grant. Si introduces un guard de administración comercial, úsalo también en cualquier concesión/revocación alternativa.
4. Audita las membresías existentes con ese rol; diferencia cuenta interna y usuarios creados por onboarding. Prepara un cambio revisado por IDs, sin degradar indiscriminadamente al operador interno.
5. Vuelve atómica la concesión y `ModuleAccessEvent`: ahora `logEvent` puede fallar silenciosamente. Persistir el grant sin auditoría debe hacer fallar la operación, o usar un outbox transaccional explícito.
6. Define idempotencia del comando de grant: misma petición repetida no produce concesiones/eventos nuevos; una renovación intencional tiene identidad y fecha nuevas. Valida `validFrom <= validUntil`, límites de trial, timezone y significado inclusivo del último día.

**Tests de salida:** signup real → crear restaurante → intentar grant = denegado sin mutación; OWNER/CHEF/no membresía denegados; administrador interno autorizado; manipular restaurantId/actor del JSON no cambia contexto; falla de auditoría revierte grant; replay no duplica eventos; creación de sucursal no eleva permisos. Conserva chain-of-one y datos por restaurante.

## E02 — Aplicar la pausa de Bookings en la operación correcta — P1

**Hecho:** `decideModuleAccess` deja `canWrite:true` estando pausado para permitir entrada compartida. `createReservation` y `resolvePublicBooking` comprueban ese valor. La política de Bookings dice que la pausa bloquea reservas nuevas; el guard genérico por sí solo no lo consigue.

1. Añade una decisión de operación específica para crear reservas: derecho comercial vigente **y** módulo operativo activo; úsala en API privada, pública y agentes.
2. Conserva lectura del ledger. Define en [decision-log](templates/decision-log.md) qué puede hacerse con reservas existentes mientras está pausado: recomendación, permitir gestión humana para no dejar huéspedes sin atención, bloquear nuevas reservas y automatizaciones. Suspensión mantiene la política de solo lectura existente.
3. Prueba check-in/cancelación/confirmación por separado conforme a la decisión; no bloquees todo por un cambio genérico de `canWrite` que afecte importaciones.
4. Revalida el estado en el servicio justo antes del efecto de un job pendiente; no basta un chequeo en el momento de encolar.

**Salida:** reservas nuevas privadas/públicas denegadas en pausa y suspensión; ledger legible; cero Guest/Reservation/Event huérfanos después del rechazo; acciones permitidas sobre reservas existentes documentadas.

## E03 — Cerrar price-change-v1 — P1

### Base existente y piezas propuestas

- Existente: `src/domain/chef-actions/outcomeAssessment.ts::assessPriceChange`; cálculo puro con precios, unidades, cantidad y booleanos.
- Existente: `PurchaseBatch`, `PurchaseLine.baseQuantity/baseUnitCost`, `ChefAction`, `ActionOutcomeAssessment` en `prisma/schema.prisma`.
- Existente: `verifyPriorChefActions` persiste únicamente observación legacy con beneficio null; ahora tiene idempotencia por reporte/acción/metodología.
- **Propuesto, no existente:** `src/validators/price-change-assessment.ts`, `src/services/chef-actions/price-change-assessment-service.ts`, una operación autenticada de evaluación y una tabla de reserva de evidencia. Los nombres siguientes son un diseño recomendado, no rutas que puedas llamar hoy.

### Entrada propuesta

```json
{
  "evaluatedReportId": "<ID_DEL_REPORTE_POSTERIOR>",
  "baselinePurchaseLineIds": ["<LINEA_BASE>"],
  "currentPurchaseLineIds": ["<LINEA_POSTERIOR>"],
  "comparisonEvidenceId": "<REVISION_DE_CONDICIONES>",
  "idempotencyKey": "<IDENTIDAD_ESTABLE_DE_ESTA_EVALUACION>"
}
```

Ruta propuesta: `POST /api/chef-actions/[id]/price-assessment`. Extrae restaurantId, userId y permiso del servidor. Recomendación de permiso inicial: OWNER o administrador autorizado revisa atribución; CHEF puede marcar ejecución, pero no aprobar su propio beneficio. Registrar esta decisión antes de implementar.

El cliente selecciona IDs; **el servidor determina** ingrediente, normalización, precios, cantidades elegibles, pertenencia y ventanas. No acepta como prueba un precio/cantidad libre ni `priceVerified:true` del navegador.

### Validación de evidencia, por orden

1. Acción, reporte posterior y cada batch pertenecen al restaurante autenticado. Si el catálogo es compartido, la propiedad financiera sigue viniendo del batch, no solo del ingrediente.
2. Acción efectivamente completada; evidencia de ejecución y revisión identifican actor/fecha. La evaluación no cambia retrospectivamente el estado ni inventa evidencia.
3. Misma identidad de producto/calidad, unidad base y condiciones comparables: pack, proveedor/términos, descuentos, GST/base contable, volumen y transporte. Cambio de producto/proveedor/pack sin reconciliación documentada → evidencia insuficiente.
4. Baseline previo a ejecución y periodo evaluado posterior, sin solapamiento. InvoiceDate solo tiene fecha: si la causalidad depende del orden dentro del mismo día, solicita evidencia temporal adicional o devuelve insuficiencia.
5. Facturas verificadas contra original; cantidades recibidas positivas, no devueltas ni anuladas; normalización existente reutilizada. Define política explícita para notas de crédito y descuentos: inicialmente excluir casos sin conciliación, no tratarlos como compras negativas normales.
6. Acepta únicamente líneas con identidad de factura canónica reconciliada por E04: un PDF reexportado no se convierte en evidencia nueva porque tenga otro hash o PurchaseLine.id. Conserva identidad de documento/línea de origen; si no puedes resolver duplicados comerciales, la evidencia no está lista para atribución. Cantidad elegible proviene de las líneas actuales, no de unidades vendidas ni de stock estimado. Conserva snapshot de valores y referencias con hash del documento revisado; el modelo actual no garantiza almacenamiento durable del original, por lo que debes añadir referencia estable si falta.
7. Calcula con Decimal, sin redondeos intermedios. Para varias líneas, baseline ponderado = suma de costes normalizados / suma de cantidad base; beneficio = suma de `(baselinePrice - currentLinePrice) × eligibleLineQty` en líneas comparables con mejora. Definir antes si se netean encarecimientos; recomendación: netearlos dentro del mismo producto/periodo para no seleccionar solo líneas favorables. Redondear el total a 2 decimales una vez. Limitar a la precisión de la columna, rechazar overflow y valores no finitos.
8. Publica “Estimated price benefit against the verified baseline”, metodología y limitaciones. Nunca sumes esta cifra automáticamente a `recoverableMarginAud`, desperdicio, inventario o ahorro ya reclamado. El descenso de gasto por sí solo sigue sin atribuir beneficio.

### Evitar doble atribución de verdad

Diseño inicial recomendado: **reclamación exclusiva de una línea actual completa**. Una tabla propuesta `PriceAttributionClaim` relaciona assessment, purchaseLineId, restaurantId y snapshot de cantidad/precio. Restricción única sobre `purchaseLineId` (ID global); FK a la línea y evaluación. Verifica pertenencia compuesta o dentro de la transacción. La reserva se comparte entre cualquier metodología que pretenda atribuir ese mismo gasto.

- Dentro de una única transacción Prisma: resolver/validar evidencia, insertar assessment e insertar todas las reservas. Una colisión revierte todo y responde conflicto; nunca crea un beneficio parcial silencioso.
- La misma idempotencyKey con la misma entrada devuelve el mismo resultado. La misma clave con entrada distinta responde conflicto. Dos claves/acciones distintas sobre la misma línea también entran en conflicto.
- La reserva exclusiva es deliberadamente conservadora. Si necesitas atribución parcial, añade un ledger de cantidades con bloqueo/aislamiento transaccional y comprueba que la suma reservada no supera la recibida; una comprobación `findMany` seguida de `create` sin exclusión no basta.
- Correcciones se anexan con referencia a la evaluación sustituida y regla explícita de total vigente. No borres el historial para liberar una línea y reutilizar el beneficio.
- Nuevas tablas requieren migración propia. No basta `attributedSpendRefs` JSON ni deduplicar por acción: dos acciones pueden reclamar la misma factura.

### Casos mínimos obligatorios

| Caso | Resultado esperado |
| --- | --- |
| 22 AUD/kg → 20 AUD/kg, 15 kg verificados | 30.00 AUD estimados; una evaluación y una reserva |
| Replay con misma clave/cuerpo | Mismo resultado, ninguna fila adicional |
| Misma clave con 20 kg en lugar de evidencia original | Conflicto, sin cambios |
| Dos solicitudes concurrentes con claves distintas, misma línea | Una confirma; otra conflicto; total 30.00, no 60.00 |
| Dos acciones y mismo purchaseLineId | Una sola atribución |
| Línea de restaurante B seleccionada desde A | 403/404, sin filtrar datos de B |
| Unidad incompatible, baseline vacío, NaN/infinito/overflow, cero/negativo | Validación rechazada o evidencia insuficiente; beneficio null |
| Precio sube o no cambia | Sin beneficio positivo; explica el resultado |
| Baja gasto y bajan ventas; sin factura comparable | Observación o insuficiencia; beneficio null |
| Fecha ambigua, devolución, pack distinto no reconciliado | Evidencia insuficiente |
| Fallo al insertar reserva | Rollback de assessment y efectos derivados |
| Reporte legacy o nueva metodología no disponible | Lectura funcional y null explícito |

**G1-price terminado:** ruta y UI permiten seleccionar/revisar evidencia, servicio persiste de forma segura, pruebas contra PostgreSQL real cubren concurrencia, y navegador completa la selección hasta visualizar 30.00 AUD con metodología. Sin estas piezas, mantén la capacidad no disponible y registra BLOCKED.

## E04 — Entrega, webhook y jobs — P0/P1

Implementar las correcciones especificadas en [04-providers](04-providers.md) antes de usar datos o destinatarios reales: firma obligatoria; manejo de `{data,error}`; idempotencia y entrega por destinatario; reintento durable separado de regeneración; control de pausa; fallos de evaluación visibles para operación. No presentes `SENT` como recepción de email.

## E05 — Cerrar la matriz de accesos y fechas — P1

- What-if: `cca0189` ya aplica FINANCIAL_CORE a nuevas operaciones. Registrar esa decisión y probar todas sus rutas, historia y estados; no duplicar los guards existentes.
- `PATCH /api/chef-actions/[id]` comprueba tenant, no permiso específico. Resolver quién puede completar/asignar acciones y qué se permite en pausa/suspensión; añadir permiso/guard conforme a decisión.
- Probar `validUntil` en el último día y gracia al borde de expiración. No asumir que una columna DATE implementa fin de día en Australia.
- Cron calcula fechas con `Date` del runtime; verificar que el corte coincide con `Restaurant.timezone`, incluido cambio horario. Preferir helper común que calcule la semana completada por restaurante; no copiar lógica de fechas a cada ruta.
- Auditoría final de rutas, servicios, jobs, webhooks y exports. El guard de lectura no autoriza generación. Entrada compartida de compras/ventas sigue permitida: no añadir FINANCIAL_CORE obligatorio a inbound sin una decisión de producto.

## Orden de commits sugerido

1. Authorisation and operation policies (E01/E02/E05).
2. Reliable delivery and replay handling (E04).
3. Price evidence contract + migration + domain/service/tests.
4. Price review UI and browser tests.
5. Staging configuration and evidence only.

Cada commit incluye diagnóstico, cambio, pruebas y limitaciones. Conserva los cambios locales de la validación previa; revisa el diff antes de integrarlos. Ejecuta `npm test`, `npm run lint`, `npm run build` y pruebas de BD/migraciones proporcionales al cambio. Nunca marques un caso como PASS por existir un archivo de test.
