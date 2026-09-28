# F-pilot — Criterios medibles: continuar, corregir o detener

**Agente:** F-pilot-operations · **Fecha (UTC):** 2026-09-28
**Estado:** PROPUESTA, no medida. No hay ciclos, no hay métricas reales.
Los umbrales son propuesta operativa para este piloto (05-pilot §Criterio), no acuerdos
existentes. **[GUS]** = requiere aceptación explícita de Gus antes de aplicar.

## Cómo usar esta tabla

- Evaluar al cerrar cada ciclo (acta en `registro-dos-ciclos.csv`).
- Cada criterio: condición medible + fuente (columna del registro) + decisión.
- Si un criterio de DETENER se cumple, se detiene aunque los demás estén verdes.
- Si un criterio de CORREGIR se cumple, se continúa con UN solo local y causa registrada
  (05-pilot §Criterio: "Si falla una condición, continúa con un solo local").
- La ampliación a 3–5 restaurantes exige TODOS los criterios de CONTINUAR en dos ciclos
  consecutivos completos y conciliados (05-pilot §Criterio propuesto).

## A. CONTINUAR (todos deben cumplirse para ampliar a 3–5)

| # | Criterio | Medición | Fuente | Requiere Gus |
|---|---|---|---|---|
| C1 | Dos ciclos semanales consecutivos completos y conciliados | 2 filas con `sales_reconciled=yes` + `purchases_reconciled=yes` + `cycle_signoff` firmado | registro | **[GUS]** aceptar que los 2 ciclos cuentan como consecutivos y conciliados |
| C2 | Cero incidentes P0/P1 abiertos | `failures` sin P0/P1 abiertos; `issues` cerrados o con plan fechado | registro + issues.csv | **[GUS]** aceptar el plan de issues no-P0 restantes |
| C3 | Owner interpreta el brief sin explicación número por número | `recommendations_understood` = total de recomendaciones del ciclo, verificado en revisión conjunta | acta ciclo | No (lo verifica el revisor), pero **[GUS]** acepta el estándar aplicado |
| C4 | Acciones ejecutables + ≥1 decisión documentada | ≥1 acción con `action_completed=yes` + decisión citada ("qué decisión cambiaste") | registro | No |
| C5 | Onboarding y esfuerzo conocidos | `onboarding_minutes` + `recurring_minutes` + `support_minutes` rellenos por ciclo | registro | **[GUS]** aceptar que el esfuerzo medido es el coste operativo real a comparar |
| C6 | Recepción comprobada | `delivery_evidence` con recepción + lectura operativa + enlaces verificados (o `sendEmail:false` declarado si el ciclo fue dry-run) | registro | No |
| C7 | Límites y `null` entendibles | Owner explica DCI/gaps/`null`/WoW suprimido con sus palabras (acta) | acta | No |
| C8 | Disposición a pagar explorada sin vender hipótesis | `wtp_response` + `wtp_objections` rellenos; $500/mes tratado como hipótesis, nunca como oferta | registro | **[GUS]** aceptar CUALQUIER propuesta comercial futura (precio/alcance) antes de presentarla; este criterio no autoriza a ofertar |

## B. CORREGIR (continuar con un solo local + causa registrada)

| # | Condición | Acción |
|---|---|---|
| K1 | Un ciclo `partial` en ventas o compras (archivos faltantes, cobertura baja) | Completar datos o reducir alcance; repetir el ciclo; no promediar ciclos parciales como completos |
| K2 | ≥1 corrección manual del brief por ciclo (`brief_corrections` ≥1) | Clasificar causa (fuente/mapping/OCR/motor/copia); corregir origen; si persiste 2 ciclos, es defecto P1 |
| K3 | Acción `not-useful` o `unknown` con motivo | Ajustar selección de acciones (máx 3, sólo sustentadas); registrar motivo; no cambiar el detector para pasar |
| K4 | `support_minutes` > 50% de `recurring_minutes` | Revisar onboarding y materiales; medir de nuevo; **[GUS]** acepta el coste de soporte como sostenible o no |
| K5 | Entrega degradada (retry, recepción tardía, `sendEmail:false` forzado por fallo) | Aplicar P06 de `04-providers.md`; reintento por mecanismo documentado, nunca regeneración ciega |
| K6 | OCR con correcciones campo a campo | Revisión humana pre-ingestión obligatoria; no atribuir beneficio sobre líneas corregidas sin re-verificación |

## C. DETENER (parar expansión y entrega automática hasta corregir)

| # | Condición | Acción | Requiere Gus |
|---|---|---|---|
| S1 | Fuga de tenant / grant no autorizado / lectura o mutación cruzada | Detener automatizaciones + piloto, preservar evidencia, issue P0, corregir antes de reanudar | **[GUS]** aceptar la reanudación |
| S2 | Duplicación de beneficio o atribución sin evidencia válida | Congelar atribución, conciliación auditable, no borrar evidencia; issue P0 | **[GUS]** aceptar la reanudación |
| S3 | Exactitud financiera rota (0 en vez de `null`, WoW fabricado, snapshot mutado, suma indebida a recoverable) | Detener envíos, preservar reportes, corregir + re-conciliar | **[GUS]** aceptar la reanudación |
| S4 | Envío incorrecto (destinatario erróneo, contenido con cifras erróneas enviado) | Detener entrega, notificar según rollback, issue P0/P1 | **[GUS]** aceptar la reanudación + el texto de notificación |
| S5 | Owner no puede interpretar el brief tras 2 ciclos asistidos | No ampliar; **[GUS]** decide si se invierte en simplificación o se cierra el piloto |
| S6 | Puerta de entrada caída (bloqueo FINAL-STATUS reaparece: S1/M1/C1/E1) | El piloto vuelve a BLOQUEADO aunque haya ciclos previos | **[GUS]** + integrador: sólo ellos levantan el bloqueo |

## D. Qué necesita aceptación de Gus (resumen)

1. Que los 2 ciclos cuentan como completos/conciliados (C1).
2. El plan de issues restantes (C2) y el coste operativo medido (C5, K4).
3. El estándar de "owner entiende" aplicado (C3).
4. Cualquier precio/alcance futuro antes de presentarlo (C8); $500/mes NO es precio validado.
5. Toda reanudación tras una parada S1–S6.
6. La decisión final continuar/corregir/detener y, en su caso, la ampliación a 3–5
   (sólo tras G6; 05-pilot §Salida: "Solo después de G6 prepara onboarding del segundo
   restaurante").
