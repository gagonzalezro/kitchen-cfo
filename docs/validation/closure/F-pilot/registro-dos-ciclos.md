# F-pilot — Registro de dos ciclos (definición + instrucciones)

**Agente:** F-pilot-operations · **Fecha (UTC):** 2026-09-28
**Archivo operativo:** `registro-dos-ciclos.csv` (este directorio).
**Estado:** VACÍO, pendiente de piloto. No hay venue, semanas ni actas.
**Base:** `templates/pilot-log.csv` (cabecera mínima) + `05-pilot.md` §Semana 1–2/Salida.
Este registro la extiende con las columnas que la tarea exige (minutos, correcciones,
cobertura/calidad, recomendaciones, beneficio con evidencia, fallos/soporte,
disposición a pagar). Cada fila = una semana × restaurante. Dos ciclos = dos filas
mínimo (más filas sólo si un ciclo se repite por causa registrada).

## Columnas (definición operativa)

| Columna | Qué anotar | Regla |
|---|---|---|
| `week_start` | Lunes real de la semana del restaurante (Australia/Sydney) | Semanas reales en orden; no reescribir fechas |
| `restaurant_id` | ID técnico del venue piloto | Interno; no va al cliente salvo incidente |
| `release_sha` | SHA + deployment ID del build usado | El mismo en onboarding y ciclo; si cambia, nueva fila con motivo |
| `reviewer` | Quién hizo la revisión manual pre-envío | Nombre + fecha; sin revisor no hay envío |
| `onboarding_minutes` | Minutos de onboarding por pasos (sólo ciclo 1; recurrente va en `recurring_minutes`) | Incluir trabajo que el operador hace POR el cliente |
| `recurring_minutes` | Minutos de operación semanal (import, conciliación, revisión, soporte) | Separar onboarding (una vez) de recurrente |
| `sales_reconciled` | `yes/no/partial` + total AUD + días/unidades | Conciliado contra fuente; `partial` lista días faltantes |
| `purchases_reconciled` | `yes/no/partial` + total AUD + kg/líneas | Idem; incluye resultado del replay check |
| `dci_gaps` | DCI + gaps de cobertura/calidad (ej. `MEDIUM: 2 POS sin mapping`) | Gap ≠ spike; copiar el texto mostrado al owner |
| `brief_corrections` | Nº + descripción de correcciones manuales pre-envío | Cada corrección: campo, valor anterior→nuevo, causa |
| `delivery_evidence` | `sendEmail:false` o IDs de proveedor + recepción comprobada | `SENT`/accepted ≠ delivered; registrar buzón + lectura operativa |
| `action_id` | IDs de acciones del brief (hasta 3) | Si no hay acción sustentada, vacío con motivo (no inventar) |
| `action_completed` | `yes/no/partial` por acción | "Done" lo declara el chef con evidencia |
| `action_usefulness` | `useful/not-useful/unknown` + motivo | "¿te gustó?" no basta; motivo operativo concreto |
| `assessment_id` | ID de evaluación price-change (si aplica) | Vacío = no evaluado este ciclo |
| `benefit_status` | `null-insufficient` / `estimated:<AUD> + metodología` | Estimado SÓLO con baseline verificado + evidencia + limitaciones; nunca auto-sumado a recoverable |
| `benefit_evidence` | baseline, líneas, hashes/refs, ventana temporal | Trazable a verificación; si legacy → `legacy-null` |
| `recommendations_understood` | nº entendidas (owner explica cada número sin ayuda) | Medido en revisión conjunta, no auto-declarado |
| `recommendations_accepted` | nº aceptadas (owner elige ejecutar) | Aceptada ≠ ejecutada |
| `recommendations_executed` | nº ejecutadas con evidencia | Ejecutada ≠ funcionó ≠ ahorró |
| `support_minutes` | Minutos de soporte extra fuera del flujo (incidentes, re-explicaciones) | Separado de `recurring_minutes` |
| `failures` | defectos P0/P1 + entrega/inbound/cron/OCR | Enlace a `issues.csv` por ID |
| `wtp_response` | Respuesta literal a disposición a pagar (ver nota) | Interés ≠ pago; **nunca** presentar $500/mes como precio |
| `wtp_objections` | Objeciones literales (precio, alcance, esfuerzo, confianza) | Una por línea (`;` como separador en CSV) |
| `issues` | IDs de issues + síntoma | Ver `templates/issues.csv` |
| `next_step` | continuar / corregir / detener + motivo + responsable | Debe citar `criterios-continuar-corregir-detener.md` |
| `cycle_signoff` | owner + operador + fecha (acta del ciclo) | Ver `templates/signoff.md` |

## Nota sobre disposición a pagar (obligatoria)

500 AUD/mes fue una hipótesis, **no precio validado ni oferta automática**
(05-pilot §Antes-1). Pregunta de cierre (en-AU): *"If there were a concrete proposal
at a stated price and scope, would you accept it at that price and scope?"*
Registrar la respuesta real + objeciones. Interés no equivale a pago. Participar no
implica aceptar ninguna suscripción futura (pilot-brief §14).

## Instrucciones de llenado

1. Una fila por ciclo, en orden. El ciclo 2 no se abre sin acta firmada del ciclo 1.
2. `onboarding_minutes` se desglosa por pasos en el acta (recibir archivos,
   mapear proveedor/ingrediente, normalizar packs, recetas/POS, roles/grants/
   destinatarios, primer brief). Anotar bloqueos por paso.
3. `brief_corrections` cuenta correcciones MANUALES (edición humana antes del envío),
   no regeneraciones automáticas. Cada una lleva causa (dato fuente, mapping, OCR,
   motor, copia).
4. Cobertura y calidad (`dci_gaps`): anotar DCI, días de venta, cobertura de recetas,
   líneas unmatched, páginas OCR problemáticas. Si un número depende de cobertura,
   citarlo.
5. Beneficio (`benefit_status` + `benefit_evidence`): si es estimado, el acta debe
   citar baseline, líneas, cantidades elegibles, hash de evidencia y limitaciones.
   Si es `null`, citar la causa (evidencia insuficiente, ventana inválida, legacy).
6. Fallos y soporte: cada P0/P1 abre issue; cada entrega fallida cita P06 de
   `04-providers.md`; cada parada de automatización cita motivo + evidencia preservada.
7. Al cerrar el ciclo 2, rellenar `next_step` + `cycle_signoff` y pasar a
   `criterios-continuar-corregir-detener.md` para la decisión documentada.
