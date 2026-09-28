# F-pilot — Runbook operativo del piloto supervisado (1 restaurante, 2 ciclos semanales)

**Agente:** F-pilot-operations · **Fecha (UTC):** 2026-09-28
**Alcance:** sólo documentación bajo `docs/validation/closure/F-pilot/`. Sin cambios de código,
sin despliegues, sin mensajes reales, sin contactar restaurantes.
**Estado del piloto:** PREPARADO, NO INICIADO. No se ha contactado a ningún restaurante,
no hay venue, no hay fechas, no hay datos de cliente. Ver `F-pilot-operations.md` §1 y
`checklist-entrada-gus.md` (todo pendiente de Gus).
**Puerta de entrada obligatoria:** FINAL-STATUS está en **BLOQUEADO — no listo para piloto**
(`docs/validation/closure/FINAL-STATUS.md` §0–§8). Este runbook NO autoriza a iniciar el
piloto hasta que el integrador levante el bloqueo con la lista finita de desbloqueo
(FINAL-STATUS §8.1–§8.7: S1 seguridad, PG restante + staging, E2E Auth real, proveedores
reales, evidencia UI, decisiones D-D02/higiene). Leer primero §0 de este runbook.

Fuente de recorrido: `docs/validation/completion-pack/05-pilot.md` (45 líneas),
`03-e2e.md` §B–C (fixtures + pasos C1–C8), `04-providers.md` (P01–P06),
`fixtures/README.md` + `expected.json`, informes de cierre A/B/C/D y FINAL-STATUS.
Este runbook no re-describe el código como si fuera staging: distingue en cada paso
qué está trazado a nivel datos/reglas + PG desechable y qué sigue NOT_RUN/BLOCKED.

---

## 0. Lectura obligatoria antes de ejecutar nada

1. `docs/validation/closure/FINAL-STATUS.md` §0 (decisión BLOQUEADO), §4 (gates),
   §5 (defectos S1/M1/C1/E1/P1/D-D02), §8 (desbloqueo 1–8).
2. `docs/validation/closure/D-financial-e2e.md` §2–§5 (recorrido trazado sin staging,
   conciliación Decimal, reglas) y §8 (pendientes D).
3. `docs/validation/closure/C-staging-auth.md` §4–§7 (deployment no candidato, matriz
   STATIC-PASS vs BLOCKED live, pendientes C).
4. `docs/validation/completion-pack/05-pilot.md` completo (es la base de este runbook;
   aquí se operacionaliza, no se contradice).
5. Este directorio: `checklist-entrada-gus.md` (nada puede empezar sin Gus),
   `criterios-continuar-corregir-detener.md` (qué exige aceptación de Gus),
   `registro-dos-ciclos.md` + `registro-dos-ciclos.csv` (dónde se anota todo).

**Regla de oro:** un HTTP 200, un skip de test, una captura o un build verde NO es un
paso del piloto. Cada paso de este runbook exige su evidencia indicada; si falta,
el paso queda BLOCKED y se registra (nunca se marca PASS por aproximación).

**Disciplina financiera y de datos (no negociable):**

- Cálculos de dinero sólo en dominio con `decimal.js`, sin redondeos intermedios,
  2 decimales al final. La UI sólo formatea (`null` → "n/a", nunca 0).
- Acceso a datos sólo vía Prisma; validación de entrada con Zod.
- `null` = no disponible, nunca cero. WoW con <3 días previos no se muestra como fiable.
- Snapshots de `WeeklyReport` inmutables: la semana 2 nunca reescribe la semana 1.
- Beneficio atribuible (price-change) sólo con evidencia verificada + metodología
  + limitaciones; en otro caso `null` con explicación. Nunca se suma automáticamente
  a `recoverableMarginAud`, desperdicio, inventario ni ahorro ya reclamado.
- Independencia de módulos: cada módulo se concede/revoca por restaurante; la entrada
  compartida de compras/ventas no otorga FINANCIAL_CORE por atajo.

---

## 1. Datos mínimos de entrada (por ciclo)

Nada se importa sin autorización registrada en `checklist-entrada-gus.md` §3
(quién/fecha/alcance + retención/borrado). Documentos de muestra ≠ autorización.

**Por semana acordada (semanas reales del restaurante, en orden; no reescribir fechas):**

