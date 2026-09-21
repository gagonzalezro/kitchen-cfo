# 05 — Piloto supervisado de un restaurante

Entrada: acta G1–G4 firmada y restaurante/owner identificado. Este documento no supone que ya exista un participante ni autoriza contactar a nadie por su cuenta. Usa el texto en Australian English de [pilot-brief](templates/pilot-brief-en-AU.md) cuando hayas acordado el piloto.

## Antes del primer ciclo

1. Acordar con owner: qué problema probar, módulos concedidos, fechas, usuarios, emails, quién revisa y cómo informar errores. Registrar si tiene coste; 500 AUD/mes era una hipótesis, no precio validado ni oferta automática.
2. Nombrar responsable financiero del local y chef operativo. Obtener archivos fuente, recetas/mapping y formatos reales; registrar permisos de uso/acceso y política de retención en el inventario. No tratar documentos de muestra como autorización del restaurante.
3. Registrar baseline operativo: tiempo para consolidar semana, incidencias de stock/waste conocidas, cobertura de compras/ventas y trabajo manual actual. No convertir sospechas de pérdida en dólares confirmados.
4. Onboarding medido por pasos: recibir archivos, mapear proveedor/ingrediente, normalizar packs, recetas/POS, configurar roles/grants/destinatarios, revisar primer brief. Anotar minutos y bloqueos, incluido trabajo que hace el operador por el cliente.
5. Ejecutar un dry-run con sendEmail false. Owner y revisor concilian ventas, compras, porcentajes, DCI, null y acciones. Corregir diferencias antes del envío real. Un fallback narrativo es aceptable si las cifras y limitaciones son fieles.

## Semana 1

- Importar la semana completa acordada y conciliar totales contra fuentes. Documentar archivos faltantes.
- Generar brief y revisar manualmente cada afirmación financiera. Separar compra excesiva/varianza, desperdicio observado físicamente y beneficio estimado; no afirmar los tres a partir de una sola diferencia.
- Elegir hasta tres acciones que el restaurante pueda ejecutar y registrar responsable/fecha. No inventar tres si solo hay una sustentada.
- Enviar al destinatario acordado después de revisión y comprobar recepción, lectura operativa y enlaces.
- Chef registra ejecución, notas/evidencia y esfuerzo. “Done” no significa que funcionó ni que produjo ahorro.

## Semana 2 y posteriores

- Importar periodo posterior; no reescribir el primer snapshot.
- Revisar evaluación: si falta evidencia, null con explicación. Si price-change está implementado, inspeccionar original, cantidades reservadas, baseline/condiciones y estimación antes de aceptar el claim.
- Registrar acciones útiles/inútiles y motivo; no usar solo “¿te gustó?” como validación.
- Revisar errores, delivery/retries, minutos de onboarding recurrente y necesidad de asistencia del operador.
- Mantener [pilot-log.csv](templates/pilot-log.csv). Guardar IDs técnicos en el registro interno, no en comunicaciones al cliente salvo que ayuden a resolver un incidente.

## Preguntas concretas para owner

- ¿Qué decisión cambiaste por este brief? ¿La habrías tomado sin él?
- ¿Qué dato o acción no fue creíble y por qué?
- ¿Qué trabajo manual evitaste y cuánto tiempo aproximado?
- ¿Qué seguimiento necesitas para saber si la acción funcionó?
- ¿Seguirías usando este servicio? Si hay propuesta comercial concreta, ¿la aceptarías con ese precio y alcance? Registrar respuesta real; interés no equivale a pago.

## Criterio propuesto para ampliar a 3–5

Dos ciclos semanales consecutivos completos y conciliados; cero incidentes P0/P1 abiertos; owner capaz de interpretar el brief sin que tú expliques cada número; acciones ejecutables y al menos una decisión documentada; onboarding/esfuerzo conocidos; recepción comprobada; límites y null entendibles; willingness-to-pay explorado sin presentar hipótesis como venta. Los umbrales son una propuesta de operación para este piloto, no métricas ya medidas ni acuerdos existentes.

Si falla una condición, continúa con un solo local y registra la causa. Si falla tenant isolation, grant comercial, exactitud financiera o duplicación de beneficio, detén expansión y entrega automática hasta corregir. La historia se conserva y las correcciones se explican al owner.

## Salida

Acta por ciclo con semana, SHA, fuentes, conciliación, revisión, entrega, acciones, evaluaciones, defectos y decisión. Solo después de G6 prepara onboarding del segundo restaurante; conserva sus grants y ledger aislados desde el principio.