| Dato | Formato / ruta | Mínimo verificable |
|---|---|---|
| Ventas de 7 días | CSV con cabeceras del parser actual, vía pantalla de ventas/importación (`POST /api/sales/upload`, multipart `file`) | 7 días, unidades, total AUD; fechas y tenant correctos |
| Compras de 7 días | JSON compatible con `PurchaseInvoiceJsonSchema`, vía UI de importación compatible (`POST /api/purchases/upload`, multipart `file` JSON; **CSV de compras no soportado**) | proveedor, fecha, referencia, líneas, cantidad recibida, unidad, precio, descuentos/impuestos, total |
| Catálogo | Pantallas `/admin/suppliers`, `/admin/ingredients`; receta en editor | proveedor + ingrediente (unidad base, yield) + receta (quantityEP, yieldPctOverride) + vínculo POS↔receta con factor verificado en persistencia |
| Generación | `POST /api/reports/generate` con `sendEmail:false` (dry-run siempre primero) | 201 + reportId, o 400 de readiness con causas resueltas |

**Oráculo sintético de referencia (NO es dato del restaurante):**
`fixtures/expected.json` — W1 7d/150u/3000.00 AUD, 15 kg/330.00 (11.00%);
W2 7d/150u/3000.00, 15 kg/300.00 (10.00%); caso precio 22→20×15 kg = 30.00 AUD
(sólo con E03 + evidencia válida + ventana temporal válida); legacy
`attributableBenefitAud: null`. Los ratios son compras/ventas, no COGS ni ahorro neto.
No fija DCI, recoverable, varianza teórica ni nº de acciones.

**Si el restaurante no llega al mínimo:** ir a §7 (datos insuficientes). No fabricar
semanas, no duplicar líneas, no editar tablas directamente.

---

## 2. Alta, roles y configuración modular

**Precondición:** E01 corregido y verificado en staging (FINAL-STATUS §8.3–8.4).
La ruta de alta histórica concedía `FOUNDER_ADMIN`; el alta normal debe crear
membresía `OWNER`. `FOUNDER_ADMIN` queda reservado a identidad administrativa
provisionada por operación confiable. No usar dominio de email ni campo del cliente
como autorización. (Base: `01-engineering.md` E01, C §6 AUTH-05/E01, B §8.)

1. Crear identidades por Auth real (owner + chef del piloto + operador interno).
   Registrar IDs. No insertar usuarios en el schema administrado `neon_auth`;
   provisionar tabla `User` puente + `UserRestaurant` por script Prisma/Studio.
2. Alta del restaurante/chain por el flujo normal → verificar en BD que la membresía
   creada es `OWNER` (no `FOUNDER_ADMIN`). Registrar con `verification.sql`
   (adaptar `restaurant_a` al venue piloto).
3. Seleccionar restaurante con `POST /api/user/restaurants/active`; confirmar con
   `GET /api/user/restaurants`.
4. Conceder SÓLO los módulos acordados con el owner (ver checklist §2), uno por uno,
   con `POST /api/admin/modules/<MODULE>/grant` body
   `{"origin":"PILOT","reason":"Pilot run <RUN_ID>; venue <NAME>"}`.
   Comprobar grant **y** `ModuleAccessEvent` auditado aunque HTTP sea 201.
   Registrar `validFrom/validUntil/trialEndsAt` si se usan (significado inclusivo
   del último día, timezone Australia). Evitar expiraciones hasta probar su semántica.
5. Configurar usuarios, destinatarios y horarios acordados (checklist §4). Teléfonos
   WhatsApp vacíos mientras Twilio no esté en el ensayo. Emails del venue apuntan
   SÓLO a buzones controlados autorizados.
6. Dejar cron del proyecto staging **desactivado** durante setup (04 P05; B-C9).
   La primera invocación es manual y aislada, y sólo tras P01 (entrega) implementado.

**Evidencia por paso:** IDs de restaurante/usuarios/membresías, respuesta de grant +
fila `ModuleEntitlement` + fila `ModuleAccessEvent`, `verification.sql` antes/después.
Sin esto, el alta queda NOT_RUN.

---

## 3. Importación y revisión de facturas (cada semana)

Seguir `03-e2e.md` §B–C (pasos C1–C5) + `fixtures/README.md`. Registrar todo en
`registro-dos-ciclos.csv` (columnas `sales_reconciled`, `purchases_reconciled`,
`brief_corrections`, `issues`).

1. **Ventas:** importar CSV por UI/API. Confirmar días/unidades/total AUD contra la
   fuente del restaurante. Comprobar `SalesLineRecipe`: si las ventas se importaron
   antes del mapping, verificar relaciones; reimportar sólo por camino de reemplazo
   explícito y comprobar que no duplica ingresos.
2. **Compras:** importar JSON por UI compatible. Comprobar matching de ingrediente,
   proveedor, fecha y cantidades normalizadas. Ninguna línea `unmatched` queda fuera
   en silencio. Si el import actualiza precio de catálogo, registrarlo; no forzar una
   varianza teórica que el engine ya no usa.
3. **Replay check:** volver a subir el archivo idéntico → conteos sin duplicados.
   (Cambiar un byte cambia el hash; repetir la factura con otro serializado prueba
   dedupe comercial con `invoiceRef` estable, no hash — ver `fixtures/README.md` §21.)
4. **Verificación contra original:** en `/admin/purchases` + `/admin/purchases/[id]`
   con `invoice-verification-panel.tsx` (cableado verificado estáticamente en
   `src/app/admin/purchases/[id]/page.tsx:37,299,464`; render con Auth real sigue
   NOT_RUN). API `verify`/`revoke` con snapshot de evidencia; 409 ante escritura
   concurrente. **Regla de accesibilidad del diálogo revoke** (fix D-D01, commit
   `db8ec76`, pendiente de merge a main — verificar SHA antes del piloto):
   el diálogo debe tener `role="dialog"`, `aria-modal`, foco al abrir, Escape que
   cierra y restauración de foco. Si el SHA piloto no lo incluye, registrarlo como
   defecto abierto y operar con revisión asistida.
5. **Cobertura antes de generar:** confirmar recipe mapping y cobertura. Si falta
   cobertura, el brief debe mostrar DCI/degraded + gaps (nunca ceros).

**Límites conocidos a fecha de este runbook (no ocultar al restaurante):**
detalle `[id]` + panel de verificación no cubiertos por el fix-run 23/23 (sólo
navegación/overflow/switcher/foco); `reflow-400-percent.png` inválida (A-D2);
scan OCR limitado a 3 páginas y con proveedor/modelo por restaurante
(`04-providers.md` P04) — el ensayo OCR real es tarea de staging, no de este piloto.

---

## 4. Reconciliación del primer brief (dry-run obligatorio)

1. Generar con `sendEmail:false` (fixture `generate-week-1.json` como forma, con las
   fechas reales del restaurante). Obtener `reportId`.
2. Abrir `/reports/{id}` y `/chef/{id}`. Owner + revisor concilian punto por punto:
   ventas, compras, porcentajes, DCI, `null`, acciones. Cada afirmación financiera se
   revisa manualmente. Separar compra excesiva / varianza, desperdicio observado
   físicamente y beneficio estimado; **no afirmar los tres a partir de una sola
   diferencia** (05-pilot §Semana 1).
3. Comprobar estados honestos: `null` → "n/a"; WoW suprimido si <3 días previos
   (nota D-D02: la guarda UI en `reports/[id]/page.tsx:126` mira 2 de las 3 WoW;
   si la semana está en degraded, verificar explícitamente `wowVarianceAudChange`
   y anotar la limitación); degraded sin fabricar cifras; narrativa `FAILED` no
   invalida métricas (non-fatal).
4. Elegir **hasta tres** acciones que el restaurante pueda ejecutar, con responsable
   y fecha. No inventar tres si sólo hay una sustentada.
5. Corregir diferencias **antes** de cualquier envío real. Un fallback narrativo es
   aceptable sólo si cifras y limitaciones son fieles (05-pilot §Antes-5).
6. Sólo entonces, enviar a los destinatarios acordados por el mecanismo documentado
   (tras P01), y comprobar recepción, lectura operativa y enlaces (no confundir
   `SENT`/accepted con delivered).

**Evidencia:** semana, SHA, fuentes, conciliación esperada/observada, revisión manual
firmada, entrega (IDs de proveedor si hay envío real), acciones con responsable/fecha.
Guardar IDs técnicos en el registro interno, no en comunicaciones al cliente salvo
incidente.

---

## 5. Registro de acciones (durante la semana)

1. El chef registra ejecución, notas/evidencia y esfuerzo por acción.
   "Done" ≠ funcionó ≠ produjo ahorro.
2. Operador anota minutos recurrentes, asistencia dada y bloqueos (incluido trabajo
   que el operador hace **por** el cliente — 05-pilot §Antes-4 lo exige).
3. Si price-change está implementado en el SHA piloto: inspeccionar original,
   cantidades reservadas, baseline/condiciones y estimación **antes** de aceptar el
   claim. Exclusividad por `purchaseLineId` (`@unique`); replay idéntico → `deduped`
   sin filas; colisión → 409 con rollback total. Si no está implementado o la ventana
   temporal no es válida (acción "hoy" sobre compras históricas), la evaluación queda
   en `null`/insuficiencia con explicación — nunca 30.00 por defecto.
4. Registrar acciones útiles/inútiles **y motivo**; "¿te gustó?" no es validación.

---

## 6. Evaluación de la semana siguiente (ciclo 2)

1. Importar el periodo posterior (ventas + compras reales siguientes). **No reescribir
   el primer snapshot** (inmutabilidad `pipeline.ts:277-282`).
2. Generar segundo brief (`sendEmail:false` primero) y conciliar igual que §4.
3. Revisar evaluación: si falta evidencia → `null` con explicación. Gasto menor +
   ventas menores = observación, no ahorro atribuido.
4. Revisar errores, delivery/retries, minutos recurrentes, necesidad de asistencia.
5. Cerrar el acta del ciclo 2 (ver `registro-dos-ciclos.md`): semana, SHA, fuentes,
   conciliación, revisión, entrega, acciones, evaluaciones, defectos, decisión.
6. Pasar a `criterios-continuar-corregir-detener.md` para la decisión y a
   `guiones-onboarding-cierre.md` para la entrevista de cierre.

---

## 7. Tratamiento de datos insuficientes y fallos de entrega

**Datos insuficientes (faltan archivos, mala calidad, cobertura baja, OCR dudoso):**

- Documentar archivos faltantes por día/proveedor; no interpolar semanas.
- Brief con DCI LOW/MEDIUM visible + `CoverageGapAlert` + impacto y próxima acción.
  Gap de cobertura ≠ spike de precio (componentes separados).
- Atribución price-change → insuficiencia/`null`, nunca estimación sin base.
- Si <3 días previos: WoW no fiable (mensaje explícito, no cifra).
- Decidir con el owner: completar datos, reducir alcance del ciclo, o declarar el
  ciclo no conciliado (ver criterios). La historia se conserva; las correcciones se
  explican al owner.

**Fallos de entrega (email/inbound/cron/OCR):**

- Ante `GENERATED` sin email, `SENT` sin recepción, 401 webhook, 200 sin factura,
  compras duplicadas u OCR distinto de factura: aplicar tabla P06 de
  `04-providers.md` (primera comprobación + recuperación por síntoma).
- Ante fuga de tenant, grant no autorizado, duplicación de beneficio o envío
  incorrecto: **detener automatizaciones y piloto**, preservar evidencia, registrar
  issue P0/P1 y corregir antes de reanudar (04 P06; 05-pilot §Criterio).
- Nunca regenerar a ciegas para reintentar un email; nunca reescribir snapshots SENT;
  nunca borrar evidencia para tapar duplicados. Usar `templates/rollback.md`.
- Cron: sin secreto válido no se inicia nada; primero invocación manual aislada con
  venues controlados (el cron recorre todos los restaurantes y envía email — no hay
  `restaurantId` de prueba en query); schedule real sólo tras P01 + semana local/DST
  verificada + 1 ejecución programada observada.

---

## 8. Cierre de cada ciclo (acta mínima)

Por ciclo: semana, SHA + deployment ID, fuentes (hashes/refs), conciliación
(esperado vs observado), revisión manual (quién/fecha), entrega (destinatario +
recepción comprobada o `sendEmail:false`), acciones (responsable/fecha/estado),
evaluaciones (`assessment_id` + `benefit_status`), defectos y decisión
(continuar/corregir/detener con motivo). Plantillas base:
`templates/pilot-log.csv`, `templates/evidence-register.csv`, `templates/issues.csv`,
`templates/decision-log.md`, `templates/signoff.md`. El registro operativo de este
piloto vive en `registro-dos-ciclos.csv` (columnas extendidas definidas en
`registro-dos-ciclos.md`).
